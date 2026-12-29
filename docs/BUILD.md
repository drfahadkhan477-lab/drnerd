# Building Systole

Build the standalone app, then extract its content before verifying the split PWA.

```bash
npm run build -- path/to/ACCSAP_12_export.html      # → build/systole.html
node scripts/extract-content.js build/systole.html # refresh content for the split build
node scripts/verify.js --pwa                           # → 14087 + 198 checks
```

Open `build/systole.html` in a browser. That single file is the whole app.


The split PWA includes the optimized mechanical hero from
`assets/medical-heart/heart.glb`. A normal `npm run pwa` uses only local assets.
For an anatomical-only split build, use `SYSTOLE_HERO_GLB= npm run pwa`.

A custom GLB that fits the 3 MiB and 90,000 triangle limits still works
directly. An oversized model stops packaging before the split build replaces
`dist/`. Neither build runs an optimizer or uses `SYSTOLE_GLTF_CLI`.

To prepare an oversized model, keep the original under `source/` and the
Blender archive as the editable master. Install the optional tools once in
their separate directory. Use a trusted local model and a new output name.
The preparation command can run offline after installation.

```bash
npm ci --prefix tools/model-prep --ignore-scripts --no-audit --no-fund
node tools/prepare-heart.js source/medical-original.glb source/medical-web.glb
SYSTOLE_HERO_GLB=source/medical-web.glb npm run pwa
```

The separate lock pins glTF Transform CLI 4.5.1 and sharp 0.35.6. Preparation
simplifies geometry, quantizes vertices and resizes textures to at most 2048
pixels per side. Check the model, moving parts and artist credit before release.
Keep local overrides outside the public build, which always uses the bundled model.

The split build packages the model and viewer as same-origin assets and opens the
anatomical heart when the model cannot load. The single file carries the same
model, viewer and library inline, as one line of base64 after the anatomical
mesh (`scripts/medical-asset.js`), which the page turns into blob URLs the first
time the mechanical heart is drawn; the split build strips that line from
`app.js`. `SYSTOLE_HERO_GLB=` leaves the heart out of both.

The viewer draws the model once per size, so it spends that draw on quality: a
metal and gloss map read from the colour texture by hue (brass and steel shine,
the chambers stay lacquered), a studio environment for reflections, filmic tone
mapping, and up to 1600 device pixels on the long side.

---

## The source export is not in this repository

Systole is built around your own ACCSAP 12 export. Those 638 questions,
408 figures and the ACC's commentary are licensed content: they stay on your
devices and are never committed. `.gitignore` blocks `source/`, `build/`,
`content/` and `dist/` for exactly that reason.

The build finds the export three ways, in order:

```bash
npm run build -- ~/Downloads/ACCSAP_12_super_v12.html      # explicit
SYSTOLE_SRC=~/path/to/export.html npm run build             # environment
mkdir -p source && cp ~/Downloads/ACCSAP*.html source/       # dropped in source/
```

## Prerequisites

- **Node 22+**. Use Node 24 to match CI.
- **Playwright and Chromium**. The default build renders the mechanical
  heart textures in headless Chromium. Several logic suites also assemble
  synthetic builds. Install the pinned tools in this checkout first.

  ```bash
  npm ci                                     # playwright 1.63.0, ts-fsrs 5.4.2, axe-core 4.14.1, from the lockfile
  npx playwright install --only-shell chromium  # minimum for assembly and test:pure
  npx playwright install chromium webkit     # for full runs instead of shell only
  npm run doctor
  npx playwright install firefox             # optional: only for a run by hand with --engine firefox
  ```

  Pinned rather than ranged, and with `package-lock.json` committed, because a
  suite that measures a browser is measuring a *specific* browser — `^1.63.0`
  would make a green run mean "green on whatever shipped this week".

  CI runs Chromium and WebKit only; it no longer runs Firefox, which stays
  an engine for a run by hand. `--engine firefox` works wherever Firefox is
  installed; `scripts/verify.js` checks the executable exists and tells
  you how to install it before it spawns a single suite, rather than failing
  fifty-four times identically.

  A global Playwright install cannot satisfy assembly. The doctor checks
  this checkout's Playwright and core versions and launches headless Chromium.
  The full Chromium executable and WebKit are separate browser-suite checks,
  and WebKit is started too where it is installed. A browser that does not
  start is reported as a missing binary, as the system libraries `ldd` cannot
  find (Linux), or as a launch that failed with both there; each has its own fix.
  `node scripts/doctor.js --json` prints the same probes as one object, with
  the same exit code.
  On Linux, missing system libraries can also prevent launch. Follow the
  Playwright host setup instructions for your distribution.

  `ts-fsrs` regenerates `tests/fixtures/fsrs-oracle.json` and is used for
  nothing else; the fixture is committed, so `verify-oracle` runs without it.

  `axe-core` is the accessibility rule engine `verify-a11y` puts into each
  screen of the app it opens. It has no dependencies of its own, and nothing
  the app ships loads it.

- **Python 3 with Pillow and numpy** — for `verify-figreview` only, which
  drives the figure-review sheet the way `tools/figure-review.py` and
  `tools/trim-figure.py` do:

  ```bash
  python -m pip install Pillow numpy
  ```

  Without it that one suite refuses with the install command and the other 259
  run normally — it is 36 of the 14087 checks. The suite tries `python3`,
  `python` and `py -3` in turn, so the Windows spelling is covered, and it
  checks both libraries before running rather than dying halfway through.

- **A reference corpus at `content/refs/`** — `.md` files in the shape
  `docs/REFERENCE-GUIDE.md` describes. Without it the build still finishes
  (since `dc26ab3` it prints "nothing to seed" and carries on), but the app
  ships with an empty notes library and the full suite cannot go green.

  **The three files in `docs/reference-examples/` are enough to build with and
  are not a test corpus**, which is worth stating because it is not guessable and
  because assuming otherwise costs a full run. Copying them in produces 12
  notes citing no figures, and six suites then fail for want of a corpus
  rather than for anything wrong with the app:

  | Suite | Needs |
  |---|---|
  | `retrieval` | more than 100 notes, and an index over 700 documents; R@1 thresholds calibrated on a real corpus |
  | `figsharp`, `chatfigs`, `layout` | notes citing `![…](refimg://KEY)`, with the images present in `content/refs-images/` |
  | `pearl`, `chat` | the same figure citations, reached through an Apex answer |

  They fail rather than skip, and that is correct: each says what was missing
  ("no reference notes cite a figure", "12 notes"). A suite that passed here
  would be measuring nothing, which is the failure this project keeps
  producing. Do not lower a threshold to accommodate a stand-in corpus — the
  numbers are meaningless on 12 notes either way.

  A full green run therefore needs the real corpus, notes and figures both.
---

## How the build works

The public app, which ships no bank and has no relay, is built separately by
`npm run build:public` into `build/public/`. See `docs/PUBLIC-APP.md`.

`npm run build -- path/to/export.html` runs `scripts/assemble-app.js`.
`app/systole.html` is the app with every payload replaced by a slot token
(`scripts/app-slots.js`), and the assembler fills each slot:

- **the question bank**: the export's, with the answer-key corrections
  (`scripts/answer-keys.js`), the question fixes (`scripts/question-fixes.js`,
  "The answer panels the export lost" below), which figures wait for the
  answer (`scripts/figure-timing.js`, "The commentary's own figures" below) and
  then the content flags (`scripts/content-flags.js`) applied. Each correction states the value it
  replaces, so an export that has changed underneath it stops the build with
  the question's id instead of being "corrected" a second time. All of them are
  facts about ACCSAP 12's questions and apply to its bank alone
  (`scripts/which-bank.js`);
- **which bank it is**: ACCSAP 12 for the export, or a bank's own `bank`
  block (`docs/CONTENT-SCHEMA.md`);
- **the bank's figures**: the export's, verbatim, and the answer pictures of
  the private question fixes where there are any;
- **the reference notes and their figures**: built from `content/refs` and
  `content/refs-images` (`scripts/ref-seed.js`, `scripts/ref-images.js`);
- **the heart's mesh**: `scripts/heart-bake.js` over `src/core/heart3d.js`;
- **every `src/` module and `assets/` file**: as they are in the repository.

Then it stamps the result (`scripts/stamp.js`) and writes it whole
(`scripts/atomic.js`): a build that fails part-way leaves the previous app
where it was. It finds the export the way you give it: a path, `SYSTOLE_SRC`,
or the one `.html` file in `source/`. With none it refuses and says why, and
CI's `build-guard` job holds it to that.

### Which build is this

Every build names its release, in the build output, in the stamp inside the
file, and in the release gate's report. For example:

    Systole 1.0.0 (build 441), 2026-11-23, commit 6ac385532b28

