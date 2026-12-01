#!/usr/bin/env node
/**
 * What Apex keeps from a study session: src/core/apexsummary.js, over a page written here (roadmap E1).
 *
 *   node tests/verify-apexsummary-pure.js
 *
 * A summary is a model call nobody asked for, so it is held tightly. Once a sitting. Only where a model can be asked: a
 * key, or a hosted relay that has already answered. Only after a sitting that said something: five answers or four turns.
 * The prompt carries the score, the weakest chapters, the last fourteen turns clipped, and what Apex already knows so it
 * does not repeat it. The answer becomes at most three memories, bullets stripped, short lines and NOTHING dropped, each
 * marked as Apex's own reading. A failure never escapes. And the page keeps summariseSession as one line, beside an env
 * that has every part the module asks for.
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
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'core', 'apexsummary.js'), 'utf8');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(MOD, ctx);
const A = ctx.ApexSummary;

function page(over = {}) {
  let done = false;
  const asked = [], kept = [];
  const chats = over.chats !== undefined ? over.chats : { q1: Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `turn ${i} ` + 'w'.repeat(400) })) };
  const env = Object.assign({
    summarised: () => done, setSummarised: v => { done = v; },
    memory: () => ({ all: () => Array.from({ length: 25 }, (_, i) => ({ text: 'known ' + i })), add: (t, k, o) => kept.push([t, k, o]) }),
    key: () => 'k', hosted: () => false, relayKnown: () => false,
    state: () => ({ sessionTotal: 10, sessionCorrect: 7 }), chats: () => chats,
    profile: () => ({ weakChapters: () => [{ ch: 'Valves', pct: 40 }, { ch: 'Failure', pct: 55 }] }),
    oneShot: async (p, n) => { asked.push([p, n]); return over.reply !== undefined ? over.reply : '- Confuses MR with AR murmurs.\n* Wants to sit the boards in March.\nok\n3. Prefers tables over prose.\nA fourth line that should not be kept.'; },
  }, over.env || {});
  return { env, asked, kept, done: () => done, run: () => A.run(env) };
}

(async () => {
  head('when it runs at all');
  {
    const p = page(); await p.run(); await p.run();
    ok('once a sitting: a second call asks nothing', p.asked.length === 1 && p.done() === true);
    const nm = page({ env: { memory: () => undefined } }); await nm.run();
    ok('without the memory module it does nothing, and the sitting is not marked done', nm.asked.length === 0 && nm.done() === false);
    const nk = page({ env: { key: () => '' } }); await nk.run();
    ok('with no key and no hosted relay, nothing is asked, and the sitting is marked done', nk.asked.length === 0 && nk.done() === true);
    const hu = page({ env: { key: () => '', hosted: () => true, relayKnown: () => false } }); await hu.run();
    const hk = page({ env: { key: () => '', hosted: () => true, relayKnown: () => true } }); await hk.run();
    ok('hosted, it waits until the relay has answered once', hu.asked.length === 0 && hk.asked.length === 1);
    const small = page({ env: { state: () => ({ sessionTotal: 4, sessionCorrect: 2 }) }, chats: { a: [{}, {}, {}] } }); await small.run();
    const five = page({ env: { state: () => ({ sessionTotal: 5, sessionCorrect: 2 }) }, chats: {} }); await five.run();
    const four = page({ env: { state: () => ({ sessionTotal: 0 }) }, chats: { a: [{}, {}], b: [{}, {}] } }); await four.run();
    ok('a sitting of fewer than five answers and four turns says too little; five answers or four turns is enough',
       small.asked.length === 0 && five.asked.length === 1 && four.asked.length === 1);
  }

  head('what the model is asked');
  {
    const p = page(); await p.run();
    const [prompt, n] = p.asked[0];
    ok('the score and the weakest chapters', prompt.includes('This study session: 7/10 correct, weakest Valves 40%, Failure 55%.'));
    ok('the last fourteen turns, each named and clipped to 320 characters', prompt.includes('FELLOW: turn 6 ') && !prompt.includes('turn 5 ') && prompt.includes('YOU: turn 19 ')
       && !prompt.includes('w'.repeat(320)) && prompt.includes('w'.repeat(310)));
    ok('what Apex already knows, twenty at most, not to be repeated', prompt.includes('You already know, and must NOT repeat:\n- known 0') && prompt.includes('- known 19') && !prompt.includes('- known 20'));
    ok('at most 220 tokens back', n === 220);
    const quiet = page({ chats: {} }); await quiet.run();
    ok('a sitting with no conversation says so', quiet.asked[0][0].includes('There was no conversation this session.'));
  }

  head('what is kept');
  {
    const p = page(); await p.run();
    ok('at most three lines, their bullets and numbers stripped, short ones left out',
       JSON.stringify(p.kept.map(k => k[0])) === JSON.stringify(['Confuses MR with AR murmurs.', 'Wants to sit the boards in March.', 'Prefers tables over prose.']), JSON.stringify(p.kept.map(k => k[0])));
    ok('each kept as a session memory, Apex\'s own reading and never the fellow\'s words', p.kept.every(k => k[1] === 'session' && k[2].src === 'summary' && k[2].said === false));
    /* NOTHING is caught three times over: the reply refused whole, then the line refused, then a line under 13 characters.
       The check holds the outcome; any one of the three keeps it. */
    const nothing = page({ reply: '  NOTHING ' }); await nothing.run();
    const empty = page({ reply: '' }); await empty.run();
    ok('NOTHING, or no answer, keeps nothing', nothing.kept.length === 0 && empty.kept.length === 0);
    const broken = page({ env: { oneShot: async () => { throw new Error('network'); } } });
    let threw = false; try { await broken.run(); } catch (_) { threw = true; }
    ok('a call that fails never escapes', !threw && broken.kept.length === 0);
  }

  head('the page keeps the name, and hands the module every part it asks for');
  {
    const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
    const line = 'function summariseSession(){ return ApexSummary.run(APEX_SUMMARY_ENV); }';
    ok('summariseSession is one line into the module, and the page keeps its flag', app.split(line).length === 2 && app.includes('let sessionSummarised=false;'));
    const slot = app.indexOf('@@SLOT[src:src/core/apexsummary.js]@@'), env = app.indexOf('const APEX_SUMMARY_ENV={');
    ok('the module is slotted once, before the env and the name', app.split('@@SLOT[src:src/core/apexsummary.js]@@').length === 2 && slot >= 0 && slot < env && env < app.indexOf(line));
    const asked = [...new Set([...MOD.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
    const given = [...app.slice(env, app.indexOf(line)).matchAll(/[{,]\s*(\w+):/g)].map(m => m[1]);
    const missing = asked.filter(k => !given.includes(k));
    ok('every part the module asks of env, the page\'s env gives', asked.length >= 10 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.log('  FAIL  the suite threw  → ' + e.stack); process.exit(1); });
