#!/usr/bin/env node
/**
 * What each of Apex's tools does when the model calls it: src/core/apextools.js, over a page written here (roadmap E1).
 *
 *   node tests/verify-apextools-pure.js
 *
 * The tools are where a model's request becomes something the app does: it searches the fellow's notes, opens a question,
 * launches a quiz, keeps a memory, saves a note. So the rules are held here one at a time. Every tool refuses while a mock
 * block is open, and changes nothing. In grounded mode a search spends the reply's budget of notes and never touches the
 * bank. A question withdrawn from the bank (bad) is never opened or quizzed. The quiz's filters combine as the page says.
 * The plan's length is held to 5 to 120 minutes. A tool that throws says so and the turn goes on. And the page keeps
 * runTool as one line, beside an env that has every part the module asks for.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'core', 'apextools.js'), 'utf8');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(MOD, ctx);
const T = ctx.ApexTools;

const QA = { id: 'qa', ch: 'Valvular Disease', n: 3, s: 'Stem A ' + 'x'.repeat(400), ci: 1, o: [{ t: 'wrong' }, { t: 'right A' }], ex: 'Commentary A ' + 'y'.repeat(900) };
const QB = { id: 'qb', ch: 'Heart Failure', n: 9, s: 'Stem B', ci: 0, o: [{ t: 'right B' }], ex: 'Commentary B' };
const QBAD = { id: 'qbad', ch: 'Valvular Disease', n: 4, s: 'Withdrawn', ci: 0, o: [{ t: 'x' }], ex: '', bad: true };
const TOOLS = ['search_question_bank', 'get_performance', 'get_misses', 'plan_session', 'start_review_session', 'start_quiz', 'open_question', 'remember', 'forget', 'save_reference_note'];

/* A page, its parts recorded as they are called. over replaces any part. */
function page(over = {}) {
  const calls = [];
  const rec = (k, v) => (...a) => { calls.push([k, a]); return typeof v === 'function' ? v(...a) : v; };
  const turn = { groundedLeft: 1000, nav: null, trace: [] };
  const env = Object.assign({
    away: () => false,
    state: () => ({ chStats: { 'Valvular Disease': { correct: 3, total: 4 } }, missed: new Set(['qa', 'gone']), srs: { qa: {}, qb: {} }, reviewStreak: 2,
      sessionCorrect: 5, sessionTotal: 8, examDate: null }),
    grounded: () => false, bank: () => [QA, QB, QBAD], byId: () => ({ qa: QA, qb: QB }), pool: () => [QA, QB],
    chapters: () => ['Heart Failure', 'Valvular Disease'], total: () => 2, log: () => [], refs: () => [{ id: 'r1', title: 'My note', body: 'Note body ' + 'z'.repeat(1200) }],
    turn: () => turn, ctxBudget: () => 100,
    groundedContext: rec('groundedContext', (q, x, n, budget) => ({ hits: [{ id: 'r1' }], text: 'NOTES', used: 40, full: false })),
    search: rec('search', () => [{ meta: { kind: 'q', id: 'qa' } }, { meta: { kind: 'r', id: 'r1' } }]),
    fence: () => (tag, label, body) => `<<${tag}|${label}|${body.length}>>`, refSafe: t => 'safe:' + t, clip: (t, n) => String(t).slice(0, n),
    due: () => [QA], standing: () => ['answers fast'], recentPerDay: () => 10, plan: rec('plan', m => ({ items: [1], text: `Plan of ${m} minutes.` })),
    reviewQueue: n => [QA, QB, QBAD], flagged: () => [QB], refAdd: rec('refAdd', (t, b, tags) => ({ title: t })),
    signals: () => ({ digest: rec('digest', o => ({ text: 'DIGEST' })) }), studyPlan: () => ({ readiness: () => ({ text: 'On track.' }) }),
    memory: () => ({ add: (t, k, o) => (t ? { id: 'm1', text: t } : null), remove: id => id === 'm1' }), now: () => 12345,
  }, over);
  return { env, turn, calls, run: (n, i) => T.run(n, i, env) };
}

head('what holds for every tool');
{
  const p = page({ away: () => true });
  const said = TOOLS.map(n => p.run(n, { question_id: 'qa', minutes: 30, text: 'x', title: 't' }).result);
  ok('while a mock block is open every tool refuses, and none of them changes anything',
     said.every(r => /mock exam block is open/.test(r)) && p.calls.length === 0 && p.turn.nav === null && p.turn.trace.length === 0, `${said.length} tools`);
  ok('a tool the page does not have is said to be unknown', page().run('drop_tables', {}).result === 'Unknown tool.');
  const thrown = page({ due: () => { throw new Error('storage gone'); } }).run('get_performance');
  ok('a tool that throws says so, and returns', thrown.result === 'Tool error: storage gone', thrown.result);
}