The parts are:

- **The version** is `package.json`'s. Raise it by hand at a milestone: the
  minor number for a feature set, the major one for a break in saved data.
- **The build** is the number of the last pull request merged into this
  commit's line of master. Every merge raises it, so a higher build is a later
  app. A build made from commits after that merge says how many
  (`build 441, 2 commits after it`). Uncommitted changes say so too.
- **The release**, written the SemVer way, is `1.0.0+441`, `1.0.0+441.2` or
  `1.0.0+441.2.dirty`. With no merged pull request in reach, as in CI's test
  merge of a pull request, the release is `1.0.0+dev` rather than a guess.
- **The date** is the commit's, not the clock's, so one commit always stamps
  the same bytes.
- **The digest** (`digest f7ba2cfd2f0cbeaa`) still identifies the exact file,
  and the release does not change it.

**Where to edit**: `app/systole.html`, the stylesheet pieces in `app/css/`, `src/` and
`assets/`. `scripts/carve.js` moves a range of lines out of
`app/systole.html` into a file of its own, leaving a slot token, and keeps the
result only if the app assembles to the same bytes as before.
`tests/verify-carve-pure.js` audits the committed `app/` without the export:
every token has its file and every piece is cited once.

The stylesheet is split into pieces under `app/css/`, joined in the order
`app/systole.html`'s `<style>` names them. That order is the cascade's: a
later rule wins, so moving a rule to another piece, or reordering the slots,
can change how the app looks even though no rule changed. Suites read the
joined stylesheet through `stylesheet()` in `tests/_appcut.js`, never one
piece by path.

`node scripts/assemble-app.js <export> --out a.html --compare b.html` says
whether two builds are the same bytes (stamps aside) and, if not, which part
differs, by name, never the text.

### The answer panels the export lost

COR_85, COR_89, COR_102, COR_108 and VAL_65 ask about lettered panels
(specimens, a table, ECGs, echo images) that are in the source PDF and never
reached the export. They are the
ACC's, so they are not in this repository. They are in one private file of the
owner's, `question-fixes.json`:

1. Save it as `content/question-fixes.json`. Nothing the build or
   `npm run clean:private` does touches it there.
2. Build as usual. `npm run build` and `npm run release-check` name the file, and
   the build prints `answer panels:`, the five ids and `are complete`.

Without the file the app still builds. It prints `NOT IN THIS BUILD` and the
ids, four of the questions carry a notice, and COR_85 stays out of the
quizzes, as it does with its panels too: the ACC gives no commentary to confirm
its key. The file completes a question whole or stops the build: it carries a
digest of each question it was made for, and one of what the question becomes.
A file of an earlier version stops the build too, and says so: version 1 had
three of the five questions. Save the newer one over it.
`scripts/leak-guard.js` refuses the file under any name.

### The commentary's own figures

The export lists a question's figures together, the stem's and the
commentary's, and does not say which are which. `scripts/figure-timing.js`
works it out from the numbers the text names, and marks the ones that belong to
the commentary alone (`figafter`, `docs/CONTENT-SCHEMA.md`). The app shows those
under the commentary once the question is answered, never in a mock block, and
does not send them to Apex before the fellow can see them. The build prints how
many wait. A figure that cannot be placed stays in view, and so do the figures
of the questions listed in that file, which need theirs to be answered.

### A question that depends on a video

The export carries no video. It puts a notice of its own on a question that
names one and has no figure; `scripts/content-flags.js` adds one to the
questions that have figures and still cannot be answered without the video,
listed there with the reason for each. The app shows the notice under the
question's words, before the answer and after it, and in a mock block. The
question stays in the quizzes and counts as any other. An export that ships
another figure for one of them stops the build, so the notice is looked at
again.

### Building from a bank instead of the export

`npm run build -- <folder or .zip>` builds the same app from a bank in the
content schema (`docs/CONTENT-SCHEMA.md`): a folder holding `manifest.json`,
`questions.json` and `figures/`, such as the `content/` that
`scripts/extract-content.js` writes, or the package `tools/pack-content.js`
makes of it. The bank is checked first by `src/core/bankpack.js`, the check
the iPad runs on an import, so a bank the device would refuse is refused here,
naming ids and files and never a word of a question.

The questions are written into the page inside a `<script>` element, and a
bank's text is not the app's own: a stem that quotes `</script>` would end the
element and break the page. So every payload is written with `</script` and
`<!--` escaped as `\u003c`, which the string reads back as the same `<`; a
payload with neither is written byte for byte
(`tests/verify-bankbuild-pure.js`).

The assembler gives the bank the shape the export has: the figures go inline
as the export's do, an option written as a plain string becomes the
`{l, t}` the app reads, and a question without `img` or `n` gets the number
of figures it names and its place in its chapter. A bank extracted from a
built app already carries the answer-key corrections, so they are applied only
to a bank that has none of them, and one with some but not all is refused.
The app names its bank from that label (`BANK` in `app/systole.html`), and
shows peer statistics only for a question whose options carry them, so a bank
of your own reads as yours: `tests/verify-bankname.js` runs the synthetic
build as another bank and reads what the tutor is sent and what the screens
say. A bank whose manifest names another bank (`"bank": { "id": …, "name": … }`)
gets none of the ACCSAP corrections or flags, and the split build
(`scripts/build-pwa.js`) ships it as it is. The older ACC import
(`tools/older-acc-import.js --merge`) refuses such a build.
A bank of your own is made the same way from study files, drafted by Claude
from your reading or written by you, reviewed and signed by you, and built by
`scripts/build-bank.js` (`npm run bank`); a bank you hold a licence to is
imported from its publisher's CSV or JSON export by `scripts/import-bank.js`
(`npm run bank:import`). `docs/OWN-BANK.md` has the steps for all three.
Built from the folder or the package `extract-content.js` writes from a
build, the app is the same bytes as that build; `tests/verify-bankbuild-pure.js`
holds that on the synthetic bank (`node scripts/synthetic-export.js out.html
--bank <dir>` writes it as a folder).

### How it got here

Until October 2026 the app was built by a patch chain: `scripts/build.js` ran
its `*-patch.js` scripts in order against the export, each a list of
exact-match find-and-replace edits that refused to run unless every edit
matched exactly once. The chain's output was frozen into `app/`
(`scripts/freeze-shell.js`), the assembler was shown to build the same bytes,
the chain was retired on 2026-10-04 and then deleted. Its scripts, and the
table of what each step did and why, are in git history:
`git show 11d588e:docs/BUILD.md` and `git show 11d588e:scripts/build.js`.
Comments in `app/`, `src/` and the suites still say "see scripts/X-patch.js"
where that step's header explained a decision at length; read it with
`git show 11d588e:scripts/X-patch.js`.

---

## Verifying

### The whole release, as one command

```bash
npm run release -- path/to/ACCSAP_export.html          # or: npm run release-check
npm run release -- path/to/export.html --skip webkit   # costs you the certificate
npm run release -- path/to/export.html --no-alone      # a failed browser step's suites are not rerun
npm run release -- --dry-run                           # exercise the gate itself
```

`scripts/release-check.js` runs the sequence a release actually needs, in
order: the export is readable → nothing licensed is staged → the app
assembles → every figure decodes → the split build assembles → the full suite on
Chromium → the full suite against `dist/` over http → the full suite on WebKit.

**It does not deploy.** It certifies, or it refuses to, and there are three
outcomes rather than two:

| | |
|---|---|
| `CERTIFIED` | every step ran and every step passed — the only exit 0 |
| `NOT CERTIFIED` | something failed |
| `INCOMPLETE` | nothing failed, but something was skipped, and each skip is named |

A skip is never folded into a pass. Skipping WebKit — the engine the app is
actually used on — costs you the certificate rather than passing quietly.

When the Chromium or WebKit step fails, the gate runs each suite it names
again, alone, on the same build and engine. Then the step's line says which
passed alone:

    rerun alone: 7 of 9 passed (pearl, quiznav, …); still failing alone: settings

The gate runs one suite at a time (`--jobs 1`), whatever `SYSTOLE_JOBS` says. Its
run of 24 November 2026 inherited `SYSTOLE_JOBS=auto`, which ran three suites at
once on a 4-core, 8 GB laptop. Twelve suites failed, and eleven of them passed
alone.

A suite that fails alone too has a defect you can reproduce on its own. A
suite that passes alone failed because of the full run's conditions, such as a
busy machine or a suite before it. The step stays failed either way, and so
does the verdict. The report's `machine` line gives the platform, the cores,
the memory, and whether suites shared the machine (`SYSTOLE_JOBS`).
`--no-alone` skips the reruns.

