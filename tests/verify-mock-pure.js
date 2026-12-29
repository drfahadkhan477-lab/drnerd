#!/usr/bin/env node
/*
 * A mock exam block's screen — src/app/mock.js.
 *
 *   node tests/verify-mock-pure.js
 *
 * Pure Node, over invented blocks. The module is given the page's state and a kit and returns markup; nothing
 * in the first five parts has a page. The kit there is stand-ins: MockExam.states() hands back cells this
 * file wrote, mockClockText() says "CLOCK", mockPaceText() "PACE", mockCellLabel() "CELL n", e('x') is "E(x)",
 * so what the screen is expected to say is worked out here and never read back from the module.
 *
 * What is measured, rather than assumed:
 *   - no block, or no question: one line and the way back to Sessions;
 *   - paused: the clock stopped, time left or elapsed, the question hidden, and Resume;
 *   - the block: the clock, the place, pause, progress, answered and flagged, the pace; the question, its
 *     options with the chosen one pressed; back, flag, next or "Review and hand in"; the grid; the keys;
 *   - the summary: answered and the time, the blank and flagged as ways back, back to the block, hand in;
 *   - that it reads two names of the state and eight of the kit, and changes nothing;
 *   - the page's line, the handlers and ids the markup names, and that line over the page's own mock
 *     helpers and the real MockExam on a block made here;
 *   - working the block, moved from the page (docs/ROADMAP.md, E1), over the real MockExam, an env that writes
 *     down what it is asked and a stand-in document: choosing, flagging, moving, the summary, pausing, the
 *     repaint in place and the keys; the ten names it asks of the env, and the page's ten lines;
 *   - the clock, moved from the page too, over the real MockExam, timers and a clock held by hand: mounting the
 *     block with every render, the ticker, a tick and what it says, the paint, the stop, the two listeners, each of
 *     its own functions called by the page's name; MOCK_CLOCK over the page's four variables, and the page's lines;
 *   - starting, resuming and handing in a block, moved from the page too: dealing for the card's size, pace and
 *     chapter in the page's order, taking an open block up again, and the hand-in's order (what was handed in
 *     written before any answer is counted), its flags, history, study, report and what is said; the page's lines.
 *     That the old bodies and these behave alike on every input, with the page's names stood in for as the browser
 *     suites do, was replayed when they moved, outside this suite;
 *   - the page's readers for a block, moved to src/core/mockexam.js and handed the state they read: an id is a question
 *     only if the bank owns it; the lookup gives a chapter and a place, or null; seen is any of practised, scheduled or
 *     missed; restoring takes a question the bank has unquarantined, counts its options, and reads the last block's start
 *     only when finite; the card's chapter offers its own questions, or all with none; the question on screen is the
 *     block's current id in the bank, or null; and the page keeps the six names as one line each, and no copy.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const M = require('../src/app/mock.js').MockScreen;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + String(detail).replace(/\s+/g, ' ') : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const run = f => { try { return String(f()); } catch (err) { return 'THREW ' + err.message; } };
const g1 = (s, re) => (s.match(re) || [])[1];
const times = (html, text) => html.split(text).length - 1;

/* A block of three: the second is on screen, the first answered and flagged, the third blank. */
const CELLS = [{ n: 1, answered: true, flagged: true, current: false }, { n: 2, answered: false, flagged: false, current: true }, { n: 3, answered: false, flagged: false, current: false }];
const block = over => Object.assign({ ids: ['a', 'b', 'c'], i: 1, sel: { 0: 1 }, flag: { 0: true }, secPerQ: 90, paused: false }, over);
const Q = { s: 'the stem', o: [{ l: 'A', t: 'one' }, { l: 'B', t: 'two' }] };
const kitOf = (over, cells) => Object.assign({
  MockExam: { states: () => ({ n: 3, answered: 1, flagged: 1, cells: cells || CELLS }), pace: () => ({ status: 'behind' }), urgency: () => 'URG' },
  IMGS: { a: ['f1'], b: [] }, mockQ: () => Q, mockClockText: () => 'CLOCK', mockPaceText: () => 'PACE', mockCellLabel: c => 'CELL ' + c.n,
  e: s => 'E(' + s + ')', icon: (name, cls) => '[icon ' + name + (cls ? ' ' + cls : '') + ']', window: { innerWidth: 1194 },
}, over);
const draw = (bOver, kOver, view, cells) => run(() => M.screenHtml({ mock: bOver === null ? null : block(bOver), mockView: view || 'q' }, kitOf(kOver, cells)));
/* docs/ROADMAP.md, E2. Attribute names, read tag by tag with each value consumed whole, so text inside a value is never
   taken for a name; and the actions the markup names, in the order drawn. */
