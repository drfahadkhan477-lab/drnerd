#!/usr/bin/env node
/*
 * What study keeps of Echo Studio's hearts: the schedule of those named wrongly, and the heart a question is about
 * (src/core/echostudy.js).
 *
 *   node tests/verify-echostudy-pure.js
 *
 * Pure Node. Held here: a heart gets a card only when it is named wrongly, and is then due as FSRS has it; the first answer of
 * a day counts, and one named rightly early does not move; the heart offered beside a question comes from its tags or its
 * chapter and never from its text; and the hearts and names are Echo Studio's own.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => { cond ? passed++ : failed++; console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : '')); };
const head = t => console.log('\n── ' + t + ' ──');
const J = JSON.stringify;
const ctx = {}; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['fsrs', 'echostudy', 'echo', 'echobeats', 'echoheart', 'echosigns', 'echoblind']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', f + '.js'), 'utf8'), ctx, { filename: f });
const T = ctx.EchoStudy, F = ctx.FSRS, B = ctx.EchoBlind, E = ctx.Echo, DAY = '2026-03-07', NEXT = '2026-03-08';
const q = (id, picked, version) => ({ id, picked, version }), wrong = (id, v) => q(id, B.POOL[id].with[0], v);

head('the schedule');
{
  ok('the hearts are the ones an unknown one can be', J(T.HEARTS.slice().sort()) === J(Object.keys(B.POOL).sort()), T.HEARTS.length + ' hearts');
  ok('a heart named rightly at first sight gets no card, and nor does a question not answered or a heart there is not', T.named({}, q('as', 'as'), DAY) === null && T.named({}, q('as', null), DAY) === null && T.named({}, q('nosuch', 'as'), DAY) === null && T.named({}, null, DAY) === null && T.named(undefined, wrong('as'), DAY) !== null);
  const card = T.named({}, wrong('as', 2), DAY), again = F.update(null, 1, DAY, 'heart:as');
  ok('one named wrongly gets the card FSRS gives a first answer that was wrong, due the next day, with the version it was asked in', J(card) === J(Object.assign({}, again, { v: 2 })) && card.due === NEXT && card.v === 2, J(card));
  const cards = { as: card };
  ok('it is not due on the day it was named, and is the day after', T.count(cards, DAY) === 0 && J(T.due(cards, NEXT)) === J(['as']));
  ok('named again the same day it does not move, rightly or wrongly: the first answer of a day counts', T.named(cards, wrong('as'), DAY) === null && T.named(cards, q('as', 'as'), DAY) === null);
  const good = T.named(cards, q('as', 'as', 1), NEXT);
  ok('due and named rightly, it is Good, and goes further off', good && good.reps === 1 && good.v === 1 && good.due > NEXT && T.count({ as: good }, NEXT) === 0 && J(Object.assign({}, good, { v: undefined })) === J(Object.assign({}, F.update(card, 3, NEXT, 'heart:as'), { v: undefined })), J(good));
  const early = F.addDays(NEXT, 1);
  ok('named rightly before it is due it does not move, so practice cannot push a review away; wrongly, it comes back', good.due > early && T.named({ as: good }, q('as', 'as'), early) === null && T.named({ as: good }, wrong('as'), early).lapses === 2);
  const at = d => ({ due: d, last: '2026-03-01', reps: 1, lapses: 1, ivl: 2, stability: 2, difficulty: 6 });
  ok('several due come longest due first, and a heart this copy does not know is left alone', J(T.due({ ms: at('2026-03-06'), nosuch: at('2026-03-01'), as: at('2026-03-04'), tr: at('2026-03-09') }, DAY)) === J(['as', 'ms']));
  ok('an exam date brings a card back before it, as it does a question', T.count({ as: Object.assign(at('2026-05-01'), { stability: 1 }) }, '2026-03-19', '2026-03-20') === 1 && T.count({ as: at('2026-05-01') }, '2026-03-19') === 0);
  const frozen = Object.freeze({ as: Object.freeze(card) }), was = J(frozen); T.named(frozen, wrong('as'), NEXT); T.due(frozen, NEXT);
  ok('nothing given is changed', J(frozen) === was);
}

head('the heart a question is about');
{
  const of = o => T.forQuestion(o), first = o => { const r = of(o); return r && r.hearts.join(); };
  ok('a topic tag that is a heart names it, whatever its capitals and punctuation', first({ topics: ['Cardiac tamponade'] }) === 'tamponade' && first({ topics: 'low-flow, LOW-GRADIENT aortic stenosis' }) === 'lflg' && first({ topics: ['Low-Flow Low-Gradient Aortic Stenosis'] }) === 'lflg' && first({ topics: ['HOCM'] }) === 'hcm' && of({ topics: ['mitral stenosis'] }).chapter === '', first({ topics: ['Low-Flow Low-Gradient Aortic Stenosis'] }));
  ok('two at the most, each once', first({ topics: ['tamponade', 'cardiac tamponade', 'constrictive pericarditis', 'aortic stenosis'] }) === 'tamponade,constriction');
  ok('a tag that is not a heart offers none, and the chapter is not asked instead', of({ topics: ['Endocarditis'], ch: 'Valvular Disease' }) === null);
  ok('a tag that only holds a heart\'s name is not that heart', of({ topics: ['Anticoagulation after mitral stenosis repair'] }) === null);
  const ch = of({ ch: 'Pericardial Disease' });
  ok('with no tags, the chapter\'s hearts, said to be the chapter\'s; a chapter with none in Echo Studio offers none', J(ch.hearts) === J(['tamponade', 'constriction']) && ch.chapter === 'Pericardial Disease' && first({ ch: 'Valvular heart disease' }).startsWith('as,') && of({ ch: 'Arrhythmias' }) === null && of({}) === null && of(null) === null);
  /* The question's text is a trap: read once, it says so. */
  const read = []; const trap = { ch: 'Arrhythmias', topics: ['tamponade'] }; ['s', 'o', 'ex', 'id', 'ci', 'n'].forEach(k => Object.defineProperty(trap, k, { get() { read.push(k); return 'cardiac tamponade'; } }));
  const bare = { ch: 'Arrhythmias' }; ['s', 'o', 'ex'].forEach(k => Object.defineProperty(bare, k, { get() { read.push(k); return 'cardiac tamponade'; } }));
  ok('the stem, the options and the commentary are never read', first(trap) === 'tamponade' && of(bare) === null && read.length === 0, read.join());
  const ids = Object.keys(T.TOPICS), odd = ids.filter(id => !E.DISEASES.some(d => d.id === id && d.name === T.nameOf(id)));
  const listed = [...new Set(['Pericardial', 'Valvular', 'Heart failure', 'Pulmonary circulation'].flatMap(c => of({ ch: c }).hearts))];
  ok('each heart is one Echo Studio lists, by its own name', odd.length === 0 && listed.every(id => T.TOPICS[id]), odd.map(id => id + ' ' + T.nameOf(id)).join(', '));
  const words = ids.flatMap(id => T.TOPICS[id].map(t => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()));
  ok('and no tag means two hearts', new Set(words).size === words.length, words.filter((w, i) => words.indexOf(w) !== i).join());
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
