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
 *     repaint in place and the keys; the nine names it asks of the env, and the page's ten lines. That the old
 *     bodies and these behave alike on every input was replayed when they moved, outside this suite.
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
  /* The clock's two are looked up by the page's ticker; the three a choice or a flag repaints, by this module's paint()
     (docs/ROADMAP.md, E1), over the document it is handed. */
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'mock.js'), 'utf8'));
  const where = { mockClock: [1, 0], mockPace: [1, 0], mockSub: [0, 1], mockProg: [0, 1], mockFlagBtn: [0, 1] };
  const found = id => [count("getElementById('" + id + "')"), MOD.split("doc.getElementById('" + id + "')").length - 1];
  ok('the five elements the ticker and the keys repaint are each looked up once, the clock\'s by the page and the rest by the module, and drawn once, by those ids',
     ids.every(id => J(found(id)) === J(where[id]) && times(draw(), 'id="' + id + '"') === 1), ids.map(id => id + ':' + found(id).join('+') + '/' + times(draw(), 'id="' + id + '"')).join(' '));
  ok('and the grid\'s cells by the class and the data the module finds them by', MOD.split("doc.querySelectorAll('.mock-cell')").length - 1 === 1 && MOD.split('el.dataset.mc').length - 1 === 1 && times(draw(), '<button class="mock-cell') === 3 && times(draw(), 'data-mc="') === 3);

  /* The page's own line and mock helpers, its icon() and e(), and the real MockExam, on a block made here. */
  const whole = (from, to) => { const a = page.indexOf(from); if (a < 0 || page.indexOf(from, a + 1) >= 0) return '\nthrow new Error("not in the page once: ' + from.replace(/["\\]/g, '') + '");\n'; const b = page.indexOf(to, a); return raw.slice(a, b + to.length); };
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const parts = [read('src/core/mockexam.js'), whole('function icon(name, cls){', '\n}'), whole('const ESC={', '\n'), whole('const e=s=>', '\n'), whole('function mockQ(){', '\n'), whole('function mockClockText(r){', '\n'),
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
  ok('the ten ask the env for nine names and no other', J([...names].sort()) === J(['exam', 'focus', 'fresh', 'label', 'persist', 'q', 'render', 'state', 'top']), J([...names].sort()));

  /* The page: ten one-line names over one env, the bodies gone. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw), count = t => page.split(t).length - 1, SLOT = '@@SLOT[src:src/app/mock.js]@@';
  const LINES = ['function mockPick(i){ MockScreen.pick(document,i,MOCK_ENV); }', 'function mockFlag(){ MockScreen.flag(document,MOCK_ENV); }', 'function mockGo(j){ MockScreen.go(j,MOCK_ENV); }',
    'function mockNext(){ MockScreen.next(MOCK_ENV); }', 'function mockPrev(){ MockScreen.prev(MOCK_ENV); }', 'function mockEnd(){ MockScreen.end(MOCK_ENV); }', 'function mockPause(){ MockScreen.pause(MOCK_ENV); }',
    'function mockUnpause(){ MockScreen.unpause(MOCK_ENV); }', 'function mockPaint(){ MockScreen.paint(document,MOCK_ENV); }', 'function mockKey(ev){ MockScreen.key(document,ev,MOCK_ENV); }'];
  ok('the page keeps the ten names, each one line over the page\'s env, below the module\'s slot', LINES.every(l => count(l) === 1 && page.indexOf(l) > page.indexOf(SLOT)), LINES.map(l => count(l)).join(' '));
  const ENV = 'const MOCK_ENV={state:()=>S,exam:()=>MockExam,q:()=>mockQ(),persist:()=>mockPersist(),fresh:()=>mockFresh(),render:()=>render(),top:()=>toTop(),\n  focus:sel=>focusEl(sel),label:c=>mockCellLabel(c)};';
  ok('the env lends those nine, each the page\'s own, asked when used', count(ENV) === 1 && count('const MOCK_ENV=') === 1, count(ENV) + ' env line(s)');
  const GONE = ['MockExam.select(r,i,q.o.length)', 'MockExam.toggleFlag(r)', "focusEl('.mock-end h2')", "focusEl('.mock-paused .btn')", "document.querySelectorAll('.mock-opt')", "'abcde'.indexOf(k)"];
  ok('and the bodies are no longer the page\'s', GONE.every(t => count(t) === 0), GONE.map(t => t.slice(0, 22) + ':' + count(t)).join(' '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
