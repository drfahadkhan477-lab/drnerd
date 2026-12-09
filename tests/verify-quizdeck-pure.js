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
 *   - the page's startQuiz() (src/app/quiz.js's QuizScreen.start since E1 part 4c, over QUIZ_START_ENV) asks this for its deck, says what an empty one says and stops, shuffles only when this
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
  /* startQuiz() is one line into src/app/quiz.js's QuizScreen.start since roadmap E1, part 4c: its body is read there,
     comments blanked like the page's, with the page's names read through env. */
  const a = pageSrc.indexOf('function startQuiz(ch,mode=\'all\',deck){');
  const quizSrc = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'quiz.js'), 'utf8'));
  const s0 = quizSrc.indexOf('function start(ch,mode,deck,env){'), body = s0 < 0 ? '' : quizSrc.slice(s0, quizSrc.indexOf('\n}', s0));
  ok('startQuiz() asks for its deck, says what an empty one says and stops, and shuffles only when this says so',
     body.startsWith("function start(ch,mode,deck,env){\n  const picked=env.QuizDeck().pick(env.deckEnv(),ch,mode,deck);\n  if(picked.empty){env.toast(picked.empty);return;}\n  let qs=picked.qs;")
     && body.includes('if(env.QuizDeck().shuffles(mode,deck)) qs=env.shuf(qs);')
     && pageSrc.split("function startQuiz(ch,mode='all',deck){ return QuizScreen.start(ch,mode,deck,QUIZ_START_ENV); }").length === 2
     && pageSrc.includes('deckEnv:()=>QUIZ_DECK_ENV,QuizDeck:()=>QuizDeck,'), body.slice(0, 100));
  const ENV = "const QUIZ_DECK_ENV={missed:()=>S.missed,byId:id=>QBYID[id],flagged:()=>flaggedQs(),certain:()=>certainWrongQs(),\n  due:()=>reviewDeck(reviewQueue(20)),pool:()=>POOL};";
  const slot = pageSrc.indexOf('@@SLOT[src:src/core/quizdeck.js]@@');
  ok('QUIZ_DECK_ENV hands over the page\'s missed, its questions by id, its flagged, Certain-and-wrong and review decks and its bank, and the module is written in once, above them',
     pageSrc.split(ENV).length === 2 && slot >= 0 && pageSrc.indexOf('@@SLOT[src:src/core/quizdeck.js]@@', slot + 1) < 0 && slot < pageSrc.indexOf(ENV) && pageSrc.indexOf(ENV) < a,
     slot < 0 ? 'no slot' : `slot ${slot}, env ${pageSrc.indexOf(ENV)}, startQuiz ${a}`);
}

head('what the page reads of the deck, moved from the page (roadmap E1, the readers)');
{
  const val = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  const qs = [{ id: 'a' }, { id: 'b' }];
  const S = (screen, questions, qIdx) => ({ screen, questions, qIdx });
  ok('on a quiz with questions, the question on screen is the deck\'s at its place, the very question', val(() => D.current(S('quiz', qs, 1))) === qs[1]);
  const offs = [S('home', qs, 0), S('quiz', [], 0), S('mock', qs, 0), S('stats', [], 0)].map(s => val(() => J(D.current(s)))).join(' ');
  ok('off the quiz, or with no deck, there is none', offs === 'null null null null', offs);
  const on = [S('quiz', qs, 0), S('quiz', [], 0), S('home', qs, 0), S('mock', qs, 0)].map(s => val(() => D.onSession(s))).join(' ');
  ok('a session is on only on a quiz with questions', on === 'true false false false', on);
  let asked = 0; const mq = { id: 'm1' }, mockQ = () => (asked++, mq);
  ok('a render draws the quiz\'s question on a quiz, and does not ask the mock block', val(() => D.shown(S('quiz', qs, 0), mockQ)) === qs[0] && asked === 0, `${asked} asks of the block`);
  ok('on the mock screen it draws the block\'s question, asked once', val(() => D.shown(S('mock', [], 0), mockQ)) === mq && asked === 1, `${asked} asks`);
  const none = [S('home', [], 0), S('quiz', [], 0)].map(s => val(() => J(D.shown(s, mockQ)))).join(' ');
  ok('anywhere else, or a quiz with no deck, none, and the block is not asked', none === 'null null' && asked === 1, `${none}, ${asked} asks`);

  const C = require('../src/core/calib.js').Calib;
  const wrong = q => ({ q, m: 'practice', ok: false, cf: 3 });
  const LOG3 = [wrong('x'), wrong('gone'), wrong('y')];
  const BANK = { x: { id: 'x' }, y: { id: 'y', bad: true } };
  const ids = val(() => J(C.certainWrong(LOG3)));
  const got = val(() => C.certainWrongQs(LOG3, BANK));
  ok('the questions answered Certain and still wrong are certainWrong()\'s ids found in the bank, the very questions',
     ids === J(['y', 'gone', 'x']) && Array.isArray(got) && got.length === 1 && got[0] === BANK.x, `ids ${ids}, questions ${val(() => J(got))}`);
  const gone = val(() => J(C.certainWrongQs([wrong('gone'), wrong('y')], BANK)));
  ok('one the bank no longer has, or has quarantined, is left out', gone === '[]', gone);
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'), page = blankComments(raw), n = t => page.split(t).length - 1;
  const LINES = ['function currentQ(){ return QuizDeck.current(S); }', 'function onSession(){ return QuizDeck.onSession(S); }', 'function renderQ(){ return QuizDeck.shown(S,mockQ); }',
    'function certainWrongQs(){ return Calib.certainWrongQs(LOG,QBYID); }'];
  ok('the page keeps currentQ(), onSession(), renderQ() and certainWrongQs(), each one line handing over S (and mockQ) or LOG and QBYID, defined once',
     LINES.every(l => n(l) === 1) && ['currentQ', 'onSession', 'renderQ', 'certainWrongQs'].every(f => n('function ' + f + '(') === 1), LINES.map(n).join(' '));
  const COPIES = ["S.questions[S.qIdx]:S.screen==='mock'?mockQ():null", 'Calib.certainWrong(LOG).map(', 'S.screen===\'quiz\'&&S.questions.length>0'];
  ok('and the page keeps no copy of the moved bodies', COPIES.every(t => n(t) === 0), COPIES.map(t => t.slice(0, 24) + ':' + n(t)).join(' '));
}

