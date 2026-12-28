#!/usr/bin/env node
/*
 * The one next step on Home — src/core/nextstep.js (docs/ROADMAP-NOTES.md, S11).
 *
 *   node tests/verify-nextstep-pure.js
 *
 * Pure Node, no browser. What is measured, rather than assumed:
 *   - the order: what was left unfinished within a shift, the newest; the reviews due; what was left before that; minutes of
 *     the plan; nothing. Each is offered only where nothing before it is, and one step at a time;
 *   - a shift is SHIFT_MS to the millisecond, and a time still to come is not a moment ago;
 *   - the words: what is resumed and where, how many are due and what comes after, and of a long backlog how many are dealt
 *     and of how many, so nothing is dropped unsaid;
 *   - a backlog is cut only past LONG, to SESSION; the plan and the new questions are asked for only when they are needed;
 *   - every step starts something the page has: its action is in the page's table, with the data that action reads;
 *   - now() reads the page's block and decks as they stand; the page hands it exactly what it asks, from its own names.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const { NextStep: N } = require('../src/core/nextstep.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  if (cond) { passed++; console.log(`  PASS  ${label}${detail ? '  → ' + detail : ''}`); }
  else { failed++; console.log(`  FAIL  ${label}${detail ? '  → ' + detail : ''}`); }
};
const head = s => console.log(`\n── ${s} ──`);
const J = JSON.stringify;

const NOW = 1.8e12, HOUR = 3600000;
const deck = (ch, ago, x) => Object.assign({ mock: false, ch, name: ch === null ? 'all chapters' : ch, i: 7, n: 20, ts: NOW - ago * HOUR }, x);
const block = (ago, x) => Object.assign({ mock: true, i: 6, n: 40, ts: NOW - ago * HOUR }, x);
/* A step over what is given, with what it asked for written down. */
const step = o => { const asked = []; const got = N.of(Object.assign({ now: NOW, left: [], due: 0 }, o, { fresh: k => { asked.push('fresh ' + k); return o.fresh === undefined ? 0 : Math.min(k, o.fresh); }, plan: m => { asked.push('plan ' + m); return o.plan || 0; } })); return { got, asked }; };
const says = o => { const g = step(o).got; return g && [g.title, g.detail, g.action, g.data]; };

head('one step, in order');
{
  const all = { left: [deck('Valves', 1), deck('Rhythm', 30)], due: 16, plan: 8 };
  ok('what was left within the shift comes first, before what is due, which it says comes after', J(says(all)) === J(['Resume Valves', '7 of 20 · then 16 due', 'startChapter', { ch: 'Valves' }]), J(says(all)));
  ok('then the reviews due, before what was left longer ago', J(says({ ...all, left: [deck('Rhythm', 30)] })) === J(['Review 16 due', '', 'startDue', {}]), J(says({ ...all, left: [deck('Rhythm', 30)] })));
  ok('then what was left longer ago', J(says({ left: [deck('Rhythm', 30)], plan: 8 })) === J(['Resume Rhythm', '7 of 20', 'startChapter', { ch: 'Rhythm' }]));
  ok('then minutes of the plan', J(says({ plan: 8 })) === J([`Study ${N.PLAN_MIN} minutes`, '8 questions, none due', 'startPlan', { plan: N.PLAN_MIN }]), J(says({ plan: 8 })));
  ok('Echo Studio\'s hearts come after the questions due and before what was left longer ago, one or many',
     J(says({ hearts: 2, left: [deck('Rhythm', 30)], plan: 8 })) === J(['Name 2 hearts due', 'Echo Studio', 'startHearts', {}]) && says({ hearts: 1 })[0] === 'Name 1 heart due' && says({ hearts: 2, due: 3 })[0] === 'Review 3 due' && says({ hearts: 2, left: [deck('Valves', 1)] })[0] === 'Resume Valves', J(says({ hearts: 2, left: [deck('Rhythm', 30)], plan: 8 })));
  ok('and with nothing left, due or to plan, no step', step({}).got === null);
  ok('with nothing due, what is resumed says no more than its place', J(says({ left: [deck('Valves', 1)] })) === J(['Resume Valves', '7 of 20', 'startChapter', { ch: 'Valves' }]));
}

