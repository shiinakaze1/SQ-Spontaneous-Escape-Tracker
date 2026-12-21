<?php
declare(strict_types=1);

namespace Escapes;

/**
 * The gate that decides whether extracted data is allowed near the live site.
 *
 * Nothing here calls the model. It checks the payload against facts we already
 * know about how a Spontaneous Escapes round is shaped, and the strongest of
 * those is arithmetic: Singapore Airlines discounts Saver awards by exactly
 * 30% and Scoot by exactly 15%. A transcription slip in any miles figure
 * almost always breaks that identity, which makes it a far better check than
 * anything the model could tell us about its own confidence.
 */
final class Validator
{
    public const REGIONS = [
        'South East Asia', 'North Asia', 'West Asia',
        'South West Pacific', 'Europe', 'USA',
    ];

    private const CABINS   = ['Y', 'W', 'J'];
    private const AIRLINES = ['SQ', 'TR'];
    private const DIRS     = ['out', 'in', '5th'];

    /** @var list<string> */
    private array $errors = [];
    /** @var list<string> */
    private array $warnings = [];

    /** @param array<string,mixed> $known airport code => gazetteer entry */
    public function __construct(private array $known) {}

    /** @return list<string> */
    public function errors(): array { return $this->errors; }
    /** @return list<string> */
    public function warnings(): array { return $this->warnings; }

    private function fail(string $msg): void { $this->errors[] = $msg; }
    private function warn(string $msg): void { $this->warnings[] = $msg; }

    /**
     * @param array<string,mixed>      $p        the extracted payload
     * @param array<string,mixed>|null $previous the cycle currently live, for comparison
     * @return bool true when the payload is safe to publish
     */
    public function check(array $p, ?array $previous = null): bool
    {
        $this->errors = [];
        $this->warnings = [];

        $this->checkCycle($p);
        $this->checkNewDestinations($p);
        $this->checkRoutes($p);
        if ($previous !== null) {
            $this->compare($p, $previous);
        }

        return $this->errors === [];
    }

    // -- the promotion window ------------------------------------------------

