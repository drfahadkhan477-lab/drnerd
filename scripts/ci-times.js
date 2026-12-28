#!/usr/bin/env node
'use strict';
/*
 * How long CI takes on master, measured the way docs/BASELINE.md was.
 *
 *   node scripts/ci-times.js [--runs 10] [--since <commit> | --before <commit>]      a Markdown table, from the Actions API through gh
 *
 * The newest green push runs of verify.yml on master, first attempts only: a run that was re-run has two halves from two
 * times. --since keeps the runs whose commit has that one in its history, and --before those that do not: the runs on
 * either side of a change, which is how to ask what it did, since the suites grow from week to week and an old table would
 * charge their growth to it. Fewer runs than asked for are reported as what they are. Seconds: a job from its start to its end, its wait from its
 * creation to its start, a run from its start to its last job's end. Skipped jobs took no time and are left out.
 */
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

function table({ whole, rows }) {
  const cells = s => `${s.median} | ${s.low}–${s.high}`;
  return ['| Job | Samples | Run, median | Run, range | Queued, median | Queued, range |', '|---|---|---|---|---|---|',
    `| Whole run, start to last job | ${whole.n} | ${cells(whole)} | | |`, ...rows.map(r => `| \`${r.row}\` | ${r.ran.n} | ${cells(r.ran)} | ${cells(r.waited)} |`)].join('\n');
}

function main(args) {
  const opt = f => { const i = args.indexOf(f); return i < 0 ? null : args[i + 1]; };
  const want = +(opt('--runs') || 10), since = opt('--since'), before = opt('--before');
  if (!(Number.isInteger(want) && want > 0) || (since && before) || [since, before].some(c => c && !/^[0-9a-f]{7,40}$/.test(c))) { console.error('usage: node scripts/ci-times.js [--runs N] [--since <commit> | --before <commit>]'); return 2; }
  const git = (...a) => execFileSync('git', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const repo = /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?\s*$/.exec(git('remote', 'get-url', 'origin'))[1];
  const api = route => JSON.parse(execFileSync('gh', ['api', `repos/${repo}/actions/${route}`], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  const mark = since || before;
  if (mark) git('cat-file', '-e', mark + '^{commit}');   // a commit this clone does not have is an error, not a "no"
  const has = sha => { if (!mark) return true; let there; try { git('merge-base', '--is-ancestor', mark, sha); there = true; } catch (e) { if (e.status !== 1) throw e; there = false; } return there === !!since; };
  const runs = api('workflows/verify.yml/runs?branch=master&event=push&status=success&per_page=50').workflow_runs.filter(r => r.run_attempt === 1 && has(r.head_sha)).slice(0, want);
  if (!runs.length) { console.error('No green first-attempt push run on master' + (since ? ' has ' + since : before ? ' is from before ' + before : '') + '. Nothing was measured.'); return 1; }
  for (const r of runs) r.jobs = api(`runs/${r.id}/jobs?per_page=100`).jobs;
  console.log(`${runs.length} run(s)${runs.length < want ? ` of the ${want} asked for` : ''}, newest first: ${runs.map(r => `${r.id} (${r.head_sha.slice(0, 7)})`).join(', ')}\n\n${table(summarise(runs))}`);
  return 0;
}

module.exports = { rowOf, summarise, table };
if (require.main === module) process.exit(main(process.argv.slice(2)));