head('searching, in open mode');
{
  const p = page();
  const r = p.run('search_question_bank', { query: 'aortic', limit: 99 });
  ok('the limit is held to at most six', p.calls.find(c => c[0] === 'search')[1][1].limit === 6);
  const limits = [undefined, 0, -3, 3].map(l => { const q = page(); q.run('search_question_bank', { query: 'x', limit: l }); return q.calls[0][1][1].limit; });
  ok('and to four when unset, and at least one', JSON.stringify(limits) === '[4,4,1,3]', JSON.stringify(limits));
  ok('a question is its id, chapter and number, its stem, the keyed option and the commentary, each clipped',
     r.result.includes('[qa] Valvular Disease item 3\nStem: Stem A') && r.result.includes('\nCorrect: right A\nCommentary: Commentary A') && !r.result.includes('x'.repeat(301)) && !r.result.includes('y'.repeat(801)));
  ok('a note goes in the same fence as the notes in the prompt, its title made safe and its body clipped to 900', r.result.includes('<<NOTE|the fellow\'s own note: safe:My note|900>>'));
  ok('and both are cited', JSON.stringify(r.cite) === JSON.stringify([{ kind: 'q', id: 'qa' }, { kind: 'r', id: 'r1' }]));
  const bare = page({ fence: () => null }).run('search_question_bank', { query: 'x' }).result;
  ok('without the page\'s fence, a note is marked as the fellow\'s own', bare.includes('[OWN NOTE] My note\nNote body'));
  const gone = page({ refs: () => [] }).run('search_question_bank', { query: 'x' }).result;
  ok('a note deleted since it was indexed is left out', !gone.includes('NOTE') && gone.includes('[qa]'));
  ok('nothing found is said', page({ search: () => [] }).run('search_question_bank', { query: 'x' }).result === 'No matching items in the bank.');
}

head('searching, in grounded mode: the notes alone, out of the reply\'s budget');
{
  const p = page({ grounded: () => true });
  const r = p.run('search_question_bank', { query: 'aortic' });
  const gc = p.calls.find(c => c[0] === 'groundedContext');
  ok('the bank is never searched; the notes are, held to three context budgets or what the reply has left',
     !p.calls.some(c => c[0] === 'search') && gc && gc[1][3] === 300 && r.result === 'NOTES' && JSON.stringify(r.cite) === '[{"id":"r1"}]', gc && JSON.stringify(gc[1]));
  ok('what the notes used comes off the reply\'s budget', p.turn.groundedLeft === 960, String(p.turn.groundedLeft));
  const low = page({ grounded: () => true }); low.turn.groundedLeft = 50; low.run('search_question_bank', { query: 'x' });
  ok('and a budget nearly spent is all a search may take', low.calls.find(c => c[0] === 'groundedContext')[1][3] === 50);
  const spent = page({ grounded: () => true }); spent.turn.groundedLeft = 0;
  const rs = spent.run('search_question_bank', { query: 'x' });
  ok('a spent budget is said, and nothing is searched', /used its whole budget/.test(rs.result) && !spent.calls.length && JSON.stringify(rs.cite) === '[]');
  const full = page({ grounded: () => true, groundedContext: () => ({ hits: [], text: '', used: 0, full: true }) });
  const rf = full.run('search_question_bank', { query: 'x' });
  ok('a search that found notes but had no room for one spends what is left', /used its whole budget/.test(rf.result) && full.turn.groundedLeft === 0);
  const none = page({ grounded: () => true, groundedContext: () => ({ hits: [], text: '', used: 0, full: false }) }).run('search_question_bank', { query: 'x' });
  ok('no matching note is said, naming that the bank is left out', /No matching notes.*leaves the question bank out/.test(none.result));
}

head('performance and misses');
{
  const r = page().run('get_performance').result;
  ok('performance: the session, the cards, each chapter as a percentage, the misses the bank still has, how they answer, and the plan\'s verdict',
     r.startsWith('Answered overall: 5/8\nSpaced-repetition: 1 due right now, 2/2 cards ever reviewed, review streak 2 day(s).\n')
     && r.includes('Valvular Disease: 3/4 (75%)') && r.includes('Missed questions (2 total, first 1):\nqa — Valvular Disease item 3')
     && r.includes('How they answer:\nanswers fast') && r.includes('On track for the exam? On track.'));
  const noPlan = page({ studyPlan: () => { throw new Error('no plan'); } }).run('get_performance').result;
  ok('a plan that cannot say leaves its line out, not the answer', noPlan.startsWith('Answered overall') && !noPlan.includes('On track'));
  const p = page({ grounded: () => true });
  const m = p.run('get_misses', { limit: 7 });
  const d = p.calls.find(c => c[0] === 'digest')[1][0];
  ok('misses: the digest of the log, told the limit, the clock and whether the reply is grounded', m.result === 'DIGEST' && d.limit === 7 && d.now === 12345 && d.grounded === true);
  ok('and when it has nothing, that is said', /No recent misses/.test(page({ signals: () => ({ digest: () => ({ text: '' }) }) }).run('get_misses').result));
}

