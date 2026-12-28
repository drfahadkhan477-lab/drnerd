#!/usr/bin/env node
'use strict';
/*
 * The logic job's suites several at once, and each still a step of its own.
 *
 *   node scripts/pooled.js --all                         run every suite the job names (scripts/suite-pool.js) and keep what each said
 *   node scripts/pooled.js node tests/verify-x.js        one suite's step: what it printed, and its own verdict
 *
 * GitHub runs steps one after another, so a job with a step for each suite ran them one after another too. Here the first
 * step runs them together, and says nothing of who passed; each suite's step then prints that suite's output and passes or
 * fails with it, under its own name, as it did when it ran the suite itself.
 *
 * A STEP NEVER PASSES ON A RESULT IT DOES NOT HAVE. The results are this run's, this attempt's, in the runner's own temporary
 * folder, and each is of the suite's file as it is now. With none (the first step died, the file changed, a run by hand) the
 * suite is run here and then. One the pool stopped at its time limit, or that was killed, fails.
 */
const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const RUN = [process.env.GITHUB_RUN_ID, process.env.GITHUB_RUN_ATTEMPT, process.env.GITHUB_SHA].join('-');
const FILE = process.env.RUNNER_TEMP && process.env.GITHUB_RUN_ID ? path.join(process.env.RUNNER_TEMP, 'pooled-suites.json') : null;
const digest = name => createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'tests', name + '.js'))).digest('hex');

function all() {
  if (!FILE) { console.error('Nowhere to keep the results: this is for a GitHub job. By hand: npm run test:pure -- --jobs auto'); return 2; }
  const { suitesFromWorkflow, readShardWorkflow, autoJobs, recordedSeconds } = require('./test-public.js');
  const { poolSync } = require('./suite-pool.js');
  const { childEnv } = require('./gitenv.js');
  const { FLOOR_MS } = require('./suitetime.js');
  const names = suitesFromWorkflow(fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'verify.yml'), 'utf8'), readShardWorkflow(ROOT)).pure
    .filter(n => fs.existsSync(path.join(ROOT, 'tests', n + '.js')));
  const digests = Object.fromEntries(names.map(n => [n, digest(n)]));
  const results = poolSync({ root: ROOT, names, jobs: autoJobs(), env: childEnv(), limitMs: FLOOR_MS, seconds: recordedSeconds(ROOT) });
  fs.writeFileSync(FILE, JSON.stringify({ run: RUN, digests, results }));
  console.log(`${names.length} suites were run together. Each one's step below says what it found; this one judges none of them.`);
  return 0;
}

/* The kept result of this suite in this run, or null. */
function kept(name) {
  let all = null;
  try { all = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (_) { return null; }
  const r = all.run === RUN && all.digests[name] === digest(name) && all.results[name];
  return r && (Number.isInteger(r.status) || r.timedOut || r.signal) ? r : null;
}

function one(name) {
  const r = FILE && kept(name);
  if (!r) {
    if (FILE) console.log(`No result of ${name} was kept in this run, so it is run here.`);
    const now = spawnSync(process.execPath, [path.join(ROOT, 'tests', name + '.js')], { cwd: ROOT, stdio: 'inherit' });
    return now.status === null ? 1 : now.status;
  }
  process.stdout.write(r.stdout); process.stderr.write(r.stderr);
  console.log(`\n${name}: run beside the others in ${(r.ms / 1000).toFixed(1)}s, ` + (r.timedOut ? 'and stopped at its time limit' : r.signal ? `and killed (${r.signal})` : `exit ${r.status}`));
  return Number.isInteger(r.status) && !r.timedOut && !r.signal ? r.status : 1;
}

const args = process.argv.slice(2);
const suite = args.length === 2 && args[0] === 'node' && (/^tests\/(verify-[a-z0-9-]+)\.js$/.exec(args[1]) || [])[1];
if (args.length === 1 && args[0] === '--all') process.exitCode = all();
else if (suite && fs.existsSync(path.join(ROOT, 'tests', suite + '.js'))) process.exitCode = one(suite);
else { console.error(suite ? `tests/${suite}.js is not there` : 'usage: node scripts/pooled.js --all | node tests/verify-<name>.js'); process.exitCode = 2; }
