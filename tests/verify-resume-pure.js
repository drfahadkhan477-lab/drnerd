#!/usr/bin/env node
/*
 * A practice deck put down and taken up again where it was left — src/core/resume.js.
 *
 *   node tests/verify-resume-pure.js
 *
 * Pure Node, over an invented pool. Every expected deck is worked out here from the rules.
 *
 * What is measured, rather than assumed:
 *   - only an "all" deck is kept, under its chapter or the whole bank; review, missed and the rest never are;
 *   - a deck kept is written under its key, and past twelve the oldest touched goes, a record with no time first;
 *   - a kept deck comes back in its saved order, at the question it was on (question one included), with its
 *     answers and counts, a miss dealt again at its end included (twice at most, every question at least once);
 *   - and does not when the bank has lost one of its questions, when the pool is not the deck's, when it sits on an
 *     answered last question, when its place is outside the deck, or when it is no record at all;
 *   - the page's names are the calls into this, written into the page once, above them, with no second copy.
 *
 * verify-resume is the browser half: it puts a deck down and takes it up in the built page, across a reload.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
const R = require('../src/core/resume.js').Resume;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const safely = fn => { try { return fn(); } catch (e) { return 'THREW ' + e.message; } };

head('which decks are kept');
{
  ok('an "all" deck is kept under its chapter, or the whole bank\'s', R.key('Valves', 'all') === 'all|Valves' && R.key(null, 'all') === 'all|*' && R.key('', 'all') === 'all|*');
  ok('a review, missed, flagged or any other deck never is', ['due', 'missed', 'flagged', 'certain', 'exam', undefined].every(m => R.key('Valves', m) === null));
}

head('keeping one, and no more than twelve');
{
  const resume = {}, e = ts => ({ ids: ['a'], i: 0, ts });
  safely(() => R.keep(resume, 'all|Valves', e(5)));
  ok('a deck is written under its key', J(resume['all|Valves']) === J(e(5)) && R.MAX === 12);
  const many = {}; for (let k = 0; k < 12; k++) many['k' + k] = e(100 + k);
  many.noTime = { ids: ['x'], i: 0 };
  safely(() => R.keep(many, 'k12', e(500)));
  const left = Object.keys(many).sort();
  /* Twelve with a time, one without, and a fourteenth: two go, the one with no time (the oldest of all) and k0. */
  ok('past twelve the oldest touched go, a record with no time the oldest of all', left.length === 12 && !left.includes('noTime') && !left.includes('k0') && left.includes('k1') && left.includes('k12'), left.join(' '));
  safely(() => R.keep(many, 'k13', e(600)));
  ok('and the next, the oldest left', !('k1' in many) && Object.keys(many).length === 12 && 'k13' in many && 'k2' in many, Object.keys(many).sort().join(' '));
}

const POOL = ['q1', 'q2', 'q3', 'q4'].map(id => ({ id }));
const rec = over => Object.assign({ ids: ['q3', 'q1', 'q4', 'q2'], i: 2, answers: { 0: { selected: 1 }, 1: { selected: 0 } }, correct: 1, total: 2 }, over || {});

head('a kept deck comes back as it was');
{
  const r = safely(() => R.restore(rec(), POOL));
  ok('in its saved order, at its place, with its answers and counts', r && J(r.deck.map(q => q.id)) === J(['q3', 'q1', 'q4', 'q2']) && r.i === 2 && r.correct === 1 && r.total === 2 && J(r.answers) === J(rec().answers), J(r && { ids: r.deck.map(q => q.id), i: r.i }));
  ok('the questions are the pool\'s own', r && r.deck[0] === POOL[2]);
  const first = safely(() => R.restore(rec({ i: 0, answers: {} }), POOL));
  ok('question one is a place too: a deck put down there comes back there', first && first.i === 0, J(first && first.i));
  const last = safely(() => R.restore(rec({ i: 3, answers: {} }), POOL));
  ok('a deck on its last question, not yet answered, comes back', last && last.i === 3);
  const odd = safely(() => R.restore(rec({ answers: 'torn', correct: 'x', total: undefined }), POOL));
  ok('torn answers are none, and torn counts nought', odd && J(odd.answers) === '{}' && odd.correct === 0 && odd.total === 0, J(odd && [odd.answers, odd.correct, odd.total]));
}

head('a deck with a miss dealt again at its end');
{
  const again = safely(() => R.restore(rec({ ids: ['q3', 'q1', 'q4', 'q2', 'q1'], i: 4, answers: {} }), POOL));
  ok('comes back with the question twice, at the retry', again && J(again.deck.map(q => q.id)) === J(['q3', 'q1', 'q4', 'q2', 'q1']) && again.i === 4, J(again && again.deck.map(q => q.id)));
  ok('but not with a question three times', safely(() => R.restore(rec({ ids: ['q3', 'q1', 'q4', 'q2', 'q1', 'q1'] }), POOL)) === null);
  ok('nor with a repeat standing in for a question of the pool', safely(() => R.restore(rec({ ids: ['q3', 'q1', 'q4', 'q1'] }), POOL)) === null);
}

