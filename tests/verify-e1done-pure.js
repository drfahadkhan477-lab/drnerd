#!/usr/bin/env node
/*
 * What is left of E1, and when E1 is done (roadmap E1, part 7; docs/ARCHITECTURE.md, "What is left (E1 part 7)").
 *
 *   node tests/verify-e1done-pure.js
 *
 * Pure Node. E1's target is a shell that holds markup, slots and a boot, with the application's logic in src/. This
 * reads the shell's application script through tests/_source.js (comments blanked, positions kept) and finds every
 * function and class declared at its top level. Each must be one of:
 *   - a call into a module: one statement, which returns or makes one call on a member of a module a slot writes into
 *     the page (Page.toast, ApexWire.gemini.url), the way docs/SHELL-MAP.md calls an entry "a call into";
 *   - on STAYS, the page's own, with one of the design's four reasons (REASONS);
 *   - on PENDING, under the part 7 PR the design moves it in;
 *   - on DEAD, under the PR that removes it, with no other mention of its name anywhere in the page;
 *   - on ASKED, waiting for the owner's decision.
 * A function in none of them fails, and so does a name listed that is no longer a function of the page's own logic:
 * each part 7 PR takes its names off PENDING (or DEAD, or ASKED) as it moves them, and the list can only shrink.
 * E1 is done when PENDING, DEAD and ASKED are empty; the last line says which.
 *
 * What is measured, rather than assumed:
 *   - the reading: its functions and which are a call into a module are the ones docs/SHELL-MAP.md lists, the map
 *     having been written from a real parser (tools/shell-map.js), so this reading of the text is held to that one;
 *   - each listed name is a top-level function of the page's that is not a call into a module, and is listed once;
 *   - each reason on STAYS is one of the four, and a "join" is one statement;
 *   - each name on DEAD is named nowhere else in the page: no caller, no handler, no ACTIONS entry;
 *   - the design's table in docs/ARCHITECTURE.md gives each function the status this gives it, and the E1 panel in
 *     docs/ROADMAP.html names, under Remaining, each PR that still has a name here and none that has not.
 * It does not see a function made at the top level any other way (an assignment to window, a function inside an
 * IIFE such as the boot): those are no declaration of the script's, and the map does not list them either.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n' + t);
const J = x => JSON.stringify(x);

/* ── the decisions (docs/ARCHITECTURE.md, "What is left (E1 part 7)") ────────────────────────────────────── */
const REASONS = {
  boot: 'it is the boot',
  join: 'it is an ENV or a one-line name that joins the page to a module',
  listener: 'it installs a listener on window or document where the order of the boot matters',
  replaced: 'a browser suite replaces it from inside the page and its callers must reach the replacement',
};
const STAYS = {
  labView: 'join', apexTurnView: 'join', studyRunsView: 'join',      // the old names as views of a module's state
  apexKit: 'join', sessionsKit: 'join', annoPage: 'join',            // a kit handed to a module, as an ENV is
  apexStandingLines: 'join', apexStanding: 'join', apexDid: 'join',  // one line into ApexSignals, asked for first
};
/* Removed in a PR of their own: nothing in the page names them but their own declaration. */
const DEAD = [
  ['7b', 'dead code', []],   // done: setHomeLayout, keyMsg, cycleTheme, toggleThemeMenu and openThemeMenu removed (part 7b)
];
/* Pending part 7: each PR, in order, with what it moves. A PR takes its names off as it moves them. */
const PENDING = [
  ['7c', 'the lazy loaders', []],   // done: inkLib, figLib, loadCirculation, loadWiggers, loadHeart3d, loadClaude (Lazy)
  ['7d', 'the trace monitor', []],   // done: ECGMonitor, feedbackBlip (EcgMonitor)
  ['7e', 'the record\'s writers, the backup and the figures card', []],   // done: part 7e (Progress, Store, ReviewLog, Ink, StatsScreen)
  ['7f', 'several windows', []],   // done: refDrafted, fieldFocused, drawShared, showShared, takeShared, onProgressStorage, catchUpShared (Shared)
  ['7g', 'reading, theme and focus', []],   // done: part 7g (Page)
  ['7h', 'the Settings sheet', []],   // done: part 7h (SettingsScreen, src/app/settings.js)
  ['7i', 'the pen and its rail', []],   // done: part 7i (Ink, Rail)
  ['7j', 'the draw\'s parts and the header\'s capsule', [
   'showCrashScreen', 'settleEntrances', 'mountScrollReveal', 'buildScreen', 'mountChapterBars', 'attachEvents',
   'gnavSync', 'gnavGo', 'buildNav']],
  ['7k', 'figures and the related question', [
   'figMeasure', 'openFigure', 'openFigureFrom', 'openQuestionFigures', 'peekQuestion']],
  ['7l', 'an answer\'s bookkeeping', [
   'logAnswer', 'logRated', 'logStudyCompletion', 'bumpStreak', 'observeReviewQueue', 'reviewDeck', 'recordAnswer',
   'seedFirstCard', 'hapticAnswer', 'announceResult', 'recordResume', 'saveResume', 'clearResume']],
  ['7m', 'the ways in and out of a question', [
   'restoreQuizState', 'focusEl', 'clearAnnounce', 'markShown', 'restartQuiz', 'startAdhocQuiz', 'jumpTo', 'goHome',
   'goLab', 'goPractice', 'goLabs']],
  ['7n', 'the notes and their index', []],   // done: part 7n (RefSeed, Ranker, RefsScreen, RefImporter, RefAssets, MemoryScreen; nsSearch an arrow in NOTESEARCH_ENV)
  ['7o', 'the mock exam\'s record and the voice session', [
   'mockRead', 'mockWrite', 'mockLoad', 'mockPersist', 'mockFresh', 'apexAway', 'VOICE_SR', 'voiceAvailable',
   'voiceSay', 'voiceHear', 'voiceDock', 'startVoice', 'stopVoice', 'runVoice']],
  ['7p', 'Apex\'s wire', [
   'oneTurn', 'oneTurnClaude', 'readApexStream', 'makeStreamPainter', 'apexInstruction', 'aiCtx', 'viaRelay',
   'relayAnswered', 'relayKnown', 'apiError', 'refFiguresForHits', 'refImagesForHits']],
  ['7q', 'Apex\'s conversation and sign-in', [
   'bindChat', 'fire', 'askApex', 'askApexWhy', 'askApexMisses', 'chatFor', 'apexReady', 'toggleGrounded',
   'switchProvider', 'flushNav', 'signinLapsed', 'showSigninBar']],
  ['7r', 'Apex\'s panel', [
   'apexPanelState', 'apexPanelRestore', 'apexLocalAction', 'apexPutPanel', 'apexFigsFor', 'mountApexAvatar',
   'apexSetState', 'apexPulse', 'mountFabAvatar', 'toggleApexFull', 'apexIsFull', 'openHomeApex', 'toggleAI', 'buildAI']],
  ['7s', 'the session brain', []],   // done: syncApexBrain, apexSessionHtml, paintApexSession, toggleSessionDetail, sessionBrainTap, sessionBrainKey (SessionBrain)
  ['7t', 'Home\'s heart', [
   'setHeroLesion', 'applyHeroLesion', 'toggleHeroMechanics', 'cssColor', 'mountBullseye', 'mountHero',
   'startHeroRotation', 'heroLoadScan', 'paintHeroScanCredit', 'toggleHeroCredit', 'setHeroBeatRate',
   'paintHeroLabel']],
  ['7u', 'Home\'s pearl, question of the day and wallpaper', [
   'pearlAll', 'pearlOpen', 'pearlNext', 'dailyPaint', 'dailyAnswer', 'dailyAnother', 'duoShow', 'dailyOpen',
   'homeWallpaper', 'prefersSteampunk', 'chooseSteampunk', 'toggleAtlasMotion', 'toggleHeroMenu', 'dismissHello']],
  ['7v', 'Home\'s pager and the Brain page', [
   'brainPick', 'brainTap', 'brainKey', 'homeMotionOK', 'homePagerScroll', 'homePagerSync', 'homeMark',
   'homeFillBrain', 'homeGo', 'homeOpen', 'mountHomePager']],
  ['7w', 'the frames panel', []],   // done: openFrames, closeFrames, framesWanted (FramesPanel)
];
/* Waiting for the owner: nothing now. buildAI was here (part 4 kept it the page's as "the part that touches the page",
   which is not one of the four reasons); the owner decided it moves into ApexPanel in 7r. */
