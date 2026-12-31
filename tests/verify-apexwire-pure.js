#!/usr/bin/env node
/*
 * What Apex sends the model and what it reads back — src/core/apexwire.js.
 *
 *   node tests/verify-apexwire-pure.js
 *
 * Pure Node, no browser, no build and no network. The module is shape and nothing else: which messages of
 * a thread ride on a request, where the request goes and what it carries, how a thread becomes Gemini's
 * contents, what a streamed reply means part by part, and how a tool's answer goes back. Every thread,
 * request and stream here is invented, and every expected value is written out, not read back.
 *
 * What is measured, rather than assumed:
 *   - the window: failed turns never ride, a long thread is cut to its last SEND messages, the cut opens
 *     on a user turn and says once that earlier messages are missing, and the thread itself is not changed;
 *   - what is kept: a thread over KEEP is cut in place, on a user turn, to whole exchanges;
 *   - where a request goes: Google's address with a key, this site's relay without, the page token inside
 *     the query either way, and no key header at all on a hosted request;
 *   - request building: a thread as Gemini's contents (roles, text, images, a tool exchange left as it is),
 *     the tool list as function declarations, and the body as the exact text that is sent, key for key;
 *   - response parsing: the stream read a chunk at a time whatever the chunk boundaries, each part kept as
 *     it arrived with its signature, a signature that arrives alone given to the part before it, the reason
 *     the model stopped, an error in the stream thrown in the provider's words, and the page told of words
 *     and of a call at the moments it was told before;
 *   - the tool exchange: the model's own parts back, a first call with no signature given Google's
 *     opt-out token, one functionResponse per result;
 *   - a pasted key loses the quotes, the "Bearer " and the spaces round and in it, and nothing else;
 *   - a page of ListModels keeps every id it named as evidence and gives back the ones that can chat, by
 *     their methods where reported and otherwise by name; the default is a plain Flash, then any Flash;
 *   - the page's functions are the calls into this, and the page keeps no second copy of the shapes.
 *
 * The browser half is tests/verify-gemini.js, verify-chat.js and verify-flushguard.js, which read the
 * requests the built page really makes.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
const W = require('../src/core/apexwire.js').ApexWire;
const G = W.gemini;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const same = (a, b) => J(a) === J(b);
/* A module that throws says FAIL where it was asked, and the run goes on. */
const safely = fn => { try { return fn(); } catch (e) { return 'THREW: ' + e.message; } };
const clone = v => JSON.parse(JSON.stringify(v));

/* A thread of n messages, user and assistant in turn, starting with a user turn. */
const thread = n => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'm' + i }));
const NOTE = '[Earlier messages in this thread are not included — it is longer than one request carries. Ask me to recap if you need something from before this.]\n\n';

head('history belongs to one approval');
{
  const origin = { provider: 'gemini', route: 'direct', grounded: false };
  const live = thread(2).map(m => ({ ...m, apexOrigin: origin }));
  const hist = [...thread(2), ...clone(live), ...live, { ...live[1], err: true }];
  const before = J(hist);
  ok('only original turns from this approval ride, with no metadata or error notices',
    same(safely(() => W.wire(W.history(hist, origin))), thread(2)) && J(hist) === before);
  ok('missing approval and a reconstructed approval admit nothing',
    same(safely(() => W.history(hist, null)), []) && same(safely(() => W.history(hist, clone(origin))), []));
}

head('the window: which messages ride on a request');
{
  ok('the window is 16 messages and a thread keeps 60', W.SEND === 16 && W.KEEP === 60, `${W.SEND} and ${W.KEEP}`);
  const short = [{ role: 'user', content: 'a', extra: 1 }, { role: 'assistant', content: 'b', reused: true, incomplete: true }];
  ok('a short thread rides whole, as role and content and nothing else', same(safely(() => W.wire(short)), [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }]), J(safely(() => W.wire(short))));
  const withErr = [{ role: 'user', content: 'a' }, { role: 'assistant', err: true, content: 'Request failed.' }, { role: 'user', content: 'b' }];
  ok('a failed turn is never sent back', same(safely(() => W.wire(withErr)), [{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }]), J(safely(() => W.wire(withErr))));
  ok('a thread of exactly 16 is not cut, and carries no note', same(safely(() => W.wire(thread(16))), thread(16)));
  const long = thread(40), before = J(long);
  const w = safely(() => W.wire(long));
  ok('a longer thread is cut to its last 16', Array.isArray(w) && w.length === 16 && w[15].content === 'm39', Array.isArray(w) ? `${w.length} messages, last ${w[w.length - 1].content}` : w);
  /* Every length, not one: a thread of 40 is cut at a user turn whether or not anything looks for one. */
  const opens = Array.from({ length: 44 }, (_, i) => 17 + i).filter(n => { const x = safely(() => W.wire(thread(n))); return !(Array.isArray(x) && x[0].role === 'user'); });
  ok('the cut opens on a user turn, for every length of thread from 17 to 60', opens.length === 0, opens.length ? 'opens on a reply at ' + opens.slice(0, 6).join(', ') : '');
  ok('and says once, inside that turn, that earlier messages are missing', Array.isArray(w) && w[0].content === NOTE + 'm24' && w.slice(1).every(m => !m.content.includes('Earlier messages')), Array.isArray(w) ? w[0].content.slice(0, 50) : '');
  ok('the thread itself is not changed by being windowed', J(long) === before);
  /* 41 messages: the last 16 start at m25, an assistant turn. Two assistant turns in a row is an HTTP 400. */
  const odd = safely(() => W.wire(thread(41)));
  ok('a window that would open on a reply opens one later, on the user turn', Array.isArray(odd) && odd.length === 15 && odd[0].role === 'user' && odd[0].content === NOTE + 'm26', Array.isArray(odd) ? `${odd.length}, opens ${odd[0].role} ${odd[0].content.slice(-3)}` : odd);
  /* Forty messages, four failed replies among the last sixteen (m25, m29, m33, m37). Dropped first, the last
     sixteen that remain run from m20; counted first, the window would hold twelve. */
  const failed = thread(40).map((m, i) => ([25, 29, 33, 37].includes(i) ? Object.assign({ err: true }, m) : m));
  const fw = safely(() => W.wire(failed));
  ok('failed turns are dropped before the window is counted, so they take no place in it',
     Array.isArray(fw) && same(fw.map(m => m.content.replace(NOTE, '')), ['m20', 'm21', 'm22', 'm23', 'm24', 'm26', 'm27', 'm28', 'm30', 'm31', 'm32', 'm34', 'm35', 'm36', 'm38', 'm39']),
     Array.isArray(fw) ? `${fw.length} messages from ${fw[0].content.replace(NOTE, '')}` : fw);
  const noUser = Array.from({ length: 30 }, (_, i) => ({ role: i < 5 ? 'user' : 'assistant', content: 'm' + i }));
  ok('with no user turn in reach it sends the last message alone, rather than nothing', same(safely(() => W.wire(noUser)), [{ role: 'assistant', content: 'm29' }]), J(safely(() => W.wire(noUser))));
  ok('no thread is an empty window', same(safely(() => W.wire(null)), []) && same(safely(() => W.wire(undefined)), []) && same(safely(() => W.wire([])), []));
}

head('what is kept: a thread cut in place');
{
  const t60 = thread(60);
  ok('a thread of 60 is kept whole, and is the same list', safely(() => W.trim(t60)) === t60 && t60.length === 60);
  const t100 = thread(100);
  const out = safely(() => W.trim(t100));
  ok('a longer one is cut in place to its last 60', out === t100 && t100.length === 60 && t100[59].content === 'm99', `${t100.length} left`);
  ok('and what is kept opens on a user turn, so it is whole exchanges', t100[0].role === 'user' && t100[0].content === 'm40');
  const t101 = thread(101); safely(() => W.trim(t101));
  ok('a cut that would open on a reply opens one later', t101[0].role === 'user' && t101[0].content === 'm42' && t101.length === 59, `${t101.length} left, opens ${t101[0].content}`);
  const replies = Array.from({ length: 90 }, (_, i) => ({ role: i < 3 ? 'user' : 'assistant', content: 'm' + i }));
  ok('with no user turn to open on, nothing is cut', safely(() => W.trim(replies)) === replies && replies.length === 90);
  ok('no thread is handed back as it came', safely(() => W.trim(null)) === null && safely(() => W.trim(undefined)) === undefined);
  ok('the note about earlier messages is never written into what is kept', t100.every(m => !String(m.content).includes('Earlier messages')));
}

head('where a request goes, and what it carries');
{
  const BASE = 'https://provider.example/v1beta/models', RELAY = '/api/apex/gemini';
  const url = (...a) => safely(() => G.url(BASE, RELAY, ...a));
  ok('with a key, a streamed turn goes to Google\'s model address', url('stream', 'gemini-9-flash', 'KEY') === BASE + '/gemini-9-flash:streamGenerateContent?alt=sse', url('stream', 'gemini-9-flash', 'KEY'));
  ok('and one that is not streamed to generateContent', url('generate', 'gemini-9-flash', 'KEY') === BASE + '/gemini-9-flash:generateContent', url('generate', 'gemini-9-flash', 'KEY'));
  ok('and the model list to the models address, 200 a page', url('models', '', 'KEY') === BASE + '?pageSize=200', url('models', '', 'KEY'));
  ok('the key is never in the address', !url('stream', 'm', 'SECRETKEY').includes('SECRETKEY') && !url('models', '', 'SECRETKEY').includes('SECRETKEY'));
  ok('without a key, a streamed turn goes to this site\'s relay, the model in the query', url('stream', 'gemini-9-flash', '') === RELAY + '/stream?model=gemini-9-flash', url('stream', 'gemini-9-flash', ''));
  ok('and the others likewise', url('generate', 'm', '') === RELAY + '/generate?model=m' && url('models', '', '') === RELAY + '/models?pageSize=200');
  ok('a model\'s name is encoded into the relay\'s query', url('stream', 'a b&c=d', '') === RELAY + '/stream?model=a%20b%26c%3Dd', url('stream', 'a b&c=d', ''));
  ok('and no model is an empty one, not the word undefined', url('generate', undefined, '') === RELAY + '/generate?model=');
  /* The bug this function's own comment records: '&pageToken=' appended to a URL with no query. */
  ok('a page token rides inside the query, at Google', url('models', '', 'KEY', 'tok/1&x') === BASE + '?pageSize=200&pageToken=tok%2F1%26x', url('models', '', 'KEY', 'tok/1&x'));
  ok('and at the relay, where it once started no query at all', url('models', '', '', 'tok/1&x') === RELAY + '/models?pageSize=200&pageToken=tok%2F1%26x', url('models', '', '', 'tok/1&x'));
  ok('the addresses are the ones it is given, not ones it knows', safely(() => G.url('https://other.example/m', '/elsewhere', 'stream', 'x', 'K')) === 'https://other.example/m/x:streamGenerateContent?alt=sse' && safely(() => G.url('https://other.example/m', '/elsewhere', 'stream', 'x', '')) === '/elsewhere/stream?model=x');
  ok('a post with a key carries the key and its content type', same(safely(() => G.headers('KEY', true)), { 'content-type': 'application/json', 'x-goog-api-key': 'KEY' }), J(safely(() => G.headers('KEY', true))));
  ok('a hosted request carries no key header at all, not an empty one', same(safely(() => G.headers('', true)), { 'content-type': 'application/json' }) && !('x-goog-api-key' in Object(safely(() => G.headers('', true)))));
  ok('a request that is not a post names no content type', same(safely(() => G.headers('KEY', false)), { 'x-goog-api-key': 'KEY' }) && same(safely(() => G.headers('', false)), {}));
}