head('what was left unfinished');
{
  const newest = says({ left: [deck('Rhythm', 5), block(3), deck('Valves', 4)], due: 2 });
  ok('the newest of what was left within the shift, a mock block like any other', J(newest) === J(['Resume mock block', '6 of 40 · then 2 due', 'resumeMock', {}]), J(newest));
  ok('and the newest of what was left before it', says({ left: [deck('Rhythm', 50), deck('Valves', 40), block(60)] })[0] === 'Resume Valves');
  ok('the whole bank, put down part-way, is the whole bank taken up', J(says({ left: [deck(null, 1, { i: 30, n: 226 })] })) === J(['Resume all chapters', '30 of 226', 'startAll', {}]));
  const at = ms => says({ left: [deck('Valves', 0, { ts: NOW - ms })], due: 3 })[0];
  ok('a shift is a shift: a millisecond inside it comes first, at its end what is due does', at(N.SHIFT_MS - 1) === 'Resume Valves' && at(N.SHIFT_MS) === 'Review 3 due' && at(0) === 'Resume Valves', J([at(N.SHIFT_MS - 1), at(N.SHIFT_MS)]));
  ok('a time still to come is a clock put back, not a moment ago', at(-1) === 'Review 3 due' && says({ left: [deck('Valves', -2)] })[0] === 'Resume Valves');
  const given = [deck('Rhythm', 5), deck('Valves', 4)], was = J(given); step({ left: given });
  ok('what was given is left as it was', J(given) === was, J(given.map(x => x.name)));
}

head('what is due');
{
  ok('topped up with new questions as the review session is, and it says so', J(says({ due: 16, fresh: 50 })) === J(['Review 16 due', 'and 4 new', 'startDue', {}]) && J(step({ due: 16, fresh: 50 }).asked) === J([`fresh ${N.SESSION - 16}`]), J(step({ due: 16, fresh: 50 }).asked));
  ok('as many as there are, or none and nothing said of it', says({ due: 16, fresh: 1 })[1] === 'and 1 new' && says({ due: 16 })[1] === '');
  ok('a full session is not topped up, nor asked about', J(step({ due: N.SESSION }).asked) === '[]' && says({ due: N.SESSION })[1] === '');
  const cut = says({ due: N.LONG + 1 }), whole = says({ due: N.LONG });
  ok('a long backlog is a session of it, and of how many it says: nothing is dropped unsaid', J(cut) === J([`Review ${N.SESSION} of ${N.LONG + 1} due`, 'Most at risk first', 'startDueTop', { n: N.SESSION }]), J(cut));
  ok('but one only a little past a session is dealt whole', J(whole) === J([`Review ${N.LONG} due`, '', 'startDue', {}]) && N.LONG > N.SESSION, J(whole));
  ok('one card due is one', says({ due: 1 })[0] === 'Review 1 due');
}

head('asked only when needed');
{
  ok('the plan is worked out only when nothing comes before it', [{ due: 3, plan: 8 }, { due: 90, plan: 8 }, { left: [deck('Valves', 1)], plan: 8 }, { left: [deck('Valves', 99)], plan: 8 }].every(o => !step(o).asked.some(a => /^plan/.test(a)))
     && J(step({ plan: 8 }).asked) === J([`plan ${N.PLAN_MIN}`]));
  ok('a plan of one question is one question', says({ plan: 1 })[1] === '1 question, none due');
}

const PAGE = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
head('every step starts something the page has');
{
  const actions = (PAGE.match(/const ACTIONS=\{[\s\S]*?\n\};/) || [''])[0];
  const steps = [{ left: [deck('Valves', 1)] }, { left: [deck(null, 1)] }, { left: [block(1)] }, { due: 5 }, { due: 99 }, { plan: 8 }].map(o => step(o).got);
  const body = a => (actions.match(new RegExp('\\n  ' + a + ':([\\s\\S]*?),\\n')) || [])[1] || '';
  const bad = steps.filter(s => !body(s.action) || J(Object.keys(s.data)) !== J([...new Set([...body(s.action).matchAll(/el\.dataset\.(\w+)/g)].map(m => m[1]))]));
  ok('six steps, six actions of the page\'s table, each handed the data that action reads and no other', new Set(steps.map(s => s.action)).size === 6 && bad.length === 0, bad.map(s => s.action + ': ' + body(s.action)).join(' | ') || steps.map(s => s.action).join(' '));
}

