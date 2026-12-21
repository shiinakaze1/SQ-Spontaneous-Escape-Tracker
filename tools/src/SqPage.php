<?php
declare(strict_types=1);

namespace Escapes;

/**
 * Reads the Singapore Airlines promotion page.
 *
 * Two jobs, both deterministic:
 *
 *   cycle()  pulls the promotion and travel windows out of the terms, which
 *            the page states exactly ("tickets must be issued between 15
 *            December 2026 ... for travel from 1 January 2027 ... to 31
 *            January 2027"). That makes the daily "is there a new round?"
 *            check a free HTTP fetch and a regex, with no model involved.
 *
 *   tables() flattens every fare table to tab-separated rows. It does not
 *            assume a column order — Singapore Airlines varies it between
 *            cabins, and a parser that hard-codes the layout would break the
 *            first time they reshuffle. Reading the columns is left to the
 *            model, which gets clean rows instead of 150 KB of markup.
 *
 * Both work on the raw string, with no XML or DOM extension. That is
 * deliberate: `ext-dom` is absent from some shared hosts (CloudLinux alt-php
 * ships it as a separate package that the account may not have), and a
 * monthly cron is a bad place to discover a missing extension. The table
 * reader was checked against a DOMDocument implementation on the live page
 * and produces byte-identical output.
 *
 * It is stricter than a real HTML parser in one way: cells must have closing
 * tags. If Singapore Airlines ever serves bare `<td>`s, tables() returns ''
 * and the caller falls back to web search, which is the same path a fetch
 * failure takes.
 */
final class SqPage
{
    /**
     * The attribute part of an opening tag, up to its `>`.
     *
     * Written out rather than `[^>]*` because a quoted attribute value may
     * legally contain `>`: `<td title="a>b">` would otherwise be cut short
     * and leak `b">` into the cell.
     */
    private const ATTRS = '(?:[^>"\']|"[^"]*"|\'[^\']*\')*';

    public function __construct(private string $html) {}

    /**
     * The promotion and travel windows as stated in the terms.
     *
     * @return array{found:bool,cycle:string,bookOpen:string,bookClose:string,travelFrom:string,travelTo:string,discount:int}
     */
    public function cycle(): array
    {
        $text = $this->plainText();
        $none = ['found' => false, 'cycle' => '', 'bookOpen' => '', 'bookClose' => '',
                 'travelFrom' => '', 'travelTo' => '', 'discount' => 0];

        $D = '(\d{1,2}\s+[A-Z][a-z]+\s+\d{4})';

        // The full terms sentence carries all four dates.
        $full = '/tickets\s+must\s+be\s+issued\s+between\s+' . $D . '.{0,60}?\s+and\s+' . $D
              . '.{0,120}?for\s+travel\s+from\s+' . $D . '.{0,60}?\s+to\s+' . $D . '/is';

        if (preg_match($full, $text, $m)) {
            $out = [
                'bookOpen'   => $this->iso($m[1]),
                'bookClose'  => $this->iso($m[2]),
                'travelFrom' => $this->iso($m[3]),
                'travelTo'   => $this->iso($m[4]),
            ];
        } else {
            // Shorter phrasing: "Book your award flight by 31 December 2026 and
            // travel between 1 and 31 January 2027".
            $short = '/Book\s+your\s+award\s+flight\s+by\s+' . $D
                   . '\s+and\s+travel\s+between\s+(\d{1,2})\s+and\s+' . $D . '/is';
            if (!preg_match($short, $text, $m)) {
                return $none;
            }
            $to = $this->iso($m[3]);
            $out = [
                'bookOpen'   => '',
                'bookClose'  => $this->iso($m[1]),
                'travelFrom' => substr($to, 0, 8) . str_pad($m[2], 2, '0', STR_PAD_LEFT),
                'travelTo'   => $to,
            ];
        }

        foreach ($out as $k => $v) {
            if ($v === '' && $k !== 'bookOpen') {
                return $none;
            }
        }

        $from = strtotime($out['travelFrom']);
        if ($from === false) {
            return $none;
        }

        // The discount headline, e.g. "30% off Saver award fares".
        $discount = 0;
        if (preg_match('/(\d{2})%\s*off\s+(?:Saver|Singapore Airlines Saver)/i', $text, $d)) {
            $discount = (int) $d[1];
        }

        return $out + [
            'found'    => true,
            'cycle'    => date('F Y', $from),
            'discount' => $discount,
        ];
    }