head('a key as pasted, and which models it can reach');
{
  const key = v => safely(() => W.key(v));
  ok('quotes round a pasted key are taken off, straight or curly', key('"AIza-1"') === 'AIza-1' && key("'AIza-1'") === 'AIza-1' && key('\u201cAIza-1\u201d') === 'AIza-1' && key('\u2018AIza-1\u2019') === 'AIza-1', key('\u201cAIza-1\u201d'));
  ok('so is a "Bearer " copied from a request, in any case, and every space and line break', key('  bearer AIza 1\n2\t3 ') === 'AIza123' && key('Bearer\tAQ.x') === 'AQ.x', key('  bearer AIza 1\n2\t3 '));
  ok('a quote inside the key is the key\'s', key('AI"za') === 'AI"za');
  ok('nothing pasted is an empty key, not the word undefined', key(null) === '' && key(undefined) === '' && key('') === '');

  const page = { models: [
    { name: 'models/gemini-9-flash', displayName: 'Gemini 9 Flash', supportedGenerationMethods: ['generateContent', 'countTokens'] },
    { name: 'models/text-embedding-9', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/gemini-9-pro' },
    { name: 'models/gemini-9-flash-tts', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/imagen-9', supportedGenerationMethods: [] },
    { displayName: 'no name' },
  ] };
  const got = safely(() => G.models(page));
  ok('every id the page named is kept as evidence, models/ taken off, a model with no name left out', same(got && got.raw, ['gemini-9-flash', 'text-embedding-9', 'gemini-9-pro', 'gemini-9-flash-tts', 'imagen-9']), J(got && got.raw));
  ok('the ones that can chat come back as [id, name], the id standing for a name not given', same(got && got.models, [['gemini-9-flash', 'Gemini 9 Flash'], ['gemini-9-pro', 'gemini-9-pro']]), J(got && got.models));
  ok('a model that reports its methods without generateContent is left out; one that reports none is judged by its name',
     same(safely(() => G.models({ models: [{ name: 'models/a', supportedGenerationMethods: ['embedContent'] }, { name: 'models/b', supportedGenerationMethods: [] }, { name: 'models/c' }] })).models, [['b', 'b'], ['c', 'c']]));
  ok('by name, an embedding, a voice and an image model are not chat', same(safely(() => G.models({ models: ['text-embedding-9', 'embed-x', 'aqa', 'veo-9', 'gemini-9-flash-image', 'tts-9', 'gemini-9-audio-native', 'robotics-9', 'learnlm-9-audio'].map(n => ({ name: 'models/' + n })) })).models, []));
  ok('a page with no models, or no page, is nothing either way', same(safely(() => G.models({})), { models: [], raw: [] }) && same(safely(() => G.models(null)), { models: [], raw: [] }));

  const pick = list => safely(() => G.pick(list.map(id => [id, id])));
  ok('the model chosen is a plain Flash, ahead of a Lite, a preview or a pro listed first', pick(['gemini-9-pro', 'gemini-9-flash-lite', 'gemini-9-flash-preview', 'gemini-9-flash', 'gemini-8-flash']) === 'gemini-9-flash', pick(['gemini-9-pro', 'gemini-9-flash-lite', 'gemini-9-flash-preview', 'gemini-9-flash']));
  ok('with only Flash variants, the first of them; with no Flash, the first model', pick(['gemini-9-pro', 'gemini-9-flash-thinking', 'gemini-9-flash-lite']) === 'gemini-9-flash-thinking' && pick(['gemini-9-pro', 'gemini-9-ultra']) === 'gemini-9-pro');
}

head('request building: a thread as Gemini\'s contents, the tools as declarations');
{
  ok('words are one text part', same(safely(() => G.parts('hello')), [{ text: 'hello' }]));
  ok('nothing is an empty text part, never the word null', same(safely(() => G.parts(null)), [{ text: '' }]) && same(safely(() => G.parts(undefined)), [{ text: '' }]) && same(safely(() => G.parts('')), [{ text: '' }]));
  const blocks = [{ type: 'text', text: 'see this' }, { type: 'image', source: { media_type: 'image/webp', data: 'QUJD' } }, { type: 'text' }];
  ok('a figure block is inlineData, with its type and its bytes; a text block its text', same(safely(() => G.parts(blocks)), [{ text: 'see this' }, { inlineData: { mimeType: 'image/webp', data: 'QUJD' } }, { text: '' }]), J(safely(() => G.parts(blocks))));
  ok('anything else is written out as words', same(safely(() => G.parts(42)), [{ text: '42' }]));
  const exchange = { role: 'model', parts: [{ functionCall: { name: 'f' }, thoughtSignature: 'S' }] };
  const c = safely(() => G.contents([{ role: 'user', content: 'ask' }, { role: 'assistant', content: 'answer' }, exchange, { role: 'user', content: blocks }]));
  ok('a user turn is user, a reply is model', Array.isArray(c) && c[0].role === 'user' && c[1].role === 'model' && same(c[1].parts, [{ text: 'answer' }]), Array.isArray(c) ? c.map(x => x.role).join(',') : c);
  ok('a turn already in Gemini\'s shape rides through untouched, its parts the same list', Array.isArray(c) && c[2].role === 'model' && c[2].parts === exchange.parts);
  ok('and carries nothing but a role and parts', Array.isArray(c) && c.every(x => same(Object.keys(x), ['role', 'parts'])));
  let reads = 0;
  const tools = [{ name: 'search', get description() { reads++; return 'described now'; }, input_schema: { type: 'object', properties: { q: { type: 'string' } }, required: ['q'] } }, { name: 'plain', description: 'd', input_schema: { type: 'object', properties: {}, required: [] } }];
  const decl = safely(() => G.tools(tools));
  ok('a tool is declared by name, description and parameters, the schema as it is', same(decl, [{ name: 'search', description: 'described now', parameters: tools[0].input_schema }, { name: 'plain', description: 'd', parameters: tools[1].input_schema }]), J(decl).slice(0, 120));
  ok('and its description is read when the request is built, not before', reads === 1, `${reads} reads`);
  ok('the tool list is not written on', same(Object.keys(tools[1]), ['name', 'description', 'input_schema']));
}

head('request building: the body, as the text that is sent');
{
  const contents = [{ role: 'user', parts: [{ text: 'ask' }] }];
  const tools = [{ name: 't', description: 'd', input_schema: { type: 'object' } }];
  const body = safely(() => G.request('SYSTEM WORDS', tools, contents, 2000));
  ok('the body is text, and is this text, key for key and in this order',
     body === '{"systemInstruction":{"parts":[{"text":"SYSTEM WORDS"}]},"tools":[{"functionDeclarations":[{"name":"t","description":"d","parameters":{"type":"object"}}]}],"generationConfig":{"maxOutputTokens":2000},"contents":[{"role":"user","parts":[{"text":"ask"}]}]}', String(body).slice(0, 140));
  const bare = safely(() => G.request('S', null, contents, 2000));
  ok('a turn that may use no tools carries no tools key at all', bare === '{"systemInstruction":{"parts":[{"text":"S"}]},"generationConfig":{"maxOutputTokens":2000},"contents":[{"role":"user","parts":[{"text":"ask"}]}]}', String(bare).slice(0, 140));
  ok('the ceiling on the reply is the one it is given', /"generationConfig":\{"maxOutputTokens":512\}/.test(String(safely(() => G.request('S', null, contents, 512)))));
  ok('the system words are carried whole, quotes and new lines included', safely(() => JSON.parse(G.request('a "b"\n<c>', null, contents, 1)).systemInstruction.parts[0].text) === 'a "b"\n<c>');
  const plain = safely(() => G.plain('hi', 1));
  ok('a one-message request is this text', plain === '{"generationConfig":{"maxOutputTokens":1},"contents":[{"role":"user","parts":[{"text":"hi"}]}]}', String(plain));
  ok('and carries neither tools nor a system instruction', !/tools|systemInstruction/.test(String(safely(() => G.plain('summarise', 220)))) && /"maxOutputTokens":220/.test(String(safely(() => G.plain('summarise', 220)))));
}

head('response parsing: a reply that was not streamed');
{
  ok('its words are the text parts, joined', safely(() => G.text({ candidates: [{ content: { parts: [{ text: 'a' }, { text: 'b' }, {}] } }] })) === 'ab');
  ok('only the first candidate is read', safely(() => G.text({ candidates: [{ content: { parts: [{ text: 'first' }] } }, { content: { parts: [{ text: 'second' }] } }] })) === 'first');
  ok('a reply with no words is the empty string', [{}, { candidates: [] }, { candidates: [{}] }, { candidates: [{ content: {} }] }].every(j => safely(() => G.text(j)) === ''));
}

/* One event of Gemini's stream. */
const ev = (parts, extra) => 'data: ' + J({ candidates: [Object.assign({ content: { role: 'model', parts } }, extra || {})] }) + '\n\n';
const read = (text, on, cut) => {
  const r = G.reader(on);
  if (cut) for (let i = 0; i < text.length; i += cut) r.push(text.slice(i, i + cut)); else r.push(text);
  return r;
};

head('response parsing: the stream, part by part');
{
  const s = ev([{ text: 'Hel' }]) + ev([{ text: 'lo' }, { functionCall: { name: 'search', args: { q: 'x' } }, thoughtSignature: 'SIG1' }]) + ev([{ text: '!' }], { finishReason: 'STOP' });
  const r = safely(() => read(s));
  ok('the words are the text parts in order', r.text === 'Hello!', J(r.text));
  ok('every part is kept as it arrived, in order, a call whole', same(r.raw, [{ text: 'Hel' }, { text: 'lo' }, { functionCall: { name: 'search', args: { q: 'x' } }, thoughtSignature: 'SIG1' }, { text: '!' }]), J(r.raw));
  ok('and the reason the model stopped', r.finishReason === 'STOP');
  const signed = safely(() => read(ev([{ text: 'a', thoughtSignature: 'ST' }]) + ev([{ thoughtSignature: 'LONE' }]) + ev([{ functionCall: { name: 'f' } }]) + ev([{ thoughtSignature: 'LATE' }])));
  ok('a text part keeps the signature that came beside it', signed.raw && signed.raw[0].text === 'a' && signed.raw.length === 2);
  ok('a signature that arrives alone belongs to the part before it', signed.raw && signed.raw[0].thoughtSignature === 'LONE' && signed.raw[1].thoughtSignature === 'LATE', J(signed.raw));
  ok('a part with no signature is given none', same(safely(() => read(ev([{ text: 'a' }, { functionCall: { name: 'f' } }])).raw), [{ text: 'a' }, { functionCall: { name: 'f' } }]));
  ok('a signature with no part before it is dropped, not kept as a part', same(safely(() => read(ev([{ thoughtSignature: 'ORPHAN' }]) + ev([{ text: 'a' }])).raw), [{ text: 'a' }]));
  ok('an empty text part is no part', same(safely(() => read(ev([{ text: '' }, { text: 'a' }, {}])).raw), [{ text: 'a' }]));
  ok('the last reason given is the reason', safely(() => read(ev([{ text: 'a' }], { finishReason: 'MAX_TOKENS' }) + ev([], { finishReason: 'STOP' })).finishReason) === 'STOP'
     && safely(() => read(ev([{ text: 'a' }], { finishReason: 'MAX_TOKENS' }) + ev([{ text: 'b' }])).finishReason) === 'MAX_TOKENS');
  ok('a stream that never says why it stopped has no reason', safely(() => read(ev([{ text: 'a' }])).finishReason) === '');
  ok('a reason with no content is still read', safely(() => read('data: {"candidates":[{"finishReason":"SAFETY"}]}\n\n').finishReason) === 'SAFETY');
}

head('response parsing: what is not an event');
{
  const noise = ': keep-alive\n\nevent: ping\n\ndata:\n\ndata:    \n\ndata: {not json\n\nretry: 3000\n\ndata: {"usageMetadata":{"total":3}}\n\ndata: {"candidates":[]}\n\n'
    + J({ candidates: [{ content: { parts: [{ text: 'JSON, but not a data line' }] } }] }) + '\n\n';
  const r = safely(() => read(noise + ev([{ text: 'ok' }]) + noise));
  ok('comments, other fields, empty data, a line that is not JSON and JSON that is not a data line are skipped', r.text === 'ok' && same(r.raw, [{ text: 'ok' }]), J(r.raw));
  ok('carriage returns at the line ends are no part of the data', safely(() => read(ev([{ text: 'a' }]).replace(/\n/g, '\r\n')).text) === 'a');
  ok('a data line with no space after the colon is read', safely(() => read('data:' + J({ candidates: [{ content: { parts: [{ text: 'tight' }] } }] }) + '\n').text) === 'tight');
  const tail = safely(() => read(ev([{ text: 'a' }]) + 'data: ' + J({ candidates: [{ content: { parts: [{ text: 'unfinished' }] } }] })));
  ok('a line is read when its end has arrived: one with no newline yet is held, not read', tail.text === 'a' && tail.buf.includes('unfinished'));
  ok('and is read when the rest arrives', (() => { const x = G.reader(); return safely(() => { x.push('data: {"candidates":[{"content":{"parts":[{"te'); const mid = x.text; x.push('xt":"joined"}]}}]}\n'); return mid === '' && x.text === 'joined'; }); })());
}

head('response parsing: the chunk boundaries do not matter');
{
  const s = ev([{ text: 'Größe 中文 ' }, { text: 'two' }]) + ': note\n\n' + ev([{ functionCall: { name: 'plan_session', args: { minutes: 20 } }, thoughtSignature: 'S' }]) + ev([{ thoughtSignature: 'T' }]) + ev([{ text: ' end' }], { finishReason: 'STOP' });
  const whole = safely(() => read(s));
  const sizes = [1, 2, 3, 5, 7, 13, 64, 1000];
  const each = sizes.map(n => safely(() => read(s, null, n)));
  ok('cut every 1, 2, 3, 5, 7, 13, 64 or 1000 characters, the reply is the same reply', whole.text === 'Größe 中文 two end' && each.every(r => r.text === whole.text && same(r.raw, whole.raw) && r.finishReason === whole.finishReason),
     sizes.filter((n, i) => each[i].text !== whole.text || !same(each[i].raw, whole.raw)).join(',') || 'all eight');
  ok('and nothing is left unread at its end', each.every(r => r.buf === '') && whole.buf === '');
}

head('response parsing: an error inside the stream');
{
  const r = G.reader();
  const threw = (() => { try { r.push(ev([{ text: 'so far' }]) + 'data: {"error":{"message":"The model is overloaded."}}\n\n' + ev([{ text: ' never' }])); return null; } catch (e) { return e; } })();
  ok('is thrown, in the provider\'s words', !!threw && threw.message === 'The model is overloaded.', threw ? threw.message : 'nothing thrown');
  ok('what arrived before it is kept, and nothing after it is read', r.text === 'so far' && same(r.raw, [{ text: 'so far' }]), J(r.text));
  const bare = (() => { try { G.reader().push('data: {"error":{}}\n'); return null; } catch (e) { return e; } })();
  ok('an error with no words is still an error', !!bare && bare.message === 'stream error', bare ? bare.message : 'nothing thrown');
}

head('response parsing: when the page is told');
{
  const log = [];
  let r;
  const on = { speaking: () => log.push('speaking:' + r.text + ':' + r.raw.length), words: () => log.push('text:' + r.text + ':' + r.raw.length), tool: () => log.push('tool:' + r.raw.length) };
  r = G.reader(on);
  safely(() => r.push(ev([{ text: 'a' }]) + ev([{ text: 'b' }, { functionCall: { name: 'f' } }]) + ev([{ thoughtSignature: 'x' }]) + ev([{ text: 'c' }])));
  ok('before the first words it is told Apex is speaking, once, with nothing yet kept', log[0] === 'speaking::0' && log.filter(x => x.startsWith('speaking')).length === 1, log.join(' '));
  ok('after each text part it is told, with that part already kept', same(log.filter(x => x.startsWith('text')), ['text:a:1', 'text:ab:2', 'text:abc:4']), log.join(' '));
  ok('before a call is kept it is told a tool is being used', log.includes('tool:2') && log.indexOf('tool:2') === log.indexOf('text:ab:2') + 1, log.join(' '));
  ok('a signature alone tells it nothing', log.length === 5, `${log.length} tellings`);
  const callFirst = []; let r2;
  r2 = G.reader({ speaking: () => callFirst.push('speaking'), tool: () => callFirst.push('tool'), words: () => callFirst.push('text') });
  safely(() => r2.push(ev([{ functionCall: { name: 'f' } }]) + ev([{ text: 'after' }])));
  ok('a reply that opens with a call is not speaking until its words come', same(callFirst, ['tool', 'speaking', 'text']), callFirst.join(' '));
  ok('a reader told nothing reads all the same', safely(() => read(ev([{ text: 'a' }, { functionCall: { name: 'f' } }])).raw.length) === 2 && safely(() => { const x = G.reader({}); x.push(ev([{ text: 'a' }, { functionCall: { name: 'f' } }])); return x.text; }) === 'a');
  ok('two readers do not share what they have read', (() => { const a = G.reader(), b = G.reader(); safely(() => a.push(ev([{ text: 'a' }]))); return a.text === 'a' && b.text === '' && b.raw.length === 0 && a.raw !== b.raw; })());
}

head('Gemini finish reasons become turn outcomes');
{
  const tool = {functionCall: {name: 'get_performance', args: {}}, thoughtSignature: 'SIGNED'};
  const finish = (reason, parts = [tool]) => G.finish(read(ev(parts, {finishReason: reason})));
  const accepted = finish('STOP');
  ok('a normal Gemini tool step carries its call and original parts',
    accepted.outcome === 'tool_calls' && accepted.calls[0]?.name === 'get_performance' && same(accepted.raw, [tool]));
  ok('a normal answer and an older stream without a reason are compatible',
    finish('STOP', [{text: 'done'}]).outcome === 'answer' && finish(undefined).outcome === 'tool_calls');
  const limited = finish('MAX_TOKENS', [{text: 'partial'}, tool]);
  ok('the output limit preserves partial text without emitting a call',
    limited.outcome === 'output_limit' && limited.text === 'partial' && limited.calls.length === 0);
  ok('other explicit stops suppress tool calls',
    ['SAFETY', 'RECITATION', 'MALFORMED_FUNCTION_CALL', 'NEW_REASON'].every(reason => {
      const step = finish(reason);
      return step.outcome === 'stopped' && step.calls.length === 0;
    }));
  const blocked = read('data: {"promptFeedback":{"blockReason":"SAFETY"}}\n\n' + ev([tool], {finishReason: 'STOP'}));
  ok('a prompt rejection is detected even before a candidate is issued',
    G.finish(blocked).outcome === 'stopped' && G.finish(blocked).calls.length === 0);
}
head('wire compatibility and confirmation are separate');
{
  const call = { functionCall: { name: 'remember', args: { text: 'marker' } } };
  const stop = ev([{ text: 'ok' }], { finishReason: 'STOP' });
  const tool = ev([call], { finishReason: 'STOP' });
  const result = data => {
    const reader = read(data, {}, 3);
    reader.flush();
    return G.finish(reader);
  };
  ok('STOP confirms a final unterminated line, including after a split multibyte word',
    result(ev([{text:'café'}], {finishReason:'STOP'}).trimEnd()).completion === 'confirmed' &&
    result(tool + 'data: [DONE]\n').completion === 'confirmed');
  ok('older text and tool streams keep their shape without authorizing completion',
    result(ev([call])).outcome === 'tool_calls' && result(ev([call])).completion === 'unconfirmed' &&
    result(ev([{text:'partial'}]) + 'data: [DONE]\n').completion === 'unconfirmed');
  ok('a final reason on a role-only frame still distinguishes an output limit from a stop',
    ['MAX_TOKENS','SAFETY'].every(finishReason => {
      const t = result(ev([{text:'partial'}]) + 'data: ' + J({candidates:[{finishReason,content:{role:'model'}}]}));
      return t.completion === 'stopped' && t.outcome === (finishReason === 'MAX_TOKENS' ? 'output_limit' : 'stopped');
    }));
  ok('empty, thought-only and whitespace answers have no usable content',
    ['', ev([{text:' '}], {finishReason:'STOP'}), ev([{thought:true,text:'hidden'}], {finishReason:'STOP'})]
      .every(s => result(s).completion === 'empty'));
  ok('a corrupt frame cannot be repaired by a later STOP or hidden in the final line',
    ['data: {broken\n' + tool, stop + 'data: {', tool + 'data: []\n', tool + ev([{text:'late'}]),
      ev([{text:'early'}], {finishReason:'SAFETY'}) + tool, 'data: [DONE]\n' + tool,
      ev([call, null], {finishReason:'STOP'}), ev([{functionCall:{name:'remember',args:[]}}], {finishReason:'STOP'})]
      .every(s => result(s).completion === 'invalid'));
  const origin = {};
  const saved = [{role:'user',content:'ask',apexOrigin:origin}, {role:'assistant',content:'partial',incomplete:true,apexOrigin:origin}];
  ok('incomplete text remains local when preparing the next chat or summary',
    same(W.history(saved,origin), saved.slice(0,1)) && saved.length === 2);
}

head('response parsing: the calls among the parts');
{
  const raw = [{ text: 'a' }, { functionCall: { name: 'search', args: { q: 'x' } }, thoughtSignature: 'S' }, { text: 'b' }, { functionCall: { name: 'remember' } }];
  const calls = safely(() => G.calls(raw));
  ok('each call, in order, by name and input', Array.isArray(calls) && calls.length === 2 && calls[0].name === 'search' && same(calls[0].input, { q: 'x' }) && calls[1].name === 'remember', J(calls).replace(/call_\w+/g, 'call_…'));
  ok('a call with no arguments has an empty input, not none', Array.isArray(calls) && same(calls[1].input, {}));
  ok('each has an id of its own', Array.isArray(calls) && calls.every(c => /^call_[a-z0-9]+$/.test(c.id)) && calls[0].id !== calls[1].id, Array.isArray(calls) ? calls.map(c => c.id).join(' ') : '');
  ok('and nothing else: a call carries its id, name and input', Array.isArray(calls) && calls.every(c => same(Object.keys(c), ['id', 'name', 'input'])));
  ok('words alone are no calls', same(safely(() => G.calls([{ text: 'a' }])), []) && same(safely(() => G.calls([])), []));
  ok('the parts are not written on', same(raw[1], { functionCall: { name: 'search', args: { q: 'x' } }, thoughtSignature: 'S' }));
}

head('the tool exchange: the model\'s own parts back, and the answers');
{
  const turn = { raw: [{ text: 'Let me look.' }, { functionCall: { name: 'search', args: { q: 'x' } } }, { functionCall: { name: 'remember', args: {} } }] };
  const rawBefore = J(turn.raw);
  const wire = [{ role: 'user', content: 'ask' }];
  const results = [{ id: 'call_1', name: 'search', content: 'found' }, { id: 'call_2', name: 'remember', content: 'kept' }];
  const ret = safely(() => G.exchange(wire, turn, results));
  ok('two turns are added to the wire: the model\'s, then the answers as a user turn', wire.length === 3 && wire[1].role === 'model' && wire[2].role === 'user' && wire[0].content === 'ask', wire.map(m => m.role).join(','));
  ok('the model\'s parts go back as they came, text and all', safely(() => wire.length === 3 && wire[1].parts.length === 3 && same(wire[1].parts[0], { text: 'Let me look.' }) && same(wire[1].parts[2], { functionCall: { name: 'remember', args: {} } })) === true);
  ok('a first call with no signature is given Google\'s opt-out token', safely(() => wire.length === 3 && same(wire[1].parts[1], { functionCall: { name: 'search', args: { q: 'x' } }, thoughtSignature: 'skip_thought_signature_validator' })) === true, safely(() => J(wire[1].parts[1])));
  ok('only the first call: a second is left as it came', safely(() => wire.length === 3 && wire[1].parts.length === 3 && !('thoughtSignature' in wire[1].parts[2])) === true);
  ok('the turn itself is not written on', J(turn.raw) === rawBefore && safely(() => wire[1].parts !== turn.raw) === true);
  ok('each answer is a functionResponse by name, its content under response', safely(() => wire.length === 3 && same(wire[2].parts, [{ functionResponse: { name: 'search', response: { content: 'found' } } }, { functionResponse: { name: 'remember', response: { content: 'kept' } } }])) === true, safely(() => J(wire[2].parts)));
  ok('nothing is handed back: the wire is what changes', ret === undefined);
  const signedWire = [];
  safely(() => G.exchange(signedWire, { raw: [{ functionCall: { name: 'f' }, thoughtSignature: 'REAL' }] }, [{ name: 'f', content: 'c' }]));
  ok('a first call that has its signature keeps it', safely(() => signedWire.length === 2 && signedWire[0].parts[0].thoughtSignature === 'REAL') === true);
  const lateWire = [];
  safely(() => G.exchange(lateWire, { raw: [{ text: 't', thoughtSignature: 'ON TEXT' }, { functionCall: { name: 'f' } }] }, [{ name: 'f', content: 'c' }]));
  ok('a signature on the words before it is not the call\'s: the call still gets the token', safely(() => lateWire.length === 2 && lateWire[0].parts[0].thoughtSignature === 'ON TEXT' && lateWire[0].parts[1].thoughtSignature === 'skip_thought_signature_validator') === true);
  const none = [];
  safely(() => G.exchange(none, { raw: [{ text: 'no calls' }] }, []));
  ok('a turn with no call is given no token', safely(() => none.length === 2 && same(none[0].parts, [{ text: 'no calls' }]) && same(none[1].parts, [])) === true);
  /* What the reader keeps and what the exchange sends back are the same parts. */
  const rr = safely(() => read(ev([{ text: 'x', thoughtSignature: 'A' }, { functionCall: { name: 'f', args: { n: 1 } }, thoughtSignature: 'B' }])));
  const back = [];
  safely(() => G.exchange(back, { raw: rr.raw }, [{ name: 'f', content: 'c' }]));
  ok('a streamed turn goes back with every signature it came with', safely(() => back.length === 2 && same(back[0].parts, [{ text: 'x', thoughtSignature: 'A' }, { functionCall: { name: 'f', args: { n: 1 } }, thoughtSignature: 'B' }])) === true, safely(() => J(back[0].parts)));
  ok('and what goes back is contents Gemini reads as it is', safely(() => same(G.contents(back), [{ role: 'model', parts: back[0].parts }, { role: 'user', parts: back[1].parts }])) === true);
}

head('Claude Messages completion and task tiers');
{
  const C = require('../src/core/apexclaude.js').ApexClaude;
  function sample(reason, json, ended=true) {
    const reader=C.reader({speaking(){},words(){},tool(){}});
    const events=[{type:'content_block_start',index:0,content_block:{type:'text',text:'Partial'}},
      {type:'content_block_stop',index:0},
      {type:'content_block_start',index:1,content_block:{type:'tool_use',id:'id',name:'remember',input:{}}},
      {type:'content_block_delta',index:1,delta:{type:'input_json_delta',partial_json:json}},
      {type:'content_block_stop',index:1},{type:'message_delta',delta:{stop_reason:reason}}];
    if(ended) events.push({type:'message_stop'});
    const data=events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('');
    for(let i=0;i<data.length;i+=7) reader.push(data.slice(i,i+7));
    return reader.finish();
  }
  const limit=sample('max_tokens','{"broken":');
  ok('a token limit preserves partial prose even when the tool JSON ends mid-argument',
    limit.outcome==='output_limit' && limit.text==='Partial' && !limit.calls.length);
  ok('a truncated stream, malformed tool arguments and unrecognized stops never dispatch',
    [sample('tool_use','{}',false),sample('tool_use','{'),sample('pause_turn','{}'),sample('unknown','{}')].every(t=>t.outcome==='stopped'&&!t.calls.length));
  /* The current Claude models think by default, and Opus 5.5 cannot be told not to, so a reply opens with a thinking
     block (its text empty unless asked for, its signature arriving as a delta). The adapter threw on it: hosted Claude
     answered nothing on a current model. The block is kept, signature and all, only to go back unchanged inside the same
     reply's tool exchange; it is never shown, and a finished turn is saved as its words alone, which drops every
     thinking block at once, as Anthropic's preserved-thinking rules allow. */
  function stream(events) {
    const reader=C.reader({speaking(){},words(){},tool(){}});
    const data=events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join('');
    for(let i=0;i<data.length;i+=7) reader.push(data.slice(i,i+7));
    return reader.finish();
  }
  const think=[{type:'content_block_start',index:0,content_block:{type:'thinking',thinking:'',signature:''}},
    {type:'content_block_delta',index:0,delta:{type:'thinking_delta',thinking:'Working it out'}},
    {type:'content_block_delta',index:0,delta:{type:'signature_delta',signature:'sig-1'}},
    {type:'content_block_stop',index:0}];
  const thought=safely(()=>stream([...think,
    {type:'content_block_start',index:1,content_block:{type:'text',text:''}},
    {type:'content_block_delta',index:1,delta:{type:'text_delta',text:'Answer'}},
    {type:'content_block_stop',index:1},{type:'message_delta',delta:{stop_reason:'end_turn'}},{type:'message_stop'}]));
  ok('a reply that thinks first is read: its words are the answer, its thinking never shown and kept with its signature',
    !!thought && thought.outcome==='answer' && thought.text==='Answer' && thought.raw[0]?.type==='thinking' && thought.raw[0].signature==='sig-1' && thought.raw[0].thinking==='Working it out',
    J(thought && {outcome:thought.outcome,text:thought.text,raw:thought.raw}));
  const toolThought=safely(()=>stream([...think,
    {type:'content_block_start',index:1,content_block:{type:'redacted_thinking',data:'opaque'}},{type:'content_block_stop',index:1},
    {type:'content_block_start',index:2,content_block:{type:'tool_use',id:'t1',name:'remember',input:{}}},
    {type:'content_block_delta',index:2,delta:{type:'input_json_delta',partial_json:'{}'}},{type:'content_block_stop',index:2},
    {type:'message_delta',delta:{stop_reason:'tool_use'}},{type:'message_stop'}]));
  const wire=[]; if(toolThought) safely(()=>C.exchange(wire,toolThought,[{id:'t1',content:'ok'}]));
  ok('a tool call after thinking runs, and its thinking goes back unchanged, before the call, in the same reply',
    !!toolThought && toolThought.outcome==='tool_calls' && toolThought.calls.length===1
      && wire[0]?.content?.map(b=>b.type).join()==='thinking,redacted_thinking,tool_use' && wire[0].content[0].signature==='sig-1' && wire[0].content[1].data==='opaque',
    J(wire[0]?.content));
  /* A refusal arrives as a stop reason, before any words or after some. Its words are not an answer. */
  const refused=safely(()=>stream([{type:'content_block_start',index:0,content_block:{type:'text',text:'Partial'}},{type:'content_block_stop',index:0},
    {type:'message_delta',delta:{stop_reason:'refusal',stop_details:{type:'refusal',category:'cyber'}}},{type:'message_stop'}]));
  ok('a refusal is a stop, named as one, and runs nothing', !!refused && refused.outcome==='stopped' && refused.finishReason==='refusal' && !refused.calls.length,
    J(refused && {outcome:refused.outcome,finishReason:refused.finishReason}));
  const level=content=>W.tier([{role:'user',content}],'classify this miss');
  ok('figures and explicit multi-step reasoning use deep, miss classification uses small, and ordinary tutoring uses middle',
    level([{type:'image'}])==='deep' && level('Explain step by step')==='deep' && level('classify this miss')==='small' && level('Explain preload')==='tutor');
  ok('an unavailable tier falls back to an ID in the discovered list',
    C.pick(['claude-sonnet-invented','claude-haiku-invented'],'deep')==='claude-sonnet-invented' && C.pick(['future-family'],'small')==='future-family');
}

head('the page\'s functions are the calls into this');
{
  /* The module is shape; the page is what hands it the thread, the addresses, the prompt and the tools.
     Read with its comments blanked: the shell explains itself, and quotes what is looked for. */
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = text => page.split(text).length - 1;
  /* A Gemini turn left the page for src/core/geminiturn.js (roadmap E1); its lines are read there. */
  const turnSrc = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'geminiturn.js'), 'utf8'));
  const nt = text => turnSrc.split(text).length - 1;
  /* The page's side of a turn, readApexStream among it, left the page for this module in E1 part 7p; its lines are read here. */
  const wireSrc = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'apexwire.js'), 'utf8'));
  const nw = text => wireSrc.split(text).length - 1;
  ok('gemUrl() hands over the page\'s two addresses', n('function gemUrl(op,model,key,page){ return ApexWire.gemini.url(ENDPOINT.gemini,APEX_API,op,model,key,page); }') === 1 && n('function gemUrl(') === 1);
  ok('gemHeaders() is the module\'s', n('function gemHeaders(key,post){ return ApexWire.gemini.headers(key,post); }') === 1 && n('function gemHeaders(') === 1);
  ok('apexWire() and apexTrim() are the module\'s', n('function apexWire(hist){ return ApexWire.wire(hist); }') === 1 && n('function apexTrim(hist){ return ApexWire.trim(hist); }') === 1 && n('function apexWire(') === 1 && n('function apexTrim(') === 1);
  ok('pushToolExchange() is the module\'s', n('function pushToolExchange(wire,turn,results){ ApexWire.gemini.exchange(wire,turn,results); }') === 1 && n('function pushToolExchange(') === 1);
  ok('a turn\'s contents, its body, its stream and its calls are the module\'s',
     nt('const contents=ApexWire.gemini.contents(messages);') === 1 && nt('const requestBody=ApexWire.gemini.request(') === 1 && nt('explainOnly?null:TOOLS, contents, 4096, thinking);') === 1
     && nt('const stream=await readApexStream(r,ApexWire.gemini.reader);') === 1 && nw('stream.push(dec.decode(value,{stream:true}));') === 1 && n('stream.push(dec.decode(') === 0 && nt('const turn=ApexWire.gemini.finish(stream), text=turn.text;') === 1,
     [nt('const contents=ApexWire.gemini.contents(messages);'), nt('const requestBody=ApexWire.gemini.request('), nt('explainOnly?null:TOOLS, contents, 4096, thinking);'), nt('const stream=await readApexStream(r,ApexWire.gemini.reader);'), nw('stream.push(dec.decode(value,{stream:true}));'), nt('const turn=ApexWire.gemini.finish(stream), text=turn.text;')].join(' '));
  ok('the panel is told of words and of a call by the page\'s own three functions', nw("speaking(){ env.apexSetState('speaking'); },") === 1 && nw('words(){ env.apexPulse(); painter.schedule(); },') === 1 && nw("tool(){ env.apexSetState('tool'); }});") === 1
     && /const APEX_WIRE_ENV=\{[^;]*apexSetState:s=>apexSetState\(s\)[^;]*apexPulse:\(\)=>apexPulse\(\)/.test(page));
  /* The one-shot request and the key's validation left the page for src/core/oneshot.js, which is handed ApexWire as
     W in the one and as env.wire() in the other. */
  const shotSrc = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'oneshot.js'), 'utf8'));
  const ns = text => shotSrc.split(text).length - 1;
  ok('the one-message requests are built and read by the module', n("plain('hi',16)") === 0 && ns("body:env.wire().gemini.plain('hi',16)});") === 1 && ns('body:W.gemini.plain(prompt,maxTokens)});') === 1 && ns('return W.gemini.text(j);') === 1
     && ns('const W=env.wire();') === 1 && n('ApexWire.gemini.plain(prompt') === 0);
  ok('the page\'s reading of the stream takes a last line that came without a newline once the stream ends', nw('stream.push(dec.decode());\n    if(stream.flush) stream.flush();') === 1, String(nw('if(stream.flush) stream.flush();')));
  ok('a turn asks with its tier\'s thinking, and caches under the key it was sent with',
     nt('const thinking=ApexWire.gemini.thinking(tierName,model);') === 1 && nt('await explanationKey(requestBody,model,requestKey)') === 1
     && nt('const context=[normalized,idEnv.grounded(),idEnv.provider(),model,key,idEnv.hosted()];') === 1 && n('cur().key,apexHosted()') === 0);
  ok('cleanKey() and geminiDefaultModel() are the module\'s', n('function cleanKey(v){ return ApexWire.key(v); }') === 1 && n('function cleanKey(') === 1
     && n('function geminiDefaultModel(models){ return ApexWire.gemini.pick(models); }') === 1 && n('function geminiDefaultModel(') === 1);
  /* Asking for the pages moved into src/core/geminimodels.js, which is handed ApexWire through its env. */
  const listSrc = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'geminimodels.js'), 'utf8'));
  const nl = text => listSrc.split(text).length - 1;
  ok('geminiModels() reads each page it fetches through the module', nl('const got=env.wire().gemini.models(j,!!key);') === 1 && nl('out.push(...got.models); raw.push(...got.raw);') === 1
     && n('networkError:(err,n)=>networkErrorMsg(err,n),relayAnswered:r=>relayAnswered(r),wire:()=>ApexWire};') === 1 && n('ApexWire.gemini.models(') === 0);
  const slot = page.indexOf('@@SLOT[src:src/core/apexwire.js]@@');
  ok('the module is written into the page once, above the first of them', slot >= 0 && page.indexOf('@@SLOT[src:src/core/apexwire.js]@@', slot + 1) < 0 && slot < page.indexOf('function gemUrl('), slot < 0 ? 'no slot' : 'slot at ' + slot);
  const kept = ['streamGenerateContent', 'functionDeclarations', 'functionResponse', 'inlineData', 'skip_thought_signature_validator', 'x-goog-api-key', '&pageToken=', 'Earlier messages in this thread', 'function toGeminiContents(', 'function geminiParts(', 'function toGeminiTools(', 'APEX_SEND', 'thoughtSignature', 'GEM_NOT_CHAT', 'supportedGenerationMethods', 'Bearer\\s+', 'lite|image|tts'].filter(t => n(t) > 0);
  ok('and the page keeps no second copy of the shapes', kept.length === 0, kept.join(', ') || 'none left');
}

