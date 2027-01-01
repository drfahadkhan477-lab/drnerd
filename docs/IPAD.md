# Getting Systole onto an iPad, in Safari
For private Pages guests, follow [the controlled update](CONTROLLED-UPDATE.md). The private Worker now serves an online quiz separately. Offline instructions below apply to the owner.


The short version: **iOS and iPadOS Safari cannot open a local HTML file.** Not
from Files, not from iCloud Drive, not by typing a `file://` URL — Apple removed
that in iOS 8 and has not put it back. That single restriction is the whole
reason a 32 MB `systole.html` needs a third-party app like Documents to open at
all, and no amount of work on the file itself changes it.

So the file has to come from a URL. The good news is that once it does, Safari
gives you something better than Documents ever could: **Add to Home Screen**
turns Systole into a real app — its own icon, no browser chrome, its own window
in Split View — and the service worker keeps it working with the network off.

Two windows of it at once in one browser (two tabs, or two Safari windows in
Split View) share one progress record and one set of reference notes, and each
takes what the other wrote as it is written, or when it is next looked at if it
was suspended; the question on screen is left alone. Two answers given in the
two windows within a moment of each other, before either has heard of the other,
can still compete for the progress record. The review log checks for other
writers when saving and combines new reviews when the earlier entries agree.
If another window restored a backup or changed earlier entries, the app can
refuse a conflicting log save. If you see “Review log not saved”, export
that window’s copy before reloading. The export preserves your local rows,
but cannot confirm that the shared log is backed up. Ink, sticky notes and
chats still use the latest write, so annotate in one window.

If IndexedDB was unavailable, a separate offline review log may remain
on this device. When Systole finds both copies, choose Cancel to view and
export the offline copy. Reload and choose OK to continue with the saved
log. Systole keeps the copies separate and may ask again on later launches.

Under **Progress → Your data**, choose **Export encrypted backup** to protect
your backup with a passphrase. Save the file and keep its passphrase somewhere
safe. Systole cannot recover the passphrase for you. To restore, choose
**Import backup**, select the file, and enter the passphrase. You can also use
**Export everything** to save a plain JSON backup. For either format, review
the sections and incoming counts before confirming. A listed empty section
replaces its local data. Omitted sections stay on the device: a backup made
before 30 December 2026 has no Practice Lab section, so your Lab schedule stays.
Cancel to leave your records and images untouched.

Build the thing you host:

```bash
npm run build   # → build/systole.html   (the export: SYSTOLE_SRC, or the one file in source/)
npm run pwa     # → content/, then dist/
```

`npm run build` is `scripts/assemble-app.js`. `npm run pwa` runs the next two
steps together, in order: `extract-content.js`, then `build-pwa.js`. If you run
those two scripts by hand instead, run **both, in that order, every time.** The
first is easy to skip on a rebuild — `content/` is already there, so the split
appears to work. It does not: `dist/index.html` and `dist/app.js` would be the new build and
`dist/content/` the old one, and nothing on screen would say so. `build-pwa.js`
now compares the digest `extract-content.js` wrote into `content/manifest.json`
against the file it is splitting and refuses the pair when they disagree,
naming both. This sequence is what the refusal is asking for.

`dist/` is a plain static folder — the bank, its figures, the reference notes'
figures, the shell and the fonts, and nothing else (`build-pwa.js` prints its
largest file on every build). Nothing in it needs a server that can run
code, so any static host will do.

---

## Which route

| | Where the content lives | Offline | Effort |
|---|---|---|---|
| **Tailscale** | your own machine | full, after one download | one install |
| **Cloudflare Pages + Access** | Cloudflare, behind a login | full | ~15 min, needs an account |
| **Plain LAN over HTTP** | your own machine | **no** | one command |

**The question bank is licensed.** Tailscale keeps it on hardware you own and
serves it only to your own devices. Cloudflare means uploading it to someone
else's storage, private URL or not. That is a judgement call about your licence,
not a technical one — which is why there is no single recommendation here.

---

## 1. Tailscale — private, TLS, nothing uploaded

