#!/usr/bin/env node
'use strict';
/*
 * The pull-request path filter skips a browser job only when it should.
 *
 *   node tests/verify-cichanges-pure.js
 *
 * scripts/ci-changes.js decides which of verify.yml's two browser jobs a pull
 * request runs. A wrong "skip" is the dangerous direction — the job turns grey
 * and the change it would have caught lands — so most of this is about that:
 * the lists against the files each job really runs, every doubtful case
 * running both, and the workflow wired so a failed decision also runs both.
 * The last part runs the script itself in throwaway git repositories.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { classify, decide } = require('../scripts/ci-changes.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const ROOT = path.join(__dirname, '..');
const show = d => `public=${d.public} synthetic=${d.synthetic}`;
const is = (files, p, s) => { const d = classify(files); return d.public === p && d.synthetic === s; };

head('a pull request skips only the job its files cannot reach');
{
  const sys = ['app/systole.html', 'assets/icon.png'];
  /* The public-browser job reads both through what its suites require: the
     public build copies app/legal, the heart's levels read assets/. */
  ok('Systole shell only: both browser jobs run', is(sys, true, true), show(classify(sys)));
  ok('a legal page alone runs the public-browser job', classify(['app/legal/privacy.html']).public === true);
  ok('the bundled heart alone runs the public-browser job', classify(['assets/medical-heart/heart.glb']).public === true);
  const docs = ['docs/BUILD.md', 'README.md', 'tasks/lessons.md', '.claude/agents/planner.md'];
  ok('docs only: both browser jobs are skipped', is(docs, false, false), show(classify(docs)));
  ok('an .agents skill alone skips both browser jobs', is(['.agents/skills/systole-ipad-review/SKILL.md'], false, false),
     show(classify(['.agents/skills/systole-ipad-review/SKILL.md'])));
  ok('.agents beside docs still skips both', is(docs.concat(['.agents/environment.json']), false, false));
  ok('.agents beside the shell runs both', is(['.agents/skills/systole-design-review/SKILL.md', 'app/systole.html'], true, true));
  /* .gitignore read only by verify-engine and verify-leakguard, both in the logic job,
     which runs regardless of this decision. It used to start every browser job. */
  ok('.gitignore alone skips both browser jobs', is(['.gitignore'], false, false), show(classify(['.gitignore'])));
  ok('.gitignore beside docs still skips both', is(docs.concat(['.gitignore']), false, false));
  ok('.gitignore beside Systole code runs both', is(['.gitignore', 'app/systole.html'], true, true));
  ok('docs beside the shell run both', is(docs.concat(sys), true, true));
  /* Memorizer moved to its own repository, and its list went with it: a path
     under memorizer/ is on no list now, so it is a doubt, and runs both. */
  ok('a path under memorizer/ no longer skips the synthetic job', is(['memorizer/src/ui.js'], true, true), show(classify(['memorizer/src/ui.js'])));
  ok('the Practice Lab\'s browser suite, changed alone, runs the synthetic job: the Lab is a Systole screen now', classify(['tests/verify-lab.js']).synthetic === true, show(classify(['tests/verify-lab.js'])));
  ok('and the Lab\'s modules in src/lab/ run both', is(['src/lab/heartsounds.js'], true, true));
}

