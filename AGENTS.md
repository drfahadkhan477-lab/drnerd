# Working on Systole

Systole is an iPad-first, offline-capable cardiology study PWA. Public development
must work with synthetic fixtures; the licensed question bank stays private.

## Current architecture

- `app/systole.html` and `app/css/`: the application shell and styles.
- `src/`: shared logic, visualizations, and worker code.
- `scripts/assemble-app.js`: fills the shell's payload, source, and asset slots,
  from the export or a bank folder (`docs/CONTENT-SCHEMA.md`). The legacy patch
  chain has been retired; use the assembler. `scripts/build-bank.js` makes a
  bank of your own from reviewed study files, `scripts/import-bank.js` one
  from a licensed bank's CSV or JSON export (`docs/OWN-BANK.md`), and
  `scripts/which-bank.js` keeps ACCSAP's corrections to ACCSAP's bank.
  `npm run build:public` makes the public app, with no bank and no relay,
  into `build/public/` (`docs/PUBLIC-APP.md`).
- `src/lab/`: interactive learning tools.
- `tools/apex_*.py`: the owner-local textbook tutor (`docs/APEX-RECOVERY.md`,
  `docs/APEX-ASK.md`), Python on the owner's computer, never in a build. Its
  panel, `tools/apex_local.js`, reaches a page only through that server.
  Store new indexes as Apex v1 ZIPs. Keep Chroma out of the runtime and
  normal requirements. Only the explicit offline converter may open an
  owner-created legacy snapshot in its original environment. Run
  `python -m unittest discover -s tests -p 'test_apex*.py'` and
  `tests/apex-local-browser.js`. A page read by machine is
  `machine_corroborated`; only the owner makes one `owner_confirmed`.
- Apex work is planned on GitHub: issue #915 says what is free, taken or waiting.
  Claim one issue before writing code. `docs/APEX-WORKFLOW.md` holds the gates,
  their boundaries and what is already built.
- `src/core/bookshelf.js`, `figureshelf.js`, `src/app/bookscreen.js`: the owner's textbook and its
  pictures on the iPad, from files `tools/apex_book.py` and `apex_figures.py` write (`docs/BOOK.md`). Never hand them to Apex.
- `PRODUCT.md`: who the app is for and what wins a trade-off. `DESIGN.md`: the look
  and its rules. Read both before a visual change.
- `docs/SHELL-MAP.md`: what each function of the shell's script reads, writes
  and calls, and the order they can leave it. `tools/shell-map.js --write`
  writes it and `--check` says whether it is current; write it again in any
  change that moves code out of the shell (`docs/ARCHITECTURE.md`), and after
  a merge conflict in it, rather than resolving the conflict by hand.
- `tests/`: logic and browser suites. `scripts/verify.js` is the suite registry;
  `scripts/test-public.js` derives the public test run from the CI workflow and
  reuses a browser suite's pass when nothing it read has changed
  (`scripts/suite-cache.js`, `scripts/trace-inputs.js`).

## Start a task

1. Check the branch and working tree; preserve existing changes.
2. Read `tasks/lessons.md`, `package.json`, the affected source, and its tests. Use Node 22 or newer;
   run Node 24 locally, as `.node-version` and CI do. A failure seen only in CI
   may be a Node difference (the leak guard hung on 24 alone): check
   `node --version` first.
3. Use `npm run doctor` to diagnose setup (`node scripts/doctor.js --json` for a
   program to read). Install pinned dependencies with
   `npm ci`; use repository Playwright browsers, not global packages.
4. State the intended behavior and choose a bounded change. Keep refactors
   separate from bug fixes unless they are needed for the fix.
5. One session per task. When the prompt names files and tests, start there:
   search for the exact symbol before reading, and read only the parts needed.
6. Use `npm test`, which reuses unchanged suites; keep `npm run test:fresh` for
   the cases listed below.
7. End with a handoff note of five lines or fewer: task, outcome, files
   changed, checks run (measured vs reused), and the next step.

Keep this guide short: it is loaded in full every session. Remove a rule when
the code stops needing it, and put long explanations in `docs/`.

## Validate changes

Add a regression for a bug fix, and run the affected suite first. Then use:

