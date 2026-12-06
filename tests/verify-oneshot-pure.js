#!/usr/bin/env node
/*
 * One non-streaming completion for Apex — src/core/oneshot.js.
 *
 *   node tests/verify-oneshot-pure.js
 *
 * Pure Node, with the real wire format (src/core/apexwire.js) and an invented page: a connection, a site that is hosted
 * or not, a Claude adapter and a fetch that record what they are asked and answer as each case needs.
 *
 * What is measured, rather than assumed:
 *   - Claude is asked only through this site and only with the connection's small model; once, with the prompt as one
 *     user message and the limit as max_tokens, the page's session check handed over; only an answer is kept;
 *   - Gemini is asked with the reader's key and the connection's model, or with no key only through this site, and then
 *     on its small tier where it has one, and on the connection's model where it has none; nothing is asked of a
 *     provider that is neither, with no key;
 *   - the request is ApexWire's one-message body for the prompt and the limit, with the keyed headers;
 *   - a reply that is not ok, or is the sign-in page, is '' and is not told as the relay's; one that is ok is told, and
 *     read by ApexWire;
 *   - nothing throws: a failed fetch, a failed adapter and a reply that is not JSON are each '';
 *   - validating a Gemini key asks once, through the page's fetch: POST to the generate address of the model with the key,
 *     the key's posting headers, and ApexWire's one-message body for 'hi' at 16 tokens; the reply comes back as it is,
 *     unread even when it is a refusal, and a failure is thrown on rather than swallowed;
 *   - the page's oneShot() and validateKey() are one line each, ONE_SHOT_ENV hands over each name this reads, and the
 *     module is written into the page once, above the env.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = {}; vm.createContext(ctx);
for (const m of ['apexwire', 'oneshot']) vm.runInContext(read('src/core/' + m + '.js'), ctx);
const O = ctx.OneShot, W = ctx.ApexWire;

let passed = 0, failed = 0, summarised = false;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
/* An error is an answer here too: a call that throws gives its message, so a check fails on its own line, not the suite's. */
const settled = p => Promise.resolve().then(() => p()).catch(err => 'THREW ' + (err && err.message));
process.on('exit', () => { if (!summarised) { console.log('  FAIL  the suite ended before its summary'); process.exitCode = 1; } });
process.on('unhandledRejection', err => { failed++; console.log('  FAIL  the suite rejected  → ' + (err && err.message)); summarised = true; console.log(`\n${passed} passed, ${failed} failed`); process.exit(1); });

/* A page: what it was asked is kept in w. */
const page = (o = {}) => {
  const w = { claudeAsked: [], fetched: [], relayed: [], checks: [] };
  const conn = Object.assign({ key: 'k-own', model: 'gemini-main', tiers: { small: 'gemini-small' }, models: { small: 'claude-small' } }, o.conn || {});
  const reply = o.reply || { ok: true, json: () => Promise.resolve({ candidates: [{ content: { parts: [{ text: 'A summary.' }] } }] }) };
  w.env = {
    provider: () => o.provider || 'gemini', cur: () => conn, hosted: () => !!o.hosted,
    claude: () => o.claudeFails ? Promise.reject(new Error('no adapter')) : Promise.resolve({
      request: (check, kind, model, body) => { w.claudeAsked.push({ kind, model, body }); w.checks.push(check); return Promise.resolve({ json: () => Promise.resolve({ stop_reason: o.stop || 'end_turn', content: [{ type: 'text', text: 'Claude says.' }] }) }); },
      outcome: (stop, content) => stop === 'end_turn' ? { outcome: 'answer', text: content[0].text } : { outcome: 'refusal', text: 'partial' } }),
    checkSession: r => r, fetch: (u, i) => { w.fetched.push({ u, i }); return o.fetchFails ? Promise.reject(new Error('offline')) : Promise.resolve(reply); },
    url: (kind, model, key) => `URL:${kind}:${model}:${key || ''}`, headers: (k, json) => ({ K: k || '', json }), lapsed: r => !!r.lapsed,
    relayAnswered: r => w.relayed.push(r), wire: () => W };
  w.ask = (p = 'Summarise.', n = 80) => O.ask(w.env, p, n);
  return w;
};

