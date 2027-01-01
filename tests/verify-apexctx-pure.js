#!/usr/bin/env node
/*
 * What Apex is told about the fellow's answer and their misses, and what it may not be told — over the page's own code.
 *
 *   node tests/verify-apexctx-pure.js
 *
 * No browser and no build. runTool(), flushNav(), aiCtx() and the helpers they call are cut out of app/systole.html
 * (tests/_appcut.js: each anchor once), with the page's own turn state (APEX_TURN, made by src/core/apexturn.js, and
 * the old names the tools still say, which the page defines as views of it), and run in a vm over an invented world: one question keyed C, answered B, the review
 * log row the page writes for that answer, and the real src/core/apexsignals.js. Nothing here copies what the page does.
 *
 * What is measured, rather than assumed:
 *   - open mode is told what was chosen, that it was not the answer, how sure, how long and why the fellow says they missed it;
 *   - grounded mode, which withholds the answer key and the bank's wording, is told how sure and how long and that they answered,
 *     and nothing that names the option or says whether it was right or why it was missed: beside the missed-id lists it already
 *     has, each is the key by another name;
 *   - the misses tool gives the option chosen, the keyed option, the stem and the options' wording in open mode, and in grounded
 *     mode only which items and how they went in the fellow's own terms (a miss rules its option out, so that is withheld too);
 *   - the line about the question is told only on the quiz, for the question open, once it is answered;
 *   - the performance tool says how they answer and whether they are on track; the plan tool builds the session the page
 *     builds and queues it to open after the reply; a quiz can be asked of the flagged questions;
 *   - while a mock block is open every tool refuses, the bank door included, and nothing queued opens: a reply that was on its
 *     way when the block was opened cannot carry into it;
 *   - grounded ranking of the same notes stays the same when only bank commentary changes.
 */