```sh
npm run test:pure       # source-independent logic checks (-- --jobs auto: several at once)
npm run leak-guard      # licensing guard over tracked files
npm run suites         # registry and suite descriptions
npm test               # public browser checks with synthetic content
SYSTOLE_ENGINE=webkit npm test
```

Browser checks require `npx playwright install chromium webkit` and the host
libraries those browsers need. WebKit is required for iPad-sensitive changes;
Chromium alone does not establish iPad compatibility. Report unavailable
measurements and checks that did not run, with their reasons.

Spend CI once. While iterating, measure the changed suite in Chromium; run
WebKit once, at the end, when the change can reach the iPad. Every push to an
open PR runs the whole CI, so open the PR when the work is done, and merge master
into it only for a conflict or just before merging. Before every push, run the
pure suites, `tools/shell-map.js --check`, `tests/verify-stats.js` and the leak
guard: a wrong count found there costs minutes, found in CI a full run. The
pre-push hook runs all four. Three subagents in `.claude/agents/` take the
repetitive parts: `ci-triage` reads a red check's log, `seen-to-fail` proves a
check fails on its defect, `merge-refresh` brings master into a PR branch.

`git push` runs the leak guard and then the pure suites (`.githooks/pre-push`,
installed by `npm run hooks`). On a loaded machine that can outlast a short
command timeout, so run a push as a background command rather than retrying it.

`npm test` does not measure a browser suite again when everything its last pass
read is byte-identical (`docs/BUILD.md`, "Reusing a pass"). It prints that suite
`REUSED`, never `PASS`, and its last line says how many were measured now. The
first run in a clone measures everything; after a change, only what the change
reaches, and restoring an edit finds the pass from before it, so an inject,
watch FAIL, restore loop re-measures only the suites the defect reaches. Report
that line as it stands ("N measured now, M reused"), keep reused suites apart
from measured ones as you keep the record apart from observed results, and do
not shorten it to "all passed". `npm run test:plan` says what
would run and why, and runs nothing. `npm run test:fresh` measures every suite:
use it for a release, a doubt, or a change to the cache or to Playwright or a
browser. CI always measures. CI no longer runs Firefox; it stays runnable by hand
(`--engine firefox`) and is not cached. The private run reuses only when
asked: `npm run test:private:reuse`, and `npm run test:ipad` for WebKit. Do not run the whole
browser suite to establish a baseline: CI measured the base commit, so read its
result and measure your change.

`npm run build` and `npm run test:private` require the owner's private export.
The export and the Cloudflare login live only on the owner's laptop, so the
build and deploy run there; a cloud session hands them over (Remote Control, or
a laptop session) instead of searching for them. Deploy: `npm run build`,
`npm run pwa`, then `npm run predeploy`, and only on its CERTIFIED deploy `dist/` to
the systole Pages project (`docs/BUILD.md`, "Before the upload").
On the owner's Windows laptop, a suite that stops with a device or a closed
browser under load is run again alone before it is called a regression
(`docs/BUILD.md`, "The private run on a Windows laptop").
For public build checks, use `scripts/synthetic-export.js` with the assembler;
see `docs/BUILD.md`. Keep isolated test builds from overwriting private output.

## Test and artifact contract

- **An artifact is accepted only after its offline checks.** For a change to
  assembly, the worker, storage or the shell, `verify-assemble-pure`,
  `verify-csp`, `verify-offline` and the split build's `verify-pwa` must have
  been measured on that change, not reused. Say which did not run.
- **Browser isolation.** One browser per suite process, launched through
  `tests/_engine.js`. In a new or edited suite, each independent scenario runs in
  `isolated()` (`tests/_isolate.js`): a fresh `BrowserContext`, closed after its
  animation loops, timers and audio are stopped. Share a page only when the claim is about what survives
  (a reload, a store, a WebGL context), and say so in the suite. A suite that
  measures time or shared GPU limits goes in `SERIAL` (`scripts/verify.js`).
- **A stored name is a schema.** A storage key or a database's name, version or
  stores changes only with `tests/storage-keys.json`, and only once the app reads
  what a device already holds under the old name.
