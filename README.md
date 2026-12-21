# Spontaneous Escapes radar

An interactive browser for the current round of
[KrisFlyer Spontaneous Escapes](https://www.singaporeair.com/en_UK/sg/ppsclub-krisflyer/krisflyer-spontaneous-escapes/) —
Singapore Airlines' monthly discount on Saver award seats (30% off on SIA,
15% off on Scoot).

A vector world map plots every discounted destination. Click a dot and the side
panel gives you the cabin tier, the miles cost against the usual Saver price,
the direction of travel and the blackout dates. Below the map, every fare in the
round is listed in a sortable table.

Currently loaded: **January 2027** — 104 destinations, 218 priced fares.

Deploying to cPanel, including the updater and Git-based deployment:
**[`DEPLOY.md`](DEPLOY.md)**.

## Running it locally

It is a static site with no build step and no dependencies, but it uses ES
modules, so it needs to be served over HTTP rather than opened from the file
system:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## Filters

The cabin picker sits directly above the map, outside the filter panel, so
switching between Economy, Premium and Business never means scrolling away
from the dots it repaints. On a phone the picker and the whole map fit on one
screen.

Everything else lives in a panel that **starts collapsed** — a single
`Filters` button with the fare count beside it. Open it when you want the
detail, close it to get the map back.

| Filter | What it does |
| --- | --- |
| Quick pick (above the map) | One cabin at a time. Picking one clears the others, so it can never end up combined with another cabin |
| Cabin | Economy, Premium Economy, Business — multi-select, for the combinations the quick pick cannot express |
| Operated by | Singapore Airlines or Scoot. Hidden when the round has fares from only one of them — the chips are built from the data, so this follows the updater's `includeScoot` setting by itself |
| Direction of travel | From Singapore, to Singapore, or neither (the LAX–Narita sector) |
| Region | SIA's own award regions |
| Miles cap | Hides anything above a one-way price |
| Your KrisFlyer balance | Hides fares you cannot afford, and adds a return total to each destination |
| Flying on a particular day | Hides any fare blacked out on that date |
| Search | City, country, airport code or flight number |

**The filters cascade.** Every option carries a live count of what picking it
would give you, worked out with its own group lifted back out — so the Economy
count does not collapse to zero the moment you pick Business. Choose Scoot and
Premium and Business immediately read `0` and are struck through, instead of
leaving you to discover that Scoot flies no premium cabins by getting an empty
table. Dead options stay visible and refuse the click, because a chip that
silently vanished would read as a bug.

**A closed panel never hides a filter silently.** The `Filters` button carries
a badge counting what is set inside it. Cabin is left out of that count when
the picker above the map already shows it — "Business" lit up there and a
`1` on the button would read as two filters where there is one — but a
combination the picker cannot express, such as Economy plus Premium, does
count.

Two of them are worth knowing about:

- **Flying on a particular day** — pick the day you want to fly and everything
  blacked out on it disappears from both the map and the table.
- **Your KrisFlyer balance** — type what you hold and the page drops everything
  out of reach. Because two affordable one-ways do not add up to an affordable
  return, the destination panel also gives the cheapest round trip and says
  whether your balance covers it or how far short you are.

## Between rounds

Booking closes on the last day of the month a round is published in — before
its travel month has even started. From that moment not one fare in the round
can be bought, and the next round is usually another fortnight away.

Rather than leave prices up that nobody can act on, the site empties itself and
says so:

![The site between rounds, showing that no round is open](no-promotion-example.png)

It gives the round that ended and when it closed, the round that is next and
roughly when it is due, and a link through to the official page. The map,
filters, table and terms are gone, because there is nothing left for them to
describe.

Two independent things put the page into this state, and either alone is
enough:

- **The updater** clears `data/escapes.js` on its first run after booking
  closes, backing up the fares it removes.
- **The page itself** checks `PROMO.bookClose` when it loads. Cron runs once a
  day and the window can close hours before it next fires, so this is what
  stops the site ever showing fares that have already expired.

It fills back in on the day the next round is published — no action needed.

To see the state without waiting for a round to expire, point the page at a
cleared data file:

```sh
php -r "require 'tools/src/Validator.php'; require 'tools/src/Writer.php';
  \$g = json_decode(file_get_contents('tools/airports.json'), true);
  \$p = json_decode(file_get_contents('tools/fixtures/jan-2027.json'), true);
  file_put_contents('data/escapes.js', (new Escapes\Writer(\$g))->renderDormant(\$p));"
```

