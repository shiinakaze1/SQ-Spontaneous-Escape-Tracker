<?php
declare(strict_types=1);

namespace Escapes;

use Anthropic\Client;
use Anthropic\Lib\Streaming\MessageAccumulator;

/**
 * Turns the published rounds into the JSON the site is built from.
 *
 * The two airlines are reached differently, because they behave differently:
 *
 *   Singapore Airlines  the promotion page is fetched directly and its tables
 *                       parsed to tab-separated rows before the model sees
 *                       them. Authoritative, and ~10 KB of rows instead of
 *                       150 KB of markup.
 *
 *   Scoot               flyscoot.com returns 403 at the edge to everything
 *                       that is not a browser session, so its fares come from
 *                       web search over sites that reproduce the tables.
 *
 * Both streams go into a single structuring call, which is the only place a
 * model transcribes a number. Web search also stands in for Singapore
 * Airlines if its page ever moves or starts refusing us.
 */
final class Extractor
{
    private const MODEL = 'claude-opus-5-5';

    // List prices for MODEL, dollars per million tokens, used only to put a
    // figure in the log. The Usage page in the console is authoritative.
    private const USD_PER_M_IN  = 4.00;
    private const USD_PER_M_OUT = 20.00;

    /**
     * How many web searches the gathering step may make.
     *
     * This is the single biggest cost lever in the whole updater, and it is
     * not linear: every result stays in the conversation and is re-sent on
     * each following turn, so the input-token bill grows with roughly the
     * square of this number. A measured run at 25 spent 964,941 input tokens
     * on one search call, about $3.86 of a $4.77 run. The Scoot tables are
     * reproduced on a handful of sites; six attempts find them or they are
     * not there.
     */
    private const SEARCH_MAX_USES = 6;

    // Gathering, not reasoning. Lower effort also means fewer and more
    // consolidated tool calls, which is the same lever as the one above.
    private const SEARCH_EFFORT = 'medium';

    // Server-side fallback keeps a safety-classifier refusal from killing the
    // monthly run. Remove `fallbacks:` and this beta string together if your
    // installed SDK predates the parameter.
    private const BETAS = ['server-side-fallback-2026-07-01'];

    /**
     * Tokens billed so far this process.
     *
     * Static because the failure path needs them: when a run throws after
     * paying for a search, the handler is outside this object and still has
     * to be able to say what the attempt cost.
     */
    private static int $inTokens = 0;
    private static int $outTokens = 0;

    public function __construct(
        private Client $client,
        private Logger $log,
    ) {}

    /**
     * What this run has spent so far.
     *
     * @return array{in:int,out:int,usd:float}
     */
    public static function usage(): array
    {
        return [
            'in'  => self::$inTokens,
            'out' => self::$outTokens,
            'usd' => self::$inTokens  / 1e6 * self::USD_PER_M_IN
                   + self::$outTokens / 1e6 * self::USD_PER_M_OUT,
        ];
    }