It writes `build/release-report.md`: the commit, the source digest, a SHA-256
of the single file and a content-addressed root over every file in `dist/`, so
two deployments can be compared without either being opened. Counts and
digests only, and that is enforced rather than intended — a step reports
itself through `safeDetail()`, which rebuilds each line from facts it could
parse and emits nothing it could not.

`release` and `release-check` are the same command; the first delegates to the
second so there is one spelling of the path to the gate.
`tests/verify-release.js` holds it to that, and to forwarding the exit code —
a wrapper that swallowed a `NOT CERTIFIED` would be the overclaim the gate
exists to prevent, arriving through the convenience alias.

### Before the upload

`npm run release` measures; `npm run predeploy` asks whether the folder about to
be uploaded is the one that was measured. Run it last, on the machine that will
upload, with what is deployed now, so that there is a way back:

```sh
npm run predeploy -- --live <full commit>:<build id>    # SYSTOLE_BUILD in the live app's console names both
```

It hashes every file in `dist/` and holds the whole to the root in
`build/release-report.md`, checks that the page, `app.js` and the worker carry
one build id from the candidate commit, and asks GitHub, through `gh`, for the
required CI jobs on that commit. The record goes to `release-evidence.js`,
below, whose verdict is the exit code: anything but CERTIFIED means do not
upload. A thing it cannot find is INCOMPLETE, never assumed. It writes
`build/predeploy/`: the evidence, a manifest with each file's SHA-256, and a
CycloneDX bill of materials from `scripts/shipped-components.json`. It uploads
nothing, and deploying stays a step taken by hand. No workflow in this
repository deploys, so there is none for it to stand in front of.

A build id is not a commit: the console prints the short commit, and `git
rev-parse <short commit>` gives the full one. The public build has its own
sealed inventory and `--check-target` (`docs/PUBLIC-APP.md`).

### Release evidence by target

The gate says what it measured, not whether that is the release in hand.
`scripts/release-evidence.js` judges a record of the evidence against the
release it is meant to certify, and runs nothing, reads no export and needs
no credential:

```sh
node scripts/release-evidence.js evidence.json --target private --project systole --sha <full commit>
node scripts/release-evidence.js --dry-run     # the invented cases in tests/fixtures/release-evidence.json
```

It answers with the gate's three outcomes. **NOT CERTIFIED** covers a record
for another target, project or commit, a dirty build, a failed job or stage,
a shipped file not hashed, or a public run that read the private export or a
private credential. **INCOMPLETE** covers a required job or stage that is
missing or skipped, unknown coverage or provenance, and no known-good version
to roll back to. **CERTIFIED** means none of those. A public pass never
certifies a private release: it is for another target, and it has none of
the private stages.

The checklist for each target, as the command prints it:

| | Public | Private |
|---|---|---|
| Project | the reviewed public project, never `systole` | `systole` |
| Commit | the full candidate SHA, with the CI run on it: `syntax`, `logic`, `build-guard` and `browser-done` each a success | the same |
| Build identity | the id the shipped files carry, the commit it was made from, made clean | the same |
| Provenance | the SHA-256 of `public-inventory.json` | the source digest and dist root from `build/release-report.md` |
| Coverage | every shipped file listed and hashed, and nothing found unlisted | the same |
| Stages | `leakguard`, `build-public`, `check-target` | the gate's steps, each PASS |
| Inputs | no private export, no private credential | the export, on the owner's machine only |
| Rollback | a known-good commit and build id, and the package schema each reads | the same |

To roll back, build the known-good commit in a clean worktree, confirm its
build id, and deploy it to the same project as a new deployment. Do not
clear site data, caches or IndexedDB: banks and study progress stay on each
device, and the worker replaces only its own caches. When the package
schema differs, a package made for the newer code is refused by the older
code, so say so before rolling back.
`tests/verify-releaseevidence-pure.js` holds the command to each case.

### The suites on their own