const attrsOf = tag => [...tag.replace(/^<[a-z0-9-]+/i, '').matchAll(/([^\s=>"'\/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)].map(m => m[1].toLowerCase());
const inlineOf = html => [...html.matchAll(/<[a-z][^>"']*(?:("[^"]*"|'[^']*')[^>"']*)*>/gi)].flatMap(m => attrsOf(m[0])).filter(n => /^on/.test(n));
const actionsOf = html => [...html.matchAll(/data-action="([^"]*)"/g)].map(m => m[1]);
const GONE = '<div class="mock-wrap"><div class="mock-gone"><p>No block is open.</p>\n    <button class="btn btn-next" type="button" data-action="goSessions">[icon arrow-left icon-sm] Back to Sessions</button></div></div>';

head('no block, or no question');
{
  ok('with no block open it says so, with the way back to Sessions', draw(null) === GONE, draw(null).slice(0, 80));
  ok('the same when the block has no question to show', draw({}, { mockQ: () => null }) === GONE);
}

head('paused');
{
  const html = draw({ paused: true });
  ok('it says so, and the question is hidden', html.includes('<h2>Paused</h2>') && !html.includes('the stem') && !html.includes('mock-opt'));
  ok('the clock is shown big, with its urgency, "left" for a timed block', html.includes('<div class="mock-clockbox big"><span class="mock-clock" id="mockClock" data-urgency="URG">CLOCK</span><span class="mock-clock-lab">left</span></div>'));
  ok('"elapsed" for an untimed one', draw({ paused: true, secPerQ: 0 }).includes('<span class="mock-clock-lab">elapsed</span>'));
  ok('Resume, by the mockUnpause action, and no other, and no inline handler', J(actionsOf(html)) === J(['mockUnpause']) && inlineOf(html).length === 0 && html.includes('[icon play icon-sm] Resume'));
}

head('the block');
{
  const html = draw();
  ok('the clock, as a timer that does not speak each second, with its urgency', html.includes('<span class="mock-clock" id="mockClock" role="timer" aria-live="off" data-urgency="URG">CLOCK</span><span class="mock-clock-lab">left</span>'));
  ok('the place, the pause and the progress', html.includes('<span class="q-counter">Question 2 of 3</span>') && html.includes('data-action="mockPause" aria-label="Pause the block"') && html.includes('style="transform:scaleX(0.3333)"'));
  ok('how many are answered and flagged, and the pace through e(), with its status', html.includes('<span id="mockSub">1 answered · 1 flagged</span>') && html.includes('id="mockPace" data-status="behind">E(PACE)</span>'));
  const two = draw({}, { MockExam: { states: () => ({ n: 3, answered: 2, flagged: 0, cells: CELLS }), pace: () => ({ status: 'ahead' }), urgency: () => 'URG' } });
  ok('answered and flagged are each their own count', two.includes('<span id="mockSub">2 answered · 0 flagged</span>') && two.includes('data-status="ahead"'));
  ok('no pace status when there is no pace', draw({}, { MockExam: { states: () => ({ n: 3, answered: 1, flagged: 1, cells: CELLS }), pace: () => null, urgency: () => 'URG' } }).includes('id="mockPace" data-status="">'));
  ok('the question, through e(), numbered by its place', html.includes('Question 2</div>\n      E(the stem)'));
  const opts = [...html.matchAll(/<button class="(opt mock-opt[^"]*)" type="button" data-mi="(\d)"\s+data-action="(mockPick)" aria-pressed="([^"]*)"[^>]*>\s*<span class="opt-letter">([^<]*)<\/span><span class="opt-text">([^<]*)</g)].map(m => m.slice(1));
  ok('an option for each, by index, letter and words through e(), none chosen here', J(opts) === J([['opt mock-opt', '0', 'mockPick', 'false', 'E(A)', 'E(one)'], ['opt mock-opt', '1', 'mockPick', 'false', 'E(B)', 'E(two)']]), J(opts));
  const picked = [...draw({ i: 0 }).matchAll(/class="(opt mock-opt[^"]*)"[^>]*aria-pressed="([^"]*)"/g)].map(m => [m[1], m[2]]);
  ok('the chosen option is picked and pressed', J(picked) === J([['opt mock-opt', 'false'], ['opt mock-opt picked', 'true']]), J(picked));
  ok('a figure\'s panels are marked, and the question\'s notice through e()', draw({}, { mockQ: () => Object.assign({}, Q, { imgopt: true, flag: 'N<x>' }) }).includes('class="opt mock-opt img-opt"') && draw({}, { mockQ: () => Object.assign({}, Q, { imgopt: true }) }).includes('Answer options refer to the labelled panels in the figure.</div>') && draw({}, { mockQ: () => Object.assign({}, Q, { flag: 'N<x>' }) }).includes('<span>E(N<x>)</span>'));
  const withQ = over => draw({}, { mockQ: () => Object.assign({}, Q, over) });
  const pair = h => g1(h, /(<div class="fig-pair">[\s\S]*?<div class="reading-text">)/);
  ok('a figure question\'s figure has a column of its own, the stem and options another', pair(withQ({ id: 'a', img: true })) === '<div class="fig-pair"><div class="reading-figs"><div class="fig-zone"></div></div><div class="reading-text">', pair(withQ({ id: 'a', img: true })));
  ok('no figure column for a question without a figure, whose figures are missing or whose list is empty', [{ id: 'a' }, { id: 'c', img: true }, { id: 'b', img: true }].every(o => pair(withQ(o)) === '<div class="fig-pair"><div class="fig-zone"></div><div class="reading-text">'), [{ id: 'c', img: true }, { id: 'b', img: true }].map(o => pair(withQ(o))).join(' | '));
  ok('a figure of the commentary\'s is not in a block: no column where every figure is one, and a column where one is the question\'s',
     !/reading-figs/.test(pair(withQ({ id: 'a', img: true, figafter: [0] }))) && /reading-figs/.test(draw({}, { IMGS: { a: ['f1', 'f2'] }, mockQ: () => Object.assign({}, Q, { id: 'a', img: true, figafter: [1] }) })));
  /* Where the element that opens at i closes: the end of its own </div>, counting the divs between. */
  const closeOf = (h, i) => { let depth = 0; const re = /<(\/?)div\b[^>]*>/g; re.lastIndex = i; for (let m; (m = re.exec(h));) { depth += m[1] ? -1 : 1; if (!depth) return re.lastIndex; } return -1; };
  const cols = h => { const i = h.indexOf('<div class="reading-text">'), end = closeOf(h, i), p = h.indexOf('<div class="fig-pair">'), pEnd = closeOf(h, p);
    return i < 0 || end < 0 || p < 0 ? null : { inner: h.slice(i, end), between: h.slice(end, pEnd), after: h.slice(pEnd, pEnd + 40) }; };
  const tc = [html, withQ({ id: 'a', img: true })].map(cols);
  ok('the text column holds the card, the options and the hint, and the pair closes with it, before the actions', tc.every(t => t && /^<div class="reading-text">\n    <div class="q-card/.test(t.inner) && t.inner.includes('<div class="opts" role="group"') && t.inner.includes('kb-hint') && t.between === '</div>' && /^\n    <div class="actions mock-actions">/.test(t.after)), tc.map(t => t && J(t.between) + ' ' + J(t.after)).join(' | '));
  ok('back is disabled on the first question only', /data-action="mockPrev" aria-label="Previous question" disabled>/.test(draw({ i: 0 })) && !/aria-label="Previous question" disabled/.test(html));
  ok('the flag is a toggle, pressed when this question is flagged', draw({ i: 0 }).includes('class="btn mock-flag on" id="mockFlagBtn" type="button" data-action="mockFlag" aria-pressed="true"') && html.includes('class="btn mock-flag" id="mockFlagBtn" type="button" data-action="mockFlag" aria-pressed="false"'));
  ok('"Next", and on the last question "Review and hand in"', html.includes('data-action="mockNext">Next [icon arrow-right') && draw({ i: 2 }).includes('data-action="mockNext">Review and hand in [icon arrow-right'));
  const cells = [...html.matchAll(/<button class="(mock-cell[^"]*)" type="button"\s+data-mc="(\d+)" data-action="mockGo" data-q="(\d+)" aria-label="([^"]*)"( aria-current="true")?>(\d+)<\/button>/g)].map(m => m.slice(1));
  ok('a cell for each question, marked answered, flagged and current, each going to it, named for a screen reader',
     J(cells) === J([['mock-cell done flag', '0', '0', 'CELL 1', undefined, '1'], ['mock-cell cur', '1', '1', 'CELL 2', ' aria-current="true"', '2'], ['mock-cell', '2', '2', 'CELL 3', undefined, '3']]), J(cells));
  ok('"End block", by the mockEnd action', html.includes('data-action="mockEnd">[icon check icon-sm]<span>End block</span>'));
  ok('a wide screen is told the keys; a screen under 768 is not', html.includes('Press <kbd>A</kbd>–<kbd>E</kbd> to answer') && !draw({}, { window: { innerWidth: 767 } }).includes('kb-hint') && draw({}, { window: { innerWidth: 768 } }).includes('kb-hint'));
  ok('and the hint that names keys is marked as keys (kb-keys), shown once a key is pressed', html.includes('<div class="kb-hint kbd-row kb-keys">Press <kbd>A</kbd>'));
}

head('the summary before handing in');
{
  const html = draw({}, {}, 'end');
  ok('it asks, and says how many are answered and the time left', html.includes('<h2 tabindex="-1">Hand in this block?</h2>') && html.includes('1 of 3 answered · <span class="mock-clock sm" id="mockClock" data-urgency="URG">CLOCK</span> left'));
  ok('for an untimed block, the time so far, with no urgency', draw({ secPerQ: 0 }, {}, 'end').includes('<span class="mock-clock sm" id="mockClock" data-urgency="none">CLOCK</span> so far'));
  const blank = [...(g1(html, /<b>2 not answered<\/b> — counted as wrong\s*<div class="mock-chips">([\s\S]*?)<\/div>/) || '').matchAll(/data-action="mockGo" data-q="(\d+)" aria-label="Go to question (\d+)">(\d+)</g)].map(m => m.slice(1));
  ok('the questions not answered, counted as wrong, each a way back to it', J(blank) === J([['1', '2', '2'], ['2', '3', '3']]), J(blank));
  ok('the flagged, to look at again, each a way back', html.includes('<b>1 flagged</b> — to look at again') && html.includes('<button class="mock-chip flag" type="button" data-action="mockGo" data-q="0" aria-label="Go to question 1">1</button>'));
  const all = draw({}, {}, 'end', CELLS.map(c => Object.assign({}, c, { answered: true, flagged: false })));
  ok('with every question answered and none flagged, it says so, and lists none', all.includes('<div class="mock-end-sec ok">Every question has an answer.</div>') && !all.includes('not answered</b>') && !all.includes('flagged</b>'));
  ok('back to the block, by the mockBack action, and "Hand in", by mockSubmit', html.includes('data-action="mockBack">[icon arrow-left icon-sm] Back to the block</button>') && html.includes('data-action="mockSubmit">Hand in [icon check icon-sm]</button>'));
  ok('the summary is what endHtml() draws for the same block', html === run(() => M.endHtml({ mock: block(), mockView: 'end' }, kitOf())));
}

head('it reads what it is given, and changes nothing');
const KIT_READS = new Set(), S_READS = new Set();
{
  const wrote = [];
  const watched = (o, into, name) => new Proxy(o, {
    get(t, k) { if (typeof k === 'string') into.add(k); return t[k]; },
    set(t, k) { wrote.push(name + ' set ' + String(k)); return true; },
    deleteProperty(t, k) { wrote.push(name + ' delete ' + String(k)); return true; },
    defineProperty(t, k) { wrote.push(name + ' define ' + String(k)); return true; },
  });
  const outs = [['q', {}], ['q', { paused: true }], ['end', {}]].map(([v, b]) => run(() => M.screenHtml(watched({ mock: watched(block(b), new Set(), 'block'), mockView: v, screen: 'mock', mocks: [] }, S_READS, 'S'), watched(kitOf(), KIT_READS, 'kit'))));
  const names = s => [...s].sort().join(' ');
  ok('of the state it reads the block and which view, and nothing else', !outs.some(o => o.startsWith('THREW')) && names(S_READS) === 'mock mockView', names(S_READS));
  ok('of the kit, nine names', names(KIT_READS) === 'IMGS MockExam e icon mockCellLabel mockClockText mockPaceText mockQ window', names(KIT_READS));
  ok('it sets, deletes and defines nothing on the state, the block or the kit', wrote.length === 0, wrote.join(', ') || 'nothing');
  const deep = o => { if (o && typeof o === 'object') { Object.values(o).forEach(deep); Object.freeze(o); } return o; };
  const frozen = run(() => M.screenHtml(deep({ mock: block(), mockView: 'q' }), deep(kitOf())));
  ok('given the block and the kit frozen, it draws the same screen', !frozen.startsWith('THREW') && frozen === draw(), frozen.slice(0, 60));
}

head('the page hands the module what it has, and keeps what the markup names');
{
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw);
  const count = text => page.split(text).length - 1;
  const SLOT = '@@SLOT[src:src/app/mock.js]@@';
  const LINE = 'function buildMock(){ return MockScreen.screenHtml(S,{MockExam,IMGS,mockQ,mockClockText,mockPaceText,mockCellLabel,e,icon,window}); }';
  ok('buildMock() is one line: the state and the kit', count(LINE) === 1 && count('function buildMock(') === 1);
  ok('the module is written into the page once, above that line', count(SLOT) === 1 && page.indexOf(LINE) > page.indexOf(SLOT));
  const handed = String(g1(page, /MockScreen\.screenHtml\(S,\{([^}]*)\}\); \}/));
  ok('the kit is the nine names the module was seen to ask for, each the page\'s own under its own name', KIT_READS.size === 9 && handed.split(',').sort().join(' ') === [...KIT_READS].sort().join(' '), handed);
  ok('buildMockEnd() is no longer the page\'s; the four mock helpers the ticker and keys use are', count('function buildMockEnd(') === 0 && !/[^.\w$]buildMockEnd\(/.test(page) && ['function mockQ(', 'function mockClockText(', 'function mockPaceText(', 'function mockCellLabel('].every(t => count(t) === 1));
  const WORDS = ['No block is open.', 'Hand in this block?', 'Every question has an answer.', 'Review and hand in', 'The clock is stopped and the question is hidden.'];
  ok('and the screen\'s own words are no longer in the page', WORDS.every(t => count(t) === 0), WORDS.map(t => count(t)).join(' '));
  const all = draw() + draw({ paused: true }) + draw({}, {}, 'end') + draw(null);
  const named = [...new Set(actionsOf(all))].sort();
  ok('its markup names eleven actions and carries no inline handler', J(named) === J(['goSessions', 'mockBack', 'mockEnd', 'mockFlag', 'mockGo', 'mockNext', 'mockPause', 'mockPick', 'mockPrev', 'mockSubmit', 'mockUnpause']) && inlineOf(all).length === 0, named.join(' ') + ' · ' + (inlineOf(all).join(' ') || 'no on* attribute'));
  const TABLES = ['ACTIONS', 'INPUT_ACTIONS', 'CHANGE_ACTIONS'];
  const tableOf = name => (page.match(new RegExp('const ' + name + '=\\{([\\s\\S]*?)\\n\\};')) || [])[1] || '';
  const keyed = (t, n) => (tableOf(t).match(new RegExp('(^|\\s)' + n + ':', 'g')) || []).length;
  const ENTRY = { mockPick: 'mockPick:el=>mockPick(Number(el.dataset.mi)),', mockGo: 'mockGo:el=>mockGo(Number(el.dataset.q)),', mockBack: 'mockBack:()=>mockGo(S.mock.i),', goSessions: 'goSessions:()=>goSessions(),' };
  ['mockPrev', 'mockNext', 'mockFlag', 'mockPause', 'mockUnpause', 'mockEnd', 'mockSubmit'].forEach(n => { ENTRY[n] = n + ':()=>' + n + '(),'; });
  ok('each is in the page\'s ACTIONS table once, as written, and in neither of the others: the indices read back as numbers, and back to the block reading where it is when tapped',
     named.length === 11 && named.every(n => ENTRY[n] && tableOf('ACTIONS').split(ENTRY[n]).length === 2 && keyed('ACTIONS', n) === 1 && keyed('INPUT_ACTIONS', n) === 0 && keyed('CHANGE_ACTIONS', n) === 0),
     named.map(n => n + ':' + TABLES.map(t => keyed(t, n)).join('/') + (ENTRY[n] && tableOf('ACTIONS').split(ENTRY[n]).length === 2 ? '' : ' (not as written)')).join(' '));
  const CALLS = ['goSessions', 'mockEnd', 'mockFlag', 'mockGo', 'mockNext', 'mockPause', 'mockPick', 'mockPrev', 'mockSubmit', 'mockUnpause'];
  ok('they call ten functions the page declares, once each, and the page listens for taps on the document', CALLS.every(n => count('function ' + n + '(') === 1) && count('Actions.install(document,ACTIONS);') === 1, CALLS.map(n => n + ':' + count('function ' + n + '(')).join(' '));
  const ids = ['mockClock', 'mockPace', 'mockSub', 'mockProg', 'mockFlagBtn'];
  /* All five are looked up by this module (docs/ROADMAP.md, E1), over the document it is handed: the clock's two by
     paintClock(), the three a choice or a flag repaints by paint(). The page looks up none of them. */
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'mock.js'), 'utf8'));
  const where = { mockClock: [0, 1], mockPace: [0, 1], mockSub: [0, 1], mockProg: [0, 1], mockFlagBtn: [0, 1] };
  const found = id => [count("getElementById('" + id + "')"), MOD.split("doc.getElementById('" + id + "')").length - 1];
  ok('the five elements the ticker and the keys repaint are each looked up once, by the module and not the page, and drawn once, by those ids',
     ids.every(id => J(found(id)) === J(where[id]) && times(draw(), 'id="' + id + '"') === 1), ids.map(id => id + ':' + found(id).join('+') + '/' + times(draw(), 'id="' + id + '"')).join(' '));
  ok('and the grid\'s cells by the class and the data the module finds them by', MOD.split("doc.querySelectorAll('.mock-cell')").length - 1 === 1 && MOD.split('el.dataset.mc').length - 1 === 1 && times(draw(), '<button class="mock-cell') === 3 && times(draw(), 'data-mc="') === 3);

  /* The page's own line and mock helpers, its icon() and e(), and the real MockExam, on a block made here. */
  const whole = (from, to) => { const a = page.indexOf(from); if (a < 0 || page.indexOf(from, a + 1) >= 0) return '\nthrow new Error("not in the page once: ' + from.replace(/["\\]/g, '') + '");\n'; const b = page.indexOf(to, a); return raw.slice(a, b + to.length); };
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const parts = [read('src/core/mockexam.js'), whole('function icon(name, cls){', '\n'), fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'textkit.js'), 'utf8'), whole('const e=s=>', '\n'), whole('function mockQ(){', '\n'), whole('function mockClockText(r){', '\n'),
    whole('function mockPaceText(r){', '\n'), whole('function mockCellLabel(c){', '\n'), read('src/app/mock.js'), whole('function buildMock(){', '\n')].join('\n');
  const ctx = { innerWidth: 1194, IMGS: { a: ['f1'] }, QBYID: { a: { id: 'a', img: true, s: 'A <b>stem</b>', o: [{ l: 'A', t: 'One' }, { l: 'B', t: 'Two & three' }] }, b: { id: 'b', s: 'Second', o: [{ l: 'A', t: 'x' }, { l: 'B', t: 'y' }] } },
    S: { mockView: 'q', mock: { v: 1, ids: ['a', 'b'], i: 0, far: 0, sel: { 0: 1 }, flag: {}, ms: {}, secPerQ: 90, chapter: null, startedAt: 0, elapsedMs: 30000, paused: false, done: false, submittedAt: null, expired: false, last: null } } };
  ctx.window = ctx; vm.createContext(ctx);
  const ask = code => { try { return vm.runInContext(code, ctx); } catch (err) { return 'THREW ' + err.message; } };
  const loaded = ask(parts + '\n"loaded"');
  const html = String(ask('buildMock()'));
  ok('the page\'s own line draws the block, its words escaped by the page\'s e(), its figure in a column of its own', loaded === 'loaded' && html.includes('A &lt;b&gt;stem&lt;/b&gt;') && html.includes('<span class="opt-text">Two &amp; three</span>') && html.includes('<div class="fig-pair"><div class="reading-figs"><div class="fig-zone"></div></div>'), String(loaded).slice(0, 60) + ' · ' + html.slice(0, 60));
  ok('the clock is the real one: two questions at 90 s, thirty seconds in, 2:30 left', g1(html, /id="mockClock"[^>]*>([^<]*)</) === '02:30', g1(html, /id="mockClock"[^>]*>([^<]*)</));
  ok('the grid is the real states: the first answered and current, the second not', html.includes('<button class="mock-cell done cur" type="button"') && html.includes('aria-label="Question 1, answered, current" aria-current="true">1</button>') && html.includes('aria-label="Question 2, not answered">2</button>'));
  ask('S.mockView = "end"');
  const end = String(ask('buildMock()'));
  ok('the summary over the real states: one of two answered, the second not, as a way back to it', end.includes('1 of 2 answered') && end.includes('<b>1 not answered</b>') && end.includes('data-action="mockGo" data-q="1" aria-label="Go to question 2">2</button>'));

  /* A tap, as the page takes it: the real src/core/actions.js listening on a stand-in document over the page's own
     tables, with a recording stand-in for each function they call, and as the element each button the page's own line
     drew over the real MockExam, in the order drawn. A disabled button is not tapped: a browser fires no click on one.
     The block in the stand-in context is on question 8 (index 7), which the summary drawn does not show, so Back to the
     block must read where the block is when tapped, not what was drawn. */
  ask('S.mockView = "q"');
  const onQ = String(ask('buildMock()'));
  ask('S.mock.paused = true');
  const paused = String(ask('buildMock()'));
  ask('S.mock.paused = false; S.mockView = "end"');
  const summary = String(ask('buildMock()'));
  ask('S.mock = null');
  const gone = String(ask('buildMock()'));
  const tcalls = [];
  const tctx = { tcalls }; tctx.window = tctx; vm.createContext(tctx);
  const tables = TABLES.map(t => (page.match(new RegExp('const ' + t + '=\\{[\\s\\S]*?\\n\\};')) || ['const ' + t + '={};'])[0].replace(/^const /, 'var ')).join('\n');
  const called = [...new Set([...tables.matchAll(/([A-Za-z_$][\w$]*)\(/g)].map(m => m[1]))].filter(n => n !== 'Number');
  vm.runInContext(read('src/core/actions.js') + '\nvar S={chapter:null, mock:{i:7}}, offlineJob={busy:false};\n'
    + called.map(n => `function ${n}(){ tcalls.push(${J(n)} + (arguments.length ? " " + JSON.stringify([].slice.call(arguments)) : "")); }`).join('\n') + '\n' + tables
    + '\nvar listeners=[]; var doc={ addEventListener:(t,f)=>listeners.push([t,f]), removeEventListener(){}, contains:()=>true };\nActions.install(doc,ACTIONS);\nActions.install(doc,INPUT_ACTIONS,"input");\nActions.install(doc,CHANGE_ACTIONS,"change");', tctx);
  const tapAll = h => { tcalls.length = 0; [...h.matchAll(/<button\b([^>]*)>/g)].forEach(m => {
    if (/\sdisabled(\s|$|>)/.test(m[1] + ' ')) return;
    const at = Object.fromEntries([...m[1].matchAll(/([a-z-]+)="([^"]*)"/g)].map(x => [x[1], x[2]]));
    const dataset = Object.fromEntries(Object.keys(at).filter(k => k.startsWith('data-')).map(k => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), at[k]]));
    const el = { nodeType: 1, dataset, getAttribute: k => (k in at ? at[k] : null), closest: sel => (sel === '[data-action]' && 'data-action' in at ? el : null) };
    tctx.listeners.filter(l => l[0] === 'click').forEach(l => l[1]({ type: 'click', target: el })); }); return tcalls.slice(); };
  const tq = tapAll(onQ), tp = tapAll(paused), ts = tapAll(summary), tg = tapAll(gone);
  ok('tapped through the real Actions and the page\'s tables, on the first question: Pause, each option by its index as a number, Flag, Next, End block, and each cell to its question (Back is disabled there)',
     J(tq) === J(['mockPause', 'mockPick [0]', 'mockPick [1]', 'mockFlag', 'mockNext', 'mockEnd', 'mockGo [0]', 'mockGo [1]']), J(tq));
  ok('paused: Resume; the summary: the question not answered, Back to the block at the question it is on when tapped, and Hand in; with no block: back to Sessions',
     J(tp) === J(['mockUnpause']) && J(ts) === J(['mockGo [1]', 'mockGo [7]', 'mockSubmit']) && J(tg) === J(['goSessions']), J([tp, ts, tg]));
}