head('only models that still work are offered: nothing below Gemini 3, and on a personal key nothing the free tier refuses');
{
  const page = G.models({ models: [
    'gemini-1.5-pro', 'gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite', 'gemini-2.0-flash-exp',
    'gemini-exp-1206', 'gemini-3-flash-preview-11-2025', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3-flash-preview',
    'gemini-3.1-pro-preview', 'gemini-4-carbon', 'gemini-4-neon', 'gemini-4-hydrogen', 'gemini-flash-latest', 'gemini-pro-latest'
  ].map(n => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) }, true);
  const ids = page.models.map(m => m[0]).sort().join(' ');
  ok('a personal key is offered Gemini 3 and later that the free tier allows, and the aliases',
    ids === 'gemini-3-flash-preview gemini-3.5-flash-lite gemini-3.8-flash gemini-4-hydrogen gemini-flash-latest', ids);
  ok('and every id Google named is still kept as evidence', page.raw.length === 17, page.raw.length);
  const site = G.models({ models: ['gemini-2.5-flash', 'gemini-3.8-flash', 'gemini-3.1-pro-preview', 'gemini-4-carbon']
    .map(n => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) }).models.map(m => m[0]).sort().join(' ');
  ok('the site\'s own key keeps the paid models, never the retired ones', site === 'gemini-3.1-pro-preview gemini-3.8-flash gemini-4-carbon', site);
  ok('usable() says the same for one id',
    !G.usable('gemini-2.5-flash', false) && G.usable('gemini-3.8-flash', true) && !G.usable('gemini-3.1-pro-preview', true) && G.usable('gemini-3.1-pro-preview', false) && !G.usable('', false));

  const PH = [['gemini-3.8-flash', 'Gemini 3.8 Flash']];
  const mine = G.repair({ key: 'AQ.k', model: 'gemini-2.5-flash' }, [['gemini-2.5-flash', '2.5'], ['gemini-3.6-flash', '3.6'], ['gemini-3.1-pro-preview', 'Pro']], PH);
  ok('a saved personal connection on a retired model moves to a working one, and the menu loses what does not work',
    mine.changed && mine.connection.model === 'gemini-3.6-flash' && mine.connection.key === 'AQ.k' && J(mine.models) === J([['gemini-3.6-flash', '3.6']]), J(mine));
  const none = G.repair({ key: 'AQ.k', model: 'gemini-2.5-pro' }, [['gemini-2.5-flash', '2.5']], PH);
  ok('with nothing usable left, the placeholder is picked and the menu is emptied', none.changed && none.connection.model === 'gemini-3.8-flash' && none.models.length === 0, J(none));
  const hosted = G.repair({ key: '', model: 'gemini-3.8-flash', tiers: { small: 'gemini-2.5-flash-lite', tutor: 'gemini-3.8-flash', deep: 'gemini-2.5-pro' } },
    [['gemini-3.8-flash', 'F'], ['gemini-3.5-flash-lite', 'L'], ['gemini-3.1-pro-preview', 'P']], PH);
  ok('a hosted connection\'s retired tiers are chosen again from what is left',
    hosted.changed && J(hosted.connection.tiers) === J({ small: 'gemini-3.5-flash-lite', tutor: 'gemini-3.8-flash', deep: 'gemini-3.1-pro-preview' }), J(hosted));
  const fine = { key: 'AQ.k', model: 'gemini-3.8-flash' };
  const same = G.repair(fine, [['gemini-3.8-flash', 'F']], PH);
  ok('a connection that still works is left as it is', !same.changed && same.connection === fine, J(same));
}

