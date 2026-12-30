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
 * _headers, missing legal files, a legal page still carrying the owner's
 * placeholder, an icon the manifest or the iOS link names that is not on disk, a
 * model that is not the bundled heart's, or a flag that did not reach the app or
 * the loader. A refusal exits 1 and says which.
 *
 * Nothing of the laptop's environment steers it: SYSTOLE_HERO_GLB (a model from
 * source/ for the owner's build) is dropped before any step runs, so the public
 * build carries the bundled heart or none. --allow-placeholders builds for a
 * look on the laptop (docs/PUBLIC-APP.md) and is never what is deployed.
 *
 * The invented bank is packed beside dist as public-sample-content.zip:
 * placeholder text, licensed to nobody, that a store reviewer or a tester can
 * import to see the app working. It is not medical content.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { createHash, randomUUID } = require('node:crypto');
const { execFileSync, spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'build', 'public');
/* The environment a step of the public build runs in: the laptop's, less what chooses the owner's model. */
const publicEnv = env => {
  const e = { ...env };
  delete e.SYSTOLE_HERO_GLB;
  return e;
};
const run = (script, args) => {
  console.log(`\n▸ node ${script} ${args.map(a => path.isAbsolute(a) ? path.relative(ROOT, a) : a).join(' ')}`);
  execFileSync(process.execPath, [path.join(ROOT, script), ...args], { cwd: ROOT, stdio: 'inherit', env: publicEnv(process.env) });
};

// Edit only the assembled public copy, before content digests and script hashes.
function publicShell(html, byline) {
  function replaceOnce(anchor, replacement) {
    if (!html.includes(anchor) || html.indexOf(anchor) !== html.lastIndexOf(anchor))
      throw new Error('build-public: expected one ' + anchor);
    html = html.replace(anchor, () => replacement);
  }
  /* The links to the legal pages are the Settings sheet's own (src/app/settings.js), drawn only where SYSTOLE_PUBLIC is set:
     its module leaves app.js whole, so nothing here may edit it. */
  if (byline === 'hide')
    replaceOnce('© 2026 Dr Fahad Khan<span class="nav-cred"> · FCPS Cardiology</span>', '');
  return html;
}

