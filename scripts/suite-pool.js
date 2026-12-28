#!/usr/bin/env node
'use strict';
/*
 * Several suites at once, each still a process of its own.   scripts/test-public.js --pure --jobs N
 *
 *   poolSync({ root, names, jobs, env, limitMs, seconds }) → { <name>: a spawnSync-shaped result, with ms }
 *
 * test-public.js is synchronous from end to end, and its callers and tests rely on that, so the overlap happens in one child
 * process: this file, run as a script. It is given the work as JSON on stdin and leaves the results in a file, and
 * says each suite on stderr as it ends. What a result means (a pass, an exit code, a kill, a time limit) is decided by
 * test-public.js, from the same fields it reads when it runs a suite itself.
 *
 * seconds: how long each took before, a hint for starting the long ones first, and those it does not name before
 * them; a wrong one costs time and nothing else.
 * No pure suite needs the machine to itself: four full runs with three or four at once agreed with the runs one at a time
 * (December 2026). One that does has a fault to fix, a fixed port or a shared folder, before it has a list to be put on.
 *
 * A NAME WITH NO RESULT IS A FAILURE. If this process dies half way, the suites it never reported are not in the file, and
 * poolSync gives each a status of null with the reason: a suite nobody ran cannot come back as one that passed.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { watch, fmtMin } = require('./suitetime.js');

const MAX = 64 * 1048576;   // as test-public.js allows one suite

function one(name, { root, env, limitMs }) {
  return new Promise(resolve => {
    const t = Date.now(), out = [], err = [];
    let size = 0, timedOut = false, failure = null;
    const child = spawn(process.execPath, [path.join(root, 'tests', name + '.js')], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const keep = to => d => { size += d.length; if (size <= MAX) to.push(d); else if (!failure) { failure = 'it printed more than a suite may'; child.kill('SIGKILL'); } };
    child.stdout.on('data', keep(out)); child.stderr.on('data', keep(err));
    const unwatch = watch(child, limitMs, () => { timedOut = true; });
    child.on('error', e => { failure = failure || e.message; });
    child.on('close', (status, signal) => {
      unwatch();
      const ms = Date.now() - t;
      resolve({ status: timedOut || failure ? null : status, signal, timedOut, ms, stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8') + (timedOut ? `\nError: ${name} stopped by test-public.js after ${fmtMin(ms)} (its limit: ${fmtMin(limitMs)})\n` : '') + (failure ? `\nError: ${failure}\n` : '') });
    });
  });
}

async function pool(work, say) {
  const { names, jobs, seconds } = work, results = {};
  const weight = n => (typeof seconds[n] === 'number' ? seconds[n] : 1e9);   // never timed: it may be the longest there is
  const long = (a, b) => weight(b) - weight(a) || (a < b ? -1 : 1);
  const together = names.slice().sort(long);
  const run = async name => { results[name] = await one(name, work); say(name, results[name]); };
  await Promise.all(Array.from({ length: Math.min(jobs, together.length) }, async () => { while (together.length) await run(together.shift()); }));
  return results;
}

function poolSync(work) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suite-pool-')), file = path.join(dir, 'results.json');
  try {
    const r = spawnSync(process.execPath, [__filename, file], { input: JSON.stringify(work), stdio: ['pipe', 'ignore', 'inherit'] });
    let got = {};
    try { got = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { /* each name below says it was not run */ }
    return Object.fromEntries(work.names.map(n => [n, got[n] || { status: null, signal: null, timedOut: false, ms: 0, stdout: '',
      stderr: `Error: it was not run: the pool ended first (${r.signal || 'exit ' + r.status})` }]));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

module.exports = { poolSync };
if (require.main === module) {
  const work = JSON.parse(fs.readFileSync(0, 'utf8'));
  let done = 0;
  pool(work, (name, r) => console.error(`  ${String(++done).padStart(4)}/${work.names.length}  ${r.status === 0 ? '    ' : 'FAIL'}  ${name}  ${(r.ms / 1000).toFixed(1)}s`))
    .then(results => fs.writeFileSync(process.argv[2], JSON.stringify(results)))
    .catch(e => { console.error(e); process.exit(1); });
}