(async () => {
head('Claude');
{
  const c = page({ provider: 'claude', hosted: true });
  const got = await c.ask('Summarise.', 120);
  ok('through this site, its small model, once, the prompt as one user message and the limit as max_tokens', got === 'Claude says.' && c.claudeAsked.length === 1
     && J(c.claudeAsked[0]) === J({ kind: 'generate', model: 'claude-small', body: { messages: [{ role: 'user', content: 'Summarise.' }], max_tokens: 120 } }), J(c.claudeAsked));
  ok('the page\'s session check is handed to the adapter', c.checks[0] === c.env.checkSession);
  const away = page({ provider: 'claude', hosted: false });
  ok('not through this site: nothing is asked, and nothing comes back', (await away.ask()) === '' && away.claudeAsked.length === 0);
  const nosmall = page({ provider: 'claude', hosted: true, conn: { models: {} } });
  ok('no small model: nothing is asked', (await nosmall.ask()) === '' && nosmall.claudeAsked.length === 0);
  ok('a reply that is not an answer is nothing', (await page({ provider: 'claude', hosted: true, stop: 'refusal' }).ask()) === '');
  const noAdapter = await settled(() => page({ provider: 'claude', hosted: true, claudeFails: true }).ask());
  ok('an adapter that cannot load is nothing, not an error', noAdapter === '', String(noAdapter));
  ok('and Claude is never asked through Gemini\'s fetch', page({ provider: 'claude', hosted: true }).fetched.length === 0);
}

head('Gemini');
{
  const g = page();
  const got = await g.ask('Summarise.', 80);
  ok('with the reader\'s key: the connection\'s model, the keyed headers, ApexWire\'s one-message body', got === 'A summary.' && g.fetched.length === 1
     && g.fetched[0].u === 'URL:generate:gemini-main:k-own' && J(g.fetched[0].i.headers) === J({ K: 'k-own', json: true })
     && g.fetched[0].i.method === 'POST' && g.fetched[0].i.body === W.gemini.plain('Summarise.', 80), J(g.fetched[0] && g.fetched[0].u));
  ok('an answer is told to the page as the relay\'s', g.relayed.length === 1);
  const hostedNoKey = page({ hosted: true, conn: { key: '' } });
  await hostedNoKey.ask();
  ok('with no key, through this site: on the small tier', hostedNoKey.fetched.length === 1 && hostedNoKey.fetched[0].u === 'URL:generate:gemini-small:', hostedNoKey.fetched[0] && hostedNoKey.fetched[0].u);
  const noTier = page({ hosted: true, conn: { key: '', tiers: undefined } });
  await noTier.ask();
  ok('and with no tiers, on the connection\'s model', noTier.fetched.length === 1 && noTier.fetched[0].u === 'URL:generate:gemini-main:', noTier.fetched[0] && noTier.fetched[0].u);
  const keyedHosted = page({ hosted: true });
  await keyedHosted.ask();
  ok('a reader with a key keeps the connection\'s model even through this site', keyedHosted.fetched[0].u === 'URL:generate:gemini-main:k-own');
  const nowhere = page({ hosted: false, conn: { key: '' } });
  ok('no key and not through this site: nothing is asked', (await nowhere.ask()) === '' && nowhere.fetched.length === 0);
  const other = page({ provider: 'other', hosted: true, conn: { key: '' } });
  ok('nor of another provider with no key, even through this site', (await other.ask()) === '' && other.fetched.length === 0);
  const refused = page({ reply: { ok: false, json: () => Promise.resolve({}) } });
  ok('a reply that is not ok is nothing, and is not told as the relay\'s', (await refused.ask()) === '' && refused.relayed.length === 0);
  const lapsed = page({ reply: { ok: true, lapsed: true, json: () => Promise.resolve({}) } });
  ok('the sign-in page is nothing, and is not told as the relay\'s', (await lapsed.ask()) === '' && lapsed.relayed.length === 0);
  const offline = await settled(() => page({ fetchFails: true }).ask());
  ok('a fetch that fails is nothing, not an error', offline === '', String(offline));
  const notJson = await settled(() => page({ reply: { ok: true, json: () => Promise.reject(new Error('not JSON')) } }).ask());
  ok('a reply that is not JSON is nothing, not an error', notJson === '', String(notJson));
}

head('validating a Gemini key');
{
  const refusal = { ok: false, status: 400, json: () => { throw new Error('read'); } };
  const v = page({ reply: refusal });
  const got = await settled(() => O.validateKey(v.env, 'k-typed', 'gemini-pick'));
  ok('asked once, through the page\'s fetch: POST to the model\'s generate address with the key',
     v.fetched.length === 1 && v.fetched[0].u === 'URL:generate:gemini-pick:k-typed' && v.fetched[0].i.method === 'POST', J(v.fetched.map(f => [f.u, f.i.method])));
  ok('with the key\'s posting headers and ApexWire\'s one-message body for \'hi\' at 16 tokens',
     v.fetched.length === 1 && J(v.fetched[0].i.headers) === J({ K: 'k-typed', json: true }) && v.fetched[0].i.body === W.gemini.plain('hi', 16),
     v.fetched.length ? `${J(v.fetched[0].i.headers)} ${v.fetched[0].i.body}` : 'nothing asked');
  ok('the reply comes back as it is, unread and not told as the relay\'s, even a refusal', got === refusal && v.relayed.length === 0, got === refusal ? 'the reply itself' : typeof got === 'string' ? got : 'another object');
  const down = await settled(() => O.validateKey(page({ fetchFails: true }).env, 'k', 'm'));
  ok('a failure is thrown on, for the setup panel to say, not swallowed', down === 'THREW offline', String(down));
}

head('the page hands its names to this');
{
  const pg = blankComments(read('app/systole.html'));
  const mod = blankComments(read('src/core/oneshot.js'));
  const LINE = 'async function oneShot(prompt,maxTokens){ return OneShot.ask(ONE_SHOT_ENV,prompt,maxTokens); }';
  const eAt = pg.indexOf('const ONE_SHOT_ENV={'), ENV = eAt < 0 ? '' : pg.slice(eAt, pg.indexOf('};', eAt) + 2);
  const reads = [...new Set([...mod.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const handed = [...ENV.matchAll(/[{,]\s*(\w+)(?=\s*:)/g)].map(m => m[1]).sort();
  ok('oneShot() is one line handing over ONE_SHOT_ENV, which hands over each name the module reads, and no more',
     pg.split(LINE).length === 2 && pg.split('function oneShot(').length === 2 && J(reads) === J(handed), `reads ${J(reads)}, handed ${J(handed)}`);
  const slot = pg.indexOf('@@SLOT[src:src/core/oneshot.js]@@');
  ok('the module is written into the page once, above the env and the line', slot >= 0 && pg.indexOf('@@SLOT[src:src/core/oneshot.js]@@', slot + 1) < 0 && slot < eAt && eAt < pg.indexOf(LINE),
     slot < 0 ? 'no slot' : `slot ${slot}, env ${eAt}`);
  const VK = 'function validateKey(p,k,model){ return OneShot.validateKey(ONE_SHOT_ENV,k,model); }';
  ok('validateKey() is one line handing over ONE_SHOT_ENV, defined once, and the page keeps no copy of the request',
     pg.split(VK).length === 2 && pg.split('function validateKey(').length === 2 && pg.split("plain('hi',16)").length === 1,
     `${pg.split(VK).length - 1} of that line, ${pg.split('function validateKey(').length - 1} in all, ${pg.split("plain('hi',16)").length - 1} copies of the body`);
}

summarised = true;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
})();