head('phase 1 regressions: thought filtering, EOF flush, and provider call ids');
{
  const r = G.reader();
  r.push('data: ' + J({ candidates: [{ content: { parts: [
    { thought: true, text: 'Internal reasoning should not stream', thoughtSignature: 'sig_thought' },
    { text: 'Visible clinical answer.' }
  ] }, finishReason: 'STOP' }] }) + '\n');
  ok('thought parts stay in raw and never leak into visible text',
    r.text === 'Visible clinical answer.' && r.raw.length === 2 && r.raw[0].thought === true && r.raw[0].thoughtSignature === 'sig_thought',
    J({ text: r.text, raw: r.raw }));

  const eof = G.reader();
  eof.push('data: ' + J({ candidates: [{ content: { parts: [{ text: 'Final line without newline' }] }, finishReason: 'STOP' }] }));
  eof.flush();
  ok('flush() parses a trailing SSE data line without a final newline', eof.text === 'Final line without newline' && eof.finishReason === 'STOP', eof.text);

  const pid = G.reader();
  pid.push('data: ' + J({ candidates: [{ content: { parts: [{ functionCall: { id: 'fc_1', name: 'get_misses', args: {} } }] }, finishReason: 'STOP' }] }) + '\n');
  const fin = G.finish(pid);
  const w = [];
  G.exchange(w, fin, [{ id: 'fc_1', name: 'get_misses', content: 'none' }]);
  ok('provider call id is preserved on calls and forwarded on functionResponse',
    fin.calls[0].id === 'fc_1' && w[1].parts[0].functionResponse.id === 'fc_1',
    J({ calls: fin.calls, res: w[1] }));
}