    /**
     * Web search for one airline's tables. Used for Scoot every month, and for
     * Singapore Airlines only when the direct fetch has failed.
     *
     * @param  list<string> $knownCodes
     */
    public function search(string $airline, string $expectCycle, array $knownCodes): string
    {
        $isScoot = $airline === 'Scoot';
        $site    = $isScoot ? 'flyscoot.com' : 'singaporeair.com';
        $pct     = $isScoot ? '15%' : '30%';

        $system = <<<SYS
        You research the KrisFlyer Spontaneous Escapes promotion, a monthly
        discount on Saver award seats run by Singapore Airlines and Scoot. A
        new round is published mid-month covering travel in the month that
        follows, and booking closes at the end of the publishing month.

        Report only what the sources say. Never estimate a miles figure, never
        fill a gap from memory, and never carry a number over from a previous
        round. If a table is cut off or two sources disagree, say so plainly.
        These figures are published onward to someone planning real bookings,
        so an answer that admits a gap is far more useful than a complete one
        that guesses.
        SYS;

        $prompt = <<<TXT
        Find the {$airline} half of the KrisFlyer Spontaneous Escapes round on
        sale right now. Today is {$this->today()}; we expect {$expectCycle},
        but trust the sources over that.

        {$site} blocks automated requests, so rely on sites that reproduce the
        tables in full. Prefer a complete reproduction over one listing only
        highlights, and cross-check the headline figures against a second
        source.

        Report only {$airline}-operated fares — the other airline is handled
        separately and duplicates cause problems downstream.

        For every fare give:
          - destination city and its three-letter airport code
          - direction: from Singapore, to Singapore, or a sector touching
            neither (name both endpoints for those)
          - cabin (Scoot sells Economy only here)
          - the discounted miles AND the usual Saver miles — {$airline} fares
            are {$pct} below Saver, so if a pair you have read does not work
            out to that, you have misread one of them
          - eligible flight numbers
          - blackout dates exactly as written, or "none"

        Reproduce every row. Do not summarise or truncate. State the booking
        window and the travel window.

        End with a line beginning "FOUND:" reading yes or no.

        Airports already in our data: {$this->wrap(implode(', ', $knownCodes))}
        TXT;

        $this->log->info("Web search for the {$airline} tables ({$expectCycle}).");

        $message = $this->send(
            system: $system,
            prompt: $prompt,
            maxTokens: 64000,
            effort: self::SEARCH_EFFORT,
            tools: [[
                'type'    => 'web_search_20260318',
                'name'    => 'web_search',
                'maxUses' => self::SEARCH_MAX_USES,
            ]],
        );

        $text = $this->textOf($message);
        $this->log->info(sprintf(
            '%s search done: %s (%d in / %d out tokens)',
            $airline,
            preg_match('/^FOUND:\s*yes/im', $text) ? 'found' : 'nothing found',
            $message->usage->inputTokens,
            $message->usage->outputTokens,
        ));

        return preg_match('/^FOUND:\s*yes/im', $text) ? $text : '';
    }