- **Browser cache key.** Any cache of Playwright browsers is keyed on the
  lockfile hash, Playwright version, OS and architecture, and browser revision
  together, with no partial-match restore. `npm run doctor` prints the key. CI
  has no such cache: installing the browser takes seconds there.
- **Without root on Linux**, `npx playwright install-deps` needs sudo. Where the
  libraries are there and only Playwright's check of them fails, set
  `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1`; it supplies no library, so a
  browser counts as working only once the doctor has launched it.
- **A check that could not be measured is a failure** unless `ALLOWED` in
  `tests/_unmeasured.js` names it, where it cannot be made, and the issue or PR
  that shows why. A suite says so through that helper's `mark()`, never with a
  line of its own. Report each `not measurable` line; it is not a pass.

## Checks and records

The code's comments cite these rules; each was broken at least once.

- **A check you have not seen fail is a check you have not written.** This
  project's recurring bug is a check that passes without measuring anything:
  `ok(label, true)`; a skipped step counted as a pass; a timeout in the wrong
  argument of `waitForFunction(fn, arg, options)`; a scan of a field the data
  does not have; a probe compared against `undefined`, which a probe that never
  ran also returns; a fixer with the lint's own blind spot; a test whose input
  a later build step rewrites; an async check whose promise nothing settles, so
  Node exits before the tally with status 0. For every new or changed check,
  inject the defect it claims to catch, watch that check's own `FAIL` line,
  restore, and put the evidence in the commit or PR.
- **When a check stays green, narrow its comment.** Never widen the test to fit
  the prose. Never move a threshold, timeout or expected count to turn a suite
  green.
- **Prose follows the record.** `tests/test-stats.json` is written only by full
  green runs (`scripts/record.js`), never by hand. `tests/verify-stats.js`
  checks the counts quoted in `README.md`, `docs/BUILD.md` and
  `.github/workflows/verify.yml` against it. If you write a sentence containing
  a number, guard it or do not write it: the green around an unguarded sentence
  reads as coverage of it. A suite in `PENDING_RECORD` (`scripts/verify.js`)
  shows its measured count in its workflow label; a recorded suite keeps the
  record's until a full green run rewrites it.
- **Scan this repository's own source through `tests/_source.js`**, which
  blanks comments and keeps positions: the comments quote the patterns being
  hunted, so a scan that reads them reports the warning as the bug.
- **Wait with `tests/_render.js`.** A wait is a precondition, never the
  proposition under test. `render()` swaps the DOM inside an async
  `startViewTransition` callback, a gap that has caused suite races again and
  again.
- **Step days by the calendar.** A local day is not always twenty-four hours,
  and `toISOString()` is the UTC day. Move a date with `setDate` (or arithmetic
  on the `YYYY-MM-DD` string) and read it back with `FSRS.localDateToISO`. CI's
  `logic` job runs the pure suites again under `TZ=America/New_York`; a suite
  that handles dates is not checked until it has run where clocks change.
- **A hover style is asked for only where a device can hover.** A tapped element
  keeps matching `:hover` on a touch screen, so every `:hover` rule goes inside
  `@media (hover:hover)` (`any-hover` is not a guard). `verify-hover-pure` and
  `verify-taps` decide what a guard is through `tests/_hover.js`.
