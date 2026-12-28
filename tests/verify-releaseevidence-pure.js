#!/usr/bin/env node
/**
 * Release evidence is judged against the release it is meant to certify (roadmap T26).
 *
 *   node tests/verify-releaseevidence-pure.js
 *
 * scripts/release-evidence.js decides whether a record of a run certifies a target's release: the right target,
 * project and commit, the required CI jobs on that commit, the build identity, provenance, every shipped file, each
 * stage the target needs, nothing private read by a public run, and a known-good version to roll back to.
 *
 * WHAT IT HOLDS IT TO.
 *   - Every invented case in tests/fixtures/release-evidence.json gets the verdict it names, for the reason it names,
 *     and the two complete records have no problem at all.
 *   - A public pass is never a private certificate, whatever else it holds.
 *   - The private stages are release-check.js's own steps, and the required jobs are jobs verify.yml defines.
 *   - The documented dry run exits 0 on the fixtures and prints no bare CERTIFIED; the command line exits 0 only for
 *     CERTIFIED, 1 otherwise, and 2 when it is not told the target, project and commit.
 *   - The module reads no export, no environment and no network: a public run needs nothing private.
 *   - The rollback steps never ask to clear what a device holds.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { blankComments } = require('./_source.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const RE = require('../scripts/release-evidence.js');
const FIX = JSON.parse(read('tests/fixtures/release-evidence.json'));
const CLI = path.join(ROOT, 'scripts', 'release-evidence.js');
const cli = args => spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: 'utf8' });
const problems = r => r.wrong.concat(r.unknown);

head('each invented case gets its verdict, for its reason');
ok('there are cases of all three verdicts', ['CERTIFIED', 'NOT CERTIFIED', 'INCOMPLETE'].every(v => FIX.cases.some(c => c.verdict === v)), FIX.cases.length + ' cases');
for (const c of FIX.cases) {
  const r = RE.judge(c.evidence, c.want);
  const all = problems(r);
  if (c.verdict === 'CERTIFIED') ok(c.name + ': CERTIFIED, with no problem', r.verdict === 'CERTIFIED' && all.length === 0, r.verdict + ' ' + all.length);
  else ok(c.name + ': ' + c.verdict + ', because ' + c.because, r.verdict === c.verdict && !!c.because && all.some(x => x.includes(c.because)), r.verdict + ' | ' + all.join('; ').slice(0, 160));
}

head('a public pass is never a private certificate');
{
  const good = FIX.cases.find(c => c.name === 'a complete public record');
  const asPrivate = RE.judge(good.evidence, { ...good.want, target: 'private', project: 'systole' });
  ok('the complete public record, offered for the private release, is NOT CERTIFIED', asPrivate.verdict === 'NOT CERTIFIED' && asPrivate.wrong.some(x => /cannot certify a private release/.test(x)), asPrivate.verdict);
  const dressed = JSON.parse(JSON.stringify(good.evidence));
  dressed.target = 'private'; dressed.project = 'systole';
  const r = RE.judge(dressed, { target: 'private', project: 'systole', sha: good.want.sha });
  ok('and relabelled private it still lacks every private stage and provenance', r.verdict !== 'CERTIFIED'
    && RE.STAGES.private.filter(s => !RE.STAGES.public.includes(s)).every(s => r.unknown.some(x => x.includes('stage ' + s))) && r.unknown.some(x => /sourceDigest/.test(x)), r.verdict);
  const nothing = RE.judge(null, null);
  ok('no evidence and no release is NOT CERTIFIED, not a crash', nothing.verdict === 'NOT CERTIFIED');
}

head('the lists are the repository\'s own');
{
  const gate = read('scripts/release-check.js');
  const block = gate.slice(gate.indexOf('const STEPS = ['), gate.indexOf('\n];', gate.indexOf('const STEPS = [')));
  const steps = [...block.matchAll(/\{ id: '([a-z]+)'/g)].map(m => m[1]);
  ok('the private stages are release-check.js\'s steps, in its order', steps.length > 0 && JSON.stringify(steps) === JSON.stringify(RE.STAGES.private), steps.join(','));
  const yml = read('.github/workflows/verify.yml');
  ok('each required job is a job verify.yml defines', RE.REQUIRED_JOBS.every(j => new RegExp('^  ' + j + ':\\s*$', 'm').test(yml)), RE.REQUIRED_JOBS.join(','));
  ok('and the public build has the target check its docs name', /--check-target/.test(read('scripts/build-public.js')) && RE.STAGES.public.includes('check-target'));
}

head('the documented dry run, and the command line');
{
  const dry = cli(['--dry-run']);
  ok('the dry run exits 0 on the invented cases and says it is a dry run', dry.status === 0 && /^DRY RUN/m.test(dry.stdout), 'exit ' + dry.status);
  ok('and prints no bare CERTIFIED line', !/^\s*CERTIFIED\s*$/m.test(dry.stdout));
  ok('it reports every case', (dry.stdout.match(/as expected/g) || []).length === FIX.cases.length);
  ok('the dry run is the one docs/BUILD.md documents', read('docs/BUILD.md').includes('node scripts/release-evidence.js --dry-run'));
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'relev-'));
  try {
    const write = (n, o) => { const f = path.join(tmp, n); fs.writeFileSync(f, JSON.stringify(o)); return f; };
    const pub = FIX.cases.find(c => c.name === 'a complete public record');
    const stale = FIX.cases.find(c => c.name === 'a stale commit');
    const skip = FIX.cases.find(c => c.name === 'a required stage skipped');
    const w = c => ['--target', c.want.target, '--project', c.want.project, '--sha', c.want.sha];
    const good = cli([write('good.json', pub.evidence), ...w(pub)]);
    ok('a complete record exits 0 and prints CERTIFIED and its checklist', good.status === 0 && /^CERTIFIED$/m.test(good.stdout) && /Checklist for a public release/.test(good.stdout), 'exit ' + good.status);
    ok('a stale one exits 1', cli([write('stale.json', stale.evidence), ...w(stale)]).status === 1);
    ok('an incomplete one exits 1', cli([write('skip.json', skip.evidence), ...w(skip)]).status === 1);
    ok('without a target, project and commit it refuses, exit 2', cli([write('good2.json', pub.evidence)]).status === 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

head('it needs nothing private, and rolls back without clearing a device');
{
  const code = blankComments(read('scripts/release-evidence.js'));
  ok('the module reads no export, environment or network', !/process\.env|SYSTOLE_SRC|['"`]source\/|require\(['"](https?|net|child_process)['"]\)|fetch\(/.test(code));
  const good = FIX.cases.find(c => c.name === 'a complete private record');
  const r = RE.judge(good.evidence, good.want);
  ok('the rollback names the known-good commit and build, and the schema each reads', r.rollback.sha === good.evidence.rollback.sha && r.rollback.build === good.evidence.rollback.build && /same package schema/.test(r.rollback.schema));
  ok('its steps deploy anew and never clear site data, caches or IndexedDB',
    r.rollback.steps.length >= 3 && r.rollback.steps.some(s => /new deployment/.test(s)) && r.rollback.steps.some(s => /^Do not clear/.test(s))
      && !r.rollback.steps.some(s => /^(?!Do not).*\b(clear|delete|wipe)\b/i.test(s)));
  const bumped = JSON.parse(JSON.stringify(good.evidence)); bumped.schema.package = 2;
  ok('a schema bump is recorded as a package the known-good code refuses', /refused by the known-good code/.test(RE.judge(bumped, good.want).rollback.schema));
  ok('each target\'s checklist names its stages', ['public', 'private'].every(t => RE.STAGES[t].every(s => RE.checklist(t).join(' ').includes(s))));
}

/* scripts/predeploy.js collects that record from what is on the owner's machine. Here it is an invented release in a folder:
   a certified report, the dist/ it measured, and a git and a GitHub that answer from this suite. */