Without the export, `npm test` runs every suite CI runs: the pure-Node ones,
then the browser suites that make their own documents (the code-only deploy's
import and the result cache's trace), then the app's browser suites on the synthetic
build, which it makes first with the same commands as CI's
`synthetic-browser` job (into `build/synthetic/`, never over your own
`build/systole.html`). It reads all of that from
`.github/workflows/verify.yml`, so the two cannot drift apart. That build is
marked synthetic, so no run on it is ever written to `tests/test-stats.json`.
`npm run test:pure` skips the browser suites. Its build checks still need headless Chromium.
With `-- --jobs auto` it runs several at once (`scripts/suite-pool.js`), each still its own
process with its own time limit, as the pre-push hook and CI's New York repeat do. The results
are judged and listed as they are one at a time.
`SYSTOLE_ENGINE=webkit npm test` runs the browser half on WebKit. The full
registry below needs your build, and is `npm run test:private`.

`npm run doctor` says whether this machine is ready (Node, the test tools,
the browsers, the git hooks, whether the export is here) and the command that
fixes each gap. `npm run clean` removes what any clone can make again;
`npm run clean:private -- --yes` also removes what is built from the export
(build/, dist/, and what extract-content writes into content/). Neither ever
touches source/ or your notes in content/refs.

`--tag pure|browser|build|serial` selects suites by kind, read from each
suite's code (`node scripts/verify.js --list` shows them).
`--report-json <file>` writes the results as data: suite, tags, status,
counts and time, and no line of suite output.
`--jobs N|auto` runs suites side by side; `SYSTOLE_JOBS` in the environment
makes that this machine's default, and `--jobs` still overrides it. The suites
that measure time run alone either way.

```bash
node scripts/verify.js                       # everything, ~4 min
node scripts/verify.js --only physio,theme   # just these
node scripts/verify.js --skip keys --bail    # stop at the first failure
node scripts/verify.js --list                # what each suite defends
```

A suite that runs far past its recorded time is stopped and reported as having
died, with the section it was in, and the run carries on; `--suite-timeout N`
sets the limit in minutes (`0` for none, `scripts/suitetime.js` has the default).
Every run ends by naming its slowest sections, so a slow run says where its time
went instead of leaving it to be guessed.

### What a suite could not measure

A claim an engine, a platform or a served build cannot make is marked through
`tests/_unmeasured.js`, whose list says which suite may leave which claim out,
where, why, and the pull request that shows it. Anything else left unmeasured is
that suite's own `FAIL`, so it fails the CI job, `npm test` and the release run
alike. The summary line counts what was left out ("not measurable on webkit"),
`scripts/verify.js` adds those up, and `--report-json` carries them per suite.
`verify-engine` holds the list and refuses a suite that prints a skip of its own.

### Reusing a pass

`npm test` does not measure a browser suite again when nothing it depended on
has changed. After a browser suite passes, `scripts/suite-cache.js` keeps what
that run read: the suite's file; every file it, and each node process it
started, opened, listed or asked about (found or not); every `file://` URL its
pages requested; and the build it was handed, less the commit stamp, which no
page reads. `scripts/trace-inputs.js` watches the run do these things, rather
than guessing from the source. It also keeps what files do not say: node,
Playwright and the browser's revision, the lockfile, the engine, the day and
time zone, the code of the cache and the runner, and every environment
variable the files the run read mention. The next run reuses the pass only if
every one of those is identical. A suite that only a browser loaded the build
for does not see the commit stamp in it, so the stamp is left out of its
state; a suite that reads the build in node could have measured the stamp, so
those few run again whenever it changes, which is every commit and every
uncommitted change. It prints the suite `REUSED`, never `PASS`,
with the date of the pass and the time not spent, and the last line says how
many suites were measured now and how many were reused. The last few
passes of each suite are kept, so an edit and its undo find the pass from
before the edit.

```bash
npm run test:plan                 # what would be reused and what would run, and why; runs no suite
npm run test:fresh                # measure every browser suite now, and remember the passes
SYSTOLE_NO_CACHE=1 npm test       # no cache at all
```

What it never does. A failure is never kept, and it drops any kept pass that
the failure contradicts. The pure suites and the split build are always
measured, and so is `scripts/verify.js` (`test:private`, and the record) unless
it is given `--reuse`. CI never reuses anything: with `CI` set the cache is off. A run the tracer cannot
vouch for is measured every time, with the reason on the last lines: it
starts a program other than node and the browser, uses `fs.glob` or
`fs.watch`, or changes its own input while it runs.

On the private build. `npm run test:private` measures everything, as a
record needs. After a change, `npm run test:private:reuse` asks the same cache
and measures only the browser suites the change reaches, and `npm run
test:ipad` does that in WebKit, for the browser suites, which is the run
`AGENTS.md` asks for at the end of a change that can reach the iPad. The first
such run in a clone measures everything, as `npm test`'s does. The key is the
one above, plus the code of `scripts/verify.js` itself; the build must be
inside the repository (a build elsewhere, or a URL, turns `--reuse` off and
says why), and it is held less its stamp as above, so a rebuild whose only
difference is the commit is reused while a change to anything the build
carries is measured. A run that reused anything prints `REUSED` for each such
suite, ends with how many were measured now and how many reused, marks them
`reused` in `--report-json`, and writes no counts record.

What it cannot know. Playwright reports no `file://` request in Firefox, so a
Firefox page loaded from the repository depends on files nothing here would
see, and for Firefox there is no cache (`tests/verify-suitecache.js` holds
each engine to this on every run). Browser behaviour that depends on the
machine, such as GPU, fonts and load, is not in the key; a file in
`node_modules` edited by hand is not seen, only the lockfile and the versions;
a module lookup that found nothing is not recorded; and a suite that passed by
luck has its luck remembered. `npm run test:fresh` answers all of these, and is
what a release or a doubt should use.

The cache is `node_modules/.cache/systole-suite-results`. An `npm ci` empties
it, as it does the reader assets', and a fresh clone or cloud session starts
with none, so the first run there measures everything. Delete the folder to
drop it. `tests/verify-suitecache-pure.js` holds it from both sides in bare
node, on invented suites: a pass must not be reused when anything it depended
on changed, and must be when only something irrelevant did.

### Which tests run where

| Where | What | When |
|---|---|---|
| GitHub, by itself | every suite that needs no export: the pure ones, the code-only deploy and the result cache in three browsers, and the app's own browser suites on an invented bank, in Chromium, and most of them again in WebKit, the iPad's engine (`synthetic-webkit`; the workflow names the ones left out and why), and the split build made from that bank, served and checked in Chromium and WebKit (`split-build`; not in the totals below) | on every pull request and every merge; nothing to do |
| Laptop, quick: `npm run test:laptop` | the suites tagged `laptop` (see `--list`): the ones no CI job runs, because they need your export | after a change to the app, in a few minutes |
| Laptop, full: `npm run test:private` | the whole registry on your real build; the only run that writes `tests/test-stats.json` | before a release, or when the record should move |
| iPad | Settings → Self-test, which checks the figure viewer and layout in the iPad's own Safari; and by hand, voice mode and the Lab's sounds | after installing a new version |

The `laptop` tag is read from `.github/workflows/verify.yml`, so a suite moved
into CI leaves the quick laptop run the same day. The full run repeats on your
real bank what GitHub already ran on the invented one, which is why it is the
occasional run rather than the routine one.

Across 260 suites, 14087 checks, plus 198 more on the split build. Those numbers are
not typed here by hand — `scripts/verify.js` writes `tests/test-stats.json`
from a run where every registered suite passed — and `verify-stats`
fails if this sentence, the README or the CI header disagrees with it. They used to be maintained from memory in three files,
and they drifted: the CI header claimed both "the other 1052" and "those 1210
checks" for the same quantity.

`RETIRED_RECORD` is empty. Memorizer moved to its own repository
(drfahadkhan477-lab/Memorizer, copied from this one at `396a465`), and a later
green run rewrote the record without Memorizer's suites. The history below is
of the two-half record that rewrite replaced.

The qualifying Memorizer run at `9bcb827`
removed the three retired Claude suites and refreshed Memorizer's counts.
Systole's active counts and the split-build count remain from their previous
qualifying runs in that record. The later complete Systole run at `391f7c5`
refreshed its half too and emptied `PENDING_RECORD`; that older record
carried the split-build figure over from its previous measurement.

### Prepared reader libraries (moved with Memorizer)

`npm run test:prepare` and `SYSTOLE_TEST_READERS_OFFLINE=1` prepared the
pinned PDF, OCR, flowchart and WebLLM readers that only the Memorizer's browser
suites load. They went with Memorizer to its own repository. The measurements
below were made while it lived here.

Observed on 2026-10-13 with Node 24.19.0 and repository-pinned Playwright 1.63.0:
all 148 public suites passed in Chromium (87 pure and 61 browser suites).
The complete Memorizer scenario passed 492 checks in WebKit, and its data and
security suite passed 27. After connecting the service-worker offline suite
to the prepared reader cache as well, that suite passed 16 checks in Chromium,
16 in Firefox and 12 in WebKit. WebKit explicitly did not run tab reopening
because of its documented idle-origin Cache Storage issue.

All seven suites from the Firefox `memorizer-browser` CI job passed: Memorizer
492, hardening 107, study import 72, offline 16, data/security 27, bankstore 32,
and Lab 67 (813 checks total). These targeted runs used reader-offline mode.
WebKit used local shared libraries and the repository's existing
view-transition workaround. Physical iPad trials, real language-model execution,
and a full Firefox `npm test` remain unmeasured.

### Private export validation

On 2026-10-13, the uploaded export built successfully at `9bcb827` with 639
questions and 305 figures. The full Chromium registry ran with `--jobs 2` and
reader-offline mode: 152 suites ran, 145 passed, and seven failed or stopped.
The missing `content/refs/` and `content/refs-images/` library prevented
`home`, `pearl`, `chatfigs`, `chat`, `layout`, `retrieval`, and `figsharp` from
completing successfully. The run is not a private-release pass.

Only the fully passing Memorizer family qualified to refresh
`tests/test-stats.json`; Systole's active measurements were retained. Detailed
output and the structured run report stay in ignored `build/private-validation/`.
Provide the separate reference library and rebuild before rerunning the affected
suites and seeking a complete private baseline. No licensed content belongs in
the measured counts record or Git.

The owner subsequently supplied an uncommitted laptop record for
`master @ c324c21`, Chromium, three workers. Its Systole family contains 126
suites and 4,774 checks; all 152 names in the combined record match that commit's
registry. The combined total is 6,930 checks because Memorizer's 26 suites and
2,156 checks are retained from `28a8df4`. The split-build figure remains 134;
the diff alone does not establish that the split build was rerun. The Systole
family qualified for recording, which includes the seven reference-dependent
suites unavailable in the earlier cloud run. This is evidence for that laptop
checkout, not a passing run of the later master or this review branch.

The uploaded note archive was installed into ignored `content/refs/`:
49 Markdown files produce 1,141 notes, and the reference-format suite passed
39 checks. Rebuilding initially stopped because cited figure files were absent.
The first image archive exceeded the workspace's 32 MiB attachment-transfer
limit and could not be installed; a retrieval attempt against the retained earlier build was not
validation of the newly supplied notes.

The owner then supplied all six image folders as smaller archives. All 661
cited images are now present, the rebuilt app includes the 1,141 reference
notes, and the seven previously blocked suites plus reference-format checks
passed all 302 checks. A complete Systole family run at `391f7c5` subsequently
passed all 126 suites and 4,635 checks, Chromium, two workers. The record keeps
the passing Memorizer family from `9bcb827` (26 suites, 2,235 checks), giving
152 recorded suites and 6,870 checks. These are two qualifying family runs,
not one new full-registry invocation. The 134 split-build checks were not
remeasured; physical iPad and real model execution remain unmeasured.

Both source exports and reference archives stay outside Git. Full transcripts
and structured reports remain in ignored `build/private-validation/`; only
measured counts and provenance are committed. At those measurement points,
later master changes had not been integrated into or validated by those runs.

Master at `db8c0d5` was subsequently reconciled with this review branch. Its
application fixes, test assertions and history licensing checks were retained,
along with prepared reader caching and test-profile cleanup. The owner's lean
`AGENTS.md` setup was retained instead of restoring the deleted Claude files.
All 87 public pure suites passed on the combined source; that result does not
yet establish that the combined private browser suite passes. Its prior
per-family measurements remain in the record until a qualifying run replaces
them.

The first integrated private run at `348045d` completed all 152 suites: 151
passed and backup failed only its imported-image reload assertion. Backup then
passed all 131 checks in isolated Chromium and WebKit runs, with its assertions
unchanged. The runner now places backup in the existing serial group to keep
its cold database and bounded-open persistence measurement clear of concurrent
browser work. The complete integrated Memorizer scenario also passed all 495
checks in WebKit, using the same local runtime setup described above. The first
integrated run qualified only the Memorizer family to refresh its counts; it
did not establish a passing integrated Systole family. A complete Systole run
with corrected scheduling was the remaining gate for that record.

That complete Systole run at `8864490` passed all 126 suites and 4,823 checks.
At that point, both families had qualifying integrated runs: Systole at `8864490` and
Memorizer at `348045d` (26 suites, 2,267 checks), for 152 recorded suites and
7,090 checks. This combines two family runs; the earlier full-registry failure
is retained in its structured report. At that point, the split-build checks
remained from their older measurement.

A later complete private Chromium run on `master @ c4de36a` passed every
registry suite with two workers and prepared reader libraries in offline
mode. It refreshed both families from the same checkout. The split build
initially refused stale extracted content; after refreshing the extraction,
its browser, Worker and cache checks passed separately. The quick-start
commands above now include that required extraction step. These desktop
results do not measure physical iPad behavior or live model execution.
A complete Systole follow-up on `chore/fresh-private-record @ ab45f67`
then passed with `--pwa`, refreshing the split-build record through the
normal qualifying-run writer while keeping the fresh Memorizer measurement.

Inspection also found the backup fixture could stop waiting after five seconds
or an unrelated toast change, before the real asynchronous import finished.
A six-second asset-restore delay reproduced two failures with the old helper.
The helper now awaits the real FileReader handler, including its awaited
storage writes, while restoring its temporary interception immediately.
With the delay and the same 131 assertions, backup passed in Chromium and
WebKit. Application storage deadlines and assertions were not relaxed. This
fixture correction followed the full-family run; application source is
unchanged, and its strengthened backup scenario was verified separately.

### The private run on a Windows laptop

Clone with `git config core.autocrlf false` set before checkout (or set it and
`git reset --hard origin/master`): with it on, Git rewrites every line ending
and the working copy shows most tracked files as changed. Run
`npm run test:private -- --jobs 1` there. Side by side, a laptop has been seen
to fail `verify-lab` with an audio-device error (it needs an audio output) and
`verify-gemini` with "Target page, context or browser has been closed"; both
passed when run alone (`node tests/verify-lab.js build/systole.html`). A suite
is a regression only when it fails alone. Search `tests/last-run.log` for
`FAIL` lines (`Select-String -Path tests\last-run.log -Pattern "FAIL"`); never
open or paste it whole, since it can quote question text. The record is not
written unless every suite passed, so a run with a device failure leaves the
counts as they were.

### Branch review handoff

The remote snapshot inspected on 2026-10-13 has master at `db8c0d5`. It contains
60 commits absent from the review branch's original `f28fa2c` base, including
changes after the laptop measurement at `c324c21`. Fifteen test files changed
between that measurement and the inspected master. Master's committed counts
still retain the older Systole run at `2aefc81`; the owner's newer laptop record
has not been published there.

Only three remote branches contain commits absent from that master snapshot:

| Branch | Unmerged work | Treatment |
|---|---|---|
| `claude/exciting-fermi-330ukl` | eight commits covering guards, CSP, and Node/CI setup | review separately; no newer committed run record |
| `claude/compassionate-goodall-szcar9` | one commit retiring the deleted Claude checks | overlaps this review's cleanup, on an older base |
| `claude/repro-webkit-figure-card` | three commits explicitly marked scratch | diagnostic work, not a merge candidate |

The review branch's passing measurements and the owner's laptop measurements
describe different source trees. Keep their provenance; do not copy either
record over the other or count them as validation of an integrated tree. Master
also restored Claude configuration after the owner requested its deletion, so
reconciliation must retain the chosen lean contributor setup deliberately.

### Real content, before a deploy

Public CI draws the app around invented notes shaped like the owner's
(`scripts/synthetic-export.js`), not the notes themselves. On the owner's
machine, with the export built, one more gate runs on the real thing:

```sh
node scripts/private-layout-check.js build/systole.html [--pearls N] [--engine chromium]
```

It runs in WebKit unless `--engine` says otherwise. It walks the first pearls at
a set of iPad windows, portrait and landscape, and reports, per window, how many
pearls make Home scroll and by how much, whether Brain's overview fits (its
Progress is below that, and the page scrolls to it), whether Labs scrolls, how
many pearls are too long for the window, how many of those Another pearl still
gives, and how many figures folded to a thumbnail; then how the pearl headings
were found and how often each step name (Mechanism, Cause, Key number…) was
given. It prints counts and pixels only, never a word of a note. It exits 1, and
names each window and what is wrong there, when Home or Labs scrolls, Brain's
overview is too tall, Another pearl gives a cut one, or a comma-fragment heading
survives.