head('and does not, when it is no longer that deck');
{
  ok('the bank has lost one of its questions', safely(() => R.restore(rec(), POOL.slice(0, 3))) === null);
  ok('the pool is not the deck\'s: more questions than it holds', safely(() => R.restore(rec(), POOL.concat([{ id: 'q5' }]))) === null);
  ok('it sits on its last question, answered: a finished deck nobody cleared', safely(() => R.restore(rec({ i: 3, answers: { 3: { selected: 2 } } }), POOL)) === null);
  ok('its place is outside the deck', safely(() => R.restore(rec({ i: 4 }), POOL)) === null && safely(() => R.restore(rec({ i: -1 }), POOL)) === null);
  /* A restored backup's deck is any list of strings, and the pool was read through a plain object: a saved "toString"
     or "constructor" found what every object inherits, and a function was dealt as a question. Four saved ids over a
     pool of four, one of them a name every object has: no deck. */
  const inherited = ['toString', 'constructor', '__proto__', 'valueOf'].map(id => safely(() => R.restore(rec({ ids: ['q3', 'q1', id, 'q2'] }), POOL)));
  ok('an id every object inherits is no question of the pool, and the deck is not dealt', inherited.every(r => r === null), inherited.map(r => r === null ? 'null' : (r && r.deck ? r.deck.map(q => typeof q === 'function' ? 'FUNCTION' : (q && q.id) || typeof q).join(',') : String(r))).join(' | '));
  ok('it is no record, or one without questions', [null, undefined, {}, { ids: [] }, { ids: 'q1' }].every(x => safely(() => R.restore(x, POOL)) === null));
}

head('the page\'s names are the calls into this');
{
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = t => page.split(t).length - 1;
  ok('resumeKey() and restoreDeck() are one line each, handing over the page\'s record', n('function resumeKey(ch,mode){ return Resume.key(ch,mode); }') === 1 && n('function restoreDeck(qs,key){ return Resume.restore(key&&S.resume[key],qs); }') === 1);
  /* recordResume(), saveResume() and clearResume() are the module's since E1 part 7l; the page keeps a line each. */
  const LINES = ['function recordResume(){ return Resume.recordResume(RESUME_ENV); }', 'function saveResume(){ Resume.saveResume(RESUME_ENV); }',
    'function clearResume(ch,mode){ return Resume.clearResume(ch,mode,RESUME_ENV); }'];
  ok('recordResume(), saveResume() and clearResume() are one line each into the module, over RESUME_ENV', LINES.every(l => n(l) === 1), LINES.filter(l => n(l) !== 1).join(' | '));
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'resume.js'), 'utf8'));
  ok('recordResume() keeps the deck through keep(), with the time', MOD.split('  keep(env.S().resume,key,{ids:env.S().questions.map(q=>q.id), i:env.S().qIdx,').length === 2
     && MOD.split('answers:env.S().answers, correct:env.S().quizCorrect, total:env.S().quizTotal, ts:Date.now()});').length === 2);
  const slot = page.indexOf('@@SLOT[src:src/core/resume.js]@@');
  ok('the module is written into the page once, above them', slot >= 0 && n('@@SLOT[src:src/core/resume.js]@@') === 1 && slot < page.indexOf('function resumeKey('), slot < 0 ? 'no slot' : 'slot at ' + slot);
  ok('and the page keeps no second copy of the rules', n('RESUME_MAX') === 0 && n("'all|'+") === 0 && n('answers[i].selected!=null') === 0);
}