- **CSS newer than the floor is classified, and has its fallback.** An older
  Safari skips the declaration, or a whole rule with an unknown pseudo-class,
  silently; a plain value before a `var()` declaration is no fallback.
  `tests/css-floor-table.json` lists every feature used with the first iOS
  Safari that reads it, `tests/verify-floor-css-pure.js` fails on a use not in
  it or whose claimed fallback is not there, and `tests/verify-floor.js` draws
  the app with those features unknown (`docs/BUILD.md`, "When a stylesheet uses
  CSS that the floor does not read").
- **A dark rule needs its Auto twin.** Auto on a dark device has no
  `data-theme`, so a rule for `html[data-theme="dark"]` alone leaves it light:
  pair it with `@media(prefers-color-scheme:dark){html:not([data-theme]) …}`.

## Working beside other sessions

More than one session may work on master at once.

- Before starting an item, read its GitHub issue with its comments, and the
  open PRs: another session may hold it, or have done part of it.
  `docs/ROADMAP.md` names the trackers.
- `docs/SHELL-MAP.md` is never merged by hand: its merge driver keeps one side
  and `.githooks/post-merge` writes it again from the merged shell (`npm run
  hooks` sets both up). If a merge stops on another conflict, run
  `node tools/shell-map.js --write` after resolving it.
- Before merging a PR, merge master into it in a scratch worktree and rerun the
  fast checks. GitHub's "mergeable" means no text conflict, not a current shell
  map or count.

### Hot-file seam map

Before editing one of these, run `npm run overlap -- --files <paths>`: it reads
this table and names the open PRs that change them. The PR that changes one owns
it until it merges or closes, and says so in its description on one line:
`Owns: <paths>; overlaps: <PR numbers or none>`. If two PRs need one file, agree
the merge order first; the later one merges master and runs the seam's checks
again. CI warns of an overlap or a missing claim and blocks nothing.

| Seam | Files | Run first |
|---|---|---|
| Assembly | `scripts/assemble-app.js`, `app-slots.js`, `build-pwa.js`, `build-public.js` | `assemble-pure`, `app-slots-pure`, `public-pure` |
| Physiology, Doppler | `src/core/circulation.js`, `physio.js`, `echo*.js`; `src/ui/echo*.js` | `circulation-pure`, `physio-pure`, `echo-kernel-pure`, `echo-cath-pure` |
| Storage schema | `src/core/store.js`, `refstore.js`, `bankstore.js`, `refassets.js`, `progress.js`, `fsrs.js`, `backupcrypto.js`; `tests/storage-keys.json` | `store-pure`, `refstore-pure`, `progressdata-pure`, `store`, `backup` |
| Apex evidence | `src/core/apexcontext.js`, `apextools.js`, `refassets.js` | `apexcontext-pure`, `apexctx-pure`, `refassets-pure`, `boundary` |
| Apex textbook tutor | `tools/apex_api.py`, `apex_claims.py`, `apex_rag.py`, `apex_terms.py`, `apex_grounding.py` | `python -m unittest discover -s tests -p 'test_apex*.py'` |
| Apex search, measures | `src/core/medicalterms.js`, `ranker.js`; `tools/apex_evaluate.py`, `apex_benchmark.py`; `tests/fixtures/apex-*/*` | `medicalterms-pure`, `apex-retrieval-pure`, `test_apex_benchmark.py` |
| Test helpers | `tests/_engine.js`, `_render.js`, `_source.js`, `_deathnote.js`, `_isolate.js`, `_unmeasured.js` | every suite that requires it |
| App shell | `app/systole.html` (then `tools/shell-map.js --write`) | `tools/shell-map.js --check`, pure suites |
| Suite registry, CI | `scripts/verify.js`, `.github/workflows/verify*.yml` | `testpublic-pure`, `shard-pure`, `cichanges-pure`, `verify-stats` |

## Boundaries

- Never print, commit, upload, or recreate licensed question text or figures.
  Build from the export; never read it as a document. Keep `source/`,
  `content/` (with `content/refs-repo`), `build/`, and `dist/` out of Git.
- Suite output, CI logs and `tests/last-run.log` can quote question text: tail
  their result lines and look for `FAIL`; never paste them whole.
- Preserve `scripts/leak-guard.js`, Git hooks, provenance, schema validation,
  atomic storage/restore behavior, service-worker guards, and their tests.
- Keep credentials out of client source, fixtures, logs, and commits.
- Preserve offline behavior and the supported Safari floor. Use synthetic
  fixtures for public CI and browser tests.
- Branch protection on master requires the `syntax`, `logic`, `build-guard`
  and `browser-done` jobs by their full `name:` text in `verify.yml`. Renaming
  one leaves every PR waiting forever; change the ruleset in the same change.
- Do not count skipped, unavailable, or unmeasured checks as passing. Keep
  recorded test results distinct from newly observed results.
- The owner's standing permission, in their words: “Claude may build from the
  licensed export and deploy it to my Access-protected systole Pages project.”
  It covers that build and that deploy only, never publishing the export.

Finish with the changed behavior, validation results, remaining limits, and
the next useful step. Update this guide only when the working facts change.