### When a screen overflows

Two checks can fail with a bare pixel count, one per axis, and both now name
a lead beside it.

`verify-layout` sweeps every screen at each device frame it defines and
fails sideways scrolling like this:

```
FAIL  no screen scrolls sideways  → refs +9px [section.refs > div.note-body > table.tbl > td +9px]
```

The bracket is the widest element overflowing the right edge, with decoration
(`pointer-events:none`) skipped and the deepest element winning a tie, because
a parent is only ever as wide as the content forcing it.

The `--pwa` phase does **not** run `verify-layout`. Its pixel check is
vertical, the landscape home screen on an 11-inch iPad, and fails like this:

```
FAIL  an 11-inch iPad in landscape needs no scrolling on the home screen
      → 9px over — … [lowest: section.today > div.pearl-card, 433px tall, ends at 843 of 834]
```

Both are leads rather than verdicts, and both carry their own figures so you
can tell which. Sideways: when the two numbers match, that element is the
thing overflowing. Vertical: when the lowest element ends *inside* the
viewport while the page still scrolls, the overflow is padding or margin
below the content, which is a different fix.

Each finder runs only when its check has already failed, which is the one
moment nobody is also checking the diagnostic, so both have a proof that
needs no build:

```bash
NODE_PATH=$(npm root -g) node tools/layout-culprit-proof.js
```

It extracts both functions out of the suites rather than keeping copies,
and drives them over pages built to give each answer that matters,
including the ones each first draft got wrong.

### When a stylesheet uses CSS that the floor does not read

`verify-floor-css-pure` reads every stylesheet the pages ship against
`tests/css-floor-table.json`, which says, for each property, function, unit,
pseudo-class, at-rule and media feature, the first iOS Safari that reads it.
It fails in three ways, and each has one way out:

- `… is not in the table`: a feature nobody has classified. The versions are
  MDN's, which this repository does not depend on, so get a copy of the package
  and let the script write the row:

  ```bash
  npm install --prefix /tmp/bcd @mdn/browser-compat-data
  node scripts/css-floor-table.js --bcd /tmp/bcd/node_modules/@mdn/browser-compat-data --write
  ```

  A feature the floor reads is listed and that is all. One it does not read gets
  a row with `"class": "TODO"`, and the guard refuses that until someone has
  said what the stylesheets do about it.
- `… is TODO`, or a row with no note: write the class and the note in the table.
  `fallback` says how it is held (`how`: a `companion` `@supports not` rule after
  each rule that uses it, a `guard`, an older value `before` it in the rule, a
  `split` selector list, or `elsewhere`), `progressive` says what not having it
  looks like, `accepted` says what it costs, `inert` that an iPad does nothing
  with it, `banned` that it is not to be used and what to write instead.
- a class that the stylesheets do not live up to: the message names the rule.

A declaration that holds a `var()` is taken at face value by a Safari that does
not know its function and comes to nothing when the page is drawn, so a plain
value written before it is no fallback. The fallback is an `@supports not (…)`
rule after it, for the same selector, that sets the same properties.

