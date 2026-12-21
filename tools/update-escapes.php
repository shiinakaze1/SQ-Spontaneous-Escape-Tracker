<?php
declare(strict_types=1);

/**
 * Refreshes data/escapes.js with the current Spontaneous Escapes round.
 *
 * Two things can happen on a run. If the round on the site has stopped
 * accepting bookings, its fares are cleared and the page switches to saying no
 * round is open. If Singapore Airlines has published a new round, it is
 * extracted, validated and published.
 *
 * Meant for cron, run daily all month. Singapore Airlines publishes mid-month
 * without announcing a day, so the job hunts from the 1st and stands itself
 * down as soon as it has the round this month publishes — the back half of
 * each month then costs nothing and makes no requests. The target rolls
 * forward on the 1st, so the hunt restarts by itself.
 *
 * Nothing reaches data/escapes.js unless it passes every check in Validator.
 * On failure the live file is left exactly as it was.
 *
 *   php tools/update-escapes.php                     normal run
 *   php tools/update-escapes.php --check             fetch and report only, no API calls
 *   php tools/update-escapes.php --dry-run           do everything but write
 *   php tools/update-escapes.php --fixture=FILE      skip the API, use saved JSON
 *   php tools/update-escapes.php --force             republish the current cycle
 *   php tools/update-escapes.php --dump              clear the site to "no round open"
 *   php tools/update-escapes.php --allow-spend       ignore the daily paid-run cap, once
 *   php tools/update-escapes.php --expect=2027-02    override the month to look for
 *   php tools/update-escapes.php --verbose           also print to the terminal
 *
 * Requires PHP 8.2 or newer (the page reader alone needs only 8.0; the floor
 * comes from the Anthropic SDK's dependencies).
 */

namespace Escapes;

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("This script is for the command line.\n");
}
if (PHP_VERSION_ID < 80100) {
    fwrite(STDERR, "PHP 8.1 or newer is required; this is " . PHP_VERSION . ".\n");
    exit(1);
}

$root = dirname(__DIR__);

require_once __DIR__ . '/src/Logger.php';
require_once __DIR__ . '/src/Fetcher.php';
require_once __DIR__ . '/src/SqPage.php';
require_once __DIR__ . '/src/Validator.php';
require_once __DIR__ . '/src/Writer.php';
require_once __DIR__ . '/src/Extractor.php';

$configFile = __DIR__ . '/config.php';
if (!is_file($configFile)) {
    fwrite(STDERR, "No tools/config.php. Copy tools/config.example.php to tools/config.php and fill it in.\n");
    exit(1);
}
$config = require $configFile;

// Every date this script reasons about belongs to Singapore: the booking
// deadline is 11.59pm SGT, the travel month is a Singapore month, and the
// round is published on a Singapore afternoon. Shared hosts commonly run UTC,
// which would roll the month over eight hours early and move the hunt window
// by a day. Pin it rather than inherit it.
date_default_timezone_set($config['timezone'] ?? 'Asia/Singapore');

// -- arguments ---------------------------------------------------------------

$opts = [
    'dry-run' => false, 'force' => false, 'verbose' => false, 'check' => false,
    'dump'    => false, 'allow-spend' => false,
    'fixture' => null,  'expect' => null,
];
foreach (array_slice($argv, 1) as $arg) {
    if ($arg === '--dry-run')      { $opts['dry-run'] = true; }
    elseif ($arg === '--force')    { $opts['force'] = true; }
    elseif ($arg === '--verbose')  { $opts['verbose'] = true; }
    elseif ($arg === '--check')    { $opts['check'] = true; }
    elseif ($arg === '--dump')     { $opts['dump'] = true; }
    elseif ($arg === '--allow-spend') { $opts['allow-spend'] = true; }
    elseif (str_starts_with($arg, '--fixture=')) { $opts['fixture'] = substr($arg, 10); }
    elseif (str_starts_with($arg, '--expect='))  { $opts['expect']  = substr($arg, 9); }
    else {
        fwrite(STDERR, "Unknown option: {$arg}\n");
        exit(1);
    }
}

$log = new Logger($config['logFile'], $opts['verbose']);

// -- one run at a time -------------------------------------------------------