For the local Apex tutor, use [the dedicated FastAPI and Serve setup](APEX-ASK.md#private-ipad-access-with-tailscale-serve).
The folder setup below serves the offline PWA only.

Tailscale gives your machines a private network with real HTTPS certificates.
The iPad talks to your laptop directly; nothing is published anywhere.

It takes two commands because of a macOS limitation worth knowing about:
`tailscale serve` can point at a **folder** or at a **local port**, but the
folder form is unavailable on the Mac App Store and Standalone builds — the app
sandbox forbids it. So a small web server holds the folder, and Tailscale
proxies its port. That form works on every platform, so it is the one
documented here.

```bash
# 1. serve the folder locally. python3 ships with macOS; nothing to install.
cd /path/to/dist
python3 -m http.server 8080

# 2. in a second terminal, put that port on your tailnet
tailscale serve --bg 8080
tailscale serve status          # prints the https://<machine>.<tailnet>.ts.net URL
```

The first `tailscale serve` will offer to enable HTTPS certificates for your
tailnet if they are not already on — say yes; the URL depends on it.

`python3 -m http.server` is enough: the suite passes 34/34 against it, with the
manifest, the woff2 faces, the webp figures and the service worker all served
under the right content types by its stock table. If you would rather use the
repo's own server, `node scripts/serve.js 8080 dist` is equivalent.

Install Tailscale on the iPad from the App Store, sign in to the same account,
open that URL in Safari, then **Share → Add to Home Screen**.

To stop sharing: `tailscale serve off`.

Why this works when a LAN address does not: service workers require a *secure
context*. `https://….ts.net` is one; `http://192.168.1.42` is not. No secure
context means no service worker, which means no offline and no real install —
just a web page that stops working when you close the laptop.

**Press "Download the rest" first.** Figures are otherwise fetched one at a
time, as you meet the questions that use them — which would mean every figure
you had not already seen was a broken image the moment the laptop slept. The
card on the Progress screen pulls every figure down in one go, over the wifi you
are already on. After that the tablet holds the whole
bank whether or not the machine that served it still exists.

## 2. Cloudflare Pages + Access — works from anywhere, and needs no computer

Free, Access is free for up to 50 users, and the whole thing can be done from
the iPad: the dashboard's direct upload takes a **zip**, not just a folder, so
the zipped `dist/` can be picked straight out of Files.

### Check every host before a private release

**Keep the licensed origin owner-only.** The Worker checks the signed Access
identity for Apex and for `content/`. Other asset GET and HEAD requests (the
page, its code, the icons) go to Pages through `env.ASSETS.fetch` without that
check (`src/worker/apex.js`). Access must cover the entire host. A guest quota of zero still leaves asset access up to
that policy. Direct other learners to the [public app](PUBLIC-APP.md#check-the-public-target)
with their own materials.

Start a new project with an empty site or a synthetic build. Inventory the
project's addresses and policies in the dashboard. For each route below use
a fresh browser without a service worker, then a separate authorized session.
Use invented assets on a synthetic deployment only. Never fetch a licensed
file as a test. Check deployed policy coverage for existing private hosts
without opening their content.

| Target | Evidence required before release |
|---|---|
| Private production (`study.example.invalid`) | Signed-out and expired sessions meet Access sign-in or denial for GET and HEAD on the root, shell, service worker, synthetic bank and synthetic figure paths. Confirm that an owner can load the expected synthetic assets. A login page returned as HTML is a failed asset load. |
| Every branch preview, immutable deployment URL, default Pages address, custom domain and alias | Repeat the asset checks or verify the address is disabled. Include older reachable deployments. Verify the Access application and path coverage for each host. Preview and production audiences can differ. |
| Identity and relay on each private host | In local Worker tests, missing, expired and wrong-audience assertions cannot obtain identity or reach a provider. Verify the expected team and audience for each enabled environment. With a valid synthetic owner, check `/api/apex/identity` and a mocked model list. Keep responses private and uncached. |
| Hosted settings and bindings | Keep `APEX_ALLOW_UNAUTHENTICATED` unset on production and previews. Verify which provider secrets and model restrictions are present without recording values. Confirm the intended `APEX_DB` binding where shared limits are required. Isolate preview counters from production. |
| Local development | Keep any authentication override on loopback with synthetic content and stubbed providers. Do not copy it into a hosted configuration. |
| Public project | Use the [public target checklist](PUBLIC-APP.md#check-the-public-target). Check for a distinct project and origin, no private aliases, no hosted relay and no private material. |

To check the hosted settings before a deploy, type what the dashboard shows
for each environment into a settings file (variable values, the names of the
secrets that are set, and the bindings) and run
`npm run worker-policy -- <settings.json>`. It runs the Worker's own handler
on those settings, with no network and synthetic identities. It reports an
open relay, roles or a daily cap with no `APEX_DB`, each role's measured
requests a minute and a day, whether a second person keeps their own
allowance, the models the allowlist admits, a variable that is set and that the
Worker does not read (an old name or a misspelled one does nothing), and a
preview that shares production's D1 database. It exits 1 on an unsafe finding. It refuses a
secret's value and prints no identity. It does not read the dashboard, so it
checks the settings as typed. The file format is at the top of
`scripts/worker-policy.mjs`.

Record the date, revision, host class, policy scope, binding status and outcome
for each check. Omit identities, tokens, response bodies and private addresses.
**Hold the release** for an uncovered host, unknown binding, unclear rights or
missing evidence. An authorized device should still launch its synthetic
copy offline. Expiring Access cannot erase local caches or IndexedDB. Handle
device removal separately, preserving personal backups.

### Making that zip, which is not as obvious as it looks

Two things have to be true, and the obvious Windows command gets the second
one wrong in a way nothing warns you about.

**The contents of `dist/` go at the root of the zip, not a `dist` folder.**
Cloudflare looks for `index.html` and `_worker.js` at the top level of what it
unpacks. Open the finished zip: if the first thing you see is `index.html`
beside `_worker.js`, it is right. If it is a folder called `dist`, the site
will 404 and the Worker holding the Gemini key will never be installed.

**The paths inside must use forward slashes.** The zip format requires `/`.
Windows PowerShell 5.1's `Compress-Archive` writes `\` instead —
`content\questions.json` — and nothing complains: iOS Files shows tidy
folders, because its unzipper guesses. Cloudflare's does not. It reads
`content\questions.json` as one oddly-named file at the root, so no `content/`
directory is ever created and every figure, font and icon is missing while the
five root files work perfectly. The app loads, the service worker installs,
and the splash says **"Could not load the question bank"**, with a second line
naming which failure it was. When this happened that second line read *"open
this over http, not as a file"* — the only sentence the loader had, and the
wrong one, which is why it sent the search in the wrong direction. It now says
*"content/questions.json is not on the server (404) — if this was just
deployed, the content folder did not make it into the upload"*, which is the
sentence that would have ended it in a minute.

This happened. 420 of 425 entries were affected; the five that were not are
the five at the root.

Either of these writes correct paths:

```powershell
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory("C:\path\to\drnerd\dist", "$HOME\Desktop\systole-dist.zip")
```

```powershell
tar.exe -a -c -f "$HOME\Desktop\systole-dist.zip" -C dist .
```

```bash
cd dist && zip -r ../systole-dist.zip .        # macOS and Linux
```

To check a zip before uploading it, on any machine with Python:

```bash
python3 -c "import zipfile,sys; n=zipfile.ZipFile(sys.argv[1]).namelist(); print(sum('\\' in x for x in n), 'of', len(n), 'entries use backslashes')" systole-dist.zip
```

Zero is the only acceptable answer.

NOTHING IN THE TEST SUITE CAN CATCH THIS. The build produces a correct
`dist/`; the damage happens afterwards, in a tool outside the repository, to
an artefact nobody verifies again. That is exactly why it is written down here
rather than left to be rediscovered.

### Deploying it

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** →
   **Upload assets**. Give it a name. For initial setup use only an empty or
   synthetic build. Complete the [host checks](#check-every-host-before-a-private-release)
   before selecting any private zip for a subsequent release.
2. **Settings → Access** on the new project → require your email address.
   Cloudflare's Pages docs say this switch covers the preview addresses; their
   "Enable Access on your `*.pages.dev` domain" steps put the `*.pages.dev`
   address itself behind Access, and that is the address the iPad opens.
3. **Settings → Environment variables → Add variable**, name `GEMINI_API_KEY`,
   paste your AI Studio key, and press **Encrypt** before saving. Then add two
   more the same way. They tell the Worker which Access sign-in to believe:
   - `ACCESS_TEAM_DOMAIN`: your Zero Trust team domain, such as
     `yourteam.cloudflareaccess.com`;
   - `ACCESS_AUD`: the **Application Audience (AUD) Tag** of the Access
     application in front of that `*.pages.dev` address. It is shown on the
     application in the Zero Trust dashboard (**Access → Applications**).
     Preview addresses sit behind a different Access application with a
     different tag, so the hosted key refuses requests made from a preview.

   The Worker also refuses `content/` (the questions, figures and notes) to a
   request Access did not sign, including when these variables are unset, so a
   missing or wrong value shows as a bank that will not load, and a preview
   address does not serve it. `APEX_ALLOW_UNAUTHENTICATED` does not open
   `content/`.

   Redeploy once so the running Worker picks them up. Until both are set, the
   hosted key refuses every request and the refusal names the missing variable
   (the app reports it as a rejected API key). A key pasted into Apex settings
   still works, because it never goes through the Worker.
4. Open the `*.pages.dev` URL on the iPad, sign in once, **Add to Home Screen**.
5. Press **Download the rest** on the home screen.

### Hosted providers

The Pages Worker keeps provider keys on the server. Gemini uses
`GEMINI_API_KEY` by default. A personal Gemini key typed in Apex settings
takes precedence for Gemini. A standalone HTML file can use that personal key.
Unless "Remember this key on this device" is ticked, the key is kept in the
tab's sessionStorage, never in localStorage. A key saved by an older build is
kept as remembered, and Settings says so (`src/core/aikeys.js`). sessionStorage
is not memory-only. A reload of the tab keeps the key, and so may a browser
that restores tabs after a restart or a crash, or that reopens a Home Screen
app where it left off. Another tab, or a tab opened fresh, does not have it.
Closing the app is therefore not a guaranteed deletion. Settings → Remove
deletes the key from both stores, reads both back, and says it is removed only
when both were read and neither holds it.

To offer Claude, add `ANTHROPIC_API_KEY` as an encrypted Pages secret and
redeploy. The optional `APEX_CLAUDE_MODELS` regular expression restricts
which model IDs the site lists and accepts. In **Settings → Apex → Claude**,
press **Connect Claude**. Connect lists models without generating a reply.
Settings shows which discovered model Apex will use for each task.
Press Connect again to refresh the list when the provider changes it.

Hosted Claude tutoring requests mark the built-in system instructions and
preceding tool definitions for Anthropic's five-minute prompt cache. Each
turn sends the profile, memory, question, notes and conversation after that
breakpoint. Cache eligibility depends on the model's minimum prefix length.
Use reported read and write counts to measure usage.
[Apex measurement guide](APEX.md)

With the owner-only policy, Access limits the endpoint to your signed-in
address. The Worker separately checks the signed identity. It reads
the token Access signs on each request (`Cf-Access-Jwt-Assertion`) and checks
it against your team's published keys, `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`.
It does not trust a header that only names you, because anyone can type that
header. Without verified Access, the hosted relay refuses requests when the development override is unset. Beyond that,
the Worker caps the output budget for both providers (4096 tokens by default;
Gemini's thinking counts against it), refuses Google's billed hosted tools such
as search grounding and code execution, and checks the selected provider’s model
allowlist. It also limits what one request may carry in: 6 MB in all, at most
16 pictures, and 512 KB of everything that is not a picture. It refuses links to
files or web pages, documents and sound, and any body that is not strict JSON.
A provider's refusal is passed on with its status and `Retry-After`, up to
64 KB, with the hosted key taken out: Google quotes a suspended key in its
refusal, and the app shows the provider's words. `content/` is answered as
`private`, so a cache shared between people may not keep it.

#### Check the shared counters before sharing the site

In the Pages project's production bindings, check which D1 database is bound
as `APEX_DB`. Reuse that database if present. If the binding is absent, create
a database under Storage & Databases → D1 and add it under Settings → Bindings.
After a binding change, redeploy and check the active deployment.

The Worker creates each table on first use. After an authenticated study
request with both limits enabled, this read-only query in the D1 console
checks for the tables without reading anyone's usage or identity.

```sql
SELECT name FROM sqlite_schema
WHERE type = 'table' AND name IN ('apex_rate', 'apex_daily');
```

`apex_rate` holds minute counters and `apex_daily` holds daily counters.
Each `apex_daily` row names its caller by email, or by address where there is
no sign-in, with a UTC day and a count. The Worker keeps today and the six days
before it, and removes older rows after the first counted request of a day.
With no requests, nothing is removed.
A table can survive a configuration change. Check the active settings below
to see which limits apply.

- Without role quotas, a missing or unavailable database leaves the minute
  limiter with a separate count per Worker isolate. That fallback cannot
  enforce one shared limit.
- With role quotas, a failed minute counter blocks the request. An enabled
  daily limit also requires D1, even without roles. If the Worker cannot
  check the daily count, it refuses generation. Model listings do not spend
  daily allowance.

#### Worker settings, and owner and guest quotas

Every variable the Worker (`src/worker/apex.js`) reads is listed here; set
them under the Pages project's Settings → Variables and Secrets.
`tests/verify-worker.js` fails when the Worker reads one this table does not
list, or when a default below differs from the Worker's.

| Variable | Default | What it does |
|---|---|---|
| `GEMINI_API_KEY` | none | The hosted Gemini key (a secret). |
| `ANTHROPIC_API_KEY` | none | The hosted Claude key (a secret). Without it, Claude is not offered. |
| `ACCESS_TEAM_DOMAIN` | none | The Access team the Worker checks signed tokens against. |
| `ACCESS_AUD` | none | The Access application's audience tag. |
| `APEX_ALLOW_UNAUTHENTICATED` | unset | Exactly `yes` serves Apex callers with no Access identity, for `wrangler dev` only. It does not open `content/`. Ignored once `APEX_OWNER_EMAIL` is set. |
| `APEX_MODELS` | Gemini chat models | Regular expression of Gemini model IDs the Worker lists and accepts. The default leaves out picture, sound, live, embedding and agent models. It admits Pro models, which cost more than Flash. |
| `APEX_CLAUDE_MODELS` | Haiku, Sonnet and Opus | The same for Claude. Name any other family here to allow it. |
| `APEX_MAX_OUTPUT` | 4096 | Output tokens one request may ask for, for both providers. |
| `APEX_DB` | unbound | A D1 database binding, the shared counter (above). |
| `APEX_RPM` | 20 | Requests a minute per caller, when `APEX_OWNER_EMAIL` is unset. `0` turns this limiter off. |
| `APEX_OWNER_EMAIL` | unset | The owner's Access address. Setting it turns on owner and guest quotas, and it alone names the owner for every owner check. Requires `APEX_DB`. |
| `APEX_OWNER_LABEL` | `SYSTOLE_ATTRIBUTION`, then `Systole` | The name shown to verified non-owner and role-less users in private Settings. Study screens never display the personal attribution. |
| `SYSTOLE_ATTRIBUTION` | unset | The older name of `APEX_OWNER_LABEL`, read only when that is unset. |
| `APEX_OWNER_RPM` | 20 | The owner's requests a minute. |
| `APEX_OWNER_DAILY` | 300 | The owner's model requests a UTC day. |
| `APEX_GUEST_RPM` | 20 | Each other signed-in person's requests a minute. |
| `APEX_GUEST_DAILY` | 20 | Each other signed-in person's model requests a UTC day. |
| `APEX_DAILY_LIMIT` | unset | The same daily cap applies separately to each identity. With roles, the lower cap applies. This does not bound total site spend. Requires `APEX_DB`. |

#### What a guest gets

With `APEX_OWNER_EMAIL` set, everyone else who signs in is a guest, and their app is the
questions and nothing more: every chapter, the missed and the flagged, the answer with
its explanation, one pearl a day, and Apex on a question they have answered. There is
no Echo Studio, Sessions, Labs, notes, search, review queue, ratings or Settings
(`src/app/guest.js`). With it unset there are no guests: everyone gets the whole app.

Two kinds of limit hold this, and only the first is a lock.

| Held by the Worker, from the signed identity | Held by the page alone |
|---|---|
| The reference notes and their figures (`content/refs-*`) are refused to a guest. | Which screens and buttons are there. |
| Apex's guest allowance, a minute and a day. | Apex only after answering, with no study tools. |
| | One pearl a day, out of thirty the build picks (`scripts/guest-pearls.js`). |

The page learns the role from a cookie the Worker sets on it (`systole_role`). A guest
who deletes that cookie sees the other screens again, without the notes and with the
same allowance. Every guest's browser holds the whole question bank: it has to, to ask
the questions, and nothing here stops it being copied. A guest who used the app before
this keeps the notes their device already took.

If your own iPad opens as a guest's, `APEX_OWNER_EMAIL` is not the address you sign in
with. Correct it, redeploy, and sign in again; nothing on the device is changed or lost.

How the quotas behave:

- A quota of `0` means zero: `APEX_GUEST_DAILY=0` or `APEX_GUEST_RPM=0` shuts
  guests out, and they are told the site gives their account no study
  requests. A value that is not a whole number falls back to the default,
  except `APEX_DAILY_LIMIT`, which then refuses generation and names
  itself.
- With `APEX_OWNER_EMAIL` set and no `APEX_DB`, every request is refused and
  the app says the site's usage limits are not set up. It does not retry.
- The daily count resets at midnight UTC, not at Google's midnight Pacific,
  and the app says which limit was reached.
- **What counts.** The per-minute limit counts model lists and generations
  that pass the relay's body checks. With the explicit Access bypass, both
  limits use the connecting IP. Callers without an IP share one allowance.
  The daily limit counts every model request and is
  charged before the provider answers, so one question can spend several:
  each step of a question that uses study tools is a request, and the app
  retries an overloaded Gemini (`src/core/geminifetch.js`). The guest
  per-minute default is 20, the same as the owner's, so one tool-heavy turn
  (`src/core/apexturn.js`, up to six steps, each of which may be retried)
  can finish inside the minute. The daily guest cap is 20: a guest's app uses no study tools, so a question is one request. The charge
  stays before the answer, so that a burst of parallel requests cannot all
  pass before any is counted.

The platform limit that binds is Cloudflare Pages' per-file ceiling — labelled
"25 MiB" but enforced at **25,000,000 bytes**. The note figures are the files
that approach it, so they ship **one file per unit** (`content/refs-images/<unit>.json`):
adding a unit adds a file rather than growing a shared one, and a unit that
outgrows one file continues in `<unit>.2.json`, `<unit>.3.json` (a unit that
fits keeps its one file and its URL). `build-pwa.js`
refuses a `dist/` with any file over the ceiling and prints the largest file on
every build, so the margin is on screen before a deploy rather than discovered
after one. (This used to be one `refs-images.json` for the whole shelf; it
reached 25.7 MiB with the arrhythmias unit and a deploy broke under it.)

Fully offline afterwards, and reachable from a hospital wifi. The trade is that
`dist/content/` — the bank and its figures — sits on Cloudflare's storage.

**An authenticating proxy does not answer with an error.** Access with an
expired session replies `200 OK` and a sign-in page, which is exactly what a
naive downloader counts as a figure. So every response is checked for an
`image/` content type before it counts, anything else is deleted back out of
the cache rather than left there pretending, and the card turns amber and says
how many failed. Sign in again in a browser tab and press the button once more.

## 3. Plain LAN — quickest, and the most limited

```bash
node scripts/serve.js 8080 dist          # then browse http://<your-ip>:8080
```

Fine for a look. No service worker (see above), so no offline and no install.

---

## Putting the whole bank on the tablet

The split build streams figures on demand — the right default for a web app,
and the wrong one for a ward round. So the Progress screen carries a card (it
lived under the doors on the home screen until that screen had to fit an 11-inch
iPad held sideways):

```
ON THIS DEVICE                          0 of N figures here
▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁
Pull every figure down once and the bank works
with no network at all.              [ Download the rest ]
```

It does not keep a cache of its own: it only *requests* each figure, and the
service worker's ordinary fetch handler does the storing — the same cache, with
the same name and the same eviction, that a figure met the normal way goes
through. Six requests at a time, about ten seconds on a laptop over Tailscale,
and a reload afterwards finds every one without fetching one of them again.
(N is every figure the bank references: the export's, plus the older ACC bank's
when it is merged.)

The card appears only in the split build. In the single file every figure is
already inline, and a button offering to download them would be a lie.

## A code-only deploy: the bank never leaves your devices

Every route above hosts the bank somewhere — on your laptop, or on
Cloudflare's storage behind Access. There is a fourth arrangement where the
host carries **no licensed content at all**: the app is deployed as code, and
the bank lives only in the iPad's own storage, imported once from Files.
Apex can still send study data to the chosen provider after you approve
[sharing in this session](APEX.md#sharing-study-data). Choose **Settings →
Apex → Stop sharing with Apex** to prevent further study requests. Check
the licence and provider terms first (`docs/ROADMAP-NOTES.md`, F9).

On the laptop, after the usual build and extract:

```
node scripts/build-pwa.js build/systole.html --no-content
```

That one command does both halves. It builds `dist/` exactly as usual — every
check still runs on the real bank — then packs the bank as it ships, its
figures, the reference notes' seed and every unit's figure file into
`source/systole-content-v1.zip` (checked with the very code the iPad runs, so a
package the iPad would refuse is refused here), and leaves all of them out of
`dist/`. Deploy `dist/` by any route above; there is nothing licensed in it to
protect. `source/` is gitignored and the leak guard refuses it; keep the zip on
your own devices (AirDrop it to the iPad, or put it in Files).
(`node tools/pack-content.js` makes a bank-only package from `content/` on its
own, if you ever want one without the notes.)

On the iPad, the first launch shows **Import your study content** instead of
the home screen. Pick the zip. It is read, checked (a bad package is refused,
naming the problem in counts and file names, and changes nothing) and stored
in the browser's IndexedDB in one transaction; the app then opens on it, fully
offline, figures included. Re-importing a newer package replaces the old one
whole; your progress, ink, notes and chats live in a separate store and are
untouched, keyed by question id.

What this does not change: the app itself is still built from your export on
the laptop, by the patch chain. What changes is where the bank and the notes
live afterwards — nowhere but on your devices. The app asks for its notes from
`content/` as it always has; in this build those requests are answered from the
imported package, and nothing is asked of the host.

## What "installed" gets you

The shell is 559 KB and the head already declares everything Safari needs:
`mobile-web-app-capable` and its `apple-` twin, `apple-mobile-web-app-title`,
a black-translucent status bar, `viewport-fit=cover` so the layout runs under
the rounded corners, an `apple-touch-icon`, and a web manifest that asks for
`display: standalone`.

Fonts, the question bank and the figures are separate cacheable files rather
than base64 inside the HTML — 250 KB of typeface alone that Safari no longer
has to parse before it can draw anything.

## Measuring battery: the #frames line

Roadmap E5 sets a frame budget from what a real session costs the battery, and
only the iPad can measure that. Open the app in Safari with `#frames` at the
end of its address. A line at the foot of the screen then shows:

- how many frames each canvas drew in the last second, busiest first;
- how many frames were drawn off screen, or while the page was hidden, since
  the line was opened.

It stays on for that tab through reloads, until you tap it. It adds one
update a second to what the page does.

For one reading:

1. Charge the iPad to a known level, close other apps, and note the
   percentage and the time.
2. Open the app with `#frames`, and study as you normally would for a
   session of 30 minutes or more.
3. Note the percentage and the time again, and which screens you spent the
   session on.
4. Note what the line said on each screen, especially any canvas drawing at
   60 frames a second.

Then do one session without `#frames`, so the line's own cost can be told
apart. [the trial run sheet](#ipad-trial-run-sheet) has both sessions in the order of a
whole trial, with a place for each result. `tests/verify-frames.js` holds the app to drawing nothing off screen
or behind a hidden page. The line is how the iPad shows what it does draw.

## A tap that does nothing

WebKit gives no click where the text that was pressed has been taken out of the
page before the finger lifts. Measured on 28 December 2026 in Playwright's
WebKit: 0 of 20 taps kept when the text node was replaced in between, 20 of 20
when the same node was written over, and 20 of 20 either way in Chromium. So a
control that says something new while it may be under a finger writes into the
text it has (`node.data`), or adds beside it, and never sets `textContent` or
`innerHTML`. `tests/verify-frames.js` watches the screens it visits for a control
that breaks this.

## Known limits, stated plainly

- **Not verified on real Safari.** The suites run against Chromium; WebKit is
  not installed in the build environment. Everything here follows from
  documented WebKit behaviour and from the shell's own contents, but nobody has
  watched it boot on an actual iPad.
- **`backdrop-filter`** carries `-webkit-` prefixes throughout, which is what
  Safari wants.
- **Storage is evictable in a Safari tab.** After seven days of Safari use with
  no visit to the site, Safari deletes all of its saved data (localStorage,
  IndexedDB and the service worker's cache together). A Home Screen web app is
  exempt (webkit.org/tracking-prevention), so install it; your progress also
  rides in the export bundle, so take one before a long break. In a tab, the
  Progress screen's data panel says this too.

## Memorizer on the iPad

Memorizer moved to its own repository,
[drfahadkhan477-lab/Memorizer](https://github.com/drfahadkhan477-lab/Memorizer),
with how to put it on the iPad and on a laptop.

## Device preflight

*Folded in from the "Device preflight" section in December 2026.*

What was checked without an iPad, before a trial with one. It follows the
preflight record in the Memorizer repository (`memorizer/DEVICE-PREFLIGHT.md`):
each entry names the commit it was measured on and how, says what it does not
show, and keeps measured results apart from results reused or recorded earlier.
The trial itself is [the trial run sheet](#ipad-trial-run-sheet).

An entry is added, never edited into a newer one: a later run gets its own
heading with its own commit. Counts belong in the suite output and in
`tests/test-stats.json`, not here; an entry says which suites ran, where and
with what result.

### What no preflight can show

Linux Chromium and Linux WebKit are not Safari on an iPad. None of the entries
below measures battery, memory pressure on the device, Safari's storage eviction,
the Home Screen app's own process, Access sign-in on the device, or touch. Those
are the run sheet's.

### 14 December 2026

**Measured on:** branch `claude/dazzling-turing-bxyh9x` from master `1b2b11b`,
Node 22, in a cloud container; no licensed export, no iPad.

- **Access in front of the deployed address.** An unauthenticated request to
  `systole-9hq.pages.dev` (`/` and `/systole.html`) was redirected to the
  Cloudflare Access login. Measured with a plain HTTPS request; it does not show
  what the iPad's signed-in session receives.
- **Storage failure paths, in Node.** `tests/verify-store-pure.js`, with
  `tests/_fakeidb.js` (ported from Memorizer), drives `src/core/store.js`
  through a write refused by its own request, a migration whose read-back
  fails, a write held open, a write that never finishes (with and without an
  answered abort), and a stored key the session could not read. Two were
  defects and are fixed in the same change: a write that never finished held
  `flush()` for ever, and a key that could not be read was written over by the
  session's next save. Run here and under `TZ=America/New_York`; passed.
- **The store in a browser.** `verify-store`, `verify-flushguard`,
  `verify-inksave`, `verify-backup` and `verify-quietquiz` on the synthetic
  build in Chromium, measured now; passed. WebKit is not installed in this
  container: those suites' WebKit run is CI's, on the pull request.
- **Not run here:** the private build and its release gate (the laptop's), and
  every row of the run sheet.

```sh
node tests/verify-store-pure.js
TZ=America/New_York node tests/verify-store-pure.js
node scripts/verify.js <synthetic build> --only store,flushguard,inksave,backup,quietquiz --engine chromium
```

## iPad trial run sheet

*Folded in from the "iPad trial run sheet" section in December 2026.*

A page to work through with the iPad in your hand: an order of work and a place
to write results. It follows the run sheet in the Memorizer repository
(`memorizer/IPAD-RUNSHEET.md`). The detail lives elsewhere and is not repeated
here: installing and Access in [IPAD.md](IPAD.md) ("Deploying it"), the battery
reading in [IPAD.md](IPAD.md) ("Measuring battery: the #frames line"), the
on-device checks in [BUILD.md](BUILD.md) ("Checking a build on the device
itself"), and the build and deploy in [UI-REVAMP.md](UI-REVAMP.md) (T5.7).

Every result starts **not run**, and stays that way until you have done the step
and written down what you saw. A step you skipped is not run, not passed.
Linux WebKit in CI shares an engine with Safari; it is not an iPad. What CI and
the cloud sessions measured before a trial is in
[the device preflight](#device-preflight).

### Paired measurements for two builds

Copy this sheet locally for each device, launch mode and network condition.
Use a dedicated synthetic profile with no personal progress. Run both builds
on the same iPad. Alternate the order (A then B, B then A) and allow the
device to cool between trials. Keep Safari and the installed Home Screen app
in separate sheets. Include the oldest available supported version and
record gaps against the iPadOS 13.4 / Safari 13.1 floor.

| Conditions held constant | Value |
| --- | --- |
| iPad model, iPadOS, browser version, launch mode | not run |
| Orientation, Split View width, motion setting, brightness | not run |
| Network profile, battery mode, charger state, thermal state | not run |
| Synthetic fixture version, questions, figures, reference count and bytes | not run |
| Fixed idle and active intervals, screens visited, frame meter on/off | not run |

Record only the aggregate fields from the build's `shell gzip level 6` line.
Keep private measurements on the owner's computer. Compare like targets.
Each total adds the two files compressed separately. A private shell must
be strictly below 368,640 bytes. Public size is report-only. A dirty or
unknown revision cannot establish a release baseline.

| Build | Target, commit and build ID | indexBytes | appBytes | totalBytes |
| --- | --- | ---: | ---: | ---: |
| A, known good | not run | — | — | — |
| B, candidate | not run | — | — | — |
| B minus A, bytes | — | — | — | — |

For each launch condition collect at least five complete pairs. Start the
clock on tap and stop when an answer control accepts input. Record failed
launches separately. For an empty profile time the usable import picker
instead. For warm offline trials, first complete installation and import,
then close the app, disconnect and reopen. Keep the cache. Report median
and range for each build, never a tail percentile from five launches.

| Condition | A seconds, trials 1–5 | B seconds, trials 1–5 | A and B medians and ranges | Failures and requested bytes A / B |
| --- | --- | --- | --- | --- |
| Cold online launch | — | — | — | — |
| Warm offline reopen | — | — | — | — |
| Empty public profile | — | — | — | — |
| After large synthetic import | — | — | — | — |

| Same route and duration in each build | A | B |
| --- | --- | --- |
| Import and encrypted restore, elapsed time, storage before and after | — | — |
| Navigate figures, open references, count requests, bytes and missing media offline | — | — |
| Peak process memory if observable, pressure warnings and unexpected reloads | — | — |
| Background and resume, failed saves and missing records after reopen | — | — |
| #frames idle, active, offscreen and hidden counts | — | — |
| Battery start/end %, percentage points used and minutes with and without #frames | — | — |

Use the [battery protocol](#measuring-battery-the-frames-line) for matched
sessions of at least 30 minutes. Mark missing readings unavailable with
the reason. A reload is an observation, never a memory estimate. Repeat
anomalies alone. Stop on lost state, sustained hidden drawing or a new
compatibility regression. Set speed and battery thresholds from paired
device evidence before changing defaults. Synthetic CI cannot fill these rows.

### Before you leave the desk

- [ ] The build is the one T5.7 deployed: write down its commit and the release
      report's `dist` root (`build/release-report.md`).
- [ ] Export an encrypted backup from Progress and keep the file off the iPad's
      app (Files, or the laptop). Nothing below restores over your progress;
      the export is there in case something else does.
- [ ] Charge the iPad, close other apps, and note which. Note the battery
      percentage and the time.
- [ ] Note the iPad model and the iPadOS version (Settings, General, About).

### On the iPad, in this order

Time each step from the tap to the app saying it is done.

| # | Step | What to write down | Result |
| --- | --- | --- | --- |
| 1 | Signed out of Access, open the deployed address in Safari. | It stops at the Access login (yes / no) | not run |
| 2 | Sign in; open the Home Screen app (add it if it is not there). | Seconds to the home screen; anything that flashed or jumped | not run |
| 3 | Press **Download the rest** if it is offered. | Seconds; any error | not run |
| 4 | Add `#selftest` to the address, in portrait, then rotate and press **Run again**. | Each row's verdict, both orientations | not run |
| 5 | Move between Home, Brain, Labs, a chapter and back, by the capsule and by the screens' own buttons. | Anything that missed a tap, overlapped, or showed the capsule where it should not | not run |
| 6 | Set text size to its largest in Settings; read a question and its explanation; set it back. | Anything cut off or overlapping | not run |
| 7 | Study for the session [IPAD.md](IPAD.md) describes, opened with `#frames`. | Battery % and time after; the screens used; any canvas the line showed drawing every frame | not run |
| 8 | Answer the discovery doc's questions ([ux-discovery/2026-10-27-systole-discovery.md](ux-discovery/2026-10-27-systole-discovery.md)). | Your answers, item 3 above all: what you ignored | not run |
| 9 | Turn on Airplane Mode; close the app from the app switcher; reopen it. | It opens; a question, a figure and your notes are there | not run |
| 10 | Still offline, answer a question and write a note; turn the network back on; close and reopen. | The answer and the note are still there | not run |
| 11 | Open Apex and ask one question about the open item. | An answer, or the error message as shown | not run |
| 12 | In a review, choose **Certain**, then a wrong option. | Only **Again** is offered with the line that it comes back; the question returns at the end of the review and asks for no rating | not run |
| 13 | Another day: one more session without `#frames`, the same length. | Battery % and time before and after | not run |

### When to stop

Stop and write it down, rather than push on, if the app reloads by itself, a
screen stays blank, something you saved is missing after a reopen, or Access
lets you in without signing in. One session surviving once does not show the
next will.

### Afterwards

- Copy the filled table into [ROADMAP-NOTES.md](ROADMAP-NOTES.md), under E5 for
  the battery readings and under the UI revamp for the rest, with the commit and
  the `dist` root from the desk. Counts, percentages and verdicts only; never a
  question's words.
- A row that failed becomes an issue or a task with the step number, what you
  saw, and the orientation and text size it happened at.
