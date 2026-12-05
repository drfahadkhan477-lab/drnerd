#!/usr/bin/env node
/*
 * What a Gemini key can reach — src/core/geminimodels.js.
 *
 *   node tests/verify-geminimodels-pure.js
 *
 * Pure Node, with the real wire format (src/core/apexwire.js), so which of a page's models can chat is ApexWire's
 * answer, and an invented page whose fetch answers from pages made here and records what it was asked.
 *
 * What is measured, rather than assumed:
 *   - each page is asked with the key and the last page's token, the first with none, and the headers the key needs;
 *   - pages are read until one has no token, and never more than five;
 *   - the chat models of every page, in order, and every id Google returned, so an empty list can say what came back;
 *   - a fetch that fails, the sign-in page and a refusal are each the page's words for them, with nothing kept from the
 *     pages before; a reply that is ok is told as the relay's, and one that is not JSON is an empty page;
 *   - the page's geminiModels() is one line, GEMINI_MODELS_ENV hands over each name this reads, and the module is
 *     written into the page once, above it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = {}; vm.createContext(ctx);
for (const m of ['apexwire', 'geminimodels']) vm.runInContext(read('src/core/' + m + '.js'), ctx);
const G = ctx.GeminiModels, W = ctx.ApexWire;

let passed = 0, failed = 0, summarised = false;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
process.on('exit', () => { if (!summarised) { console.log('  FAIL  the suite ended before its summary'); process.exitCode = 1; } });
const settled = p => Promise.resolve().then(p).catch(err => ({ threw: err && err.message }));

/* A model that can chat, and one that cannot, as Google lists them. */
const chat = n => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent', 'countTokens'] });
const embed = n => ({ name: 'models/' + n, supportedGenerationMethods: ['embedContent'] });
const page = (pages, o = {}) => {
  const w = { asked: [], relayed: 0 };
  w.env = {
    fetch: (u, i) => { w.asked.push({ u, h: i.headers }); if (o.fails) return Promise.reject(new Error('offline'));
      const n = w.asked.length - 1, p = pages[n] || pages[pages.length - 1];
      return Promise.resolve(Object.assign({ ok: true, json: () => (p === 'not json' ? Promise.reject(new Error('x')) : Promise.resolve(p)) }, o.reply || {})); },
    url: (kind, model, key, token) => `URL:${kind}:${key}:${token || ''}`, headers: (k, json) => ({ K: k, json }),
    lapsed: r => !!r.lapsed, LAPSED: 'sign in again', apiError: (r, p) => Promise.resolve('refused ' + r.status + ' by ' + p),
    networkError: (err, n) => 'no response from ' + n + ': ' + err.message, relayAnswered: () => { w.relayed++; }, wire: () => W };
  w.list = key => G.list(w.env, key);
  return w;
};

(async () => {
head('the pages');
{
  const w = page([{ models: [chat('gemini-a'), embed('embed-1')], nextPageToken: 't1' }, { models: [chat('gemini-b')], nextPageToken: 't2' }, { models: [chat('gemini-c')] }]);
  const got = await settled(() => w.list('k1'));
  ok('three pages, read until one has no token', w.asked.length === 3, String(w.asked.length));
  ok('each asked with the key and the last page\'s token, the first with none', J(w.asked.map(a => a.u)) === J(['URL:models:k1:', 'URL:models:k1:t1', 'URL:models:k1:t2']), J(w.asked.map(a => a.u)));
  ok('with the key\'s headers, not the JSON ones', w.asked.every(a => J(a.h) === J({ K: 'k1', json: false })));
  const want = W.gemini.models({ models: [chat('gemini-a'), embed('embed-1')] }).models.concat(W.gemini.models({ models: [chat('gemini-b')] }).models, W.gemini.models({ models: [chat('gemini-c')] }).models);
  ok('the chat models of every page, in order, as ApexWire reads them', J(got.models) === J(want) && want.length === 3, J(got.models));
  ok('and every id Google returned, the ones that cannot chat too', got.raw.length === 4 && got.raw.some(x => /embed-1/.test(String(x))), J(got.raw));
  ok('each page that answered is told as the relay\'s', w.relayed === 3);
  const endless = page([{ models: [chat('m')], nextPageToken: 'again' }]);
  await endless.list('k');
  ok('never more than five pages, however many tokens come back', endless.asked.length === 5 && G.PAGES === 5, String(endless.asked.length));
}

head('what goes wrong, said');
{
  const off = page([{}], { fails: true });
  const a = await settled(() => off.list('k'));
  ok('a fetch that fails says why, with nothing kept', J(a) === J({ error: 'no response from Gemini: offline', models: [], raw: [] }), J(a));
  const gone = page([{ models: [chat('x')] }], { reply: { lapsed: true } });
  const b = await settled(() => gone.list('k'));
  ok('the sign-in page is the page\'s words for it, and is not told as the relay\'s', J(b) === J({ error: 'sign in again', models: [], raw: [] }) && gone.relayed === 0, J(b));
  const no = page([{ models: [chat('x')] }], { reply: { ok: false, status: 403 } });
  const c = await settled(() => no.list('k'));
  ok('a refusal is what the provider said, and is not told as the relay\'s', J(c) === J({ error: 'refused 403 by gemini', models: [], raw: [] }) && no.relayed === 0, J(c));
  const late = page([{ models: [chat('first')], nextPageToken: 't' }, { models: [] }]);
  late.env.fetch = (() => { let n = 0; return (u, i) => { late.asked.push(u); n++; return n === 1 ? Promise.resolve({ ok: true, json: () => Promise.resolve({ models: [chat('first')], nextPageToken: 't' }) }) : Promise.resolve({ ok: false, status: 500 }); }; })();
  const d = await settled(() => late.list('k'));
  ok('a refusal on a later page keeps nothing from the pages before it', J(d) === J({ error: 'refused 500 by gemini', models: [], raw: [] }), J(d));
  const junk = page(['not json']);
  const e = await settled(() => junk.list('k'));
  ok('a reply that is not JSON is an empty page, not an error', J(e) === J({ models: [], raw: [] }) && junk.asked.length === 1, J(e));
}

head('the page hands its names to this');
{
  const pg = blankComments(read('app/systole.html'));
  const mod = blankComments(read('src/core/geminimodels.js'));
  const LINE = 'async function geminiModels(key){ return GeminiModels.list(GEMINI_MODELS_ENV,key); }';
  const eAt = pg.indexOf('const GEMINI_MODELS_ENV={'), ENV = eAt < 0 ? '' : pg.slice(eAt, pg.indexOf('};', eAt) + 2);
  const reads = [...new Set([...mod.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const handed = [...ENV.matchAll(/[{,]\s*(\w+)(?=\s*:)/g)].map(m => m[1]).sort();
  ok('geminiModels() is one line handing over GEMINI_MODELS_ENV, which hands over each name the module reads, and no more',
     pg.split(LINE).length === 2 && pg.split('function geminiModels(').length === 2 && J(reads) === J(handed), `reads ${J(reads)}, handed ${J(handed)}`);
  const slot = pg.indexOf('@@SLOT[src:src/core/geminimodels.js]@@');
  ok('the module is written into the page once, above the env and the line', slot >= 0 && pg.indexOf('@@SLOT[src:src/core/geminimodels.js]@@', slot + 1) < 0 && slot < eAt && eAt < pg.indexOf(LINE));
}

summarised = true;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
})();
