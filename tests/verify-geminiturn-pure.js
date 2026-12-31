#!/usr/bin/env node
/*
 * One turn of Apex's conversation with Gemini: src/core/geminiturn.js.
 *
 *   node tests/verify-geminiturn-pure.js
 *
 * Pure Node, no browser and no build. The turn is handed the page's names through env, so here the
 * request is built and the stream read by the real src/core/apexwire.js, and the network, the cache's
 * identity and the panel are fakes that record what they were asked.
 *
 * What is measured, rather than assumed:
 *   - the request goes to the model the tier names when the site's connection is used, to the fellow's
 *     own model with a key of their own, and, once a step called a tool, to that step's model for the
 *     rest of the wire, which only it accepts the thought signatures of;
 *   - it is sent with the key the turn began with, even when Settings replace the key while the thread
 *     is being made ready, and with the page's stop signal;
 *   - the body is the system instruction the page gives, the thread as Gemini's contents, the tools
 *     unless the turn may use none, 4096 output tokens and the tier's thinking;
 *   - an explanation without tools is looked up under the identity the page gives it, with the body,
 *     the model and the key; a turn with tools is never looked up or kept;
 *   - a kept explanation is reused for fifteen minutes and not after; only a complete answer is kept,
 *     neither an empty one, nor one over 50,000 characters, nor one stopped; eight at most, the oldest
 *     let go first, and one asked again moves to the newest;
 *   - a stop before the request asks nothing; a lapsed sign-in and a refusal throw what the page says
 *     of them; an answer is told to the page as the relay's; a retry is said in the panel;
 *   - the page's oneTurnGemini() is the call into this, every name the turn reads is one the page hands
 *     over, the module is slotted once above the call, and the page keeps no second copy.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const ROOT = path.join(__dirname, '..');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  if (cond) { passed++; console.log(`  PASS  ${label}${detail ? '  → ' + detail : ''}`); }
  else { failed++; console.log(`  FAIL  ${label}${detail ? '  → ' + detail : ''}`); }
};
const head = s => console.log(`\n── ${s} ──`);
const J = JSON.stringify;
let summarised = false;
process.on('exit', () => { if (!summarised) { console.log('  FAIL  the suite ended before its summary: something it awaited never settled'); process.exitCode = 1; } });
process.on('uncaughtException', err => { failed++; console.log(`  FAIL  the suite threw  → ${err && err.stack || err}`); summarised = true; console.log(`\n${passed} passed, ${failed} failed`); process.exit(1); });
process.on('unhandledRejection', err => { failed++; console.log(`  FAIL  the suite rejected  → ${err && err.stack || err}`); summarised = true; console.log(`\n${passed} passed, ${failed} failed`); process.exit(1); });

/* The real wire format, and the turn, in one context, as the page has them. */
const ctx = { TextEncoder };   // the page's own, which an explanation's identity encodes with
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'core', 'apexwire.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'core', 'geminiturn.js'), 'utf8'), ctx);
const ApexWire = ctx.ApexWire, T = ctx.GeminiTurn;

const sse = (parts, finishReason = 'STOP') => 'data: ' + J({ candidates: [{ content: { parts }, ...(finishReason ? { finishReason } : {}) }] }) + '\n';
class FakeAbort extends Error { constructor() { super('Stopped'); this.name = 'AbortError'; } }

/* A world: one connection, one stop signal, a cache, and a record of each request and what the page
   was told. o.replies are the streams, in order; o.status a refusal; o.lapsed a lapsed sign-in. */