function buildPublic(out, args) {
  if (args.length && (args.length !== 2 || args[0] !== '--byline' || !['keep', 'hide'].includes(args[1])))
    throw new Error('usage: node scripts/build-public.js [--byline keep|hide]');
  const byline = args[1] || 'keep';
  const SRC = path.join(out, 'export');
  const SHELL = path.join(out, 'systole.html');
  const CONTENT = path.join(out, 'content');
  const DIST = path.join(out, 'dist');
  const SAMPLE = path.join(out, 'public-sample-content.zip');
  // Only the CLI owns build/public. Tests supply a fresh directory.
  if (out === OUT) fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(SRC, { recursive: true });
  run('scripts/synthetic-export.js', [path.join(SRC, 'export.html')]);
  run('scripts/assemble-app.js', [path.join(SRC, 'export.html'), '--refs', path.join(SRC, 'refs'),
    '--ref-images', path.join(SRC, 'refs-images'), '--out', SHELL]);
  const original = fs.readFileSync(SHELL, 'utf8');
  fs.writeFileSync(SHELL, publicShell(original, byline));
  run('scripts/extract-content.js', [SHELL, CONTENT]);
  const split = spawnSync(process.execPath, [path.join(ROOT, 'scripts/build-pwa.js'), SHELL, '--no-content',
    '--public', '--content', CONTENT, '--out', DIST, '--package', SAMPLE, '--public-inventory'],
    { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit', 'pipe'], env: publicEnv(process.env) });
  if (split.error || split.status !== 0) throw split.error || new Error('Public split build failed.');
  const { files, models } = JSON.parse(split.output[3]);

  fs.cpSync(path.join(ROOT, 'app', 'legal'), path.join(DIST, 'legal'), { recursive: true });
  require('./assetlinks').writeAssetLinks(DIST);
  files.push('legal/privacy.html', 'legal/terms.html', 'legal/disclaimer.html', 'legal/legal.css');
  if (process.env.SYSTOLE_ANDROID_SHA256 !== undefined) files.push('.well-known/assetlinks.json');
  // A missing or linked file must fail before we read it to seal the build.
  const intended = { ...Object.fromEntries(files.map(rel => [rel, null])), ...models };
  const sealed = inventory(DIST, intended);
  if (!sealed) throw new Error('Public inventory mismatch. Check the declared assets and generated icons.');
  // Rebuilding an existing test target must replace the previous inventory without following links.
  const temporary = path.join(out, 'public-inventory-' + randomUUID() + '.tmp');
  fs.writeFileSync(temporary, JSON.stringify(sealed, null, 2) + '\n', { flag: 'wx' });
  fs.renameSync(temporary, path.join(out, 'public-inventory.json'));
  return original;
}

// A null digest is permitted only while sealing declared paths in a fresh build.
// Reject links and unexpected directories before reading any file in the tree.
function inventory(dist, expected) {
  const dirs = new Set(['']);
  for (const rel of Object.keys(expected)) {
    for (let dir = path.posix.dirname(rel); dir !== '.'; dir = path.posix.dirname(dir)) {
      if (dir === '/' || dir === '..') return null;
      dirs.add(dir);
    }
  }
  const found = [];
  function visit(rel) {
    const file = path.join(dist, rel);
    const stat = fs.lstatSync(file);
    if (stat.isDirectory())
      return dirs.has(rel) && fs.readdirSync(file).every(name => visit(rel ? rel + '/' + name : name));
    if (!stat.isFile() || stat.nlink !== 1 || !Object.hasOwn(expected, rel)) return false;
    found.push(rel);
    return true;
  }
  if (!visit('') || found.length !== Object.keys(expected).length) return null;
  const result = {};
  for (const rel of found.sort()) {
    const digest = createHash('sha256').update(fs.readFileSync(path.join(dist, rel))).digest('hex');
    if (expected[rel] !== null && expected[rel] !== digest) return null;
    result[rel] = digest;
  }
  return result;
}

function publicTarget(project, directory, approved) {
  return !!approved && project === approved && project !== 'systole' && /^[a-z0-9][a-z0-9-]*$/.test(project) &&
    !!directory && path.resolve(directory) === path.join(OUT, 'dist');
}

function verifyOutput(dist, options) {
  const problems = publicProblems(dist, { ...options, requireInventory: true });
  if (problems.length) {
    console.error('\nbuild-public: this is not a public build, and nothing in the output is safe to deploy:');
    for (const p of problems) console.error('  · ' + p);
    process.exit(1);
  }
}

/* What makes a folder the public build, as problems; none means it is. Exported for tests/verify-public-pure.js.
   Local previews can keep the contact placeholder. All release builds need a contact email. */
function publicProblems(dist, { allowPlaceholders = false, requireInventory = false } = {}) {
  const out = [];
  const seal = path.join(path.dirname(dist), 'public-inventory.json');
  const error = 'Public inventory missing or changed. Rebuild before release.';
  try {
    const stat = fs.lstatSync(seal, { throwIfNoEntry: false });
    if (stat) {
      if (!stat.isFile() || stat.nlink !== 1) return [error];
      const expected = JSON.parse(fs.readFileSync(seal, 'utf8'));
      if (!expected || typeof expected !== 'object' || Array.isArray(expected) ||
          !Object.values(expected).every(hash => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash)) ||
          !inventory(dist, expected)) return [error];
    } else if (requireInventory) out.push(error);
  } catch (_) { return [error]; }
  const has = rel => fs.existsSync(path.join(dist, rel));
  const read = rel => has(rel) ? fs.readFileSync(path.join(dist, rel), 'utf8') : '';
  if (!has('index.html') || !has('app.js')) out.push('index.html or app.js is missing');
  for (const name of ['privacy.html', 'terms.html', 'disclaimer.html', 'legal.css']) {
    const rel = 'legal/' + name;
    if (!fs.statSync(path.join(dist, rel), { throwIfNoEntry: false })?.isFile()) out.push(rel + ' is missing');
  }
  for (const name of ['privacy.html', 'terms.html', 'disclaimer.html']) {
    const page = read('legal/' + name);
    const left = page.match(/\[owner to [^\]\n]*\]/i);
    if (left) {
      if (!allowPlaceholders) out.push('legal/' + name + ' still reads "' + left[0] + '": the owner fills it in app/legal/ before a public deploy');
    } else if (!/<p>Contact\s+[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+<\/p>/i.test(page)) {
      out.push('legal/' + name + ' needs a contact email');
    }
  }
  /* build-pwa.js treats icons as optional (a failed drawing only logs), so the manifest and the iOS link can name
     files that are not there. A public host serves a 404 for each, and a TWA built from the manifest has no icon. */
  let manifest = null;
  try { manifest = JSON.parse(read('manifest.webmanifest')); } catch (_) { /* named below */ }
  if (!manifest || !Array.isArray(manifest.icons) || !manifest.icons.length) out.push('manifest.webmanifest is missing, unreadable or lists no icons');
  else for (const icon of manifest.icons)
    if (typeof icon.src !== 'string' || !fs.statSync(path.join(dist, icon.src), { throwIfNoEntry: false })?.isFile())
      out.push('the manifest names the icon ' + icon.src + ', which is not in the build (node scripts/make-icons.js draws them)');
  const touch = read('index.html').match(/<link rel="apple-touch-icon" href="([^"]+)"/);
  if (!touch) out.push('index.html has no apple-touch-icon link');
  else if (!fs.statSync(path.join(dist, touch[1]), { throwIfNoEntry: false })?.isFile())
    out.push('the iOS icon ' + touch[1] + ' is not in the build');
  /* The two models of the bundled heart are content/medical-heart-<hash>.glb (hero and inspect). A third, or one
     anywhere else, is a model the build was handed from outside it. */
  const glbs = [];
  (function walk(rel) {
    for (const e of fs.readdirSync(path.join(dist, rel), { withFileTypes: true })) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(r); else if (/\.glb$/i.test(e.name)) glbs.push(r);
    }
  })('');
  const strays = glbs.filter(r => !/^content\/medical-heart-[0-9a-f]{12}\.glb$/.test(r));
  if (strays.length || glbs.length > 2)
    out.push('a model ships that is not the bundled heart\'s two levels: ' + (strays.length ? strays : glbs).join(', '));
  if (has('_worker.js')) out.push('_worker.js ships: the public build has no relay and must not carry the owner\'s Worker');
  if (!/Content-Security-Policy:/.test(read('_headers'))) out.push('_headers is missing or carries no Content-Security-Policy');
  for (const rel of ['content/questions.json', 'content/manifest.json', 'content/figures', 'content/refs-seed.json', 'content/refs-images'])
    if (has(rel)) out.push(rel + ' ships: the public build carries no bank, figures or notes');
  if (!/window\.SYSTOLE_PUBLIC=true;/.test(read('app.js'))) out.push('app.js does not set window.SYSTOLE_PUBLIC, so Apex would look for a relay');
  if (!/var PUBLIC_BUILD = true;/.test(read('index.html'))) out.push('the loader is not the public one (PUBLIC_BUILD is not true)');
  if (!/var NO_CONTENT = true;/.test(read('index.html'))) out.push('the loader is not code-only (NO_CONTENT is not true)');
  return out;
}
module.exports = { publicTarget, publicProblems, buildPublic, verifyOutput, publicEnv };
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args[0] === '--check-target') {
    if (args.length !== 3 || !publicTarget(args[1], args[2], process.env.SYSTOLE_PUBLIC_PROJECT) ||
        !fs.existsSync(args[2]) || fs.realpathSync(args[2]) !== path.join(fs.realpathSync(ROOT), 'build', 'public', 'dist')) {
      console.error('Public project or upload folder does not match the approved target.');
      process.exit(1);
    }
    verifyOutput(path.resolve(args[2]));
    console.log('Public target and inventory match. No upload performed.');
    return;
  }
  const allowPlaceholders = args.includes('--allow-placeholders');
  buildPublic(OUT, args.filter(a => a !== '--allow-placeholders'));
  verifyOutput(path.join(OUT, 'dist'), { allowPlaceholders });
  if (allowPlaceholders) console.log('\n! built with --allow-placeholders: the legal pages may still ask the owner for a contact address. Look at it; do not deploy it.');
  console.log('\n✓ public build: build/public/dist (no bank, no figures, no Worker; Apex takes a key typed on the device)');
  console.log('  sample package for testers: build/public/public-sample-content.zip (invented placeholder questions)');
}