`verify-floor` is the browser half and needs a build. It makes the features that
have a fallback unknown to the engine (`tests/_cssfloor.js` renames them in the
page's style text) and compares three pages: as it ships, with the features
unknown, and with every `@supports not` block applied. To look at what an older
Safari would draw, without a suite:

```js
const C = require('./tests/_cssfloor.js'), fs = require('fs');
const t = C.loadTable(), sims = [...new Set(Object.values(t.above).filter(r => r.sim).map(r => r.sim))];
fs.writeFileSync('/tmp/older.html', C.unknownFeatures(fs.readFileSync('build/systole.html', 'utf8'), sims).html);
```

### The one suite that checks us against somebody else

`verify-oracle` is different in kind from the rest. Every other suite was
written by the same hand that wrote the code it checks, which catches typos and
regressions but never a formula transcribed wrongly from the paper — the check
would carry the same wrong transcription.

So `src/core/fsrs.js` is compared against **ts-fsrs**, an independent
implementation, fed *our* nineteen weights so the parameters are not the
variable. It ran once; its answers are checked in as `tests/fixtures/`
data, and the suite needs no dependency at all, which is what lets CI run it.

```bash
npm i ts-fsrs                      # dev-only; nothing ships it
node tools/gen-fsrs-oracle.js      # → tests/fixtures/fsrs-oracle.json
```

Across 700 states the two agree to ts-fsrs's full output precision on
retrievability, difficulty, and stability after Hard, Good and Easy. They part
on exactly one thing, and the suite **asserts** the parting rather than
tolerating it: on Again, ours is `min(theirs, the stability the card already
had)`. `fsrsNextStabilityFail` explains why — without that cap, 275 of 616
reachable states came out *more* durable after pressing Again than before it.

Two things about the fixture are load-bearing. It is pinned to the parameter
fingerprint, so weights that move make it stale rather than silently wrong — a
mismatch says regenerate, never adjust. And the comparison tolerance is `1e-8`
**absolute**, because ts-fsrs rounds every public result to eight decimals; the
first draft compared at `1e-9` relative and reported five failures that were
entirely its serialisation.

The suites run one at a time deliberately: several drive a real WebGL context and several measure
timing, so running them concurrently would produce failures about the harness
rather than the app.

### Checking a build on the device itself

Open the app on the iPad and add `#selftest` to the URL — or tap **Run again** in
the panel after rotating. It runs the invariants in real Safari, at the real
size, in the orientation you are holding:

```
systole-9hq.pages.dev/#selftest        the hosted split build
file:///…/systole.html#selftest        the single file
```

Five rows: the environment it is running in, whether every sampled figure fits
the viewer at Fit, whether anything scrolls sideways, whether the Apex figures
arrive folded, and whether annotations can actually be saved on this device.

It is deliberately small. It cannot check that FSRS schedules correctly or that
an answer key is right — those are settled exhaustively in Node and do not vary
by device. It checks the things that only vary by device, which is exactly the
set that has been reaching the fellow.

### Public CI

Of the 14087 checks in `node scripts/verify.js` plus 198 more under `--pwa`, this workflow runs 14004.
The other 281 all drive the licensed bank or the split build made from it.
GitHub builds an invented bank for browser tests, including split-build
checks over HTTP. Those extra synthetic split-build checks have their own
results. The published count uses the split build measured from the licensed
bank, and synthetic runs cannot write the recorded counts.

`syntax` parses source and lists suites. CI runs the 189 suites in the logic job
with headless Chromium available for assembly, several at once (`scripts/pooled.js`: the first step runs them, and each
suite's own step reports and judges its result, or runs it where there is none), then repeats them under `TZ=America/New_York` to catch local date and DST bugs.
If a suite stalls during that repeat or a local public test run, the test
runner stops it, names the suite and continues to the remaining checks.
GitHub also limits the execution time of the logic job.
A browser suite that starts in the last hour of the day runs in a time zone
further west, where the date is the same and midnight is hours away, so that no
day ends under it; it says so in its output (`westward` in `tests/_engine.js`).
Its leak guard checks every incoming commit because a file added and then
deleted still enters Git history. `build-guard` checks that a licensed build
refuses to continue without the export.

`changes` skips browser jobs on a pull request only when all changed paths
are known to be outside their inputs. A master push or manual run exercises
both browser groups. PR updates cancel older runs for that PR. A newer push
to master can replace a pending run while the active run continues. The
workflow uses read-only repository permissions.

#### A manual run and master's push runs

The workflow's concurrency group names the event as well as the branch. A
manual run on `master` asks for the self-hosted runner in its `full` job, and
with no runner online that job waits in the queue for up to 24 hours, holding
its run open. While the group was the branch alone, every push to `master` in
that time waited behind it and was replaced, unstarted, by the next push: from
a manual run on 22 November 2026 until the next day, no merge to `master` ran
CI. With the event in the group, a waiting manual run holds only other manual
runs. `verify-cichanges-pure` evaluates the group for each event.

For a pull request changing only `tests/verify-reflist.js` or
`tests/verify-home.js`, plus optional documentation, the synthetic Chromium
and WebKit matrices each run the selected suite in one shard. The existing
split-build and public-browser jobs still run. A shared helper, a second
test file, an application module, an unknown suite, or any non-PR event
keeps all four shards. `ci-changes` owns the audited allowlist, and `shard.js` rejects an
unknown selected suite or a selected suite with more than one shard. The
required aggregator continues to require both browser matrices and the split
build. Add a test to the allowlist only after checking that both engine jobs
run it and that no other browser suite depends on its file.

Actions are pinned to commit SHAs. To update one, use `git ls-remote` for
both the desired tag and its peeled `^{}` ref. Record the commit SHA and
keep the version in the adjacent comment for review.

**Required checks are matched by name.** The master ruleset requires
`syntax`, `logic`, `build-guard`, and `browser-done` by the full text of each
job's `name:` in `verify.yml`. `browser-done` accepts a skip only when the
change classifier explicitly selected it. Requiring the individual shard
checks would leave a skipped PR waiting for expanded check names. The
required names are checked by `verify-shard-pure`.

#### The leak guard reads every commit a run adds

The `logic` job's first step reads every blob each new commit adds, not only the
tree that is checked out. `verify-leakguard` reads the commit's files, and a
licensed file added in one commit of a pull request and deleted in a later one
is not among them, yet merging the pull request would put it in master's
history all the same. So the step reads a pull request's own commits (its merge
ref's second parent, less its first), or what a push to master brought; a push
with no earlier master to stand on reads every commit no other branch already
holds, and a manual run adds no commits. The checkout fetches the whole history
for this. `verify-leakguard` holds that the job keeps that range and that depth.

#### The public-browser job

Two suites drive a browser on pages they write themselves, so they need
neither the export nor the synthetic build: `verify-bankstore` (the code-only
deploy's loader, on an invented package) and `verify-suitecache` (what the
result cache learns of a page a browser loads from disk). The job ran the
Memorizer's browser suites too until Memorizer moved to its own repository
(`drfahadkhan477-lab/Memorizer`); it was `memorizer-browser`.

It runs in WebKit as well as Chromium, because the device this is for is an
iPad and an iPad is WebKit. Every suite launches through `tests/_engine.js`,
so the engine is `SYSTOLE_ENGINE` and nothing else differs between the two
matrix entries. `fail-fast` is off, so a failure in one engine does not cancel
the other, and each suite runs even when the one before it failed
(`!cancelled()`), so one run shows every failure on an engine; the job is
still red. Firefox is no longer run here, to save a runner on every push; it
is still an engine (`--engine firefox`) for a run by hand. Playwright's WebKit
on Linux is WebKitGTK, not Safari on iPadOS: it shares the engine, the
JavaScript core and IndexedDB, which is what these suites exercise, and is no
substitute for opening the app on the iPad.

The job is skipped only when the `changes` job says the pull request cannot
reach it. Its condition is `!= 'false'` rather than `== 'true'`, so a
`changes` job that failed, and wrote nothing, runs it rather than skipping it.

It runs in the Playwright image that matches `package-lock.json`, pinned by a
digest checked against Microsoft's registry; update the two together. The
image already holds the browsers and their system packages, which avoids the
runner's slow APT mirror. The container runs as the user that owns GitHub's
mounted Home: Firefox, when it ran here, refused a root process using someone
else's Home, and with one owner for the process and the directory it can run
here again unchanged.

### Browser shards

Every suite launches through `tests/_engine.js`, so the engine is a flag:

```bash
node scripts/verify.js --engine webkit     # or firefox; chromium is the default
```

The public-browser and split-build jobs exercise both Chromium and WebKit.
The synthetic app runs in four shards per engine. Both callers in
`verify.yml` use `verify-browser-shard.yml` and download the single artifact
made by `synthetic-build`. The reusable workflow defines each suite as an
individually named step, so GitHub exposes suite timing and failure details.
`scripts/shard.js` weights Chromium suites with `scripts/chromium-ci-timings.json`
and WebKit suites with `scripts/webkit-ci-timings.json`. Each file lists the
public GitHub Actions runs behind its median successful step durations. An
untimed suite gets the median weight of the timed suites in that engine's list.
Suites grow, and a list gone stale makes one shard the one every pull request
waits for: when the shards of an engine finish far apart, `node scripts/ci-times.js
--timings` makes both lists again from the newest green runs, and with `--skip` the
new lists can be tried on runs they were not made from.
Chromium used the suite record until the record's laptop times were measured
against GitHub's runner (`docs/ROADMAP-NOTES.md`, E4).
`npm test` reads the Chromium list for its synthetic suites and runs them
in the engine selected locally.

Chromium installs the pinned Playwright browser on the host. WebKit uses
the pinned Playwright Noble image on Ubuntu 24.04 and checks that the
preinstalled browser renders before the suites start. WebKit CI excludes
`verify-apex`, `verify-physio`, and `verify-layout`. Their conditions live
beside their steps. Chromium runs all three. The engine exclusions concern
the Linux automation harness, whose WebKit page crashes can be intermittent.
Read the failing suite and its death note before classifying a failure.

The section on prepared reader libraries above records local measurements from before Memorizer moved out.
Engine differences and unavailable measurements remain explicit: WebKit has
no Chromium heap API, and the launcher documents its view-transition
workaround. Browser automation does not establish behavior on a physical
iPad; use the device checks above for that validation.

Chromium is launched with `--allow-file-access-from-files`, by `launch()`, for
every suite, merged with any flags a suite passes; WebKit and Firefox are
handed no flags. Without it, Playwright's Chromium sometimes gives a `file://`
page that reads localStorage while it loads an empty store when it is
reloaded, and a suite that reads a saved setting back fails as though the app
had lost it. It is the browser's: served over HTTP the store was kept, and
IndexedDB kept its values either way. The switch fixes the reload, not all of
it: a new page opened in the same context can still see an empty store, and
only serving over HTTP removed that. `verify-figreview`, whose second page met
it, serves its own sheet over HTTP; the app's suites stay on `file://`, because
over HTTP the app asks for files a static server does not have and the result
cache sees only `file://` loads (FILE_ACCESS in `tests/_engine.js`). The switch also makes
`file://` documents and images same-origin with one another, which is why every
browser suite was compared with and without it before it moved into
`launch()`. It hides only the browser's loss: a build that does not save the
value still fails the suite's persistence check.

Every suite asserts the *claim*, not that something rendered. `verify-physio`
checks that valve events are measured pressure crossings and that raising
afterload lowers ejection fraction; `verify-leads` checks that aVR is inverted
and the R wave progresses; `verify-keys` re-runs the comparison that found six
mis-keyed questions, so a future export cannot introduce a seventh silently;
`verify-splash-heart` measures that the splash heart's conduction nodes light
in the order the heart depolarises rather than blinking together.

Two of them have no browser in them at all, because the thing under test has
no browser in it either. `verify-worker` drives the Cloudflare Worker's exported
`handleApex` with a fake `env` and a stub `fetch`; `verify-fsrs` sweeps the
scheduler across the whole reachable state space rather than checking a handful
of remembered numbers — it is what found that a lapse could make a card *more*
durable.

That finding is why the scheduler is described as FSRS-5–**derived** rather
than FSRS-5. On the reference weights alone, 275 of 616 reachable states came
out more durable after pressing Again than before it, and 136 of them
scheduled the card *further out* than it already was. `fsrsNextStabilityFail`
therefore caps the result at the stability it started from
(`src/core/fsrs.js`, which carries the full reasoning). Everything else
follows FSRS-5 as published; this one clamp does not, deliberately, and
calling the whole thing canonical would misdescribe it.

Of the rest, `verify-boundary` imports a note whose title, tags and body are all
trying to end the app's framing and give orders, fires a real turn — including
one that calls a tool — and reads what left the app; `verify-chat` types into
the composer, fires a turn with a tool step underneath it, and checks the
sentence is still there afterwards; `verify-store` drives the IndexedDB
migration from each of its starting states, including the one where a previous
migration was interrupted half-way.

**A check that passes on the broken build is worth nothing.** Every check added
for a bug was run against the build from before the fix and confirmed to fail
there first. That is not ceremony: three of them passed on the broken build the
first time — one asserted on an error string `apiError()` never produces, one
used a fixture that sat exactly at the ceiling it was meant to prove, and one
opened a second browser context so the localStorage fixture it depended on was
never loaded. All three looked green and measured nothing.

### A fixture is not evidence until it has been checked against reality

A fixture written from documentation, memory, or "this looks about right" can
encode the exact same wrong assumption as the code it is meant to be checking
— and the two will agree with each other while both disagree with the real
API. That is not a hypothetical: it happened three times, in three unrelated
places, each caught only after the fact:

- **Gemini's model filter** required a `streamGenerateContent` entry in
  `supportedGenerationMethods`. A hand-written `ListModels` fixture had
  invented that entry because it seemed like the obvious name for the
  streaming variant. Google's real response never sends it — streaming is a
  parameter on `generateContent`, not its own advertised method — so filter
  and fixture agreed with each other and rejected every real model.
  (`tests/verify-gemini.js`)
- **Mistral's capability filter** checked `capabilities.chat`. A first draft
  of the fixture also guessed `chat`. Mistral's real field is
  `capabilities.completion_chat`; a real key is what exposed it. (The suite
  that caught it went with the provider `onetutor` — the lesson
  outlived the code, which is why it is still written down here.)
- **`Store.merge`'s array path** was tested by handing it a *delta* — `[3]`
  folded onto `[1, 2]` — which is not a shape the app ever produces:
  `saveJSON` persists the *whole* array on every write. Against a plain
  concat, the fixture and the code agreed, and every stored row came back
  duplicated on reload. (`tests/verify-store.js`)

None of these were caught by review or by the tests passing green — a fixture
that encodes the assumption under test proves nothing, on purpose or not.
**Before writing `verify-<provider>.js` for a new integration:**

1. Make one real call to the real API, with a real key, for every response
   shape the code branches on differently — a normal reply, the model-list or
   capability-discovery response, an error, a tool call.
2. Save the raw response body, then redact only what must never be
   committed: the key itself, any account-identifying field. Leave every
   field name, nesting level and type exactly as the API sent it — those are
   the parts a guess gets wrong.
3. Write the fixture from that saved response, not from the provider's docs
   page. Documentation drifts from the real wire format, or was wrong to
   begin with, more often than the actual bytes on the wire do.
4. If the fixture and the code's assumption about a field name were both
   guessed rather than checked, they will agree — that agreement is the
   failure mode this section is about, not evidence the field name is right.
   Treat a fixture as unverified until a real round-trip has confirmed it,
   even if every test using it is green.

For a same-shape sibling of an existing provider — another OpenAI-compatible
API, say — starting from that provider's already-real fixture and changing
only what the docs say differs is safer than writing a new one from scratch:
it inherits what was already checked instead of re-guessing it.

### An animation is not shipped until something has watched it move

CSS that reads correctly is not evidence that anything moves. Two animations
in this app shipped having never once fired, and both survived review because
the stylesheet looked right:

- **The chapter progress bars** were written with a `width` transition but
  their markup shipped the final width inline, so there was no starting value
  for the transition to run *from*. Every bar arrived already full. The fix
  was to ship `width:0` plus the real value in a `data-` attribute and set it
  two animation frames later (`mountChapterBars`).
- **The suggested-prompt chip rows** were hidden outright by a rule that
  renamed a shared class, which silently took two *other* screens' chip rows
  down with it. Nothing errored; the rows simply were not there.

Neither was caught by reading the diff. Both were caught by driving a real
browser and reading `getComputedStyle`. So, for anything that moves or that
has a distinct empty/zero state:

1. Drive it in Playwright and assert on **computed style or measured
   geometry**, sampled more than once over the animation's window — a single
   reading cannot tell "it animated" from "it was already there".
2. Capture a before/after pair from the actual build and *look at it*. The
   zero-state chapter track in this repo was verified exactly that way: the
   before shot showed a flat grey bar indistinguishable from a loading
   skeleton, which is what the change existed to fix.
3. Sample only once the entrance animation has finished. Read a frame too
   early and an element reports its own container's colour back at you —
   which scores a perfect 1.00 contrast ratio and looks like a catastrophic
   bug rather than a mistimed measurement. `verify-a11y` waits until no
   transition is running rather than guessing a delay, and
   `verify-chapters` carries a header note about the same trap in
   `document.startViewTransition`.

Some modules can be checked without a browser at all, which is much faster
while iterating on the physiology or the ECG maths:

```bash
node -e "global.window=global; require('./src/core/physio.js');
         console.log(window.Physio.derived(0.8))"
```

### The PWA suite

`verify-pwa` tests the Stage 1 split build over HTTP, so it needs building,
serving and tearing down. One flag does all three:

```bash
node scripts/verify.js --pwa
```

**Run it.** It is the only suite that sees the split build, and this is not
theoretical: it holds the shell to a size budget, counted in gzipped bytes as
they cross the network (`tests/verify-pwa.js` says why), and checks that the
app boots with the network cut off. Both of those had silently broken — the
shell had grown to 1.7 MB with an inlined heart scan, and the service worker
was failing to install because it precached an icon the build never generated.
The checks existed the whole time; nothing ran them.

The steps by hand, if you need them:

```bash
node scripts/extract-content.js build/systole.html  # → content/
node scripts/build-pwa.js build/systole.html        # → dist/, icons included
node scripts/serve.js 8080 dist &
node tests/verify-pwa.js http://localhost:8080
```

The extract is not optional on a rebuild. `content/` surviving from the last
build is what makes it look optional, and a split build whose shell and bank
came from different extractions is silent — its three build stamps are written
in the same run and agree with each other. `build-pwa.js` compares
`content/manifest.json`'s `sourceDigest` against the file it is splitting and
refuses the pair; `tests/verify-provenance-pure.js` holds it to that.

CI runs it too, on a split build of the invented bank, in the `split-build`
job (and `npm test` runs the same commands):

```bash
node scripts/extract-content.js build/synthetic/systole.html
node scripts/verify.js build/synthetic/systole.html --pwa --only pwa
```

`--only pwa` runs the split build and no other suite. verify-pwa and
verify-cachebuckets hold a synthetic build to the synthetic generator's own
totals, so that run checks how the split build is made, served and kept
offline, but not your bank: its count is not the record's, and only a run on
your real build writes that.

---

## Repository shape

```
src/core/     heart3d · physio · leads12 · fsrs · vision · profile · rhythms-extra · echo · echoheart · echoscan · echobody · echovolume · echoacquire · echoblind · echostudy
src/ui/       wiggers · ecg12 · apex · pencil · heroRhythm · echo · echoview · echobody3d · echosim
app/          systole.html · css/*.css          (the app, payloads as slots)
scripts/      assemble-app · verify · build-pwa · serve · shots
tests/        260 suites · 189 in the logic job · + pwa
docs/         BUILD · BUILD-PLAN · REFERENCE-GUIDE · reference-examples/
```

`src/` is the source of truth. The assembler embeds those modules into the
page — they are never edited in the built file, and the built file is never
edited by hand.

Modules are plain IIFEs that export onto `window`, so they can be required and
tested in bare Node without a bundler or a browser. That is not an accident of
style; it is what makes the numeric verification above possible.

## Security scanning

GitHub's CodeQL runs on pull requests and on pushes to master, through the
repository's code-scanning default setup rather than a workflow file: the
`Analyze (javascript-typescript)`, `Analyze (python)` and `Analyze (actions)`
checks. A pull request's run reports scanning every JavaScript file and every
HTML file in the tree. `.github/workflows/codeql.yml` ran the same scan until
code scanning was turned off for the repository, after which every run failed
uploading its results; the workflow was removed rather than left red, and with
the default setup on there is nothing to restore.

**The `github-advanced-security` check is not a security review of this
code.** It is a separate GitHub service whose file exclusions skip `*.js`,
`*.json`, `*.yml`, `*.html` and `*.py` — every language here. On a pull
request that changes only those files it reports success having read
nothing; on one that also changes Markdown it has crashed at startup. Read
its green as "did not run".

## The laptop as a CI runner (optional)

CI runs the honest subset because GitHub's runners cannot build the app from
the real bank — the ACCSAP 12 export is licensed and is not in this
repository nor in any secret GitHub holds. They build it around an invented
one, which leaves the suites about the real bank itself, and the split build
made from it, running only when you remember to run them. Before the synthetic build that
was every browser suite, which is why "CSP has never met the real app" was
true for weeks.

The `full` job in `.github/workflows/verify.yml` closes that, by running on
your own machine. It is opt-in: with no runner registered it never starts. A
manual run still queues that job, for up to 24 hours, so cancel the run if no
runner will come (see [A manual run and master's push runs](#a-manual-run-and-masters-push-runs)).

### Registering it

> **Stop first: this repository is public.** Do not register this runner, put
> the export's path in its environment, or start it while the repository is
> public. A fork's pull request can run its own workflow code on any
> self-hosted runner the repository has, and this one would sit on the machine
> that holds the licensed export. Make the repository private first, or apply
> every control in [Why it does not run on pull requests](#why-it-does-not-run-on-pull-requests)
> below, before any step in this section.

Settings → Actions → Runners → New self-hosted runner, then follow the
commands GitHub gives you. Three things must match this repository rather than
the defaults:

- **Labels.** Add `systole`. The job asks for `[self-hosted, systole]`, so a
  runner without that label is ignored — which is what you want if you ever
  register a second one for something else.
- **`SYSTOLE_SOURCE`.** Put the absolute path of the export in the runner's
  own environment, in the `.env` file beside `run.sh` in the runner directory:

      SYSTOLE_SOURCE=/Users/you/Downloads/ACCSAP_12_super_v12.html

  In the runner's environment and **not** as a repository secret. A secret is
  a copy of the path on GitHub's infrastructure, and while a path is not the
  content, the rule that the export has exactly one home is worth keeping
  boring.

- **`SYSTOLE_REFS`.** In the same `.env`, the directory that holds the
  reference corpus as `refs/` and `refs-images/` — usually the `content/`
  folder of the clone you normally build in:

      SYSTOLE_REFS=/Users/you/systole/content

  Keep both paths outside the runner checkout. Use ordinary files and
  directories. Staging rejects symbolic links, junctions and special files.

The job checks out without persisting Git credentials. On a clean checkout,
`scripts/private-runner.js` installs the locked dependencies with lifecycle
scripts disabled, then installs Chromium and WebKit through the local
Playwright CLI. Neither installer inherits `SYSTOLE_*` variables. Either
failure stops the job before it reads the original files. This limits exposure
but does not isolate the filesystem. The runner account still has its normal
access to the host. Keep the runner restrictions below in place.

The runner then validates the export and copies both reference folders into
`content/`. The gate requires at least one Markdown note and one image file.
On return, including a failed check or partial copy, the runner removes only
the two staging directories it created. A forced termination can interrupt
cleanup. Inspect the dedicated checkout locally before restarting. The
script refuses pre-existing staging directories. Reports, logs and generated
builds can still contain private data and must stay on the machine.

Run it with `./run.sh` when you want it, or install the service to have it
always on.

On Windows the same things apply, with `run.cmd` for `run.sh`. Write the
paths in `.env` with forward slashes (`SYSTOLE_SOURCE=C:/Users/you/Downloads/export.html`):
the runner checks absolute paths in Node. The job's shell steps still use
bash, which the runner finds by searching `PATH`. Windows ships
`C:\Windows\System32\bash.exe`, which is the WSL launcher and not a shell, so
Git for Windows' `bin` directory has to come before `System32` in the `PATH`
of the process that starts `run.cmd`. A `.path` file beside it does nothing on
Windows — that was tried first, and the first dispatched run failed in
`System32\bash.exe`. A two-line launcher is enough:

    set "PATH=C:\Program Files\Git\bin;%PATH%"
    call "%~dp0run.cmd" %*

Do not kill the listener to restart it. Close its window or press Ctrl+C;
a killed listener leaves its session open on GitHub, and the next one is
refused with "a session for this runner already exists" for a few minutes.

### Turning it on properly, after the first green run

The job is **manual only** to begin with: Actions → `full` → Run workflow. That
is deliberate. A job whose labels match no online runner does not fail, it
QUEUES, and GitHub leaves a pending job for about a day before cancelling it —
so wiring it to `push` before a runner exists would have left every push to
master showing a check pending for 24 hours. `timeout-minutes` does not help;
it bounds execution, not the wait for a runner.

Dispatch it on `master`. Dispatch can otherwise name any branch or tag,
whose checkout would execute beside the licensed export. The job runs one
gate at a time so builds and artifacts cannot overwrite one another, and
installs Chromium and WebKit from the pinned Playwright dependency.

Once a dispatched run has gone green end to end, make it automatic by adding
the push arm back to the job's `if:`:

    if: (github.event_name == 'workflow_dispatch' || github.event_name == 'push') && github.ref == 'refs/heads/master'

Do that when the runner is proven and not before. Checks that are usually
yellow are checks people stop reading.

### What it will and will not tell you

The log holds the verdict and, if it failed, which step failed. That is all it
will ever hold, deliberately: an Actions log is shared infrastructure, suite
output quotes question text, and streaming a verify run into one would upload
the licensed corpus by a route nobody would think of as uploading. The report
and the failing suite output stay on the machine, at
`build/release-report.md` and `tests/last-run.log`.

The runner passes the export path directly to the Node release gate as an
argument. The gate captures subprocess output and prints a verdict and
sanitized step details. Incomplete runs return a failure status.

So the workflow answers *did it certify* and the machine answers *why not*.
If you find yourself wanting to add `actions/upload-artifact` to get the
report into the run summary — that is the leak. Read it locally.

### Why it does not run on pull requests

A self-hosted runner executes the workflow on real hardware that has the
licensed corpus and your home directory on it, and on a `pull_request` trigger
that workflow comes from the PR's branch. This repository is public, so anyone
can open a pull request, and a fork's run uses the fork's own copy of the
workflow files: it can drop this job's restriction, or add a workflow of its own
that asks for this runner. Nothing written in a workflow file stops that. What
does:

- **Register no self-hosted runner while the repository is public** (GitHub's
  own advice), or make the repository private first.
- If a runner must exist on a public repository: Settings → Actions → General →
  fork pull request workflows, set **Require approval for all external
  contributors**, and never approve a fork's run at all. An approved job that
  asks for this runner waits in the queue, for up to 24 hours, and starts as
  soon as a runner comes online, so approving one "while no runner exists" is
  not safe either.
- **Before registering or starting the runner**, cancel every queued or
  waiting workflow run in the Actions tab.

The job itself runs only when started by hand on `master` (it is manual only,
above), so it does not start for pull requests on its own; never add
`pull_request` or `pull_request_target` to it.