head('working the block: choices, flags, the way between questions, pausing, the repaint and the keys (docs/ROADMAP.md, E1)');
{
  /* The module's ten over the real MockExam, an env that writes down what it is asked, in order, and a stand-in document
     whose options, flag, count, bar and cells say what they were told. The block is three questions, a, b and c, of
     three, three and two options; the clock reads 1000 and then 1600. Every answer is worked out here. */
  const W = require('../src/app/mock.js').MockScreen;
  const REAL = require('../src/core/mockexam.js').MockExam;
  const BANK = { a: { o: [1, 2, 3] }, b: { o: [1, 2, 3] }, c: { o: [1, 2] } };
  const realNow = Date.now; let clock = 1000;
  const make = o => {
    o = o || {}; const log = [];
    const r = REAL.start({ ids: ['a', 'b', 'c'], secPerQ: 60, now: 0 }); if (o.i) r.i = r.far = o.i;
    const S = Object.assign({ mock: r, mockView: 'q', screen: 'mock' }, o.S || {});
    const env = { state: () => S, exam: () => REAL, q: () => (S.mock ? BANK[S.mock.ids[S.mock.i]] : null), persist: () => log.push('persist'), fresh: () => log.push('fresh'),
      render: () => log.push('render ' + S.mockView), top: () => log.push('top'), focus: sel => log.push('focus ' + sel), label: c => 'L' + c.n + (c.answered ? 'a' : '') + (c.flagged ? 'f' : '') + (c.current ? 'c' : '') };
    return { S, r, env, log };
  };
  const cls = () => { const set = new Set(); return { set, toggle: (c, on) => (on ? set.add(c) : set.delete(c)), has: c => set.has(c) }; };
  const el = extra => Object.assign({ classList: cls(), attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, style: {}, textContent: '' }, extra || {});
  const pageOf = () => {
    const opts = [0, 1, 2].map(k => el({ dataset: { mi: String(k) } })), cells = [0, 1, 2, 9].map(k => el({ dataset: { mc: String(k) } }));
    const ids = { mockFlagBtn: el(), mockSub: el(), mockProg: el() };
    return { opts, cells, ids, doc: { querySelectorAll: sel => (sel === '.mock-opt' ? opts : sel === '.mock-cell' ? cells : []), getElementById: id => ids[id] || null } };
  };
  const held = f => { Date.now = () => clock; try { return f(); } finally { Date.now = realNow; } };

  /* pick() and flag() */
  let w = make(), p = pageOf();
  W.pick(p.doc, 1, w.env);
  ok('pick(): the option chosen on the question on screen, kept, and repainted in place, with no redraw', w.r.sel[0] === 1 && J(w.log) === J(['persist']) && p.opts[1].attrs['aria-pressed'] === 'true' && p.opts[1].classList.has('picked') && p.opts[0].attrs['aria-pressed'] === 'false', J([w.r.sel, w.log]));
  W.pick(p.doc, 1, w.env);
  ok('pick() of the option already chosen takes it back, and repaints', !(0 in w.r.sel) && J(w.log) === J(['persist', 'persist']) && p.opts[1].attrs['aria-pressed'] === 'false', J([w.r.sel, w.log]));
  w = make(); p = pageOf(); W.pick(p.doc, 3, w.env); const past = J(w.log);
  w = make({ S: { mockView: 'end' } }); W.pick(p.doc, 0, w.env); const offQ = J(w.log) + J(w.r.sel);
  w = make({ S: { mock: null } }); W.pick(p.doc, 0, w.env);
  ok('pick() of an option the question does not have, off the question, or with no block: nothing kept or painted', past === '[]' && offQ === '[]{}' && w.log.length === 0 && !p.opts.some(b => 'aria-pressed' in b.attrs), past + ' ' + offQ);
  w = make(); p = pageOf(); W.flag(p.doc, w.env);
  ok('flag(): the question on screen flagged, kept, the flag pressed in place', w.r.flag[0] === 1 && J(w.log) === J(['persist']) && p.ids.mockFlagBtn.classList.has('on') && p.ids.mockFlagBtn.attrs['aria-pressed'] === 'true', J([w.r.flag, w.log]));
  W.flag(p.doc, w.env);
  ok('flag() again: unflagged, and the flag let go in place', !(0 in w.r.flag) && p.ids.mockFlagBtn.attrs['aria-pressed'] === 'false' && !p.ids.mockFlagBtn.classList.has('on'), J(w.r.flag));
  w = make({ S: { mockView: 'end' } }); W.flag(pageOf().doc, w.env);
  ok('flag() off the question does nothing', w.log.length === 0 && !(0 in w.r.flag), J(w.log));
  const refused = state => { const x = make(); x.r[state] = true; const pp = pageOf(); W.flag(pp.doc, x.env); W.pick(pp.doc, 1, x.env);
    return x.log.length === 0 && !(0 in x.r.flag) && !(0 in x.r.sel) && !('aria-pressed' in pp.ids.mockFlagBtn.attrs) && !pp.opts.some(b => 'aria-pressed' in b.attrs); };
  ok('flag() and pick() on a paused block, or one handed in, which MockExam refuses: nothing kept or painted', refused('paused') && refused('done'));

  /* go(), next(), prev(), end() */
  w = make({ S: { mockView: 'end' } }); W.go(2, w.env);
  ok('go(): the question shown afresh, the block moved and kept, drawn, at its top, the keyboard on the question', w.r.i === 2 && w.r.far === 2 && w.S.mockView === 'q' && J(w.log) === J(['fresh', 'persist', 'render q', 'top', 'focus .q-card']), J(w.log));
  w = make(); W.go(0, w.env);
  ok('go() to the question already on screen: drawn afresh, nothing kept', J(w.log) === J(['fresh', 'render q', 'top', 'focus .q-card']), J(w.log));
  w = make(); W.next(w.env);
  ok('next(): the next question', w.r.i === 1 && J(w.log) === J(['fresh', 'persist', 'render q', 'top', 'focus .q-card']), J(w.log));
  w = make({ i: 2 }); W.next(w.env);
  ok('next() on the last: the summary before handing in, the keyboard on its heading', w.r.i === 2 && w.S.mockView === 'end' && J(w.log) === J(['render end', 'top', 'focus .mock-end h2']), J(w.log));
  w = make({ i: 1 }); W.prev(w.env); const back = w.r.i + J(w.log);
  w = make(); W.prev(w.env);
  ok('prev(): the one before; on the first, nothing', back === '0' + J(['fresh', 'persist', 'render q', 'top', 'focus .q-card']) && w.log.length === 0 && w.r.i === 0, back);
  w = make({ S: { mock: null } }); W.next(w.env); W.prev(w.env); W.end(w.env); W.go(1, w.env); W.pause(w.env); W.unpause(w.env);
  ok('with no block, none of next, prev, end, go, pause or unpause does anything', w.log.length === 0 && w.S.mockView === 'q', J(w.log));

  /* pause() and unpause(), over a clock stood in for */
  w = make(); w.r.last = 400; held(() => W.pause(w.env));
  ok('pause(): the clock brought up to now, then stopped, kept, drawn, the keyboard on Resume', w.r.elapsedMs === 600 && w.r.paused === true && w.r.last === null && J(w.log) === J(['persist', 'render q', 'focus .mock-paused .btn']), J([w.r.elapsedMs, w.r.paused, w.log]));
  clock = 1600; held(() => W.unpause(w.env));
  ok('unpause(): the clock running from now, kept, drawn, the keyboard on the question', w.r.paused === false && w.r.last === 1600 && w.r.elapsedMs === 600 && J(w.log.slice(3)) === J(['persist', 'render q', 'focus .q-card']), J([w.r.last, w.log]));

  /* paint() */
  w = make({ i: 1 }); w.r.sel = { 1: 2, 2: 0 }; w.r.flag = { 0: 1 }; p = pageOf(); W.paint(p.doc, w.env);
  ok('paint(): the option chosen on the question on screen marked, the others not', J(p.opts.map(b => [b.classList.has('picked'), b.attrs['aria-pressed']])) === J([[false, 'false'], [false, 'false'], [true, 'true']]), J(p.opts.map(b => b.attrs['aria-pressed'])));
  ok('paint(): this question\'s flag, the count and the bar as the block stands', !p.ids.mockFlagBtn.classList.has('on') && p.ids.mockFlagBtn.attrs['aria-pressed'] === 'false' && p.ids.mockSub.textContent === '2 answered · 1 flagged' && p.ids.mockProg.style.transform === 'scaleX(0.6667)', J([p.ids.mockSub.textContent, p.ids.mockProg.style.transform]));
  ok('paint(): each cell of the grid answered, flagged and current as the block stands, and named by the page\'s label; a cell for no question left alone',
     J(p.cells.slice(0, 3).map(c => ['done', 'flag', 'cur'].filter(x => c.classList.has(x)).join('+') + ' ' + c.attrs['aria-label'])) === J(['flag L1f', 'done+cur L2ac', 'done L3a']) && !('aria-label' in p.cells[3].attrs), J(p.cells.map(c => c.attrs['aria-label'])));
  w = make({ S: { screen: 'sessions' } }); p = pageOf(); W.paint(p.doc, w.env);
  ok('paint() off the block\'s screen touches nothing', !p.opts.some(b => 'aria-pressed' in b.attrs) && p.ids.mockSub.textContent === '' && !('aria-label' in p.cells[0].attrs));

  /* key() */
  const press = (w2, key, o) => { const ev = Object.assign({ key, metaKey: false, ctrlKey: false, altKey: false, repeat: false, prevented: 0, preventDefault() { this.prevented++; } }, o || {}); W.key(pageOf().doc, ev, w2.env); return ev.prevented; };
  w = make(); const pB = press(w, 'B');
  ok('key(): B chooses the second option, as b does, and the key goes no further', pB === 1 && w.r.sel[0] === 1, J(w.r.sel));
  w = make(); const pRep = press(w, 'a', { repeat: true });
  ok('key(): a held key goes no further but chooses nothing, so it does not choose and take back', pRep === 1 && !(0 in w.r.sel), J(w.r.sel));
  w = make({ i: 2 }); const pE = press(w, 'c');
  ok('key(): a letter past the question\'s options does nothing, and the key goes on', pE === 0 && !(2 in w.r.sel), pE);
  w = make(); const pF = press(w, 'F'), pR = press(w, 'ArrowRight'), afterR = w.r.i, pL = press(w, 'ArrowLeft');
  ok('key(): F flags; the right arrow goes on, the left goes back; each goes no further', pF === 1 && w.r.flag[0] === 1 && pR === 1 && afterR === 1 && pL === 1 && w.r.i === 0, J([pF, pR, afterR, pL, w.r.i]));
  const quiet = (o, key, ev) => { const w2 = make(o); return press(w2, key || 'a', ev) === 0 && w2.log.length === 0 && !(0 in w2.r.sel); };
  w = make(); w.r.paused = true;
  ok('key() with a modifier held, off the question, paused, with no block, or another key: nothing, and the key goes on',
     quiet({}, 'a', { metaKey: true }) && quiet({}, 'a', { ctrlKey: true }) && quiet({}, 'a', { altKey: true }) && quiet({ S: { mockView: 'end' } }) && quiet({}, 'Enter') && press(w, 'a') === 0 && !(0 in w.r.sel) && quiet({ S: { mock: null } }));

  /* What the ten ask of the env. */
  const names = new Set(); const sp = make(), spy = new Proxy(sp.env, { get: (t, k) => { names.add(String(k)); return t[k]; } }), sd = pageOf().doc;
  held(() => { W.pick(sd, 0, spy); W.flag(sd, spy); W.paint(sd, spy); W.go(1, spy); W.next(spy); W.prev(spy); W.end(spy); sp.S.mockView = 'q'; W.pause(spy); W.unpause(spy);
    W.key(sd, { key: 'b', preventDefault() {} }, spy); });
  ok('the ten ask the env for ten names and no other', J([...names].sort()) === J(['exam', 'focus', 'fresh', 'label', 'persist', 'q', 'render', 'state', 'strike', 'top']), J([...names].sort()));

  /* The page: ten one-line names over one env, the bodies gone. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1, SLOT = '@@SLOT[src:src/app/mock.js]@@';
  const LINES = ['function mockPick(i){ MockScreen.pick(document,i,MOCK_ENV); }', 'function mockFlag(){ MockScreen.flag(document,MOCK_ENV); }', 'function mockGo(j){ MockScreen.go(j,MOCK_ENV); }',
    'function mockNext(){ MockScreen.next(MOCK_ENV); }', 'function mockPrev(){ MockScreen.prev(MOCK_ENV); }', 'function mockEnd(){ MockScreen.end(MOCK_ENV); }', 'function mockPause(){ MockScreen.pause(MOCK_ENV); }',
    'function mockUnpause(){ MockScreen.unpause(MOCK_ENV); }', 'function mockPaint(){ MockScreen.paint(document,MOCK_ENV); }', 'function mockKey(ev){ MockScreen.key(document,ev,MOCK_ENV); }'];
  ok('the page keeps the ten names, each one line over the page\'s env, below the module\'s slot', LINES.every(l => count(l) === 1 && page.indexOf(l) > page.indexOf(SLOT)), LINES.map(l => count(l)).join(' '));
  const ENV = 'const MOCK_ENV={state:()=>S,exam:()=>MockExam,q:()=>mockQ(),persist:()=>mockPersist(),fresh:()=>mockFresh(),render:()=>render(),top:()=>toTop(),\n  focus:sel=>focusEl(sel),label:c=>mockCellLabel(c),strike:(ev,i)=>strike(ev,i)};';
  ok('the env lends those ten, each the page\'s own, asked when used', count(ENV) === 1 && count('const MOCK_ENV=') === 1, count(ENV) + ' env line(s)');
  const GONE = ['MockExam.select(r,i,q.o.length)', 'MockExam.toggleFlag(r)', "focusEl('.mock-end h2')", "focusEl('.mock-paused .btn')", "document.querySelectorAll('.mock-opt')", "'abcde'.indexOf(k)"];
  ok('and the bodies are no longer the page\'s', GONE.every(t => count(t) === 0), GONE.map(t => t.slice(0, 22) + ':' + count(t)).join(' '));
}

head('the clock: mounting the block, the ticker, a tick, what is said and painted, and the stop (docs/ROADMAP.md, E1)');
{
  /* The module's nine over the real MockExam, an env that writes down what it is asked (each of the clock's own functions
     by the page's name, as the page calls them), a state object like MOCK_CLOCK, timers and a clock held by hand, and a
     stand-in document. The block is ten questions at 60 s: 600 s in all, low at 300 s gone, critical at 540 s, out at 600 s,
     and a tick counts at most 15 s. Every answer is worked out here. */
  const W = require('../src/app/mock.js').MockScreen;
  const REAL = require('../src/core/mockexam.js').MockExam;
  const realNow = Date.now, realSet = global.setInterval, realClear = global.clearInterval;
  let now = 0; const intervals = [];
  const held = f => { Date.now = () => now; global.setInterval = (fn, ms) => { intervals.push({ fn, ms, live: true }); return intervals.length; };
    global.clearInterval = id => { if (intervals[id - 1]) intervals[id - 1].live = false; };
    try { return f(); } finally { Date.now = realNow; global.setInterval = realSet; global.clearInterval = realClear; } };
  const ids = Array.from({ length: 10 }, (_, k) => 'q' + k);
  const make = o => {
    o = o || {}; const log = [];
    const S = Object.assign({ screen: 'mock', mock: REAL.start({ ids, secPerQ: 60, now: 0 }) }, o.S || {});
    const st = Object.assign({ timer: null, beat: 0, said: { five: false, one: false }, apex: null }, o.st || {});
    const env = { state: () => S, exam: () => REAL, clock: () => st, persist: () => log.push('persist'), startTicker: () => log.push('startTicker'), stopTicker: () => log.push('stopTicker'),
      leave: () => log.push('leave'), tick: () => log.push('tick'), say: t => log.push('say ' + t), paintClock: () => log.push('paintClock'), submit: x => log.push('submit ' + x),
      stop: () => log.push('stop'), clockText: r => 'CLOCK ' + r.elapsedMs, paceText: r => 'PACE ' + r.far, toast: m => log.push('toast ' + m) };
    return { S, st, env, log };
  };
  const classes = init => { const set = new Set(init || []); return { set, contains: c => set.has(c), add: c => set.add(c), remove: (...cs) => cs.forEach(c => set.delete(c)) }; };
  const docOf = o => {
    o = o || {}; const attrs = Object.assign({}, o.attrs || {}), said = [];
    const html = { hasAttribute: k => k in attrs, setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: k => { said.push('remove ' + k); delete attrs[k]; } };
    const shell = o.noShell ? null : { classList: classes(o.shell) };
    const btns = ['search', 'notes', 'echo'].map(n => ({ remove: () => said.push('removed ' + n) }));
    const bar = { querySelectorAll: sel => { said.push('bar ' + sel); return btns; } };
    const els = Object.assign({ shell, navbar: bar }, o.els || {});
    return { attrs, said, shell, doc: { documentElement: html, visibilityState: o.vis || 'visible', getElementById: id => (id in els ? els[id] : null) } };
  };
  const SEL = '[data-action="openSearch"],[data-action="goNoteSearch"],[data-action="goEcho"],[onclick="openSearch()"],[onclick="goNoteSearch()"],[onclick="goEcho()"]';

  /* mount() */
  let w = make(), d = docOf({ shell: ['ai-open', 'ai-full'] }); W.mount(d.doc, w.env);
  ok('mount() on the block\'s screen: the page marked, how Apex was left noted, Apex put away, the bar\'s three ways to the answers taken out, the ticker started by its name',
     d.attrs['data-mock'] === '1' && J(w.st.apex) === J({ open: true, full: true }) && d.shell.classList.set.size === 0 && J(d.said) === J(['bar ' + SEL, 'removed search', 'removed notes', 'removed echo']) && J(w.log) === J(['startTicker']), J([w.st.apex, d.said.slice(1), w.log]));
  w = make({ st: { apex: { open: false, full: true } } }); d = docOf({ attrs: { 'data-mock': '1' }, shell: ['ai-open'] }); W.mount(d.doc, w.env);
  ok('mount() redrawing the block: how Apex was left is not noted again', J(w.st.apex) === J({ open: false, full: true }), J(w.st.apex));
  w = make({ S: { screen: 'home' }, st: { apex: { open: true, full: true }, timer: 7 } }); d = docOf({ attrs: { 'data-mock': '1' } }); W.mount(d.doc, w.env);
  ok('mount() anywhere else, leaving the block: Apex given back as it was left, the mark taken off, the running clock left by its name',
     d.shell.classList.contains('ai-open') && d.shell.classList.contains('ai-full') && w.st.apex === null && !('data-mock' in d.attrs) && J(w.log) === J(['leave']), J([[...d.shell.classList.set], w.log]));
  w = make({ S: { mock: null } }); d = docOf({ shell: ['ai-open'] }); W.mount(d.doc, w.env);
  ok('mount() with no block, never marked: Apex left as it is, nothing left, nothing started', d.shell.classList.contains('ai-open') && w.st.apex === null && w.log.length === 0 && J(d.said) === J(['remove data-mock']), J([d.said, w.log]));
  w = make(); d = docOf({ noShell: true }); const ran = (() => { try { W.mount(d.doc, w.env); return 'ran'; } catch (err) { return 'THREW ' + err.message; } })();
  ok('mount() with no shell: marked and started, Apex not noted, nothing thrown', ran === 'ran' && d.attrs['data-mock'] === '1' && w.st.apex === null && J(w.log) === J(['startTicker']), ran);

  /* startTicker(), stopTicker(), leave(), stop() */
  intervals.length = 0; now = 5000; w = make(); held(() => W.startTicker(w.env));
  ok('startTicker(): the block taken up from now, and one tick each second, by the page\'s name', w.S.mock.last === 5000 && J(intervals.map(t => t.ms)) === J([1000]) && w.st.timer === 1, J([w.S.mock.last, intervals.map(t => t.ms)]));
  try { intervals[0].fn(); } catch (err) { w.log.push('THREW ' + err.message); }
  ok('and each tick is the page\'s mockTick(), by its name', J(w.log) === J(['tick']), J(w.log));
  held(() => W.startTicker(w.env));
  w = make({ S: { mock: null } }); held(() => W.startTicker(w.env));
  ok('startTicker() with one running, or with no block: nothing', intervals.length === 1 && w.st.timer === null, intervals.length);
  w = make({ st: { timer: 1 } }); held(() => W.stopTicker(w.env)); const stopped = !intervals[0].live && w.st.timer === null;
  w = make(); held(() => W.stopTicker(w.env));
  ok('stopTicker(): the tick stopped and forgotten; with none running, nothing', stopped && w.st.timer === null, String(stopped));
  w = make(); w.S.mock.last = 1000; now = 4000; held(() => W.leave(w.env));
  ok('leave(): the tick stopped by its name, then the block brought up to now, held and kept', J(w.log) === J(['stopTicker', 'persist']) && w.S.mock.elapsedMs === 3000 && w.S.mock.last === null, J([w.log, w.S.mock.elapsedMs]));
  w = make({ S: { mock: null } }); held(() => W.leave(w.env));
  ok('leave() with no block: only the tick stopped', J(w.log) === J(['stopTicker']), J(w.log));
  w = make(); w.S.mock.last = 1000; now = 1500; held(() => W.stop(w.env)); const st1 = w.S.mock.elapsedMs + ' ' + w.S.mock.last + ' ' + J(w.log);
  w = make({ S: { screen: 'sessions' } }); w.S.mock.last = 1000; held(() => W.stop(w.env));
  ok('stop() on the block\'s screen: brought up to now, held and kept; anywhere else, nothing', st1 === '500 null ["persist"]' && w.log.length === 0 && w.S.mock.last === 1000, st1);

  /* tick() */
  w = make({ S: { mock: null } }); W.tick(docOf().doc, 1, w.env); const t1 = J(w.log);
  w = make({ S: { screen: 'home' } }); W.tick(docOf().doc, 1, w.env);
  ok('tick() with no block stops the tick; off the block\'s screen it leaves; by their names', t1 === J(['stopTicker']) && J(w.log) === J(['leave']), t1 + ' ' + J(w.log));
  w = make(); w.S.mock.last = 0; W.tick(docOf().doc, 1000, w.env);
  ok('tick(): the second counted, the clock painted, nothing said this far from the end', w.S.mock.elapsedMs === 1000 && J(w.log) === J(['paintClock']) && w.st.beat === 1, J([w.S.mock.elapsedMs, w.log]));
  w = make(); w.S.mock.last = 0; W.tick(docOf({ vis: 'hidden' }).doc, 1000, w.env);
  ok('tick() while the page is hidden counts nothing', w.S.mock.elapsedMs === 0 && w.S.mock.last === null, w.S.mock.elapsedMs);
  w = make({ st: { beat: 4 } }); w.S.mock.last = 0; W.tick(docOf().doc, 1000, w.env);
  ok('tick(): the block kept every fifth tick', w.st.beat === 5 && J(w.log) === J(['persist', 'paintClock']), J(w.log));
  w = make(); w.S.mock.elapsedMs = 299500; w.S.mock.last = 0; W.tick(docOf().doc, 1000, w.env); W.tick(docOf().doc, 2000, w.env);
  ok('tick() crossing five minutes left says so once', J(w.log) === J(['paintClock', 'say Five minutes left.', 'paintClock']) && w.st.said.five && !w.st.said.one, J(w.log));
  w = make({ st: { said: { five: true, one: false } } }); w.S.mock.elapsedMs = 539500; w.S.mock.last = 0; W.tick(docOf().doc, 1000, w.env); W.tick(docOf().doc, 2000, w.env);
  ok('tick() crossing one minute left says so once', J(w.log) === J(['paintClock', 'say One minute left.', 'paintClock']) && w.st.said.one, J(w.log));
  w = make(); w.S.mock.elapsedMs = 599500; w.S.mock.last = 0; W.tick(docOf().doc, 1000, w.env);
  ok('tick() that runs the block out hands it in, by its name, and paints and says nothing', w.S.mock.elapsedMs === 600000 && J(w.log) === J(['submit true']), J(w.log));
  w = make(); w.S.mock.last = 0; now = 2500; held(() => W.tick(docOf().doc, undefined, w.env));
  ok('tick() with no time given reads the clock', w.S.mock.elapsedMs === 2500, w.S.mock.elapsedMs);

  /* say() and paintClock() */
  const writes = []; const live = { set textContent(v) { writes.push(v); }, get textContent() { return writes[writes.length - 1]; } };
  w = make(); W.say(docOf({ els: { srLive: live } }).doc, 'One minute left.', w.env);
  ok('say(): the live region emptied and then given the words, so they are read again, and a toast', J(writes) === J(['', 'One minute left.']) && J(w.log) === J(['toast One minute left.']), J(writes));
  w = make(); W.say(docOf().doc, 'x', w.env);
  ok('say() with no live region: the toast only', J(w.log) === J(['toast x']), J(w.log));
  const box = () => ({ textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } });
  const cb = box(), pb = box(); w = make(); w.S.mock.elapsedMs = 545000; w.S.mock.far = 0; W.paintClock(docOf({ els: { mockClock: cb, mockPace: pb } }).doc, w.env);
  ok('paintClock(): the clock\'s words and urgency, the pace\'s words and status, as the block stands', cb.textContent === 'CLOCK 545000' && cb.attrs['data-urgency'] === 'critical' && pb.textContent === 'PACE 0' && pb.attrs['data-status'] === 'behind', J([cb, pb]));
  const nb = box(), np = box(); w = make({ S: { mock: REAL.start({ ids: ['a'], secPerQ: 0, now: 0 }) } }); W.paintClock(docOf({ els: { mockClock: nb, mockPace: np } }).doc, w.env);
  ok('paintClock() of a block with no limit: no urgency, and no pace status', nb.attrs['data-urgency'] === 'none' && np.attrs['data-status'] === '', J([nb.attrs, np.attrs]));
  w = make({ S: { mock: null } }); const cc = box(); W.paintClock(docOf({ els: { mockClock: cc } }).doc, w.env);
  ok('paintClock() with no block: nothing', cc.textContent === '' && !('data-urgency' in cc.attrs));

  /* installClock() */
  const ls = []; const vdoc = { visibilityState: 'hidden', addEventListener: (t, f) => ls.push([t, f]) }, win = { addEventListener: (t, f) => ls.push(['win ' + t, f]) };
  w = make(); W.installClock(vdoc, win, w.env);
  ok('installClock(): one listener on the document for its visibility, and one on the window for the page closing', J(ls.map(l => l[0])) === J(['visibilitychange', 'win pagehide']), J(ls.map(l => l[0])));
  const fire = (k, arg) => { try { ls[k][1](arg); } catch (err) { w.log.push('THREW ' + err.message); } };
  fire(0); vdoc.visibilityState = 'visible'; now = 7000; held(() => fire(0)); fire(1, { persisted: false });
  ok('hidden, the block stopped by its name; shown again on its screen, taken up from now; closed, stopped by its name', J(w.log) === J(['stop', 'stop']) && w.S.mock.last === 7000, J([w.log, w.S.mock.last]));
  w.S.screen = 'home'; w.S.mock.last = null; now = 8000; held(() => ls[0][1]());
  ok('shown again on another screen: the block not taken up', w.S.mock.last === null, String(w.S.mock.last));

  /* What the nine ask of the env. */
  const names = new Set(); const sp = make({ st: { timer: 3, said: { five: false, one: false } } }), spy = new Proxy(sp.env, { get: (t, k) => { names.add(String(k)); return t[k]; } });
  held(() => { W.mount(docOf().doc, spy); sp.S.screen = 'home'; W.mount(docOf({ attrs: { 'data-mock': '1' } }).doc, spy); sp.S.screen = 'mock'; sp.st.timer = null; W.startTicker(spy); try { intervals[intervals.length - 1].fn(); } catch (err) { names.add('THREW ' + err.message); } W.stopTicker(spy); W.leave(spy);
    sp.S.mock.elapsedMs = 299000; sp.S.mock.last = 0; W.tick(docOf().doc, 1000, spy); sp.S.mock.elapsedMs = 599999; sp.S.mock.last = 0; W.tick(docOf().doc, 1000, spy);
    sp.S.mock = REAL.start({ ids, secPerQ: 60, now: 0 }); W.say(docOf().doc, 'x', spy); W.paintClock(docOf({ els: { mockClock: box(), mockPace: box() } }).doc, spy); W.stop(spy);
    const l2 = []; W.installClock({ visibilityState: 'visible', addEventListener: (t, f) => l2.push(f) }, { addEventListener: (t, f) => l2.push(f) }, spy); l2.forEach(f => f()); });
  const NAMES = ['clock', 'clockText', 'exam', 'leave', 'paceText', 'paintClock', 'persist', 'say', 'startTicker', 'state', 'stop', 'stopTicker', 'submit', 'tick', 'toast'];
  ok('the nine ask the env for fifteen names and no other', J([...names].sort()) === J(NAMES), J([...names].sort()));

  /* The page: eight one-line names over one env, the listeners installed once, MOCK_CLOCK over the page's four. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1, SLOT = '@@SLOT[src:src/app/mock.js]@@';
  const LINES = ['function mockMount(){ MockScreen.mount(document,MOCK_CLOCK_ENV); }', 'function mockStartTicker(){ MockScreen.startTicker(MOCK_CLOCK_ENV); }', 'function mockStopTicker(){ MockScreen.stopTicker(MOCK_CLOCK_ENV); }',
    'function mockLeave(){ MockScreen.leave(MOCK_CLOCK_ENV); }', 'function mockTick(now){ MockScreen.tick(document,now,MOCK_CLOCK_ENV); }', 'function mockSay(t){ MockScreen.say(document,t,MOCK_CLOCK_ENV); }',
    'function mockPaintClock(){ MockScreen.paintClock(document,MOCK_CLOCK_ENV); }', 'function mockStop(){ MockScreen.stop(MOCK_CLOCK_ENV); }', 'MockScreen.installClock(document,window,MOCK_CLOCK_ENV);'];
  ok('the page keeps the eight names, each one line over the page\'s env, and installs the two listeners once, below the module\'s slot', LINES.every(l => count(l) === 1 && page.indexOf(l) > page.indexOf(SLOT)), LINES.map(l => count(l)).join(' '));
  const ENV = (page.match(/const MOCK_CLOCK_ENV=\{[\s\S]*?\};/) || [''])[0];
  const LENDS = ['state:()=>S', 'exam:()=>MockExam', 'clock:()=>MOCK_CLOCK', 'persist:()=>mockPersist()', 'startTicker:()=>mockStartTicker()', 'stopTicker:()=>mockStopTicker()', 'leave:()=>mockLeave()',
    'tick:()=>mockTick()', 'say:t=>mockSay(t)', 'paintClock:()=>mockPaintClock()', 'submit:x=>mockSubmit(x)', 'stop:()=>mockStop()', 'clockText:r=>mockClockText(r)', 'paceText:r=>mockPaceText(r)', 'toast:m=>toast(m)'];
  const lent = ENV.replace(/^const MOCK_CLOCK_ENV=\{|\};$/g, '').replace(/\s*\n\s*/g, '');
  ok('the env lends the fifteen names the module asks for, each the page\'s own, its own clock\'s by their names, asked when used', count('const MOCK_CLOCK_ENV={') === 1 && LENDS.every(l => ENV.includes(l)) && lent.length === LENDS.join(',').length, lent.slice(0, 160));
  const STATE = (page.match(/const MOCK_CLOCK=\{[\s\S]*?\};/) || [''])[0];
  const decl = raw.slice(page.indexOf('let _mockTimer=null'), page.indexOf('\n', page.indexOf('let _mockTimer=null')));
  const sres = (() => { try { return vm.runInContext(decl + '\n' + STATE + '\nconst b=[MOCK_CLOCK.timer,MOCK_CLOCK.beat,MOCK_CLOCK.said,MOCK_CLOCK.apex]; MOCK_CLOCK.timer=4; MOCK_CLOCK.beat=9; MOCK_CLOCK.said={five:true}; MOCK_CLOCK.apex={open:true};'
    + '\nJSON.stringify([b,[_mockTimer,_mockBeat,_mockSaid,_mockApex]])', vm.createContext({})); } catch (err) { return 'THREW ' + err.message; } })();
  ok('MOCK_CLOCK reads the page\'s _mockTimer, _mockBeat, _mockSaid and _mockApex, and writes them', sres === J([[null, 0, { five: false, one: false }, null], [4, 9, { five: true }, { open: true }]]), sres);
  const GONE = ['_mockTimer=setInterval', "h.setAttribute('data-mock','1')", 'if(++_mockBeat%5===0)', "mockSay('Five minutes left.')", "if(live){ live.textContent=''; live.textContent=t; }", "window.addEventListener('pagehide',mockStop)"];
  ok('and the bodies are no longer the page\'s', GONE.every(t => count(t) === 0), GONE.map(t => t.slice(0, 22) + ':' + count(t)).join(' '));
}