$lockFile = $config['stateDir'] . '/update.lock';
@mkdir($config['stateDir'], 0775, true);
$lock = fopen($lockFile, 'c');
if ($lock === false || !flock($lock, LOCK_EX | LOCK_NB)) {
    $log->warn('Another run is already in progress; exiting.');
    exit(0);
}

$exit = 0;
try {
    $exit = run($config, $opts, $log, $root);
} catch (\Throwable $e) {
    $log->error(get_class($e) . ': ' . $e->getMessage());
    $spent = Extractor::usage();
    if ($spent['in'] > 0) {
        $log->error(sprintf(
            'It had already spent about $%.2f (%s in / %s out tokens) before this.',
            $spent['usd'], number_format($spent['in']), number_format($spent['out'])
        ));
    }
    notify($config, $log, 'Spontaneous Escapes update failed', implode("\n\n", [
        'The monthly update did not complete. The site is unchanged.',
        $e->getMessage(),
        "--- log ---\n" . $log->transcript(),
    ]));
    $exit = 1;
} finally {
    flock($lock, LOCK_UN);
    fclose($lock);
}

exit($exit);


// ============================================================================

/**
 * @param array<string,mixed> $config
 * @param array<string,mixed> $opts
 */
function run(array $config, array $opts, Logger $log, string $root): int
{
    $gazetteerFile = __DIR__ . '/airports.json';
    $gazetteer = json_decode((string) file_get_contents($gazetteerFile), true);
    if (!is_array($gazetteer)) {
        throw new \RuntimeException("Could not read {$gazetteerFile}.");
    }

    $lastFile = $config['stateDir'] . '/last-cycle.json';
    $previous = is_file($lastFile)
        ? json_decode((string) file_get_contents($lastFile), true)
        : null;
    if (!is_array($previous)) {
        $previous = null;
    }

    // ---- --dump: clear the site on demand ----------------------------------
    //
    // The automatic clear below only fires once booking has really closed, so
    // the "no round open" page is otherwise unseeable for most of the month.
    // This does the same thing on request. It stops the run afterwards: the
    // point is to look at the empty page, not to spend a dollar refilling it a
    // second later.

    if ($opts['dump']) {
        if ($previous === null) {
            $log->info('Nothing to clear: no round has been published yet.');
        } elseif (isDormant($config['dataFile'])) {
            $log->info('Already clear: the site is showing "no round open".');
        } elseif ($opts['dry-run']) {
            $log->info(sprintf(
                'Dry run: would clear the %d fares of the %s round and switch the page to "no round open".',
                count($previous['routes'] ?? []), $previous['cycle'] ?? 'current'
            ));
        } else {
            dumpData($config, $log, $gazetteer, $previous, true);
            $log->warn('This does not undo itself: the daily run stands down while the round it '
                . 'last published is still current. Restore with '
                . '--fixture=tools/fixtures/jan-2027.json --force, or --force to fetch it again.');
        }
        return 0;
    }

    // ---- has the round we are showing stopped being bookable? --------------
    //
    // Booking shuts on the last day of the month a round was published in,
    // before its travel month even begins. From that moment every fare on the
    // site is unbuyable, and for the fortnight or so until the next round
    // appears there is genuinely nothing to show. Clear the data rather than
    // leave up prices nobody can act on. The hunt below then carries on in the
    // same run, so a round published today is still picked up today.

    if ($previous !== null && !$opts['check'] && !empty($previous['bookClose'])) {
        $closed = strtotime($previous['bookClose'] . ' 23:59:59 +0800');
        if ($closed !== false && time() > $closed && !isDormant($config['dataFile'])) {
            if ($opts['dry-run']) {
                $log->info(sprintf(
                    'Dry run: booking for %s closed on %s, so a real run would clear its %d '
                    . 'fares and switch the page to "no round open".',
                    $previous['cycle'] ?? 'the previous round',
                    $previous['bookClose'],
                    count($previous['routes'] ?? [])
                ));
            } else {
                dumpData($config, $log, $gazetteer, $previous);
            }
        }
    }

    // ---- already found this month's round? ----------------------------------
    //
    // Singapore Airlines publishes mid-month for the month that follows, so a
    // run in January is waiting for the February round. Once that is live
    // there is nothing left to look for until the 1st, when the target rolls
    // forward on its own. Checking this before the fetch means the back half
    // of every month costs nothing and makes no requests at all.

    if ($previous !== null && !$opts['force'] && !$opts['check'] && $opts['fixture'] === null) {
        $target = date('F Y', (int) strtotime('first day of next month'));
        if (strcasecmp(trim((string) $previous['cycle']), $target) === 0) {
            $log->info(
                'Already holding the ' . $target . ' round, which is what this month publishes. '
                . 'Standing down until ' . date('j F', (int) strtotime('first day of next month')) . '.'
            );
            return 0;
        }
        $log->info('Waiting for the ' . $target . ' round; currently holding ' . $previous['cycle'] . '.');
    }

    // ---- too early in the month to be looking? ------------------------------
    //
    // Singapore Airlines publishes from mid-month onwards, so a fetch on the
    // 3rd is asking a question whose answer cannot yet be yes. Skipping the
    // first half of the month costs nothing in coverage and removes the only
    // way an early-month run can spend: an unreadable page sends the run to
    // the paid web-search fallback, and between rounds an unreadable page is
    // exactly what you might get.
    //
    // This sits after the clear-out above on purpose. The 1st is when the
    // expired round has to come off the site, and that is local work with no
    // network and no model behind it.

    $huntFrom = (int) ($config['huntFromDay'] ?? 14);
    if ($huntFrom > 1 && !$opts['force'] && !$opts['check'] && $opts['fixture'] === null
        && (int) date('j') < $huntFrom) {
        $log->info(sprintf(
            'Day %d: too early to look. Singapore Airlines publishes from mid-month, so the hunt '
            . 'starts on the %dth. Nothing fetched, nothing spent.',
            (int) date('j'), $huntFrom
        ));
        return 0;
    }

    // ---- get a payload, from a fixture or from the model --------------------

    if ($opts['fixture'] !== null) {
        $log->info('Using fixture ' . $opts['fixture'] . ' — no API calls.');
        $payload = json_decode((string) file_get_contents($opts['fixture']), true);
        if (!is_array($payload)) {
            throw new \RuntimeException('Fixture is not valid JSON: ' . $opts['fixture']);
        }
    } else {
        // --- step 1: read the official page. Free, and it settles whether
        //     there is anything new before a single token is spent.
        $fetcher = new Fetcher($log, $config['userAgent'] ?? Fetcher::BROWSER_UA);
        $sqUrl   = $config['sqUrl'] ?? 'https://www.singaporeair.com/en_UK/sg/ppsclub-krisflyer/krisflyer-spontaneous-escapes/';

        $sqTables = '';
        $pageCycle = ['found' => false];
        $fetched = $fetcher->get($sqUrl);

        if ($fetched['ok']) {
            @file_put_contents($config['stateDir'] . '/last-sq-page.html', $fetched['body']);
            $page = new SqPage($fetched['body']);
            $pageCycle = $page->cycle();
            $sum = $page->summary();
            $sqTables = $page->tables();
            $log->info(sprintf(
                'Official page: %s, %d fare tables, %d rows.',
                $pageCycle['found'] ? $pageCycle['cycle'] . ' (book by ' . $pageCycle['bookClose'] . ')' : 'cycle not parsed',
                $sum['tables'], $sum['rows']
            ));
            if ($sqTables === '') {
                $log->warn('No fare tables found in the page; falling back to web search for Singapore Airlines.');
            }
        } else {
            $log->warn('Could not read the official page (' . $fetched['error'] . '). Falling back to web search.');
        }

        // Does the page already show the round we have published?
        // --check falls through to the fuller report below instead of exiting.
        if ($pageCycle['found'] && !$opts['force'] && !$opts['check'] && $previous !== null
            && strcasecmp(trim($pageCycle['cycle']), trim((string) $previous['cycle'])) === 0) {
            $log->info('Official page still shows ' . $pageCycle['cycle'] . ', which is already live. Nothing to do, nothing spent.');
            return 0;
        }

        if ($opts['check']) {
            $target = date('F Y', (int) strtotime('first day of next month'));
            $log->info('This month publishes the ' . $target . ' round.');
            $log->info($previous !== null
                ? 'Currently holding: ' . $previous['cycle'] . '.'
                : 'Nothing published yet.');
            $log->info($pageCycle['found']
                ? 'Official page shows: ' . $pageCycle['cycle'] . '. '
                  . (($previous !== null && strcasecmp(trim((string) $previous['cycle']), trim($pageCycle['cycle'])) === 0)
                      ? 'Same as what is live, so a real run would exit here.'
                      : 'Run without --check to publish it.')
                : 'Could not determine the cycle from the page.');
            if ($previous !== null && !empty($previous['bookClose'])) {
                $closed = strtotime($previous['bookClose'] . ' 23:59:59 +0800');
                $dormant = isDormant($config['dataFile']);
                $log->info($closed !== false && time() > $closed
                    ? 'Booking for ' . $previous['cycle'] . ' closed on ' . $previous['bookClose'] . '. '
                      . ($dormant
                          ? 'The site already says no round is open.'
                          : 'A real run would clear the site to "no round open".')
                    : 'Booking for ' . $previous['cycle'] . ' stays open until ' . $previous['bookClose'] . '.');
            }
            return 0;
        }

        // --- step 2: from here on we spend money.
        //
        // Everything above is free. Past this line every run costs real
        // credit, so a misconfigured or forgotten cron job can bill the
        // account repeatedly with nothing to show for it: --force skips the
        // stand-down, and --dry-run returns before the state file that would
        // stop a repeat is ever written. The cap is the backstop, applied
        // below once the free checks have passed: a missing autoloader or an
        // unset key costs nothing, so neither should cost a slot.
        $autoload = $config['autoload'] ?? ($root . '/vendor/autoload.php');
        if (!is_file($autoload)) {
            throw new \RuntimeException(
                "Composer autoloader not found at {$autoload}. Run: cd tools && composer install"
            );
        }
        require_once $autoload;

        if (!empty($config['apiKey'])) {
            putenv('ANTHROPIC_API_KEY=' . $config['apiKey']);
            $_ENV['ANTHROPIC_API_KEY'] = $config['apiKey'];
        }
        if (getenv('ANTHROPIC_API_KEY') === false || getenv('ANTHROPIC_API_KEY') === '') {
            throw new \RuntimeException('No API key. Set apiKey in tools/config.php or ANTHROPIC_API_KEY in the environment.');
        }

        $expect = $pageCycle['found'] ? $pageCycle['cycle'] : expectedCycle($opts['expect'], $previous);
        $log->info('Building the ' . $expect . ' round.');

        // Last free line. The next one bills.
        spendGuard($config, $log, $opts);

        $extractor = new Extractor(new \Anthropic\Client(), $log);
        $codes = array_keys($gazetteer);

        // Singapore Airlines: search only if the direct read gave us nothing.
        $sqSearch = $sqTables === '' ? $extractor->search('Singapore Airlines', $expect, $codes) : '';

        // Scoot: always search — flyscoot.com blocks us at the edge.
        $scootText = ($config['includeScoot'] ?? true)
            ? $extractor->search('Scoot', $expect, $codes)
            : '';

        if ($sqTables === '' && $sqSearch === '' && $scootText === '') {
            $log->info('No round found by any route. Nothing to do.');
            return 0;
        }

        @file_put_contents($config['stateDir'] . '/last-sq-tables.tsv', $sqTables);
        @file_put_contents($config['stateDir'] . '/last-research.txt',
            trim($sqSearch . "\n\n" . $scootText));

        $payload = $extractor->structure($sqTables, $sqSearch, $scootText, $gazetteer);

        // Say what the run cost, every time. The first surprise bill here was
        // a single run, not a runaway loop, and nothing in the log said so.
        $spent = Extractor::usage();
        $log->info(sprintf(
            'This run used %s input and %s output tokens — about $%.2f at list prices. '
            . 'The console Usage page is the real figure.',
            number_format($spent['in']), number_format($spent['out']), $spent['usd']
        ));

        // The page states its own dates exactly, so prefer those over anything
        // the model inferred. Deterministic data should not round-trip through
        // a language model when we already have it.
        if ($pageCycle['found']) {
            $payload['cycle']      = $pageCycle['cycle'];
            $payload['travelFrom'] = $pageCycle['travelFrom'];
            $payload['travelTo']   = $pageCycle['travelTo'];
            $payload['bookClose']  = $pageCycle['bookClose'];
            if ($pageCycle['bookOpen'] !== '') {
                $payload['bookOpen'] = $pageCycle['bookOpen'];
            }
            if ($pageCycle['discount'] > 0) {
                $payload['discount']['SQ'] = $pageCycle['discount'];
            }
            $payload['sourceUrl'] = $sqUrl;
            $log->info('Cycle dates taken from the official page, not from the model.');
        }

        @file_put_contents(
            $config['stateDir'] . '/last-payload.json',
            json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)
        );
    }

    // ---- the gate -----------------------------------------------------------

    $validator = new Validator($gazetteer);
    $ok = $validator->check($payload, $opts['force'] ? null : $previous);

    foreach ($validator->warnings() as $w) {
        $log->warn($w);
    }

    if (!$ok) {
        foreach ($validator->errors() as $e) {
            $log->error($e);
        }
        $log->error('Validation failed with ' . count($validator->errors()) . ' error(s). The site is unchanged.');
        notify($config, $log, 'Spontaneous Escapes update rejected', implode("\n\n", [
            'Extracted data for "' . ($payload['cycle'] ?? 'unknown') . '" did not pass validation, so nothing was published and the site still shows the previous round.',
            "Errors:\n  - " . implode("\n  - ", $validator->errors()),
            $validator->warnings() ? "Warnings:\n  - " . implode("\n  - ", $validator->warnings()) : '',
            'The rejected payload is saved at ' . $config['stateDir'] . '/last-payload.json for inspection.',
        ]));
        return 2;
    }

    $log->info('Validation passed: ' . count($payload['routes']) . ' fares for ' . $payload['cycle'] . '.');

    // ---- new airports join the gazetteer ------------------------------------

    $added = [];
    foreach (($payload['newDestinations'] ?? []) as $d) {
        if (!isset($gazetteer[$d['code']])) {
            $gazetteer[$d['code']] = [
                'city' => $d['city'], 'country' => $d['country'],
                'region' => $d['region'], 'lat' => $d['lat'], 'lon' => $d['lon'],
            ];
            $added[] = "{$d['code']} ({$d['city']}, {$d['country']})";
        }
    }

    // ---- write --------------------------------------------------------------

    $js     = (new Writer($gazetteer))->render($payload);
    $target = $config['dataFile'];

    if ($opts['dry-run']) {
        $log->info('Dry run: would write ' . strlen($js) . ' bytes to ' . $target . '.');
        if ($added) {
            $log->info('Dry run: would add airports ' . implode(', ', $added) . '.');
        }
        $preview = $config['stateDir'] . '/dry-run-escapes.js';
        file_put_contents($preview, $js);
        $log->info('Rendered file written to ' . $preview . ' for inspection.');
        return 0;
    }

    if (is_file($target)) {
        $backup = $config['backupDir'] . '/escapes-' . date('Y-m-d-His') . '.js';
        @mkdir($config['backupDir'], 0775, true);
        if (!@copy($target, $backup)) {
            throw new \RuntimeException("Could not back up {$target} to {$backup}; refusing to overwrite it.");
        }
        $log->info('Previous data backed up to ' . $backup . '.');
        pruneBackups($config['backupDir'], 12);
    }

    // Write beside the target and rename, so a half-written file is never served.
    $tmp = $target . '.tmp';
    if (@file_put_contents($tmp, $js, LOCK_EX) === false || !@rename($tmp, $target)) {
        @unlink($tmp);
        throw new \RuntimeException("Could not write {$target}. Check its permissions.");
    }
    @chmod($target, 0644);
    $log->info('Wrote ' . strlen($js) . ' bytes to ' . $target . '.');

    if ($added) {
        file_put_contents(
            __DIR__ . '/airports.json',
            json_encode($gazetteer, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n"
        );
        $log->info('Added airports: ' . implode(', ', $added) . '.');
    }

    file_put_contents(
        $config['stateDir'] . '/last-cycle.json',
        json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)
    );

    notify($config, $log, 'Spontaneous Escapes updated: ' . $payload['cycle'], report($payload, $validator, $added, $previous));
    return 0;
}

