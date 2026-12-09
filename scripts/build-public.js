#!/usr/bin/env node
/*
 * The public app (docs/PUBLIC-APP.md): Systole for anyone, built with no
 * private export and nothing of the owner's.
 *
 *   npm run build:public            → build/public/dist, ready for a public host
 *
 * Every step writes under build/public/ and nowhere else, so on the owner's
 * laptop it cannot replace content/, dist/, build/systole.html or source/'s
 * package, which hold the private build:
 *
 *   1. scripts/synthetic-export.js   an invented bank, only to satisfy the
 *                                    build's inputs (the app's code is built
 *                                    around a bank; none of it ships)
 *   2. scripts/assemble-app.js       the single-file app from that bank
 *   3. scripts/extract-content.js    its content, into build/public/content
 *   4. scripts/build-pwa.js --no-content --public
 *                                    the code-only app, with no Worker, the
 *                                    header policy as _headers, and
 *                                    window.SYSTOLE_PUBLIC for the app
 *
 * Then it reads back what it wrote and refuses the build if any of it is not
 * the public build: a bank or figures in the upload, a _worker.js, no
 * _headers, or a flag that did not reach the app or the loader. A refusal
 * exits 1 and says which.
 *
 * The invented bank is packed beside dist as public-sample-content.zip:
 * placeholder text, licensed to nobody, that a store reviewer or a tester can
 * import to see the app working. It is not medical content.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'build', 'public');
const SRC = path.join(OUT, 'export');
const SHELL = path.join(OUT, 'systole.html');
const CONTENT = path.join(OUT, 'content');
const DIST = path.join(OUT, 'dist');
const SAMPLE = path.join(OUT, 'public-sample-content.zip');

const run = (script, args) => {
  console.log(`\n▸ node ${script} ${args.map(a => path.isAbsolute(a) ? path.relative(ROOT, a) : a).join(' ')}`);
  execFileSync(process.execPath, [path.join(ROOT, script), ...args], { cwd: ROOT, stdio: 'inherit' });
};

function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(SRC, { recursive: true });
  run('scripts/synthetic-export.js', [path.join(SRC, 'export.html')]);
  run('scripts/assemble-app.js', [path.join(SRC, 'export.html'), '--refs', path.join(SRC, 'refs'),
    '--ref-images', path.join(SRC, 'refs-images'), '--out', SHELL]);
  run('scripts/extract-content.js', [SHELL, CONTENT]);
  run('scripts/build-pwa.js', [SHELL, '--no-content', '--public', '--content', CONTENT, '--out', DIST, '--package', SAMPLE]);

  const problems = publicProblems(DIST);
  if (problems.length) {
    console.error('\nbuild-public: this is not a public build, and nothing in build/public/dist is safe to deploy:');
    for (const p of problems) console.error('  · ' + p);
    process.exit(1);
  }
  console.log('\n✓ public build: build/public/dist (no bank, no figures, no Worker; Apex takes a key typed on the device)');
  console.log('  sample package for testers: ' + path.relative(ROOT, SAMPLE) + ' (invented placeholder questions)');
}

/* What makes a folder the public build, as problems; none means it is. Exported for tests/verify-public-pure.js. */
function publicProblems(dist) {
  const out = [];
  const has = rel => fs.existsSync(path.join(dist, rel));
  const read = rel => has(rel) ? fs.readFileSync(path.join(dist, rel), 'utf8') : '';
  if (!has('index.html') || !has('app.js')) out.push('index.html or app.js is missing');
  if (has('_worker.js')) out.push('_worker.js ships: the public build has no relay and must not carry the owner\'s Worker');
  if (!/Content-Security-Policy:/.test(read('_headers'))) out.push('_headers is missing or carries no Content-Security-Policy');
  for (const rel of ['content/questions.json', 'content/manifest.json', 'content/figures', 'content/refs-seed.json', 'content/refs-images'])
    if (has(rel)) out.push(rel + ' ships: the public build carries no bank, figures or notes');
  if (!/window\.SYSTOLE_PUBLIC=true;/.test(read('app.js'))) out.push('app.js does not set window.SYSTOLE_PUBLIC, so Apex would look for a relay');
  if (!/var PUBLIC_BUILD = true;/.test(read('index.html'))) out.push('the loader is not the public one (PUBLIC_BUILD is not true)');
  if (!/var NO_CONTENT = true;/.test(read('index.html'))) out.push('the loader is not code-only (NO_CONTENT is not true)');
  return out;
}
module.exports = { publicProblems };
if (require.main === module) main();
