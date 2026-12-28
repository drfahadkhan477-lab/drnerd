#!/usr/bin/env node
'use strict';
/*
 * Is the folder about to be uploaded the one that was measured?     npm run predeploy -- --live <sha>:<build>
 *
 * Run it on the owner's machine after npm run release and before the upload of dist/ to the private project. It uploads
 * nothing, changes nothing outside build/predeploy/, and starts no build or suite: it reads what is there, and hands it to
 * scripts/release-evidence.js, whose verdict is the exit code (0 for CERTIFIED alone).
 *
 *   the commit   HEAD, in full, and the CI jobs master requires, on that commit, asked of GitHub through gh
 *   the gate     build/release-report.md: its verdict, its commit, each step, the source digest
 *   the folder   every file in dist/, hashed; the whole must be the root the report wrote when it measured it
 *   the build    the id in the page, in app.js and in the worker: one id, from that commit, made clean
 *   the way back --live names what is deployed now: its full commit, and its build id (SYSTOLE_BUILD in the console)
 *
 * It writes evidence.json (what was found), manifest.json (each file and its SHA-256) and sbom.json (CycloneDX: what the app
 * ships that somebody else made). A figure's file name can carry a question's key, so the manifest stays in build/, which
 * is gitignored, and what is printed is counts.
 *
 * WHAT IS NOT FOUND IS NOT ASSUMED. No gh, no report, no --live: each leaves its field out, and the verdict is INCOMPLETE.
 *
 * PRIVATE ONLY. The public build seals its own inventory and has its own check of folder and project
 * (scripts/build-public.js --check-target, docs/PUBLIC-APP.md). This cannot see the Cloudflare account, nor what is typed next.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { judge, checklist, REQUIRED_JOBS, STAGES } = require('./release-evidence.js');
const { treeDigest } = require('./tree-digest.js');
const { replaceWhole } = require('./atomic.js');

const ROOT = path.join(__dirname, '..');
const PROJECT = 'systole';
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return null; } };

/* release-check.js's report → what it says, or null with no report. */
function readReport(text) {
  if (!text) return null;
  const pick = re => (re.exec(text) || [])[1];
  const commit = /^ {4}commit +([0-9a-f]{7,40}) on [^\n]*$/m.exec(text);
  const dist = /^ {4}dist +root:([0-9a-f]{16}) +\((\d+) files\)$/m.exec(text);
  return { verdict: pick(/^# Release check — (.+)$/m), commit: commit && commit[1], dirty: !!commit && /UNCOMMITTED/.test(commit[0]),
    source: pick(/^ {4}source .* sha256:([0-9a-f]{16})$/m), root: dist && dist[1], files: dist ? +dist[2] : null,
    stages: Object.fromEntries([...text.matchAll(/^- \*\*(PASS|FAIL|SKIP)\*\* `([a-z0-9-]+)`/gm)].map(m => [m[2], m[1]])) };
}

/* The three files that carry the build's id, as each carries it. */
function readBuild(dist) {
  const page = read(path.join(dist, 'index.html')) || '', app = read(path.join(dist, 'app.js')) || '', sw = read(path.join(dist, 'sw.js')) || '';
  const id = (text, name) => (new RegExp('^\\s*(?:var|const) ' + name + "\\s*=\\s*'([0-9a-f]{16})';", 'm').exec(text) || [])[1] || null;
  const commit = (/^\s*var SHELL_COMMIT = '([^']*)';/m.exec(page) || [])[1] || '';
  const at = /^([0-9a-f]{7,40})(-dirty)?$/.exec(commit);
  return { ids: { page: id(page, 'SHELL_BUILD_ID'), app: id(app, 'APP_BUILD_ID'), worker: id(sw, 'BUILD_ID') }, commit: at && at[1], dirty: at ? !!at[2] : null };
}

/* GitHub's check runs → the required jobs, by the id before the dash in each name. A commit can have two runs of a job, the
   pull request's and master's: one that failed is not outvoted by one that passed. */
function jobsOf(runs) {
  const out = {};
  for (const id of REQUIRED_JOBS) {
    const said = runs.filter(r => String(r.name).split(' — ')[0] === id).map(r => (r.status === 'completed' ? r.conclusion : 'not finished'));
    if (said.length) out[id] = said.find(c => c === 'failure') || said.find(c => c !== 'success') || 'success';
  }
  return out;
}

const packageSchema = text => { const m = /^const SCHEMA = (\d+);$/m.exec(text || ''); return m ? +m[1] : undefined; };

