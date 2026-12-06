#!/usr/bin/env node
/*
 * One request to Gemini, asked again only where waiting can help: src/core/geminifetch.js.
 *
 *   node tests/verify-geminifetch-pure.js
 *
 * Pure Node, no browser and no build. The module is handed its fetch, its timers, its clock, its jitter
 * and its AbortError through env, so each case here is an invented response and a recorded clock, and
 * no real time passes: the fake setTimeout runs its callback at once and records the wait it was asked
 * for.
 *
 * What is measured, rather than assumed:
 *   - an answer that is not a refusal worth waiting on goes back at once, asked for once;
 *   - an outage (500, 502, 503, 504) is asked again at most twice, the wait doubling from one second
 *     with up to a quarter-second of jitter, and the third answer goes back whatever it is;
 *   - a 429 is asked again only with a wait to honour: Retry-After in seconds or as a date, or Google's
 *     RetryInfo; a 429 with neither goes back at once;
 *   - a wait over eight seconds, or one that is not a number, goes back instead of being slept;
 *   - a daily or billing quota, and a refusal from this site's relay about its own settings, go back at
 *     once, even as an outage status;
 *   - the refused answer's body is let go before the wait, and onRetry is told the retry's number;
 *   - a stop before the request throws an AbortError and asks nothing; a stop during the wait ends the
 *     wait as an AbortError, clears its timer and takes its listener off;
 *   - the page's geminiFetch() is the call into this, with the page's fetch looked up when called, its
 *     timers, Date.now, Math.random and its DOMException, and the module is slotted once, above it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
const G = require('../src/core/geminifetch.js').GeminiFetch;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  if (cond) { passed++; console.log(`  PASS  ${label}${detail ? '  → ' + detail : ''}`); }
  else { failed++; console.log(`  FAIL  ${label}${detail ? '  → ' + detail : ''}`); }
};
const head = s => console.log(`\n── ${s} ──`);
const J = JSON.stringify;
process.on('uncaughtException', err => { failed++; console.log(`  FAIL  the suite threw  → ${err && err.stack || err}`); console.log(`\n${passed} passed, ${failed} failed`); process.exit(1); });
/* A wait that never ends lets Node run out of work and exit with no summary and status 0. That is a
   pass nobody measured, so leaving without the summary is a failure. */
let summarised = false;
process.on('exit', code => { if (!summarised) { console.log('  FAIL  the suite ended before its summary: something it awaited never settled'); process.exitCode = 1; } });
process.on('unhandledRejection', err => { failed++; console.log(`  FAIL  the suite rejected  → ${err && err.stack || err}`); console.log(`\n${passed} passed, ${failed} failed`); process.exit(1); });

/* An answer: a status, headers, a JSON body or text that is not JSON, and a record of whether its body
   was let go. clone() gives the same body back, as a Response's does. */
function answer(status, { body = null, text = null, headers = {} } = {}) {
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const r = {
    status, cancelled: false,
    headers: { get: k => (k.toLowerCase() in h ? h[k.toLowerCase()] : null) },
    body: { cancel: async () => { r.cancelled = true; } },
    clone: () => ({ json: async () => { if (text !== null) throw new SyntaxError('not JSON'); return body; } }),
  };
  return r;
}
class FakeAbort extends Error { constructor() { super('Stopped'); this.name = 'AbortError'; } }

/* A world: the answers given in turn, the waits asked for, the timers cleared, the retries told. */
function world(answers, o = {}) {
  const w = { asked: [], waits: [], cleared: [], told: [], answers: answers.slice() };
  w.env = {
    fetch: async (url, init) => { w.asked.push(url); if (o.onFetch) o.onFetch(w); return w.answers.shift() || answer(200); },
    setTimeout: (fn, ms) => { w.waits.push(ms); const id = w.waits.length; if (!o.hold) Promise.resolve().then(fn); else w.held = fn; return id; },
    clearTimeout: id => { w.cleared.push(id); },
    now: () => o.now ?? 1_000_000,
    random: () => o.random ?? 0.5,
    abortError: () => new FakeAbort(),
  };
  w.go = (init = {}) => G.fetch(w.env, 'https://g/x', init, n => w.told.push(n));
  return w;
}