    /**
     * Every fare table, flattened to tab-separated rows with a blank line
     * between tables. A table counts as a fare table when at least three of
     * its cells look like a miles figure.
     */
    public function tables(): string
    {
        $out = [];
        $n = 0;

        foreach ($this->between('table', $this->html) as $tableHtml) {
            $rows = [];
            $fareCells = 0;

            foreach ($this->between('tr', $tableHtml) as $rowHtml) {
                $cells = [];
                preg_match_all(
                    '#<(td|th)\b' . self::ATTRS . '>(.*?)</\1\s*>#is',
                    $rowHtml, $found, PREG_SET_ORDER
                );
                foreach ($found as $cell) {
                    $t = $this->cellText($cell[2]);
                    if (preg_match('/^\d{1,3},\d{3}$/', $t)) {
                        $fareCells++;
                    }
                    $cells[] = $t;
                }
                // Drop rows that are entirely empty or all dashes.
                if ($cells !== [] && implode('', array_map(fn($c) => trim($c, " -\u{2013}\u{2014}"), $cells)) !== '') {
                    $rows[] = implode("\t", $cells);
                }
            }

            if ($fareCells >= 3 && count($rows) >= 2) {
                $n++;
                $out[] = "# table {$n}\n" . implode("\n", $rows);
            }
        }

        return implode("\n\n", $out);
    }

    /**
     * The inner HTML of every `<$tag>...</$tag>` in $html.
     *
     * @return list<string>
     */
    private function between(string $tag, string $html): array
    {
        preg_match_all(
            '#<' . $tag . '\b' . self::ATTRS . '>(.*?)</' . $tag . '\s*>#is',
            $html, $m
        );
        return $m[1];
    }

    /** One cell's visible text, matching what a DOM parser's textContent gives. */
    private function cellText(string $inner): string
    {
        // A script or style inside a cell contributes no visible text.
        $inner = preg_replace('#<(script|style)\b[^>]*>.*?</\1\s*>#is', '', $inner) ?? $inner;
        $inner = preg_replace('#<' . self::ATTRS . '>#s', '', $inner) ?? $inner;
        $inner = html_entity_decode($inner, ENT_QUOTES | ENT_HTML5, 'UTF-8');

        // \s without the /u UCP flag leaves U+00A0 alone, which is what a DOM
        // parser does too: &nbsp; survives into the cell text.
        return trim(preg_replace('/\s+/u', ' ', $inner) ?? '');
    }

    /** How many fare tables and data rows were found, for the log. */
    public function summary(): array
    {
        $t = $this->tables();
        if ($t === '') {
            return ['tables' => 0, 'rows' => 0];
        }
        $blocks = explode("\n\n", $t);
        $rows = 0;
        foreach ($blocks as $b) {
            $rows += max(0, substr_count($b, "\n") - 1); // minus the header line
        }
        return ['tables' => count($blocks), 'rows' => $rows];
    }

    private function plainText(): string
    {
        $s = preg_replace('#<(script|style)\b[^>]*>.*?</\1>#is', ' ', $this->html) ?? $this->html;
        $s = strip_tags($s);
        $s = html_entity_decode($s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        // Non-breaking spaces and friends would otherwise defeat \s+ in the patterns.
        $s = preg_replace('/[\x{00A0}\x{2007}\x{202F}]/u', ' ', $s) ?? $s;
        return trim(preg_replace('/\s+/u', ' ', $s) ?? $s);
    }

    private function iso(string $human): string
    {
        $t = strtotime($human);
        return $t === false ? '' : date('Y-m-d', $t);
    }
}