head('the folder about to be uploaded is the one that was measured');
{
  const os = require('os');
  const P = require('../scripts/predeploy.js');
  const { treeDigest } = require('../scripts/tree-digest.js');
  const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', OLD = 'f'.repeat(40), ID = '7dcf8a4095118703';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'predeploy-'));
  const green = RE.REQUIRED_JOBS.map(j => ({ name: j + ' — words', status: 'completed', conclusion: 'success' }));
  let n = 0;
  const release = (change = () => {}, over = {}) => {
    const root = path.join(dir, String(n++)), put = (f, t) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), t); };
    put('package.json', '{"version":"1.0.0"}'); put('lib/z.js', 'z');
    put('scripts/shipped-components.json', JSON.stringify({ components: [{ type: 'library', name: 'zq', version: '1', license: 'MIT', files: ['lib/z.js'] }] }));
    const at = { page: ID, app: ID, worker: ID, commit: SHA.slice(0, 12), verdict: 'CERTIFIED', reportCommit: SHA.slice(0, 7), note: '', stage: 'PASS', ...over };
    put('dist/index.html', `<script>\n  var SHELL_BUILD_ID = '${at.page}';\n  var SHELL_COMMIT = '${at.commit}';\n</script>`);
    put('dist/app.js', `var APP_BUILD_ID='${at.app}';\n`); put('dist/sw.js', `const BUILD_ID  = '${at.worker}';\n`); put('dist/content/zqfigure.jpg', 'x');
    const t = treeDigest(path.join(root, 'dist'));
    put('build/release-report.md', [`# Release check — ${at.verdict}`, '', `    commit    ${at.reportCommit} on master${at.note}`, '    source    zqsecret.html  sha256:562beaec8d46b683',
      `    dist      root:${t.root}  (${t.files} files)`, '', ...RE.STAGES.private.map((s, i) => `- **${i ? 'PASS' : at.stage}** \`${s}\` — words  _(3s)_`)].join('\n'));
    change(root, put);
    const out = [];
    const git = (...a) => (a[0] === 'rev-parse' ? SHA + '\n' : a[0] === 'remote' ? 'https://github.com/o/r.git\n' : `const SCHEMA = ${a[1].startsWith(OLD) ? 1 : 1};\n`);
    const code = P.main(over.args || ['--live', `${OLD}:0123456789abcdef`], { root, git, gh: over.gh || (() => ({ check_runs: over.runs || green })), log: l => out.push(l) });
    return { code, root, out: out.join('\n'), file: f => JSON.parse(fs.readFileSync(path.join(root, 'build', 'predeploy', f), 'utf8')) };
  };
  const good = release();
  ok('a clean, certified release whose folder has not moved is CERTIFIED, exit 0', good.code === 0 && /\nCERTIFIED /.test(good.out), good.out.split('\n').filter(l => /[✗–]|CERT/.test(l)).join(' | '));
  const man = good.file('manifest.json');
  ok('the manifest holds every file of dist/ with its digest', Object.keys(man.files).length === 4 && /^[0-9a-f]{64}$/.test(man.files['content/zqfigure.jpg']) && man.root === treeDigest(path.join(good.root, 'dist')).root);
  ok('nothing printed names a file of the release or the export', !/zqfigure|zqsecret/.test(good.out));
  const refused = (r, why) => r.code === 1 && /\nNOT CERTIFIED /.test(r.out) && why.test(r.out) && /Do not upload/.test(r.out);
  const open = (r, why) => r.code === 1 && /\nINCOMPLETE /.test(r.out) && why.test(r.out) && /Do not upload/.test(r.out);
  ok('a file changed after the gate ran is refused', refused(release((root, put) => put('dist/content/zqfigure.jpg', 'y')), /changed since/));
  ok('so is one added', refused(release((root, put) => put('dist/extra.txt', 'y')), /changed since[^]*1 file\(s\) found that the build did not list/));
  ok('and one removed', refused(release(root => fs.unlinkSync(path.join(root, 'dist/content/zqfigure.jpg'))), /changed since[^]*1 shipped file\(s\) not hashed/));
  if (process.platform !== 'win32') ok('a link is refused', refused(release(root => { fs.unlinkSync(path.join(root, 'dist/app.js')); fs.symlinkSync(path.join(root, 'lib/z.js'), path.join(root, 'dist/app.js')); }), /1 link\(s\)/));
  else ok('a link is counted by the digest that finds it', typeof treeDigest === 'function' && Array.isArray(treeDigest(path.join(good.root, 'dist')).links));
  ok('parts of two builds are refused', refused(release(undefined, { worker: '0'.repeat(16) }), /parts of two builds/));
  ok('a build from another commit, and one from uncommitted changes', refused(release(undefined, { commit: 'b'.repeat(12) }), /made from another commit/) && refused(release(undefined, { commit: SHA.slice(0, 12) + '-dirty' }), /uncommitted changes/));
  ok('a report that is not CERTIFIED, for another commit, or over uncommitted changes', refused(release(undefined, { verdict: 'INCOMPLETE', stage: 'SKIP' }), /report is not CERTIFIED/) && refused(release(undefined, { reportCommit: 'bbbbbbb' }), /report is for another commit/)
     && refused(release(undefined, { note: '  (UNCOMMITTED CHANGES — x)' }), /measured uncommitted/));
  const red = green.map((r, i) => (i === 1 ? { ...r, conclusion: 'failure' } : r));
  ok('a required CI job that failed is refused, though a second run of it passed', refused(release(undefined, { runs: red.concat(green) }), /required job logic failed/) && refused(release(undefined, { runs: green.concat(red) }), /required job logic failed/));
  ok('one still running, or missing, leaves it INCOMPLETE', open(release(undefined, { runs: green.map((r, i) => (i ? r : { ...r, status: 'in_progress', conclusion: null })) }), /syntax did not run to success/) && open(release(undefined, { runs: green.slice(1) }), /syntax missing/));
  ok('and so does a GitHub that does not answer', open(release(undefined, { gh: () => { throw new Error('zq'); } }), /no CI run recorded/));
  ok('no known version to go back to leaves it INCOMPLETE', open(release(undefined, { args: [] }), /no known-good version/));
  ok('no dist/ and no report are not a pass', refused(release(root => { fs.rmSync(path.join(root, 'dist'), { recursive: true }); fs.unlinkSync(path.join(root, 'build/release-report.md')); }), /no dist/));
  const bad = [['--live'], ['--live', 'x'], ['--zq'], ['--live', `${OLD}:0123456789abcdef`, 'more']].map(args => { const out = []; return P.main(args, { root: good.root, log: l => out.push(l) }); });
  ok('arguments it does not know are refused, exit 2', bad.every(c => c === 2), bad.join());

  /* The report is read here in the words release-check.js writes it in. */
  const rc = read('scripts/release-check.js');
  ok('release-check still writes the lines this reads, over the same digest', ['`# Release check — ${verdict}`', '`    commit    ${git.commit} on ${git.branch}${git.dirty ? \'  (UNCOMMITTED', '`root:${tree.root}  (${tree.files} files)`', '  sha256:${fileDigest(SRC)}`', '`- **${r.state}** \\`${r.id}\\` — ${r.what}`']
     .every(s => rc.includes(s)) && /require\('\.\/tree-digest\.js'\)/.test(rc) && !/function treeDigest/.test(rc));
  const pwa = read('scripts/build-pwa.js');
  ok('and build-pwa the three ids and the commit', ["  var SHELL_BUILD_ID = '__BUILD_ID__';", "  var SHELL_COMMIT = '__COMMIT__';", "var APP_BUILD_ID='${BUILD_ID}';", "const BUILD_ID  = '${BUILD_ID}';"].every(s => pwa.includes(s)));
  ok('the package schema is read from the app\'s own reader', Number.isInteger(P.packageSchema(read('src/core/bankpack.js'))), String(P.packageSchema(read('src/core/bankpack.js'))));
  ok('it runs nothing that uploads', !/wrangler|spawn|pages deploy/.test(blankComments(read('scripts/predeploy.js'))));
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
