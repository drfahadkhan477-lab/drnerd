#!/usr/bin/env node
'use strict';
/*
 * Which of the two kinds of browser job in verify.yml a pull request needs:
 * public-browser (`public`), and the synthetic ones (`synthetic`):
 * synthetic-build, the shards of synthetic-browser and synthetic-webkit that
 * test its build, and split-build. browser-done reads both answers to tell a
 * skip asked for here from one that is not (scripts/browser-done.js).
 *
 *   node scripts/ci-changes.js        (in the workflow's `changes` job)
 *
 * No browser job reads the docs. A pull request that touches only those was
 * paying for jobs that cannot see the change. (The public-browser job was
 * memorizer-browser, and the synthetic job was skipped for a change to
 * memorizer/ alone, until Memorizer moved to its own repository.) app/ and
 * assets/ were skipped for the public-browser job too, until it read them:
 * verify-bankstore builds the public app (scripts/build-public.js copies
 * app/legal and assembles the shell) and verify-heartasset-pure reads the
 * bundled heart in assets/ (scripts/medical-asset.js). A change to the legal
 * pages or the heart went unmeasured until master's push run.
 *
 * THE DIRECTION OF EVERY DOUBT IS "RUN IT". A job is skipped only when every
 * changed file is on a short list known not to reach it. Anything not on a
 * list — a new directory, a helper in tests/, package.json, the workflow
 * itself — runs both jobs. So does any event other than a pull request (a
 * merge to master is always tested in full), an empty file list, and a git
 * command that failed: none of those may read as "nothing changed".
 *
 * WHAT THE LISTS ARE BASED ON, checked by reading the code rather than assumed:
 *   - No browser suite reads docs/ (but for READ, below), tasks/, .claude/, .agents/ or a top-level .md; the
 *     suites that do (such as verify-stats) are in the logic job, which
 *     always runs, as do syntax and build-guard.
 * tests/verify-cichanges-pure.js holds each list against the jobs it skips.
 *
 * A skipped job shows as "skipped" in the checks list, never as a pass.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');

/* Reaches neither browser job.
   .gitignore is here because the two suites that read it — verify-engine.js
   ("the transcript is gitignored") and verify-leakguard.js — are both in the
   logic job, which has no `needs: changes` and so runs whatever this decides.
   Changing it was therefore starting the public-browser jobs in Chromium and
   WebKit, the synthetic job and the split build to measure nothing they can see. No
   browser suite reads it; checked by grepping tests/ for the name, as the
   lists above were. The other root dotfiles are NOT here: .node-version picks
   the runtime for every job, and .gitattributes can change what a checkout
   even contains. */
/* What a session or a reviewer is told, and where a session runs: .codex/, .devcontainer/, the issue and pull request
   templates, and the advisory workflow (pr-overlap.yml), which names no suite. The suites that read any of them,
   verify-engine, verify-devtools-pure and verify-cichanges-pure, are in the logic job. */
const DOCS = [/^docs\//, /^tasks\//, /^\.claude\//, /^\.agents\//, /^[^/]+\.md$/, /^\.gitignore$/,
  /^\.codex\//, /^\.devcontainer\//, /^\.github\/ISSUE_TEMPLATE\//, /^\.github\/pull_request_template\.md$/, /^\.github\/workflows\/pr-overlap\.yml$/];

/* In docs/ and not documentation. docs/vendor holds the 3D library the app ships and the licences that go with it;
   verify-references imports docs/reference-examples, and verify-glassbudget measures against docs/validation. All three were
   skipped as docs until December 2026. verify-cichanges-pure reads the browser suites for any other folder of docs/. */
const READ = [/^docs\/vendor\//, /^docs\/reference-examples\//, /^docs\/validation\//];

const any = (res, f) => res.some(re => re.test(f));
const isDoc = f => any(DOCS, f) && !any(READ, f);

/* files: the changed paths, or null when they could not be read. */
function classify(files) {
  if (!Array.isArray(files) || files.length === 0) return { public: true, synthetic: true };
  return {
    public: !files.every(isDoc),
    synthetic: !files.every(isDoc),
  };
}

function decide(event, files) {
  return event === 'pull_request' ? classify(files) : { public: true, synthetic: true };
}

/* Only suites audited as independent of other browser tests are eligible.
   Everything else, including shared helpers and application code, stays full. */
const TARGETED_TESTS = new Map([
  ['tests/verify-reflist.js', 'verify-reflist'],
  ['tests/verify-home.js', 'verify-home'],
]);
function selectedSuite(event, files) {
  if (event !== 'pull_request' || !Array.isArray(files)) return 'all';
  const browserInputs = files.filter(file => !isDoc(file));
  if (browserInputs.length !== 1) return 'all';
  return TARGETED_TESTS.get(browserInputs[0]) || 'all';
}

/* On a pull_request event the checkout is GitHub's merge commit, whose first
   parent is the base branch's tip, so HEAD^1..HEAD is the whole pull request
   as it would land. Needs fetch-depth: 2.
   --no-renames: by default git lists a moved file under its new name only, so
   src/core/x.js moved to app/x.js would read as a Systole-only change and skip
   the public-browser job, which had used src/core/x.js. Both paths are listed. */
function changedFiles() {
  try {
    const out = execFileSync('git', ['diff', '--name-only', '--no-renames', 'HEAD^1', 'HEAD'], { encoding: 'utf8' });
    return out.split('\n').map(s => s.trim()).filter(Boolean);
  } catch (e) {
    console.log('could not read the changed files (' + String(e.message).split('\n')[0] + '); running both jobs');
    return null;
  }
}

if (require.main === module) {
  const event = process.env.GITHUB_EVENT_NAME || '';
  const files = event === 'pull_request' ? changedFiles() : null;
  const d = decide(event, files);
  console.log(`event: ${event || '(none)'}; changed files: ${files ? files.length : 'not read'}`);
  console.log(`public-browser: ${d.public ? 'runs' : 'skipped'}; synthetic-browser: ${d.synthetic ? 'runs' : 'skipped'}`);
  const selected = selectedSuite(event, files);
  const shards = selected === 'all' ? [1, 2, 3, 4] : [1];
  console.log(`synthetic suite selection: ${selected}`);
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `public=${d.public}\nsynthetic=${d.synthetic}\nselected=${selected}\nshards=${JSON.stringify(shards)}\n`);
  }
}

module.exports = { classify, decide, selectedSuite, DOCS, READ };
