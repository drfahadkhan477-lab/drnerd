#!/usr/bin/env node
'use strict';
/*
 * The developer tools: each build in its own workspace, suite tags read from
 * the code, a JSON report that carries no output text, `npm run doctor`, and
 * a `clean` that cannot reach the export.
 *
 *   node tests/verify-devtools-pure.js
 *
 * No export, no browser. The build is run on an invented page that its first
 * step refuses, which is enough to see where it worked and what it left.
 * clean runs in a temporary folder laid out like the repository, with a
 * stand-in export in source/ that it must never touch.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const un = require('./_unmeasured.js').unmeasured('devtools-pure', ok, {});
const head = t => console.log('\n── ' + t + ' ──');
const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'devtools-'));
const node = (args, env) => spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', env: Object.assign({}, process.env, env || {}) });

(async () => {
  head('the build: a refused build leaves the previous one, and nothing half-written behind');
  {
    /* scripts/assemble-app.js, the build that ships. (Until the patch chain
       was deleted this section ran scripts/build.js and checked its
       per-run workspace, which the assembler has no need of.) */
    const fake = path.join(TMP, 'zq-not-an-export.html');
    fs.writeFileSync(fake, '<html><head></head><body>zq</body></html>');
    const out = path.join(TMP, 'out.html');
    fs.writeFileSync(out, 'the previous build');
    const r = node([path.join(ROOT, 'scripts', 'assemble-app.js'), fake, '--out', out]);
    ok('a build the assembler refuses fails', r.status !== 0, `exit ${r.status}`);
    ok('and leaves the previous output exactly as it was', fs.readFileSync(out, 'utf8') === 'the previous build');
    ok('and no partial copy beside it', !fs.readdirSync(TMP).some(f => /\.tmp-/.test(f)), fs.readdirSync(TMP).join(', '));
    const { blankComments } = require('./_source.js');
    const asm = blankComments(fs.readFileSync(path.join(ROOT, 'scripts', 'assemble-app.js'), 'utf8'));
    ok('a build that succeeds is put in place whole, through replaceWhole',
       /replaceWhole\(out, r\.out\)/.test(asm) && !/fs\.writeFileSync\(out,/.test(asm));
    const { replaceWhole } = require('../scripts/atomic.js');
    const dest = path.join(TMP, 'dest.html'); replaceWhole(dest, 'whole');
    ok('the finished file is put in place whole', fs.readFileSync(dest, 'utf8') === 'whole' && !fs.readdirSync(TMP).some(f => /\.tmp-/.test(f)));
    const asDir = path.join(TMP, 'out-is-a-folder'); fs.mkdirSync(asDir); fs.writeFileSync(path.join(asDir, 'x'), 'x');
    let threw = false; try { replaceWhole(asDir, 'zqlicensed'); } catch (_) { threw = true; }
    /* A write that fails after the file exists (a full disk): the partial file goes. */
    const realWrite = fs.writeFileSync;
    let privateStaging = false;
    fs.writeFileSync = (f, b) => {
      const dir = path.dirname(f);
      privateStaging = dir !== TMP && path.dirname(dir) === TMP
        && (process.platform === 'win32' || (fs.statSync(dir).mode & 0o077) === 0);
      realWrite(f, String(b).slice(0, 3));
      throw new Error('ENOSPC: no space left');
    };
    let threwW = false; try { replaceWhole(path.join(TMP, 'full-disk.html'), 'zqlicensed bytes'); } catch (_) { threwW = true; }
    fs.writeFileSync = realWrite;
    ok('unfinished output is staged in its own private directory beside the destination', privateStaging);
    ok('a write that fails part-way leaves no partial copy either', threwW && !fs.readdirSync(TMP).some(f => /\.tmp-/.test(f)), fs.readdirSync(TMP).filter(f => /\.tmp-/.test(f)).join(', ') || 'none');
    ok('and when it cannot be, no copy of it is left beside the destination', threw && !fs.readdirSync(TMP).some(f => /\.tmp-/.test(f)), fs.readdirSync(TMP).filter(f => /\.tmp-/.test(f)).join(', ') || 'none');
  }

  head('suite tags: read from each suite\'s code');
  {
    const { tagsOf } = require('./_targets.js');
    ok('a suite that launches a browser and reads a build is browser and build', JSON.stringify(tagsOf('home')) === '["browser","build"]', JSON.stringify(tagsOf('home')));
    ok('one that only launches a browser is browser', JSON.stringify(tagsOf('bankstore')) === '["browser"]', JSON.stringify(tagsOf('bankstore')));
    ok('and one that finds its build past the flags is build too', tagsOf('retrieval').includes('build'), JSON.stringify(tagsOf('retrieval')));
    ok('one that does neither is pure — verify-engine requires _engine and launches nothing', JSON.stringify(tagsOf('engine')) === '["pure"]', JSON.stringify(tagsOf('engine')));
    ok('and so is this one, which runs verify.js and the assembler but launches nothing', JSON.stringify(tagsOf('devtools-pure')) === '["pure"]', JSON.stringify(tagsOf('devtools-pure')));
    ok('a suite that spawns a tool which launches a browser is a browser suite', tagsOf('figprobe').includes('browser'), JSON.stringify(tagsOf('figprobe')));
    /* The CI logic job is the set of pure suites CI can run: every one of
       them must be tagged pure, or the tag and the job disagree. */
    const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'verify.yml'), 'utf8');
    const logic = yml.slice(yml.indexOf('\n  logic:'), yml.indexOf('\n  public-browser:'));
    const inLogic = [...logic.matchAll(/node\s+tests\/verify-([a-z0-9-]+)\.js/g)].map(m => m[1]);
    const notPure = inLogic.filter(n => tagsOf(n).join() !== 'pure');
    ok('every suite in CI\'s logic job is tagged pure', inLogic.length > 20 && notPure.length === 0, notPure.join(', ') || `${inLogic.length} suites`);
  }

  head('verify.js --tag and --report-json');
  {
    const target = path.join(TMP, 'target.html'); fs.writeFileSync(target, 'x');
    const rep = path.join(TMP, 'report.json');
    const r = node([path.join(ROOT, 'scripts', 'verify.js'), target, '--only', 'engine,keys', '--tag', 'pure', '--report-json', rep]);
    let doc = null; try { doc = JSON.parse(fs.readFileSync(rep, 'utf8')); } catch (_) {}
    ok('--tag pure runs only the pure ones of those asked for', !!doc && doc.suites.map(s => s.suite).join() === 'engine', doc ? doc.suites.map(s => s.suite).join() : `no report (exit ${r.status})`);
    ok('the report says suite, tags, status, counts and time', !!doc && doc.format === 'systole-verify-report' && doc.suites[0].status === 'pass' &&
       doc.suites[0].checks > 50 && doc.suites[0].checks === doc.suites[0].passed && JSON.stringify(doc.suites[0].tags) === '["pure"]' && doc.suites[0].durationMs > 0,
       doc ? JSON.stringify(doc.suites[0]) : '');
    ok('and no line of output and no path', !!doc && !/PASS|FAIL|→/.test(JSON.stringify(doc)) && !JSON.stringify(doc).includes(TMP) && doc.target === 'file');
    const bad = node([path.join(ROOT, 'scripts', 'verify.js'), target, '--tag', 'zqtag']);
    ok('a tag that is not one is refused before anything runs', bad.status === 1 && /is not a tag/.test(bad.stderr), bad.stderr.trim().split('\n')[0]);
    /* SYSTOLE_JOBS is a machine's default for --jobs. Each case passes it
       explicitly, so a machine that sets it for itself does not change what
       is measured here. */
    const jobsRun = (extra, v) => node([path.join(ROOT, 'scripts', 'verify.js'), target, '--only', 'engine', '--tag', 'pure'].concat(extra), { SYSTOLE_JOBS: v });
    const line = r => ((r.stdout || '').split('\n').find(l => /at a time/.test(l)) || (r.stderr || '').trim().split('\n')[0] || `exit ${r.status}`).trim();
    const j2 = jobsRun([], '2');
    ok('SYSTOLE_JOBS sets how many run at once', j2.status === 0 && /, 2 at a time/.test(j2.stdout), line(j2));
    const j1 = jobsRun(['--jobs', '1'], '3');
    ok('and --jobs on the command line wins over it', j1.status === 0 && /one at a time/.test(j1.stdout), line(j1));
    const jbad = jobsRun([], 'fast');
    ok('a SYSTOLE_JOBS that is not a count is refused before anything runs', jbad.status === 1 && /SYSTOLE_JOBS "fast" is not a number of jobs/.test(jbad.stderr) && !/passed/.test(jbad.stdout), line(jbad));
    const jstale = jobsRun(['--jobs', '2'], 'fast');
    ok('but not when --jobs says how many: a stale default does not stop the run', jstale.status === 0 && /, 2 at a time/.test(jstale.stdout), line(jstale));
    /* WITH NO BUILD NAMED, which is how the command is typed. Every case above
       names a target first, and the target is the first argument that is not
       an option or an option's value; --jobs was missing from the list of
       options that take one, so in "--pwa --jobs 2" the 2 became the build
       and a full run stopped at "No build at" that path having run nothing. */
    const jbare = node([path.join(ROOT, 'scripts', 'verify.js'), '--only', 'engine', '--tag', 'pure', '--jobs', '2'], { SYSTOLE_JOBS: '3' });
    const verifying = ((jbare.stdout || '').split('\n').find(l => /^Verifying /.test(l)) || `exit ${jbare.status}`).trim();
    ok('and the number after --jobs is not taken for the build when none is named',
       jbare.status === 0 && /, 2 at a time/.test(jbare.stdout) && /systole\.html$/.test(verifying), verifying);
    /* No browser installed: a pure selection still runs. PLAYWRIGHT_BROWSERS_PATH
       pointed at an empty folder makes every engine's executable missing. */
    const empty = path.join(TMP, 'no-browsers'); fs.mkdirSync(empty);
    const nb = node([path.join(ROOT, 'scripts', 'verify.js'), target, '--only', 'engine', '--tag', 'pure'], { PLAYWRIGHT_BROWSERS_PATH: empty });
    ok('with no browser installed, a pure selection still runs', nb.status === 0 && !/no browser installed/.test(nb.stderr), (nb.stderr || '').trim().split('\n')[0] || `exit ${nb.status}`);
    const nbb = node([path.join(ROOT, 'scripts', 'verify.js'), target, '--only', 'bankstore'], { PLAYWRIGHT_BROWSERS_PATH: empty });
    ok('and a browser selection is still refused, naming the install', nbb.status === 1 && /npx playwright install/.test(nbb.stderr), (nbb.stderr || '').trim().split('\n')[0]);
    /* No build at all — a clean checkout, no export — and a pure selection. */
    const nobuild = node([path.join(ROOT, 'scripts', 'verify.js'), path.join(TMP, 'no-such-build.html'), '--only', 'engine', '--tag', 'pure']);
    ok('with no build, a pure selection still runs', nobuild.status === 0 && !/No build at/.test(nobuild.stderr), (nobuild.stderr || '').trim().split('\n')[0] || `exit ${nobuild.status}`);
    const nobuild2 = node([path.join(ROOT, 'scripts', 'verify.js'), path.join(TMP, 'no-such-build.html'), '--only', 'keys']);
    ok('and a suite that reads a build is refused without one, saying how to make it', nobuild2.status === 1 && /No build at/.test(nobuild2.stderr) && /--tag pure/.test(nobuild2.stderr), (nobuild2.stderr || '').trim().split('\n')[0]);
    const nbp = node([path.join(ROOT, 'scripts', 'verify.js'), target, '--only', 'engine', '--tag', 'pure', '--pwa'], { PLAYWRIGHT_BROWSERS_PATH: empty });
    ok('--pwa needs a browser whatever the selection, and says so before running anything', nbp.status === 1 && /npx playwright install|playwright is not installed/.test(nbp.stderr) && !/passed/.test(nbp.stdout),
       (nbp.stderr || '').trim().split('\n')[0]);
    const dirAsFile = path.join(TMP, 'a-folder'); fs.mkdirSync(dirAsFile);
    const nr = node([path.join(ROOT, 'scripts', 'verify.js'), target, '--only', 'engine', '--report-json', dirAsFile]);
    ok('a report that cannot be written fails the run', nr.status !== 0 && /could not write --report-json/.test(nr.stderr), `exit ${nr.status}`);
    /* --pwa's phases run outside the suite loop and must be in the report
       too. The stand-in target is not a build, so build-pwa refuses it: the
       report must show that phase failed, not only the suites that passed. */
    const rp = path.join(TMP, 'pwa-report.json');
    /* --pwa asks for a browser before anything runs, and CI's logic job has
       no playwright. A stand-in module on NODE_PATH answers that check (its
       "browser" is node itself, a file that exists).

       WHERE A REAL PLAYWRIGHT IS INSTALLED, IT IS FOUND FIRST, and it used to
       be trusted to "answer just the same". It does only if its browsers were
       downloaded: installed without them, the run stopped at "no browser
       installed" and this check failed on the machine, not on the code. So the
       real one is pointed at a browsers folder in TMP holding a stand-in file
       at the path it will ask for. Either way the run reaches the split build,
       whatever this machine has installed. */
    const fakeMods = path.join(TMP, 'fake_modules', 'playwright');
    fs.mkdirSync(fakeMods, { recursive: true });
    fs.writeFileSync(path.join(fakeMods, 'index.js'), `const e = { executablePath: () => ${JSON.stringify(process.execPath)} }; module.exports = { chromium: e, webkit: e, firefox: e };`);
    const fakeBrowsers = path.join(TMP, 'fake-browsers');
    const pwEnv = { NODE_PATH: path.join(TMP, 'fake_modules'), PLAYWRIGHT_BROWSERS_PATH: fakeBrowsers };
    /* Every engine, not just Chromium: verify.js asks for the one
       SYSTOLE_ENGINE names, and a stand-in at Chromium's path alone made this
       check fail on every WebKit run (the owner's release check, b4c0b79). */
    for (const engine of ['chromium', 'webkit', 'firefox']) {
      const wants = spawnSync(process.execPath, ['-e',
        `try { process.stdout.write(require(require.resolve('playwright', { paths: [${JSON.stringify(ROOT)}] }))[${JSON.stringify(engine)}].executablePath()); } catch (_) {}`],
        { encoding: 'utf8', env: Object.assign({}, process.env, pwEnv) }).stdout;
      /* Only ever inside fakeBrowsers. With no real playwright the probe finds
         the stand-in module above, whose answer is node's own binary: the first
         draft of this line tried to overwrite it, and was stopped only by the
         file being in use. */
      if (wants && path.resolve(wants).startsWith(fakeBrowsers + path.sep) && !fs.existsSync(wants)) {
        fs.mkdirSync(path.dirname(wants), { recursive: true }); fs.writeFileSync(wants, '');
      }
    }
    const pw = node([path.join(ROOT, 'scripts', 'verify.js'), target, '--only', 'engine', '--pwa', '--report-json', rp], pwEnv);
    let pd = null; try { pd = JSON.parse(fs.readFileSync(rp, 'utf8')); } catch (_) {}
    const bp = pd && pd.suites.find(x => x.suite === 'build-pwa');
    ok('with --pwa, a split build that fails is in the report as failed', pw.status !== 0 && !!bp && bp.status === 'fail' && JSON.stringify(bp.tags) === '["pwa"]',
       pd ? pd.suites.map(x => x.suite + ':' + x.status).join(', ') : `no report (exit ${pw.status})`);
    /* A failing suite is reported as failing: a stand-in suite in a copy of
       the registry would need a copy of the repository, so this reads the
       mapping from the source instead. */
    const { blankComments } = require('./_source.js');
    const vsrc = blankComments(fs.readFileSync(path.join(ROOT, 'scripts', 'verify.js'), 'utf8'));
    ok('a suite that died is "died", one that failed is "fail", one reused is "reused" — never "pass"',
       /status: r\.failed === null \? 'died' : \(r\.ok \? 'pass' : 'fail'\)/.test(vsrc)
       && /return r\.reused \? Object\.assign\(row, \{ status: 'reused' \}\) : row;/.test(vsrc));
    const { countsOf } = require('../scripts/cause.js');
    const died = countsOf('  PASS  a\n  PASS  b\n  FAIL  c\nTypeError: x\n');
    ok('a suite that died after some checks is counted for what it ran, and marked as never reporting',
       died.passed === 2 && died.checks === 3 && died.failed === null && died.reported === false, JSON.stringify(died));
    ok('and one that reported is counted from its summary', JSON.stringify(countsOf('  PASS  a\n5 passed, 1 failed\n')) === '{"passed":5,"failed":1,"checks":6,"unmeasured":0,"reported":true}');
    ok('the report takes its counts from that, for suites and for the --pwa phases', /const c = countsOf\(r\.out\)/.test(vsrc) && /\.countsOf\(out\)/.test(vsrc));
  }

  head('npm run doctor');
  {
    const { diagnose, format, report, browserCacheKey } = require('../scripts/doctor.js');
    const fakeRoot = path.join(TMP, 'doc'); fs.mkdirSync(path.join(fakeRoot, 'source'), { recursive: true });
    fs.writeFileSync(path.join(fakeRoot, 'package.json'), JSON.stringify({ engines: { node: '>=20' } }));
    fs.writeFileSync(path.join(fakeRoot, 'source', 'ACCSAP_zqsecret_title.html'), 'x');
    const base = { npmVersion: () => '10.0.0', git: () => 'git version 2', gitDirty: () => false, hooksPath: () => '.githooks',
                   playwright: () => ({ chromium: { executablePath: () => '/c', launch: async () => ({ close: async () => {} }) }, webkit: { executablePath: () => '/w', launch: async () => ({ close: async () => {} }) } }),
                   platform: () => 'linux', arch: () => 'x64', uid: () => 0, osRelease: () => 'ID=zq\nVERSION_ID="1.0"\n', ldd: () => '',
                   exists: p => p === '/c' || p === '/w' || fs.existsSync(p), portFree: async () => true, env: () => undefined };
    const good = format(await diagnose({ root: fakeRoot, probes: Object.assign({}, base, { nodeVersion: () => '20.11.0' }) }));
    ok('a ready machine exits 0 and says so', good.code === 0 && /Ready: npm test/.test(good.text), good.text.split('\n').pop());
    const old = format(await diagnose({ root: fakeRoot, probes: Object.assign({}, base, { nodeVersion: () => '18.19.0' }) }));
    ok('Node older than package.json wants is required: exit 1, with the fix', old.code === 1 && /✗ Node .*18\.19\.0/.test(old.text) && /fix: install Node 20/.test(old.text), old.text.split('\n')[0]);
    const check = async overrides => format(await diagnose({ root: fakeRoot, probes: { ...base, ...overrides } }));
    const noPw = await check({ playwright: () => null });
    ok('missing local Playwright blocks pure readiness and names npm ci',
       noPw.code === 1 && !/Ready/.test(noPw.text) && /fix: npm ci/.test(noPw.text));
    const noWk = await check({ exists: p => p === '/c' || fs.existsSync(p) });
    ok('WebKit is optional for pure checks and names its own install command',
       noWk.code === 0 && /Ready for npm run test:pure/.test(noWk.text) &&
       /! webkit for the browser suites\s+not installed\n\s+fix: npx playwright install webkit/.test(noWk.text));
    const broken = await check({ playwright: () => ({ ...base.playwright(), chromium: {
      executablePath: () => '/c', launch: async () => { throw new Error('private diagnostic'); }
    } }) });
    ok('a Chromium launcher failure blocks readiness even when the executable exists',
       broken.code === 1 && !/Ready|private diagnostic/.test(broken.text) && /npx playwright install chromium/.test(broken.text));
    const shell = await check({ exists: p => p === '/w' || fs.existsSync(p) });
    ok('a successful headless launch alone enables assembly and pure checks without promising full browser tests',
       shell.code === 0 && /Ready for npm run test:pure/.test(shell.text) && /chromium.*launched/.test(shell.text));
    /* Why a browser did not start: three causes, three fixes. The browser is a folder laid out as Playwright's, with one
       ELF header in it; ldd's answer is given, so no machine's libraries decide the verdict. */
    const bdir = path.join(TMP, 'browsers', 'webkit-7', 'bin'); fs.mkdirSync(bdir, { recursive: true });
    const wexe = path.join(bdir, 'zqbrowser'); fs.writeFileSync(wexe, '\x7fELFzq'); fs.writeFileSync(path.join(bdir, 'notes.txt'), 'not a program');
    const asked = [];
    const failing = async (message, more = {}) => {
      const rows = await diagnose({ root: fakeRoot, probes: { ...base, ldd: f => { asked.push(path.basename(f)); return ''; },
        playwright: () => ({ ...base.playwright(), webkit: { executablePath: () => wexe, launch: async () => { throw new Error(message); } } }), ...more } });
      return { rows, row: rows.find(x => x.name === 'webkit starts') };
    };
    const gone = (await failing("browserType.launch: Executable doesn't exist at /zqhome/x")).row;
    ok('a launch with no binary says so, and to install it', !gone.ok && /binary missing/.test(gone.detail) && gone.fix === 'npx playwright install webkit', gone.detail);
    const lib = (await failing('zq', { ldd: () => '\tlibzq.so.1 => not found\n\tlibc.so.6 => /lib/libc.so.6 (0x1)\n' })).row;
    ok('one missing a system library names that library and no other, and the command for libraries',
       !lib.ok && /libraries: libzq\.so\.1$/.test(lib.detail) && /install-deps webkit/.test(lib.fix), lib.detail);
    const musl = (await failing('zq', { ldd: () => 'Error loading shared library libzq.so.2: No such file or directory (needed by x)' })).row;
    ok('in musl\'s wording too', /libraries: libzq\.so\.2$/.test(musl.detail), musl.detail);
    asked.length = 0;
    const odd = await failing('zqsecret launch log');
    ok('one with its binary and libraries there is neither, and says to install it again', !odd.row.ok && /binary is there/.test(odd.row.detail) && !/could not be checked/.test(odd.row.detail) && /webkit --force/.test(odd.row.fix), odd.row.detail);
    ok('ldd is asked about the programs in the browser\'s folder, and nothing else', asked.join() === 'zqbrowser', asked.join());
    ok('and Playwright\'s own message is not printed', !/zqsecret|zqhome/.test(JSON.stringify(odd.rows) + gone.detail));
    const noLdd = (await failing('zq', { ldd: () => null })).row;
    ok('with no ldd, the libraries are said to be unchecked rather than there', /could not be checked/.test(noLdd.detail), noLdd.detail);
    ok('a WebKit that does not start is a warning, never required: the pure checks do not use it',
       odd.row.level === 'warn' && format(odd.rows).code === 0 && !/Ready: npm test/.test(format(odd.rows).text));
    const absent = (await diagnose({ root: fakeRoot, probes: { ...base, exists: p => p === '/c' || fs.existsSync(p) } })).find(x => x.name === 'webkit starts');
    ok('a WebKit that is not installed is not measured, and not passed', !absent.ok && /not measured/.test(absent.detail), absent.detail);

    /* --json, over the same rows. */
    const rep = report([{ level: 'required', ok: false }, { level: 'warn', ok: false }, { level: 'warn', ok: true }, { level: 'info', ok: false }]);
    ok('the report counts required failures and warnings, and leaves information out of both', !rep.ok && rep.requiredFailed === 1 && rep.warned === 1 && rep.probes.length === 4, JSON.stringify([rep.ok, rep.requiredFailed, rep.warned]));
    const cli = node(['scripts/doctor.js', '--json'], { PLAYWRIGHT_BROWSERS_PATH: path.join(TMP, 'missing-browsers') });
    let j = null; try { j = JSON.parse(cli.stdout); } catch (_) { /* the check below says so */ }
    ok('doctor --json prints one object and nothing else, each probe with its five fields, and exits as the text does',
       !!j && j.ok === false && j.requiredFailed >= 1 && cli.status === 1 && j.probes.length > 5 && j.probes.every(x => Object.keys(x).join() === 'name,level,ok,detail,fix'), `exit ${cli.status}`);
    ok('and with no browser there, it says the binary is what is missing', !!j && /binary missing/.test((j.probes.find(x => /^chromium for assembly/.test(x.name)) || {}).detail));

    /* The browser cache key: every part of it must move it. */
    const kroot = path.join(TMP, 'key'); const core = path.join(kroot, 'node_modules', 'playwright-core'); fs.mkdirSync(core, { recursive: true });
    const keyOf = (over = {}) => {
      const v = { lock: 'a', version: '1.2.3', chromium: '10', webkit: '20', ...over };
      fs.writeFileSync(path.join(kroot, 'package-lock.json'), v.lock);
      fs.writeFileSync(path.join(core, 'package.json'), JSON.stringify({ version: v.version }));
      fs.writeFileSync(path.join(core, 'browsers.json'), JSON.stringify({ browsers: [{ name: 'chromium', revision: v.chromium }, { name: 'webkit', revision: v.webkit }] }));
      return browserCacheKey(kroot, { ...base, ...(over.probes || {}) });
    };
    const k0 = keyOf();
    ok('the same inputs give the same key', !!k0 && k0 === keyOf(), k0);
    for (const [part, over] of Object.entries({ lockfile: { lock: 'b' }, 'Playwright version': { version: '1.2.4' }, 'Chromium revision': { chromium: '11' }, 'WebKit revision': { webkit: '21' },
      platform: { probes: { platform: () => 'darwin' } }, 'OS release': { probes: { osRelease: () => 'ID=zq\nVERSION_ID="2.0"\n' } }, architecture: { probes: { arch: () => 'arm64' } } }))
      { const k = keyOf(over); ok(`another ${part} is another key`, !!k && k !== k0, k); }
    fs.rmSync(path.join(kroot, 'package-lock.json'));
    ok('and with a part missing there is no key, rather than a shorter one', browserCacheKey(kroot, base) === null);

    const host = async over => (await diagnose({ root: fakeRoot, probes: { ...base, ...over } })).find(x => x.name === 'host library check');
    const user = await host({ uid: () => 1000 });
    ok('a Linux user who is not root is told of the switch for Playwright\'s library check; root is not', !!user && user.level === 'info' && /SKIP_VALIDATE_HOST_REQUIREMENTS=1/.test(user.detail) && !(await host({})));
    ok('and with the switch on, that the check is off', /^off/.test(((await host({ env: k => k === 'PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS' ? '1' : undefined })) || {}).detail || ''));
    // A parent node_modules is resolvable like NODE_PATH, but is not the pinned checkout.
    const install = (dir, version, coreVersion) => {
      for (const name of ['playwright', 'playwright-core']) {
        const mod = path.join(dir, 'node_modules', name);
        fs.mkdirSync(mod, { recursive: true });
        fs.writeFileSync(path.join(mod, 'package.json'), JSON.stringify({ name, version: name === 'playwright' ? version : coreVersion }));
        fs.writeFileSync(path.join(mod, 'index.js'), 'module.exports = { chromium: { launch: async () => ({ close: async () => {} }) } };');
      }
    };
    const { PROBES } = require('../scripts/doctor.js');
    install(TMP, '1.2.3', '1.2.3');
    for (const [kind, pw, core] of [['parent only'], ['wrong package', '1.2.4', '1.2.3'], ['wrong core', '1.2.3', '1.2.4'], ['local pin', '1.2.3', '1.2.3']]) {
      const dir = path.join(fakeRoot, kind);
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ devDependencies: { playwright: '1.2.3' } }));
      if (pw) install(dir, pw, core);
      const result = format(await diagnose({ root: dir, probes: { ...base, playwright: PROBES.playwright } }));
      ok('Playwright resolution: ' + kind, kind === 'local pin' ? result.code === 0 && /chromium.*launched/.test(result.text)
        : result.code === 1 && /npm ci/.test(result.text) && !/Ready/.test(result.text));
    }
    const failed = node(['scripts/medical-asset.js', 'hero'], { PLAYWRIGHT_BROWSERS_PATH: path.join(TMP, 'missing-browsers') });
    ok('the asset child reports the Chromium setup command before rendering', failed.status === 1 &&
       /npx playwright install chromium/.test(failed.stderr) && !/EPIPE/.test(failed.stderr));
    ok('the export is counted, never named', /licensed export.*1 found in source\//.test(good.text) && !/zqsecret/.test(good.text + old.text + noPw.text));
  }

  head('npm run clean, and clean:private');
  {
    const { clean } = require('../scripts/clean.js');
    const R = path.join(TMP, 'repo');
    const put = (rel, body) => { const f = path.join(R, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body || 'x'); };
    ['source/ACCSAP_export.html', 'content/refs-repo/note.md', 'content/refs/unit.md', 'content/questions.json', 'content/manifest.json',
     'content/figures/a.webp', 'build/systole.html', 'build/.work/run-1/stage0.html', 'dist/index.html'].forEach(f => put(f));
    const has = rel => fs.existsSync(path.join(R, rel));
    const pub = clean({ root: R });
    ok('the public clean removes only what a clone makes again without the export',
       !has('build/.work') && has('build/systole.html') && has('dist/index.html') && has('content/questions.json'), pub.removed.join(', '));
    const dry = clean({ root: R, private: true });
    ok('the private clean without --yes removes nothing, lists what it would, and exits non-zero',
       dry.code === 1 && has('build/systole.html') && has('dist/index.html') && dry.listed.length === 5, dry.listed.join(', '));
    const wet = clean({ root: R, private: true, yes: true });
    ok('with --yes it removes build/, dist/ and the three files extract-content writes',
       wet.code === 0 && !has('build') && !has('dist') && !has('content/questions.json') && !has('content/manifest.json') && !has('content/figures'), wet.removed.join(', '));
    ok('and never the export, the notes, or the notes\' submodule',
       has('source/ACCSAP_export.html') && has('content/refs/unit.md') && has('content/refs-repo/note.md'));
    put('build/source/my-export.html'); put('dist/index.html');
    const kept = clean({ root: R, private: true, yes: true });
    ok('nor an export kept in build/source/: build/ is refused whole, and the rest still goes',
       has('build/source/my-export.html') && kept.refused.join() === 'build' && kept.code === 1 && !has('dist'), JSON.stringify(kept));
  }

  head('scripts/private-layout-check.js: a walk over no pearls is not a pass');
  for (const n of ['0', 'many']) {
    const r = node([path.join(ROOT, 'scripts', 'private-layout-check.js'), path.join(TMP, 'no-such-build.html'), '--pearls', n]);
    ok(`--pearls ${n} is refused before a browser opens`, r.status === 2 && /--pearls must be/.test(r.stderr), `exit ${r.status}`);
  }

  head('scripts/serve.js: a bad request fails, the server does not');
  {
    /* docs/IPAD.md offers serve.js as a host over Tailscale, so one request
       must not be able to stop it. "/%ZZ" made decodeURIComponent throw and
       the process exit 1; a file that failed to read emitted an 'error' no
       one listened for, which is the same exit. */
    const http = require('http'), net = require('net');
    const dir = path.join(TMP, 'serve'); fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'index.html'), 'home');
    fs.writeFileSync(path.join(dir, 'viewer.css'), '.pswp { position: fixed; }');
    /* A file that opens but cannot be read, or cannot be opened at all. Mode
       000 does that for anyone but root, who ignores it; as root (this
       session's container), a link to /proc/self/mem opens and then fails its
       first read with EIO. On Windows chmod only toggles read-only, so mode
       000 left the file readable and this check failed there for a file that
       was served correctly; an ACL denying read is what cannot be opened.
       None available means unmeasured, said aloud. */
    const bad = path.join(dir, 'unreadable.bin');
    const asRoot = process.getuid && process.getuid() === 0;
    let badHow = null;
    if (asRoot && fs.existsSync('/proc/self/mem')) { fs.symlinkSync('/proc/self/mem', bad); badHow = 'a link to /proc/self/mem'; }
    else if (process.platform === 'win32') {
      fs.writeFileSync(bad, 'secret');
      try {
        require('child_process').execFileSync('icacls', [bad, '/deny', `${process.env.USERNAME}:(R)`], { stdio: 'ignore' });
        /* Only if it took: a file that still opens would measure nothing. */
        try { fs.closeSync(fs.openSync(bad, 'r')); } catch (_) { badHow = 'an ACL denying read'; }
      } catch (_) {}
    }
    else if (!asRoot) { fs.writeFileSync(bad, 'secret'); fs.chmodSync(bad, 0o000); badHow = 'mode 000'; }
    /* `npm run serve -- 8080 other/dir` appends to the script's `8080 dist`;
       serve.js read the first two and served dist/, the private build on the
       owner's laptop, while the command named another folder. */
    const extra = require('child_process').spawnSync(process.execPath,
      [path.join(ROOT, 'scripts', 'serve.js'), '8080', 'dist', '8080', dir], { encoding: 'utf8', timeout: 5000 });
    ok('serve.js refuses arguments beyond a port and a folder, and exits non-zero rather than serving the first folder',
       extra.status === 2 && /a port and a folder/.test(extra.stderr), `status ${extra.status}, ${String(extra.stderr).split('\n')[0]}`);
    const port = await new Promise(r => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
    const { spawn } = require('child_process');
    const srv = spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve.js'), String(port), dir], { stdio: ['ignore', 'pipe', 'pipe'] });
    let exited = null; srv.on('exit', c => { exited = c; });
    await new Promise(r => { srv.stdout.on('data', d => { if (/serving/.test(String(d))) r(); }); setTimeout(r, 5000); });
    const get = p => new Promise(resolve => {
      const q = http.request({ host: '127.0.0.1', port, path: p, method: 'GET' },
        r => { let b = ''; r.on('data', d => b += d); r.on('end', () => resolve({ status: r.statusCode, body: b, type: r.headers['content-type'] })); r.on('error', () => resolve({ status: r.statusCode, body: 'cut' })); });
      q.on('error', () => resolve({ status: 0, body: '' })); q.setTimeout(5000, () => { q.destroy(); }); q.end();
    });
    ok('the server starts and serves a file', (await get('/index.html')).status === 200);
    const css = await get('/viewer.css');
    ok('a stylesheet is served as CSS so WebKit can load lazy figure styles',
       css.status === 200 && css.type === 'text/css; charset=utf-8' && css.body === '.pswp { position: fixed; }',
       `status ${css.status}, type ${css.type}`);
    /* The root guard, here as well as in verify-pwa, which needs the real
       build: a sibling whose name starts with the root's, and a plain walk up.
       Sent raw, since a normalising client would resolve the ".." itself. */
    fs.mkdirSync(dir + '-old'); fs.writeFileSync(path.join(dir + '-old', 'secret.txt'), 'next door');
    const sib = await get('/../' + path.basename(dir) + '-old/secret.txt');
    ok('a sibling folder sharing the root\'s name prefix is not served', sib.status === 403 || sib.status === 404, `${sib.status} ${sib.body.slice(0, 20)}`);
    /* A normalised URL can still escape through a filesystem link. Use
       invented files only; an internal link remains a supported asset. */
    let linked = false;
    try {
      fs.symlinkSync(path.join(dir + '-old', 'secret.txt'), path.join(dir, 'outside.txt'));
      fs.symlinkSync(dir + '-old', path.join(dir, 'outside-dir'), process.platform === 'win32' ? 'junction' : 'dir');
      fs.symlinkSync(path.join(dir, 'index.html'), path.join(dir, 'inside.html'));
      linked = true;
    } catch (_) {}
    if (linked) {
      const outside = await get('/outside.txt'), nested = await get('/outside-dir/secret.txt');
      ok('a file link outside the serving root is forbidden', outside.status === 403 && !outside.body.includes('next door'));
      ok('a directory link outside the serving root is forbidden', nested.status === 403 && !nested.body.includes('next door'));
      const inside = await get('/inside.html');
      ok('a link to an asset within the root is still served', inside.status === 200 && inside.body === 'home');
    } else un.mark('a link out of the serving root is forbidden', 'filesystem links are unavailable');
    const up = await get('/../../../../../../etc/hostname');
    ok('and neither is a walk upwards', up.status === 403 || up.status === 404, String(up.status));
    const malformed = await get('/%ZZ');
    ok('a malformed escape is a 400', malformed.status === 400, String(malformed.status));
    const after1 = await get('/index.html');
    ok('and the server is still there afterwards', after1.status === 200 && exited === null, `status ${after1.status}, exit ${exited}`);
    const nul = await get('/%00');
    ok('a decoded NUL is a 400', nul.status === 400, String(nul.status));
    const afterNul = await get('/index.html');
    ok('the server survives a decoded NUL request', afterNul.status === 200 && exited === null);
    if (badHow) {
      const unread = await get('/unreadable.bin');
      /* Narrow: a crashed server also answers "not a 200". Whether the
         server survived is the next check's; this one only says the file
         was not passed off as served. */
      ok(`a file that cannot be read (${badHow}) is not answered as a complete 200`, unread.status !== 200 || unread.body === 'cut' || unread.body === '',
         `status ${unread.status}`);
      const after2 = await get('/index.html');
      ok('and the server is still there after that too', after2.status === 200 && exited === null, `status ${after2.status}, exit ${exited}`);
    } else {
      un.mark('a file that cannot be read is not answered as a complete 200', 'no way to make an unreadable file here (root without /proc, or an ACL that did not take)');
    }
    srv.kill();
    try { fs.chmodSync(bad, 0o600); } catch (_) {}
    if (process.platform === 'win32') { try { require('child_process').execFileSync('icacls', [bad, '/remove:d', process.env.USERNAME], { stdio: 'ignore' }); } catch (_) {} }
  }

  head('the browser-compat server is started by a Node that can read it');
  {
    const { nodeFolder } = require('../scripts/browser-compat-mcp.js');
    const opt = ['node-tools', 'node22', 'node24', 'node9', 'node26', 'node22-stock'];
    const got = [nodeFolder('22.23.5', '/a/bin/node', opt), nodeFolder('22.23.5', '/a/bin/node', ['node22', 'node-tools']), nodeFolder('24.1.0', '/a/bin/node', opt), nodeFolder('26.0.0', '/b/bin/node', [])];
    ok('on Node 22 the newest of 24 or later in /opt, or none; on 24 or later its own', JSON.stringify(got) === JSON.stringify(['/opt/node26/bin', null, '/a/bin', '/b/bin']), JSON.stringify(got));
    const mcp = JSON.parse(fs.readFileSync(path.join(ROOT, '.mcp.json'), 'utf8')).mcpServers['browser-compat'];
    ok('.mcp.json starts it through that launcher, which is there', mcp.command === 'node' && mcp.args.join() === 'scripts/browser-compat-mcp.js' && fs.existsSync(path.join(ROOT, mcp.args[0])), JSON.stringify(mcp));
    const codex = fs.readFileSync(path.join(ROOT, '.codex', 'config.toml'), 'utf8');
    const block = (codex.match(/\[mcp_servers\.browser-compat\][\s\S]*?(?=\n\[|$)/) || [''])[0];
    ok('.codex/config.toml starts it through that same launcher',
       /command\s*=\s*"node"/.test(block) && /args\s*=\s*\[\s*"scripts\/browser-compat-mcp\.js"\s*\]/.test(block),
       block.replace(/\s+/g, ' ').trim() || 'no browser-compat block');
  }

  head('Claude Code and Codex load one skill tree');
  {
    const names = ['systole-apex-audit', 'systole-apex-retrieval', 'systole-apex-review', 'systole-apex-task', 'systole-design-review', 'systole-ipad-review', 'systole-physiology-review'];
    const gone = ['memory-leak-debugging', 'ponytail', 'ponytail-review', 'pwa-review'];
    const real = n => path.join(ROOT, '.agents', 'skills', n);
    const linked = n => path.join(ROOT, '.claude', 'skills', n);
    const missing = names.filter(n => !fs.existsSync(path.join(real(n), 'SKILL.md')));
    ok('every kept skill has its SKILL.md under .agents/skills', missing.length === 0, missing.join(', ') || names.length + ' skills');
    const notLinked = names.filter(n => {
      try { return !fs.lstatSync(linked(n)).isSymbolicLink(); } catch (_) { return true; }
    });
    ok('each Claude Code skill path is a symlink, not a second copy', notLinked.length === 0, notLinked.join(', ') || 'all linked');
    const drifted = names.filter(n => {
      try { return fs.realpathSync(linked(n)) !== fs.realpathSync(real(n)); } catch (_) { return true; }
    });
    ok('and each symlink resolves to that same folder', drifted.length === 0, drifted.join(', ') || 'same tree');
    const leftover = gone.filter(n => fs.existsSync(real(n)) || fs.existsSync(linked(n)));
    ok('the removed generic skills are gone from both skill paths', leftover.length === 0, leftover.join(', ') || 'none left');
  }

  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed` + un.tail());
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