/* What a promise came to: its value, the error it threw, or 'unsettled' if it has not settled once the
   queue of pending callbacks has run (the fake clock fires its timers on that queue). */
async function settle(p) {
  let out = { state: 'unsettled' };
  p.then(v => { out = { state: 'value', v }; }, err => { out = { state: 'threw', err }; });
  for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
  return out;
}

(async () => {

head('the page\'s geminiFetch() is the call into this');
{
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = t => page.split(t).length - 1;
  const SLOT = '@@SLOT[src:src/core/geminifetch.js]@@';
  const ENV = "const GEMINI_FETCH_ENV={fetch:(u,i)=>fetch(u,i),setTimeout:(f,ms)=>setTimeout(f,ms),clearTimeout:t=>clearTimeout(t),\n  now:()=>Date.now(),random:()=>Math.random(),abortError:()=>new DOMException('Stopped','AbortError')};";
  const CALL = 'async function geminiFetch(url,init={},onRetry){ return GeminiFetch.fetch(GEMINI_FETCH_ENV,url,init,onRetry); }';
  ok('geminiFetch() is one line into the module, and the only geminiFetch() in the page', n(CALL) === 1 && n('function geminiFetch(') === 1, `${n(CALL)} of that line, ${n('function geminiFetch(')} in all`);
  ok('it hands over the page\'s fetch looked up when called, its timers, Date.now, Math.random and its DOMException',
     n(ENV) === 1, n(ENV) ? 'as written' : 'the env line is not as written');
  const at = page.indexOf(SLOT);
  ok('the module is slotted once, then the env, then the call', at >= 0 && n(SLOT) === 1 && at < page.indexOf(ENV) && page.indexOf(ENV) < page.indexOf(CALL), at < 0 ? 'no slot' : `slot ${at}, env ${page.indexOf(ENV)}, call ${page.indexOf(CALL)}`);
  ok('the page keeps no second copy: no geminiPause(), no retry statuses, no RetryInfo reading',
     n('function geminiPause(') === 0 && n('geminiPause(') === 0 && n('[429,500,502,503,504]') === 0 && n('RetryInfo') === 0,
     `${n('geminiPause(')} geminiPause, ${n('[429,500,502,503,504]')} status lists, ${n('RetryInfo')} RetryInfo`);
  /* None is the page's own now: a Gemini turn left for src/core/geminiturn.js and is handed the page's
     geminiFetch by name. */
  const turn = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'geminiturn.js'), 'utf8'));
  const inTurn = turn.split('geminiFetch(gemUrl(').length - 1;
  /* The one-shot request and the key's validation left the page for src/core/oneshot.js, which is handed the page's
     geminiFetch as env.fetch. */
  const shot = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'oneshot.js'), 'utf8'));
  const inShot = shot.split('env.fetch(env.url(').length - 1;
  ok('its three callers still call it by name: one in the Gemini turn and two in src/core/oneshot.js (the one-shot request and the key\'s validation), each handed the page\'s, and none left in the page',
     n('geminiFetch(gemUrl(') === 0 && inTurn === 1 && inShot === 2 && page.includes('get geminiFetch(){ return geminiFetch; }') && page.includes('fetch:(u,i)=>geminiFetch(u,i)'),
     `${n('geminiFetch(gemUrl(')} in the page, ${inTurn} in the turn, ${inShot} in the one-shot`);
  /* Each key the module reads from env is a key the page hands it. */
  const mod = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'geminifetch.js'), 'utf8'));
  const reads = [...new Set([...mod.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...new Set([...ENV.matchAll(/[{,]\s*(\w+)(?=\s*[:,}])/g)].map(m => m[1]))].sort();
  ok('every key the module reads is one the page hands over', reads.length > 0 && reads.every(k => given.includes(k)), `reads ${J(reads)}, given ${J(given)}`);
}

head('an answer not worth waiting on goes back at once');
for (const st of [200, 400, 401, 403, 404]) {
  const w = world([answer(st)]);
  const r = await w.go();
  ok(`${st} is returned after one request, with no wait`, r.status === st && w.asked.length === 1 && w.waits.length === 0, `${w.asked.length} asked, waits ${J(w.waits)}`);
}

head('an outage is asked again twice at most, the wait doubling');
for (const st of [500, 502, 503, 504]) {
  const w = world([answer(st), answer(200)]);
  const r = await settle(w.go());
  ok(`${st} is asked again, and the retry's answer goes back`, r.state === 'value' && r.v.status === 200 && w.asked.length === 2, r.state === 'value' ? `${r.v.status}, ${w.asked.length} asked` : r.state);
}
{
  const w = world([answer(503), answer(502), answer(504), answer(200)]);
  const r = await w.go();
  ok('three requests, then the third answer goes back as it is', w.asked.length === 3 && r.status === 504, `${w.asked.length} asked, got ${r.status}`);
  ok('the waits are one second, then two, each with the jitter (random 0.5 → 125 ms)', J(w.waits) === J([1125, 2125]), J(w.waits));
  ok('onRetry is told 1, then 2, before each wait', J(w.told) === J([1, 2]), J(w.told));
  const ok500 = world([answer(500), answer(200)]);
  const r2 = await ok500.go();
  ok('an outage that clears is answered by the retry', r2.status === 200 && ok500.asked.length === 2 && J(ok500.waits) === J([1125]), `${r2.status}, ${J(ok500.waits)}`);
  const lo = world([answer(503), answer(200)], { random: 0 }), hi = world([answer(503), answer(200)], { random: 0.9999 });
  await lo.go(); await hi.go();
  ok('the jitter is under a quarter-second: 0 adds nothing, just under 1 adds 249 ms', lo.waits[0] === 1000 && hi.waits[0] === 1249, `${lo.waits[0]} ${hi.waits[0]}`);
}

head('a 429 is asked again only with a wait to honour');
{
  const bare = world([answer(429), answer(200)]);
  const r = await bare.go();
  ok('a 429 with no wait goes back at once: a quota may need a plan change, not another request', r.status === 429 && bare.asked.length === 1 && bare.waits.length === 0);
  const secs = world([answer(429, { headers: { 'Retry-After': '2' } }), answer(200)]);
  const r2 = await secs.go();
  ok('Retry-After in seconds is the wait', r2.status === 200 && J(secs.waits) === J([2000]), J(secs.waits));
  const when = new Date(1_000_000 + 3000).toUTCString();
  const date = world([answer(429, { headers: { 'Retry-After': when } }), answer(200)], { now: 1_000_000 - 0 });
  await date.go();
  /* toUTCString keeps whole seconds; 1,000,000 ms is 1000 s exactly, so the date is 3 s ahead of env.now(). */
  ok('Retry-After as a date is the time until then, by env.now()', J(date.waits) === J([3000]), J(date.waits));
  const past = world([answer(429, { headers: { 'Retry-After': new Date(1_000_000 - 5000).toUTCString() } }), answer(200)]);
  await past.go();
  ok('a date already past is no wait, not a negative one', J(past.waits) === J([0]), J(past.waits));
  const info = world([answer(429, { body: { error: { details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '3.5s' }] } } }), answer(200)]);
  await info.go();
  ok('with no header, Google\'s RetryInfo is the wait', J(info.waits) === J([3500]), J(info.waits));
  const both = world([answer(429, { headers: { 'Retry-After': '1' }, body: { error: { details: [{ '@type': 'x.RetryInfo', retryDelay: '6s' }] } } }), answer(200)]);
  await both.go();
  ok('and the header wins when both are given', J(both.waits) === J([1000]), J(both.waits));
}