head('phase 2 regressions: version sorting, gemma exclusion, and thinkingConfig');
{
  const disc = G.models({ models: [
    { name: 'models/gemma-3-27b-it', displayName: 'Gemma 3', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3-flash-preview', displayName: 'Gemini 3 Flash Preview', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.6-flash', displayName: 'Gemini 3.6 Flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash-Lite', supportedGenerationMethods: ['generateContent'] }
  ] });
  ok('gemma models are excluded and newer stable Gemini generations sort first',
    !disc.models.some(m => /gemma/i.test(m[0])) && G.pick(disc.models) === 'gemini-3.8-flash' && disc.models[0][0] === 'gemini-3.8-flash',
    J(disc.models));
  const T = (tier, model) => J(G.thinking(tier, model));
  ok('a small turn asks 2.5 Flash for no thinking, and 2.5 Pro, which cannot turn it off, for its floor of 128',
    T('small', 'gemini-2.5-flash') === J({ thinkingBudget: 0 }) && T('small', 'gemini-2.5-pro') === J({ thinkingBudget: 128 }),
    [T('small', 'gemini-2.5-flash'), T('small', 'gemini-2.5-pro')].join(' '));
  ok('a deep turn asks 2.5 for a budget of 2048', T('deep', 'gemini-2.5-pro') === J({ thinkingBudget: 2048 }), T('deep', 'gemini-2.5-pro'));
  ok('Gemini 3 and later are asked only for low or high, never minimal or medium, which some refuse',
    T('small', 'gemini-3-pro-preview') === J({ thinkingLevel: 'low' }) && T('deep', 'gemini-3.8-flash') === J({ thinkingLevel: 'high' })
    && T('small', 'gemini-3.8-flash') === J({ thinkingLevel: 'low' }),
    [T('small', 'gemini-3-pro-preview'), T('deep', 'gemini-3.8-flash'), T('small', 'gemini-3.8-flash')].join(' '));
  ok('a tutoring turn, an older model or an alias sends no thinkingConfig and keeps the model\'s default',
    G.thinking('tutor', 'gemini-2.5-flash') === null && G.thinking('deep', 'gemini-2.0-flash') === null && G.thinking('small', 'gemini-flash-latest') === null,
    [T('tutor', 'gemini-2.5-flash'), T('deep', 'gemini-2.0-flash'), T('small', 'gemini-flash-latest')].join(' '));
  const body = JSON.parse(G.request('sys', null, [], 4096, { thinkingBudget: 0 }));
  ok('the request carries thinkingConfig inside generationConfig, and none when there is none',
    J(body.generationConfig) === J({ maxOutputTokens: 4096, thinkingConfig: { thinkingBudget: 0 } })
    && J(JSON.parse(G.request('sys', null, [], 4096, null)).generationConfig) === J({ maxOutputTokens: 4096 }),
    J(body.generationConfig));
}