head('moved from the page in E1, part 7l: a review session dealt');
{
  const val = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  const Q = ['d1', 'n1', 'd2', 'n2'].map(id => ({ id }));
  /* Confusable and FSRS recorded rather than run: what reviewDeck() hands them, and what it makes of their answers. */
  const world = (o = {}) => {
    const log = [], S = { srs: { d1: { due: 'past' }, d2: { due: 'past' }, n2: { due: 'later' } }, examDate: o.exam || null };
    const env = { S: () => S, POOL: () => POOL, PAIR_MAX: () => 4, QBYID: () => BY, todayISO: () => '2026-03-08',
      shuf: qs => (log.push('shuf ' + qs.map(q => q.id)), qs.slice().reverse()),
      Memory: () => o.memory,
      Confusable: () => ({ sets: (mem, pool) => (log.push('sets ' + J(mem) + ' ' + (pool === POOL)), 'SETS'),
        partners: (base, sets, pool, opt) => (log.push('partners ' + base.map(q => q.id) + ' ' + sets + ' ' + opt.max + ' ' + ['d1', 'zz'].map(opt.prefer)), 'EXTRA'),
        arrange: (base, opt) => (log.push('arrange ' + base.map(q => q.id) + ' ' + opt.partners + ' ' + (opt.byId === BY)), [Q[3], Q[1], Q[2], Q[0], { id: 'p' }]) }),
      FSRS: () => ({ examWindow: (today, exam) => (exam ? { finalFortnight: exam === 'near' } : null), isDue: card => !!card && card.due === 'past' }) };
    return { env, log };
  };
  const w = world();
  const dealt = val(() => D.reviewDeck(Q, w.env).map(q => q.id).join(','));
  ok('shuffled, the look-alikes Apex noted put beside their partners (a card met first), and arranged: Confusable\'s order, as it gives it',
     dealt === 'n2,n1,d2,d1,p' && J(w.log) === J(['shuf d1,n1,d2,n2', 'sets [] true', 'partners n2,d2,n1,d1 SETS 4 0,1', 'arrange n2,d2,n1,d1 EXTRA true']), dealt + ' ' + J(w.log));
  const m = world({ memory: { all: () => ['gap'] } }); val(() => D.reviewDeck(Q, m.env));
  ok('the gap memories are read where the page has Memory', m.log[1] === 'sets ["gap"] true', J(m.log));
  const far = world({ exam: 'far' }); const near = world({ exam: 'near' });
  const a = val(() => D.reviewDeck(Q, far.env).map(q => q.id).join(',')), b = val(() => D.reviewDeck(Q, near.env).map(q => q.id).join(','));
  ok('in an exam\'s last fortnight the due cards come first, in the queue\'s order, then the rest as arranged; before it, as arranged', a === 'n2,n1,d2,d1,p' && b === 'd1,d2,n2,n1,p', a + ' | ' + b);
  const src = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'quizdeck.js'), 'utf8'));
  const asked = [...new Set([...MOD.slice(MOD.indexOf('function reviewDeck(')).matchAll(/\benv\.(\w+)/g)].map(x => x[1]))].sort();
  const ENV = "const REVIEW_DECK_ENV={S:()=>S,POOL:()=>POOL,Confusable:()=>Confusable,Memory:()=>(typeof Memory!=='undefined'?Memory:undefined),PAIR_MAX:()=>PAIR_MAX,\n  QBYID:()=>QBYID,FSRS:()=>FSRS,shuf:qs=>shuf(qs),todayISO:()=>todayISO()};";
  ok('the page keeps it as one line into QuizDeck over REVIEW_DECK_ENV, which lends the page\'s own names and only what it asks',
     src.split('function reviewDeck(qs){ return QuizDeck.reviewDeck(qs,REVIEW_DECK_ENV); }').length === 2 && src.split(ENV).length === 2
     && J(asked) === J(['Confusable', 'FSRS', 'Memory', 'PAIR_MAX', 'POOL', 'QBYID', 'S', 'shuf', 'todayISO']) && !src.includes('Confusable.partners('), J(asked));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