head('what a session is told skips both; a hot file never does');
{
  const told = ['.codex/config.toml', '.devcontainer/devcontainer.json', '.github/ISSUE_TEMPLATE/bug.md', '.github/pull_request_template.md', '.github/workflows/pr-overlap.yml', 'AGENTS.md', '.claude/agents/merge-refresh.md'];
  const runsAny = told.filter(f => !is([f], false, false));
  ok('agent prompts, templates, the devcontainer and the advisory workflow skip both', !runsAny.length, runsAny.join(', ') || told.length + ' files');
  ok('another workflow does not', is(['.github/workflows/verify-browser-shard.yml'], true, true) && is(['.github/workflows/new.yml'], true, true));
  const O = require('../scripts/pr-overlap.js');
  const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  const hot = tracked.filter(f => O.seams(fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8')).some(s => s.files.some(g => O.matches(g, f))));
  const quiet = hot.filter(f => !is([f], true, true));
  ok('every hot file of AGENTS.md (assembly, physiology, storage, the shell) runs both, changed alone', hot.length > 20 && !quiet.length, quiet.join(', ') || hot.length + ' files');
}

head('every doubtful case runs both');
{
  for (const f of ['src/core/fsrs.js', 'scripts/zip.js', 'scripts/build-pwa.js', 'tools/pack-content.js',
                   'tests/_render.js', 'tests/_engine.js', 'package.json', 'package-lock.json',
                   '.github/workflows/verify.yml', 'a-new-directory/file.js', 'docs.js', 'memorizer.js']) {
    ok(`${f} runs both`, is([f], true, true), show(classify([f])));
  }
  /* A .md file is docs only at the top level; a nested one is not on any list. */
  ok('a .md below the top level is not treated as docs', is(['src/notes.md'], true, true));
  ok('an empty file list runs both, rather than reading as "nothing changed"', is([], true, true));
  ok('so does a list that could not be read', is(null, true, true));
}

head('only a pull request is filtered');
{
  const docs = ['docs/BUILD.md'];
  ok('a pull request of docs skips both', show(decide('pull_request', docs)) === 'public=false synthetic=false');
  for (const ev of ['push', 'workflow_dispatch', '']) {
    ok(`a ${ev || 'missing'} event runs both, whatever changed`, show(decide(ev, docs)) === 'public=true synthetic=true');
  }
}

/* The workflow with its comments removed, so a sentence describing the wiring
   cannot stand in for the wiring. */
const yml = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'verify.yml'), 'utf8').replace(/(^|\s)#.*$/gm, '$1');
const { browserShardBody, readShardWorkflow } = require('../scripts/test-public.js');
const shardYml = readShardWorkflow(ROOT).replace(/(^|\s)#.*$/gm, '$1');
function jobBody(job) {
  const start = yml.indexOf(`\n  ${job}:\n`);
  if (start < 0) return '';
  const rest = yml.slice(start + job.length + 5);
  const next = rest.search(/\n  [A-Za-z0-9_-]+:\s*\n/);
  return next < 0 ? rest : rest.slice(0, next);
}

head('each list is held against the files the job it skips really runs');
{
  /* A file a job runs must, changed alone, run that job. Read from the
     workflow, so a suite added to a job is checked without anyone adding it
     here. */
  const runs = body => [...body.matchAll(/\bnode\s+((?:tests|scripts)\/[a-z0-9_-]+\.js)/g)].map(m => m[1]);
  const pubFiles = runs(jobBody('public-browser'));
  const synFiles = runs(browserShardBody(yml, 'synthetic-browser', shardYml));
  ok('the public-browser job’s files are found', pubFiles.length >= 2, pubFiles.join(', ') || 'none');
  ok('and the synthetic job’s', synFiles.length >= 30, synFiles.length + '');
  const pubSkipped = pubFiles.filter(f => !classify([f]).public);
  ok('every file the public-browser job runs, changed alone, runs it', pubSkipped.length === 0, pubSkipped.join(', ') || 'none');
  const synSkipped = synFiles.filter(f => !classify([f]).synthetic);
  ok('every file the synthetic job runs, changed alone, runs it', synSkipped.length === 0, synSkipped.join(', ') || 'none');
  /* synthetic-webkit is skipped on the same answer, so the same must hold
     for every file it runs. */
  const wkFiles = runs(browserShardBody(yml, 'synthetic-webkit', shardYml));
  const wkSkipped = wkFiles.filter(f => !classify([f]).synthetic);
  ok('and every file the WebKit job runs, changed alone, runs it', wkFiles.length >= 5 && wkSkipped.length === 0,
     wkSkipped.join(', ') || `${wkFiles.length} files`);
  /* The shared helpers every browser suite requires. */
  const helpers = fs.readdirSync(path.join(ROOT, 'tests')).filter(f => /^_.*\.js$/.test(f)).map(f => 'tests/' + f);
  const helperSkips = helpers.filter(f => !is([f], true, true));
  ok('every shared test helper runs both', helpers.length > 3 && helperSkips.length === 0, helperSkips.join(', ') || `${helpers.length} helpers`);
  /* The other direction: a directory the job reads, through a file it runs or
     anything that file requires, must not be skipped. Reading only the files
     the job names missed verify-bankstore's scripts/build-public.js (app/legal)
     and verify-heartasset-pure's scripts/medical-asset.js (assets/), so the
     relative requires are followed. A path is named as 'app/…', or 'app'
     handed to path.join. Read with comments blanked. */
  const { blankComments } = require('./_source.js');
  const NAMED = { app: /['"`/]app\/|join\([^)]*['"]app['"]/, assets: /['"`/]assets\/|join\([^)]*['"]assets['"]/ };
  const seen = new Set();
  const follow = rel => {
    if (seen.has(rel) || !fs.existsSync(path.join(ROOT, rel))) return;
    seen.add(rel);
    const src = blankComments(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    for (const m of src.matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
      let next = path.relative(ROOT, path.resolve(ROOT, path.dirname(rel), m[1])).split(path.sep).join('/');
      if (!/\.[cm]?js$/.test(next)) next += '.js';
      follow(next);
    }
  };
  pubFiles.forEach(follow);
  ok('following the requires reaches the public build and the heart asset',
     seen.has('scripts/build-public.js') && seen.has('scripts/medical-asset.js'), seen.size + ' files');
  const named = dir => [...seen].filter(f => NAMED[dir].test(blankComments(fs.readFileSync(path.join(ROOT, f), 'utf8'))));
  for (const dir of ['app', 'assets']) {
    const readers = named(dir);
    const probe = dir === 'app' ? 'app/legal/privacy.html' : 'assets/medical-heart/heart.glb';
    ok(`${dir}/, read by what the public-browser job runs, changed alone, runs it`,
       readers.length === 0 || classify([probe]).public === true, readers.join(', ') || 'no reader');
  }
  ok('and that reading finds such a name where there is one', named('app').length > 0 && named('assets').length > 0,
     `app: ${named('app').length}, assets: ${named('assets').length}`);
  /* docs/ is skipped, so nothing a browser job reads may be in it but the folders READ names. The suites and builds of all
     the browser jobs, with the scripts and tools they require or name, are read for a path in docs/ that is on disk; a sentence that
     cites a document ends in .md) or the like and is not one. */
  {
    const T = require('../scripts/test-public.js'), w = T.suitesFromWorkflow(yml, shardYml), all = new Set();
    const go = rel => {
      if (all.has(rel) || !fs.existsSync(path.join(ROOT, rel))) return;
      all.add(rel);
      const src = blankComments(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
      for (const m of src.matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) { const n = path.posix.join(path.posix.dirname(rel), m[1]); go(/\.[cm]?js$/.test(n) ? n : n + '.js'); }
      for (const m of src.matchAll(/['"]((?:scripts|tools)\/[a-z0-9-]+\.js)['"]|['"](scripts|tools)['"]\s*,\s*['"]([a-z0-9-]+\.js)['"]/g)) go(m[1] || m[2] + '/' + m[3]);
    };
    for (const n of [...w.browser, ...w.synthetic.suites.map(x => x.name)]) go('tests/' + n + '.js');
    for (const c of [...w.synthetic.build, ...w.split]) go(c[0]);
    const reads = new Set();
    for (const rel of all) for (const m of blankComments(fs.readFileSync(path.join(ROOT, rel), 'utf8')).matchAll(/['"`](?:\.\.\/)*(docs\/[\w./-]+)['"`]|['"]docs['"]((?:\s*,\s*['"][\w.-]+['"])+)/g)) {
      const p = m[1] || 'docs/' + [...m[2].matchAll(/['"]([\w.-]+)['"]/g)].map(x => x[1]).join('/');
      if (fs.existsSync(path.join(ROOT, p))) reads.add(fs.statSync(path.join(ROOT, p)).isDirectory() ? p + '/x.md' : p);
    }
    const missed = [...reads].filter(p => !is([p], true, true));
    ok('what a browser job reads in docs/ runs it, changed alone', reads.size >= 4 && !missed.length, missed.join(', ') || [...reads].join(', '));
  }
  /* split-build is skipped on the same answer. It names a few scripts, and the
     last, verify.js --pwa, runs more: build-pwa, the static server and the
     split build's suites. Those are read from verify.js's --pwa block, so a
     phase added there is held here too. */
  const v = fs.readFileSync(path.join(ROOT, 'scripts', 'verify.js'), 'utf8');
  const pwaBlock = v.slice(v.indexOf("if (flag('--pwa')) {"));
  const pwaFiles = [...pwaBlock.matchAll(/path\.join\(ROOT,\s*'(scripts|tests)',\s*'([a-z0-9_-]+\.js)'\)/g)].map(m => `${m[1]}/${m[2]}`);
  const splitFiles = [...new Set(runs(jobBody('split-build')).concat(pwaFiles))];
  ok('the split-build job’s files are found, with what verify.js --pwa runs',
     splitFiles.includes('scripts/verify.js') && splitFiles.includes('tests/verify-pwa.js') && splitFiles.length >= 8, splitFiles.join(', '));
  const splitSkipped = splitFiles.filter(f => !classify([f]).synthetic);
  ok('and every one of them, changed alone, runs it', splitSkipped.length === 0, splitSkipped.join(', ') || 'none');
}

head('the workflow is wired so a failed decision runs both');
{
  const pub = jobBody('public-browser'), syn = jobBody('synthetic-browser'), ch = jobBody('changes');
  ok('there is a `changes` job', ch.length > 0);
  ok('it runs the script', /\n\s+run:\s*node scripts\/ci-changes\.js\s*\n/.test(ch + '\n'));
  ok('with two commits of history, so HEAD^1 exists', /fetch-depth:\s*2\b/.test(ch));
  ok('and publishes both answers from that step',
     /public:\s*\$\{\{\s*steps\.which\.outputs\.public\s*\}\}/.test(ch) &&
     /synthetic:\s*\$\{\{\s*steps\.which\.outputs\.synthetic\s*\}\}/.test(ch) && /id:\s*which\b/.test(ch));
  /* synthetic-build makes the one build the synthetic shards download, so it
     is skipped on their answer, and they wait for it as well as for the
     decision. */
  for (const [name, body, key] of [['public-browser', pub, 'public'], ['synthetic-build', jobBody('synthetic-build'), 'synthetic'],
                                    ['synthetic-browser', syn, 'synthetic'],
                                    ['synthetic-webkit', jobBody('synthetic-webkit'), 'synthetic'],
                                    ['split-build', jobBody('split-build'), 'synthetic']]) {
    const cond = (body.match(/\n    if:\s*(.+)/) || [])[1] || '';
    ok(`${name} is in the workflow`, body.length > 0);
    const needs = (body.match(/\n    needs:\s*(\[[^\]\n]*\]|[a-z0-9-]+)\s*\n/) || [])[1] || '';
    const want = /^synthetic-(browser|webkit)$/.test(name) ? '[changes, synthetic-build]' : 'changes';
    ok(`${name} waits for the decision${want === 'changes' ? '' : ' and for the build'}`, needs === want, needs || 'no needs');
    /* `!= 'false'`: an empty output, from a changes job that failed, runs the
       job. `== 'true'` would skip it. !cancelled(): without it a failed
       dependency skips this job outright. */
    ok(`${name} is skipped only on an explicit 'false'`,
       cond.includes(`needs.changes.outputs.${key} != 'false'`) && cond.includes('!cancelled()'), cond || 'no if');
  }
  /* The jobs that must never be filtered. */
  for (const job of ['syntax', 'logic', 'build-guard']) {
    const body = jobBody(job);
    ok(`${job} does not depend on the decision`, body.length > 0 && !/needs\.changes|\n    needs:\s*\[?[^\n]*changes/.test(body));
  }
}

head('the script itself, in throwaway repositories');
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cichanges-'));
  const script = path.join(ROOT, 'scripts', 'ci-changes.js');
  const git = (cwd, ...a) => execFileSync('git', a, { cwd, stdio: 'pipe', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  const runIn = (cwd, event) => {
    const out = path.join(tmp, 'out-' + Math.random().toString(36).slice(2));
    fs.writeFileSync(out, '');
    execFileSync(process.execPath, [script], { cwd, stdio: 'pipe', env: { ...process.env, GITHUB_EVENT_NAME: event, GITHUB_OUTPUT: out } });
    return fs.readFileSync(out, 'utf8').trim().split('\n').slice(0, 2).join(' ');
  };
  const repo = (files) => {
    const d = fs.mkdtempSync(path.join(tmp, 'r-'));
    git(d, 'init', '-q');
    fs.writeFileSync(path.join(d, 'base.txt'), 'base');
    git(d, 'add', '.'); git(d, 'commit', '-qm', 'base');
    for (const f of files) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), 'x'); }
    git(d, 'add', '.'); git(d, 'commit', '-qm', 'change');
    return d;
  };
  try {
    const targeted = repo(['tests/verify-home.js', 'docs/ROADMAP.md']);
    const targetOut = path.join(tmp, 'targeted-output');
    fs.writeFileSync(targetOut, '');
    execFileSync(process.execPath, [script], { cwd: targeted, stdio: 'pipe', env: { ...process.env, GITHUB_EVENT_NAME: 'pull_request', GITHUB_OUTPUT: targetOut } });
    const targetLines = fs.readFileSync(targetOut, 'utf8').trim().split('\n');
    ok('a Home test and its documentation emit the targeted suite and one-shard matrix',
       targetLines.includes('selected=verify-home') && targetLines.includes('shards=[1]'), targetLines.join(' '));
    fs.writeFileSync(targetOut, '');
    execFileSync(process.execPath, [script], { cwd: targeted, stdio: 'pipe', env: { ...process.env, GITHUB_EVENT_NAME: 'push', GITHUB_OUTPUT: targetOut } });
    const pushLines = fs.readFileSync(targetOut, 'utf8').trim().split('\n');
    ok('the real classifier keeps the full matrix for a push', pushLines.includes('selected=all') && pushLines.includes('shards=[1,2,3,4]'), pushLines.join(' '));
    const shell = repo(['app/systole.html']);
    ok('a shell-only commit writes both true', runIn(shell, 'pull_request') === 'public=true synthetic=true', runIn(shell, 'pull_request'));
    ok('the same commit pushed to master writes both true', runIn(shell, 'push') === 'public=true synthetic=true', runIn(shell, 'push'));
    const both = repo(['app/systole.html', 'src/core/fsrs.js']);
    ok('a commit that also touches src/ writes both true', runIn(both, 'pull_request') === 'public=true synthetic=true', runIn(both, 'pull_request'));
    /* A shared file moved into app/: git names a rename by its new path only, which alone
       would skip the public-browser job although it had used the file at its old path. */
    const moved = fs.mkdtempSync(path.join(tmp, 'r-'));
    git(moved, 'init', '-q');
    fs.mkdirSync(path.join(moved, 'src', 'core'), { recursive: true });
    fs.writeFileSync(path.join(moved, 'src', 'core', 'shared.js'), Array.from({ length: 20 }, (_, i) => 'line ' + i).join('\n'));
    git(moved, 'add', '.'); git(moved, 'commit', '-qm', 'base');
    fs.mkdirSync(path.join(moved, 'app'));
    git(moved, 'mv', 'src/core/shared.js', 'app/shared.js'); git(moved, 'commit', '-qm', 'move');
    ok('a shared file moved into app/ still runs the public-browser job: the path it left counts', runIn(moved, 'pull_request') === 'public=true synthetic=true', runIn(moved, 'pull_request'));
    /* One commit, so HEAD^1 does not exist: the diff fails, and must not
       read as "nothing changed". */
    const lone = fs.mkdtempSync(path.join(tmp, 'r-'));
    git(lone, 'init', '-q'); fs.writeFileSync(path.join(lone, 'README.md'), 'x'); git(lone, 'add', '.'); git(lone, 'commit', '-qm', 'one');
    ok('a diff git cannot take writes both true', runIn(lone, 'pull_request') === 'public=true synthetic=true', runIn(lone, 'pull_request'));
  } catch (e) {
    ok('the script runs', false, String(e.message).split('\n')[0]);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

head('targeted selection is wired through the required browser jobs');
{
  const workflow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'verify.yml'), 'utf8');
  const shared = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'verify-browser-shard.yml'), 'utf8');
  for (const job of ['synthetic-browser', 'synthetic-webkit']) {
    const body = jobBody(job);
    ok(`${job} uses the selected shard matrix`, body.includes('shard: ${{ fromJSON(needs.changes.outputs.shards) }}'));
    ok(`${job} passes the selected suite`, body.includes('selected: ${{ needs.changes.outputs.selected }}'));
  }
  ok('changes exposes the selected suite and shard matrix', workflow.includes('selected: ${{ steps.which.outputs.selected }}') && workflow.includes('shards: ${{ steps.which.outputs.shards }}'));
  ok('the shared workflow passes the selection to the shard runner', shared.includes('SYSTOLE_CI_SELECTED: ${{ inputs.selected }}'));
}

head('targeted standalone test selection fails closed');
{
  const { selectedSuite } = require('../scripts/ci-changes.js');
  const select = (event, files) => typeof selectedSuite === 'function' ? selectedSuite(event, files) : null;
  ok('a physiology-test-only PR retains the full matrix because its CI engines differ', select('pull_request', ['tests/verify-physio.js']) === 'all');
  const standalone = ['verify-reflist', 'verify-home'];
  ok('each audited test selects its own suite with or without documentation',
     standalone.every(name => select('pull_request', [`tests/${name}.js`]) === name &&
       select('pull_request', ['docs/ROADMAP.md', `tests/${name}.js`]) === name));
  for (const [event, files] of [['push', ['tests/verify-physio.js']], ['workflow_dispatch', ['tests/verify-physio.js']],
    ['pull_request', ['tests/verify-home.js', 'app/systole.html']], ['pull_request', ['tests/verify-home.js', 'tests/_render.js']],
    ['pull_request', ['tests/verify-home.js', 'tests/verify-reflist.js']],
    ['pull_request', ['tests/verify-unlisted.js']], ['pull_request', []], ['pull_request', null]]) {
    ok('unrecognized or wider changes run the full matrix: ' + event + ' ' + JSON.stringify(files), select(event, files) === 'all');
  }
}

head('a manual run never holds master\'s push runs');
{
  /* A manual run's `full` job waits up to a day for the self-hosted runner, holding its run open. While the
     workflow's group was the branch alone, every push to master meanwhile waited behind it and was replaced,
     unstarted, by the next (docs/BUILD.md#a-manual-run-and-masters-push-runs). The group is read from the
     workflow with comments blanked and evaluated for each event; an expression this cannot evaluate fails. */
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'verify.yml'), 'utf8').replace(/(^|\s)#.*$/gm, '$1');
  const block = /^concurrency:\n((?:[ \t]+.*\n)+)/m.exec(wf);
  const group = block && /^[ \t]+group:[ \t]*(.+?)[ \t]*$/m.exec(block[1]);
  const evaluate = (event, ref) => group && group[1].replace(/\$\{\{\s*([^}]*?)\s*\}\}/g, (_, x) =>
    ({ 'github.workflow': 'verify', 'github.ref': ref, 'github.event_name': event })[x] ?? `<${x}?>`);
  const at = { push: evaluate('push', 'refs/heads/master'), manual: evaluate('workflow_dispatch', 'refs/heads/master'),
    push2: evaluate('push', 'refs/heads/master'), pr: evaluate('pull_request', 'refs/pull/1/merge'), pr2: evaluate('pull_request', 'refs/pull/2/merge') };
  ok('the workflow has one top-level concurrency group, and every expression in it is one this reads',
    !!group && Object.values(at).every(g => !/<.*\?>/.test(g)), group ? group[1] : 'no group');
  ok('a manual run on master is not in the group of master\'s push runs', !!group && at.manual !== at.push, JSON.stringify(at));
  ok('master\'s push runs still share one group, and each pull request has its own', !!group && at.push === at.push2 && at.pr !== at.pr2 && at.pr !== at.push);
}

