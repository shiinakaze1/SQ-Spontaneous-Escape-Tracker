# Deploying to cPanel

End to end: the site, then the monthly updater. About 20 minutes the first
time. Nothing here needs SSH except Composer, and there's a workaround for
that if your plan doesn't offer it.

**This install deploys by [Part 4.2](#42-git-with-cpanel-pulling-from-github)** —
a public GitHub repository, cloned over HTTPS by cPanel, deployed with
`.cpanel.yml`. Part 1 is the manual fallback; Part 3 is the SSH route and is
not in use.

Paths below are written against the site root `~/sq.shiina.sg`, where `~` is
your cPanel home directory. If you move the site, the one place that must
change is `DEPLOYPATH` in [`.cpanel.yml`](.cpanel.yml).

---

## Part 1 — the site

The site is static HTML, CSS and JavaScript. No PHP, no database.

### 1.1 Upload

> Prefer to push with Git and never touch a zip again?
> **[Part 3](#part-3--deploying-with-git-instead-of-uploading-a-zip)** replaces
> 1.1 and 1.2. No SSH client? **[Part 4](#part-4--deploying-without-ssh)** has
> four routes that do not need one, including Git. The rest of Part 1 and all
> of Part 2 apply either way.

Build the bundles on your Mac, from the project folder:

```sh
sh make-bundles.sh
```

Then in cPanel → **File Manager** → `sq.shiina.sg` → **Upload**, drop in
`escapes-full.zip`, right-click it → **Extract**, and delete the zip
afterwards.

> Use `escapes-full.zip` **only this once**. Once the updater has run, the
> server's `data/escapes.js` and `tools/airports.json` are newer than the
> committed copies, and re-extracting the full bundle would revert your fares
> to an old round. For every update after today use `escapes-update.zip`, which
> leaves those two alone — see [Part 4](#part-4--deploying-without-ssh).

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

### 2.1 Pick a PHP binary for the cron

**The version your domain runs on does not matter here.** The site is static
HTML, CSS and JavaScript — it never executes PHP, so an account sitting on
7.4 serves it perfectly well. PHP is needed only by the monthly cron, and a
cron line names the interpreter by absolute path. You are choosing a binary,
not changing an account setting.

You need **8.2 or newer**: the page-reading code itself only needs 8.0, but
the Anthropic SDK requires 8.1 and one of its dependencies requires 8.2.

Most cPanel hosts carry several PHP builds side by side. To list them:

```sh
ls -1 /opt/alt/php*/usr/bin/php /usr/local/bin/ea-php* 2>/dev/null
```

The `/opt/alt/phpNN/usr/bin/php` family is CloudLinux's alt-php, and it
usually runs ahead of the EasyApache builds — it is common to find 8.2, 8.3
and 8.4 there on an account whose domain is still on 7.4.

Then confirm the one you picked has what the updater needs. cPanel → **Cron
Jobs**, add this a couple of minutes ahead, let it fire once, read the email
it sends you, then delete it:

```
/opt/alt/php83/usr/bin/php -v; /opt/alt/php83/usr/bin/php -m | grep -ixE 'curl|json|openssl'
```

You want the version line to say 8.2 or newer, and all three extensions
listed back. Drop the `| grep ...` part to see every extension the build has.

**No XML or DOM extension is needed.** The page parser works on the raw
string, because `ext-dom` is missing from some shared hosts — CloudLinux
alt-php ships it separately and plenty of accounts do not have it. If you
find `dom` is absent, nothing is wrong and nothing needs enabling.

> **Never put a `%` in a cron command.** cron reads the first unescaped `%`
> as "end of command, the rest is standard input", so a command containing
> one is silently cut in half and usually dies with a quoting error such as
> ``unexpected EOF while looking for matching `"'``. Write `\%` if you truly
> need one. Nothing in this guide needs one — the probe above deliberately
> uses `grep` instead of `printf` for that reason.

If a build is missing something and you are on CloudLinux, cPanel → **Select
PHP Version** → **Extensions** will let you tick it on.

Keep the path you settled on. You need it in 2.7, and bare `php` will not do:
cron runs with a minimal `PATH`.

### 2.2 Install the SDK

**Composer never has to exist on the server.** It is a build-time tool: it
reads `tools/composer.json`, downloads some PHP files into `vendor/`, and its
job is finished. Nothing at run time calls it. So you can produce `vendor/`
anywhere — your Mac — and move the result across.

`vendor/` is also not something git should carry. It is third-party code, it
is 34 MB, and the repository is public. Treat it the way `tools/config.php`
is treated: installed once, by hand, owned by the server, invisible to git
and to `.cpanel.yml`. It only changes when you deliberately update the SDK.

#### If you have SSH and Composer on the server

```sh
cd ~/sq.shiina.sg/tools
composer install --no-dev --optimize-autoloader
```

#### Otherwise: build it on your Mac and upload one zip

In the project folder:

```sh
composer install --working-dir=tools --no-dev --optimize-autoloader
zip -qr vendor-bundle.zip vendor
```

That writes `vendor-bundle.zip`, about 7 MB. (`.gitignore` already ignores
`*.zip`, so it will not be committed.)

Then, in cPanel → **File Manager**:

1. Open `sq.shiina.sg` — the domain folder itself, **not** `tools/`.
2. **Upload** → `vendor-bundle.zip`.
3. Back in File Manager, right-click it → **Extract**. Accept
   `/home/<you>/sq.shiina.sg` as the destination.
4. Delete `vendor-bundle.zip` once it has extracted.

You should end up with `sq.shiina.sg/vendor/autoload.php`. That exact path is
what the updater looks for, so if it is one level out, nothing will run.

Uploading one zip rather than the unpacked folder is not just about size:
`vendor/` is several thousand small files, and File Manager and FTP both
handle that badly.

`vendor/` sits inside the document root, so it is kept off the web by the
`RedirectMatch 404 "/vendor/"` rule in `.htaccess`. Worth confirming after
you extract: `https://sq.shiina.sg/vendor/autoload.php` must return 404, not
a blank page or a download.

### 2.3 Get an API key

Sign in at [platform.claude.com](https://platform.claude.com) → **API keys** →
**Create key**. Copy it once; the console won't show it again.

You'll need credit on the account. How much a round costs depends on how much
searching it takes, so check **Usage** in the console after your first paid
run rather than trusting an estimate — see *Cost* below, and the daily cap
that stops a runaway cron.

### 2.4 Store the key outside the web root

This is the step worth getting right. In **File Manager**, navigate up out of
`sq.shiina.sg` to your home directory `~`, then **+ File** →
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
/opt/alt/php83/usr/bin/php tools/update-escapes.php --check --verbose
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
/opt/alt/php83/usr/bin/php tools/update-escapes.php \
  --fixture=tools/fixtures/jan-2027.json --dry-run --verbose --force
```

Expect `Validation passed: 218 fares for January 2027`. This exercises
everything except the API calls, using a known-good round.

**Costs real credit — the real thing, without writing.**

```sh
/opt/alt/php83/usr/bin/php tools/update-escapes.php --dry-run --verbose --force
```

`--force` makes it rebuild the round already live, so you can compare the
result against what's there. The rendered file lands in
`tools/state/dry-run-escapes.js`. Look at it before going further.

### 2.6b Running those tests without a shell

Every command in 2.6 can be run as a **one-off cron job** instead. cPanel →
**Cron Jobs**, set the time two or three minutes ahead, paste the command,
save, wait for it to fire, read the email, then **delete the job**.

Four rules for a test job, all different from the live one in 2.7:

- **Delete the job as soon as it has fired.** A cron job repeats; a test
  should not. This matters most for the paid run in test 2 below, which bills
  the account on every fire.
- Put your address in cPanel's **Cron Email** box. For the live job you leave
  it empty; for a test it is how you see the result.
- Keep `--verbose` and do **not** append `>/dev/null 2>&1`. That redirect is
  what makes the live job quiet, and it would throw away the output you are
  testing for.
- Use absolute paths throughout, including after `--fixture=`. Cron starts in
  your home directory, not the site folder.

#### Test 1 — the "no round open" page

Clears the live fares and switches the site to the between-rounds page, the
state it reaches by itself at the end of every month. Try it as a dry run
first, which writes nothing:

```
/opt/alt/php83/usr/bin/php $HOME/sq.shiina.sg/tools/update-escapes.php --dump --dry-run --verbose
```

Then for real:

```
/opt/alt/php83/usr/bin/php $HOME/sq.shiina.sg/tools/update-escapes.php --dump --verbose
```

Load the site: the map, filters and table are gone, replaced by a card
explaining that no round is open and when the next is due. The old data is
backed up to `tools/backups/` first.

> **Restore it afterwards — this does not undo itself.** The daily run
> stands down while the round it last published is still the current one, and
> clearing the page does not change that record. Left alone, the site stays
> empty until Singapore Airlines publishes the *next* round. Putting it back
> costs nothing:
>
> ```
> /opt/alt/php83/usr/bin/php $HOME/sq.shiina.sg/tools/update-escapes.php --fixture=$HOME/sq.shiina.sg/tools/fixtures/jan-2027.json --force --verbose
> ```

#### Test 2 — reading the fares off the Singapore Airlines site

Free, and the one that matters most on a new server — it proves the host can
reach singaporeair.com and that the page parser works there:

```
/opt/alt/php83/usr/bin/php $HOME/sq.shiina.sg/tools/update-escapes.php --check --verbose
```

Expect `Official page: January 2027 (book by 2026-12-31), 8 fare tables, 101
rows`. If the table and row counts come back as `0`, the fetch worked but the
parse did not — that is the thing to report, not a missing extension.

The step above stops before the model is involved, and it is the one to run
as a cron job.

> ### Do not put a paid run in a cron job
>
> The command below reaches the model and **bills your account every single
> time it fires**. A cron job is a repeating thing. Worse, this exact
> combination never stands itself down: `--force` skips the "already have
> it" check, and `--dry-run` returns before writing the state file that
> would stop a repeat. Left in cPanel's cron list it will keep charging you
> until you notice.
>
> If you want to run it, run it **once**, from cPanel → **Terminal** if you
> have it. If cron is your only way to run anything, create the job, let it
> fire once, and **delete it in the same sitting** — before you go and look
> at the result.

```
/opt/alt/php83/usr/bin/php $HOME/sq.shiina.sg/tools/update-escapes.php --dry-run --force --verbose
```

`--dry-run` writes nothing and leaves the result in
`tools/state/dry-run-escapes.js`. Drop it when you want it to actually
publish. Run from the cleared state of test 1, that is the full round trip:
empty site → real extraction → fares back on the map.

The updater will not let this happen more than three times in 24 hours — see
*Cost* → *The daily cap* — but the cap is a backstop, not permission to
leave a paid job scheduled.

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
/opt/alt/php83/usr/bin/php $HOME/sq.shiina.sg/tools/update-escapes.php >/dev/null 2>&1
```

Substitute the absolute PHP path you settled on in 2.1 — cron's `PATH` is
minimal and bare `php` usually fails, and the binary the cron uses has
nothing to do with the version your domain is set to.

Leave cPanel's own "Cron Email" box empty; the script sends its own mail, and
you'd otherwise get a message every single day.

#### The first half of the month is skipped entirely

Singapore Airlines publishes from mid-month onwards, so a fetch on the 3rd
asks a question that cannot yet be answered yes. From the 1st to the 13th the
run makes **no HTTP request at all** and exits:

```
Day 7: too early to look. Singapore Airlines publishes from mid-month, so the
hunt starts on the 14th. Nothing fetched, nothing spent.
```

That is `'huntFromDay' => 14` in `tools/config.php`; set it to `1` to look
every day. `--check`, `--force` and `--dump` ignore it, so diagnostics and
deliberate runs still work on the 5th.

It is not only about saving a request. An unreadable page sends a run to the
paid web-search fallback, and between rounds an unreadable page is exactly
what the official page might be — so the blackout removes the one way an
early-month run could spend money for nothing.

**The 1st still clears the site.** The expired round has to come off, and that
is local work: no network, no model. Only the hunt is skipped.

#### Dates are Singapore dates

The script pins itself to `Asia/Singapore` (`'timezone'` in config). Booking
closes at 11.59pm SGT and the travel month is a Singapore month, so the month
boundary and the hunt window have to agree with that. Shared hosts commonly
run UTC, which would roll the month over eight hours early and move the hunt
window by a day. Log timestamps are SGT for the same reason.

#### What it does across a month

A run in January is waiting for the **February** round, because that is what
January publishes. So:

| Day | State | What happens | Cost |
|---|---|---|---|
| 1st | January's booking window has closed | **Clears the expired fares**, backs them up, emails you, then keeps hunting | $0 |
| 1st onward | Site says no round is open | Fetch the page, see nothing new, exit | $0 |
| The day February appears | Found it | Parse, search Scoot, structure, validate, publish, email | **the one paid run** — see *Cost* |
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
directory to `~/escapes-tools/` (outside the document root), update
`dataFile` in `config.php` to point back at
`~/sq.shiina.sg/data/escapes.js`, and change the cron path to match.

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
| Repository | `~/repositories/escapes` | you, by pushing |
| Live site | `~/sq.shiina.sg` | the deployment |
| Fare data | `~/sq.shiina.sg/data/escapes.js` | the cron |
| Gazetteer | `~/sq.shiina.sg/tools/airports.json` | the cron |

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
ssh USER@shiina.sg echo ok     # must print: ok
```

If that hangs or refuses, the SSH host is not the same as the website address.
cPanel → **SSH Access** shows the right one; on shared hosting it is often the
server hostname (`sNNN.hostingcompany.com`) rather than your domain, and
sometimes a nonstandard port. Whatever works there is what goes in the `git
remote` URL below.

### 3.3 Set the deployment path

Edit the one marked line in `.cpanel.yml`:

```yaml
- export DEPLOYPATH="${HOME:-/home/$(id -un)}/sq.shiina.sg"
```

That resolves to the document root of `sq.shiina.sg`. It is written as `$HOME`
rather than a literal `/home/<user>` path because this file has to be committed
for cPanel to deploy, and a public repository would otherwise publish your
cPanel account name. If a deploy ever fails on it, replace the whole value with
the literal path and try again.

### 3.4 Start the repository on your Mac

```sh
cd /path/to/Spontaneous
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
| Repository Path | `~/repositories/escapes` |
| Repository Name | `escapes` |

### 3.6 Push

```sh
git remote add cpanel ssh://USER@shiina.sg~/repositories/escapes
git push -u cpanel main
```

On a nonstandard SSH port put it in the URL —
`ssh://USER@shiina.sg:2222/home/...` — or give the host an entry in
`~/.ssh/config`.

That push is all it takes. cPanel adds a post-receive hook to every repository
it manages, and the hook runs the `.cpanel.yml` tasks as soon as the push lands.
Watch it under **Git Version Control → Manage → Pull or Deploy**.

### 3.7 Finish the server side, once

The deployment copies files; it configures nothing. After the first successful
deploy, do **2.2 – 2.7** once:

- `vendor/`, built on your Mac and extracted from one zip (2.2)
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
/usr/bin/uapi VersionControlDeployment create repository_root=~/repositories/escapes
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

## Part 4 — deploying without SSH

Part 3 needs an SSH client. If you would rather not use one, there are four
other routes. The first still gives you full Git version control.

| Route | History | Per update | Needs |
| --- | --- | --- | --- |
| **4.2** cPanel pulls from GitHub | full, on the server | push, then two clicks | a GitHub account |
| **4.3** FTPS from a desktop client | local only | drag a folder | an FTP account |
| **4.4** Zip through File Manager | local only | upload, extract | nothing |
| **4.5** Web Disk in Finder | local only | copy files | nothing |

Whichever you pick, **two files on the server must never be overwritten** —
`data/escapes.js` and `tools/airports.json`, both written by the monthly
updater. The committed copies go stale the moment the cron runs, so re-uploading
them silently reverts your fares to an old round. 4.2 handles this through
`.cpanel.yml`; for the rest, [`make-bundles.sh`](make-bundles.sh) builds a
bundle that simply leaves them out.

### 4.1 Build the bundles

```sh
sh make-bundles.sh
```

| Bundle | Use it |
| --- | --- |
| `escapes-full.zip` | **once**, on a clean account — includes the two files above, to seed them |
| `escapes-update.zip` | **every time after** — safe to extract over a live site with overwrite on |

Both leave out `tools/config.php`, `tools/state`, `tools/logs`,
`tools/backups` and `vendor/`, so your key and run state are never in a file
you upload. Both land exactly the same files as the Git route in Part 3.

### 4.2 Git, with cPanel pulling from GitHub

This keeps everything Part 3 gives you — `.cpanel.yml`, the protection for the
two server-owned files, rollback to any commit — with no SSH from your Mac.

1. Create a repository on GitHub and push to it over HTTPS, using GitHub
   Desktop or `git push` with a personal access token. No SSH key needed.

2. cPanel → **Files → Git Version Control → Create**, with **Clone a
   Repository** switched **on**:

   | Field | Value |
   | --- | --- |
   | Clone URL | your GitHub repository |
   | Repository Path | `~/repositories/escapes` |

   **An HTTPS clone URL only works for a public repository.** cPanel does not
   support private repositories over HTTPS — it rejects credentials inside a
   remote URL, and its own documentation says private access requires SSH. If
   you want the repository private, the clone URL has to be the SSH form
   `git@github.com:you/escapes.git`, with the server's public key added to
   GitHub as a **deploy key** (GitHub → repo → Settings → Deploy keys). That is
   the *server* authenticating to GitHub, so you still never open an SSH
   session yourself — but it does need SSH enabled on the account.

3. To deploy: **Git Version Control → Manage → Pull or Deploy** → *Update from
   Remote*, then *Deploy HEAD Commit*.

So each update is: commit and push to GitHub, then two buttons in cPanel.

The deploy half can be put on a schedule, in cPanel → Cron Jobs:

```sh
/usr/bin/uapi VersionControlDeployment create repository_root=~/repositories/escapes
```

On CloudLinux that binary is at `/usr/local/cpanel/bin/uapi`. Note this deploys
whatever commit the server has already pulled — I have not confirmed a
documented API for the *pull* step, so treat *Update from Remote* as a button
you press, and the cron as a convenience rather than full automation. If you
want a push to deploy with nothing else to do, that is Part 3 and it needs SSH.

> **What a public repository exposes.** `.cpanel.yml` has to be committed for
> cPanel to deploy at all, so whatever is in it is public. It is written with
> `$HOME` rather than a literal `/home/<user>` path for exactly that reason, and
> no committed file names the cPanel account. What does remain visible is the
> site root directory name, `sq.shiina.sg`, which is the public domain anyway.
> There is no key material anywhere in the repository — `tools/config.php` is
> gitignored and the API key lives in `~/.anthropic-key`, outside the project.

### 4.3 FTP, from a desktop client

cPanel → **Files → FTP Accounts** → create one with its directory set to
`~/sq.shiina.sg`, so the account cannot reach the rest of your
home directory.

In FileZilla, Cyberduck or Transmit, connect with **FTP over TLS (explicit)**
on port 21 — not plain FTP, which sends your password in the clear. Some hosts
expose SFTP on port 22 instead; that is SSH underneath, so skip it if SSH is
what you are avoiding.

The reliable way to use it is to upload `escapes-update.zip` and extract it in
File Manager, rather than dragging the tree across and relying on yourself to
remember the exclusions. If you do drag files directly, never upload:

```
data/escapes.js      tools/config.php     tools/logs/
tools/airports.json  tools/state/         tools/backups/      vendor/
```

### 4.4 Zip through File Manager

The simplest route, and it needs nothing installed.

1. `sh make-bundles.sh` on your Mac
2. cPanel → **File Manager** → `sq.shiina.sg` → **Upload**
3. Drop in `escapes-update.zip` (or `escapes-full.zip` the first time)
4. Right-click it → **Extract**, let it overwrite
5. Delete the zip afterwards

### 4.5 Web Disk

cPanel → **Files → Web Disk** → enable it for your account, then on your Mac,
Finder → **Go → Connect to Server** with the URL cPanel shows. The account
mounts as a volume and you copy files across like any folder. Same exclusion
list as 4.3.

Convenient for a one-line fix; slower than a zip for a full update.

### 4.6 Version control without any of this

Server-side Git and local Git are separate things. Even if you deploy by zip,
you can still keep the history on your Mac:

```sh
git add -A
git commit -m "what changed"
```

That alone gives you a diff of every change and the ability to roll back —
`git checkout` the old commit, rebuild the bundle, upload it. The only thing
you lose by not using Part 3 is deployment happening on push.

### 4.7 A note on cPanel's Terminal

cPanel has a browser-based **Terminal** (under Advanced, if your host enables
it). It is a shell on the server without an SSH client. No step in Part 2
requires one — `vendor/` is built on your Mac and uploaded as a zip (2.2) —
but it is the easiest way to run the updater by hand and read a log, so it is
worth checking for even if you deploy by zip.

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
| The run that finds a new round | **paid** — see below |
| `--check`, `--dump`, `--fixture=...` | **$0** — these never reach the model |

**Only one kind of run costs anything**: one that reaches the model, which
means a plain run that has found a new round, or anything with `--force`
that is not also `--fixture=`. A paid run makes up to three model calls —
a web search for Scoot, sometimes a second for Singapore Airlines, and the
structuring call that transcribes every fare at effort `high` with up to
128,000 output tokens.

### What a run actually measured

One real run, logged on 21 December 2026, published 214 fares and cost about
**$5**. Where it went:

| Call | Input tokens | Output tokens | Cost |
|---|---|---|---|
| Scoot web search | 964,941 | 20,657 | **$4.27** |
| Structuring | 14,218 | 21,809 | $0.49 |

An earlier version of this guide said "about $1 per round" and "$5 covers
well over a year". That was a guess, and it was wrong by a factor of five.

Nearly all of it was one number: **964,941 input tokens on a single search
call.** Web search results stay in the conversation and are re-sent on every
following turn, so the input bill grows with roughly the *square* of the
number of searches. That call was allowed 25. It is now allowed 6, at effort
`medium` rather than `high` — see `SEARCH_MAX_USES` in
`tools/src/Extractor.php`, which is the one number to change if runs still
cost more than you want.

Every paid run now logs what it spent, so this can never be invisible again:

```
This run used 979,159 input and 42,466 output tokens — about $4.77 at list
prices. The console Usage page is the real figure.
```

Those are list prices for `claude-opus-5-5`. The authoritative figure is
yours, at [platform.claude.com](https://platform.claude.com) → **Usage**.

### The cheapest useful configuration

The Scoot search *is* the cost. Singapore Airlines' own fares are read
straight off their page for free, and only the structuring call is needed to
turn them into the site's data. Setting:

```php
'includeScoot' => false,
```

in `tools/config.php` skips the search entirely and takes a run from roughly
$5 to roughly **$0.50**, at the cost of the ~90 Scoot Economy fares. If you
mostly care about Singapore Airlines Business and Premium redemptions, this
is the setting to use. `config.example.php` now ships with it off.

**The page keeps up by itself.** The airline filter is built from the fares
actually in `data/escapes.js`, not from a setting: with no Scoot fares the
"Operated by" group disappears entirely — a one-airline filter can only ever
mean "all of them" — and the headline drops to "Saver awards at 30% off on
Singapore Airlines". Set `includeScoot` back to `true` and the next published
round brings the filter back on its own. Nothing to edit in the site.

> `tools/config.php` lives on the server and is deliberately not in git, so
> deploying does **not** change it. Edit it in File Manager at
> `sq.shiina.sg/tools/config.php`. And the change only takes effect when a
> round is next published — until then the live data still holds its Scoot
> fares, and the filter stays, correctly, on show.

### The daily cap

Because a paid run is easy to trigger by accident, the updater refuses more
than **two paid runs in any rolling 24 hours** and stops before spending:

```
Stopping before the paid step: 2 paid runs already in the last 24 hours...
```

Change it with `'maxApiRunsPerDay'` in `tools/config.php` (`0` disables it),
or pass `--allow-spend` for a single deliberate extra run. The default is
**two**, chosen against a measured $5 run rather than the $1 I had guessed. The count lives in
`tools/state/api-runs.json` and is written *before* the calls are made, so a
run that fails halfway still counts — a failing run is exactly the kind that
repeats. `--check`, `--dump` and `--fixture=` are never counted, because they
never reach the model.

---

## Troubleshooting

Everything lands in `sq.shiina.sg/tools/logs/update.log`.

| Symptom | Cause and fix |
|---|---|
| `--check` reports `HTTP 404` | Singapore Airlines rejected the User-Agent, or moved the page. Open `sqUrl` from config in a browser: if it loads, it's the agent — see the note at the top of `tools/src/Fetcher.php`. The updater falls back to web search regardless, so this degrades rather than breaks |
| `HTTP 403` | Blocked at the edge. No header fixes this; the web-search fallback covers it |
| status `0`, connection error | Host blocks outbound HTTPS. Ask support to allow it |
| `Composer autoloader not found` | 2.2 didn't run, or the zip extracted a level out. You need `sq.shiina.sg/vendor/autoload.php` exactly — a nested `sq.shiina.sg/vendor/vendor/` is the usual mistake |
| `Parse error: syntax error, unexpected ...` | The cron is on too old a PHP. Check the path in the cron line against 2.1; `/usr/local/bin/php` and bare `php` often point at 7.4 |
| `Class "Anthropic\Client" not found` | `vendor/` extracted but incompletely. Re-upload the zip rather than patching it |
| `No API key` | `~/.anthropic-key` missing, or unreadable by the cron user. Check `chmod 600` and that it's in the right home directory |
| `Could not write .../escapes.js` | The cron user can't write `data/`. `chmod 775 sq.shiina.sg/data` |
| `authentication_error` | Key revoked, mistyped, or has a stray newline. Re-paste it |
| `Call to undefined method ...createStream` | The installed SDK predates the parameters used. `cd tools && composer update` |
| 400 mentioning `fallbacks` | Your SDK predates server-side fallbacks. Delete the `'fallbacks' => 'default',` line and the `BETAS` constant's contents in `tools/src/Extractor.php` |
| Validation rejects many fares at ~29.99% | A source published rounded figures. Read `tools/state/last-research.txt` and correct by hand |
| Nothing in the log at all | Cron isn't firing. Check the PHP path is absolute and the script path is right |
| Cron emails ``unexpected EOF while looking for matching `"'`` | The command contains a `%`, which cron treats as end-of-command. Escape it as `\%`, or rewrite without it (see 2.1) |
| `Stopping before the paid step` | The daily cap tripped: two paid runs in 24 hours. Almost always a cron job still scheduled, or one failing and retrying. Find it in cPanel → Cron Jobs and delete it. `--allow-spend` overrides for one deliberate run |
| Log only says "Standing down" | Working as intended — it already has this month's round. `--check` shows the full picture, and `--force` overrides |
| No email, but the log looks fine | `fromEmail` isn't a real mailbox on your domain |

### Fixing a rejected round by hand

When validation fails, the raw sources are kept. The parsed Singapore Airlines
tables are in `tools/state/last-sq-tables.tsv`, the search text in
`tools/state/last-research.txt`, and the model's structured attempt in
`tools/state/last-payload.json`.

Correct the JSON, then feed it straight back:

```sh
/opt/alt/php83/usr/bin/php tools/update-escapes.php \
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