head('starting, resuming and handing in a block (docs/ROADMAP.md, E1)');
{
  /* The module's three over the real MockExam (its build() recorded when a block is dealt), an env that writes down what
     it is asked, in order, and a clock held at 9000. The block handed in is made here: a right (chose 1 of 1), b wrong
     (chose 0, the answer 2) and flagged, c left blank, so two are counted, one is flagged, and the day's study is kept. */
  const W = require('../src/app/mock.js').MockScreen;
  const REAL = require('../src/core/mockexam.js').MockExam;
  const BANK = { a: { id: 'a', ch: 'V', ci: 1 }, b: { id: 'b', ch: 'R', ci: 2 }, c: { id: 'c', ch: 'V', ci: 0 } };
  const realNow = Date.now;
  const held = f => { Date.now = () => 9000; try { return f(); } finally { Date.now = realNow; } };
  const make = o => {
    o = o || {}; const log = [], built = [];
    const S = Object.assign({ screen: 'sessions', mock: null, mockView: 'end', flagged: new Set(['z']), mocks: [], mockLast: null }, o.S || {});
    const cfg = Object.assign({ n: 20, sec: 60, ch: '' }, o.cfg || {}), clock = { said: { five: true, one: true } };
    const exam = Object.assign({}, REAL, { build: opts => { built.push(opts); return o.dealt || ['a', 'b', 'c']; } });
    const env = { state: () => S, exam: () => exam, cfg: () => cfg, arm: v => log.push('arm ' + v), lost: v => log.push('lost ' + v), clock: () => clock,
      chapters: () => ['V', 'R'], pool: () => 'POOL', size: () => 3, seen: id => id === 'a', arrange: qs => 'ARRANGED ' + qs, stopVoice: () => { log.push('stopVoice'); if (o.voiceThrows) throw new Error('no voice'); },
      toast: m => log.push('toast ' + m), saidNow: () => ({ five: false, one: false }), fresh: () => log.push('fresh'), persist: () => log.push('persist'),
      render: () => log.push('render ' + S.screen), top: () => log.push('top'), resume: () => log.push('resume'), stopTicker: () => log.push('stopTicker'),
      lookup: id => { const q = BANK[id]; return q ? { ch: q.ch, ci: q.ci } : null; }, writeLast: v => log.push('writeLast ' + v.ids.join('') + ' done ' + v.done),
      clearBlock: () => log.push('clearBlock'), record: (q, okk, mode, extra) => log.push('record ' + q.id + ' ' + okk + ' ' + mode + ' ' + J(extra)), byId: () => BANK,
      flags: () => ({ addAll: (set, ids) => { log.push('flag ' + ids.join('')); ids.forEach(i => set.add(i)); } }), studied: () => log.push('studied'), save: () => log.push('save'), say: t => log.push('say ' + t) };
    return { S, cfg, clock, env, log, built };
  };

  /* start() */
  let w = make({ S: { mock: { ids: ['x'] } } }); W.start(w.env);
  ok('start() with a block open takes that one up, by the page\'s resumeMock(), and deals nothing', J(w.log) === J(['resume']) && w.built.length === 0, J(w.log));
  w = make({ cfg: { ch: 'R', sec: 90 } }); held(() => W.start(w.env));
  const b0 = w.built[0] || {};
  ok('start(): the voice session stopped, and a block dealt from the pool, the size the card is set to, its chapter, what has been seen, in the page\'s order',
     w.log[0] === 'stopVoice' && b0.pool === 'POOL' && b0.size === 3 && b0.chapter === 'R' && b0.seen === w.env.seen && b0.arrange && b0.arrange(['q']) === 'ARRANGED q', J([b0.pool, b0.size, b0.chapter]));
  ok('start(): the block started on the clock at the card\'s pace, shown afresh, kept, its discard disarmed and nothing set aside, what has been said read again, then shown',
     J(w.S.mock.ids) === J(['a', 'b', 'c']) && w.S.mock.secPerQ === 90 && w.S.mock.chapter === 'R' && w.S.mock.startedAt === 9000 && w.S.mockView === 'q' && J(w.clock.said) === J({ five: false, one: false })
     && J(w.log) === J(['stopVoice', 'arm false', 'lost false', 'fresh', 'persist', 'render mock', 'top']), J(w.log));
  w = make({ cfg: { ch: 'Nope' }, voiceThrows: true }); held(() => { try { W.start(w.env); } catch (err) { w.log.push('THREW ' + err.message); } });
  ok('start() with a chapter the bank does not have deals from every chapter, and a voice session that cannot stop does not stop the block', (w.built[0] || {}).chapter === null && !!w.S.mock && !w.log.some(x => x.startsWith('THREW')), J([(w.built[0] || {}).chapter, w.log.slice(0, 2)]));
  w = make({ dealt: [] }); held(() => W.start(w.env));
  ok('start() with nothing to deal: a toast says so, and no block, no screen', J(w.log) === J(['stopVoice', 'toast There are no questions to build a block from.']) && w.S.mock === null && w.S.screen === 'sessions', J(w.log));

  /* resume() */
  const open = REAL.start({ ids: ['a'], secPerQ: 60, now: 0 });
  w = make({ S: { mock: open } }); W.resume(w.env);
  ok('resume(): the block shown again afresh, its discard disarmed, what has been said read again; nothing set aside or kept', w.S.screen === 'mock' && w.S.mockView === 'q' && J(w.clock.said) === J({ five: false, one: false }) && J(w.log) === J(['arm false', 'fresh', 'render mock', 'top']), J(w.log));
  w = make(); W.resume(w.env);
  ok('resume() with no block: nothing', w.log.length === 0 && w.S.screen === 'sessions', J(w.log));

  /* submit() */
  const block = () => { const r = REAL.start({ ids: ['a', 'b', 'c'], secPerQ: 60, now: 0 }); r.sel = { 0: 1, 1: 0 }; r.flag = { 0: 1, 1: 1 }; r.ms = { 0: 4000, 1: 0 }; r.elapsedMs = 30000; return r; };
  w = make({ S: { screen: 'mock', mock: block(), mockView: 'q' } }); const r0 = w.S.mock; held(() => W.submit(false, w.env));
  ok('submit(): the clock stopped first, then what was handed in written before any answer is counted',
     w.log[0] === 'stopTicker' && w.log[1] === 'writeLast abc done true' && w.log.findIndex(x => x.startsWith('record')) > 1, J(w.log.slice(0, 3)));
  ok('submit(): each answer given counted as an exam answer, right or wrong, with its time and the option picked; the blank one not counted',
     J(w.log.filter(x => x.startsWith('record'))) === J(['record a true exam {"ms":4000,"cf":null,"pick":1}', 'record b false exam {"ms":null,"cf":null,"pick":0}']), J(w.log.filter(x => x.startsWith('record'))));
  ok('submit(): every flagged question, the right one and the wrong one, added to the Flagged list, which keeps what it had', w.log.includes('flag ab') && J([...w.S.flagged].sort()) === J(['a', 'b', 'z']), J([...w.S.flagged]));
  ok('submit(): the block\'s summary kept in the history, the day\'s study kept, saved, the block put away as the last one, and the report shown',
     w.S.mocks.length === 1 && w.S.mocks[0].n === 3 && w.S.mocks[0].correct === 1 && w.S.mockLast === r0 && r0.done === true && r0.submittedAt === 9000 && w.S.mock === null && w.S.mockView === 'q' && w.S.screen === 'mockreport'
     && J(w.log.slice(-6)) === J(['flag ab', 'studied', 'save', 'clearBlock', 'render mockreport', 'top']), J([w.S.mocks[0], w.log.slice(-6)]));
  w = make({ S: { screen: 'mock', mock: block() } }); held(() => W.submit(true, w.env));
  ok('submit() when the time ran out: marked so, and said once the report is up', w.S.mockLast.expired === true && w.log[w.log.length - 1] === 'say Time is up: the block was handed in.' && w.log.filter(x => x.startsWith('say')).length === 1, J(w.log.slice(-2)));
  const blank = REAL.start({ ids: ['c'], secPerQ: 60, now: 0 });
  w = make({ S: { screen: 'mock', mock: blank } }); held(() => W.submit(false, w.env));
  ok('submit() with nothing answered: nothing counted, and no day\'s study kept, but the block still handed in', !w.log.some(x => x.startsWith('record') || x === 'studied') && w.log.includes('save') && w.S.mockLast === blank, J(w.log));
  w = make({ S: { mock: null } }); held(() => W.submit(false, w.env)); const none = J(w.log);
  const done = block(); done.done = true; w = make({ S: { mock: done } }); held(() => W.submit(false, w.env));
  ok('submit() with no block, or one already handed in: nothing', none === '[]' && w.log.length === 0 && w.S.mock === done, none + ' ' + J(w.log));

  /* What the three ask of the env. */
  const names = new Set(), spyOf = x => new Proxy(x.env, { get: (t, k) => { names.add(String(k)); return t[k]; } });
  const sp = make({ cfg: { ch: 'V' } }), spy = spyOf(sp), empty = make({ dealt: [] });
  held(() => { W.start(spy); (sp.built[0] || { arrange() {} }).arrange([]); W.resume(spy); sp.S.mock = block(); W.submit(true, spy); sp.S.mock = block(); W.start(spy); W.start(spyOf(empty)); });
  const NAMES = ['arm', 'arrange', 'byId', 'cfg', 'chapters', 'clearBlock', 'clock', 'exam', 'flags', 'fresh', 'lookup', 'lost', 'persist', 'pool', 'record', 'render', 'resume', 'save', 'saidNow', 'say', 'seen', 'size', 'state', 'stopTicker', 'stopVoice', 'studied', 'toast', 'top', 'writeLast'];
  ok('the three ask the env for twenty-nine names and no other', NAMES.length === 29 && J([...names].sort()) === J(NAMES.slice().sort()), J([...names].sort()));

  /* The page: three one-line names over one env, the bodies gone. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1, SLOT = '@@SLOT[src:src/app/mock.js]@@';
  const LINES = ['function startMock(){ MockScreen.start(MOCK_RUN_ENV); }', 'function resumeMock(){ MockScreen.resume(MOCK_RUN_ENV); }', 'function mockSubmit(ranOut){ MockScreen.submit(ranOut,MOCK_RUN_ENV); }'];
  ok('the page keeps the three names, each one line over the page\'s env, below the module\'s slot', LINES.every(l => count(l) === 1 && page.indexOf(l) > page.indexOf(SLOT)), LINES.map(l => count(l)).join(' '));
  const ENV = (page.match(/const MOCK_RUN_ENV=\{[\s\S]*?\};/) || [''])[0];
  const LENDS = ['state:()=>S', 'exam:()=>MockExam', 'cfg:()=>_mockCfg', 'arm:v=>{ _mockArm=v; }', 'lost:v=>{ _mockLost=v; }', 'clock:()=>MOCK_CLOCK', 'chapters:()=>CHAPTERS', 'pool:()=>POOL', 'size:()=>mockSize()',
    'seen:id=>mockSeen(id)', 'arrange:qs=>Confusable.arrange(qs)', 'stopVoice:()=>stopVoice()', 'toast:m=>toast(m)', 'saidNow:()=>mockSaidNow()', 'fresh:()=>mockFresh()', 'persist:()=>mockPersist()', 'render:()=>render()',
    'top:()=>toTop()', 'resume:()=>resumeMock()', 'stopTicker:()=>mockStopTicker()', 'lookup:id=>mockLookup(id)', 'writeLast:v=>mockWrite(MOCK_LAST_KEY,v)', 'clearBlock:()=>mockWrite(MOCK_KEY,null)',
    'record:(q,ok,mode,extra)=>recordAnswer(q,ok,mode,extra)', 'byId:()=>QBYID', 'flags:()=>FlagSet', 'studied:()=>logStudyCompletion()', 'save:()=>save()', 'say:t=>mockSay(t)'];
  const lent = ENV.replace(/^const MOCK_RUN_ENV=\{|\};$/g, '').replace(/\s*\n\s*/g, '');
  ok('the env lends the twenty-nine names, each the page\'s own, asked when used', count('const MOCK_RUN_ENV={') === 1 && LENDS.every(l => ENV.includes(l)) && lent.length === LENDS.join(',').length, lent.slice(0, 160));
  const GONE = ['There are no questions to build a block from', 'MockExam.finish(r,now,!!ranOut)', 'mockWrite(MOCK_LAST_KEY,MockExam.serialize(r))', 'FlagSet.addAll(S.flagged', 'Time is up: the block was handed in', '_mockSaid=mockSaidNow()'];
  ok('and the bodies are no longer the page\'s', GONE.every(t => count(t) === 0), GONE.map(t => t.slice(0, 22) + ':' + count(t)).join(' '));
}

