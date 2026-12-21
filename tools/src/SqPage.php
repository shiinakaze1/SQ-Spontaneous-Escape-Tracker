<?php
declare(strict_types=1);

namespace Escapes;

use DOMDocument;
use DOMElement;
use DOMXPath;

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
 */
final class SqPage
{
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
        $doc = new DOMDocument();
        $prev = libxml_use_internal_errors(true);
        $doc->loadHTML('<?xml encoding="utf-8" ?>' . $this->html);
        libxml_clear_errors();
        libxml_use_internal_errors($prev);

        $xpath = new DOMXPath($doc);
        $out = [];
        $n = 0;

        foreach ($xpath->query('//table') as $table) {
            if (!$table instanceof DOMElement) {
                continue;
            }
            $rows = [];
            $fareCells = 0;

            foreach ($xpath->query('.//tr', $table) as $tr) {
                $cells = [];
                foreach ($xpath->query('./td|./th', $tr) as $cell) {
                    $t = trim(preg_replace('/\s+/u', ' ', (string) $cell->textContent) ?? '');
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
