#!/usr/bin/env node
'use strict';
/*
 * How long CI takes on master, measured the way docs/BASELINE.md was.
 *
 *   node scripts/ci-times.js [--runs 10] [--since <commit> | --before <commit>] [--pulls]      a Markdown table, from the Actions API through gh
 *   node scripts/ci-times.js --timings [--runs 10] [--skip 0] [--pulls]          writes both scripts/*-ci-timings.json
 *
 * The newest green push runs of verify.yml on master, first attempts only: a run that was re-run has two halves from two
 * times. --since keeps the runs whose commit has that one in its history, and --before those that do not: the runs on
 * either side of a change, which is how to ask what it did, since the suites grow from week to week and an old table would
 * charge their growth to it. Fewer runs than asked for are reported as what they are. Seconds: a job from its start to its end, its wait from its
 * creation to its start, a run from its start to its last job's end. Skipped jobs took no time and are left out, and so
 * is a run that skipped the browser jobs. --pulls adds the pull requests' runs, for a change too new to have many.
 *
 * --timings is for when the shards have drifted apart: scripts/shard.js divides the browser suites by those files, and a
 * suite that has grown since, or is not in them, makes its shard the one every pull request waits for. Each suite gets the
 * median of its step over the runs. --skip leaves out the newest runs, to try the new times on runs they were not made from.
 *
 * THE MACHINES ARE NOT ALIKE. GitHub's runners come in at least two speeds, and one step can take half as long again on
 * the slower. A few runs either side of a change measure which machine each got. The `logic` job runs the pure suites twice
 * on one machine, so the last line is a ratio, the second pass over all that came before it in the job, and that can be compared
 * while the first pass is run the same way: since scripts/pooled.js that one overlaps its suites too.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const median = xs => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const span = xs => ({ n: xs.length, median: Math.round(median(xs)), low: Math.min(...xs), high: Math.max(...xs) });
const secs = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 1000);

/* A job's name → the row it belongs to: its id, and the engine where one job runs in both. */
function rowOf(name) {
  const id = String(name).split(' — ')[0], engine = /^(public-browser|split-build)$/.test(id) && /\b(Chromium|WebKit)\b/.exec(name);
  return engine ? `${id}, ${engine[1]}` : id;
}

/* runs: [{ run_started_at, jobs }] → { whole, rows: [{ row, ran, waited }] }, longest first */
function summarise(runs) {
  const by = new Map(), whole = [];
  for (const run of runs) {
    const done = run.jobs.filter(j => j.conclusion === 'success');
    if (!done.length) continue;
    whole.push(Math.max(...done.map(j => secs(run.run_started_at, j.completed_at))));
    for (const j of done) {
      const row = rowOf(j.name);
      if (!by.has(row)) by.set(row, { ran: [], waited: [] });
      by.get(row).ran.push(secs(j.started_at, j.completed_at)); by.get(row).waited.push(Math.max(0, secs(j.created_at, j.started_at)));
    }
  }
  return { whole: whole.length ? span(whole) : null, rows: [...by].map(([row, t]) => ({ row, ran: span(t.ran), waited: span(t.waited) })).sort((a, b) => b.ran.median - a.ran.median || (a.row < b.row ? -1 : 1)) };
}

/* The second pass of the pure suites against the rest of its own job, in each run → [ratio] */
const passes = runs => runs.flatMap(r => r.jobs.filter(j => j.conclusion === 'success' && rowOf(j.name) === 'logic')).flatMap(j => {
  const second = (j.steps || []).find(s => /again in New York/.test(s.name));
  return second && second.conclusion === 'success' ? [secs(second.started_at, second.completed_at) / secs(j.started_at, second.started_at)] : [];
});

