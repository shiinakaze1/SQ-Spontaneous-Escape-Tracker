# Monthly updater

Refreshes [`data/escapes.js`](../data/escapes.js) with the current Spontaneous
Escapes round: Singapore Airlines read straight from its own promotion page,
Scoot via Claude with web search.

It runs from cron on your cPanel host. Nothing reaches the live data file
unless it passes every check in [`src/Validator.php`](src/Validator.php).

**Installing this on cPanel: [`../DEPLOY.md`](../DEPLOY.md).** This file covers
how it works and how to change it.

## When it runs

Daily, all month. A run in January is waiting for the **February** round,
since that is what January publishes.

Before anything else, the script compares what it already holds against that
target. If they match, this month's round has been found and it exits without
even fetching the page — so the back half of every month makes no requests at
all. The target rolls forward on the 1st, so the hunt restarts by itself with
no marker file to reset.

`--check` and `--force` both bypass the stand-down.

From the 1st to the 13th of each month the run exits before fetching
anything at all: Singapore Airlines publishes from mid-month, so there is
nothing to find, and an unreadable page in that window would otherwise send
the run to the paid search for nothing. `'huntFromDay'` in config moves the
boundary; `1` looks every day. The 1st still clears an expired round off the
site, which needs no network.

All dates are evaluated in `Asia/Singapore`, matching the promotion's own
11.59pm SGT deadline rather than whatever the host is set to.

A run also asks whether the round currently on the site still accepts bookings.
Once it does not, the fares are cleared and the page switches to saying no
round is open — and then the hunt carries on in the same run, so a round
published that same day is still picked up that day. The file it replaces is
backed up first. `--check` and `--dry-run` report the clear-out instead of
performing it.

## How a run goes

The two airlines are reached differently, because they behave differently.

0. **Stand-down check.** Already holding the round this month publishes?
   Stop here, before any request.
