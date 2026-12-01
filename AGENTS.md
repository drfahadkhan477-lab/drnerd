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
- `lab/` and `src/lab/`: interactive learning tools.
- `docs/SHELL-MAP.md`: what each function of the shell's script reads, writes
  and calls, and the order they can leave it. `tools/shell-map.js --write`
  writes it and `--check` says whether it is current; write it again in any
  change that moves code out of the shell (`docs/ARCHITECTURE.md`).
- `tests/`: logic and browser suites. `scripts/verify.js` is the suite registry;
  `scripts/test-public.js` derives the public test run from the CI workflow and
  reuses a browser suite's pass when nothing it read has changed
  (`scripts/suite-cache.js`, `scripts/trace-inputs.js`).

## Start a task

1. Check the branch and working tree; preserve existing changes.
2. Read `package.json`, the affected source, and its tests. Use Node 22 or newer;
   run Node 24 locally, as `.node-version` and CI do. A failure seen only in CI
   may be a Node difference (the leak guard hung on 24 alone): check
   `node --version` first.
3. Use `npm run doctor` to diagnose setup. Install pinned dependencies with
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
npm run test:pure       # source-independent logic checks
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
guard: a wrong count found there costs minutes, found in CI a full run.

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
(`--engine firefox`) and is not cached. Do not run the whole
browser suite to establish a baseline: CI measured the base commit, so read its
result and measure your change.

`npm run build` and `npm run test:private` require the owner's private export.
For public build checks, use `scripts/synthetic-export.js` with the assembler;
see `docs/BUILD.md`. Keep isolated test builds from overwriting private output.

## Checks and records

The code's comments cite these rules; each was broken at least once.

- **A check you have not seen fail is a check you have not written.** This
  project's recurring bug is a check that passes without measuring anything.
  For every new or changed check, inject the defect it claims to catch, watch
  that check's own `FAIL` line, restore, and put the evidence in the commit or
  PR. Its known disguises are in `tests/AGENTS.md`.
- **When a check stays green, narrow its comment.** Never widen the test to fit
  the prose. Never move a threshold, timeout or expected count to turn a suite
  green.
- **Prose follows the record.** `tests/test-stats.json` is written only by full
  green runs (`scripts/record.js`), never by hand. `tests/verify-stats.js`
  checks the counts quoted in `README.md`, `docs/BUILD.md` and
  `.github/workflows/verify.yml` against it. If you write a sentence containing
  a number, guard it or do not write it. A suite in `PENDING_RECORD`
  (`scripts/verify.js`) shows its measured count in its workflow label; a
  recorded suite keeps the record's until a full green run rewrites it.
- **In `tests/`:** scan this repository's source through `tests/_source.js`, wait
  with `tests/_render.js`, and step days by the calendar (`setDate`, read back
  with `FSRS.localDateToISO`; run date suites under `TZ=America/New_York` too).
  Why each, in `tests/AGENTS.md`.
- **In `app/css/`:** every `:hover` rule goes inside `@media (hover:hover)`, and
  CSS newer than the Safari floor is listed in `tests/css-floor-table.json`
  with its fallback. Details in `app/css/AGENTS.md`.

## Working beside other sessions

More than one session may work on master at once.

- Before starting a roadmap item, read its latest entry in
  `docs/ROADMAP-NOTES.md` on master and the open PRs: another session may
  hold it, or have done part of it.
- On a conflict in `docs/SHELL-MAP.md`, run `node tools/shell-map.js --write`;
  never merge it by hand.
- Before merging a PR, merge master into it in a scratch worktree and rerun the
  fast checks. GitHub's "mergeable" means no text conflict, not a current shell
  map or count.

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