head('a wait that is too long, or not a number, goes back instead');
{
  const long = world([answer(503, { headers: { 'Retry-After': '9' } }), answer(200)]);
  const r = await long.go();
  ok('a wait over eight seconds is returned, not slept', r.status === 503 && long.asked.length === 1 && long.waits.length === 0, `${r.status}, ${J(long.waits)}`);
  const eight = world([answer(503, { headers: { 'Retry-After': '8' } }), answer(200)]);
  await eight.go();
  ok('eight seconds exactly is still waited', J(eight.waits) === J([8000]), J(eight.waits));
  const junk = world([answer(503, { headers: { 'Retry-After': 'soon' } }), answer(200)]);
  const r3 = await junk.go();
  ok('a Retry-After that is neither seconds nor a date is returned, not turned into a wait', r3.status === 503 && junk.waits.length === 0, `${r3.status}, ${J(junk.waits)}`);
}

head('what waiting will not change goes back at once');
for (const [label, body] of [['a daily quota', { error: { message: 'Quota exceeded for requests per day' } }],
                              ['a billing problem', { error: { message: 'Billing account not active' } }],
                              ['the relay without its key', { error: 'GEMINI_API_KEY is not set on this site' }],
                              ['the relay without Access settings', { error: 'ACCESS_AUD is missing' }]]) {
  const w = world([answer(503, { body }), answer(200)]);
  const r = await w.go();
  ok(`${label}, even as an outage, goes back after one request`, r.status === 503 && w.asked.length === 1 && w.waits.length === 0, `${w.asked.length} asked`);
}
{
  const w = world([answer(503, { text: '<html>busy</html>' }), answer(200)]);
  const r = await settle(w.go());
  ok('a body that is not JSON is read as none, and the outage is still retried', r.state === 'value' && r.v.status === 200 && w.asked.length === 2, r.state === 'threw' ? String(r.err) : `${w.asked.length} asked`);
}