1. **Read the official page.** `https://www.singaporeair.com/.../krisflyer-spontaneous-escapes/`
   is fetched directly and its terms parsed for the cycle dates — the page
   states them exactly ("tickets must be issued between 15 December 2026 ...
   for travel from 1 January 2027 ... to 31 January 2027"). This is free, and
   it settles whether there is anything new before a single token is spent. If
   the round matches what is already live, the run stops here.
2. **Parse the fare tables.** 8 tables, ~100 rows, flattened to tab-separated
   text. 150 KB of HTML becomes under 10 KB of rows. The parser does not
   assume a column order, since Singapore Airlines varies it between cabins.
3. **Search for Scoot.** `flyscoot.com` returns `403` at the edge to anything
   that is not a browser session, so Scoot's ~90 Economy fares can only come
   from sites that reproduce the tables. Web search handles that half.
4. **Structure both.** One model call, no tools, strict JSON schema. This is
   the only place a model transcribes a number.
5. **Validate.** The gate, below.
6. **Publish.** The old file is copied to `tools/backups/`, the new one is
   written to a temp file and renamed into place, so the site is never serving
   a half-written file. You get an email either way.

The cycle dates are taken from the page, not from the model — deterministic
data should not round-trip through a language model when we already have it.

Web search also stands in for Singapore Airlines if the page moves or starts
refusing us, so a block degrades the run rather than breaking it.

### Why Singapore Airlines needs a browser User-Agent

The page returns `404` to clients that do not look like a browser. That is not
simply a missing-agent check: a self-identifying string naming this tool was
tested and also got `404`, so the filter matches known browser strings.
`Fetcher::BROWSER_UA` is therefore the working default.

The page is public and promotional, `robots.txt` permits the path (it
disallows `/managebooking*`, `/*.form$` and similar, not the promotions
pages), and the job runs once a day. It is still presenting as a browser when
you are not one, so keep the cadence slow. If Singapore Airlines blocks it
outright, treat that as the answer rather than escalating — the web-search
fallback already covers both airlines.

## The validation gate

The useful check is arithmetic. Singapore Airlines discounts Saver awards by
exactly 30% and Scoot by exactly 15%, with no exceptions across all 218 fares
in the January 2027 round. A mistyped digit in either the discounted price or
the Saver price almost always breaks that identity, which makes it a far better
signal than anything the model could report about its own confidence.

On top of that:

| Check | Rejects |
| --- | --- |
| Discount identity | Any SQ fare not exactly 30% off, any Scoot fare not exactly 15% |
| Cycle coherence | Travel window straddling two months, a cycle name that disagrees with its dates, travel starting before booking closes |
| Airport codes | Any code not in `airports.json` and not declared as a new destination |
| New airports | Coordinates out of range, 0/0, an unrecognised region, a missing city or country |
| Blackouts | Malformed spec, days outside the month, backwards ranges, a fare blacked out every single day |
| Cabin sanity | A Scoot fare in Premium Economy or Business |
| Duplicates | The same airport + direction + cabin + airline twice |
| Volume | Fewer than 40 fares, which means the extraction was cut short |
| Repeat | A cycle identical to the one already live |

Fail any of these and the live file is untouched, the rejected payload is saved
to `tools/state/last-payload.json`, and you get an email listing what broke.

A warning doesn't block publishing but appears in the email — a new airport is
always warned about, because nothing here can confirm the model put it in the
right place.

**What the gate does not catch:** a fare that was never published but is
internally consistent, or a blackout date that was simply missed. It proves the
arithmetic, not the sourcing. Spot-check a route before booking on it.

## Setup

Full walkthrough in [`../DEPLOY.md`](../DEPLOY.md). In short: `composer
install` in this directory, put the API key in `~/.anthropic-key` with mode
`0600`, copy `config.example.php` to `config.php` and set `notifyEmail`, then
add the cron job.

Test in three steps, cheapest first:

```sh
# free — can it read the official page?
php tools/update-escapes.php --check --verbose

# free — do the validator and writer work? uses a known-good round
php tools/update-escapes.php --fixture=tools/fixtures/jan-2027.json --dry-run --verbose --force

# PAID — the real thing, without writing anything. Never put this in a cron
# job: --force skips the stand-down and --dry-run returns before the state
# file that would stop a repeat is written, so every fire bills you again.
php tools/update-escapes.php --dry-run --verbose --force
```

## Cost

| | |
|---|---|
| A day before the round appears | **$0** — one HTTP fetch, no API call |
| A day after it has been found | **$0** — stands down, no request at all |
| `--check`, `--dump`, `--fixture=` | **$0** — they never reach the model |
| The run that finds a new round | **~$5 measured**, almost all of it the Scoot search |

A real run on 21 December 2026 spent 964,941 input tokens on the Scoot web
search alone (~$4.27) against $0.49 for the structuring call. Search results
stay in context and are re-sent each turn, so the bill grows with roughly the
square of the number of searches — that call was allowed 25, and is now
allowed 6 at effort `medium` (`SEARCH_MAX_USES` in `src/Extractor.php`).

`'includeScoot' => false` skips that search altogether and takes a run to
about $0.50, losing the ~90 Scoot Economy fares. The site needs no matching
change: its airline filter is built from the fares present, so it drops the
"Operated by" group when a round has only one airline and restores it when
Scoot comes back. Reading Singapore Airlines
directly is already free: its fares are parsed off the page, not searched for.

Every paid run logs its own token count and an estimated cost, and the
updater refuses more than two paid runs in 24 hours.

Setting `'includeScoot' => false` in config drops a published round to about
$0.30 and makes every fare come from Singapore Airlines directly, at the cost
of the ~90 Scoot Economy fares.

## Running it by hand

```sh
php tools/update-escapes.php                   # normal run
php tools/update-escapes.php --check           # read the page and report, no API calls
php tools/update-escapes.php --verbose         # ...and print to the terminal
php tools/update-escapes.php --dry-run         # do everything except write
php tools/update-escapes.php --expect=2027-03  # look for a specific month
php tools/update-escapes.php --force           # republish the current cycle
php tools/update-escapes.php --dump            # clear the site to "no round open"
```

`--dump` does on demand what the lapse check does automatically once booking
closes: backs the data up and switches the page to "no round open". It then
stops, rather than spending money refilling the site a second later. **It
does not undo itself** — the daily run stands down while the round it last
published is still the current one, so the page stays empty until you restore
it with `--fixture=... --force` or a plain `--force`.

`--check` is the one to reach for when something looks wrong. It ignores the
stand-down, fetches the page, and reports what this month is waiting for, what
is currently held, and what the page shows — then stops without spending
anything.

## When something goes wrong

Everything lands in `tools/logs/update.log`.

| Symptom | Cause |
| --- | --- |
| `--check` reports `HTTP 404` | Singapore Airlines rejected the User-Agent, or moved the page. Check `sqUrl` in config; the run falls back to web search regardless |
| `HTTP 403` | Blocked at the edge. No header fixes this; web search covers it |
| `Composer autoloader not found` | `vendor/` is missing. Composer never runs on the server: build `vendor/` elsewhere and upload it — see DEPLOY.md 2.2 |
| `No API key` | `~/.anthropic-key` is missing or unreadable by the cron user |
| `Could not write .../escapes.js` | The cron user can't write `data/`; `chmod 775` it |
| Validation rejects every fare at ~29.99% | The source listed rounded figures. Read `tools/state/last-research.txt` and fix by hand |
| `The response hit the token ceiling` | An unusually large round. Raise `maxTokens` in `Extractor::structure` |
| Nothing in the log at all | Cron isn't firing. Check the PHP path is absolute and correct |
| `authentication_error` | Key revoked or wrong; check it at platform.claude.com |

If a round is rejected and you'd rather fix it by hand than wait, every source
is kept: the parsed Singapore Airlines tables in `tools/state/last-sq-tables.tsv`,
the page itself in `tools/state/last-sq-page.html`, the Scoot search text in
`tools/state/last-research.txt`, and the model's structured attempt in
`tools/state/last-payload.json`. Correcting the JSON and feeding it back is a
supported path:

```sh
php tools/update-escapes.php --fixture=tools/state/last-payload.json --force
```

## Keeping the key safe

- `tools/.htaccess` denies all web access to this directory.
- `tools/config.php`, `tools/state/`, `tools/logs/` and `vendor/` are gitignored.
- The key lives in `~/.anthropic-key`, above the web root, read at runtime.

Verify the first of those after uploading — hidden files don't show in cPanel's
File Manager until you enable **Settings → Show Hidden Files**:

```sh
curl -sI https://sq.shiina.sg/tools/config.php | head -1   # expect 403
```

If that returns 200, stop and fix it before scheduling the job.