const ASKED = {};

/* ── reading the shell ────────────────────────────────────────────────────────────────────────────────── */
function readShell(html) {
  const page = blankComments(html);
  const scripts = [...page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)].filter(m => !/\bsrc\s*=/.test(m[1])).map(m => m[2]);
  const app = scripts.find(s => s.includes('@@SLOT[src:')) || '';
  const lines = app.split('\n');
  const DECL = /^(?:async\s+)?function\s*\*?\s*([\w$]+)\s*\(|^class\s+([\w$]+)|^(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:\((?:[^()]|\([^()]*\))*\)|[\w$]+)\s*=>|^(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s+)?function\b/;
  const declared = new Set([...app.matchAll(/^(?:async\s+)?function\s*\*?\s*([\w$]+)|^class\s+([\w$]+)|^(?:const|let|var)\s+([\w$]+)/gm)].map(m => m[1] || m[2] || m[3]));
  /* The names a slot writes into the page: root.X = …, window.X = …, a UMD's global, a plain script's top level. */
  const modules = new Set();
  for (const m of app.matchAll(/@@SLOT\[(src|app):([^\]]+)\]@@/g)) {
    const t = read(m[2]);
    for (const x of t.matchAll(/\b(?:root|window|globalThis|self)\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)) modules.add(x[1]);
    const umd = /globalThis\s*:\s*[\w$]+\s*\|\|\s*self\s*\)\s*\.\s*([A-Za-z_$][\w$]*)\s*=/.exec(t.slice(0, 2000));
    if (umd) modules.add(umd[1]);
    for (const x of t.matchAll(/^(?:const|var|let|function|class)\s+([A-Za-z_$][\w$]*)/gm)) modules.add(x[1]);
  }
  const items = [];
  lines.forEach((l, k) => {
    const m = l.match(DECL);
    if (!m) return;
    /* Its text runs to the next line that starts at the left edge with anything but a closing bracket. */
    let j = k + 1;
    while (j < lines.length && !/^[^\s})\]]/.test(lines[j])) j++;
    items.push({ name: m[1] || m[2] || m[3] || m[4], kind: m[2] ? 'class' : 'function', text: lines.slice(k, j).join('\n') });
  });
  for (const it of items) it.wrapper = wrapperOf(it.text, declared, modules);
  return { page, app, items };
}
const noStrings = t => t.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '""');
/* Brackets balanced, never closed before they open, and no ; outside them: one expression. */
const oneExpr = t => { let d = 0; for (const c of noStrings(t)) { if ('([{'.includes(c)) d++; else if (')]}'.includes(c) && --d < 0) return false; else if (c === ';' && d === 0) return false; } return d === 0; };
const PARAMS = '\\((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*\\)';
const CALL = '([A-Za-z_$][\\w$]*)((?:\\.[\\w$]+)+)\\((.*)\\)';
const FN = new RegExp('^(?:async\\s+)?function\\s+[\\w$]+\\s*' + PARAMS + '\\s*\\{\\s*(?:return\\s+)?' + CALL + '\\s*;?\\s*\\}$');
const ARROW = new RegExp('^(?:const|let)\\s+[\\w$]+\\s*=\\s*(?:async\\s*)?(?:' + PARAMS + '|[\\w$]+)\\s*=>\\s*(?:\\{\\s*(?:return\\s+)?' + CALL + '\\s*;?\\s*\\}|' + CALL + ')$');
function wrapperOf(text, declared, modules) {
  const t = text.replace(/\s+/g, ' ').trim().replace(/;$/, '');
  const m = t.match(FN) || t.match(ARROW);
  if (!m) return null;
  const [root, chain, args] = m.slice(1).filter(x => x !== undefined);
  return !declared.has(root) && modules.has(root) && oneExpr(args) ? root + chain : null;
}
/* One statement: a function whose body is one, or an arrow whose body is one expression. */
function oneStatement(text) {
  const t = noStrings(text.replace(/\s+/g, ' ').trim()).replace(/;$/, '');
  const arrow = /^(?:const|let)\s+[\w$]+\s*=\s*(?:async\s*)?(?:\([^]*?\)|[\w$]+)\s*=>\s*([^]*)$/.exec(t);
  if (arrow && !arrow[1].startsWith('{')) return oneExpr(arrow[1]);
  const open = t.indexOf('{', t.indexOf(')')), close = t.lastIndexOf('}');
  if (open < 0 || close < open) return false;
  const body = t.slice(open + 1, close).trim().replace(/;$/, '');
  return oneExpr(body);
}