head('private release staging uses only synthetic markers here');
{
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/verify.yml'), 'utf8');
  const job = require('../scripts/test-public').jobBody(workflow, 'full') || '';
  ok('only a manual master job runs the private gate without persisted credentials or uploads',
     /^    if: github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/master'$/m.test(job) &&
     /^          persist-credentials: false$/m.test(job) && /^        run: node scripts\/private-runner\.js$/m.test(job) &&
     !/upload-artifact|npm ci|SYSTOLE_SOURCE|SYSTOLE_REFS/.test(job));
  const script = path.join(ROOT, 'scripts/private-runner.js');
  const gate = fs.existsSync(script) ? require(script) : null;
  function probe(failure) {
    if (!gate) return {};
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'runner-'));
    const checkout = path.join(tmp, 'checkout'), refs = path.join(tmp, 'originals');
    const source = path.join(tmp, 'synthetic export.html');
    const names = ['refs', 'refs-images'];
    const staged = names.map(n => path.join(checkout, 'content', n));
    const inputs = names.map(n => path.join(refs, n, 'private-marker.md'));
    const calls = [], logs = [];
    try {
      fs.mkdirSync(checkout);
      fs.writeFileSync(source, 'synthetic');
      for (const file of inputs) {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, 'synthetic');
      }
      if (failure === 'empty') fs.unlinkSync(inputs[1]);
      if (failure === 'stale') fs.mkdirSync(staged[0], { recursive: true });
      const env = { SYSTOLE_SOURCE: source, SYSTOLE_REFS: refs, SYSTOLE_REFS_DIR: refs, PATH: 'local' };
      const status = gate(checkout, env, (command, args, options) => {
        calls.push({ command, args, clean: staged.every(d => !fs.existsSync(d)) &&
          !Object.keys(options.env).some(k => /^SYSTOLE_/i.test(k)) && options.env.PATH === 'local',
          ready: staged.every(d => fs.existsSync(path.join(d, 'private-marker.md'))) });
        return { status: failure === calls.length ? 9 : 0 };
      }, line => logs.push(line));
      return { status, calls, clean: staged.every(d => !fs.existsSync(d)),
        safe: !logs.join('').includes(tmp) && !logs.join('').includes('private-marker') &&
          fs.existsSync(source) && fs.existsSync(inputs[0]) && (failure === 'empty' || fs.existsSync(inputs[1])),
        stale: fs.existsSync(staged[0]), source };
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  const pass = probe();
  ok('both installers run before staging without private environment paths or npm install scripts',
     pass.calls?.length === 3 && pass.calls.slice(0, 2).every(c => c.clean) &&
     pass.calls[0].command === 'npm' && pass.calls[0].args.includes('--ignore-scripts') &&
     pass.calls[0].args[0] === 'ci' && pass.calls[1].command === process.execPath &&
     pass.calls[1].args.join(' ') === 'node_modules/playwright/cli.js install chromium webkit');
  ok('release sees both staged markers and the export argument, then removes only its copies',
     pass.status === 0 && pass.calls[2]?.ready && pass.calls[2].command === process.execPath &&
     pass.calls[2].args.join(' ') === 'scripts/release-check.js ' + pass.source && pass.clean && pass.safe);
  for (const failure of [1, 2, 3]) {
    const result = probe(failure);
    ok('failure at command ' + failure + ' stops the job and leaves no staged copies',
       result.status === 9 && result.calls.length === failure && result.clean && result.safe);
  }
  const empty = probe('empty'), stale = probe('stale');
  ok('an empty image directory fails before release and cleans up partial staging',
     empty.status === 1 && empty.calls.length === 2 && empty.clean && empty.safe);
  ok('a stale staging directory blocks installation and is never deleted',
     stale.status === 1 && !stale.calls.length && stale.stale && stale.safe);
}

