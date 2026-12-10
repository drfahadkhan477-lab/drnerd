#!/usr/bin/env node
/*
 * The question of the day on Home — src/app/dailyq.js.
 *
 *   node tests/verify-dailyq-pure.js          (and under TZ=America/New_York, as CI's logic job runs it)
 *
 * Pure Node, no browser. What is measured, rather than assumed:
 *   - only a question the card can carry is chosen: not a bad one, none with a figure or options that are
 *     a figure's panels, none without a stem, two options and a right answer among them; in a fixed order;
 *   - a day's question is the same however often it is asked that day, and most days have a different one;
 *   - Another never gives the question already shown, while there is another to give;
 *   - the day before is the calendar's, across a month, a year, a leap day and both of a year's clock changes;
 *   - a stored record is read safely, whatever it holds;
 *   - answering keeps the first choice; the streak counts days in a row, not answers, and starts again after a
 *     day missed; a streak is shown only while it is unbroken;
 *   - the card says, before an answer, the options and the way to the whole question; after one, which was
 *     right and which was chosen, the share of candidates where the bank has it, and the way to the explanation;
 *     everything the bank wrote through e(); a compact way to Chapters when there is no short question;
 *   - the page keeps the record under its own key, through saveJSON, and hands each action its own name;
 *   - the card's handlers (the module's since E1 part 7u): repainted in place, an answer and Another written and
 *     repainted, Open to the whole question, the iPad mini's switch, each over DAILYQ_ENV read from the page.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
const D = require('../src/app/dailyq.js').DailyQ;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  if (cond) { passed++; console.log(`  PASS  ${label}${detail ? '  → ' + detail : ''}`); }
  else { failed++; console.log(`  FAIL  ${label}${detail ? '  → ' + detail : ''}`); }
};
const head = s => console.log(`\n── ${s} ──`);
const J = JSON.stringify;
const safely = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };

const O = n => Array.from({ length: n }, (_, i) => ({ l: 'ABCDE'[i], t: 'option ' + i, p: 10 + i * 20 }));
const Q = (id, x = {}) => Object.assign({ id, ch: 'Valves', s: 'Stem ' + id, o: O(4), ci: 2 }, x);

head('which questions the card can carry');
{
  const pool = [Q('c3'), Q('a1'), Q('bad', { bad: true }), Q('fig', { img: true }), Q('panel', { imgopt: true }), Q('nostem', { s: '  ' }),
    Q('one', { o: O(1), ci: 0 }), Q('noans', { ci: 7 }), Q('neg', { ci: -1 }), Q('frac', { ci: 1.5 }), Q('b2')];
  const ids = D.eligible(pool).map(q => q.id);
  ok('only whole questions with no figure, in order of id', J(ids) === J(['a1', 'b2', 'c3']), J(ids));
  ok('and the bank it was given is left as it was', pool[0].id === 'c3' && pool.length === 11);
  ok('only short stems fit the card, using word and character limits after whitespace is normalized',
    J(D.eligible([Q('short', { s: 'word '.repeat(40) }), Q('many', { s: 'a '.repeat(41) }),
      Q('long', { s: 'x'.repeat(241) }), Q('whitespace', { s: 'A' + ' '.repeat(300) + ' B' })]).map(q => q.id))
    === J(['short', 'whitespace']));
  /* A long option overran the card at 1024x768 (December 2026, the synthetic bank's stress options); 72 characters is
     the most it carries, counted after whitespace is normalized, as the stem's are. */
  const opt = t => O(5).map((o, i) => i === 2 ? Object.assign({}, o, { t }) : o);
  ok('only short options fit the card: 72 characters each at most, after whitespace is normalized',
    J(D.eligible([Q('o72', { o: opt('y'.repeat(72)) }), Q('o73', { o: opt('y'.repeat(73)) }),
      Q('ospace', { o: opt('A' + ' '.repeat(200) + ' B') })]).map(q => q.id)) === J(['o72', 'ospace']));
  ok('with no bank, none', J(D.eligible(undefined)) === '[]' && J(D.eligible([null])) === '[]');
}

