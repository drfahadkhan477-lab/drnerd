#!/usr/bin/env node
/*
 * Is this machine ready to work on Systole?   npm run doctor
 *                                             node scripts/doctor.js --json
 *
 * One command that answers the questions a fresh clone, a Codespace or a
 * returning laptop otherwise answers one failure at a time: is Node new
 * enough, are the test tools and browsers installed, are the git hooks on,
 * and is the licensed export here — which only the private commands need.
 * Each line says what is wrong and the command that fixes it.
 *
 * The default assembly and some pure suites bake the mechanical heart in
 * headless Chromium. WebKit and the full Chromium path are separate checks
 * for browser suites. Only private commands need the export.
 *
 * A BROWSER THAT IS THERE IS NOT A BROWSER THAT STARTS, so both are started,
 * and one that does not start is told apart three ways, since each has its own
 * fix: the binary is missing, a system library it needs is (ldd names it, on
 * Linux), or both are there and it still fails. Playwright's own message is
 * never printed: it carries paths and the whole launch log.
 *
 * --json prints one object and nothing else, with the same exit code:
 *   { ok, requiredFailed, warned, probes: [{ name, level, ok, detail, fix }] }
 * where requiredFailed and warned are counts. A probe that could not be made
 * is ok: false and says "not measured".
 *
 * NOTHING LICENSED IS PRINTED. The export is counted, never named: a file
 * name can carry the bank's title. Same rule as every report here.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const net = require('net');
const { execFileSync, spawnSync } = require('child_process');
const { createHash } = require('crypto');

const assembly = require('./assembly-browser');
const ROOT = path.join(__dirname, '..');

const run = (cmd, args, cwd) => {
  try { return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32' }).trim(); }
  catch (_) { return null; }
};

/* Each probe is replaceable, so tests/verify-devtools-pure.js can drive
   every verdict without changing the machine it runs on. */
const PROBES = {
  nodeVersion: () => process.versions.node,
  npmVersion: root => run('npm', ['--version'], root),
  git: root => run('git', ['--version'], root),
  gitDirty: root => { const s = run('git', ['status', '--porcelain'], root); return s === null ? null : s.length > 0; },
  hooksPath: root => run('git', ['config', 'core.hooksPath'], root),
  playwright: assembly.localPlaywright,
  exists: p => fs.existsSync(p),
  portFree: port => new Promise(res => {
    const s = net.createServer();
    s.once('error', () => res(false));
    s.once('listening', () => s.close(() => res(true)));
    s.listen(port, '127.0.0.1');
  }),
  env: k => process.env[k],
  platform: () => process.platform,
  arch: () => process.arch,
  uid: () => (process.getuid ? process.getuid() : null),
  osRelease: () => { try { return fs.readFileSync('/etc/os-release', 'utf8'); } catch (_) { return ''; } },
  /* What ldd says of one file, with the browser's own folders searched as its launcher does; null where there is no ldd. */
  ldd: (file, dirs) => {
    const r = spawnSync('ldd', [file], { encoding: 'utf8', timeout: 10000, env: { ...process.env, LD_LIBRARY_PATH: dirs.join(':') } });
    return r.error ? null : (r.stdout || '') + (r.stderr || '');
  },
  readdir: d => { try { return fs.readdirSync(d); } catch (_) { return []; } },
};

/* The libraries ldd could not find: glibc's wording, then musl's. */
const missingFrom = out => [...String(out).matchAll(/^\s*(\S+) => not found|Error loading shared library ([^\s:]+):/gm)].map(m => m[1] || m[2]);

/* The programs and libraries of one installed browser: everything ELF under the folder Playwright unpacked it into. */
function elfFiles(dir, depth = 5) {
  const out = [];
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return out; }
  for (const e of entries) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth > 0) out.push(...elfFiles(f, depth - 1)); continue; }
    if (!e.isFile()) continue;
    let fd = null;
    try {
      fd = fs.openSync(f, 'r');
      const magic = Buffer.alloc(4);
      if (fs.readSync(fd, magic, 0, 4, 0) === 4 && magic.toString('latin1') === '\x7fELF') out.push(f);
    } catch (_) { /* unreadable: the launch has already failed, and this only explains it */ }
    finally { if (fd !== null) fs.closeSync(fd); }
  }
  return out;
}

/* The folder Playwright unpacked a browser into: <browsers>/<name>-<revision>. A headless Chromium starts from the
   headless shell's folder, not the one executablePath() names, so where the shell is there it is the one looked in. */