/**
 * Refuse to make paid API calls more often than the account can afford by
 * accident.
 *
 * One legitimate publish per month needs one paid run; the daily hunt is free
 * until the day it finds something. So anything beyond a couple of paid runs
 * in a day is a mistake, not a workload. The count is written before the
 * calls are made, so a run that crashes halfway still counts against the cap:
 * a failing run is exactly the kind that repeats.
 *
 * Raise `maxApiRunsPerDay` in config, or pass --allow-spend for a one-off.
 */
function spendGuard(array $config, Logger $log, array $opts): void
{
    $limit = (int) ($config['maxApiRunsPerDay'] ?? 2);
    $file  = $config['stateDir'] . '/api-runs.json';
    $cutoff = time() - 86400;

    $runs = is_file($file) ? json_decode((string) file_get_contents($file), true) : [];
    if (!is_array($runs)) {
        $runs = [];
    }
    $runs = array_values(array_filter(
        array_map('intval', $runs),
        static fn(int $t): bool => $t > $cutoff
    ));

    if ($limit > 0 && count($runs) >= $limit && !$opts['allow-spend']) {
        throw new \RuntimeException(sprintf(
            'Stopping before the paid step: %d paid runs already in the last 24 hours, and the '
            . 'cap is %d. This is almost always a cron job firing more often than intended, or '
            . 'one that keeps failing and retrying. Check %s, then re-run with --allow-spend if '
            . 'you really do want another.',
            count($runs), $limit, $config['logFile']
        ));
    }

    $runs[] = time();
    @mkdir($config['stateDir'], 0775, true);
    @file_put_contents($file, json_encode($runs));

    $log->info(sprintf('Paid run %d of %d allowed in the last 24 hours.', count($runs), $limit));
    if ($opts['allow-spend']) {
        $log->warn('--allow-spend given: the daily cap was not enforced.');
    }
}