head('phase 3 regressions: usageMetadata telemetry');
{
  const u = G.reader();
  u.push('data: ' + J({
    candidates: [{ content: { parts: [{ text: 'Cached answer' }] }, finishReason: 'STOP' }],
    usageMetadata: { promptTokenCount: 2400, cachedContentTokenCount: 1800, candidatesTokenCount: 120 }
  }) + '\n');
  const fin = G.finish(u);
  ok('geminiReader captures usageMetadata and geminiFinish forwards it',
    fin.usage && fin.usage.promptTokenCount === 2400 && fin.usage.cachedContentTokenCount === 1800,
    J(fin.usage));
}

head('a malformed part is skipped, not read');
{
  let fin = null, threw = '';
  try {
    const mal = G.reader();
    mal.push('data: ' + J({ candidates: [{ content: { parts: [null, 7, { functionCall: { name: '' } }, { functionCall: {} }, { text: 'Safe text' }] }, finishReason: 'STOP' }] }) + '\n');
    fin = G.finish(mal);
  } catch (err) { threw = String(err && err.message || err); }
  ok('null and non-object parts, and a call with no name, neither throw nor become a call',
    !threw && !!fin && fin.text === 'Safe text' && fin.calls.length === 0 && fin.outcome === 'answer', threw || J(fin));
}

head('the connection in use, moved from the page (roadmap E1, the readers)');
{
  const AI = { provider: 'gemini', gemini: { key: 'k', model: 'm' }, claude: { key: '' } };
  let got; try { got = W.connection(AI); } catch (err) { got = 'THREW ' + err.message; }
  ok('the settings kept for the provider chosen, the very object', got === AI.gemini);
  try { got = W.connection(Object.assign({}, AI, { provider: 'claude' })); } catch (err) { got = 'THREW ' + err.message; }
  ok('and another provider\'s when it is chosen', got === AI.claude);
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'), page = blankComments(raw), cnt = t => page.split(t).length - 1;
  const LINE = 'function cur(){ return ApexWire.connection(AI); }';
  ok('the page keeps cur() as one line handing over AI, defined once, and no copy', cnt(LINE) === 1 && cnt('function cur(') === 1 && cnt('return AI[AI.provider]') === 0, `${cnt(LINE)} of that line`);
}

head('whether Apex goes through the hosted Worker, moved from the page (roadmap E1, part 4b)');
{
  const web = { protocol: 'https:' }, file = { protocol: 'file:' };
  const h = (AI, loc) => { try { return W.hosted(AI, loc); } catch (err) { return 'THREW ' + err.message; } };
  const gem = key => ({ provider: 'gemini', gemini: { key, model: 'm' }, claude: { models: {} } });
  ok('Gemini with no key typed goes through the Worker', h(gem(''), web) === true);
  ok('Gemini with a key typed does not: a key you typed always wins', h(gem('AIzaTyped'), web) === false);
  ok('and Gemini with no settings at all goes through the Worker', h({ provider: 'gemini', claude: { models: {} } }, web) === true);
  ok('a file:// page never does, whatever it is set to, for there is no server', h(gem(''), file) === false && h({ provider: 'claude', claude: { models: { tutor: 't' } } }, file) === false);
  ok('the public build never does either: it ships no Worker, so a key typed on the device is the only way (docs/PUBLIC-APP.md)',
     h(gem(''), web) === true && W.hosted(gem(''), web, true) === false && W.hosted({ provider: 'claude', claude: { models: { tutor: 't' } } }, web, true) === false);
  ok('and noRelay says so for a file:// page and the public build, and for no other site', W.noRelay(file) === true && W.noRelay(web, true) === true && W.noRelay(web) === false && W.noRelay(web, false) === false);
  ok('Claude does when a tutor model is set, and not when none is', h({ provider: 'claude', claude: { models: { tutor: 'claude-x' } } }, web) === true
     && h({ provider: 'claude', claude: { models: {} } }, web) === false);
  ok('another provider does not', h({ provider: 'mistral', gemini: { key: '' }, claude: { models: {} } }, web) === false);
  ok('settings that throw when read are no, not an error', h({ provider: 'claude', claude: null }, web) === false && h(gem(''), null) === false);
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'), page = blankComments(raw), cnt = t => page.split(t).length - 1;
  const LINE = 'function apexHosted(){ return ApexWire.hosted(AI,location); }';
  ok('the page keeps apexHosted() as one line handing over AI and location, defined once, and no copy of the rule',
     cnt(LINE) === 1 && cnt('function apexHosted(') === 1 && cnt("location.protocol==='file:') return false;") === 0 && cnt('!!AI.claude.models.tutor') === 0, `${cnt(LINE)} of that line`);
}