/* → { evidence, problems, tree }. problems are what the evidence has no field for, each of them wrong. */
function collect({ root = ROOT, sha, live, runs, schemaAt }) {
  const dist = path.join(root, 'dist'), problems = [];
  const report = readReport(read(path.join(root, 'build', 'release-report.md'))), tree = treeDigest(dist), build = tree && readBuild(dist);
  const evidence = { target: 'private', project: PROJECT, sha, stages: {}, provenance: {}, schema: { package: schemaAt(sha) } };
  if (runs) evidence.ci = { sha, jobs: jobsOf(runs) };
  if (!tree) problems.push('there is no dist/ to upload');
  else {
    const ids = Object.values(build.ids);
    if (new Set(ids).size > 1) problems.push('the page, app.js and the worker do not carry one build id: dist/ holds parts of two builds');
    evidence.build = { id: build.ids.page, commit: build.commit, dirty: build.dirty === null ? undefined : build.dirty };
    if (tree.links.length) problems.push(tree.links.length + ' link(s) in dist/: what is uploaded is not in the folder');
  }
  if (report) {
    evidence.stages = report.stages;
    evidence.provenance = { sourceDigest: report.source, distRoot: report.root || undefined };
    if (report.verdict !== 'CERTIFIED') problems.push('the gate\'s report is not CERTIFIED');
    if (!report.commit || !sha.startsWith(report.commit)) problems.push('the gate\'s report is for another commit');
    if (report.dirty) problems.push('the gate measured uncommitted changes');
    if (tree && report.root && tree.root !== report.root) problems.push('dist/ is not the folder the gate measured: it has changed since');
    if (tree && report.files !== null) evidence.coverage = { listed: report.files, hashed: Math.min(tree.files, report.files), unlisted: Math.max(0, tree.files - report.files) };
  }
  if (live) evidence.rollback = { sha: live.sha, build: live.build, schema: schemaAt(live.sha) };
  return { evidence, problems, tree };
}

/* CycloneDX 1.5, from scripts/shipped-components.json. serial and time are left out: the same release writes the same bytes. */
function sbom(root, { version, distRoot }) {
  const { createHash } = require('crypto');
  const digest = f => createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex');
  const spdx = /^(MIT|ISC|OFL-1\.1|CC0-1\.0|CC-BY-\d\.\d)$/;
  const { components } = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'shipped-components.json'), 'utf8'));
  return { bomFormat: 'CycloneDX', specVersion: '1.5', version: 1,
    metadata: { component: { type: 'application', 'bom-ref': 'systole', name: 'systole', version, properties: [{ name: 'systole:dist-root', value: distRoot || 'unknown' }] } },
    components: components.map(c => ({ type: c.type, 'bom-ref': c.purl || c.name, name: c.name, ...(c.version ? { version: c.version } : {}), ...(c.purl ? { purl: c.purl } : {}),
      licenses: [{ license: spdx.test(c.license) ? { id: c.license } : { name: c.license } }],
      components: c.files.map(f => ({ type: 'file', 'bom-ref': f, name: f, hashes: [{ alg: 'SHA-256', content: digest(f) }] })) })) };
}

function main(args, o = {}) {
  const root = o.root || ROOT, log = o.log || (s => console.log(s));
  const at = args.indexOf('--live'), said = at < 0 ? null : /^([0-9a-f]{40}):([0-9a-f]{16})$/.exec(args[at + 1] || '');
  if ((at >= 0 && !said) || args.length > (at < 0 ? 0 : 2)) { log('usage: npm run predeploy -- [--live <40-hex commit>:<16-hex build id>]   what is deployed now, to go back to'); return 2; }
  const git = o.git || ((...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  const gh = o.gh || (route => JSON.parse(execFileSync('gh', ['api', route], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] })));
  const sha = git('rev-parse', 'HEAD').trim();
  let runs = null;
  try {
    const repo = /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?\s*$/.exec(git('remote', 'get-url', 'origin'))[1];
    runs = [];
    for (let page = 1; ; page++) { const got = gh(`repos/${repo}/commits/${sha}/check-runs?per_page=100&page=${page}`).check_runs; runs.push(...got); if (got.length < 100) break; }
  } catch (_) { runs = null; log('GitHub could not be read through gh, or does not know this commit, so the CI run is not known.'); }
  const schemaAt = commit => { try { return packageSchema(git('show', `${commit}:src/core/bankpack.js`)); } catch (_) { return undefined; } };
  const { evidence, problems, tree } = collect({ root, sha, live: said && { sha: said[1], build: said[2] }, runs, schemaAt });

  const out = path.join(root, 'build', 'predeploy'), write = (name, what) => replaceWhole(path.join(out, name), JSON.stringify(what, null, 2) + '\n');
  fs.mkdirSync(out, { recursive: true });
  write('evidence.json', { ...evidence, problems });
  if (tree) write('manifest.json', { root: tree.root, files: Object.fromEntries(tree.list) });
  const bom = sbom(root, { version: JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, distRoot: tree && tree.root });
  write('sbom.json', bom);

  const r = judge(evidence, { target: 'private', project: PROJECT, sha });
  const wrong = problems.concat(r.wrong), verdict = wrong.length ? 'NOT CERTIFIED' : r.verdict;
  for (const l of checklist('private')) log('  · ' + l);
  log(`\n${verdict}   ${sha.slice(0, 12)}, ${tree ? tree.files + ' files in dist/, root ' + tree.root : 'no dist/'}, ${bom.components.length} components`);
  for (const x of wrong) log('  ✗ ' + x);
  for (const x of r.unknown) log('  – ' + x);
  if (verdict === 'CERTIFIED') { log('  To go back:'); for (const s of r.rollback.steps) log('    · ' + s); }
  log('  Written to build/predeploy/. Nothing was uploaded.' + (verdict === 'CERTIFIED' ? '' : ' Do not upload dist/ on this verdict.'));
  return verdict === 'CERTIFIED' ? 0 : 1;
}

module.exports = { readReport, readBuild, jobsOf, packageSchema, collect, sbom, main, STAGES };
if (require.main === module) process.exit(main(process.argv.slice(2)));