head('the day\'s question');
{
  const list = D.eligible(Array.from({ length: 50 }, (_, i) => Q('q' + String(i).padStart(2, '0'))));
  const day = '2026-12-02';
  ok('the same all day', D.pick(list, day) === D.pick(list, day) && D.pick(list, day) === D.pick(list.slice(), day));
  const days = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`);
  const seen = new Set(days.map(d => D.pick(list, d).id));
  ok('and over a month, most days a different one (at least twenty of thirty)', seen.size >= 20, String(seen.size));
  const neighbours = days.slice(1).filter((d, i) => D.pick(list, d) === D.pick(list, days[i])).length;
  ok('two days running rarely share one', neighbours <= 3, String(neighbours));
  ok('none from an empty list, or for a day that is not one', D.pick([], day) === null && D.pick(list, '2 Dec') === null && D.pick(list, '') === null);
}

head('Another');
{
  const list = D.eligible([Q('a'), Q('b'), Q('c')]);
  const id = r => safely(() => D.another(list, 'b', () => r).id);
  const got = [0, 0.34, 0.5, 0.99, 0.9999999].map(id);
  ok('never the one shown, and spread over the rest by the number it is given', J(got) === J(['a', 'a', 'c', 'c', 'c']), J(got));
  ok('a number out of range or not a number is held to the ends', id(7) === 'c' && id(-3) === 'a' && id(NaN) === 'a', [id(7), id(-3), id(NaN)].join(' '));
  ok('with only the one, that one; with none, nothing', safely(() => D.another([list[0]], 'a', Math.random).id) === 'a' && D.another([], 'a', Math.random) === null);
}

head('the day before, by the calendar');
{
  const cases = { '2026-12-02': '2026-12-01', '2026-03-01': '2026-02-28', '2024-03-01': '2024-02-29', '2027-01-01': '2026-12-31',
    '2026-03-09': '2026-03-08', '2026-11-02': '2026-11-01', '2026-03-30': '2026-03-29', '2026-10-26': '2026-10-25' };
  const wrong = Object.entries(cases).filter(([d, p]) => D.prevDay(d) !== p).map(([d]) => d + '→' + D.prevDay(d));
  ok('across a month, a leap day, a year and the clock changes (America and Europe), in ' + (process.env.TZ || 'the local zone'), wrong.length === 0, wrong.join(' ') || 'all');
}

head('the record, read safely');
{
  ok('a stored record keeps what is well formed', J(D.clean({ day: '2026-12-02', id: 'a1', picked: 2, last: '2026-12-02', streak: 4 })) === J({ day: '2026-12-02', id: 'a1', picked: 2, last: '2026-12-02', streak: 4 }));
  const junk = D.clean({ day: 'yesterday', id: 7, picked: -1, last: '2026-13', streak: 'lots' });
  ok('and drops what is not', J(junk) === J({ day: null, id: null, picked: null, last: null, streak: 0 }), J(junk));
  ok('nothing, an array or a string reads as a fresh record', [null, undefined, [], 'x', 5].every(v => J(D.clean(v)) === J({ day: null, id: null, picked: null, last: null, streak: 0 })));
}

head('answering, and the streak');
{
  const q = Q('a1'), fresh = D.clean(null);
  const one = D.answer(fresh, q, 1, '2026-12-02');
  ok('the first answer keeps the day, the question, the choice, and starts a streak of one', J(one) === J({ day: '2026-12-02', id: 'a1', picked: 1, last: '2026-12-02', streak: 1 }), J(one));
  ok('a second tap on the same question changes nothing: the first choice stands', D.answer(one, q, 3, '2026-12-02') === one);
  const other = D.answer({ day: '2026-12-02', id: 'b2', picked: null, last: '2026-12-02', streak: 3 }, Q('b2'), 0, '2026-12-02');
  ok('another question the same day is answered, but the day is not counted twice', other.picked === 0 && other.id === 'b2' && other.streak === 3, J(other));
  const next = D.answer(one, Q('c3'), 0, '2026-12-03');
  ok('the next day adds one', next.streak === 2 && next.last === '2026-12-03', J(next));
  const gap = D.answer(one, Q('c3'), 0, '2026-12-05');
  const bridged = D.answer(one, Q('c3'), 0, '2026-12-04');
  const loaded = D.clean(JSON.parse(J(bridged)));
  const second = D.answer(loaded, Q('d4'), 0, '2026-12-06');
  ok('one missed day is saved as grace and counts no answer; a second missed day in that week or two consecutive missed days reset',
     bridged.streak===2 && loaded.graceDay==='2026-12-03' && second.streak===1 && second.graceDay===loaded.graceDay && gap.streak===1,
     J({bridged,second,gap}));
  const sunday = D.answer({last:'2026-12-05',streak:4}, Q('c3'), 0, '2026-12-07');
  const tuesday = D.answer(sunday, Q('d4'), 0, '2026-12-09');
  ok('grace belongs to the calendar week of the missed day, including a Sunday missed before Monday’s answer',
     sunday.streak===5 && sunday.graceDay==='2026-12-06' && tuesday.streak===6 && tuesday.graceDay==='2026-12-08',J({sunday,tuesday}));
  const yearEnd = D.answer({ day: '2026-12-31', id: 'a1', picked: 0, last: '2026-12-31', streak: 9 }, Q('z'), 0, '2027-01-01');
  ok('and the calendar decides what "next" is, across a year', yearEnd.streak === 10, J(yearEnd));
  ok('an option that is not one is not an answer', [-1, 4, 1.5, NaN, undefined].every(i => D.answer(fresh, q, i, '2026-12-02') === fresh));
  ok('the displayed streak allows a single open grace day but expires after two missed days or if grace was used this week',
     D.streakNow(one,'2026-12-02')===1 && D.streakNow(one,'2026-12-03')===1 && D.streakNow(one,'2026-12-04')===1 &&
     D.streakNow(one,'2026-12-05')===0 && D.streakNow(loaded,'2026-12-06')===0);
}

head('the question shown');
{
  const list = D.eligible([Q('a'), Q('b'), Q('c')]), day = '2026-12-02';
  ok('the one chosen for today, while it is in the bank', D.current({ day, id: 'c' }, list, day).id === 'c');
  const stale = list.find(q => q !== D.pick(list, day)).id;    // a question that is not the day's own, so the two can be told apart
  ok('otherwise the day\'s own: a choice from another day, or of a question gone', D.current({ day: '2026-12-01', id: stale }, list, day) === D.pick(list, day) && D.current({ day, id: 'gone' }, list, day) === D.pick(list, day));
}

head('the card');
{
  const kit = { e: s => 'E(' + s + ')', icon: (n, c) => '[' + n + ']', hasPeers: q => q.o.every(o => typeof o.p === 'number') };
  const q = Q('a1', { s: 'Stem <b>', ch: 'Valves & "x"' }), day = '2026-12-02';
  const before = safely(() => D.html(q, D.clean(null), day, kit));
  const opts = h => [...h.matchAll(/<button class="([^"]*)" type="button" data-action="dailyAnswer" data-opt="(\d)"([^>]*)>/g)].map(m => [m[1], m[2], /disabled/.test(m[3]), (m[3].match(/aria-pressed="(\w+)"/) || [])[1]]);
  ok('before an answer: the stem and each option through e(), each a way to answer with its place, none chosen',
     before.includes('<p class="dq-stem">E(Stem <b>)</p>') && J(opts(before)) === J([['dq-opt', '0', false, 'false'], ['dq-opt', '1', false, 'false'], ['dq-opt', '2', false, 'false'], ['dq-opt', '3', false, 'false']])
     && before.includes('<span class="dq-l">E(A)</span><span class="dq-t">E(option 0)</span></button>'), J(opts(before)));
  /* No heading rows (the owner's choice, December 2026): no title and no chapter on the card, which is named by its label;
     Another follows the card's two ways on. */
  ok('no verdict and no shares yet, no heading rows (no title, no chapter), the card named by its label, and the ways on: the whole question, Apex, Another',
     !before.includes('dq-verdict') && !before.includes('dq-pct') && !before.includes('dq-head') && !before.includes('dq-pill') && !before.includes('Valves')
     && before.startsWith('<section class="dq-card" id="dailyQ" aria-label="Question of the day">')
     && J([...before.matchAll(/data-action="(daily(?:Another|Open|Ask))"/g)].map(m => m[1])) === J(['dailyOpen', 'dailyAnother']) && before.includes('Open question'), before.slice(0, 0));
  const right = safely(() => D.html(q, { day, id: 'a1', picked: 2, last: day, streak: 3 }, day, kit));
  ok('answered right: Correct, the share who chose it, that option marked right and pressed, every option closed',
     /<div class="dq-verdict ok" role="status">\[check-circle\]\s*<span>Correct · 50% of candidates chose it<\/span><\/div>/.test(right)
     && J(opts(right)) === J([['dq-opt', '0', true, 'false'], ['dq-opt', '1', true, 'false'], ['dq-opt ok', '2', true, 'true'], ['dq-opt', '3', true, 'false']]), J(opts(right)));
  ok('each option with the share of candidates who chose it, and the way to the explanation', (right.match(/<span class="dq-pct">\d+%<\/span>/g) || []).length === 4 && right.includes('Read the explanation'));
  const wrong = safely(() => D.html(q, { day, id: 'a1', picked: 0, last: day, streak: 1 }, day, kit));
  ok('answered wrong: which it was, the one chosen marked wrong and the right one marked right',
     wrong.includes('<span>Not this time · the answer is E(C) · 50% of candidates chose it</span>') && J(opts(wrong).map(o => o[0])) === J(['dq-opt no', 'dq-opt', 'dq-opt ok', 'dq-opt']), J(opts(wrong).map(o => o[0])));
  const noPeers = safely(() => D.html(Q('a1', { o: O(4).map(o => ({ l: o.l, t: o.t })) }), { day, id: 'a1', picked: 2, last: day, streak: 1 }, day, kit));
  ok('a bank without the shares says none: no share in the verdict or on an option', !noPeers.includes('dq-pct') && noPeers.includes('<span>Correct</span>'));
  ok('a streak is shown with its length, said in full to a screen reader, and not when there is none',
     right.includes(' 3<span class="sr-only">-day streak</span></span>') && !before.includes('dq-streak'));
  ok('an answer from another day is not shown on today\'s card', !safely(() => D.html(q, { day: '2026-12-01', id: 'a1', picked: 2, last: '2026-12-01', streak: 1 }, day, kit)).includes('dq-verdict'));
  const empty = D.html(null, D.clean(null), day, kit);
  ok('a bank without short questions explains the empty card and offers Chapters', empty.includes('No short questions in this bank') && empty.includes('data-action="goStudy"') && !empty.includes('data-action="dailyAnswer"'));
}

head('the page keeps the record and names the actions');
{
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = t => page.split(t).length - 1;
  const slot = page.indexOf('@@SLOT[src:src/app/dailyq.js]@@');
  ok('the module is slotted once, above the page\'s record', slot >= 0 && n('@@SLOT[src:src/app/dailyq.js]@@') === 1 && slot < page.indexOf("const DAILYQ_KEY='accsap12.dailyq';"));
  /* The card's handlers are the module's since roadmap E1, part 7u; the page keeps the record, its key and one line each. */
  ok('the record is read through loadJSON and cleaned, and is the page\'s, lent to the module through DAILYQ_ENV',
     n('let dailyRec=DailyQ.clean(loadJSON(DAILYQ_KEY,null));') === 1 && n('get dailyRec(){ return dailyRec; },set dailyRec(v){ dailyRec=v; }') === 1 && n('localStorage.setItem(DAILYQ_KEY') === 0);
  ok('each of the card\'s actions is in the page\'s table, by its own name, the option by its place in data-opt',
     n('dailyAnswer:el=>dailyAnswer(Number(el.dataset.opt)),') === 1 && n('dailyAnother:()=>dailyAnother(),') === 1 && n('dailyOpen:()=>dailyOpen(),') === 1 && n('dailyAsk:()=>dailyAsk(),') === 0);
  const LINES = ['function dailyPaint(){ return DailyQ.paint(DAILYQ_ENV); }', 'function dailyAnswer(idx){ return DailyQ.choose(idx,DAILYQ_ENV); }',
    'function dailyAnother(){ return DailyQ.swap(DAILYQ_ENV); }', 'function duoShow(v){ return DailyQ.show(v,DAILYQ_ENV); }', 'function dailyOpen(){ return DailyQ.open(DAILYQ_ENV); }'];
  const badLines = LINES.filter(l => n(l) !== 1 || n(l.slice(0, l.indexOf('{') + 1)) !== 1);
  ok('the card\'s five handlers are one line each into the module, declared once', badLines.length === 0, badLines.join(' | '));
  const env = page.indexOf('const DAILYQ_ENV={'), envEnd = env < 0 ? -1 : page.indexOf('};\n', env) + 2;
  ok('DAILYQ_ENV once, below the slot and the record and above the five lines', n('const DAILYQ_ENV={') === 1 && env > page.indexOf('let dailyRec=') && env > slot && LINES.every(l => page.indexOf(l) > envEnd) && envEnd > 0);
  /* DAILYQ_ENV, read from the page and run over page names declared here. */
  const vm = require('vm'), c = { calls: [] };
  vm.createContext(c);
  const fns = ['dailyNow', 'todayISO', 'saveJSON', 'dailyPaint', 'dailyHtml', 'dailyList', 'jumpTo'];
  const ran = safely(() => vm.runInContext("var dailyRec='page rec', duoView='p', DAILYQ_KEY='page key';\n" + fns.map(k => `function ${k}(...a){ calls.push(['${k}',...a]); return '${k} back'; }`).join('\n')
    + '\n' + (envEnd > 0 ? page.slice(env, envEnd).replace(/^const /, 'var ') : '') + '\n"ran"', c));
  const E = c.DAILYQ_ENV || {};
  const mod = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'dailyq.js'), 'utf8'));
  const asked = [...new Set([...mod.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  ok('every part the module asks of env, DAILYQ_ENV gives', ran === 'ran' && asked.length === 10 && asked.every(k => k in E), ran !== 'ran' ? ran : asked.filter(k => !(k in E)).join(' ') || J(asked));
  const sets = safely(() => { E.dailyRec = 'R2'; E.duoView = 'q'; return vm.runInContext('dailyRec+" "+duoView', c); });
  ok('the record and the switch are the page\'s lets, read when asked and set through the env', E.dailyRec === 'R2' && E.DAILYQ_KEY === 'page key' && sets === 'R2 q', String(sets));
  const arrows = fns.filter(k => { c.calls.length = 0; const r = E[k]('A1', 'A2'); return r !== k + ' back' || J(c.calls) !== J([[k, ...['A1', 'A2'].slice(0, E[k].length)]]); });
  ok('each function called is an arrow into the page\'s name', arrows.length === 0, arrows.join(' '));
}

head('the card\'s handlers, over an env (part 7u)');
{
  const vm = require('vm');
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'dailyq.js'), 'utf8');
  /* The module in a context of its own; a document with the card and the iPad mini's switch, or without; an env recording. */
  const card = (o = {}) => {
    const log = [], els = {};
    const tab = v => ({ dataset: { view: v }, attrs: {}, setAttribute(k, x) { this.attrs[k] = x; } });
    const tabs = [tab('p'), tab('q')];
    if (!o.noCard) els.dailyQ = { outerHTML: 'old card' };
    if (!o.noDuo) els.homeDuo = { dataset: {}, querySelectorAll: q => q === '.duo-tab' ? tabs : [] };
    const c = { document: { getElementById: id => els[id] || null }, Math };
    vm.createContext(c); vm.runInContext(SRC, c);
    const day = '2026-12-09', q = Object.prototype.hasOwnProperty.call(o, 'q') ? o.q : Q('a1');
    const env = { dailyRec: o.rec || { day, id: 'a1', picked: null, last: null, streak: 0 }, duoView: 'p', DAILYQ_KEY: 'KEY',
      dailyNow: () => q, todayISO: () => day, saveJSON: (k, v) => log.push('saveJSON ' + k + ' ' + J(v)), dailyPaint: () => log.push('dailyPaint'),
      dailyHtml: () => 'new card', dailyList: () => o.list || [Q('a1'), Q('b2')], jumpTo: id => log.push('jumpTo ' + id) };
    return { M: c.window ? c.window.DailyQ : c.DailyQ, env, log, els, tabs };
  };
  const p = card(); p.M.paint(p.env);
  ok('the card repainted in place from the page\'s dailyHtml(), not by drawing Home again', p.els.dailyQ.outerHTML === 'new card' && !/\brender\(/.test(blankComments(SRC)));
  const p0 = card({ noCard: true });
  ok('with no card on the screen, nothing is drawn', safely(() => { p0.M.paint(p0.env); return 'ok'; }) === 'ok');
  const a = card(); a.M.choose(2, a.env);
  ok('an option chosen: the record kept for the day, written through saveJSON under its key, then the card repainted',
     a.env.dailyRec.picked === 2 && a.env.dailyRec.streak === 1 && J(a.log) === J(['saveJSON KEY ' + J(a.env.dailyRec), 'dailyPaint']), J(a.log));
  a.log.length = 0; const kept = a.env.dailyRec; a.M.choose(1, a.env);
  ok('a second choice the same day changes nothing, and writes nothing', a.env.dailyRec === kept && a.log.length === 0, J(a.log));
  const none = card({ q: null }); none.M.choose(0, none.env); none.M.open(none.env);
  ok('with no question, an answer and Open do nothing', none.log.length === 0, J(none.log));
  const s = card({ rec: { day: '2026-12-09', id: 'a1', picked: 1, last: '2026-12-09', streak: 1 } }); s.M.swap(s.env);
  ok('Another: a different question for the day, not yet answered, written and repainted',
     s.env.dailyRec.id === 'b2' && s.env.dailyRec.day === '2026-12-09' && s.env.dailyRec.picked === null && J(s.log) === J(['saveJSON KEY ' + J(s.env.dailyRec), 'dailyPaint']), J(s.log));
  const s1 = card({ list: [] }); s1.M.swap(s1.env);
  ok('with no question to give, Another does nothing', s1.log.length === 0 && s1.env.dailyRec.id === 'a1', J(s1.log));
  const op = card(); op.M.open(op.env);
  ok('Open question goes to the whole question by the page\'s jumpTo()', J(op.log) === J(['jumpTo a1']));
  const d = card(); d.M.show('q', d.env);
  ok('the switch to the question: the page\'s duoView set, the card told, the tab pressed', d.env.duoView === 'q' && d.els.homeDuo.dataset.view === 'q' && J(d.tabs.map(t => t.attrs['aria-pressed'])) === J(['false', 'true']));
  d.M.show('anything', d.env);
  ok('anything else is the pearl', d.env.duoView === 'p' && d.els.homeDuo.dataset.view === 'p' && J(d.tabs.map(t => t.attrs['aria-pressed'])) === J(['true', 'false']));
  const dn = card({ noDuo: true }); dn.M.show('q', dn.env);
  ok('with no switch on the screen, the choice is still kept for the next drawing', dn.env.duoView === 'q');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