/* The shard workflow's text → { step name: suite }, by which a step that Actions timed is known for its suite. */
function stepSuites(yml) {
  const out = {};
  for (const m of yml.matchAll(/^ +name: (.+)\n +run: node tests\/verify-([a-z0-9-]+)\.js\b/gm)) out[m[1].trim().replace(/^(['"])(.*)\1$/, (_, q, t) => (q === "'" ? t.replace(/''/g, "'") : t))] = m[2];
  return out;
}

/* runs, 'synthetic-webkit' | 'synthetic-browser', stepSuites() → { suite: median seconds }, by name */
function timings(runs, row, suites) {
  const took = {};
  for (const j of runs.flatMap(r => r.jobs)) if (j.conclusion === 'success' && rowOf(j.name) === row)
    for (const s of j.steps || []) if (s.conclusion === 'success' && suites[s.name]) (took[suites[s.name]] = took[suites[s.name]] || []).push(secs(s.started_at, s.completed_at));
  return Object.fromEntries(Object.keys(took).sort().map(n => [n, Math.round(median(took[n]))]));
}

function table({ whole, rows }) {
  const cells = s => `${s.median} | ${s.low}–${s.high}`;
  return ['| Job | Samples | Run, median | Run, range | Queued, median | Queued, range |', '|---|---|---|---|---|---|',
    `| Whole run, start to last job | ${whole.n} | ${cells(whole)} | | |`, ...rows.map(r => `| \`${r.row}\` | ${r.ran.n} | ${cells(r.ran)} | ${cells(r.waited)} |`)].join('\n');
}

function main(args) {
  const opt = f => { const i = args.indexOf(f); return i < 0 ? null : args[i + 1]; };
  const want = +(opt('--runs') || 10), since = opt('--since'), before = opt('--before'), skip = +(opt('--skip') || 0);
  if (!(Number.isInteger(want) && want > 0) || !(Number.isInteger(skip) && skip >= 0) || (since && before) || [since, before].some(c => c && !/^[0-9a-f]{7,40}$/.test(c))) { console.error('usage: node scripts/ci-times.js [--runs N] [--since <commit> | --before <commit>] [--pulls] [--timings [--skip N]]'); return 2; }
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const repo = /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?\s*$/.exec(git('remote', 'get-url', 'origin'))[1];
  const api = route => JSON.parse(execFileSync('gh', ['api', `repos/${repo}/actions/${route}`], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  const mark = since || before;
  if (mark) git('cat-file', '-e', mark + '^{commit}');   // a commit this clone does not have is an error, not a "no"
  const has = sha => { if (!mark) return true; let there; try { git('merge-base', '--is-ancestor', mark, sha); there = true; } catch (e) { if (e.status !== 1) throw e; there = false; } return there === !!since; };
  /* A pull request's head may not be in this clone; one that is not cannot be placed on either side, and is left out. */
  const here = sha => { try { git('cat-file', '-e', sha + '^{commit}'); return true; } catch (_) { return false; } };
  const list = [...api('workflows/verify.yml/runs?branch=master&event=push&status=success&per_page=50').workflow_runs, ...(args.includes('--pulls') ? api('workflows/verify.yml/runs?event=pull_request&status=success&per_page=50').workflow_runs : [])]
    .filter(r => r.run_attempt === 1).sort((a, b) => (a.run_started_at < b.run_started_at ? 1 : -1));
  const runs = [];
  for (const r of list) {
    if (runs.length === want + skip) break;
    if (!here(r.head_sha) || !has(r.head_sha)) continue;
    r.jobs = api(`runs/${r.id}/jobs?per_page=100`).jobs;
    if (r.jobs.filter(j => rowOf(j.name) === 'synthetic-browser' && j.conclusion === 'success').length === 4) runs.push(r);
  }
  runs.splice(0, skip);
  if (!runs.length) { console.error('No green first-attempt run' + (since ? ' has ' + since : before ? ' is from before ' + before : '') + '. Nothing was measured.'); return 1; }
  if (args.includes('--timings')) {
    const at = f => path.join(__dirname, '..', f), suites = stepSuites(fs.readFileSync(at('.github/workflows/verify-browser-shard.yml'), 'utf8'));
    for (const [file, job] of [['scripts/webkit-ci-timings.json', 'synthetic-webkit'], ['scripts/chromium-ci-timings.json', 'synthetic-browser']]) {
      const seconds = timings(runs, job, suites);
      if (!Object.keys(seconds).length) { console.error(`No suite of ${job} was timed; ${file} is left as it was.`); return 1; }
      fs.writeFileSync(at(file), JSON.stringify({ job, source: 'Median elapsed suite step seconds from successful first-attempt public Verify runs with all four shards, by scripts/ci-times.js --timings.', runIds: runs.map(r => r.id).sort((a, b) => a - b), seconds }, null, 2) + '\n');
      console.log(`${file}: ${Object.keys(seconds).length} suites from ${runs.length} run(s)`);
    }
    return 0;
  }
  console.log(`${runs.length} run(s)${runs.length < want ? ` of the ${want} asked for` : ''}, newest first: ${runs.map(r => `${r.id} (${r.head_sha.slice(0, 7)}${r.event === 'pull_request' ? ', pull request' : ''})`).join(', ')}\n\n${table(summarise(runs))}`);
  const p = passes(runs).map(x => Math.round(x * 100) / 100);
  if (p.length) console.log(`\nThe pure suites' second pass, over the rest of its job: median ${Math.round(median(p) * 100) / 100}, range ${Math.min(...p)}–${Math.max(...p)}, ${p.length} run(s)`);
  return 0;
}

module.exports = { rowOf, summarise, table, passes, stepSuites, timings };
if (require.main === module) process.exit(main(process.argv.slice(2)));