'use strict';
const vm = require('vm');
const { cut } = require('./_appcut.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const safely = (fn, otherwise) => { try { return fn(); } catch (_) { return otherwise; } };

const APP = 'app/systole.html';
const code = [
  cut(APP, 'const BANK=(window.SYSTOLE_BANK', '\n/* ═══════════ custom line-icon system'),
  /* The turn's state, as the page makes it: the module (its slot is filled by cut), the one owner, and the views that
     give the tools pendingNav, toolTrace and groundedTurnLeft. Until the state had an owner this world got
     groundedTurnLeft from a `let` that happened to stand inside the next cut, and pendingNav from a plain property
     below; neither was the page's. `window` is this world itself (world() below), as in the page. */
  cut(APP, '@@SLOT[src:src/core/apexturn.js]@@', "pendingNav:apexTurnView('nav')});", { inclusive: true }),
  /* The ranker, the index's state and INDEX_ENV stand above REF's initializer since E1 part 7n: their own cut, first. */
  cut(APP, '@@SLOT[src:src/core/refseed.js]@@', 'function refHash(s){'),
  cut(APP, '@@SLOT[src:src/core/ranker.js]@@', 'stubTerms:t=>stubTerms(t)};', { inclusive: true }),
  cut(APP, '@@SLOT[src:src/core/terms.js]@@', 'function refAdd(title,body,tags,source){'),
  cut(APP, 'const TOOLS=[', '\n/* pendingNav and toolTrace are views of the turn\'s state'),
  /* apexAway() is one line into src/app/mock.js since E1 part 7o: the module, as its slot writes it, comes too. */
  cut(APP, '@@SLOT[src:src/app/mock.js]@@', '\nfunction buildMock(){'),
  cut(APP, 'function apexAway(){', '\nfunction runTool(name,input){'),
  cut(APP, 'function runTool(name,input){', '\nfunction flushNav(){'),
  cut(APP, 'function flushNav(){', '\n/* ═══════ reference-note library UI'),
  /* flushNav() is src/core/apexturn.js's since E1 part 7q, handed APEX_CHAT_ENV, which the page makes below. */
  cut(APP, 'const APEX_CHAT_ENV={', '\n/* ═══════════ how much of a thread rides on a request'),
  cut(APP, 'function apexStandingLines(){', '\nfunction aiCtx(q){'),
  cut(APP, 'function aiCtx(q){', '\nconst CHIPS=['),
].join('\n');

const NOW = Date.now(), DAY = 86400000;
const q = { id: 'ZZ_7', ch: 'Invented chapter', n: 7, ci: 2, s: 'An invented stem: transthyretin amyloidosis, tafamidis or not.',
  o: ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map((t, i) => ({ l: 'ABCDE'[i], t: t + 'opt', p: 10 + i })), ex: 'Invented commentary, keyed sentinel kz9.' };
const other = { id: 'ZZ_8', ch: 'Another chapter', n: 8, ci: 0, s: 'Another invented stem.', o: [{ l: 'A', t: 'aopt' }, { l: 'B', t: 'bopt' }], ex: 'Another commentary.' };

/* The review log as the page writes it: the miss on ZZ_7 (chose B, Certain, 94 s, "misread the stem") and, after it, the self-rating the
   review screen logs, which is not an answer and carries neither a reason nor a choice. */
const missRow = over => Object.assign({ t: NOW - DAY, q: 'ZZ_7', ch: q.ch, g: null, ok: 0, m: 'practice', ms: 94000, cf: 3, why: 'misread', pick: 1 }, over || {});

function world(over) {
  over = over || {};
  const calls = [];
  const ctx = {
    ALL_Q: [q, other], REF: [], Memory: { build: () => '' }, Vision: { figureContextLine: () => '' }, figsHeld: () => [], AI: { provider: 'gemini' },
    AI_GROUNDED: !!over.grounded, BANK_INFO: require('../scripts/which-bank.js').ACCSAP,
    document: { documentElement: { hasAttribute: () => !!over.block } },
    ApexSignals: require('../src/core/apexsignals.js').ApexSignals,
    LOG: over.log || [missRow()], QBYID: { ZZ_7: q, ZZ_8: other },
    S: Object.assign({ screen: 'quiz', questions: [q], qIdx: 0, answered: true, selected: 1, answers: { 0: { cf: 3 } }, flagged: new Set(),
      missed: new Set(['ZZ_7']), mocks: [], examDate: null, chStats: { 'Invented chapter': { correct: 3, total: 10 } }, srs: {}, sessionCorrect: 3, sessionTotal: 10 }, over.S || {}),
    POOL: [q, other], CHAPTERS: [q.ch, other.ch].sort(), flaggedQs: () => (over.flagged || []), FSRS: { todayISO: () => '2026-10-16', daysBetween: () => 41 },
    examDaysLeft: () => (over.daysLeft === undefined ? null : over.daysLeft),
    dueQuestions: () => [], TOTAL_Q: 2, recentPerDay: () => 6, firstTries: () => ({ 'Invented chapter': { correct: 1, total: 4 } }),
    StudyPlan: { readiness: () => ({ text: 'INVENTED-READINESS: 41 days left, on track.' }) },
    planNow: m => ({ items: over.noPlan ? [] : [{ id: 'ZZ_7' }, { id: 'ZZ_8' }], text: over.noPlan ? 'Nothing to plan: there are no questions to draw from.' : m + ' min · 2 questions: 1 due for review, 1 new.' }),
    startPlan: m => calls.push(['plan', m]), jumpTo: id => calls.push(['open', id]), startQuiz: (ch, mode) => calls.push(['startQuiz', mode]),
    startAdhocQuiz: qs => calls.push(['quiz', qs.map(x => x.id)]), shuf: a => a,
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  ctx.AI_GROUNDED = !!over.grounded;
  ctx.calls = calls;
  ctx.tools = () => vm.runInContext('TOOLS', ctx);
  return ctx;
}
const text = (ctx, name, input) => safely(() => String(ctx.runTool(name, input || {}).result), 'THREW');
const ctxOf = (ctx, qq) => safely(() => ctx.aiCtx(qq), 'THREW');
const didLine = c => (c.match(/WHAT THE FELLOW DID ON THIS ITEM[^\n]*\n[^\n]*/) || [''])[0];

head('open mode: told what the fellow did, and what was wrong with it');
{
  const c = ctxOf(world(), q), d = didLine(c);
  ok('what was chosen, that it was not the answer, how sure, how long, and the reason they gave',
    /The fellow chose B, which was not the answer\. Before answering they marked themselves "Certain"\. They took 94 s\. They say they missed it because: Misread the stem\./.test(d), d);
  ok('and the instruction to engage with it, and to press on a wrong answer given with confidence', /engage with it\. A wrong answer given with high confidence is the most valuable thing to correct/.test(d));
  ok('a flag on the question is told too', /They flagged it to come back to\./.test(didLine(ctxOf(world({ S: { flagged: new Set(['ZZ_7']) } }), q))));
  ok('a right answer is told as right, with no reason',
    (() => { const d2 = didLine(ctxOf(world({ S: { selected: 2 }, log: [missRow({ ok: 1, pick: 2, why: null })] }), q)); return /The fellow chose C, which was right\./.test(d2) && !/because/.test(d2); })());
  ok('the reason comes from the answer, not from the self-rating logged after it',
    /missed it because: Misread the stem/.test(didLine(ctxOf(world({ log: [missRow(), { t: NOW, q: 'ZZ_7', ch: q.ch, g: 1, ok: 0, m: 'review', ms: null, cf: null, why: null, pick: null }] }), q))));
  ok('the time and the reason are those of the question open: another question\'s row does not lend its own',
    (() => { const d2 = didLine(ctxOf(world({ log: [missRow(), missRow({ q: 'ZZ_8', ms: 5000, why: 'gap' })] }), q)); return /They took 94 s/.test(d2) && /Misread the stem/.test(d2); })());
  ok('a question not answered yet is told nothing of this, whatever option is still marked', !/WHAT THE FELLOW DID/.test(ctxOf(world({ S: { answered: false, selected: null } }), q)) && !/WHAT THE FELLOW DID/.test(ctxOf(world({ S: { answered: false, selected: 1 } }), q)));
  ok('nor on any screen but the quiz', !/WHAT THE FELLOW DID/.test(ctxOf(world({ S: { screen: 'home' } }), q)));
  ok('nor for a question that is not the one open', !/WHAT THE FELLOW DID/.test(ctxOf(world({ S: { questions: [other] } }), q)));
  ok('nor without a recorded choice', !/WHAT THE FELLOW DID/.test(ctxOf(world({ S: { selected: null } }), q)));
  ok('the model is not told it in the browsing context, where no question is open', !/WHAT THE FELLOW DID/.test(ctxOf(world(), null)));
}

head('the choice is told in the bank\'s own letters, from the latest answer, and with the history there is');
{
  const odd = { id: 'ZZ_9', ch: 'Lettered chapter', n: 9, ci: 3, s: 'A stem.', o: ['v', 'w', 'x', 'y'].map((t, i) => ({ l: 'VWXY'[i], t: t + 'opt' })), ex: 'x' };
  const w = world({ S: { questions: [odd], selected: 1, answers: { 0: { cf: 1 } } }, log: [missRow({ q: 'ZZ_9', pick: 1 })] });
  w.QBYID.ZZ_9 = odd;
  const d = didLine(ctxOf(w, odd));
  ok('the letter is the bank\'s: a choice of the second option in a bank lettered V to Y is W', /The fellow chose W, which was not the answer\./.test(d), d);
  ok('the latest answer to the question is the one that is told: its reason, not an earlier one\'s',
    (() => { const d2 = didLine(ctxOf(world({ log: [missRow({ why: 'gap', ms: 5000 }), missRow({ why: 'misread', ms: 94000 })] }), q)); return /Misread the stem/.test(d2) && /94 s/.test(d2) && !/Didn't know/.test(d2); })());
  const block = { ts: NOW - 2 * DAY, n: 20, answered: 20, correct: 15, ms: 600000, limit: null, ch: null, by: { A: [8, 10], B: [7, 10] } };
  ok('the last mock block is in how they answer', /Last mock block \(2 days ago\): 15 of 20 right \(75%\)/.test(ctxOf(world({ S: { mocks: [block] } }), q)));
  ok('a tool called with no input is a tool called with none', /\[ZZ_7\]/.test(safely(() => String(world().runTool('get_misses').result), 'THREW')));
}

head('grounded mode: the choice, the confidence and the time, and nothing that is the key by another name');
{
  const c = ctxOf(world({ grounded: true }), q), d = didLine(c);
  ok('grounded mode is genuinely on', /commentary for this item is withheld/.test(c));
  ok('that they answered, how sure, how long: and not which option', /They have answered; the option they chose is withheld in grounded mode\. Before answering they marked themselves "Certain"\. They took 94 s\./.test(d) && !/fellow chose/.test(d), d);
  ok('and no verdict, no reason, no remark about a wrong answer',
    !/not the answer|which was right|because|wrong|most valuable/.test(d), d);
  ok('a right answer reads the same as a wrong one, and a different option the same as this one: the option is not told, so the record cannot give the key',
    didLine(ctxOf(world({ grounded: true, S: { selected: 2 }, log: [missRow({ ok: 1, pick: 2, why: null })] }), q)) === d);
  ok('the key, the commentary and the candidates\' percentages are still withheld',
    !/← CORRECT|kz9|of candidates chose|OFFICIAL/.test(c));
}

head('how they answer: told in both modes, whatever the question');
{
  const log = Array.from({ length: 14 }, (_, i) => missRow({ q: 'X' + i, ok: i < 9 ? 1 : 0, cf: 3, why: i < 9 ? null : 'gap', pick: null }));
  for (const grounded of [false, true]) {
    const w = world({ grounded, log: log.concat([missRow()]), daysLeft: 41, flagged: [q] });
    const c = ctxOf(w, q);
    ok((grounded ? 'grounded' : 'open') + ': the block is there, with certain-and-wrong, the exam and the flags',
      /HOW THE FELLOW ANSWERS/.test(c) && /Marked Certain on 15 answers and was wrong on 6 of them \(40%\)\./.test(c) && /The exam is in 41 days\./.test(c) && /1 question flagged to come back to\./.test(c));
  }
  ok('and in the browsing context, where no question is open', /HOW THE FELLOW ANSWERS[^\n]*\n[^\n]*Marked Certain/.test(ctxOf(world({ log }), null)));
  ok('a thin log says nothing: no block at all', !/HOW THE FELLOW ANSWERS/.test(ctxOf(world(), q)));
  ok('a log that is not a list costs the block and not the turn', (() => { const c = ctxOf(world({ log: 'abc' }), q); return typeof c === 'string' && c !== 'THREW' && !/HOW THE FELLOW ANSWERS/.test(c) && /CURRENT QUESTION/.test(c); })());
  ok('and when the module is missing the turn goes on', (() => { const w = world(); w.ApexSignals = undefined; const c = ctxOf(w, q); return c !== 'THREW' && /CURRENT QUESTION/.test(c) && !/WHAT THE FELLOW DID|HOW THE FELLOW ANSWERS/.test(c); })());
}

head('get_misses: the keyed option and the wording in open mode, only which items in grounded mode');
{
  const open = text(world(), 'get_misses');
  ok('open: the item, the choice and the key, how sure, the reason, the time', /\[ZZ_7\] Invented chapter, item 7 — yesterday\n  Chose B; the key is C\. Marked "Certain"\. Reason given: Misread the stem\. 94 s\./.test(open), open.slice(0, 220));
  ok('open: the stem and the wording of the two options', /Stem: An invented stem/.test(open) && /\n  B: betaopt/.test(open) && /\n  C: gammaopt/.test(open));
  ok('open: not the commentary, which the bank tool gives and this does not', !/kz9/.test(open));
  const g = text(world({ grounded: true }), 'get_misses'), rows = g.split('\n\n').slice(1).join('\n\n');
  ok('grounded: the item, how sure, the reason and the time', /\[ZZ_7\] Invented chapter, item 7 — yesterday\n  Marked "Certain"\. Reason given: Misread the stem\. 94 s\./.test(g), g.slice(0, 260));
  ok('grounded: no choice, no key, no stem, no option wording, no commentary', !/Chose|Choice|the key|Stem:|opt\b|kz9|transthyretin|tafamidis/.test(rows), rows.slice(0, 200));
  ok('grounded: it says it withholds them, so the model does not go looking', /Grounded mode: the key, the stems, the options' wording and the option the fellow chose are withheld\./.test(g));

  ok('a question answered right since is not a miss', /No recent misses/.test(text(world({ log: [missRow(), missRow({ ok: 1, pick: 2, why: null })] }), 'get_misses')));
  ok('nor one the app no longer calls missed', /No recent misses/.test(text(world({ S: { missed: new Set() } }), 'get_misses')));
  ok('the limit is the fellow\'s to ask for, one to fifteen', (() => {
    const many = Array.from({ length: 20 }, (_, i) => missRow({ q: 'L' + i, t: NOW - i * 1000 }));
    const w = world({ log: many }); const byId = {}; many.forEach(r => { byId[r.q] = Object.assign({}, other, { id: r.q }); }); w.QBYID = byId; w.S.missed = new Set(many.map(r => r.q));
    const n = input => (String(w.runTool('get_misses', input).result).match(/^\[L\d+\]/gm) || []).length;
    return n({}) === 8 && n({ limit: 3 }) === 3 && n({ limit: 99 }) === 15 && n({ limit: 0 }) === 1;
  })());
}

head('the tools the page declares');
{
  const w = world(), tools = safely(() => w.tools(), []);
  const names = tools.map(x => x.name);
  const byName = n => tools.filter(x => x.name === n)[0] || {};
  ok('the misses tool and the plan tool are declared, with their one argument each',
    names.indexOf('get_misses') >= 0 && names.indexOf('plan_session') >= 0 &&
    (byName('get_misses').input_schema || { properties: {} }).properties.limit.type === 'integer' && (byName('plan_session').input_schema || { properties: {} }).properties.minutes.type === 'integer');
  ok('the quiz tool can be asked of the flagged questions', ((byName('start_quiz').input_schema || { properties: {} }).properties.flagged_only || {}).type === 'boolean');
  ok('every tool the page declares has a door: none answers "Unknown tool."', names.length >= 10 && names.every(n => text(world(), n) !== 'Unknown tool.'), names.filter(n => text(world(), n) === 'Unknown tool.').join(' '));
  ok('the misses tool says what open mode gives and what grounded mode withholds',
    /the keyed option, the stem and the wording of the two options/.test(byName('get_misses').description || '') &&
    /Grounded mode withholds the keyed option, the stems, the options' wording and the option they chose/.test((safely(() => world({ grounded: true }).tools(), []).filter(x => x.name === 'get_misses')[0] || {}).description || ''));
  ok('and the performance tool says it now also tells how they answer and whether they are on track', /how they answer/.test(byName('get_performance').description || '') && /on track/.test(byName('get_performance').description || ''));
}

head('get_performance, plan_session and start_quiz');
{
  const log = Array.from({ length: 14 }, (_, i) => missRow({ q: 'X' + i, ok: i < 9 ? 1 : 0, cf: 3, why: i < 9 ? null : 'gap', pick: null }));
  const perf = text(world({ log }), 'get_performance');
  ok('performance still gives the score and the chapters', /Answered overall: 3\/10/.test(perf) && /Invented chapter: first tries 1\/4 \(25%\); every answer 3\/10 \(30%\)/.test(perf), perf.slice(0, 260));
  ok('and now how they answer', /\n\nHow they answer:\nMarked Certain on 14 answers and was wrong on 5 of them \(36%\)\./.test(perf));
  ok('and whether they are on track', /\n\nOn track for the exam\? INVENTED-READINESS: 41 days left, on track\./.test(perf));
  ok('a thin log adds no "how they answer" section', !/How they answer/.test(text(world(), 'get_performance')));
  const w = world();
  const planned = text(w, 'plan_session', { minutes: 30 });
  ok('plan: it says what the session holds and that it opens after the reply', /^30 min · 2 questions: 1 due for review, 1 new\. It will open as a review session as soon as this reply finishes/.test(planned), planned);
  ok('plan: the session is queued, not started', JSON.stringify(w.pendingNav) === '{"kind":"plan","minutes":30}' && w.calls.length === 0);
  w.flushNav();
  ok('and opens when the reply is over, as the page\'s own plan', JSON.stringify(w.calls) === '[["plan",30]]' && w.pendingNav === null);
  ok('minutes: five to a hundred and twenty, twenty when not a whole number', (() => {
    const m = input => { const x = world(); x.runTool('plan_session', input); return x.pendingNav && x.pendingNav.minutes; };
    return m({ minutes: 1 }) === 5 && m({ minutes: 500 }) === 120 && m({ minutes: 45 }) === 45 && m({}) === 20 && m({ minutes: '45' }) === 20 && m({ minutes: 2.5 }) === 20;
  })());
  ok('nothing to plan: it says so and queues nothing', (() => { const x = world({ noPlan: true }); const r = text(x, 'plan_session'); return /Nothing to plan/.test(r) && x.pendingNav === null; })());
  const fq = world({ flagged: [q, other] });
  fq.runTool('start_quiz', { flagged_only: true });
  ok('a quiz of the flagged questions', JSON.stringify(fq.pendingNav) === '{"kind":"quiz","ids":["ZZ_7","ZZ_8"]}', JSON.stringify(fq.pendingNav));
  ok('flagged and missed together are the flagged questions that are missed', (() => { const x = world({ flagged: [q, other] }); x.runTool('start_quiz', { flagged_only: true, missed_only: true }); return JSON.stringify(x.pendingNav) === '{"kind":"quiz","ids":["ZZ_7"]}'; })());
  ok('flagged restricts what else was asked: ids to the flagged ones among them, a chapter to the flagged in it, none flagged there is none', (() => {
    const run = (flagged, input) => { const x = world({ flagged }); const r = text(x, 'start_quiz', input); return { nav: JSON.stringify(x.pendingNav), r }; };
    return run([other], { question_ids: ['ZZ_7', 'ZZ_8'], flagged_only: true }).nav === '{"kind":"quiz","ids":["ZZ_8"]}' &&
      run([q, other], { chapter: 'Another', flagged_only: true }).nav === '{"kind":"quiz","ids":["ZZ_8"]}' &&
      /No questions matched/.test(run([q], { question_ids: ['ZZ_8'], flagged_only: true }).r) && /No questions matched/.test(run([q], { chapter: 'Another', flagged_only: true }).r);
  })());
  ok('with nothing flagged no quiz is built', (() => { const x = world({ flagged: [] }); const r = text(x, 'start_quiz', { flagged_only: true }); return /No questions matched/.test(r) && x.pendingNav === null; })());
}

head('grounded retrieval ranks notes before bank results can crowd them out');
{
  const w = world({ grounded: true });
  const query = 'alpha beta gamma delta epsilon zeta theta kappa';
  w.ALL_Q = Array.from({ length: 60 }, (_, i) => ({ ...q, id: 'CROWD_' + i,
    s: (query + ' ').repeat(8), ex: 'BANK-ONLY-ANSWER-SENTINEL' }));
  w.ALL_Q.push(...Array.from({ length: 300 }, (_, i) => ({ ...other, id: 'FILL_' + i,
    s: 'Unrelated invented background', ex: 'Background detail.' })));
  w.POOL = w.ALL_Q.filter(item => !item.bad);
  w.REF.push({ id: 'note-alpha', title: 'Alpha reference', source: 'Invented source',
    body: 'Alpha is the topic of this invented note. ' + 'Unrelated filler detail. '.repeat(100) });
  // Fixture precondition, not a passing product check: mixed ranking must lose the note,
  // while the actual notes-only ranker must still find it. No mocked search implementation.
  if (w.search(query, { limit: 40 }).some(h => h.meta.kind === 'r') ||
      w.search(query, { kind: 'r', limit: 6 })[0]?.meta.id !== 'note-alpha') {
    throw new Error('The invented bank must crowd out the note only in mixed ranking');
  }
  const context = w.groundedContext(query, null);
  ok('grounded context retains a relevant note despite higher ranked bank items',
    context.hits.length === 1 && context.hits[0].id === 'note-alpha' &&
    context.text.includes('Alpha is the topic') && !context.text.includes('BANK-ONLY-ANSWER-SENTINEL'));
  const result = w.runTool('search_question_bank', { query, limit: 2 });
  ok('grounded search tool retains the note and cites only the material it returns',
    result.cite?.length === 1 && result.cite[0].kind === 'r' && result.cite[0].id === 'note-alpha' &&
    result.result.includes('Alpha is the topic') && !result.result.includes('BANK-ONLY-ANSWER-SENTINEL'));
}

head('Grounded evidence within one long invented note');
{
  const w = world({grounded:true});
  const query = 'violet lantern';
  const early = 'EARLY: amber appendix. ';
  const recommendation = 'Violet lantern: use the fictional bell at 1.25 marks.';
  const exception = 'Exception: do not use it for group silver.';
  const body = early + 'Background. \r\n'.repeat(420) + '## Decision\r\n' + recommendation + '\r\n' +
    exception + '\r\n' + 'Additional detail. '.repeat(360) + 'TAIL';
  w.REF.push({id:'late',title:'Invented manual',body});
  const initial = w.retrievedContext(query,null);
  const tool = w.runTool('search_question_bank',{query,limit:1});
  const hit = initial.hits[0];
  ok('the first prompt and the search tool retain a late recommendation and its exception inside the excerpt limit',
    [initial.text,tool.result].every(t => t.includes(recommendation) && t.includes(exception) && !t.includes(early) &&
      !t.includes('TAIL') && t.length < 4600 && t.includes('excerpt: truncated')) &&
    hit?.id === 'late' && hit.clipped && tool.cite?.[0]?.id === hit.id);
  const span = /lines (\d+)–(\d+) · chars (\d+)–(\d+)/.exec(hit?.passage || '');
  const start = span && Number(span[3])-1, end = span && Number(span[4]);
  const original = body.slice(start,end);
  const line = pos => body.slice(0,pos).split(/\r\n?|\n/).length;
  ok('the shared label points to the exact later text and original CRLF lines',
    span && start > 0 && end-start <= 4000 && original.includes(exception) &&
    line(start) === +span[1] && line(end-1) === +span[2] &&
    hit.passage === tool.cite?.[0]?.passage && [initial.text,tool.result].every(t =>
      t.includes('passage: '+hit.passage) && t.includes(original)));
  const saved={id:hit.id,kind:'r',label:'Invented manual',passage:hit.passage};
  const read=(source,notes)=>safely(()=>w.ApexContext.readPassage(source,notes),undefined);
  const note=w.REF[0];
  ok('a saved non-prefix range reads only the original CRLF span after edits beyond it',
    read(saved,[{...note,body:body.replace('TAIL','EDIT')}])===original && original.includes(exception));
  ok('a same-length edit inside the labelled range cannot substitute a different exception',
    read(saved,[{...note,body:body.replace('silver','bronze')}])===null);
  ok('a different note id or title cannot stand in for the saved source',
    read(saved,[{...note,id:'other'}])===null && read(saved,[{...note,title:'Other'}])===null);
  ok('no passage is opened for a bank row or an altered or missing range',
    read({...saved,kind:'q'},[note])===null && read({...saved,passage:undefined},[note])===null &&
    read({...saved,passage:hit.passage.replace(/lines \d+/, 'lines 0')},[note])===null);
  const tight=w.groundedContext(query,null,1,initial.used-1);
  ok('a late passage that cannot fit supplies no citation or part of the recommendation',
    initial.text.includes(recommendation) && tight.full && !tight.hits.length && !tight.used && !tight.text.includes(recommendation));
  const earlyHit=w.groundedContext('amber appendix',null);
  ok('the same note can supply a different passage for a different question',
    earlyHit.text.includes(early) && !earlyHit.text.includes(exception) && earlyHit.hits[0]?.passage !== hit?.passage);
}
{
  const w=world({grounded:true});
  const query='violet lantern';
  const note={id:'edition',title:'Manual '+ 'a'.repeat(160)+' I',body:'Violet lantern. Group silver only.',
    source:'Atlas '+ 'b'.repeat(160)+' 2020'};
  w.REF.push(note);
  const hit=w.retrievedContext(query,null).hits[0];
  const tool=w.runTool('search_question_bank',{query,limit:1}).cite[0];
  const saved={...hit,label:note.title.slice(0,160)};
  const read=(patch,source=saved)=>w.ApexContext.readPassage(source,[{...note,...patch}]);
  ok('prompt and tool carry the same bounded publication label for the local answer',
    hit.publication===note.source.slice(0,159)+'…' && tool.publication===hit.publication &&
    !!hit.attribution && tool.attribution===hit.attribution && read({})===note.body);
  ok('a change beyond either displayed label invalidates the saved attribution',
    read({source:note.source.replace('2020','2024')})===null && read({title:note.title+'I'})===null);
  ok('a restored publication must also match the visible saved label',
    read({},{...saved,publication:'Different manual'})===null);
  const oldRow={kind:'r',id:note.id,label:saved.label,passage:saved.passage};
  ok('earlier passage records without publication metadata retain their original lookup',
    read({},oldRow)===note.body);
  note.title='Revised manual';
  const renamed=w.groundedContext(query,null);
  ok('the saved title comes from the supplied note even when its index entry is stale',
    renamed.text.includes('title: Revised manual') && renamed.hits[0].title===note.title);
  note.source='';
  const unlabeled=w.groundedContext(query,null).hits[0];
  ok('a newly attributed note cannot replace a previously unsourced passage',
    read({source:'Birch 2024'},{...unlabeled,label:note.title})===null);
}

{
  const w=world({grounded:true});
  const body='EARLY: HFpEF. EF > 35%. Use the marker. ' + 'Background detail. '.repeat(300) +
    '\nLATE: heart failure with reduced ejection fraction. EF ≤ 35%. Do not use the marker.';
  w.REF.push({id:'paired',title:'Invented pair',body});
  for(const query of ['HFrEF','EF <= 35%','do not use the marker']){
    const t=w.groundedContext(query,null).text;
    ok('the later passage wins on the medical terms in '+query, t.includes('LATE:') && !t.includes('EARLY:'));
  }
}

{
  // Without trimming the leading fragment, the window starting at
  // character 3201 would see STEMI where the source actually says NSTEMI.
  const w=world({grounded:true});
  const body='Intro. '.padEnd(3199,' ')+'NSTEMI. '+'Neutral detail. '.repeat(290)+'STEMI. Final qualification…';
  w.REF.push({id:'edge',title:'Invented protocol',body});
  const r=w.groundedContext('STEMI',null);
  ok('an overlap cannot create a sibling match and a source ellipsis counts toward the range',
    r.text.includes('Final qualification…') && !r.text.includes('NSTEMI') &&
    r.hits[0]?.passage?.endsWith('–'+body.length));
}

{
  // The winning region begins at 3200, so its lead-in first looks
  // for a boundary at 2200. A soft wrap can reverse the instruction.
  const query='cerulean lantern';
  const section='Cerulean lantern. ';
  function supplied(body,opening,tail=''){
    const w=world({grounded:true});
    const title='Invented manual';
    w.REF.push({id:'wrap',title,body});
    const initial=w.retrievedContext(query,null);
    const tool=w.runTool('search_question_bank',{query,limit:1});
    const hit=initial.hits[0];
    const text=w.ApexContext.readPassage({...hit,label:title},w.REF);
    return text && text.startsWith(opening) && text.includes(section) && text.includes(tail) &&
      text.length<=4000 && tool.cite?.[0]?.passage===hit.passage &&
      [initial.text,tool.result].every(t=>t.includes(text) && t.includes('passage: '+hit.passage));
  }
  const lead='Detail. '.repeat(275);
  const rest='detail '.repeat(260)+section+'Appendix. '.repeat(350);
  const wrapped='Do not\r\nuse the invented marker. ';
  ok('the prompt, tool and local passage keep a prohibition across a soft wrap',
    supplied(lead+wrapped+rest,wrapped));
  const avoided='Avoid doses above 1.25 marks when\nusing the silver dial. ';
  ok('a decimal within a wrapped warning does not end the warning',
    supplied(lead+avoided+rest,avoided));
  const negative='There is no evidence for ';
  // Put the first space the word cut can use immediately after 'no'.
  const beforeNo=lead.slice(0,-16).padEnd(lead.length-'There is '.length,' ');
  ok('a word boundary cannot drop the negative from a long unpunctuated line',
    supplied(beforeNo+negative+rest,negative));
  ok('a completed negative sentence stays outside the next instruction',
    supplied(lead+'Do not change the dial.\nUse the marker. '+rest,'Use the marker.'));
  ok('a paragraph break ends the scope of an earlier negative heading',
    supplied(lead+'Never\r\n\r\nUse the marker. '+rest,'\r\nUse the marker.') &&
    supplied(lead.slice(0,-8)+'Never \r\n\r\nUse the marker. '+rest,'Use the marker.'));
  ok('a scan starting inside a word cannot read its suffix as a negative',
    supplied(lead+'piano'.padEnd(162,' ')+'\nUse the marker. '+rest,'Use the marker.'));

  // Saving a trailing exception can also put the new start on a soft wrap.
  const prefix='Background '.repeat(15)+wrapped+'Detail. '.repeat(240)+section;
  const exception='Exception: avoid the silver group.';
  ok('moving the cut to retain a final exception also preserves the leading prohibition',
    supplied(prefix.padEnd(3960,' ')+'Use the blue signal.'.padEnd(40,' ')+exception,wrapped,exception));
}

{
  // A word cut can strand a qualification just past the recommendation,
  // or split the qualification itself. Keep the winning region intact.
  const decision='Use the fictional signal.';
  const query='cerulean lantern';
  const section='Cerulean lantern. ';
  const exception='Exception: do not use the signal at ≤ 1.25 marks in group silver.';
  const passage=(lead,offset,tail)=>{
    const w=world({grounded:true});
    const fill=n=>'Detail. '.repeat(Math.floor(n/8)).padEnd(n,' ');
    const prefix=fill(lead)+section;
    const body=prefix+fill(offset-prefix.length-decision.length-2)+decision+'\r\n'+tail;
    w.REF.push({id:'limit',title:'Invented manual',body});
    const initial=w.retrievedContext(query,null);
    const tool=w.runTool('search_question_bank',{query,limit:1});
    const label=initial.hits[0]?.passage;
    const span=/chars (\d+)–(\d+)/.exec(label||'');
    const start=span && Number(span[1])-1;
    const text=span && body.slice(start,Number(span[2]));
    return {start,text,shared:!!text && text.length<=4000 && tool.cite?.[0]?.passage===label &&
      [initial.text,tool.result].every(t=>t.includes(text) && t.includes('passage: '+label) && t.includes('excerpt: truncated'))};
  };
  for(const offset of [3950,4000]){
    const result=passage(2050,offset,exception);
    ok('both requests retain the decision and exception at offset '+offset,
      result.shared && result.start>0 && result.text.includes(section) && result.text.includes(decision+'\r\n'+exception));
  }
  const later=passage(5100,7800,'Unless the group is silver, use 1.25 marks. '+'Appendix. '.repeat(90));
  ok('a shifted late passage retains a split qualification and its original range',
    later.shared && later.start>3808 && later.text.includes(section) &&
    later.text.includes(decision+'\r\nUnless the group is silver, use 1.25 marks.'));
  const opening=passage(8,4000,exception);
  ok('a trailing exception cannot displace the winning opening region',
    opening.shared && opening.start===0 && opening.text.includes(section));
  const complete=passage(2050,3860,exception+' Unrelated detail.'.repeat(25));
  ok('an already complete qualification leaves the original passage intact',
    complete.shared && complete.start===0 && complete.text.includes(exception));
  const unfinished=passage(2050,4000,'Unless '+'a very long clause '.repeat(35)+'ends here.');
  ok('a qualification too long for the edge scan does not trigger a partial shift',
    unfinished.shared && unfinished.start===0 && unfinished.text.includes(decision));
  const unrelated=passage(2050,4000,'A separate instruction. '+exception);
  ok('a new sentence between the cut and the exception leaves the excerpt unchanged',
    unrelated.shared && unrelated.start===0 && unrelated.text.includes(decision));
}

head('one reply can use two distinct passages under the same note id');
{
  const w=world({grounded:true});
  const body='Amber criteria. '+'Background. '.repeat(550)+'\nViolet exception.';
  w.REF.push({id:'two-spans',title:'Invented manual',body});
  vm.runInContext('aiAbort={}; groundedTurnLeft=CTX_BUDGET*6',w);
  const search=query=>w.runTool('search_question_bank',{query,limit:1});
  const left=()=>vm.runInContext('groundedTurnLeft',w);
  const early=search('amber criteria'), afterEarly=left();
  const late=search('violet exception'), afterLate=left();
  const repeat=search('exception violet');
  ok('an earlier passage does not suppress a later exception from the same note',
    early.cite?.[0]?.id==='two-spans' && late.cite?.[0]?.id==='two-spans' &&
    early.cite[0].passage!==late.cite[0].passage && early.result.includes('Amber criteria.') &&
    !early.result.includes('Violet exception.') && late.result.includes('Violet exception.') &&
    !late.result.includes('Amber criteria.') && afterLate<afterEarly);
  ok('rewording a search for that late passage adds no block, citation or charge',
    late.result.includes('Violet exception.') && repeat.cite?.length===0 &&
    !repeat.result.includes('Violet exception.') && /already supplied/i.test(repeat.result) && left()===afterLate);
}

head('grounded ranking is independent of bank commentary');
{
  /* The earlier check asks whether a strong bank match can crowd a note out.
     This one asks whether bank commentary can change which notes survive
     against each other. The notes stay the same; only the commentary changes. */
  const w = world({ grounded: true });
  w.REF.push({ id: 'a', title: 'Alpha', body: 'alpha' },
             { id: 'b', title: 'Beta', body: 'beta' });
  const query = 'alpha beta';
  const seen = [];
  for (const ex of ['alpha', 'beta']) {
    w.ALL_Q = w.POOL = Array.from({ length: 60 }, (_, i) =>
      ({ ...q, id: 'bank-' + i, s: 'synthetic', o: [{ t: 'test' }], ci: 0, ex }));
    w.invalidateIndex();
    w.search('synthetic');
    const ids = w.groundedContext(query, null).hits.map(h => h.id);
    const tool = w.runTool('search_question_bank', { query, limit: 1 });
    seen.push({ ex, ids: ids.join(), winner: tool.cite && tool.cite[0] && tool.cite[0].id });
    ok('both equally matching notes survive with ' + ex + ' commentary', ids.join() === 'a,b', ids.join());
    ok('the follow-up tool keeps the same winner with ' + ex + ' commentary', tool.cite && tool.cite[0] && tool.cite[0].id === 'a',
       tool.cite && tool.cite[0] && tool.cite[0].id);
  }
  ok('changing bank commentary does not change the grounded ranking',
    seen[0].ids === seen[1].ids && seen[0].winner === seen[1].winner, JSON.stringify(seen));
  w.REF.splice(0, 1);
  w.invalidateIndex();
  /* groundedContext drops a hit whose note is gone, so a stale notes index
     would still look empty there. Search itself is what the index returns. */
  const left = w.search('alpha', { kind: 'r', limit: 6 }).map(h => h.meta.id).join();
  ok('a deleted note leaves the reference index', left === '', left);
}

head('comparison evidence after a note does not fit');
{
  const w=world({grounded:true});
  const query='Compare omega guidelines';
  w.REF.push(...['Atlas','Birch','Cedar','Elm','Fir'].map((name,i)=>({
    id:name,source:name+' 2024',title:'Omega guidelines',
    body:i===4?'Do not use the violet marker for the amber group.':
      'Omega guidelines. '.repeat(10-i)+'Use the violet marker. '+'Background. '.repeat(350)
  })));
  const ranked=w.search((query+' ').repeat(3),{kind:'r',limit:5});
  const initial=w.retrievedContext(query,null);
  vm.runInContext('aiAbort={}; groundedTurnLeft=CTX_BUDGET*6',w);
  const left=()=>vm.runInContext('groundedTurnLeft',w);
  const before=left();
  const tool=w.runTool('search_question_bank',{query,limit:5});
  const cost=before-left();
  const blocks=tool.result.match(/<<<NOTE-[A-Z0-9]+>>>[\s\S]*?<<<\/NOTE-[A-Z0-9]+>>>/g)||[];
  const ids=hits=>hits.map(h=>h.id).join(',');
  ok('a later disagreement fits after an oversized fourth match in both Grounded paths',
    ids(ranked.map(h=>h.meta))==='Atlas,Birch,Cedar,Elm,Fir' && initial.full &&
    ids(initial.hits)==='Atlas,Birch,Cedar,Fir' && ids(tool.cite)===ids(initial.hits) &&
    [initial.text,tool.result].every(t=>t.includes('Do not use the violet marker') && !t.includes('Elm 2024')));
  ok('only the four complete blocks cost evidence budget and the omitted match stays available',
    blocks.length===4 && blocks.join('').length===cost && cost===initial.used && cost<=before/2 &&
    w.runTool('search_question_bank',{query:'Elm 2024',limit:1}).cite?.[0]?.id==='Elm');
}

head('grounded searches in one reply share one budget');
{
  const w = world({ grounded: true });
  for (let i = 0; i < 12; i++) w.REF.push({ id: 'big-' + i, title: i < 6 ? 'Sigma' : 'Omega', source: 'Invented',
    body: 'Long invented explanation. '.repeat(160) });
  w.invalidateIndex();
  vm.runInContext('aiAbort={}; groundedTurnLeft=CTX_BUDGET*6', w);
  const replies = ['sigma','sigma','sigma','omega','omega','omega'].map(query =>
    w.runTool('search_question_bank', { query, limit: 6 }));
  const sizes = replies.map(r => r.result.length);
  const ids = replies.flatMap(r => r.cite.map(h => h.id));
  ok('the real search reaches six different sigma notes, skips repeats and still has room for omega',
    new Set(ids).size === ids.length && ids.length > 6 && /already supplied/i.test(replies[2].result) &&
    replies[3].cite.length > 0 && replies[3].result.includes('Omega'));
  const total = sizes.reduce((a, b) => a + b, 0), cap = vm.runInContext('CTX_BUDGET*6', w);
  ok('six grounded searches in one reply add no more than its budget of notes, and the last are told it is spent',
    total <= cap + 6 * 400 && sizes[0] > 4000 && /whole budget of notes/.test(String(w.runTool('search_question_bank', { query: 'sigma evidence' }).result)),
    JSON.stringify({ sizes, total, cap }));
}

head('grounded tool evidence preserves source details and long-note qualifications');
{
  const w = world({ grounded: true });
  const qualifier = 'EXCEPTION: this invented recommendation excludes the amber subgroup.';
  w.REF.push({ id: 'qualified-note', title: 'Invented alpha recommendation', source: 'Invented review, section Q',
    body: 'Alpha recommendation.\n' + 'Background explanation. '.repeat(55) + qualifier });
  const result = w.runTool('search_question_bank', { query: 'alpha recommendation', limit: 1 });
  ok('grounded tool preserves a qualification beyond the old short excerpt',
    result.result.includes(qualifier) && result.cite?.[0]?.id === 'qualified-note');
  const passage = result.cite?.[0]?.passage;
  const first = w.groundedContext('alpha recommendation', null);
  w.REF[0].body = w.REF[0].body.replace('amber', 'green');
  w.invalidateIndex();
  const revised = w.groundedContext('alpha recommendation', null);
  ok('grounded tool and prompt name the supplied passage with its source, including same-length revisions',
    result.result.includes('source: Invented review, section Q') &&
    /^P[a-z0-9]+ · lines 1–2 · chars 1–/.test(passage) &&
    result.result.includes('passage: ' + passage + '\n') && first.text.includes('passage: ' + passage + '\n') &&
    first.hits[0]?.passage === passage && revised.hits[0]?.id === 'qualified-note' &&
    revised.hits[0].passage !== passage);
  w.REF.push({ id: 'long-note', title: 'Invented omega reference', source: 'Invented appendix',
    body: 'Omega evidence. ' + 'Extended explanation. '.repeat(300) });
  w.invalidateIndex();
  const long = w.runTool('search_question_bank', { query: 'omega', limit: 1 });
  const supplied = long.result.match(/\n(Omega evidence\.[^\n]*)…\n/);
  ok('grounded tools carry per-source clipping and the actual span without the added ellipsis',
    result.cite?.[0]?.clipped===false && long.cite?.[0]?.clipped===true &&
    supplied && supplied[1].length < 4000 && long.cite[0].passage?.endsWith('chars 1–' + supplied[1].length) &&
    long.result.includes('passage: ' + long.cite[0].passage));
  ok('grounded tool explicitly marks a clipped note as incomplete evidence',
    long.result.includes('excerpt: truncated; additional text is not supplied') && long.result.length < 5000);
}

head('grounded tool limits and citations follow the supplied evidence');
{
  const w = world({ grounded: true });
  w.REF.push(...Array.from({ length: 6 }, (_, i) => ({ id: 'budget-' + i,
    title: 'Invented budget note ' + i, body: 'Omega evidence. ' + 'Background detail. '.repeat(300) })));
  const one = w.runTool('search_question_bank', { query: 'omega', limit: 1 });
  const many = w.runTool('search_question_bank', { query: 'omega', limit: 6 });
  const blocks = many.result.match(/<<<NOTE-[A-Z0-9]+>>>[\s\S]*?<<<\/NOTE-[A-Z0-9]+>>>/g) || [];

  // One publication owns the first page of ranked hits. Its many copies
  // must not crowd the second publication out of a two-note comparison.
  const c = world({ grounded: true });
  const query = 'Compare omega guidelines';
  for (let i = 0; i < 8; i++) c.REF.push({ id: 'a' + i, source: i % 2 ? '  atlas   2020 ' : 'Atlas 2020',
    title: 'Omega guidelines', body: 'Omega guidelines. Use the amber marker in cohort ' + i + '.' });
  c.REF.push({ id: 'b', source: 'Birch 2024', title: 'Omega guidelines',
    body: 'Do not use the amber marker in this cohort. Exception for group violet.' });
  // Three notes are enough for a repeat to displace a distinct source.
  const small = world({ grounded: true });
  small.REF.push(c.REF[0], c.REF[1], c.REF[8]);
  const minimal = small.groundedContext(query, null, 2);
  const ordinary = c.groundedContext('omega guidelines', null);
  const initial = c.retrievedContext(query, null);
  const search = limit => c.runTool('search_question_bank', {query, limit});
  const single = search(1), pair = search(2);
  ok('grounded tool respects its limit and retains the leading match before a second source',
    one.cite?.length === 1 && ordinary.hits.length === 6 && ordinary.hits.every(h => h.id !== 'b') &&
    single.cite?.length === 1 && single.cite[0].id === ordinary.hits[0].id &&
    pair.cite?.length === 2 && pair.cite[0].id === single.cite[0].id && pair.cite[1].id === 'b' &&
    initial.hits.length === 6 && initial.hits[1].id === 'b' &&
    minimal.hits.map(h => h.id).join(',') === 'a0,b');
  const tight = c.groundedContext(query, null, 2, c.groundedContext(query, null, 1).used);
  ok('grounded tool keeps its evidence budget and cites exactly the included notes, even in a comparison',
    blocks.length > 1 && blocks.length < 6 && blocks.join('').length <= 15600 &&
    many.cite?.length === blocks.length && many.cite.every(h =>
      blocks.filter(b => b.includes('title: ' + h.title + '\n')).length === 1) &&
    pair.result.includes('Birch 2024') && pair.result.includes('Exception for group violet.') &&
    tight.full && tight.hits.length === 1 && !tight.text.includes('Birch 2024') &&
    tight.text.includes('Fewer than two distinct source labels') && !initial.text.includes('Fewer than two'));
}

{
  // The catalogue mentions both publications and scores highest. It has
  // neither statement. Both publications still clear the notes-only cut.
  const query='Compare omega guidelines from Atlas 2020 and Birch 2024';
  const notes=[
    {id:'atlas',title:'Omega guidelines',source:'Atlas 2020',body:'Use the violet marker for the amber cohort.'},
    {id:'birch',title:'Omega guidelines',source:'Birch 2024',body:'Do not use the violet marker for the amber cohort.'},
    {id:'index',title:'Omega guidelines index',source:'Catalogue',body:query+'. Catalogue only.'}
  ];
  for(const order of [notes,notes.slice().reverse()]){
    const w=world({grounded:true});
    w.REF.push(...order);
    const ranked=w.search((query+' ').repeat(3),{kind:'r',limit:24});
    const initial=w.retrievedContext(query,null);
    const tool=w.runTool('search_question_bank',{query,limit:2});
    const pair=hits=>hits.map(h=>h.id).join(',')==='atlas,birch';
    ok('both named guidelines precede the highest scoring catalogue with '+order[0].id+' inserted first',
      ranked.length===3 && ranked[0].meta.id==='index' && pair(initial.hits.slice(0,2)) && pair(tool.cite) &&
      tool.result.includes('Do not use the violet marker') && !tool.result.includes('Catalogue only.'));
  }
}

head('a mock block is open: every tool refuses, and nothing queued opens');
{
  const w = world({ block: true, flagged: [q] });
  const refuse = r => /mock exam block is open/.test(r) && !/Correct:|Commentary:|kz9|betaopt|gammaopt|transthyretin/.test(r);
  const calls = [['search_question_bank', { query: 'tafamidis transthyretin amyloidosis' }], ['get_performance', {}], ['get_misses', {}], ['plan_session', { minutes: 20 }],
    ['start_quiz', { question_ids: ['ZZ_7'] }], ['open_question', { question_id: 'ZZ_7' }], ['start_review_session', {}]];
  ok('each of seven tools refuses, and gives nothing from the bank', calls.every(([n, i]) => refuse(text(w, n, i))), calls.map(([n, i]) => refuse(text(w, n, i)) ? '' : n).join(' '));
  ok('and queues nothing', w.pendingNav === null);
  w.pendingNav = { kind: 'plan', minutes: 20 }; w.flushNav();
  ok('a navigation already queued does not open into the block, and is dropped', w.calls.length === 0 && w.pendingNav === null);
  ok('apexAway says it', w.apexAway() === true && world().apexAway() === false);
  /* The block's screen is set but the page has not drawn it: the render, which sets the attribute, runs inside a view transition. */
  const coming = world({ S: { screen: 'mock', mock: { ids: ['ZZ_7'] } } });
  ok('apexAway is true from the moment the block\'s screen is set, before the page has drawn it; a screen with no block, and a block on another screen, are not',
    coming.apexAway() === true && world({ S: { screen: 'mock', mock: null } }).apexAway() === false && world({ S: { screen: 'home', mock: { ids: ['ZZ_7'] } } }).apexAway() === false);
  ok('and then every tool refuses and a queued move is dropped', calls.every(([n, i]) => refuse(text(coming, n, i))) && (() => { coming.pendingNav = { kind: 'plan', minutes: 20 }; coming.flushNav(); return coming.calls.length === 0 && coming.pendingNav === null; })());
  const clear = world({ flagged: [q] });
  ok('with no block open the same tools answer', !/mock exam block is open/.test(text(clear, 'get_misses')) && !/mock exam block is open/.test(text(clear, 'get_performance')));
}

/* Apex was told its fellow sits the ABIM boards, which is the bank's exam and not the owner's (docs/ROADMAP-NOTES.md, "The exam"). */
head('the exam Apex prepares the fellow for');
{
  const shell = require('fs').readFileSync(require('path').join(__dirname, '..', 'app/systole.html'), 'utf8');
  const at = shell.indexOf('const SYSTEM = `'), sys = shell.slice(at, shell.indexOf('`;', at));
  ok('is FCPS-II, and not the ABIM\'s', at > 0 && /preparing for the CPSP's FCPS-II examination in Cardiology/.test(sys) && !/ABIM/.test(sys), sys.slice(0, 210).split('preparing for ')[1]);
  ok('and it is told to examine without options, and to say that the outline is to be confirmed', /before you say anything/.test(sys) && /confirm it with the CPSP or their supervisor/.test(sys));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