    /** @param array<string,mixed> $p */
    private function checkCycle(array $p): void
    {
        foreach (['cycle', 'bookOpen', 'bookClose', 'travelFrom', 'travelTo', 'sourceUrl'] as $k) {
            if (!isset($p[$k]) || !is_string($p[$k]) || $p[$k] === '') {
                $this->fail("Missing or empty field: {$k}");
            }
        }
        if ($this->errors !== []) {
            return;
        }

        foreach (['bookOpen', 'bookClose', 'travelFrom', 'travelTo'] as $k) {
            if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $p[$k])) {
                $this->fail("{$k} is not an ISO date: {$p[$k]}");
            }
        }
        if ($this->errors !== []) {
            return;
        }

        $open   = strtotime((string) $p['bookOpen']);
        $close  = strtotime((string) $p['bookClose']);
        $from   = strtotime((string) $p['travelFrom']);
        $to     = strtotime((string) $p['travelTo']);

        if ($close <= $open)  { $this->fail('Booking closes on or before it opens.'); }
        if ($to <= $from)     { $this->fail('Travel window ends on or before it starts.'); }
        if ($from < $close)   { $this->fail('Travel starts before booking closes, which no round does.'); }

        // A round covers one calendar month of travel.
        if (date('Y-m', $from) !== date('Y-m', $to)) {
            $this->fail('Travel window straddles two months: ' . $p['travelFrom'] . ' to ' . $p['travelTo']);
        }
        if (date('j', $from) !== '1') {
            $this->warn('Travel window does not start on the 1st: ' . $p['travelFrom']);
        }
        if (date('t', $from) !== date('j', $to)) {
            $this->warn('Travel window does not run to the end of the month: ' . $p['travelTo']);
        }

        // The cycle name must agree with the travel month it claims.
        $expected = date('F Y', $from);
        if (stripos((string) $p['cycle'], date('F', $from)) === false
            || strpos((string) $p['cycle'], date('Y', $from)) === false) {
            $this->fail("Cycle name '{$p['cycle']}' disagrees with the travel window ({$expected}).");
        }

        $d = $p['discount'] ?? null;
        if (!is_array($d) || ($d['SQ'] ?? null) !== 30 || ($d['TR'] ?? null) !== 15) {
            $this->fail('Discounts are not the usual 30% (SQ) and 15% (Scoot). Check the round before publishing.');
        }

        if (!str_starts_with((string) $p['sourceUrl'], 'https://')) {
            $this->fail('sourceUrl is not an https URL.');
        }
    }

    // -- airports we have not seen before ------------------------------------

    /** @param array<string,mixed> $p */
    private function checkNewDestinations(array $p): void
    {
        foreach (($p['newDestinations'] ?? []) as $i => $d) {
            $where = "newDestinations[{$i}]";
            if (!is_array($d)) { $this->fail("{$where} is not an object."); continue; }

            $code = $d['code'] ?? '';
            if (!is_string($code) || !preg_match('/^[A-Z]{3}$/', $code)) {
                $this->fail("{$where}: '{$code}' is not a three-letter airport code.");
                continue;
            }
            if (isset($this->known[$code])) {
                $this->warn("{$where}: {$code} is already known; the existing entry is kept.");
                continue;
            }
            foreach (['city', 'country'] as $k) {
                if (!isset($d[$k]) || !is_string($d[$k]) || $d[$k] === '') {
                    $this->fail("{$where}: missing {$k}.");
                }
            }
            if (!in_array($d['region'] ?? '', self::REGIONS, true)) {
                $this->fail("{$where}: region '" . ($d['region'] ?? '') . "' is not one of " . implode(', ', self::REGIONS) . '.');
            }
            $lat = $d['lat'] ?? null;
            $lon = $d['lon'] ?? null;
            if (!is_numeric($lat) || $lat < -90 || $lat > 90) {
                $this->fail("{$where}: latitude {$lat} is out of range.");
            }
            if (!is_numeric($lon) || $lon < -180 || $lon > 180) {
                $this->fail("{$where}: longitude {$lon} is out of range.");
            }
            if (is_numeric($lat) && is_numeric($lon) && abs((float) $lat) < 0.01 && abs((float) $lon) < 0.01) {
                $this->fail("{$where}: coordinates are 0,0, which is the Atlantic.");
            }
            // Coordinates come from the model and nothing here can confirm them.
            $this->warn("New airport {$code} ({$d['city']}, {$d['country']}) at "
                . "{$lat}, {$lon} — check it lands in the right place on the map.");
        }
    }

    // -- the fares themselves ------------------------------------------------

    /** @param array<string,mixed> $p */
    private function checkRoutes(array $p): void
    {
        $routes = $p['routes'] ?? null;
        if (!is_array($routes) || $routes === []) {
            $this->fail('No routes in the payload.');
            return;
        }
        if (count($routes) < 40) {
            $this->fail('Only ' . count($routes) . ' fares found. A real round has well over a hundred, so the extraction is incomplete.');
        }

        $codes = $this->known;
        foreach (($p['newDestinations'] ?? []) as $d) {
            if (is_array($d) && isset($d['code'])) {
                $codes[$d['code']] = $d;
            }
        }

        $travelDays = (int) date('t', strtotime((string) ($p['travelFrom'] ?? 'now')));
        if ($travelDays < 28) { $travelDays = 31; }

        $seen = [];
        foreach ($routes as $i => $r) {
            $where = "routes[{$i}]";
            if (!is_array($r)) { $this->fail("{$where} is not an object."); continue; }

            $code    = (string) ($r['code'] ?? '');
            $dir     = (string) ($r['dir'] ?? '');
            $cabin   = (string) ($r['cabin'] ?? '');
            $airline = (string) ($r['airline'] ?? '');

            if (!isset($codes[$code])) {
                $this->fail("{$where}: unknown airport '{$code}'. Add it to newDestinations or fix the code.");
            }
            if (!in_array($dir, self::DIRS, true))         { $this->fail("{$where}: direction '{$dir}' is not out, in or 5th."); }
            if (!in_array($cabin, self::CABINS, true))     { $this->fail("{$where}: cabin '{$cabin}' is not Y, W or J."); }
            if (!in_array($airline, self::AIRLINES, true)) { $this->fail("{$where}: airline '{$airline}' is not SQ or TR."); }

            // Scoot is a single-cabin airline in this promotion.
            if ($airline === 'TR' && $cabin !== 'Y') {
                $this->fail("{$where}: Scoot fare in cabin {$cabin}; Scoot only sells Economy here.");
            }

            if ($dir === '5th') {
                $origin = (string) ($r['origin'] ?? '');
                if (!isset($codes[$origin])) {
                    $this->fail("{$where}: fifth-freedom sector has an unknown origin '{$origin}'.");
                } elseif ($origin === $code) {
                    $this->fail("{$where}: origin and destination are both {$code}.");
                }
            }

            $key = "{$code}|{$dir}|{$cabin}|{$airline}";
            if (isset($seen[$key])) {
                $this->fail("{$where}: duplicate of routes[{$seen[$key]}] ({$key}).");
            }
            $seen[$key] = $i;

            $this->checkPricing($where, $r, $airline);
            $this->checkBlackout($where, (string) ($r['blackout'] ?? ''), $travelDays);

            $flights = $r['flights'] ?? '';
            if (!is_string($flights) || trim($flights) === '') {
                $this->fail("{$where}: no eligible flights listed.");
            }
        }
    }

    /**
     * The arithmetic gate. This is the check that catches a mistyped digit.
     * @param array<string,mixed> $r
     */
    private function checkPricing(string $where, array $r, string $airline): void
    {
        $miles = $r['miles'] ?? null;
        $saver = $r['saver'] ?? null;

        if (!is_int($miles) || !is_int($saver)) {
            $this->fail("{$where}: miles and saver must both be whole numbers.");
            return;
        }
        if ($miles <= 0 || $saver <= 0) {
            $this->fail("{$where}: miles ({$miles}) and saver ({$saver}) must be positive.");
            return;
        }
        if ($miles >= $saver) {
            $this->fail("{$where}: discounted price {$miles} is not below the Saver price {$saver}.");
            return;
        }
        if ($saver > 200000) {
            $this->fail("{$where}: Saver price {$saver} is implausibly high.");
        }

        $expectedPct = $airline === 'SQ' ? 30 : 15;
        $expected    = (int) round($saver * (100 - $expectedPct) / 100);

        if ($miles !== $expected) {
            // Report the gap in miles, not as a percentage: a one-mile error
            // still rounds to "30% off" and reads as though nothing is wrong.
            $off = $miles - $expected;
            $this->fail(sprintf(
                '%s: %s fares are exactly %d%% off, so %s Saver miles must price at %s. '
                . 'This row says %s, which is %s%s. One of the two figures is wrong.',
                $where, $airline, $expectedPct,
                number_format($saver), number_format($expected), number_format($miles),
                $off > 0 ? '+' : '-', number_format(abs($off))
            ));
        }
    }

    private function checkBlackout(string $where, string $spec, int $travelDays): void
    {
        if ($spec === '') {
            return;
        }
        if (!preg_match('/^\d{1,2}(-\d{1,2})?(,\d{1,2}(-\d{1,2})?)*$/', $spec)) {
            $this->fail("{$where}: blackout '{$spec}' is not in the form 1-5,10,22-24.");
            return;
        }
        $count = 0;
        foreach (explode(',', $spec) as $part) {
            $bits = explode('-', $part);
            $a = (int) $bits[0];
            $b = isset($bits[1]) ? (int) $bits[1] : $a;
            if ($a < 1 || $b > $travelDays) {
                $this->fail("{$where}: blackout '{$part}' falls outside days 1-{$travelDays}.");
                return;
            }
            if ($b < $a) {
                $this->fail("{$where}: blackout range '{$part}' runs backwards.");
                return;
            }
            $count += $b - $a + 1;
        }
        if ($count >= $travelDays) {
            $this->fail("{$where}: every day of the month is blacked out, so the fare is not bookable.");
        }
    }

    // -- sanity against the round currently live -----------------------------

    /**
     * @param array<string,mixed> $p
     * @param array<string,mixed> $prev
     */
    private function compare(array $p, array $prev): void
    {
        $now  = count($p['routes'] ?? []);
        $then = count($prev['routes'] ?? []);
        if ($then > 0) {
            $change = ($now - $then) / $then;
            if (abs($change) > 0.4) {
                $this->warn(sprintf(
                    'Fare count moved from %d to %d (%+.0f%%). Rounds do vary, but that is a big jump — worth a look.',
                    $then, $now, $change * 100
                ));
            }
        }
        if (($p['cycle'] ?? '') === ($prev['cycle'] ?? '')) {
            $this->fail("Extracted cycle '{$p['cycle']}' is the one already published. No new round yet.");
        }
    }
}