    /**
     * The one call that transcribes numbers. Takes whatever sources we have
     * and returns the site's JSON.
     *
     * @param  string              $sqTables   tab-separated rows from the official page, or ''
     * @param  string              $sqSearch   search text for Singapore Airlines, or ''
     * @param  string              $scootText  search text for Scoot, or ''
     * @param  array<string,mixed> $gazetteer
     * @return array<string,mixed>
     */
    public function structure(string $sqTables, string $sqSearch, string $scootText, array $gazetteer): array
    {
        $codes   = implode(', ', array_keys($gazetteer));
        $regions = implode(', ', Validator::REGIONS);

        $sources = [];
        if ($sqTables !== '') {
            $sources[] = "=== SOURCE A: the official Singapore Airlines tables ===\n"
                . "Parsed straight from singaporeair.com. Authoritative: where this\n"
                . "disagrees with anything else, this wins. Rows are tab-separated and\n"
                . "the column order varies between tables, so read each header row.\n"
                . "A cell of \"-\" means that cabin is not offered on that route.\n\n"
                . $sqTables;
        }
        if ($sqSearch !== '') {
            $sources[] = "=== SOURCE B: Singapore Airlines, from web search ===\n"
                . "The official page could not be read this run, so this is second-hand.\n\n"
                . $sqSearch;
        }
        if ($scootText !== '') {
            $sources[] = "=== SOURCE C: Scoot, from web search ===\n"
                . "flyscoot.com blocks automated requests, so Scoot fares are always\n"
                . "second-hand. Treat these as less reliable than Source A.\n\n"
                . $scootText;
        }

        $system = <<<SYS
        You convert published airline award tables into strict JSON. You are
        transcribing, not interpreting: every number in your output must appear
        in the source text you are given. If a figure is missing or unclear,
        leave that fare out rather than inventing one. A wrong digit reaches
        someone planning a real booking, so omission is always the better
        error.
        SYS;

        $body = implode("\n\n", $sources);

        $prompt = <<<TXT
        Convert the sources below into the JSON schema you have been given.

        One object per airport + direction + cabin + airline. A row offering
        both Economy and Business in both directions becomes four objects.

        Fields:
        - "dir": "out" for Singapore to the destination, "in" for the
          destination to Singapore, "5th" for a sector touching neither — then
          "origin" is the true origin airport code, otherwise null.
          A row reading "Singapore to Brunei" is out; "Brunei to Singapore" is
          in; "Los Angeles to Tokyo Narita" is 5th with origin LAX.
        - "cabin": Y Economy, W Premium Economy, J Business. In the official
          tables the cabin is named in the column header, not the row.
        - "airline": SQ or TR. Everything in Source A is SQ. Scoot is always Y.
        - "miles" the discounted price, "saver" the usual Saver price, both
          whole numbers without commas. SQ fares are exactly 30% below Saver
          and Scoot fares exactly 15%. If a pair does not work out to that, you
          have misread one — re-read the source rather than adjusting a number
          to fit. Where a source gives only the discounted price, compute the
          Saver price from the exact percentage.
        - "blackout": days of the travel month as "1-5,10,22-24", no spaces and
          no month name. "1-11 January, 14 January 2027" becomes "1-11,14".
          Use "" for none, and for a cell reading "-".
        - "flights": as written, or "All flights".
        - Skip any row whose cabin cell is "-": that cabin is not offered.

        Put any airport NOT in this list into "newDestinations" with its city,
        country, region and coordinates:
        {$this->wrap($codes)}
        "region" must be one of: {$regions}
        Use the airport's own IATA code. Phnom Penh is PNH, Siem Reap is SAI.

        Transcribe every fare.

        {$body}
        TXT;

        $this->log->info(sprintf(
            'Structuring %s KB from %d source(s).',
            number_format(strlen($body) / 1024, 1), count($sources)
        ));

        $message = $this->send(
            system: $system,
            prompt: $prompt,
            maxTokens: 128000,
            effort: 'high',
            schema: $this->schema(),
        );

        $this->log->info(sprintf(
            'Structuring done (%d in / %d out tokens).',
            $message->usage->inputTokens,
            $message->usage->outputTokens,
        ));

        $json = $this->textOf($message);
        $data = json_decode($json, true);
        if (!is_array($data)) {
            throw new \RuntimeException(
                'The model did not return valid JSON: ' . json_last_error_msg()
                . ' — first 400 characters: ' . substr($json, 0, 400)
            );
        }
        return $data;
    }

    // -- request plumbing ----------------------------------------------------

    /**
     * @param  list<array<string,mixed>>|null $tools
     * @param  array<string,mixed>|null       $schema
     */
    private function send(
        string $system,
        string $prompt,
        int $maxTokens,
        string $effort,
        ?array $tools = null,
        ?array $schema = null,
    ): object {
        $outputConfig = ['effort' => $effort];
        if ($schema !== null) {
            $outputConfig['format'] = ['type' => 'json_schema', 'schema' => $schema];
        }

        $args = [
            'model'        => self::MODEL,
            'maxTokens'    => $maxTokens,
            'system'       => $system,
            'messages'     => [['role' => 'user', 'content' => $prompt]],
            'outputConfig' => $outputConfig,
            'fallbacks'    => 'default',
            'betas'        => self::BETAS,
        ];
        if ($tools !== null) {
            $args['tools'] = $tools;
        }

        $stream = $this->client->beta->messages->createStream(...$args);

        $accumulator = MessageAccumulator::forBetaMessages();
        foreach ($stream as $event) {
            $accumulator->accumulate($event);
        }
        if (!$accumulator->isComplete()) {
            throw new \RuntimeException('The response stream ended early; nothing was published.');
        }

        $message = $accumulator->message();
        self::$inTokens  += $message->usage->inputTokens;
        self::$outTokens += $message->usage->outputTokens;

        if ($message->stopReason === 'refusal') {
            $category = $message->stopDetails->category ?? 'unknown';
            throw new \RuntimeException("The request was declined (category: {$category}).");
        }
        if ($message->stopReason === 'max_tokens') {
            throw new \RuntimeException(
                'The response hit the token ceiling and is truncated, so it was not used. '
                . 'Raise maxTokens in Extractor::structure.'
            );
        }

        return $message;
    }

