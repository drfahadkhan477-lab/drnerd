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
 *   - the page keeps the record under its own key, through saveJSON, and hands each action its own name.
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
  ok('the record is read through loadJSON and cleaned, and written through saveJSON after an answer and after Another',
     n('let dailyRec=DailyQ.clean(loadJSON(DAILYQ_KEY,null));') === 1 && n('dailyRec=next; saveJSON(DAILYQ_KEY,dailyRec); dailyPaint();') === 1
     && n('saveJSON(DAILYQ_KEY,dailyRec); dailyPaint();') === 2 && n('localStorage.setItem(DAILYQ_KEY') === 0);
  ok('each of the card\'s actions is in the page\'s table, by its own name, the option by its place in data-opt',
     n('dailyAnswer:el=>dailyAnswer(Number(el.dataset.opt)),') === 1 && n('dailyAnother:()=>dailyAnother(),') === 1 && n('dailyOpen:()=>dailyOpen(),') === 1 && n('dailyAsk:()=>dailyAsk(),') === 0);
  ok('the whole question opens through the normal question route',
     n('function dailyOpen(){ const q=dailyNow(); if(q) jumpTo(q.id); }') === 1);
  ok('the card is repainted in place, not by drawing Home again', /function dailyPaint\(\)\{\n  const el=document\.getElementById\('dailyQ'\); if\(!el\) return;\n  el\.outerHTML=dailyHtml\(\);\n\}/.test(page) && !/function daily\w*\(\)\{[^}]*render\(\)/.test(page));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
