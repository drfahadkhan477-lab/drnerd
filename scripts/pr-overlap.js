#!/usr/bin/env node
'use strict';
/*
 * Which other open pull requests are changing the same hot files, and whether this one says it owns them.
 *
 *   npm run overlap                          this branch and its uncommitted files, against every open pull request
 *   npm run overlap -- --files a.js b.js     those files, before any of them is touched
 *   npm run overlap -- --pr 123              that pull request, and the ownership line in its description
 *
 * ADVISORY. It reports and exits 0 whatever it finds; two sessions may have good reason to be in one file. It exits 2 when
 * it could not read GitHub, saying NOT MEASURED, so silence is never taken for "no overlap". With --advisory
 * (.github/workflows/pr-overlap.yml) that is a warning and exits 0 too, so a slow API cannot hold a pull request.
 *
 * THE HOT FILES ARE AGENTS.md's TABLE, "Hot-file seam map", read from it here: there is no second list to keep. In its Files
 * column each `name` is a path, a name with no folder is in the folder of the one before it, * matches within a folder, and
 * a `name` with a space in it is a command.
 *
 * WHAT IT CANNOT SEE. A pull request opened, or a file added to one, after this ran: each is reported on the later one's own
 * run. A session that has not pushed. Two changes to different files of one seam that break each other are reported as the
 * same seam, which is a reason to look and not a finding.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');

/* AGENTS.md → [{ seam, files: [glob], first }] ; throws where the table is not there, which is not "no hot files". */
function seams(text) {
  const at = text.indexOf('### Hot-file seam map');
  if (at < 0) throw new Error('AGENTS.md has no "Hot-file seam map"');
  const section = text.slice(at + 4).split(/\n#{2,3} /)[0];
  const rows = section.split('\n').filter(l => /^\|/.test(l)).slice(2).map(l => l.split('|').slice(1, -1).map(c => c.trim()));
  const out = rows.map(([seam, files, first]) => {
    let dir = '';
    return { seam, first, files: [...files.matchAll(/`([^`]+)`/g)].map(m => m[1]).filter(n => !/\s/.test(n)).map(n => {
      if (n.includes('/')) { dir = n.slice(0, n.lastIndexOf('/') + 1); return n; }
      return dir + n;
    }) };
  });
  if (!out.length || out.some(s => !s.seam || !s.files.length)) throw new Error('the seam map in AGENTS.md has no rows this can read');
  return out;
}

const matches = (glob, file) => new RegExp('^' + glob.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + '$').test(file);
/* Every seam a file is in: refassets.js is storage and Apex evidence both. */
const seamsOf = (file, map) => map.filter(x => x.files.some(g => matches(g, file))).map(x => x.seam);

/* mine: paths. others: [{ number, files }] → { hot: [{ file, seams }], same: [{ file, seams, prs }], near: [{ seam, prs }] } */
function compare(mine, others, map) {
  const hot = [...new Set(mine)].sort().map(file => ({ file, seams: seamsOf(file, map) })).filter(x => x.seams.length);
  const same = hot.map(h => ({ ...h, prs: others.filter(o => o.files.includes(h.file)).map(o => o.number) })).filter(h => h.prs.length);
  const near = [...new Set(hot.flatMap(h => h.seams))].map(seam => ({ seam, prs: others
    .filter(o => o.files.some(f => seamsOf(f, map).includes(seam)) && !same.some(s => s.seams.includes(seam) && s.prs.includes(o.number))).map(o => o.number) })).filter(n => n.prs.length);
  return { hot, same, near };
}

/* A description as GitHub shows it: what is in a comment is not there, and a comment nobody closed hides the rest. */
const shownOf = body => String(body || '').split('<!--').map((part, i) => {
  if (!i) return part;
  const end = part.indexOf('-->');
  return end < 0 ? '' : part.slice(end + 3);
}).join('').trimEnd();

/* The ownership line of a description, or null: "Owns: `a.js`, `src/ui/*.js`; overlaps: #12, #13" */
function claim(body) {
  const m = /\bOwns:[ \t]*([^\n;]*)(?:;[ \t]*overlaps:[ \t]*([^\n]*))?/i.exec(shownOf(body));
  if (!m) return null;
  return { owns: m[1].split(/[\s,]+/).map(x => x.replace(/`/g, '').replace(/\.$/, '')).filter(x => /[./]/.test(x)),
           overlaps: [...(m[2] || '').matchAll(/#(\d+)/g)].map(x => +x[1]) };
}

/* What the description leaves out → [string]; nothing is asked of a change with no hot file. */
function unclaimed(result, said) {
  if (!result.hot.length) return [];
  if (!said) return [`the description has no "Owns:" line, and ${result.hot.length} hot file(s) change: ${result.hot.map(h => h.file).join(', ')}`];
  const out = [], bare = result.hot.filter(h => !said.owns.some(g => matches(g, h.file))).map(h => h.file);
  if (bare.length) out.push(`"Owns:" does not name ${bare.join(', ')}`);
  const unnamed = [...new Set(result.same.flatMap(s => s.prs))].filter(n => !said.overlaps.includes(n));
  if (unnamed.length) out.push(`"overlaps:" does not name ${unnamed.map(n => '#' + n).join(', ')}`);
  return out;
}

const report = (result, gaps) => [
  ...result.same.map(s => `${s.file} (${s.seams.join('; ')}) is also changed by ${s.prs.map(n => '#' + n).join(', ')}: agree the merge order first`),
  ...result.near.map(n => `${n.seam}: ${n.prs.map(x => '#' + x).join(', ')} change(s) other files of this seam`),
  ...gaps,
];

/* ── GitHub, through gh, page by page: gh's own --paginate can stop after the first page behind a proxy ── */
const ghApi = route => JSON.parse(execFileSync('gh', ['api', route], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] }));
function pages(api, route) {
  const out = [];
  for (let page = 1; ; page++) {
    const got = api(`${route}${route.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    if (!Array.isArray(got)) throw new Error('GitHub answered something that is not a list');
    out.push(...got);
    if (got.length < 100) return out;
  }
}
/* A renamed file is changed under both its names. */
const filesOf = (api, repo, n) => pages(api, `repos/${repo}/pulls/${n}/files`).flatMap(f => [f.filename, f.previous_filename].filter(Boolean));

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
function localFiles() {
  const lines = s => s.split('\0').filter(Boolean);
  return [...new Set([...lines(git('diff', '--name-only', '--no-renames', '-z', 'origin/master...HEAD')), ...lines(git('diff', '--name-only', '--no-renames', '-z', 'HEAD')),
    ...lines(git('ls-files', '--others', '--exclude-standard', '-z'))])];
}
function localRepo() {
  const m = /github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?\s*$/.exec(git('remote', 'get-url', 'origin'));
  if (!m) throw new Error('origin is not a GitHub repository');
  return m[1];
}

/* File names and descriptions are other people's text: nothing in one may start a workflow command of its own. */
const escaped = s => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');

/* args → exit code. api, repo, files, agents, log: the seams the tests drive. */
function main(args, o = {}) {
  const log = o.log || (s => console.log(s)), env = o.env || process.env;
  const advisory = args.includes('--advisory');
  const at = args.indexOf('--pr'), given = args.indexOf('--files');
  const number = at >= 0 ? +args[at + 1] : null;
  const known = args.every((a, i) => a === '--advisory' || a === '--pr' || (at >= 0 && i === at + 1) || a === '--files' || (given >= 0 && i > given && !a.startsWith('--')));
  if (!known || (at >= 0 && !(Number.isInteger(number) && number > 0)) || (given >= 0 && (at >= 0 || given === args.length - 1))) {
    log('usage: node scripts/pr-overlap.js [--pr <number> | --files <path> …] [--advisory]');
    return 1;
  }
  const map = seams(o.agents != null ? o.agents : fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8'));
  let result, gaps = [], others;
  try {
    const api = o.api || ghApi, repo = o.repo || env.GITHUB_REPOSITORY || localRepo();
    const open = pages(api, `repos/${repo}/pulls?state=open`);
    const branch = number || given >= 0 ? null : (o.branch || git('rev-parse', '--abbrev-ref', 'HEAD').trim());
    /* This branch's own pull request is left out: the same branch name in a fork is somebody else's. */
    const own = p => !!branch && !!p.head && p.head.ref === branch && !!p.head.repo && p.head.repo.full_name === repo;
    others = open.filter(p => (number ? p.number !== number : !own(p))).map(p => ({ number: p.number, files: filesOf(api, repo, p.number) }));
    const mine = number ? filesOf(api, repo, number) : given >= 0 ? args.slice(given + 1).filter(a => a !== '--advisory') : (o.files || localFiles());
    result = compare(mine, others, map);
    if (number) gaps = unclaimed(result, claim(api(`repos/${repo}/pulls/${number}`).body));
  } catch (e) {
    const why = `hot-file overlap NOT MEASURED: ${String(e.message).split('\n')[0]}`;
    log(advisory ? '::warning::' + escaped(why) : why);
    return advisory ? 0 : 2;
  }
  const lines = report(result, gaps);
  log(`${result.hot.length} hot file(s) here, against ${others.length} other open pull request(s)` + (lines.length ? ':' : ': no overlap' + (number && result.hot.length ? ', and the description claims them' : '')));
  for (const l of lines) log(advisory ? '::warning::' + escaped(l) : '  - ' + l);
  return 0;
}

module.exports = { seams, matches, compare, claim, unclaimed, report, main };
if (require.main === module) process.exit(main(process.argv.slice(2)));