head('where the app goes when the reply ends');
{
  const mins = [undefined, 1, 500, 30, 12.5].map(v => { const p = page(); p.run('plan_session', { minutes: v }); return p.calls.find(c => c[0] === 'plan')[1][0]; });
  ok('a plan is 20 minutes unless asked, held to 5 to 120, and a whole number', JSON.stringify(mins) === '[20,5,120,30,20]', JSON.stringify(mins));
  const pp = page(); pp.run('plan_session', { minutes: 30 });
  ok('and it opens as a review once the reply ends', JSON.stringify(pp.turn.nav) === '{"kind":"plan","minutes":30}');
  const empty = page({ plan: () => ({ items: [], text: 'Nothing to plan.' }) }); const re = empty.run('plan_session', {});
  ok('a plan with nothing in it is said, and goes nowhere', re.result === 'Nothing to plan.' && empty.turn.nav === null);
  const rv = page(); const rr = rv.run('start_review_session');
  ok('a review: what is due and what is new are counted, and it opens', /Ready: 1 due card plus 2 new/.test(rr.result) && JSON.stringify(rv.turn.nav) === '{"kind":"due"}', rr.result);
  const done = page({ reviewQueue: () => [] }); done.run('start_review_session');
  ok('with nothing to review, it goes nowhere', done.turn.nav === null);
  const quiz = (input, over) => { const p = page(over); const r = p.run('start_quiz', input); return p.turn.nav ? p.turn.nav.ids.join(' ') : '∅ ' + r.result; };
  ok('a quiz of named questions keeps the ones the bank has, and never a withdrawn one', quiz({ question_ids: ['qa', 'qbad', 'nope'] }) === 'qa');
  ok('missed only: the missed the bank still has', quiz({ missed_only: true }) === 'qa');
  ok('a chapter is found by its first word', quiz({ chapter: 'heart something' }) === 'qb');
  ok('flagged only, alone: every flagged question; with another filter: only the flagged among it',
     quiz({ flagged_only: true }) === 'qb' && quiz({ flagged_only: true, question_ids: ['qa'] }).startsWith('∅'), `${quiz({ flagged_only: true })} / ${quiz({ flagged_only: true, question_ids: ['qa'] })}`);
  ok('and nothing matched launches nothing', /^∅ No questions matched/.test(quiz({ question_ids: ['nope'] })));
  const op = page(); op.run('open_question', { question_id: 'qa' });
  ok('a question opens by its id', JSON.stringify(op.turn.nav) === '{"kind":"open","id":"qa"}');
  const bad = page(); const rb = bad.run('open_question', { question_id: 'qbad' });
  ok('but not one withdrawn from the bank', /does not exist/.test(rb.result) && bad.turn.nav === null);
}

head('memory and notes');
{
  const p = page(); const r = p.run('remember', { text: 'prefers tables' });
  ok('a memory is kept, said by its id, and traced', /Kept as \[m1\]/.test(r.result) && JSON.stringify(p.turn.trace) === '[{"kind":"mem","text":"prefers tables"}]');
  ok('empty, nothing is kept', /Nothing to remember/.test(page().run('remember', { text: '' }).result));
  ok('forgetting says whether it was there', /^Forgotten/.test(page().run('forget', { id: 'm1' }).result) && /No memory has that id/.test(page().run('forget', { id: 'mx' }).result));
  const none = page({ memory: () => undefined });
  ok('without the memory module, both say so', /unavailable/.test(none.run('remember', { text: 'x' }).result) && /unavailable/.test(none.run('forget', { id: 'm1' }).result));
  const n = page(); const rn = n.run('save_reference_note', {});
  ok('a note is saved, titled Note when untitled, and traced', JSON.stringify(n.calls.find(c => c[0] === 'refAdd')[1]) === '["Note","",""]'
     && /Saved to the reference library as "Note"/.test(rn.result) && n.turn.trace[0].kind === 'note');
}

head('the page keeps runTool, and hands the module every part it asks for');
{
  const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
  const line = 'function runTool(name,input){ return ApexTools.run(name,input,APEX_TOOLS_ENV); }';
  ok('runTool is one line into the module', app.split(line).length === 2);
  const slot = app.indexOf('@@SLOT[src:src/core/apextools.js]@@'), away = app.indexOf('function apexAway(){'), env = app.indexOf('const APEX_TOOLS_ENV={');
  ok('the module is slotted once, after apexAway and before the env and runTool',
     app.split('@@SLOT[src:src/core/apextools.js]@@').length === 2 && away >= 0 && away < slot && slot < env && env < app.indexOf(line));
  const asked = [...new Set([...MOD.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const envText = app.slice(env, app.indexOf(line));
  const given = [...envText.matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]);
  const missing = asked.filter(k => !given.includes(k));
  ok('every part the module asks of env, the page\'s env gives', asked.length > 20 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
