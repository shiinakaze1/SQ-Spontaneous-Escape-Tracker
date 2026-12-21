<?php
/**
 * Copy to tools/config.php and fill in. tools/config.php is gitignored and
 * blocked from the web by tools/.htaccess, but the safest place for the key
 * is still outside the document root entirely — see the note on apiKey below.
 */

$home = getenv('HOME') ?: dirname(__DIR__, 2);

return [
    // ---- credentials -------------------------------------------------------

    // Your Anthropic API key, from platform.claude.com -> API keys.
    //
    // Better than pasting it here: keep it in a file above the document root, so a
    // web-server misconfiguration can never serve it. Create
    // ~/.anthropic-key containing just the key, chmod 600, and leave the
    // line below as it is.
    'apiKey' => trim(@file_get_contents($home . '/.anthropic-key') ?: ''),

    // ---- sources -----------------------------------------------------------

    // The official Singapore Airlines promotion page. Read directly each run:
    // it is authoritative, it states its own dates, and parsing it costs
    // nothing. If it ever moves, update this and the updater keeps working.
    'sqUrl' => 'https://www.singaporeair.com/en_UK/sg/ppsclub-krisflyer/krisflyer-spontaneous-escapes/',

    // Singapore Airlines returns 404 to anything that does not look like a
    // browser. A self-identifying string naming this tool was tested and also
    // got 404, so the filter matches known browser strings and the default
    // below is a browser one.
    //
    // The page is public and promotional, robots.txt permits the path, and
    // this runs once a day — but it is still presenting as a browser when you
    // are not one, so keep the cadence slow. If Singapore Airlines blocks it
    // outright, take that as the answer: the updater falls back to web search
    // rather than escalating. Set \Escapes\Fetcher::HONEST_UA here to try the
    // self-identifying string on your host.
    'userAgent' => \Escapes\Fetcher::BROWSER_UA,

    // Scoot's own site returns 403 at the edge, so its ~90 Economy fares can
    // only come from web search — and that search is almost the entire cost
    // of a run: 964,941 input tokens and about $4.27 of a measured $4.77,
    // against $0.49 for everything else. Singapore Airlines' own fares are
    // parsed straight off their page for free.
    //
    // false publishes Singapore Airlines only: roughly $0.50 a run, fully
    // authoritative, and ~90 Economy fares lighter. The site follows suit on
    // its own — with no Scoot fares in the data it drops the "Operated by"
    // filter, and brings it back by itself if you set this to true again.
    'includeScoot' => false,

    // The clock this script works in. The promotion's own deadlines are SGT,
    // so the month boundary and the hunt window should be too, whatever the
    // server happens to be set to.
    'timezone' => 'Asia/Singapore',

    // Day of the month the hunt starts. Singapore Airlines publishes from
    // mid-month, so looking before this is asking a question that cannot yet
    // be answered yes -- and an unreadable page early in the month is what
    // sends a run to the paid search for nothing. Before this day the run
    // makes no HTTP request at all; it still clears an expired round off the
    // site on the 1st, which is local work. 1 disables the rule.
    'huntFromDay' => 14,

    // Hard cap on paid runs in any rolling 24 hours. Publishing a round needs
    // exactly one; the daily hunt is free until the day it finds something.
    // A measured run cost about $5, so this is deliberately tight: anything
    // past two in a day is a misconfigured or failing cron, not a workload.
    // A deliberate extra run: pass --allow-spend. 0 disables the cap.
    'maxApiRunsPerDay' => 2,

    // ---- paths -------------------------------------------------------------

    // The file the site reads. Must be writable by the cron user.
    'dataFile'  => dirname(__DIR__) . '/data/escapes.js',

    // Where the composer autoloader lives.
    'autoload'  => dirname(__DIR__) . '/vendor/autoload.php',

    // Timestamped copies of the previous data file. The last 12 are kept.
    'backupDir' => dirname(__DIR__) . '/tools/backups',

    // Run state: the cycle currently live, the last raw extraction, the lock.
    'stateDir'  => dirname(__DIR__) . '/tools/state',

    'logFile'   => dirname(__DIR__) . '/tools/logs/update.log',

    // ---- notifications -----------------------------------------------------

    // Where to send the result. Leave empty to send nothing.
    // You get mail when a round is published AND when one is rejected; the
    // rejection mail is the one that matters, so do set this.
    'notifyEmail' => '',

    // Must be a real mailbox on your domain or the host may drop the message.
    'fromEmail'   => '',
];