    private function textOf(object $message): string
    {
        $out = '';
        foreach ($message->content as $block) {
            if ($block->type === 'text') {
                $out .= $block->text;
            }
        }
        return trim($out);
    }

    /** @return array<string,mixed> */
    private function schema(): array
    {
        return [
            'type' => 'object',
            'properties' => [
                'cycle'      => ['type' => 'string', 'description' => 'Travel month and year, e.g. "February 2027"'],
                'bookOpen'   => ['type' => 'string', 'description' => 'ISO date booking opens'],
                'bookClose'  => ['type' => 'string', 'description' => 'ISO date booking closes'],
                'travelFrom' => ['type' => 'string', 'description' => 'ISO date travel may start'],
                'travelTo'   => ['type' => 'string', 'description' => 'ISO date travel must finish'],
                'sourceUrl'  => ['type' => 'string', 'description' => 'Official Singapore Airlines promotion page'],
                'discount'   => [
                    'type' => 'object',
                    'properties' => ['SQ' => ['type' => 'integer'], 'TR' => ['type' => 'integer']],
                    'required' => ['SQ', 'TR'],
                    'additionalProperties' => false,
                ],
                'newDestinations' => [
                    'type' => 'array',
                    'description' => 'Only airports absent from the supplied list',
                    'items' => [
                        'type' => 'object',
                        'properties' => [
                            'code'    => ['type' => 'string'],
                            'city'    => ['type' => 'string'],
                            'country' => ['type' => 'string'],
                            'region'  => ['type' => 'string', 'enum' => Validator::REGIONS],
                            'lat'     => ['type' => 'number'],
                            'lon'     => ['type' => 'number'],
                        ],
                        'required' => ['code', 'city', 'country', 'region', 'lat', 'lon'],
                        'additionalProperties' => false,
                    ],
                ],
                'routes' => [
                    'type' => 'array',
                    'items' => [
                        'type' => 'object',
                        'properties' => [
                            'code'     => ['type' => 'string', 'description' => 'Destination IATA code'],
                            'dir'      => ['type' => 'string', 'enum' => ['out', 'in', '5th']],
                            'cabin'    => ['type' => 'string', 'enum' => ['Y', 'W', 'J']],
                            'airline'  => ['type' => 'string', 'enum' => ['SQ', 'TR']],
                            'miles'    => ['type' => 'integer', 'description' => 'Discounted price'],
                            'saver'    => ['type' => 'integer', 'description' => 'Usual Saver price'],
                            'flights'  => ['type' => 'string'],
                            'blackout' => ['type' => 'string', 'description' => 'e.g. 1-5,10,22-24 or empty'],
                            'origin'   => ['type' => ['string', 'null'], 'description' => 'Origin for a 5th-freedom sector, else null'],
                        ],
                        'required' => ['code', 'dir', 'cabin', 'airline', 'miles', 'saver', 'flights', 'blackout', 'origin'],
                        'additionalProperties' => false,
                    ],
                ],
            ],
            'required' => ['cycle', 'bookOpen', 'bookClose', 'travelFrom', 'travelTo', 'sourceUrl', 'discount', 'newDestinations', 'routes'],
            'additionalProperties' => false,
        ];
    }

    private function today(): string { return date('j F Y'); }

    private function wrap(string $s): string { return wordwrap($s, 76, "\n        ", false); }
}
