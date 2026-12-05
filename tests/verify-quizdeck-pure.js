#!/usr/bin/env node
/*
 * Which questions a quiz asks, and in what order — src/core/quizdeck.js.
 *
 *   node tests/verify-quizdeck-pure.js
 *
 * Pure Node, over an invented bank and an invented page that records what it is asked for.
 *
 * What is measured, rather than assumed:
 *   - each mode's deck: the missed (found by id, without a quarantined question or one the bank no longer has), the
 *     flagged, the Certain-and-wrong, the review (the deck handed in, else the page's, asked for only then), a
 *     chapter, and the whole bank as a copy;
 *   - an empty deck says why for flagged, certain and due, and the same plain words for anything else; a deck with
 *     questions says nothing;
 *   - a deck is shuffled unless it was handed in or is a review;
 *   - the page's startQuiz() asks this for its deck, says what an empty one says and stops, shuffles only when this
 *     says so, and keeps no deck rule of its own; the module is written into the page once, above it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
const D = require('../src/core/quizdeck.js').QuizDeck;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const ids = r => r && r.qs ? r.qs.map(q => (q ? q.id : String(q))) : r;   // a missing question shows as 'undefined', not a crash
process.on('exit', () => { if (passed + failed === 0) { console.log('no checks ran'); process.exitCode = 1; } });

const POOL = [{ id: 'a1', ch: 'Valves' }, { id: 'a2', ch: 'Valves' }, { id: 'b1', ch: 'Rhythm' }, { id: 'b2', ch: 'Rhythm', bad: true }];
const BY = Object.fromEntries(POOL.map(q => [q.id, q]));
const page = (o = {}) => {
  const w = { asked: [] };
  w.env = { missed: () => { w.asked.push('missed'); return o.missed || new Set(['a2', 'b2', 'gone']); }, byId: id => BY[id],
    flagged: () => { w.asked.push('flagged'); return o.flagged || [BY.b1]; }, certain: () => { w.asked.push('certain'); return o.certain || [BY.a1]; },
    due: () => { w.asked.push('due'); return o.due || [BY.b1, BY.a1]; }, pool: () => POOL };
  return w;
};
const pick = (w, ch, mode, deck) => { try { return D.pick(w.env, ch, mode, deck); } catch (err) { return 'THREW ' + err.message; } };

head('each mode\'s deck');
{
  const w = page();
  ok('missed: the questions missed, found by id, without a quarantined one or one the bank no longer has', J(ids(pick(w, null, 'missed'))) === J(['a2']), J(ids(pick(page(), null, 'missed'))));
  ok('flagged, and Certain-and-wrong: the page\'s decks', J(ids(pick(page(), null, 'flagged'))) === J(['b1']) && J(ids(pick(page(), null, 'certain'))) === J(['a1']));
  const due = page();
  ok('due: the review the page deals, in its order', J(ids(pick(due, null, 'due'))) === J(['b1', 'a1']) && J(due.asked) === J(['due']));
  const plan = page(), handed = [BY.a2, BY.b1];
  const r = pick(plan, null, 'due', handed);
  ok('due with a deck handed in (a study plan): that deck, and the page\'s review is not asked for', r.qs === handed && J(plan.asked) === J([]), J(plan.asked));
  ok('a chapter: its questions, in the bank\'s order', J(ids(pick(page(), 'Valves', 'all'))) === J(['a1', 'a2']));
  const whole = pick(page(), null, 'all');
  ok('no chapter: the whole bank, as a copy', J(ids(whole)) === J(['a1', 'a2', 'b1', 'b2']) && whole.qs !== POOL);
  ok('a mode it does not name asks the chapter or the bank', J(ids(pick(page(), 'Rhythm', 'review'))) === J(['b1', 'b2']));
}

head('what an empty deck says');
{
  ok('nothing flagged says how to flag', pick(page({ flagged: [] }), null, 'flagged').empty === 'Nothing is flagged. Tap Flag on a question, or press F, to keep it here.');
  ok('nothing Certain and wrong says so', pick(page({ certain: [] }), null, 'certain').empty === 'Nothing answered Certain is still wrong.');
  ok('nothing due says the bank is scheduled', pick(page({ due: [] }), null, 'due').empty === 'Nothing left to review right now — the whole bank is scheduled.');
  ok('anything else empty says there are no questions for that selection', pick(page({ missed: new Set() }), null, 'missed').empty === 'No questions available for that selection.'
     && pick(page(), 'Nowhere', 'all').empty === 'No questions available for that selection.');
  ok('a deck with questions says nothing', pick(page(), null, 'all').empty === null && pick(page(), null, 'flagged').empty === null);
}

head('whether a deck is shuffled');
{
  ok('a chapter, the bank, the missed, the flagged and the Certain-and-wrong are shuffled', ['all', 'missed', 'flagged', 'certain'].every(m => D.shuffles(m, undefined) === true));
  ok('a review is not: it is dealt with each look-alike beside its pair', D.shuffles('due', undefined) === false);
  ok('nor a deck handed in, whatever its mode', D.shuffles('due', [1]) === false && D.shuffles('all', [1]) === false);
}

head('the page asks this for its deck');
{
  const pageSrc = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const a = pageSrc.indexOf('function startQuiz(ch,mode=\'all\',deck){'), body = a < 0 ? '' : pageSrc.slice(a, pageSrc.indexOf('\n}', a));
  ok('startQuiz() asks for its deck, says what an empty one says and stops, and shuffles only when this says so',
     body.startsWith("function startQuiz(ch,mode='all',deck){\n  const picked=QuizDeck.pick(QUIZ_DECK_ENV,ch,mode,deck);\n  if(picked.empty){toast(picked.empty);return;}\n  let qs=picked.qs;")
     && body.includes('if(QuizDeck.shuffles(mode,deck)) qs=shuf(qs);'), body.slice(0, 100));
  ok('and keeps no deck rule or message of its own', !/mode==='(missed|flagged|certain|due)'/.test(body) && !body.includes('Nothing is flagged') && !body.includes('No questions available'));
  const ENV = "const QUIZ_DECK_ENV={missed:()=>S.missed,byId:id=>QBYID[id],flagged:()=>flaggedQs(),certain:()=>certainWrongQs(),\n  due:()=>reviewDeck(reviewQueue(20)),pool:()=>POOL};";
  const slot = pageSrc.indexOf('@@SLOT[src:src/core/quizdeck.js]@@');
  ok('QUIZ_DECK_ENV hands over the page\'s missed, its questions by id, its flagged, Certain-and-wrong and review decks and its bank, and the module is written in once, above them',
     pageSrc.split(ENV).length === 2 && slot >= 0 && pageSrc.indexOf('@@SLOT[src:src/core/quizdeck.js]@@', slot + 1) < 0 && slot < pageSrc.indexOf(ENV) && pageSrc.indexOf(ENV) < a,
     slot < 0 ? 'no slot' : `slot ${slot}, env ${pageSrc.indexOf(ENV)}, startQuiz ${a}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