head('the page\'s readers for a block, in MockExam (moved from the page, roadmap E1)');
{
  const X = require('../src/core/mockexam.js').MockExam;
  const BANK = { a: { ch: 'valve', ci: 2, o: [1, 2, 3, 4], s: 'stem a' }, b: { ch: 'hf', ci: 0, o: [1, 2] }, c: { ch: 'valve', ci: 5, bad: true, o: [1, 2, 3] }, d: { ch: 'hf', ci: 1 } };
  const ids = ['a', 'b', 'c', 'd'], strangers = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'z', '', undefined];
  const hasSaid = ids.concat(strangers).map(id => run(() => X.has(BANK, id))).join(' ');
  ok('an id is a question only if the bank owns it, never what every object answers to', hasSaid === 'true true true true false false false false false false false', hasSaid);
  const found = ['a', 'b'].map(id => run(() => J(X.lookup(BANK, id)))).join(' ');
  ok('the lookup gives a question\'s chapter and its place in it, and nothing else', found === '{"ch":"valve","ci":2} {"ch":"hf","ci":0}', found);
  const notFound = strangers.map(id => run(() => J(X.lookup(BANK, id)))).join(' ');
  ok('and null for an id the bank does not have', notFound === strangers.map(() => 'null').join(' '), notFound);
  const st = (p, r, m) => ({ practice: p || {}, srs: r || {}, missed: new Set(m || []) });
  const seenSaid = [st({ a: { n: 1 } }), st(null, { a: { due: 1 } }), st(null, null, ['a'])].map(x => run(() => X.seen(x, 'a'))).join(' ');
  ok('seen: practised, scheduled for review, or missed, each alone', seenSaid === 'true true true', seenSaid);
  const unseenSaid = [st(), st({ b: {} }, { c: {} }, ['d'])].map(x => run(() => X.seen(x, 'a'))).join(' ');
  ok('and not seen when none of the three has it, or another has', unseenSaid === 'false false', unseenSaid);
  const env = X.restoreEnv(BANK, null);
  const takes = ids.concat(strangers).map(id => run(() => env.has(id))).join(' ');
  ok('restoring takes a question the bank has and has not quarantined, and nothing else', takes === 'true true false true false false false false false false false', takes);
  const opts = ['a', 'c', 'd', 'z', 'constructor'].map(id => run(() => env.nOpts(id))).join(' ');
  ok('and counts its options: none listed, or no such question, is none', opts === '4 3 0 0 0', opts);
  const starts = [[{ startedAt: 1700 }, 1700], [{ startedAt: 0 }, 0], [null, null], [undefined, null], [{}, null], [{ startedAt: NaN }, null], [{ startedAt: Infinity }, null], [{ startedAt: '1700' }, null]];
  const startSaid = starts.map(([l]) => run(() => X.restoreEnv(BANK, l).lastStartedAt));
  ok('the last block\'s start is read only when it is a finite number', starts.every(([, want], i) => startSaid[i] === String(want)), startSaid.join(' '));
  const POOL_ = [BANK.a, BANK.b, BANK.c, BANK.d, { ch: 'arrhythmia' }];
  const offers = ['', undefined, 'valve', 'hf', 'none'].map(c => run(() => X.avail(POOL_, c))).join(' ');
  ok('the card offers every question with no chapter chosen, and the chapter\'s own with one', offers === '5 5 2 2 0', offers);
  const onScreen = [1, 0].map(i => { try { return X.question({ ids: ['b', 'a'], i }, BANK); } catch (err) { return 'THREW ' + err.message; } });
  ok('the question on screen is the block\'s current id in the bank, itself', onScreen[0] === BANK.a && onScreen[1] === BANK.b, onScreen.map(q => typeof q === 'string' ? q : J(q)).join(' '));
  const none = [null, undefined, { ids: ['gone'], i: 0 }].map(r => run(() => J(X.question(r, BANK)))).join(' ');
  ok('and null with no block, or an id the bank no longer has', none === 'null null null', none);
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1, SLOT = '@@SLOT[src:src/core/mockexam.js]@@';
  const LINES = ['const mockHas=id=>MockExam.has(QBYID,id);', 'const mockLookup=id=>MockExam.lookup(QBYID,id);', 'const mockSeen=id=>MockExam.seen(S,id);',
    'function mockEnv(last){ return MockExam.restoreEnv(QBYID,last); }', 'function mockAvail(){ return MockExam.avail(POOL,_mockCfg.ch); }', 'function mockQ(){ return MockExam.question(S.mock,QBYID); }'];
  const DEFS = ['const mockHas=', 'const mockLookup=', 'const mockSeen=', 'function mockEnv(', 'function mockAvail(', 'function mockQ('];
  ok('the page keeps the six names, each one line handing over QBYID, S or POOL, defined once, below the module\'s slot',
     LINES.every(l => count(l) === 1 && page.indexOf(l) > page.indexOf(SLOT)) && DEFS.every(d => count(d) === 1) && count(SLOT) === 1,
     LINES.map(l => count(l)).join(' ') + ' | ' + DEFS.map(d => count(d)).join(' '));
  const COPIES = ['hasOwnProperty.call(QBYID', '{ch:q.ch,ci:q.ci}', 'S.practice[id]||S.srs[id]', '!QBYID[id].bad', 'lastStartedAt:last', 'q.ch===_mockCfg.ch', 'QBYID[r.ids[r.i]]'];
  ok('and the page keeps no copy of the rules', COPIES.every(t => count(t) === 0), COPIES.map(t => t.slice(0, 18) + ':' + count(t)).join(' '));
}