/** Is the live data file already the between-rounds placeholder? */
function isDormant(string $path): bool
{
    if (!is_file($path)) {
        return true;   // nothing there to clear
    }
    return str_contains((string) file_get_contents($path, false, null, 0, 4096), "status: 'ended'");
}

/**
 * Replace the live fare data with the between-rounds placeholder.
 *
 * The old file is backed up first, so nothing is lost: it can be copied back
 * over data/escapes.js if the dates here ever turn out to be wrong.
 *
 * @param array<string,mixed> $config
 * @param array<string,mixed> $gazetteer
 * @param array<string,mixed> $previous
 */
function dumpData(array $config, Logger $log, array $gazetteer, array $previous, bool $forced = false): void
{
    $target = $config['dataFile'];
    $js     = (new Writer($gazetteer))->renderDormant($previous);
    $cycle  = $previous['cycle'] ?? 'previous';
    $fares  = count($previous['routes'] ?? []);

    if (is_file($target)) {
        $backup = $config['backupDir'] . '/escapes-' . date('Y-m-d-His') . '-closed.js';
        @mkdir($config['backupDir'], 0775, true);
        if (!@copy($target, $backup)) {
            throw new \RuntimeException("Could not back up {$target} to {$backup}; refusing to clear it.");
        }
        $log->info('Closed round backed up to ' . $backup . '.');
        pruneBackups($config['backupDir'], 12);
    }

    $tmp = $target . '.tmp';
    if (@file_put_contents($tmp, $js, LOCK_EX) === false || !@rename($tmp, $target)) {
        @unlink($tmp);
        throw new \RuntimeException("Could not write {$target}. Check its permissions.");
    }
    @chmod($target, 0644);

    $log->info($forced
        ? sprintf('Cleared %d fares of the %s round on request; the site now says no round is open.',
            $fares, $cycle)
        : sprintf('Booking for %s closed on %s. Cleared %d fares; the site now says no round is open.',
            $cycle, $previous['bookClose'] ?? 'an earlier date', $fares));

    notify($config, $log, 'Spontaneous Escapes: no round open', implode("\n", [
        $forced
            ? 'The ' . $cycle . ' round and its ' . $fares . ' fares were cleared from the site '
              . 'on request (--dump). Booking for it has not necessarily closed.'
            : 'The ' . $cycle . ' round stopped accepting bookings on ' . ($previous['bookClose'] ?? 'an earlier date')
              . ', so its ' . $fares . ' fares have been cleared from the site.',
        '',
        'The page now says there is no round open and shows when the next one is due.',
        '',
        $forced
            // The daily run will NOT undo this. It stands down while the round it
            // last published is still the current one, and clearing the site does
            // not change that record — so the page stays empty until the next
            // round appears, or until you put the data back yourself.
            ? "This will not undo itself. The daily run sees that it has already published\n"
              . "the current round and stands down, so the site stays empty until Singapore\n"
              . "Airlines publishes the next round. To put it back now, run:\n"
              . '  ' . PHP_BINARY . ' ' . __FILE__ . " --fixture=tools/fixtures/jan-2027.json --force\n"
              . 'or run it with --force to fetch the current round again (this costs a little).'
            : "Nothing is needed from you: the daily run keeps looking, and the site fills\n"
              . 'itself back in on the day Singapore Airlines publishes the next round.',
        '',
        'The cleared data is kept in ' . $config['backupDir'] . ' if you want it back.',
    ]));
}