head('the refused answer is let go before the wait');
{
  const first = answer(503);
  const w = world([first, answer(200)]);
  await w.go();
  ok('its body is cancelled', first.cancelled === true);
  const noBody = answer(503); noBody.body = null;
  const w2 = world([noBody, answer(200)]);
  const r = await settle(w2.go());
  ok('and one with no body is retried all the same', r.state === 'value' && r.v.status === 200 && w2.asked.length === 2, r.state === 'threw' ? String(r.err) : r.state);
}

head('a stop is a stop');
{
  const ac = new AbortController(); ac.abort();
  const w = world([answer(200)]);
  let threw = null; try { await w.go({ signal: ac.signal }); } catch (err) { threw = err; }
  ok('stopped before the request: an AbortError, and nothing is asked', threw && threw.name === 'AbortError' && w.asked.length === 0, threw ? threw.name : 'nothing thrown');

  const ac2 = new AbortController();
  const w2 = world([answer(503), answer(200)], { hold: true });
  const p = w2.go({ signal: ac2.signal });
  await new Promise(r => setTimeout(r, 0));
  ac2.abort();
  let threw2 = null; try { await p; } catch (err) { threw2 = err; }
  ok('stopped during the wait: an AbortError, no second request, the timer cleared', threw2 && threw2.name === 'AbortError' && w2.asked.length === 1 && J(w2.cleared) === J([1]), `${threw2 ? threw2.name : 'nothing thrown'}, ${w2.asked.length} asked, cleared ${J(w2.cleared)}`);
}

head('a wait ends when its time comes, and lets go of the signal');
{
  const listeners = [];
  const sig = { aborted: false, addEventListener: (t, f) => listeners.push(f), removeEventListener: (t, f) => { const i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1); } };
  const w = world([]);
  await G.pause(w.env, 750, sig);
  ok('the wait asked of the clock is the one given', J(w.waits) === J([750]), J(w.waits));
  ok('and the stop listener is taken off once it ends', listeners.length === 0, `${listeners.length} left`);
  const pre = { aborted: true, addEventListener: () => {}, removeEventListener: () => {} };
  const w2 = world([], { hold: true });
  const pr = await settle(G.pause(w2.env, 750, pre));
  ok('a signal already stopped ends the wait at once, as an AbortError', pr.state === 'threw' && pr.err.name === 'AbortError' && J(w2.cleared) === J([1]), pr.state === 'threw' ? pr.err.name : pr.state);
  const w3 = world([]);
  await G.pause(w3.env, 10);
  ok('and with no signal, it simply waits', J(w3.waits) === J([10]));
}

summarised = true;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
})();