const html = read('app/systole.html');
const { page, app, items } = readShell(html);
const byName = new Map(items.map(i => [i.name, i]));
const own = items.filter(i => !i.wrapper);
const listed = new Map();
const put = (name, where) => { if (!listed.has(name)) listed.set(name, []); listed.get(name).push(where); };
for (const [n, r] of Object.entries(STAYS)) put(n, 'stays: ' + r);
for (const [id, , names] of DEAD) for (const n of names) put(n, 'dead (' + id + ')');
for (const [id, , names] of PENDING) for (const n of names) put(n, id);
for (const [n, id] of Object.entries(ASKED)) put(n, 'asked');

head('the shell\'s top-level functions, read through tests/_source.js, are the ones the map lists');
{
  ok('the application script is found, and has top-level functions', app.length > 0 && items.length > 0, String(items.length));
  /* docs/SHELL-MAP.md is written by tools/shell-map.js from a real parser, and the pre-push hook holds it current. */
  const map = read('docs/SHELL-MAP.md');
  const entries = [...map.slice(map.indexOf('## The map')).matchAll(/^- \*\*`(?:class ([\w$]+)|([\w$]+)\([^`]*\))`\*\*(?: \(a const\)| async)* — \*([^*]+)\*/gm)]
    .map(m => ({ name: m[1] || m[2], into: /^a call into /.test(m[3]) ? m[3].replace(/^a call into /, '') : null }));
  const mapNames = entries.map(e => e.name).sort(), mine = items.map(i => i.name).sort();
  ok('the same names as the map, in either direction', J(mapNames) === J(mine),
     'only here: ' + J(mine.filter(n => !mapNames.includes(n))) + ' only the map: ' + J(mapNames.filter(n => !mine.includes(n))));
  const differ = entries.filter(e => byName.has(e.name) && (byName.get(e.name).wrapper || null) !== e.into).map(e => e.name + ' map=' + e.into + ' here=' + byName.get(e.name).wrapper);
  ok('and the same ones a call into a module, into the same member', entries.length > 0 && differ.length === 0, differ.slice(0, 6).join('; '));
}

head('every top-level function is a call into a module, or the design places it');
{
  const loose = own.filter(i => !listed.has(i.name)).map(i => i.name);
  ok('no function of the page\'s own logic that the design does not place', loose.length === 0, 'unplaced: ' + J(loose));
  const twice = [...listed].filter(([, w]) => w.length > 1).map(([n, w]) => n + ' ' + w.join(' & '));
  ok('each name is placed once', twice.length === 0, twice.join('; '));
  const stale = [...listed.keys()].filter(n => !byName.has(n) || byName.get(n).wrapper).map(n => n + (byName.has(n) ? ' is now ' + byName.get(n).wrapper : ' is gone'));
  ok('each name placed is still a function of the page\'s own logic (a PR takes off what it moved or removed)', stale.length === 0, stale.join('; '));
}

head('what stays the page\'s says why, with one of the four reasons');
{
  const bad = Object.entries(STAYS).filter(([, r]) => !(r in REASONS)).map(([n, r]) => n + ': ' + r);
  ok('each reason is one of: ' + Object.values(REASONS).join('; '), bad.length === 0, bad.join('; '));
  const long = Object.entries(STAYS).filter(([n, r]) => r === 'join' && byName.has(n) && !oneStatement(byName.get(n).text)).map(([n]) => n);
  ok('and what stays as a join is one statement', long.length === 0, J(long));
}

head('what is dead is named nowhere else in the page');
{
  /* The page with the function's own text taken out: what is left names it nowhere, as a call, a handler, an action
     or a value handed on. */
  const named = n => { const own = byName.has(n) ? byName.get(n).text : ''; const rest = own ? page.split(own).join('') : page;
    return (rest.match(new RegExp('(?<![\\w$.])' + n.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&') + '(?![\\w$])', 'g')) || []).length; };
  const alive = DEAD.flatMap(([, , names]) => names).filter(n => !byName.has(n) || named(n) !== 0).map(n => n + ' ×' + named(n));
  ok('outside its own text, the page (comments blanked) names no dead function: no caller, handler or action', alive.length === 0, alive.join('; '));
}

head('an ENV reads nothing as the script loads that the page declares below it');
{
  /* Each move hands a module an ENV, a const read as the script loads. A getter or an arrow is read when the module asks; a
     bare name (a shorthand, or key:name) is read there and then, and a const, let or class the page declares below the ENV
     is in its temporal dead zone: the script throws and the app never starts (part 7n's first MEMORY_ENV, which handed e
     as itself above `const e=`). */
  const lines = app.split('\n');
  const declAt = new Map();
  lines.forEach((l, k) => { const m = l.match(/^(?:const|let|class)\s+([\w$]+)/); if (m && !declAt.has(m[1])) declAt.set(m[1], k); });
  const late = [];
  let envs = 0;
  lines.forEach((l, k) => {
    const m = l.match(/^const\s+([\w$]+_ENV)\s*=\s*\{/);
    if (!m) return;
    envs++;
    /* The object's text, to its closing brace; then its parts at depth one. */
    const from = app.indexOf(l) + l.indexOf('{');
    let d = 0, j = from;
    const t = noStrings(app.slice(from));
    for (; j - from < t.length; j++) { const c = t[j - from]; if ('([{'.includes(c)) d++; else if (')]}'.includes(c) && --d === 0) break; }
    const body = t.slice(1, j - from);
    const parts = []; let cur = '', dd = 0;
    for (const c of body) { if ('([{'.includes(c)) dd++; else if (')]}'.includes(c)) dd--; if (c === ',' && dd === 0) { parts.push(cur); cur = ''; } else cur += c; }
    parts.push(cur);
    for (const raw of parts) {
      const q = raw.trim();
      if (!q || /^(?:get|set)\s/.test(q) || q.includes('=>') || /^\.\.\./.test(q)) continue;
      const v = (q.match(/^([A-Za-z_$][\w$]*)$/) || q.match(/^[\w$]+\s*:\s*([A-Za-z_$][\w$]*)(?:\.[\w$.]+)?$/) || [])[1];
      if (v && declAt.has(v) && declAt.get(v) > k) late.push(m[1] + ' reads ' + v + ' (declared ' + (declAt.get(v) - k) + ' lines below)');
    }
  });
  ok('each ENV is found, and none reads a const, let or class declared below it but through a getter or an arrow', envs > 20 && late.length === 0, late.join('; ') || envs + ' ENVs');
}

head('the design and the E1 panel say what this says');
{
  const arch = read('docs/ARCHITECTURE.md');
  const at = arch.indexOf('## What is left (E1 part 7)');
  const section = at < 0 ? '' : arch.slice(at, arch.indexOf('\n## ', at + 5) < 0 ? undefined : arch.indexOf('\n## ', at + 5));
  const rows = new Map([...section.matchAll(/^\| `([\w$]+)` \|[^|\n]*\|[^|\n]*\| ([^|\n]+?) \|/gm)].map(m => [m[1], m[2].trim()]));
  const want = n => (listed.get(n) || [])[0];
  const wrong = [...listed.keys()].filter(n => rows.get(n) !== want(n)).map(n => n + ': table ' + J(rows.get(n)) + ', here ' + J(want(n)));
  ok('the table in "What is left (E1 part 7)" gives each placed function the status this gives it', rows.size > 0 && wrong.length === 0, wrong.slice(0, 6).join('; '));
  /* A row the lists no longer hold is a move done: its status says so, and the function is a call into a module or gone. */
  const extra = [...rows].filter(([n]) => !listed.has(n)).filter(([n, s]) => !/^done \(7[a-z]\)$/.test(s) || (byName.has(n) && !byName.get(n).wrapper)).map(([n, s]) => n + ': ' + s);
  ok('and every other row is a move done, "done (7x)", of a function that is now a call into a module or gone', extra.length === 0, extra.join('; '));
  const panel = read('docs/ROADMAP.html');
  const e1 = panel.slice(panel.indexOf('id="e1-heading"'), panel.indexOf('</section>', panel.indexOf('id="e1-heading"')));
  const remaining = e1.slice(e1.indexOf('Remaining'));
  const named = [...new Set([...remaining.matchAll(/<b>Part (7[a-z])<\/b>/g)].map(m => m[1]))].sort();
  const open = [...new Set([...DEAD, ...PENDING].filter(([, , names]) => names.length).map(([id]) => id).concat(Object.values(ASKED)))].sort();
  ok('the E1 panel\'s Remaining names each part 7 PR with a name still placed, and no other', remaining.length > 0 && J(named) === J(open), 'panel ' + J(named) + ' here ' + J(open));
}

const left = [...DEAD, ...PENDING].reduce((n, [, , names]) => n + names.length, 0) + Object.keys(ASKED).length;
const prs = [...DEAD, ...PENDING].filter(([, , names]) => names.length).length;
console.log('\n' + (left === 0 ? 'E1 is done: every top-level function is a call into a module or stays the page\'s for a reason the design gives.'
  : `E1 is not done: ${left} functions placed by the design wait, in ${prs} part 7 PRs${Object.keys(ASKED).length ? ' and the owner\'s decision on ' + Object.keys(ASKED).join(', ') : ''}.`));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