/** Which travel month should we be looking for? */
function expectedCycle(?string $override, ?array $previous): string
{
    if ($override !== null) {
        $t = strtotime($override . '-01');
        if ($t === false) {
            throw new \RuntimeException("--expect must look like 2027-02, got: {$override}");
        }
        return date('F Y', $t);
    }
    if ($previous !== null && !empty($previous['travelFrom'])) {
        return date('F Y', (int) strtotime($previous['travelFrom'] . ' +1 month'));
    }
    return date('F Y', (int) strtotime('first day of next month'));
}

function pruneBackups(string $dir, int $keep): void
{
    $files = glob($dir . '/escapes-*.js') ?: [];
    if (count($files) <= $keep) {
        return;
    }
    sort($files);
    foreach (array_slice($files, 0, count($files) - $keep) as $old) {
        @unlink($old);
    }
}

/** @param array<string,mixed> $payload */
function report(array $payload, Validator $v, array $added, ?array $previous): string
{
    $routes = $payload['routes'];
    $byCabin = $byAirline = [];
    $dests = [];
    $cheapest = null;
    foreach ($routes as $r) {
        $byCabin[$r['cabin']] = ($byCabin[$r['cabin']] ?? 0) + 1;
        $byAirline[$r['airline']] = ($byAirline[$r['airline']] ?? 0) + 1;
        $dests[$r['code']] = true;
        if ($cheapest === null || $r['miles'] < $cheapest['miles']) {
            $cheapest = $r;
        }
    }

    $lines = [
        'The site now shows the ' . $payload['cycle'] . ' round.',
        '',
        '  Travel      ' . $payload['travelFrom'] . ' to ' . $payload['travelTo'],
        '  Book by     ' . $payload['bookClose'],
        '  Fares       ' . count($routes) . ' across ' . count($dests) . ' destinations',
        '  By cabin    ' . ($byCabin['Y'] ?? 0) . ' Economy, ' . ($byCabin['W'] ?? 0) . ' Premium, ' . ($byCabin['J'] ?? 0) . ' Business',
        '  By airline  ' . ($byAirline['SQ'] ?? 0) . ' Singapore Airlines, ' . ($byAirline['TR'] ?? 0) . ' Scoot',
        '  Cheapest    ' . number_format($cheapest['miles']) . ' miles to ' . $cheapest['code'],
    ];

    if ($previous !== null) {
        $lines[] = '  Previous    ' . $previous['cycle'] . ', ' . count($previous['routes'] ?? []) . ' fares';
    }
    if ($added) {
        $lines[] = '';
        $lines[] = 'New airports added to the map, worth checking they plot in the right place:';
        foreach ($added as $a) {
            $lines[] = '  - ' . $a;
        }
    }
    if ($v->warnings()) {
        $lines[] = '';
        $lines[] = 'Warnings (the data still passed):';
        foreach ($v->warnings() as $w) {
            $lines[] = '  - ' . $w;
        }
    }
    $lines[] = '';
    $lines[] = 'Every fare was checked against the published Saver price: all Singapore';
    $lines[] = 'Airlines fares are exactly 30% off and all Scoot fares exactly 15%.';
    $lines[] = 'That catches a mistyped figure but not a fare that was never published,';
    $lines[] = 'so spot-check a route or two on singaporeair.com before booking.';

    return implode("\n", $lines);
}

/** @param array<string,mixed> $config */
function notify(array $config, Logger $log, string $subject, string $body): void
{
    $to = $config['notifyEmail'] ?? '';
    if ($to === '') {
        return;
    }
    $headers = 'From: ' . ($config['fromEmail'] ?? ('escapes@' . (gethostname() ?: 'localhost')))
        . "\r\nContent-Type: text/plain; charset=UTF-8";
    if (@mail($to, $subject, $body, $headers)) {
        $log->info('Emailed ' . $to . '.');
    } else {
        $log->warn('Could not send mail to ' . $to . '.');
    }
}