/* What Home's next step offers to resume (src/core/nextstep.js): said of a deck only if starting it takes it up there. */
head('the decks left unfinished');
{
  const bank = [['v1', 'V'], ['v2', 'V'], ['v3', 'V'], ['r1', 'R'], ['r2', 'R'], ['star', 'T'], ['b1', 'B']].map(([id, ch]) => ({ id, ch }));
  const all = bank.map(q => q.id), kept = x => Object.assign({ ids: ['v2', 'v1', 'v3'], i: 1, answers: { 0: { selected: 1 } }, ts: 50 }, x);
  const un = r => safely(() => R.unfinished(r, bank));
  const got = un({ 'all|V': kept(), 'all|*': kept({ ids: all, i: 4, ts: 70 }) });
  ok('each by its chapter, or null for the whole bank: the question it is at, counted from one, of how many, and when it was touched',
     J(got) === J([{ ch: 'V', i: 2, n: 3, retry: false, ts: 50 }, { ch: null, i: 5, n: 7, retry: false, ts: 70 }]), J(got));
  const opened = [{ i: 0, answers: {} }, { i: 0, answers: { 0: { selected: null, cf: 2 } } }, { i: 0, answers: undefined }].map(x => un({ 'all|V': kept(x) }));
  ok('a deck only opened, or marked how sure and not answered, is nothing left undone', opened.every(x => J(x) === '[]'), J(opened));
  ok('its first question answered, or passed by, it is', J(un({ 'all|V': kept({ i: 0 }) })) === J([{ ch: 'V', i: 1, n: 3, retry: false, ts: 50 }]) && un({ 'all|V': kept({ i: 1, answers: {} }) }).length === 1);
  const gone = [{ i: 2, answers: { 2: { selected: 0 } } }, { ids: ['v1', 'v2', 'zz'] }, { ids: ['v1', 'v2'] }, { ids: [] }, { i: 9 }].map(x => un({ 'all|V': kept(x) }));
  ok('one that restore() would not take up is not offered: finished, or of questions the bank has no longer or has more of', gone.every(x => J(x) === '[]'), J(gone));
  const dealt = i => un({ 'all|V': kept({ ids: ['v2', 'v1', 'v3', 'v2', 'v1'], i }) });
  ok('a miss dealt again at the end is not another question: still 2 of 3', J(dealt(1)) === J([{ ch: 'V', i: 2, n: 3, retry: false, ts: 50 }]), J(dealt(1)));
  ok('and among the misses dealt again, it is at which of those', J(dealt(3)) === J([{ ch: 'V', i: 1, n: 2, retry: true, ts: 50 }]), J(dealt(3)));
  ok('a record with no time is the oldest there is, one under another key is not a deck kept to be resumed, and none are none',
     J(un({ 'all|V': kept({ ts: undefined }), 'due|V': kept() })) === J([{ ch: 'V', i: 2, n: 3, retry: false, ts: 0 }]) && J(un({})) === '[]' && J(un(undefined)) === '[]');
  const r = { 'all|V': kept() }, was = J([r, bank]); un(r);
  ok('and nothing given is changed', J([r, bank]) === was);
}

head('moved from the page in E1, part 7l: the deck on screen kept, saved, and cleared');
{
  const world = (S, keyed = true) => {
    const log = [];
    const env = { S: () => S, resumeKey: (ch, mode) => (keyed ? ch + '/' + mode : null), save: () => log.push('save'), recordResume: () => (log.push('recordResume'), keyed) };
    return { env, log, S };
  };
  const quiz = () => ({ chapter: 'V', mode: 'all', screen: 'quiz', questions: POOL.slice(0, 3), qIdx: 1, answers: { 0: { selected: 2 } }, quizCorrect: 1, quizTotal: 1, resume: {} });
  { const w = world(quiz()); const kept = safely(() => R.recordResume(w.env)); const rec = w.S.resume['V/all'] || {};
    ok('the deck on screen is kept under its key, with where it is, what was answered and when, and nothing saved',
       kept === true && J(rec.ids) === J(['q1', 'q2', 'q3']) && rec.i === 1 && J(rec.answers) === J({ 0: { selected: 2 } }) && rec.correct === 1 && rec.total === 1 && typeof rec.ts === 'number' && w.log.length === 0, J([kept, rec, w.log]));
    const off = world(Object.assign(quiz(), { screen: 'home' })), none = world(Object.assign(quiz(), { questions: [] })), nokey = world(quiz(), false);
    const r = [off, none, nokey].map(x => safely(() => R.recordResume(x.env)));
    ok('off the quiz, with no deck, or in a mode never kept, nothing is kept', J(r) === J([false, false, false]) && [off, none, nokey].every(x => J(x.S.resume) === '{}'), J(r)); }
  { const w = world(quiz()); safely(() => R.saveResume(w.env)); const n = world(quiz(), false); safely(() => R.saveResume(n.env));
    ok('saving keeps the deck and then saves, and saves nothing when nothing was kept', J(w.log) === J(['recordResume', 'save']) && J(n.log) === J(['recordResume']), J([w.log, n.log])); }
  { const S = quiz(); S.resume = { 'V/all': { ids: ['q1'] }, 'W/all': { ids: ['q2'] } }; const w = world(S);
    const a = safely(() => R.clearResume('V', 'all', w.env)), b = safely(() => R.clearResume('X', 'all', w.env));
    const n = world(quiz(), false); const c = safely(() => R.clearResume('V', 'all', n.env));
    ok('clearing drops that deck alone and saves; one not kept, or a mode never kept, is no change and no save',
       a === true && b === false && c === false && J(Object.keys(w.S.resume)) === J(['W/all']) && J(w.log) === J(['save']) && n.log.length === 0, J([a, b, c, w.S.resume, w.log])); }
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'resume.js'), 'utf8'));
  const asked = [...new Set([...MOD.slice(MOD.indexOf('function recordResume(')).matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  ok('RESUME_ENV lends the page\'s own names, and only what the three ask', page.split('const RESUME_ENV={S:()=>S,resumeKey:(ch,mode)=>resumeKey(ch,mode),recordResume:()=>recordResume(),save:()=>save()};').length === 2
     && J(asked) === J(['S', 'recordResume', 'resumeKey', 'save']) && !page.includes('delete S.resume[key]'), J(asked));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
