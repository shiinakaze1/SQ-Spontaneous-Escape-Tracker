# Deploying to cPanel

End to end: the site, then the monthly updater. About 20 minutes the first
time. Nothing here needs SSH except Composer, and there's a workaround for
that if your plan doesn't offer it.

Every path below is already set for this account: cPanel user `shiinamaru`, site
at `/home/shiinamaru/sq.shiina.sg`. If you move the site, the one place that must
change is `DEPLOYPATH` in [`.cpanel.yml`](.cpanel.yml).

---

## Part 1 — the site

The site is static HTML, CSS and JavaScript. No PHP, no database.

### 1.1 Upload

> Prefer to push with Git and never touch a zip again? Skip to
> **[Part 3](#part-3--deploying-with-git-instead-of-uploading-a-zip)** — it
> replaces 1.1 and 1.2, and the rest of Part 1 and all of Part 2 still apply.

Build the bundle on your Mac, from the project folder:

```sh
zip -r escapes-site.zip index.html .htaccess css js data tools \
  -x '*.DS_Store' 'tools/config.php' 'tools/state/*' 'tools/logs/*' 'tools/backups/*'
```

Then in cPanel → **File Manager** → `sq.shiina.sg` → **Upload**, drop the zip in,
right-click it → **Extract**, and delete the zip afterwards.

For a subfolder instead, extract into `sq.shiina.sg/escapes`. Every path in the
site is relative, so it works either way.

### 1.2 Check it loaded

Visit your domain. You should see the map with dots and a table of fares
below it.

**If the page is styled but the map and table are empty**, the server is
sending `.js` files with the wrong content type and the browser is refusing
them as ES modules. The bundled `.htaccess` pins it; confirm the file actually
uploaded (see 1.3).

### 1.3 Turn on hidden files

`.htaccess` starts with a dot, so File Manager hides it by default. **Settings**
(top right) → tick **Show Hidden Files** → **Save**. You should now see
`.htaccess` in `sq.shiina.sg` and another in `sq.shiina.sg/tools`.

Both matter: the first sets compression and MIME types, the second is what
stops anyone reading your API key.

### 1.4 Enable HTTPS

cPanel → **SSL/TLS Status** → select your domain → **Run AutoSSL**. Once the
certificate is active, edit `sq.shiina.sg/.htaccess` and uncomment the four
lines in the *Force HTTPS* block at the bottom.

Do this before the updater, so nothing is ever requested over plain HTTP.

---

## Part 2 — the updater

A cron job that reads the new round each month and rewrites `data/escapes.js`.

### 2.1 Check your PHP version

cPanel → **Select PHP Version**. You need **8.1 or newer** — 8.2 or 8.3 is a
good choice. While you're there, confirm the `curl` and `dom` extensions are
ticked. Both are standard; the updater falls back to a slower method without
curl but genuinely needs `dom` to read the tables.

Note the PHP binary path shown on that page. It's usually
`/usr/local/bin/ea-php83` or similar — you'll need it for the cron line, and
plain `php` will not do.

### 2.2 Install the SDK

Over SSH (cPanel → **Terminal**, or an SSH client):

```sh
cd ~/sq.shiina.sg/tools
composer install
```

That creates `~/sq.shiina.sg/vendor/`.

**No Composer or no SSH?** Run it on your Mac instead, in the project folder:

```sh
cd tools && composer install
```

Then upload the resulting `vendor/` directory into `sq.shiina.sg/`. It's pure
PHP with nothing compiled, so it transfers fine.

### 2.3 Get an API key

Sign in at [platform.claude.com](https://platform.claude.com) → **API keys** →
**Create key**. Copy it once; the console won't show it again.

You'll need a little credit on the account. $5 covers well over a year at
roughly $1 per round published.

### 2.4 Store the key outside the web root

This is the step worth getting right. In **File Manager**, navigate up out of
`sq.shiina.sg` to your home directory `/home/shiinamaru`, then **+ File** →
`.anthropic-key`. Right-click it → **Edit**, paste the key with no quotes, no
`export`, and no trailing newline if you can help it. Save.

Then right-click → **Permissions** → set to `0600` (owner read/write only,
everything else unticked).

Over SSH it's one line:

```sh
printf '%s' 'sk-ant-...' > ~/.anthropic-key && chmod 600 ~/.anthropic-key
```

Because it sits above the document root, no web request can reach it even if
Apache is misconfigured.

### 2.5 Configure

In File Manager, copy `sq.shiina.sg/tools/config.example.php` to
`sq.shiina.sg/tools/config.php` (right-click → **Copy**, then rename), and edit
it.

Two fields to set:

```php
'notifyEmail' => 'you@shiina.sg',
'fromEmail'   => 'escapes@shiina.sg',
```

`fromEmail` must be a real mailbox on your own domain or the host will likely
drop the message. Create one under cPanel → **Email Accounts** if you need to.

Leave everything else alone. The `apiKey` line already reads
`~/.anthropic-key`, and the paths are derived automatically.

Set `notifyEmail` even if you don't want the success mail — the rejection mail
is the one that matters, because it's how you learn the data didn't publish.

### 2.6 Test, in three steps

Each step costs more than the last. Do them in order.

**Free — does the official page read correctly?**

```sh
cd ~/sq.shiina.sg
/usr/local/bin/ea-php83 tools/update-escapes.php --check --verbose
```

Expect something like:

```
INFO  Fetched https://www.singaporeair.com/... — 200, 150,001 bytes
INFO  Official page: January 2027 (book by 2026-12-31), 8 fare tables, 101 rows.
```

A `404` here means Singapore Airlines rejected the request — see
*Troubleshooting* below. A `0` with a connection error usually means your host
blocks outbound HTTPS, which you'd need to raise with support.

**Free — do the validator and writer work?**

```sh
/usr/local/bin/ea-php83 tools/update-escapes.php \
  --fixture=tools/fixtures/jan-2027.json --dry-run --verbose --force
```

Expect `Validation passed: 218 fares for January 2027`. This exercises
everything except the API calls, using a known-good round.

**Costs about $1 — the real thing, without writing.**

```sh
/usr/local/bin/ea-php83 tools/update-escapes.php --dry-run --verbose --force
```

`--force` makes it rebuild the round already live, so you can compare the
result against what's there. The rendered file lands in
`tools/state/dry-run-escapes.js`. Look at it before going further.

### 2.7 Schedule it

cPanel → **Cron Jobs** → **Add New Cron Job**.

Singapore Airlines publishes mid-month without announcing a day, so the job
hunts daily all month and stands itself down once it has found that month's
round. Use the **Common Settings** dropdown → *Once Per Day*, or set it by
hand:

| Field | Value |
|---|---|
| Minute | `0` |
| Hour | `9` |
| Day | `*` |
| Month | `*` |
| Weekday | `*` |

Command:

```
/usr/local/bin/ea-php83 /home/shiinamaru/sq.shiina.sg/tools/update-escapes.php >/dev/null 2>&1
```

Use the absolute PHP path from 2.1 — cron's `PATH` is minimal and bare `php`
usually fails. Leave cPanel's own "Cron Email" box empty; the script sends its
own, and you'd otherwise get a message every single day.

#### What it does across a month

A run in January is waiting for the **February** round, because that is what
January publishes. So:

| Day | State | What happens | Cost |
|---|---|---|---|
| 1st | January's booking window has closed | **Clears the expired fares**, backs them up, emails you, then keeps hunting | $0 |
| 1st onward | Site says no round is open | Fetch the page, see nothing new, exit | $0 |
| The day February appears | Found it | Parse, search Scoot, structure, validate, publish, email | ~$1 |
| Rest of the month | Holding February | **Stands down before the fetch** — no request at all | $0 |
| 1st of February | Target rolls to March | The cycle repeats | $0 |

So the site shows fares for roughly the back half of each month and says "no
round open" for the front half. That is not a gap in the tooling — it is when
the promotion is genuinely unbookable.

The target advances on the 1st, so there is no marker file to reset and
nothing to clean up. A month that runs long simply keeps looking.

If you would rather catch a new round within hours instead of by the next
morning, change the hour field to `*/6`. The stand-down means that costs
nothing extra once the round is found — but keep it no tighter than that; see
the User-Agent note in `tools/README.md`.

### 2.8 Verify the key is not exposed

Last step, and don't skip it:

```sh
curl -sI https://shiina.sg/tools/config.php | head -1
```

Expect `HTTP/1.1 403 Forbidden`. Also check:

```sh
curl -sI https://shiina.sg/tools/logs/update.log | head -1
```

If either returns `200`, `tools/.htaccess` didn't upload or your host ignores
`.htaccess`. Stop and fix it before the cron runs: move the whole `tools/`
directory to `/home/shiinamaru/escapes-tools/` (outside the document root), update
`dataFile` in `config.php` to point back at
`/home/shiinamaru/sq.shiina.sg/data/escapes.js`, and change the cron path to match.

---

## Part 3 — deploying with Git instead of uploading a zip

cPanel has a built-in **Git™ Version Control** feature. You push from your Mac,
a hook on the server runs the commands in [`.cpanel.yml`](.cpanel.yml), and the
files land in `sq.shiina.sg`. No more zip uploads, and every change is a commit
you can roll back.

`.cpanel.yml` is already in the project root. Exactly one line in it needs
editing.

### 3.1 The thing to get right before anything else

**cPanel refuses to deploy a repository whose working tree is dirty.** That
matters here more than in most projects, because the monthly updater writes two
files on the server:

- `data/escapes.js` — the fare data, rewritten whenever a new round appears
- `tools/airports.json` — the gazetteer, which gains a row when a new airport appears

If those sit *inside* the repository, the tree is never clean again and
deployment quietly stops working. So the repository and the live site are kept
apart:

| | Path | Written by |
| --- | --- | --- |
| Repository | `/home/shiinamaru/repositories/escapes` | you, by pushing |
| Live site | `/home/shiinamaru/sq.shiina.sg` | the deployment |
| Fare data | `/home/shiinamaru/sq.shiina.sg/data/escapes.js` | the cron |
| Gazetteer | `/home/shiinamaru/sq.shiina.sg/tools/airports.json` | the cron |

Nothing writes to the repository except your pushes, so it stays clean, and the
cron keeps ownership of the two files it maintains. `.cpanel.yml` seeds those
two with `cp -n` — copy only if missing — so a fresh account gets them and an
established one keeps whatever the cron has built up.

> **Do not put the repository inside `sq.shiina.sg`.** The whole `.git`
> directory, every past commit included, would be downloadable by anyone.
> `.htaccess` refuses `/.git` as a second line of defence, but the first line is
> simply keeping it out of the web root.

### 3.2 Prerequisites

In cPanel, under **Security → SSH Access**: shell access enabled on the account,
and your public key uploaded *and authorised* — uploading alone is not enough.
cPanel-hosted repositories do not accept username-and-password remote URLs, so
it is SSH keys or nothing.

```sh
ssh shiinamaru@shiina.sg echo ok     # must print: ok
```

If that hangs or refuses, the SSH host is not the same as the website address.
cPanel → **SSH Access** shows the right one; on shared hosting it is often the
server hostname (`sNNN.hostingcompany.com`) rather than your domain, and
sometimes a nonstandard port. Whatever works there is what goes in the `git
remote` URL below.

### 3.3 Set the deployment path

Edit the one marked line in `.cpanel.yml`:

```yaml
- export DEPLOYPATH=/home/shiinamaru/sq.shiina.sg
```

That is already the document root of `sq.shiina.sg`. It is the only line in
the file that is specific to this account, so it is the one thing to change if
the site ever moves.

### 3.4 Start the repository on your Mac

```sh
cd /Users/aloysiuslim/Documents/Git/Spontaneous
git init
git add -A
git commit -m "Spontaneous Escapes radar"
```

Then check nothing private was picked up. This must print nothing:

```sh
git ls-files | grep -E 'config\.php|tools/(state|logs|backups)/|vendor/'
```

### 3.5 Create the repository on the server

cPanel → **Files → Git Version Control → Create**:

| Field | Value |
| --- | --- |
| Clone a Repository | **off** |
| Repository Path | `/home/shiinamaru/repositories/escapes` |
| Repository Name | `escapes` |

### 3.6 Push

```sh
git remote add cpanel ssh://shiinamaru@shiina.sg/home/shiinamaru/repositories/escapes
git push -u cpanel main
```

On a nonstandard SSH port put it in the URL —
`ssh://shiinamaru@shiina.sg:2222/home/...` — or give the host an entry in
`~/.ssh/config`.

That push is all it takes. cPanel adds a post-receive hook to every repository
it manages, and the hook runs the `.cpanel.yml` tasks as soon as the push lands.
Watch it under **Git Version Control → Manage → Pull or Deploy**.

### 3.7 Finish the server side, once

The deployment copies files; it configures nothing. After the first successful
deploy, do **2.2 – 2.7** once:

- `composer install` for the SDK
- the API key at `~/.anthropic-key`, `chmod 600`
- `tools/config.php`, copied from `config.example.php` — deliberately not in git
- the cron job

None of that is in the repository, so later deploys leave all of it alone. This
was tested: a deploy over a live install keeps `config.php`, `state/`, `logs/`,
`backups/` and `vendor/` exactly as they were.

### 3.8 From then on

```sh
git add -A
git commit -m "what changed"
git push cpanel main
```

To roll the site back, revert the commit and push — or check out an older commit
on the server and press **Deploy HEAD Commit**.

### If you would rather the code lived on GitHub

cPanel auto-deploys on a push **to the cPanel repository**. A push to GitHub
does nothing by itself. Either push to both:

```sh
git remote add origin git@github.com:you/spontaneous.git
git push origin main && git push cpanel main
```

…or clone from GitHub in cPanel and deploy either by hand — **Pull or Deploy →
Update from Remote**, then **Deploy HEAD Commit** — or on a schedule, with a
cron job:

```sh
/usr/bin/uapi VersionControlDeployment create repository_root=/home/shiinamaru/repositories/escapes
```

On CloudLinux that binary lives at `/usr/local/cpanel/bin/uapi` instead.

### When a deploy fails

| Where | What is in it |
| --- | --- |
| `~/.cpanel/logs/vc_TIMESTAMP_git_deploy.log` | the deployment itself — start here |
| `~/.cpanel/logs/user_task_runner.log` | the queue that runs it |
| `~/.cpanel/datastore/vc_deploy.sqlite` | deployment history |

| Symptom | Cause |
| --- | --- |
| Deploy button greyed out, no deployment info shown | Dirty working tree, no `.cpanel.yml` at the top level, or no branches. SSH in, `cd` to the repo, run `git status` |
| Deploy reports success but the site is unchanged | `DEPLOYPATH` points somewhere else. Check the first task in `.cpanel.yml` |
| Fares revert to an older round after a deploy | `data/escapes.js` is being overwritten — the `cp -n` line was changed to `cp -f` |
| `Permission denied (publickey)` when pushing | The key is uploaded but not *authorised* in SSH Access |
| Push rejected mentioning `denyCurrentBranch` | You pushed a branch other than the one checked out on the server |

To deliberately force the committed `data/escapes.js` or `tools/airports.json`
back onto the server, delete the server copy and deploy again; `cp -n` will then
seed it.

## What a run actually does

1. If the round on the site has stopped accepting bookings, clears its fares
   and switches the page to "no round open". **Free**, and it keeps going.
2. Fetches the official Singapore Airlines page and reads its dates from the
   terms. **Free.** If the round matches what's already live, it stops here.
3. A new round: parses the 8 fare tables into ~100 rows of plain text.
4. Searches the web for the Scoot half, since flyscoot.com blocks automated
   requests at the edge.
5. One model call turns both into JSON.
6. Validates. Every Singapore Airlines fare must be exactly 30% off and every
   Scoot fare exactly 15%, codes must be known, blackout days inside the
   month. Fail anything and the live file is untouched.
7. Backs up the old file, writes the new one, emails you.

The full list of checks is in [`tools/README.md`](tools/README.md).

## Cost

| | |
|---|---|
| A day before the round appears | **$0** — one HTTP fetch, no API call |
| A day after it has been found | **$0** — stands down, no request at all |
| The run that finds a new round | **~$1** |
| Per year | **~$12** |

Setting `'includeScoot' => false` in config drops it to roughly $0.30 a round
and makes every published fare come from Singapore Airlines directly, at the
cost of the ~90 Scoot Economy fares.

---

## Troubleshooting

Everything lands in `sq.shiina.sg/tools/logs/update.log`.

| Symptom | Cause and fix |
|---|---|
| `--check` reports `HTTP 404` | Singapore Airlines rejected the User-Agent, or moved the page. Open `sqUrl` from config in a browser: if it loads, it's the agent — see the note at the top of `tools/src/Fetcher.php`. The updater falls back to web search regardless, so this degrades rather than breaks |
| `HTTP 403` | Blocked at the edge. No header fixes this; the web-search fallback covers it |
| status `0`, connection error | Host blocks outbound HTTPS. Ask support to allow it |
| `Composer autoloader not found` | 2.2 didn't run, or `vendor/` landed somewhere else. Check the `autoload` path in config |
| `No API key` | `~/.anthropic-key` missing, or unreadable by the cron user. Check `chmod 600` and that it's in the right home directory |
| `Could not write .../escapes.js` | The cron user can't write `data/`. `chmod 775 sq.shiina.sg/data` |
| `authentication_error` | Key revoked, mistyped, or has a stray newline. Re-paste it |
| `Call to undefined method ...createStream` | The installed SDK predates the parameters used. `cd tools && composer update` |
| 400 mentioning `fallbacks` | Your SDK predates server-side fallbacks. Delete the `'fallbacks' => 'default',` line and the `BETAS` constant's contents in `tools/src/Extractor.php` |
| Validation rejects many fares at ~29.99% | A source published rounded figures. Read `tools/state/last-research.txt` and correct by hand |
| Nothing in the log at all | Cron isn't firing. Check the PHP path is absolute and the script path is right |
| Log only says "Standing down" | Working as intended — it already has this month's round. `--check` shows the full picture, and `--force` overrides |
| No email, but the log looks fine | `fromEmail` isn't a real mailbox on your domain |

### Fixing a rejected round by hand

When validation fails, the raw sources are kept. The parsed Singapore Airlines
tables are in `tools/state/last-sq-tables.tsv`, the search text in
`tools/state/last-research.txt`, and the model's structured attempt in
`tools/state/last-payload.json`.

Correct the JSON, then feed it straight back:

```sh
/usr/local/bin/ea-php83 tools/update-escapes.php \
  --fixture=tools/state/last-payload.json --force
```

It goes through the same validation, so a correction that's still wrong is
still caught.

### Rolling back

The previous twelve data files are in `tools/backups/`, timestamped. To undo a
bad publish, copy one back over `data/escapes.js`. No other state needs
touching.

---

## Updating by hand instead

You don't have to use the updater at all. `data/escapes.js` is a readable file
with one row per fare, and editing it is documented in the
[main README](README.md#by-hand). The site has no build step, so a corrected
file is live as soon as you upload it.