function world(o = {}) {
  const w = { fetched: [], keyed: [], relayed: [], live: { textContent: '' }, clock: o.clock ?? 1_000_000 };
  w.connection = Object.assign({ key: '', model: 'gemini-2.0-flash', tiers: { small: 'gemini-2.5-flash-lite', tutor: 'gemini-2.5-flash', deep: 'gemini-2.5-pro' } }, o.connection || {});
  w.abort = new AbortController();
  w.cache = new Map();
  w.replies = (o.replies || [sse([{ text: 'An answer.' }])]).slice();
  w.env = {
    APEX_SHARING: () => ({ guard: () => () => {} }),
    cur: () => w.connection,
    apexMessages: async (wire) => { if (o.duringMessages) o.duringMessages(w); return wire; },
    ApexWire, APEX_ASK: { why: 'Why did I miss this?' }, TOOLS: [{ name: 'get_misses', description: 'misses', input_schema: { type: 'object', properties: {} } }],
    apexInstruction: (q, extra, explainOnly) => 'SYSTEM' + (explainOnly ? ' explain' : '') + (extra || ''),
    explanationKey: async (body, model, key) => { w.keyed.push({ body, model, key }); return 'id:' + model + ':' + key + ':' + body.length; },
    apexExplanationCache: w.cache,
    geminiFetch: async (url, init, onRetry) => {
      w.fetched.push({ url, init });
      if (o.retry) onRetry(1);
      const text = w.replies.shift() || sse([{ text: 'An answer.' }]);
      return { ok: !o.status, status: o.status || 200, text };
    },
    gemUrl: (op, model, key) => `gem:${op}:${model}:${key || 'site'}`,
    gemHeaders: (key, post) => ({ key: key || 'site', post }),
    apexSessionLapsed: r => !!o.lapsed,
    APEX_LAPSED: 'Your sign-in has lapsed.',
    apiError: async (r, p) => `refused ${r.status} by ${p}`,
    relayAnswered: r => { w.relayed.push(r.status); },
    readApexStream: async (r, reader) => { const st = reader({}); st.push(r.text); if (st.flush) st.flush(); return st; },
    get aiAbort() { return w.abort; },
    abortError: () => new FakeAbort(),
    now: () => w.clock,
    byId: id => (id === 'aiLive' ? w.live : null),
  };
  w.turn = (wire, explainOnly = false, extra = '') => T.run(w.env, null, wire, extra, explainOnly);
  return w;
}
const thread = text => [{ role: 'user', content: text }];
const body = req => JSON.parse(req.init.body);