function browserDir(engine, exe) {
  const parts = String(exe || '').split(/[\\/]/);
  const i = parts.findIndex(x => new RegExp('^' + engine + '-\\d+$').test(x));
  if (i < 0) return null;
  const own = parts.slice(0, i + 1).join(path.sep);
  const shell = own.replace(/chromium-(\d+)$/, 'chromium_headless_shell-$1');
  return fs.existsSync(shell) ? shell : own;
}

/* Why a launch failed → { kind: 'binary' | 'libraries' | 'launch', detail, fix } */
function whyNot(engine, exe, error, p) {
  const text = String((error && error.message) || '');
  if (/Executable doesn't exist/i.test(text) || (!exe || !p.exists(exe)) && /ENOENT/.test(text))
    return { kind: 'binary', detail: 'launch failed: binary missing', fix: `npx playwright install ${engine}` };
  let unchecked = '';
  if (p.platform() === 'linux') {
    const dir = browserDir(engine, exe), files = dir ? elfFiles(dir) : [];
    const dirs = [...new Set(files.map(f => path.dirname(f)))];
    const said = files.map(f => p.ldd(f, dirs));
    const libs = [...new Set(said.flatMap(missingFrom))].sort();
    if (libs.length || /missing dependencies|error while loading shared libraries/i.test(text))
      return { kind: 'libraries', detail: 'launch failed: missing OS shared libraries: ' + (libs.join(', ') || 'Playwright reports some, and ldd names none'),
               fix: `npx playwright install-deps ${engine} (needs root)` };
    if (!files.length || said.includes(null)) unchecked = '; its libraries could not be checked';
  }
  return { kind: 'launch', detail: 'launch failed: the binary is there and does not start (damaged download, or a sandbox)' + unchecked,
           fix: `npx playwright install ${engine} --force` };
}

/* The key any cache of Playwright's browsers must use (AGENTS.md, "Test and artifact contract"), or null when a part of it
   cannot be read: a key with a part missing would match what it should not. The OS carries its release, because
   Playwright's WebKit is built for each one. */
function browserCacheKey(root, p) {
  try {
    const lock = createHash('sha256').update(fs.readFileSync(path.join(root, 'package-lock.json'))).digest('hex').slice(0, 16);
    const core = path.join(root, 'node_modules', 'playwright-core');
    const version = JSON.parse(fs.readFileSync(path.join(core, 'package.json'), 'utf8')).version;
    const list = JSON.parse(fs.readFileSync(path.join(core, 'browsers.json'), 'utf8')).browsers;
    const revision = n => list.find(b => b.name === n).revision;
    const field = k => ((p.osRelease().match(new RegExp('^' + k + '="?([^"\\n]*)', 'm')) || [])[1] || '');
    const os = p.platform() === 'linux' ? 'linux-' + (field('ID') + field('VERSION_ID') || 'unknown') : p.platform();
    if (!version) return null;
    return `playwright-${version}-${os}-${p.arch()}-chromium${revision('chromium')}-webkit${revision('webkit')}-lock${lock}`;
  } catch (_) { return null; }
}

/* → [{ name, level: 'required'|'warn'|'info', ok, detail, fix }] */
async function diagnose(opts) {
  const o = opts || {};
  const root = o.root || ROOT;
  const p = Object.assign({}, PROBES, o.probes || {});
  const out = [];
  const add = (name, level, ok, detail, fix) => out.push({ name, level, ok: !!ok, detail: detail || '', fix: fix || '' });

  let engines = '>=22';
  try { engines = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).engines.node || engines; } catch (_) {}
  const need = +((engines.match(/(\d+)/) || [])[1] || 22);
  const have = String(p.nodeVersion() || '0');
  add('Node', 'required', +have.split('.')[0] >= need, `${have} (package.json wants ${engines})`,
      `install Node ${need} or newer (.node-version says which)`);

  const npm = p.npmVersion(root);
  add('npm', 'required', !!npm, npm || 'not found', 'npm comes with Node: reinstall Node');

  const git = p.git(root);
  add('git', 'required', !!git, git || 'not found', 'install git');
  if (git) {
    const dirty = p.gitDirty(root);
    add('working tree', 'info', dirty === false, dirty === null ? 'not a git checkout' : (dirty ? 'has uncommitted changes' : 'clean'), '');
    const hooks = p.hooksPath(root);
    add('leak-guard hook', 'warn', hooks === '.githooks', hooks ? `core.hooksPath is ${hooks}` : 'not on', 'npm run hooks');
  }

  const pw = p.playwright(root);
  const exeOf = engine => { try { return (pw && pw[engine] && pw[engine].executablePath()) || null; } catch (_) { return null; } };
  add('local Playwright and core', 'required', !!pw, pw ? 'pinned' : 'missing or wrong version', 'npm ci');
  if (pw) {
    const error = await assembly.launchError(pw, 'chromium');
    const why = error && whyNot('chromium', exeOf('chromium'), error, p);
    add('chromium for assembly and test:pure', 'required', !error, why ? why.detail : 'launched', why ? why.fix : '');
  }
  for (const engine of ['chromium', 'webkit']) {
    const exe = exeOf(engine);
    const there = !!exe && p.exists(exe);
    add(`${engine} for the browser suites`, 'warn', there, there ? 'installed' : (pw ? 'not installed' : 'needs the test tools first'),
        `npx playwright install ${engine}`);
    if (engine !== 'webkit') continue;
    /* Not installed is already a warning, so this line is not a second one. */
    if (!there) { add('webkit starts', 'info', false, 'not measured: WebKit is not installed', ''); continue; }
    const error = await assembly.launchError(pw, 'webkit');
    const why = error && whyNot('webkit', exe, error, p);
    add('webkit starts', 'warn', !error, why ? why.detail : 'launched', why ? why.fix : '');
  }
  const key = browserCacheKey(root, p);
  add('browser cache key', 'info', !!key, key || 'not measured: needs package-lock.json and the test tools', key ? '' : 'npm ci');
  if (p.platform() === 'linux') {
    const skips = /^(1|true)$/i.test(p.env('PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS') || '');
    if (skips) add('host library check', 'info', true, 'off (PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS): a missing library shows as a failed launch', '');
    else if (p.uid() !== 0) add('host library check', 'info', true, 'on; not root, so install-deps needs sudo. If the libraries are there and only the check fails, set PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1', '');
  }

  const src = p.env('SYSTOLE_SRC');
  const found = src ? (p.exists(src) ? 1 : 0)
    : [path.join(root, 'source'), root].reduce((n, d) => n + p.readdir(d).filter(f => /\.html?$/i.test(f) && /accsap/i.test(f)).length, 0);
  add('licensed export (only for build and test:private)', 'info', found > 0,
      src ? (found ? 'SYSTOLE_SRC points at a file' : 'SYSTOLE_SRC points at nothing') : `${found} found in source/`,
      'put your export in source/, or set SYSTOLE_SRC');
  const built = p.exists(path.join(root, 'build', 'systole.html'));
  add('a build to test (build/systole.html)', 'info', built, built ? 'present' : 'none yet', 'npm run build -- path/to/your-export.html');

  const free = await p.portFree(8080);
  add('port 8080 for npm run serve', 'info', free, free ? 'free' : 'in use', 'stop what is on 8080, or serve on another port');
  return out;
}