/* scripts/pr-overlap.js, the other thing said of a pull request from its file list. It warns and never blocks, so what matters
   is that it cannot be quiet by mistake: over a table it did not read, or a GitHub that did not answer. */
head('two pull requests in one hot file are told of each other');
{
  const O = require('../scripts/pr-overlap.js');
  const agents = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');
  const map = O.seams(agents);
  const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(f => f && fs.existsSync(path.join(ROOT, f)));
  const empty = map.flatMap(s => s.files.filter(g => !tracked.some(f => O.matches(g, f))));
  ok('every name in the seam map is a file that is there', !empty.length, empty.join(', ') || `${map.length} seams, ${map.flatMap(s => s.files).length} names`);
  const known = require('./_targets.js'), named = map.flatMap(s => [...s.first.matchAll(/`([a-z0-9-]+)`/g)].map(m => m[1].replace(/^verify-/, '')));
  const nosuch = named.filter(n => !known.tagsOf(n).length);
  ok('and every suite it says to run first is one', named.length > 0 && !nosuch.length, nosuch.join(', ') || named.length + ' named');
  const throws = f => { try { f(); return false; } catch (_) { return true; } };
  ok('a guide with no table, or one it cannot read, is an error and not an empty list', throws(() => O.seams('# x')) && throws(() => O.seams('### Hot-file seam map\n\n| Seam | Files | Run |\n|---|---|---|\n| A | none | x |\n')));

  const T = O.seams('### Hot-file seam map\n\n| Seam | Files | Run |\n|---|---|---|\n| Zq | `src/a.js`, `b*.js`; `lib/c.js` (then `tools/x.js --write`) | `y` |\n| Two | `two.js` | `y` |\n\n## Next\n| not | `src/z.js` | a row |\n');
  ok('a name with no folder is in the one before it, a command is not a file, and the table ends with its section', JSON.stringify(T.map(s => s.files)) === '[["src/a.js","src/b*.js","lib/c.js"],["two.js"]]', JSON.stringify(T.map(s => s.files)));
  ok('* stays within a folder, and a dot is a dot', O.matches('src/b*.js', 'src/bcd.js') && !O.matches('src/b*.js', 'src/b/c.js') && !O.matches('src/a.js', 'src/axjs'));
  const r = O.compare(['src/a.js', 'docs/x.md'], [{ number: 7, files: ['src/a.js', 'src/bb.js'] }, { number: 8, files: ['src/bc.js'] }, { number: 9, files: ['docs/x.md', 'two.js'] }], T);
  ok('the same hot file is named with its pull request, another file of the seam apart from it, and nothing else', JSON.stringify([r.same, r.near]) === '[[{"file":"src/a.js","seams":["Zq"],"prs":[7]}],[{"seam":"Zq","prs":[8]}]]', JSON.stringify([r.same, r.near]));

  const two = O.compare(['src/core/refassets.js'], [{ number: 5, files: ['src/core/apexcontext.js'] }, { number: 6, files: ['src/core/bankstore.js'] }], map).near;
  ok('a file in two seams is compared in both', JSON.stringify(two.map(n => n.prs)) === '[[6],[5]]', JSON.stringify(two));

  const said = b => O.unclaimed(r, O.claim(b));
  ok('a claim that names the file and the pull request leaves nothing to say', !said('- Affected areas: Owns: `src/a.js`, `lib/*.js`; overlaps: #7').length && !said('Owns: src/*.js; overlaps: #7, #12').length);
  ok('no claim, a claim of another file and an overlap left out are each said', /no "Owns:"/.test(said('nothing').join()) && /does not name src\/a\.js/.test(said('Owns: `lib/c.js`; overlaps: #7').join()) && /does not name #7/.test(said('Owns: `src/a.js`; overlaps: none').join()));
  ok('the template\'s own comment is not a claim', /no "Owns:"/.test(said(fs.readFileSync(path.join(ROOT, '.github', 'pull_request_template.md'), 'utf8')).join()));
  const hides = ['<!-- Owns: `src/a.js`; overlaps: #7 -->', 'x <!-- a --> y <!-- Owns: `src/a.js`; overlaps: #7', '<!--\n\nOwns: `src/a.js`; overlaps: #7\n-->\nend'];
  ok('nor is anything in a comment, closed or not', hides.every(b => /no "Owns:"/.test(said(b).join())), hides.filter(b => !/no "Owns:"/.test(said(b).join())).join(' | '));
  ok('and a claim after a comment is one', !said('<!-- say who --> Owns: `src/a.js`; overlaps: #7').length);
  ok('and a change with no hot file is asked for none', !O.unclaimed(O.compare(['docs/x.md'], [], T), null).length);

  /* The whole run, over an invented GitHub: 101 files, so that the second page is needed to find the hot one. */
  const many = Array.from({ length: 100 }, (_, i) => ({ filename: `docs/${i}.md` })).concat({ filename: 'src/new.js', previous_filename: 'src/a.js' });
  const gh = { 'pulls?state=open': [{ number: 1 }, { number: 7 }], 'pulls/1/files': [{ filename: 'src/a.js' }], 'pulls/7/files': many };
  const api = route => { const u = route.replace('repos/o/r/', ''), page = +(/[?&]page=(\d+)/.exec(u) || [])[1], key = u.replace(/[?&]per_page=.*/, '');
    return key === 'pulls/1' ? { body: '%0A::error::zq' } : gh[key].slice((page - 1) * 100, page * 100); };
  const drive = (args, over = {}) => { const out = []; const code = O.main(args, { agents: '### Hot-file seam map\n\n| Seam | Files | Run |\n|---|---|---|\n| Zq | `src/a.js` | `y` |\n', repo: 'o/r', env: {}, api, log: l => out.push(l), ...over }); return { code, out: out.join('\n') }; };
  const full = drive(['--pr', '1']);
  ok('a hot file renamed away on another pull request\'s second page of files is found', full.code === 0 && /src\/a\.js \(Zq\) is also changed by #7/.test(full.out), full.out);
  ok('and a pull request is not told of itself', !/#1\b/.test(full.out));
  const head = (full_name, ref) => ({ ref, repo: full_name && { full_name } });
  const mine = drive([], { branch: 'fix', files: ['src/a.js'], api: route => (/pulls\?state/.test(route) ? [{ number: 1, head: head('o/r', 'fix') }, { number: 7, head: head('fork/r', 'fix') }, { number: 8, head: head(null, 'fix') }] : /pulls\/\d+\/files/.test(route) ? [{ filename: 'src/a.js' }] : null) });
  ok('this branch\'s own pull request is left out, and one from a fork with the same branch name is not', /changed by #7, #8:/.test(mine.out) && !/#1\b/.test(mine.out), mine.out);
  const down = { api: () => { throw new Error('HTTP 503\n::error::zq'); } };
  const here = drive(['--files', 'src/a.js'], down), ci = drive(['--pr', '1', '--advisory'], down);
  ok('a GitHub that does not answer is NOT MEASURED and exit 2, and in CI a warning that blocks nothing', here.code === 2 && /NOT MEASURED/.test(here.out) && ci.code === 0 && /^::warning::.*NOT MEASURED/.test(ci.out) && !/no overlap/.test(here.out + ci.out), here.out);
  const nasty = drive(['--pr', '1', '--advisory'], { agents: '### Hot-file seam map\n\n| Seam | Files | Run |\n|---|---|---|\n| Zq | `src/*` | `y` |\n', api: route => (/pulls\/1\/files/.test(route) ? [{ filename: 'src/a\n::error::zq' }] : api(route)) });
  ok('and a file name cannot start a workflow command', nasty.code === 0 && !/^::error/m.test(nasty.out), JSON.stringify(nasty.out));
  ok('an argument it does not know is refused', drive(['--pr', 'x']).code === 1 && drive(['--zq']).code === 1 && drive(['--files']).code === 1);
  const flow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'pr-overlap.yml'), 'utf8');
  ok('the workflow only reads, runs it advisory, and hears an edited description', /permissions:\n  contents: read\n  pull-requests: read\n\n/.test(flow) && !/write/.test(flow) && /--advisory/.test(flow) && /\bedited\b/.test(flow) && !/pull_request_target/.test(flow));
}

/* scripts/ci-times.js, which says whether any of this made CI faster. */
head('how long CI took is counted from the runs themselves');
{
  const { rowOf, summarise, table, passes, stepSuites, timings } = require('../scripts/ci-times.js');
  const at = s => new Date(Date.UTC(2026, 0, 1) + s * 1000).toISOString();
  const job = (name, created, started, ended, conclusion = 'success') => ({ name, conclusion, created_at: at(created), started_at: at(started), completed_at: at(ended) });
  const runs = [[10, 110], [10, 210], [20, 60], [30, 430]].map(([a, b], i) => ({ run_started_at: at(0), jobs: [job('logic — words', 0, a, b), job('split-build — x, in WebKit', 0, 5, 6 + i), job('split-build — x, in Chromium', 0, 5, 15), job('full — x', 0, 0, 9999, 'skipped')] }));
  const r = summarise(runs), logic = r.rows.find(x => x.row === 'logic');
  ok('a job is its median and range from start to end, and its wait apart', JSON.stringify(logic) === '{"row":"logic","ran":{"n":4,"median":150,"low":40,"high":400},"waited":{"n":4,"median":15,"low":10,"high":30}}', JSON.stringify(logic));
  ok('the whole run ends with its last job, and a skipped job is no time at all', JSON.stringify(r.whole) === '{"n":4,"median":160,"low":60,"high":430}' && !r.rows.some(x => x.row === 'full'), JSON.stringify(r.whole));
  ok('one job in two engines is two rows, and a shard is one of its job', rowOf('split-build — x, in WebKit') === 'split-build, WebKit' && rowOf('synthetic-webkit — the app, in WebKit, shard 2 / webkit') === 'synthetic-webkit');
  const two = (speed, second, how = 'success') => ({ jobs: [{ ...job('logic — words', 0, 0, 900), steps: [{ name: 'a suite', conclusion: 'success', started_at: at(1), completed_at: at(2) }, { name: 'the same pure suites again in New York, where', conclusion: how, started_at: at(400 * speed), completed_at: at((400 + second) * speed) }] }] });
  ok('the second pass is weighed against its own job, so a slower machine does not move it', JSON.stringify(passes([two(1, 200), two(1.5, 200), two(1, 400)])) === '[0.5,0.5,1]' && !passes([two(1, 200, 'failure'), { jobs: [job('logic — words', 0, 0, 9)] }]).length);
  const names = stepSuites(fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'verify-browser-shard.yml'), 'utf8'));
  const run = [...new Set([...fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'verify-browser-shard.yml'), 'utf8').matchAll(/run: node tests\/verify-([a-z0-9-]+)\.js/g)].map(m => m[1]))];
  ok('every suite of the shard workflow is known by the name of its step', run.length > 50 && run.every(n => Object.values(names).includes(n)), run.filter(n => !Object.values(names).includes(n)).join(', ') || run.length + ' suites');
  const quoted = stepSuites(`      - if: x\n        name: 'it''s one: two'\n        run: node tests/verify-zq.js x\n      - if: x\n        name: plain "words"\n        run: node tests/verify-zr.js x\n`);
  ok('a step whose name YAML quotes is known by the name Actions shows', quoted["it's one: two"] === 'zq' && quoted['plain "words"'] === 'zr', JSON.stringify(quoted));
  const step = (name, secs, conclusion = 'success') => ({ name, conclusion, started_at: at(0), completed_at: at(secs) });
  const shard = (engine, ...steps) => ({ jobs: [{ name: `${engine === 'webkit' ? 'synthetic-webkit' : 'synthetic-browser'} — x, shard 1 / ${engine}`, conclusion: 'success', steps }] });
  const t = timings([shard('webkit', step('B', 10), step('A', 5), step('checkout', 99)), shard('webkit', step('B', 30), step('A', 50, 'skipped')), shard('webkit', step('B', 20)), shard('chromium', step('B', 900))], 'synthetic-webkit', { A: 'a', B: 'b' });
  ok('a suite\'s time is the median of its own step in its own engine, and a skipped step is no time', JSON.stringify(t) === '{"a":5,"b":20}', JSON.stringify(t));
  ok('and the table has a row for each, longest first', table(r).split('\n').length === 6 && /^\| `logic` \| 4 \| 150 \| 40–400 \| 15 \| 10–30 \|$/m.test(table(r)) && table(r).indexOf('`logic`') < table(r).indexOf('split-build'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