head('now(): the page as it stands');
{
  const env = o => ({ S: () => ({ mock: o.mock || null }), unfinished: () => o.decks || [], due: () => o.due || 0, fresh: k => Math.min(k, 2), plan: m => o.plan || 0, name: ch => 'short ' + ch, time: () => NOW });
  const rec = { i: 5, ids: Array(40).fill('q'), startedAt: NOW - HOUR, done: false };
  ok('the block in progress, at the question it is on, touched when it was started', J(N.now(env({ mock: rec }))) === J({ title: 'Resume mock block', detail: '6 of 40', action: 'resumeMock', data: {} }), J(N.now(env({ mock: rec }))));
  ok('a block handed in is nothing left undone', N.now(env({ mock: { ...rec, done: true } })) === null);
  ok('a deck by its chapter\'s short name, started by its full one; the whole bank as all chapters',
     J(N.now(env({ decks: [{ ch: 'Valvular Disease', i: 7, n: 20, ts: NOW - HOUR }] }))) === J({ title: 'Resume short Valvular Disease', detail: '7 of 20', action: 'startChapter', data: { ch: 'Valvular Disease' } })
     && N.now(env({ decks: [{ ch: null, i: 7, n: 20, ts: NOW - HOUR }] })).title === 'Resume all chapters');
  { const g = N.now(env({ decks: [{ ch: 'Valvular Disease', i: 1, n: 3, retry: true, ts: NOW - HOUR }] }));
    ok('one left among its misses dealt again says so, not a question past the last', g.detail === 'Retry 1 of 3', g.detail); }
  ok('and the counts, asked of the page', N.now(env({ due: 18 })).detail === 'and 2 new' && N.now(env({ plan: 3 })).detail === '3 questions, none due');
}

head('the page hands it over');
{
  const n = t => PAGE.split(t).length - 1, SLOT = '@@SLOT[src:src/core/nextstep.js]@@';
  const text = (PAGE.match(/const NEXT_ENV=\{[\s\S]*?\};\n/) || [''])[0];
  ok('the module slotted once, then NEXT_ENV, then nextStep() as one line, which Home\'s kit lends', n(SLOT) === 1 && PAGE.indexOf(SLOT) < PAGE.indexOf('const NEXT_ENV=') && n('function nextStep(){ return NextStep.now(NEXT_ENV); }') === 1 && /CH_COLORS,nextStep,dailyHtml\}\)\};/.test(PAGE));
  const mod = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'nextstep.js'), 'utf8'));
  const asked = [...new Set([...mod.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort(), given = [...text.matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]).sort();
  ok('every part the module asks of env, NEXT_ENV gives, and nothing more', asked.length === 8 && J(asked) === J(given), J([asked, given]));
  const c = { calls: [], S: { mock: null, resume: 'RESUME' }, POOL: 'POOL', CH_SHORT: { 'Valvular Disease': 'Valves' }, Resume: { unfinished: (...a) => (c.calls.push(['unfinished', ...a]), []) }, Date: { now: () => NOW },
    dueQuestions: () => [1, 2, 3], newQuestionsForReview: k => (c.calls.push(['new', k]), [1, 2]), planNow: m => (c.calls.push(['plan', m]), { items: [1, 2, 3, 4] }) };
  vm.createContext(c);
  const got = (() => { try { return vm.runInContext(text.replace(/^const /, 'var ') + '\nJSON.stringify([NEXT_ENV.S()===S,NEXT_ENV.unfinished(),NEXT_ENV.due(),NEXT_ENV.fresh(5),NEXT_ENV.plan(10),NEXT_ENV.name("Valvular Disease"),NEXT_ENV.name("Mine"),NEXT_ENV.time()])', c); } catch (err) { return 'THREW ' + err.message; } })();
  ok('NEXT_ENV, read from the page and run: the decks from the kept places and the pool, the three counts, a chapter\'s short name or its own, the time',
     got === J([true, [], 3, 2, 4, 'Valves', 'Mine', NOW]) && J(c.calls) === J([['unfinished', 'RESUME', 'POOL'], ['new', 5], ['plan', 10]]), got + ' ' + J(c.calls));
  ok('and the part of a backlog it deals is the page\'s dueTop(), the review queue\'s top over the same cards, day and exam date', n('function dueTop(n){ return ReviewQueue.top(POOL,S.srs,todayISO(),n,S.examDate); }') === 1);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