head('the block\'s two records, a question taken up as new, and Apex put away: moved from the page in E1, part 7o');
{
  const X = require('../src/core/mockexam.js').MockExam;
  /* A storage written here: what it holds, what it is asked, and whether it throws. */
  const store = (init = {}, o = {}) => { const m = Object.assign({}, init), log = [];
    return { m, log, getItem: k => { log.push('get ' + k); if (o.readThrows) throw new Error('denied'); return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      setItem: (k, v) => { log.push('set ' + k); if (o.writeThrows) throw new Error('full'); m[k] = String(v); }, removeItem: k => { log.push('remove ' + k); if (o.writeThrows) throw new Error('full'); delete m[k]; } }; };
  const envFor = (st, o = {}) => { const log = [], book = { warned: !!o.warned, lost: false };
    const S = o.S || { mock: null };
    const env = { storage: () => st, toast: m => log.push('toast ' + m), KEY: () => 'MK', LAST_KEY: () => 'MLK', S: () => S,
      get warned() { return book.warned; }, set warned(v) { book.warned = v; }, get lost() { return book.lost; }, set lost(v) { book.lost = v; },
      mockRead: k => X.readStored(k, env), mockWrite: (k, v) => (log.push('write ' + k + ' ' + J(v)), X.writeStored(k, v, env)), mockEnv: last => (log.push('restoreEnv ' + J(last)), o.restoreEnv || X.restoreEnv({}, last)) };
    return { env, log, book, S }; };
  { const st = store({ a: '{"x":1}', bad: '{nope' }); const { env } = envFor(st);
    ok('readStored(): the record, or null when there is none or it is not JSON', J(X.readStored('a', env)) === '{"x":1}' && X.readStored('none', env) === null && X.readStored('bad', env) === null);
    ok('and null when storage cannot be read', X.readStored('a', envFor(store({ a: '1' }, { readThrows: true })).env) === null); }
  { const st = store({ k: '1' }); const { env, log } = envFor(st);
    const kept = X.writeStored('w', { y: 2 }, env), gone = X.writeStored('k', null, env);
    ok('writeStored(): the value kept as JSON, null removing it, each true, saying nothing', kept === true && gone === true && st.m.w === '{"y":2}' && !('k' in st.m) && log.length === 0, J(st.m)); }
  { const st = store({}, { writeThrows: true }); const w = envFor(st);
    const a = X.writeStored('w', 1, w.env), b = X.writeStored('w', null, w.env);
    ok('a write that fails is false, and says once, through the page\'s flag, that the block will be lost if the app closes',
       a === false && b === false && J(w.log) === J(['toast This device cannot store the block: it will be lost if the app closes.']) && w.book.warned === true, J(w.log));
    const said = envFor(store({}, { writeThrows: true }), { warned: true }); X.writeStored('w', 1, said.env);
    ok('and nothing once the page has said it', said.log.length === 0); }
  { const w = envFor(store({})); const r = X.load(w.env);
    ok('load(): no record is no block, and nothing else asked or written', r === null && J(w.log) === '[]' && w.book.lost === false, J(w.log)); }
  { const rec = X.start({ ids: ['a', 'b'], secPerQ: 60, now: 5 }); const BANKX = { a: { id: 'a', ch: 'c', o: [1, 2] }, b: { id: 'b', ch: 'c', o: [1, 2] } };
    const w = envFor(store({ MK: J(X.serialize(rec)), MLK: J({ startedAt: 4 }) }), { restoreEnv: X.restoreEnv(BANKX, null) }); const r = X.load(w.env);
    ok('a record this build can carry on is taken up, the last block read first for it', !!r && J(r.ids) === J(['a', 'b']) && w.log[0] === 'restoreEnv {"startedAt":4}' && w.book.lost === false && !w.log.some(x => x.startsWith('write')), J(w.log)); }
  { const w = envFor(store({ MK: '{nope' })); const r = X.load(w.env);
    ok('one that is not JSON is forgotten and the block marked lost', r === null && w.log.includes('write MK null') && w.book.lost === true, J(w.log)); }
  { const w = envFor(store({ MK: J({ v: 1, startedAt: 77, ids: [] }), MLK: J({ startedAt: 77 }) })); const r = X.load(w.env);
    ok('but the block already handed in (the same start time) is forgotten and not lost', r === null && w.log.includes('write MK null') && w.book.lost === false, J(w.log)); }
  { const w = envFor(store({ MK: J({ v: 1, startedAt: 78, ids: [] }), MLK: J({ startedAt: 77 }) })); X.load(w.env);
    ok('and another start time is lost', w.book.lost === true); }
  { const w = envFor(store({}, { readThrows: true })); const r = X.load(w.env);
    ok('storage that cannot be read is no block, and nothing lost', r === null && w.book.lost === false); }
  { const st = store({}); const rec = X.start({ ids: ['a'], secPerQ: 60, now: 5 }); const w = envFor(st, { S: { mock: rec } }); X.persist(w.env);
    const none = envFor(store({})); X.persist(none.env);
    ok('persist(): the open block written, serialized, and nothing without one', st.m.MK === J(X.serialize(rec)) && none.log.length === 0, J(w.log)); }
  /* MockScreen.away and fresh. */
  { const doc = has => ({ documentElement: { hasAttribute: a => a === 'data-mock' && has } });
    ok('away(): the attribute the render draws, or the block\'s screen set with a block; not a screen without one, nor a block elsewhere',
       M.away(doc(true), { screen: 'home', mock: null }) === true && M.away(doc(false), { screen: 'mock', mock: {} }) === true
       && M.away(doc(false), { screen: 'mock', mock: null }) === false && M.away(doc(false), { screen: 'home', mock: {} }) === false); }
  { const log = [], S = { zoomed: 3 }; let fc = { id: 'q', node: {} };
    const env = { clearAnnounce: () => log.push('clear'), S: () => S, get figCache() { return fc; }, set figCache(v) { fc = v; } };
    M.fresh(env);
    ok('fresh(): the live region cleared, no figure enlarged, the kept figure dropped', J(log) === J(['clear']) && S.zoomed === -1 && J(fc) === J({ id: null, node: null }), J([log, S, fc])); }
  /* The page's lines and its two envs, read from the page and run. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1;
  const LINES = ['function mockRead(k){ return MockExam.readStored(k,MOCK_STORE_ENV); }', 'function mockWrite(k,v){ return MockExam.writeStored(k,v,MOCK_STORE_ENV); }',
    'function mockLoad(){ return MockExam.load(MOCK_STORE_ENV); }', 'function mockPersist(){ MockExam.persist(MOCK_STORE_ENV); }', 'function mockFresh(){ MockScreen.fresh(MOCK_FRESH_ENV); }',
    'function apexAway(){ return MockScreen.away(document,S); }'];
  const DEFS = ['function mockRead(', 'function mockWrite(', 'function mockLoad(', 'function mockPersist(', 'function mockFresh(', 'function apexAway('];
  ok('the page keeps the six as one line each, defined once, and no body', LINES.every(l => count(l) === 1) && DEFS.every(d => count(d) === 1) && count('MockExam.restore(raw,') === 0
     && count('localStorage.getItem(MOCK_KEY)') === 0 && count("hasAttribute('data-mock')") === 0, LINES.map(l => count(l)).join(' '));
  const envAt = page.indexOf('const MOCK_STORE_ENV={'), loadAt = page.indexOf('S.mock=mockLoad();'), lostAt = page.indexOf('let _mockLost=false;'), warnAt = page.indexOf('let _mockWarned=false;');
  ok('MOCK_STORE_ENV stands below the two flags and above the line that loads the block, the module\'s slot above all', envAt > lostAt && envAt > warnAt && lostAt > 0 && warnAt > 0 && envAt < loadAt
     && page.indexOf('@@SLOT[src:src/core/mockexam.js]@@') < envAt, J([warnAt, lostAt, envAt, loadAt]));
  const envOf = name => (raw.match(new RegExp('\\nconst ' + name + '=\\{[\\s\\S]*?\\};\\n')) || [''])[0];
  const c = { localStorage: 'THE_STORAGE', MOCK_KEY: 'MK', MOCK_LAST_KEY: 'MLK', S: 'THE_S', _mockWarned: false, _mockLost: false, figCache: 'FC0' };
  const called = [];
  for (const n of ['toast', 'mockRead', 'mockWrite', 'mockEnv', 'clearAnnounce']) c[n] = (...a) => (called.push(n), n);
  vm.createContext(c);
  let E = null, F = null; try { vm.runInContext('var _mockWarned=false,_mockLost=false,figCache="FC0";' + envOf('MOCK_STORE_ENV').replace('const MOCK_STORE_ENV=', 'var MOCK_STORE_ENV=') + envOf('MOCK_FRESH_ENV').replace('const MOCK_FRESH_ENV=', 'var MOCK_FRESH_ENV='), c); E = c.MOCK_STORE_ENV; F = c.MOCK_FRESH_ENV; } catch (err) { E = null; }
  const arrows = E ? ['toast', 'mockRead', 'mockWrite', 'mockEnv'].filter(n => { try { return E[n]('x', 'y') === n; } catch (_) { return false; } }) : [];
  ok('MOCK_STORE_ENV, run, hands storage, the keys and S, and reaches the page\'s toast, mockRead, mockWrite and mockEnv by their names',
     !!E && E.storage() === 'THE_STORAGE' && E.KEY() === 'MK' && E.LAST_KEY() === 'MLK' && E.S() === 'THE_S' && J(arrows) === J(['toast', 'mockRead', 'mockWrite', 'mockEnv']), J(arrows));
  let flags = false; if (E) { E.warned = true; E.lost = true; flags = c._mockWarned === true && c._mockLost === true && E.warned === true; c._mockLost = false; flags = flags && E.lost === false; }
  ok('and reads and writes the page\'s _mockWarned and _mockLost', flags);
  let fresh = false; if (F) { F.clearAnnounce(); F.figCache = 'FC1'; fresh = called.includes('clearAnnounce') && c.figCache === 'FC1' && F.figCache === 'FC1' && F.S() === 'THE_S'; }
  ok('MOCK_FRESH_ENV, run, reaches the page\'s clearAnnounce, hands S, and writes the page\'s figCache', fresh);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