`git checkout data/escapes.js`, or the newest file in `tools/backups/`, puts the
fares back.

## Refreshing for next month

Singapore Airlines publishes a new round in the middle of each month, for travel
in the month that follows. Booking closes at the end of the publishing month.

Two ways to do it: let the updater fetch it, or edit the data file by hand.

### Automatically

[`tools/`](tools/) holds a cron job that rewrites `data/escapes.js` each month.
Singapore Airlines is read straight from its own promotion page, which states
its dates exactly and costs nothing to check; Scoot comes via Claude with web
search, because flyscoot.com blocks automated requests.

Nothing publishes unless it passes a hard validation gate — every Singapore
Airlines fare exactly 30% off, every Scoot fare exactly 15%, known airport
codes, blackout days inside the month. Fail any check and the live site is left
untouched and you get an email saying what broke.

A day with no new round costs nothing at all; the run that finds a new round
costs real API credit. Setup is in [`DEPLOY.md`](DEPLOY.md), how it works in
[`tools/README.md`](tools/README.md). To try it without spending anything:

```sh
php tools/update-escapes.php --check --verbose   # read the official page, report, stop
php tools/update-escapes.php --fixture=tools/fixtures/jan-2027.json --dry-run --verbose --force
```

### By hand

Everything that changes month to month lives in [`data/escapes.js`](data/escapes.js):

1. **`PROMO`** — the cycle name, the booking window, the travel window and the
   discount percentages.
2. **`R`** — one row per airport + direction + cabin + operating airline:

   ```js
   ['DPS', 'out', 'J', 'SQ', 15400, 22000, 'SQ934 737-8 MAX', '1,3,6-7,14,22-24'],
   //  ^      ^     ^     ^      ^       ^          ^              ^
   // IATA  dir  cabin airline escape  saver     flights       blackout days
   ```

   `dir` is `out` (Singapore → destination), `in` (destination → Singapore) or
   `5th` (a sector touching neither, which takes a ninth field naming the true
   origin). `cabin` is `Y`, `W` or `J`. Blackouts are days of the travel month,
   written as `1-5,10,22-24`; an empty string means none.

3. **`D`** — only needs a new row when a destination appears that has never been
   in a round before: `[code, city, country, region, lat, lon]`.

The module validates itself on load: an unknown airport code in `R` throws
immediately, so a typo surfaces as soon as you open the page rather than as a
missing dot.

### A useful check after editing

Every SIA fare should come out at exactly 30% off and every Scoot fare at
exactly 15%. If any row disagrees, a number was mistyped:

```sh
node --input-type=module -e "
import('./data/escapes.js').then(m => {
  const off = m.ROUTES.filter(r => r.pct !== (r.airline === 'SQ' ? 30 : 15));
  console.log(off.length ? off.map(r => r.code + ' ' + r.dir + ' ' + r.cabin) : 'all rates consistent');
})"
```

## Layout

```
index.html              page structure
.htaccess               compression, MIME types, caching for Apache/cPanel
.cpanel.yml             what cPanel copies where, on every git push
make-bundles.sh         builds the two upload zips, for deploying without git
css/style.css           design tokens and all styling
js/app.js               filtering, table, detail panel, state
js/map.js               projection, markers, great-circle arcs, pan and zoom
data/escapes.js         the promotion data — the file that changes each month
data/worldmap.js        pre-projected world outlines (generated, see below)
no-promotion-example.png  reference shot of the between-rounds page
tools/update-escapes.php  monthly updater, run from cron
tools/src/Fetcher.php     HTTP GET for the promotion pages
tools/src/SqPage.php      parses the official SQ page: cycle dates and fare tables
tools/src/Extractor.php   the Claude calls: web search for Scoot, then structuring
tools/src/Validator.php   the gate that decides what may go live
tools/src/Writer.php      renders data/escapes.js from validated JSON
tools/airports.json       every airport ever seen, with coordinates
tools/fixtures/           a known-good round, for testing without API calls
```

The map carries its own geometry rather than loading tiles, so it works offline
and inside sandboxes that block remote images. `data/worldmap.js` holds the land
outlines of 176 countries projected onto a 1000 × 500 equirectangular canvas; it
was generated once from the
[world-atlas](https://github.com/topojson/world-atlas) 110m dataset and does not
need regenerating.

## Caveats

This reads the published fare tables. It holds no live award inventory, so a
fare listed here can still be sold out — check and book on singaporeair.com. It
is a personal reading aid, not a Singapore Airlines or Scoot service.