function format(rows) {
  const mark = r => r.ok ? '✓' : (r.level === 'required' ? '✗' : (r.level === 'warn' ? '!' : '·'));
  const lines = rows.map(r => `  ${mark(r)} ${r.name.padEnd(48)} ${r.detail}` + (!r.ok && r.fix ? `\n      fix: ${r.fix}` : ''));
  const broken = rows.filter(r => !r.ok && r.level === 'required');
  const warned = rows.filter(r => !r.ok && r.level === 'warn');
  lines.push('');
  lines.push(broken.length ? `  ${broken.length} required thing(s) missing — fix those first.`
    : warned.length ? `  Ready for npm run test:pure. ${warned.length} warning(s) for the browser suites or hooks.`
    : '  Ready: npm test runs everything that needs no export.');
  return { text: lines.join('\n'), code: broken.length ? 1 : 0 };
}

/* The same rows for a program to read. */
function report(rows) {
  const count = level => rows.filter(r => !r.ok && r.level === level).length;
  const requiredFailed = count('required');
  return { ok: requiredFailed === 0, requiredFailed, warned: count('warn'), probes: rows };
}

module.exports = { diagnose, format, report, browserCacheKey, elfFiles, PROBES };

if (require.main === module) {
  diagnose().then(rows => {
    const f = format(rows);
    if (process.argv.includes('--json')) { process.stdout.write(JSON.stringify(report(rows), null, 2) + '\n', () => process.exit(f.code)); return; }
    console.log('\nSystole doctor\n\n' + f.text + '\n');
    process.exit(f.code);
  }).catch(e => { console.error(e); process.exit(1); });
}
