#!/usr/bin/env node
/*
 * The public build (docs/PUBLIC-APP.md): scripts/build-public.js and the
 * --public, --content and --out options of scripts/build-pwa.js.
 *
 *   node tests/verify-public-pure.js
 *
 * Pure Node, in a scratch folder of its own; it builds nothing. What is
 * measured, rather than assumed:
 *   - publicProblems() passes a folder shaped as the public build, and names
 *     each way one is not: a missing page or app, a _worker.js, no _headers or
 *     one with no policy, a bank, manifest, figures or notes in content/, and
 *     an app or loader without the public flag or the code-only one;
 *   - build-pwa.js refuses --public without --no-content, --content and --out,
 *     before it reads or writes anything, so a public build cannot read the
 *     private content/ or replace the private dist/;
 *   - and refuses an --out that is the checkout, outside it, or one of its
 *     sources, since the output folder is emptied first.
 *
 * The flag's effect on Apex is held by verify-apexwire-pure (noRelay, hosted)
 * and verify-apexsetup-pure (the panel's markup and its buttons).
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { publicProblems } = require('../scripts/build-public.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'systole-public-'));

/* A folder shaped as the public build, with one thing changed by `change`. */
function folder(name, change = () => {}) {
  const d = path.join(TMP, name);
  fs.mkdirSync(path.join(d, 'content', 'splash-heart'), { recursive: true });
  fs.writeFileSync(path.join(d, 'index.html'), '<script>var NO_CONTENT = true;\n  var PUBLIC_BUILD = true;</script>');
  fs.writeFileSync(path.join(d, 'app.js'), "window.HEART_SCAN_BASE='heart-scan/';\nwindow.SYSTOLE_PUBLIC=true;\n");
  fs.writeFileSync(path.join(d, '_headers'), "/*\n  Content-Security-Policy: default-src 'self'\n");
  change(d);
  return publicProblems(d);
}
const put = (rel, body = 'x') => d => { fs.mkdirSync(path.dirname(path.join(d, rel)), { recursive: true }); fs.writeFileSync(path.join(d, rel), body); };
const says = (problems, re) => problems.length === 1 && re.test(problems[0]);

head('a folder is the public build, or says why not');
{
  const good = folder('good');
  ok('the public build\'s shape has no problems', good.length === 0, good.join('; ') || 'none');
  const r = {
    page: folder('nopage', d => fs.rmSync(path.join(d, 'index.html'))),
    worker: folder('worker', put('_worker.js', 'export default {}')),
    headers: folder('noheaders', d => fs.rmSync(path.join(d, '_headers'))),
    policy: folder('nopolicy', put('_headers', '/*\n  Referrer-Policy: no-referrer\n')),
  };
  ok('a missing page is named', r.page.some(p => /index\.html or app\.js is missing/.test(p)), r.page.join('; '));
  ok('a _worker.js is named: the owner\'s relay must not ship', says(r.worker, /^_worker\.js ships/), r.worker.join('; '));
  ok('no _headers, or one with no policy, is named', says(r.headers, /^_headers is missing/) && says(r.policy, /^_headers is missing/), [...r.headers, ...r.policy].join('; '));
  for (const rel of ['content/questions.json', 'content/manifest.json', 'content/figures/q1-0.webp', 'content/refs-seed.json', 'content/refs-images/hf.json']) {
    const p = folder('bank-' + rel.replace(/\W/g, '_'), put(rel));
    ok(`${rel} in the upload is named`, says(p, /ships: the public build carries no bank, figures or notes/), p.join('; '));
  }
  const noFlag = folder('noflag', put('app.js', "window.HEART_SCAN_BASE='heart-scan/';\n"));
  ok('an app without window.SYSTOLE_PUBLIC is named: Apex would look for a relay', says(noFlag, /SYSTOLE_PUBLIC/), noFlag.join('; '));
  const owner = folder('ownerloader', put('index.html', '<script>var NO_CONTENT = true;\n  var PUBLIC_BUILD = false;</script>'));
  ok('the owner\'s loader is named', says(owner, /PUBLIC_BUILD is not true/), owner.join('; '));
  const full = folder('fullloader', put('index.html', '<script>var NO_CONTENT = false;\n  var PUBLIC_BUILD = true;</script>'));
  ok('a loader that fetches a bank is named', says(full, /NO_CONTENT is not true/), full.join('; '));
}

head('build-pwa.js keeps a public build away from the private one');
{
  const pwa = (...args) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-pwa.js'), path.join(TMP, 'none.html'), ...args], { cwd: ROOT, encoding: 'utf8' });
  const needs = /--public needs --no-content, --content <dir> and --out <dir>/;
  const cases = [
    ['--public alone', ['--public']],
    ['--public without --no-content', ['--public', '--content', TMP, '--out', 'build/x']],
    ['--public without --content', ['--public', '--no-content', '--out', 'build/x']],
    ['--public without --out', ['--public', '--no-content', '--content', TMP]],
  ];
  for (const [label, args] of cases) {
    const r = pwa(...args);
    ok(`${label} is refused before anything is read`, r.status === 1 && needs.test(r.stderr), (r.stderr || '').split('\n')[0]);
  }
  for (const out of ['.', '..', 'src', 'docs/x', 'content', 'source/out', '.git', os.tmpdir()]) {
    const r = pwa('--out', out);
    ok(`--out ${out} is refused: it would be emptied`, r.status === 1 && /refusing to empty/.test(r.stderr), (r.stderr || '').split('\n')[0]);
  }
  /* Its own empty --content, so the stop is the same on a checkout with content/ (the owner's laptop) and without. */
  const empty = path.join(TMP, 'empty-content'); fs.mkdirSync(empty);
  const fine = pwa('--content', empty, '--out', 'build/public-test-never-made');
  ok('and a build folder in the checkout is not refused for its place (it stops later, for want of a bank)',
     !/refusing to empty|--public needs/.test(fine.stderr) && /questions\.json is missing/.test(fine.stderr), (fine.stderr || '').split('\n')[0]);
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