(async () => {

head('the page\'s oneTurnGemini() is the call into this');
{
  const page = blankComments(fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8'));
  const mod = blankComments(fs.readFileSync(path.join(ROOT, 'src', 'core', 'geminiturn.js'), 'utf8'));
  const n = t => page.split(t).length - 1;
  const SLOT = '@@SLOT[src:src/core/geminiturn.js]@@';
  const CALL = 'async function oneTurnGemini(q,wire,extra,explainOnly=false){ return GeminiTurn.run(GEMINI_TURN_ENV,q,wire,extra,explainOnly); }';
  ok('oneTurnGemini() is one line into the module, and the only one in the page', n(CALL) === 1 && n('function oneTurnGemini(') === 1, `${n(CALL)} of that line, ${n('function oneTurnGemini(')} in all`);
  /* Where the provider is chosen is src/core/apexwire.js's turn() since E1 part 7p, which reaches the page's name through APEX_WIRE_ENV. */
  const wire = blankComments(fs.readFileSync(path.join(ROOT, 'src', 'core', 'apexwire.js'), 'utf8'));
  ok('and the turn is still asked for by name where the provider is chosen', wire.split(':env.oneTurnGemini(q,wire,extra,explainOnly);').length - 1 === 1
     && n('oneTurnGemini:(q,w,x,o)=>oneTurnGemini(q,w,x,o)') === 1);
  const envAt = page.indexOf('const GEMINI_TURN_ENV={'), envEnd = page.indexOf('};', envAt);
  const ENV = envAt >= 0 ? page.slice(envAt, envEnd + 2) : '';
  const at = page.indexOf(SLOT);
  ok('the module is slotted once, then the env, then the call', at >= 0 && n(SLOT) === 1 && at < envAt && envAt < page.indexOf(CALL), at < 0 ? 'no slot' : `slot ${at}, env ${envAt}, call ${page.indexOf(CALL)}`);
  /* What the turn reads: the names it takes from env at its start, and the env's own members. */
  const destructured = ((mod.match(/const \{([\w,]+)\}=env;/) || [])[1] || '').split(',').filter(Boolean);
  const members = [...new Set([...mod.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))];
  const reads = [...new Set([...destructured, ...members])].sort();
  const getters = [...ENV.matchAll(/get (\w+)\(\)\{ return (\w+); \}/g)];
  const given = [...new Set([...getters.map(m => m[1]), ...[...ENV.matchAll(/[{,]\s*(\w+)(?=\s*:)/g)].map(m => m[1])])].sort();
  ok('every name the turn reads is one the page hands over', reads.length > 0 && reads.every(k => given.includes(k)),
     `missing ${J(reads.filter(k => !given.includes(k)))}`);
  ok('and each getter hands over the page\'s own name, read when the turn runs', getters.length >= destructured.length && getters.every(m => m[1] === m[2]),
     J(getters.filter(m => m[1] !== m[2]).map(m => m[1])));
  ok('the stop signal is read at each use, not once', ENV.includes('get aiAbort(){ return aiAbort; }') && !destructured.includes('aiAbort') && (mod.match(/env\.aiAbort\.signal/g) || []).length === 3,
     `${(mod.match(/env\.aiAbort\.signal/g) || []).length} reads`);
  ok('the page keeps the cache the browser suite reads, and no second copy of the turn',
     n('const apexExplanationCache=new Map();') === 1 && n('geminiToolModels') === 0 && n('apexExplanationCache.set(') === 0 && n('15*60*1000') === 0,
     `${n('geminiToolModels')} geminiToolModels, ${n('apexExplanationCache.set(')} cache writes`);
}

head('which model is asked');
{
  const site = world();
  await site.turn(thread('Explain AS.'));
  ok('on the site\'s connection, the tier\'s model', site.fetched[0].url === 'gem:stream:gemini-2.5-flash:site', site.fetched[0].url);
  const mine = world({ connection: { key: 'AIzaMine', model: 'gemini-2.5-pro' } });
  await mine.turn(thread('Explain AS.'));
  ok('with the fellow\'s own key, the model they chose', mine.fetched[0].url === 'gem:stream:gemini-2.5-pro:AIzaMine', mine.fetched[0].url);
  const small = world();
  await small.turn(thread('Why did I miss this?'));
  ok('the small tier\'s question goes to the small tier\'s model', small.fetched[0].url === 'gem:stream:gemini-2.5-flash-lite:site', small.fetched[0].url);

  const tool = world({ replies: [sse([{ functionCall: { name: 'get_misses', args: {} } }]), sse([{ text: 'Done.' }])] });
  const wire = thread('Explain AS.');
  const first = await tool.turn(wire);
  tool.connection.tiers = Object.assign({}, tool.connection.tiers, { tutor: 'gemini-3-flash' });
  await tool.turn(wire);
  ok('after a step calls a tool, the same wire stays on that step\'s model', first.outcome === 'tool_calls' && tool.fetched[1].url === 'gem:stream:gemini-2.5-flash:site', tool.fetched.map(f => f.url).join(' '));
  await tool.turn(thread('Explain AS.'));
  ok('and a new wire takes the tier\'s model as it is now', tool.fetched[2].url === 'gem:stream:gemini-3-flash:site', tool.fetched[2].url);
}

head('retired model recovery');
{
  const retired=(opts={})=>{
    const w=world(),send=w.env.geminiFetch;
    w.lists=0;
    w.env.refreshModels=async(key,signal)=>{
      w.lists++;
      if(opts.stop)w.abort.abort();
      if(opts.switch)w.connection={key:'other'};
      return {models:opts.empty?[]:[['gemini-2.5-flash'],['gemini-3-flash'],['gemini-3-pro']]};
    };
    w.env.rememberModels=(models,selection)=>{w.saved=selection;};
    w.env.geminiFetch=async(...args)=>{
      const good=await send(...args);
      if(w.fetched.length>1&&!opts.twice)return good;
      const message=opts.route?'No such Apex route.':'models/gemini-2.5-flash is not found';
      return new Response(J({error:{message}}),{status:404});
    };
    return w;
  };
  const w=retired(),answer=await w.turn(thread('Explain AS.'),true);
  ok('hosted fallback rebuilds tiers and caches only under the working model',answer.outcome==='answer' &&
    w.lists===1 && w.fetched.length===2 && w.keyed[1].model==='gemini-3-flash' &&
    w.saved?.tiers.deep==='gemini-3-pro' && w.cache.size===1 && [...w.cache.keys()][0].includes('gemini-3-flash'));
  for(const flag of ['stop','switch','route','empty','twice']){
    const f=retired({[flag]:true});
    const err=await f.turn(thread('Explain AS.')).then(()=>null,e=>e);
    ok('bounded recovery: '+flag,!!err && f.fetched.length===(flag==='twice'?2:1) &&
      f.lists===(flag==='route'?0:1) && !f.saved && (!['stop','switch'].includes(flag)||err.name==='AbortError'));
  }
  const t=world({replies:[sse([{functionCall:{name:'get_misses',args:{}}}])]});
  const wire=thread('Explain AS.');
  await t.turn(wire);
  let refreshed=false;
  t.env.refreshModels=async()=>{refreshed=true;return {models:[]};};
  t.env.geminiFetch=async()=>new Response(J({error:{message:'models/gemini-2.5-flash is not found'}}),{status:404});
  const err=await t.turn(wire).then(()=>null,e=>e);
  ok('a tool continuation never changes models',!!err&&!refreshed);
}

head('the key, the signal and the body');
{
  const w = world({ connection: { key: 'AIzaFirst', model: 'gemini-2.5-flash' }, duringMessages: w => { w.connection = Object.assign({}, w.connection, { key: 'AIzaSecond' }); } });
  await w.turn(thread('Explain AS.'), true);
  ok('the request goes with the key the turn began with, though Settings replaced it meanwhile',
     w.fetched[0].url.endsWith(':AIzaFirst') && w.fetched[0].init.headers.key === 'AIzaFirst' && w.keyed[0].key === 'AIzaFirst', `${w.fetched[0].url}, cache key ${w.keyed[0].key}`);
  ok('it is a POST with the page\'s stop signal', w.fetched[0].init.method === 'POST' && w.fetched[0].init.signal === w.abort.signal && w.fetched[0].init.headers.post === true);
  const t = world();
  await t.turn(thread('Explain AS.'), false, ' extra');
  const b = body(t.fetched[0]);
  ok('the body: the page\'s system instruction, the thread as contents, the tools, 4096 tokens',
     b.systemInstruction.parts[0].text === 'SYSTEM extra' && J(b.contents) === J([{ role: 'user', parts: [{ text: 'Explain AS.' }] }])
     && b.tools[0].functionDeclarations[0].name === 'get_misses' && b.generationConfig.maxOutputTokens === 4096, J(b).slice(0, 160));
  const deep = world({ connection: { key: 'k', model: 'gemini-2.5-pro' } });
  await deep.turn(thread('Walk me through the reasoning step by step.'));
  ok('and the tier\'s thinking, which leaves the answer half of the output tokens', J(body(deep.fetched[0]).generationConfig) === J({ maxOutputTokens: 4096, thinkingConfig: { thinkingBudget: 2048 } }), J(body(deep.fetched[0]).generationConfig));
  const ex = world();
  await ex.turn(thread('Explain AS.'), true);
  ok('a turn that may use no tool carries no tools at all', !('tools' in body(ex.fetched[0])) && body(ex.fetched[0]).systemInstruction.parts[0].text === 'SYSTEM explain');
}

head('an explanation is kept, and reused for fifteen minutes');
{
  const w = world();
  const a = await w.turn(thread('Explain AS.'), true);
  ok('the first is asked, under the identity the page gives the body, the model and the key',
     w.fetched.length === 1 && w.keyed.length === 1 && w.keyed[0].body === w.fetched[0].init.body && w.keyed[0].model === 'gemini-2.5-flash' && a.text === 'An answer.');
  w.clock += 14 * 60 * 1000;
  const b = await w.turn(thread('Explain AS.'), true);
  ok('asked again within fifteen minutes, it is reused and nothing is asked', w.fetched.length === 1 && b.reused === true && b.text === 'An answer.' && b.outcome === 'answer' && J(b.calls) === '[]', J(b));
  w.clock += 2 * 60 * 1000;
  await w.turn(thread('Explain AS.'), true);
  ok('after fifteen minutes it is asked again', w.fetched.length === 2, `${w.fetched.length} asked`);
  const tools = world();
  await tools.turn(thread('Explain AS.'));
  await tools.turn(thread('Explain AS.'));
  ok('a turn with tools is never looked up or kept', tools.keyed.length === 0 && tools.cache.size === 0 && tools.fetched.length === 2);
}

head('only a complete answer is kept');
for (const [label, reply, extra] of [['an empty answer', sse([{ text: '   ' }])],
                                     ['a STOP frame followed by corrupt data', sse([{ text: 'Apparently done.' }]) + 'data: {'],
                                     ['an answer cut at the output limit', sse([{ text: 'Half.' }], 'MAX_TOKENS')],
                                     ['an answer the model stopped', sse([{ text: 'No.' }], 'SAFETY')],
                                     ['an answer over 50,000 characters', sse([{ text: 'x'.repeat(50001) }])],
                                     ['an answer whose stream never said it was complete', sse([{ text: 'Maybe.' }], null)]]) {
  const w = world({ replies: [reply] });
  await w.turn(thread('Explain AS.'), true);
  ok(`${label} is not kept`, w.cache.size === 0, `${w.cache.size} kept`);
}
{
  const atLimit = world({ replies: [sse([{ text: 'x'.repeat(50000) }])] });
  await atLimit.turn(thread('Explain AS.'), true);
  ok('one of exactly 50,000 characters is', atLimit.cache.size === 1);
  const stopped = world({ replies: [sse([{ text: 'Fine.' }])] });
  stopped.env.readApexStream = async (r, reader) => { const st = reader({}); st.push(r.text); stopped.abort.abort(); return st; };
  await stopped.turn(thread('Explain AS.'), true);
  ok('and one that finished as Stop was pressed is not', stopped.cache.size === 0);
}

head('eight at most, the oldest let go first');
{
  const w = world();
  for (let i = 0; i < 9; i++) await w.turn(thread('Explain ' + 'AS'.repeat(i + 1)), true);
  const keys = [...w.cache.keys()];
  ok('nine explanations leave eight kept', w.cache.size === 8, String(w.cache.size));
  ok('and the first one asked is the one let go', !keys.includes(w.keyed[0] && ('id:gemini-2.5-flash:' + w.keyed[0].key + ':' + w.keyed[0].body.length)), J(keys.slice(0, 2)));
  const r = world();
  r.cache.set('id:gemini-2.5-flash::stale', { text: 'old', at: 0 });
  await r.turn(thread('Explain AS.'), true);
  const only = r.keyed[0], id = 'id:gemini-2.5-flash::' + only.body.length;
  r.cache.set('later', { text: 'later', at: r.clock });
  r.clock += 20 * 60 * 1000;
  await r.turn(thread('Explain AS.'), true);
  ok('an explanation asked again after it lapsed is kept again as the newest', [...r.cache.keys()].pop() === id && r.cache.get(id).at === r.clock, J([...r.cache.keys()]));
}

head('a stop, a lapsed sign-in, a refusal, a retry');
{
  const w = world();
  w.abort.abort();
  let threw = null; try { await w.turn(thread('Explain AS.')); } catch (err) { threw = err; }
  ok('stopped before the request: an AbortError, and nothing is asked', threw && threw.name === 'AbortError' && w.fetched.length === 0, threw ? threw.name : 'nothing thrown');
  const l = world({ lapsed: true });
  let t2 = null; try { await l.turn(thread('Explain AS.')); } catch (err) { t2 = err; }
  ok('a lapsed sign-in throws what the page says of it, and is not told as the relay\'s answer', t2 && t2.message === 'Your sign-in has lapsed.' && l.relayed.length === 0, t2 ? t2.message : 'nothing thrown');
  const f = world({ status: 503 });
  let t3 = null; try { await f.turn(thread('Explain AS.')); } catch (err) { t3 = err; }
  ok('a refusal throws the page\'s sentence for it', t3 && t3.message === 'refused 503 by gemini' && f.relayed.length === 0, t3 ? t3.message : 'nothing thrown');
  const g = world();
  await g.turn(thread('Explain AS.'));
  ok('an answer is told to the page as the relay\'s', J(g.relayed) === J([200]));
  const rt = world({ retry: true });
  await rt.turn(thread('Explain AS.'));
  ok('a retry is said in the panel', rt.live.textContent === 'Gemini is busy. Retrying (1/2)…', rt.live.textContent);
  const none = world({ retry: true });
  none.env.byId = () => null;
  let ans = null, noPanel = '';
  try { ans = await none.turn(thread('Explain AS.')); } catch (err) { noPanel = String(err && err.message || err); }
  ok('and with no panel open, the retry goes on without one', !noPanel && ans && ans.text === 'An answer.', noPanel || '');
}

head('the name an explanation is kept under');
{
  const { createHash, webcrypto } = require('crypto');
  const sha = t => createHash('sha256').update(t, 'utf8').digest('hex');
  let digests = 0;
  const counting = { digest: (a, d) => { digests++; return webcrypto.subtle.digest(a, d); } };
  const base = { subtle: () => counting, fence: () => 'n0nce', grounded: () => true, provider: () => 'gemini', hosted: () => false, notes: () => [{ id: 'r1', body: 'Invented note.' }] };
  const idEnv = over => Object.assign({}, base, over || {});
  const id = (body, over, model = 'm1', key = 'k1') => T.identity(idEnv(over), body, model, key);
  const BODY = 'Ask <<<NOTE-n0nce>>>a note<<</NOTE-n0nce>>> and <<<MEMORY-n0nce>>>a memory<<</MEMORY-n0nce>>>';
  /* Worked out here, from the rule, with Node's own hash: the body with the nonce written as SESSION, then the
     settings in their order, then the library's own hash. */
  const want = sha(JSON.stringify(['Ask <<<NOTE-SESSION>>>a note<<</NOTE-SESSION>>> and <<<MEMORY-SESSION>>>a memory<<</MEMORY-SESSION>>>',
    true, 'gemini', 'm1', 'k1', false, sha(JSON.stringify([{ id: 'r1', body: 'Invented note.' }]))]));
  const got = await id(BODY);
  ok('a SHA-256 of the request with the fence\'s nonce as SESSION, the settings and the library\'s own hash', got === want, String(got).slice(0, 16));
  const rolled = await id(BODY.split('n0nce').join('r0lled'), { fence: () => 'r0lled' });
  ok('so the same request after the fence rolls is the same explanation', rolled === got);
  const other = await id(BODY, { fence: () => 'zzz' });
  ok('and a nonce that is not the fence\'s is left as it is, so the name changes', other !== got && typeof other === 'string');
  const names = await Promise.all([id(BODY + '.'), id(BODY, { grounded: () => false }), id(BODY, { provider: () => 'claude' }), id(BODY, {}, 'm2'), id(BODY, {}, 'm1', 'k2'),
    id(BODY, { hosted: () => true }), id(BODY, { notes: () => [{ id: 'r1', body: 'Invented note!' }] })]);
  ok('a change to the request, grounding, provider, model, key, hosting or any note is a different name', names.every(x => typeof x === 'string' && x.length === 64 && x !== got)
     && new Set(names).size === names.length, names.map(x => String(x).slice(0, 6)).join(' '));
  /* The settings are read before the first await: a key or a provider changed while hashing does not move the name. */
  let provider = 'gemini';
  const racing = T.identity(idEnv({ provider: () => provider }), BODY, 'm1', 'k1');
  provider = 'claude';
  ok('what is read is read before the hashing yields', (await racing) === got);
  digests = 0; await id(BODY); const twice = digests;
  digests = 0; await id(BODY, { notes: () => [{ id: 'r2', body: 'Another.' }] }); const changed = digests;
  ok('the library is hashed once while unchanged, and again when it changes', twice === 1 && changed === 2, `${twice} then ${changed}`);
  ok('no SubtleCrypto is no name', (await id(BODY, { subtle: () => undefined })) === null);
  const big = 'x'.repeat(1000001);
  ok('past a million characters of context, no name', (await id(big)) === null && typeof (await id('x'.repeat(999000))) === 'string');
  let failing; try { failing = await id(BODY, { subtle: () => ({ digest: () => Promise.reject(new Error('no')) }) }); } catch (err) { failing = 'THREW ' + err.message; }
  ok('a hash that fails is no name, not an error', failing === null, String(failing));
  const page = blankComments(fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8'));
  const mod = blankComments(fs.readFileSync(path.join(ROOT, 'src', 'core', 'geminiturn.js'), 'utf8'));
  const LINE = 'async function explanationKey(body,model=cur().model,key=cur().key){ return GeminiTurn.identity(EXPLANATION_ID_ENV,body,model,key); }';
  const eAt = page.indexOf('const EXPLANATION_ID_ENV={'), EENV = eAt < 0 ? '' : page.slice(eAt, page.indexOf('};', eAt) + 2);
  const reads = [...new Set([...mod.matchAll(/\bidEnv\.(\w+)/g)].map(m => m[1]))].sort();
  const handed = [...EENV.matchAll(/[{,]\s*(\w+)(?=\s*:)/g)].map(m => m[1]).sort();
  ok('the page\'s explanationKey() is one line handing over the model and key it was given, or its connection\'s, and EXPLANATION_ID_ENV hands over each name the identity reads',
     page.split(LINE).length === 2 && page.split('function explanationKey(').length === 2 && J(reads) === J(handed) && !page.includes('refDigestMemo'),
     `${page.split(LINE).length - 1} line; reads ${J(reads)}, handed ${J(handed)}`);
}

summarised = true;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
})();