head('moved from the page in E1, part 7p: a turn asked, its stream read and painted, the relay told apart and remembered, a refusal said');
{
  const vm = require('vm');
  const WSRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'apexwire.js'), 'utf8');
  const CSRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'apexclaude.js'), 'utf8');
  /* A stand-in browser: the panel's two elements, frames that run only when asked, storage that can refuse. */
  const world = (over = {}) => {
    const log = [], store = Object.assign({}, over.store || {}), frames = [];
    const els = { aiLive: over.noLive ? null : { innerHTML: '' }, aiBody: { id: 'aiBody' } };
    const c = { document: { getElementById: id => els[id] || null }, TextDecoder, URL, location: { href: 'https://systole.example/app/' },
      localStorage: { getItem: k => { if (over.broken) throw new Error('denied'); return k in store ? store[k] : null; },
                      setItem: (k, v) => { if (over.broken) throw new Error('quota'); store[k] = String(v); } },
      requestAnimationFrame: f => { frames.push(f); return frames.length; }, cancelAnimationFrame: id => { log.push('cancel ' + id); frames[id - 1] = null; },
      ProviderError: { message: (r, p, j, via, e, now) => { log.push(['message', r.status, p, J(j), via(r), e('<b>'), typeof now()]); return 'said'; } } };
    c.window = c; vm.createContext(c); vm.runInContext(WSRC + '\n' + CSRC, c);
    const env = { AI: () => over.AI || { provider: 'gemini' }, APEX_API: () => '/api/apex/gemini', RELAY_OK_KEY: () => 'relay.ok',
      oneTurnClaude: (...a) => { log.push(['claude', ...a]); return 'C'; }, oneTurnGemini: (...a) => { log.push(['gemini', ...a]); return 'G'; },
      apexSetState: st => log.push('state ' + st), apexPulse: () => log.push('pulse'), md: t => '<p>' + t + '</p>', toolStrip: () => '[tools]',
      apexStick: b => log.push('stick ' + b.id), e: t => String(t).replace(/</g, '&lt;') };
    env.viaRelay = r => c.ApexWire.viaRelay(r, env);
    env.makeStreamPainter = (l, b, g) => { log.push('painter'); return c.ApexWire.painter(l, b, g, env); };
    return { W: c.ApexWire, C: c.ApexClaude, c, env, log, store, frames, els };
  };
  { const g = world(), cl = world({ AI: { provider: 'claude' } });
    const a = g.W.turn('q', ['w'], 'x', true, g.env), b = cl.W.turn('q', ['w'], 'x', false, cl.env);
    ok('a turn goes to Gemini unless Claude is the provider in use, with its question, wire, extra and explain-only as given',
       a === 'G' && b === 'C' && J(g.log) === J([['gemini', 'q', ['w'], 'x', true]]) && J(cl.log) === J([['claude', 'q', ['w'], 'x', false]]), J([g.log, cl.log])); }
  /* A body that hands over these byte chunks; the arrow's three bytes are split across two chunks. */
  const enc = new TextEncoder(), arrow = enc.encode('→');
  const chunks = [enc.encode('Hello '), Uint8Array.from([...enc.encode('world '), arrow[0]]), Uint8Array.from([arrow[1], arrow[2], ...enc.encode(' done')])];
  const body = (list, failAt) => ({ body: { getReader: () => { let i = 0; return { read: async () => { if (i === failAt) throw new Error('cut'); return i < list.length ? { done: false, value: list[i++] } : { done: true }; } }; } } });
  const reader = on => { const st = { text: '', parts: 0, push(t) { if (!t) return; if (!st.text) on.speaking(); st.text += t; st.parts++; on.words(); if (t.includes('[call]')) on.tool(); }, flush() { st.flushed = true; } }; return st; };
  (async () => {
    { const w = world(); const st = await w.W.read(body(chunks), reader, w.env);
      ok('the stream is read to its end, a character split across two chunks decoded whole, and the reader flushed',
         st.text === 'Hello world → done' && st.flushed === true, J(st.text));
      ok('the avatar speaks before the first words and pulses with each part', J(w.log.filter(x => /^state|^pulse/.test(x))) === J(['state speaking', 'pulse', 'pulse', 'pulse']), J(w.log));
      ok('the painter is the page\'s, made once; one frame is queued however many parts arrive, and the last paint is not left to it',
         w.log.filter(x => x === 'painter').length === 1 && w.frames.length === 1 && w.log.includes('cancel 1'), J([w.frames.length, w.log]));
      ok('the reply is painted, all of it, with the tool strip, and the panel kept at the bottom', w.els.aiLive.innerHTML === '<p>Hello world → done</p>[tools]' && w.log.includes('stick aiBody'), w.els.aiLive.innerHTML); }
    {
      const w = world(), bytes = enc.encode(ev([{text:'split →'}], {finishReason:'STOP'}).trimEnd());
      const st = await w.W.read(body(Array.from(bytes, b => Uint8Array.of(b))), G.reader, w.env);
      const turn = G.finish(st);
      ok('a real UTF-8 stream can finish on the last byte without a newline', turn.text === 'split →' && turn.completion === 'confirmed');
      let rejected = false;
      try { await w.W.read(body([bytes, Uint8Array.of(0xc3)]), G.reader, w.env); } catch (_) { rejected = true; }
      ok('an incomplete UTF-8 sequence cannot be accepted as a replacement character', rejected);
    }
    { const w = world(); await w.W.read(body([enc.encode('[call]')]), reader, w.env);
      ok('a call kept says so on the avatar', w.log.includes('state tool'), J(w.log)); }
    { const w = world(); let threw = '';
      try { await w.W.read(body(chunks, 1), reader, w.env); } catch (err) { threw = err.message; }
      ok('a stream cut short throws, and what had come is painted first', threw === 'cut' && w.els.aiLive.innerHTML === '<p>Hello </p>[tools]', J([threw, w.els.aiLive.innerHTML])); }
    { const w = world(), p = w.W.painter(w.els.aiLive, w.els.aiBody, () => 'one', w.env);
      p.schedule(); p.schedule();
      const queued = w.frames.length; w.frames[0](); const painted = w.els.aiLive.innerHTML;
      w.els.aiLive.innerHTML = ''; p.schedule(); const second = w.frames.length;
      ok('schedule() queues one frame at a time, which paints; a later one queues another', queued === 1 && painted === '<p>one</p>[tools]' && second === 2, J([queued, painted, second]));
      const n = world({ noLive: true }), q = n.W.painter(null, n.els.aiBody, () => 'x', n.env); let threw = '';
      try { q.schedule(); n.frames[0](); q.flush(); } catch (err) { threw = err.message; }
      ok('with no panel to paint into, nothing is painted and nothing throws', threw === '' && !n.log.some(x => /^stick/.test(x)), threw || J(n.log)); }
    /* A redraw mid-reply puts a new #aiLive in the page (an option tapped, a tool step): the one handed to the painter is
       gone from it, and painting that painted nothing until the reply ended (the owner's report, 15 December 2026). */
    { const w = world(), old = { innerHTML: '', isConnected: false }, p = w.W.painter(old, { id: 'gone' }, () => 'two', w.env);
      p.flush();
      ok('a reply\'s place drawn again under it is found again, and painted there, not in the one that was taken away',
         w.els.aiLive.innerHTML === '<p>two</p>[tools]' && old.innerHTML === '' && w.log.includes('stick aiBody'), J([w.els.aiLive.innerHTML, old.innerHTML, w.log]));
      const n = world({ noLive: true }), gone = { innerHTML: '', isConnected: false }, q = n.W.painter(gone, n.els.aiBody, () => 'x', n.env); let threw = '';
      try { q.flush(); } catch (err) { threw = err.message; }
      ok('and with another thread on screen, which has none, nothing is painted anywhere', threw === '' && gone.innerHTML === '' && !n.log.some(x => /^stick/.test(x)), threw || J([gone.innerHTML, n.log])); }
    { const w = world(), via = u => w.W.viaRelay({ url: u }, w.env);
      ok('a response is the relay\'s when it came from the Gemini relay or the Claude one, on this site',
         via('/api/apex/gemini/stream') && via('https://systole.example/api/apex/claude/v1/messages') && !via('https://generativelanguage.googleapis.com/v1beta/models')
         && !via('/api/apex/geminiX/stream') && !via('https://other.example/app/x') && w.W.viaRelay(null, w.env) === false); }
    { const w = world();
      w.W.relayAnswered({ ok: true, url: '/api/apex/gemini/stream' }, w.env); w.W.relayAnswered({ ok: true, url: '/api/apex/claude/v1/messages' }, w.env);
      w.W.relayAnswered({ ok: false, url: '/api/apex/gemini/x' }, w.env); w.W.relayAnswered({ ok: true, url: 'https://generativelanguage.googleapis.com/x' }, w.env); w.W.relayAnswered(null, w.env);
      ok('the relay\'s answer is remembered, for Claude under its own key; a refusal, another server or no response is not', J(w.store) === J({ 'relay.ok': '1', 'relay.ok.claude': '1' }), J(w.store));
      const known = (prov, store) => { const k = world({ AI: { provider: prov }, store }); return k.W.relayKnown(k.env); };
      ok('and read back for the provider in use', known('gemini', { 'relay.ok': '1' }) === true && known('claude', { 'relay.ok': '1' }) === false && known('claude', { 'relay.ok.claude': '1' }) === true && known('gemini', {}) === false);
      const b = world({ broken: true }); let threw = false;
      try { b.W.relayAnswered({ ok: true, url: '/api/apex/gemini/x' }, b.env); threw = b.W.relayKnown(b.env) !== false; } catch (_) { threw = true; }
      ok('storage that refuses costs the flag, not the turn', threw === false); }
    { const w = world();
      const said = await w.W.error({ status: 429, url: '/api/apex/gemini/x', json: async () => ({ error: { message: 'slow down' } }) }, 'gemini', w.env);
      const noBody = await w.W.error({ status: 500, url: 'https://x.example/', json: async () => { throw new Error('not json'); } }, 'claude', w.env);
      ok('a refusal is said by ProviderError, handed the body read (or none), the page\'s viaRelay and e, and the clock',
         said === 'said' && noBody === 'said' && J(w.log) === J([['message', 429, 'gemini', '{"error":{"message":"slow down"}}', true, '&lt;b>', 'number'], ['message', 500, 'claude', 'null', false, '&lt;b>', 'number']]), J(w.log)); }
    { const w = world();
      w.c.ProviderError = require('../src/core/providererror.js').ProviderError;
      async function refused(status, message) {
        w.c.fetch = async () => ({ ok: false, status, json: async () => {
          if (!message) throw new Error('not JSON');
          return { error: { message } };
        } });
        try { await w.C.request(() => {}, 'stream', 'model', {}); }
        catch (err) { return err.message; }
        return '';
      }
      ok('Claude gives the site reset time', /midnight UTC/.test(await refused(429, 'Daily study request limit reached. Resets at midnight UTC.')));
      /* The Worker no longer says "Daily quota unavailable." (#709 names the variable instead), so the outage is asked in its words. */
      ok('Claude identifies a site quota outage', /site owner/.test(await refused(503, 'APEX_OWNER_EMAIL is set but no APEX_DB database is bound, so study requests cannot be counted. Bind a D1 database as APEX_DB, or remove APEX_OWNER_EMAIL.')));
      /* #709: a refusal that is not the site's own is said with the relay's own words and the generic guidance after them (the
         panel escapes it: apexpanel.js writes an err message through e()). This held that unknown words were NOT shown. */
      const unknown = await refused(503, 'private detail');
      ok('Claude keeps generic guidance for unreadable errors, and says the words of an unknown one before it',
         /Wait before/.test(await refused(429)) && /private detail/.test(unknown) && /Check the site connection/.test(unknown), unknown);
    }
    { const w = world(), asked = [];
      const adapter = { systemBlocks: (p, c) => ['blocks', p, c], reader: 'READER',
        request: async (check, op, model, req, signal) => { asked.push({ check: check('r'), op, model, sys: req.system, tools: req.tools, max: req.max_tokens, n: req.messages.length, signal }); return { ok: true, status: 200 }; } };
      const env = { APEX_SHARING: () => ({ guard: () => () => {} }), cur: () => ({ models: { small: 'claude-haiku-x', tutor: 'claude-sonnet-x', deep: 'claude-opus-x' } }), aiAbort: () => ({ signal: 'SIG' }), loadClaude: async () => adapter,
        apexMessages: async (wire, q) => wire.concat([{ role: 'user', content: 'Explain preload' }]), APEX_ASK: () => ({ why: 'WHY' }), apexHosted: () => true,
        checkClaudeSession: r => 'checked ' + r, apexInstruction: (q, x, o, f) => f('PREFIX' + (o ? ' explain' : ''), 'CTX ' + q + x), TOOLS: () => ['T'],
        relayAnswered: r => asked.push('relayed ' + r.status), readApexStream: async (r, rd) => { asked.push('read ' + rd); return { finish: () => ({ text: 'Done.', outcome: 'answer' }) }; } };
      const out = await w.C.turn('q1', [], '+x', false, env);
      ok('a Claude turn asks the tier\'s model with the instruction as cache blocks, the tools, and the turn\'s signal, then reads the stream',
         J(out) === J({ text: 'Done.', outcome: 'answer', provider: 'claude' }) && asked[0].model === 'claude-sonnet-x' && asked[0].op === 'stream' && asked[0].check === 'checked r'
         && J(asked[0].sys) === J(['blocks', 'PREFIX', 'CTX q1+x']) && J(asked[0].tools) === J(['T']) && asked[0].max === 2000 && asked[0].signal === 'SIG' && J(asked.slice(1)) === J(['relayed 200', 'read READER']), J([out, asked]));
      asked.length = 0; await w.C.turn('q1', [], '', true, env);
      ok('explain-only sends no tools', asked[0].tools === undefined && /explain/.test(asked[0].sys[1]), J(asked[0]));
      let refused = ''; try { await w.C.turn('q1', [], '', false, Object.assign({}, env, { apexHosted: () => false })); } catch (err) { refused = err.message; }
      ok('without the relay, nothing is asked: the fellow is told to connect Claude', refused === 'Connect Claude in Apex settings first.', refused); }

    /* The page's side: the one-line names, and the env read from the page and run. */
    const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
    const cnt = t => page.split(t).length - 1;
    const LINES = ['function oneTurn(q,wire,extra,explainOnly=false){ return ApexWire.turn(q,wire,extra,explainOnly,APEX_WIRE_ENV); }',
      'async function oneTurnClaude(q,wire,extra,explainOnly){ return ApexClaude.turn(q,wire,extra,explainOnly,APEX_WIRE_ENV); }',
      'async function readApexStream(r,reader){ return ApexWire.read(r,reader,APEX_WIRE_ENV); }',
      'function makeStreamPainter(live,body,getText){ return ApexWire.painter(live,body,getText,APEX_WIRE_ENV); }',
      'function viaRelay(r){ return ApexWire.viaRelay(r,APEX_WIRE_ENV); }', 'function relayAnswered(r){ ApexWire.relayAnswered(r,APEX_WIRE_ENV); }',
      'function relayKnown(){ return ApexWire.relayKnown(APEX_WIRE_ENV); }', 'async function apiError(r,provider){ return ApexWire.error(r,provider,APEX_WIRE_ENV); }',
      'function refFiguresForHits(hits,cap){ return RefAssets.figuresForHits(hits,cap,APEX_WIRE_ENV); }', 'function refImagesForHits(hits){ return RefAssets.imagesForHits(hits,APEX_WIRE_ENV); }'];
    ok('the page keeps the ten as one line each into the module', LINES.every(l => cnt(l) === 1), LINES.filter(l => cnt(l) !== 1).join(' | '));
    const envText = (page.match(/const APEX_WIRE_ENV=\{[\s\S]*?\};\n/) || [''])[0];
    ok('APEX_WIRE_ENV is made once, above the boot, which draws an open panel', cnt('const APEX_WIRE_ENV={') === 1 && page.indexOf('const APEX_WIRE_ENV={') < page.indexOf('(function boot(){'));
    /* Each module's 7p part, to where its 7q part begins (src/core/apexwire.js's switchProvider and ready, handed APEX_CHAT_ENV). */
    const part = (t, mark) => { const from = t.slice(t.indexOf(mark)), to = from.indexOf('/* Moved from the page in E1, part 7q'); return blankComments(to > 0 ? from.slice(0, to) : from); };
    const RA = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'refassets.js'), 'utf8');
    const MARK = '/* Moved from the page in E1, part 7p';
    const asked = [...new Set([part(WSRC, MARK), part(CSRC, MARK), part(RA, MARK)].flatMap(t => [...t.matchAll(/\benv\.(\w+)/g)].map(m => m[1])))].sort();
    const given = [...new Set([...envText.matchAll(/[{,]\s*(\w+)\s*:/g)].map(m => m[1]))].sort();
    ok('every part the three modules\' 7p parts ask of env, APEX_WIRE_ENV gives, and nothing more', asked.length > 20 && J(asked) === J(given),
       J(asked.filter(k => !given.includes(k))) + ' / ' + J(given.filter(k => !asked.includes(k))));
    /* How many arguments the page's own function takes: each arrow passes on that many, no fewer. */
    /* apexPulse(n) takes a count the moved body never gave it: the stream's words() pulses once, as it did in the page. */
    const arity = n => { if (n === 'apexPulse') return 0; const m = page.match(new RegExp('\\bfunction ' + n + '\\(([^)]*)\\)')) || page.match(new RegExp('\\b' + n + '=\\(([^)]*)\\)=>'));
      return m ? (m[1].trim() ? m[1].split(',').length : 0) : (n === 'e' ? 1 : -1); };
    const pc = { calls: [] }; vm.createContext(pc);
    const fns = given.filter(k => /^[a-z]/.test(k) && k !== 'aiAbort');
    const vals = given.filter(k => !fns.includes(k));
    const ran = (() => { try {
      vm.runInContext(fns.map(n => `function ${n}(){ calls.push('${n} ' + JSON.stringify([].slice.call(arguments))); return '${n}'; }`).join('\n') + '\n'
        + vals.map(v => `var ${v}='${v}';`).join('\n') + '\n' + envText.replace(/^const /, 'var '), pc);
      const E = pc.APEX_WIRE_ENV;
      return J([vals.every(v => E[v]() === v), fns.every(n => E[n]('a', 'b', 'c', 'd') === n), pc.calls.length === fns.length,
        pc.calls.every(cl => { const [n, args] = [cl.split(' ')[0], JSON.parse(cl.slice(cl.indexOf(' ') + 1))]; return args.length === arity(n) && args.every((x, i) => x === 'abcd'[i]); })]);
    } catch (err) { return 'THREW ' + err.message; } })();
    ok('APEX_WIRE_ENV, read from the page and run, hands the page\'s names and reaches each page function with every argument it is given',
       ran === J([true, true, true, true]), ran);
    head('moved from the page in E1, part 7q: another provider chosen, and whether a model can be called');
    { const mk = (over = {}) => { const log = [], title = over.title || null;
        const c = { document: { querySelector: sel => (sel === '#ai .ai-title' && title ? { textContent: title } : null) }, TextDecoder, URL };
        c.window = c; vm.createContext(c); vm.runInContext(WSRC, c);
        const AI = { provider: 'gemini' };
        const env = { APEX_SHARING: () => ({ revoke() {} }), AI: () => AI, aiAbort: () => (over.noTurn ? null : { abort: () => log.push('abort') }), AI_CFG: () => 'cfg', saveJSON: (k, v) => log.push('save ' + k + ' ' + v.provider),
          aiSettings: () => log.push('settings'), buildAI: () => log.push('buildAI'), cur: () => ({ key: over.key || '' }), apexHosted: () => !!over.hosted };
        return { W: c.ApexWire, env, log, AI }; };
      const a = mk(); a.W.switchProvider('claude', a.env);
      ok('another provider: the reply on its way stopped, the choice saved, the panel drawn again', a.AI.provider === 'claude' && J(a.log) === J(['abort', 'save cfg claude', 'buildAI']), J(a.log));
      const b = mk({ title: 'Tutor settings', noTurn: true }); b.W.switchProvider('claude', b.env);
      ok('from the tutor\'s settings, the settings drawn again; with nothing on its way, nothing stopped', J(b.log) === J(['save cfg claude', 'settings']), J(b.log));
      const same = mk(); same.W.switchProvider('gemini', same.env);
      ok('the provider already in use: nothing at all', same.log.length === 0, J(same.log));
      ok('a model can be called with a key typed, or through the hosted relay, and not otherwise',
         mk({ key: 'k' }).W.ready(mk({ key: 'k' }).env) === true && mk({ hosted: true }).W.ready(mk({ hosted: true }).env) === true && mk().W.ready(mk().env) === false);
      ok('the page keeps both as one line', cnt('function switchProvider(p){ ApexWire.switchProvider(p,APEX_CHAT_ENV); }') === 1 && cnt('const apexReady=()=>ApexWire.ready(APEX_CHAT_ENV);') === 1); }
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  })().catch(err => { console.log('  FAIL  the 7p checks threw before the tally  → ' + err.message); process.exit(1); });
}
