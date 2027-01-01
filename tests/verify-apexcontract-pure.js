#!/usr/bin/env node
/*
 * The shape a tutoring request and its reply share, whichever tutor answers — src/core/apexcontract.js.
 *
 *   node tests/verify-apexcontract-pure.js
 *
 * Pure Node, over invented threads, notes and citations. Every expected value is written out here.
 *
 * What is measured:
 *   - nothing at all is a context, with nothing shared and no provider; absent parts get their defaults, and given ones keep theirs;
 *   - a role, mode, provider, route, version or field that is not known is refused, at its path, and the error never quotes it;
 *   - what is too long or too many is refused, on both sides of each bound tried, and never cut;
 *   - a source keeps every field it came with, and one that is torn, or carries a passage, is refused;
 *   - a cloud provider is given only what was allowed, never the textbook, and never a message from another connection;
 *   - the shapes the app writes today (ApexWire, ApexTurn, ApexSharing, Memory, ApexLocal) are the shapes accepted here.
 *   - beside a request: the page's own turn, run over invented state for both providers, both modes and an explanation. What
 *     outbound() hands over is what the captured request carries; the address, headers and body are the same characters with the
 *     context built and without it; a torn or missing part costs the context and not the turn; and nothing more is stored or logged.
 * The last is over code cut from app/systole.html, with the network a recorder. It does not measure a browser or a provider, nor
 * the later requests of a turn that uses tools beyond their being unchanged.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { isDeepStrictEqual } = require('util');
const C = require('../src/core/apexcontract.js').ApexContract;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const same = isDeepStrictEqual;                       // every field and value, in any order of fields; an undefined one counts
const safely = (fn, otherwise) => { try { return fn(); } catch (_) { return otherwise; } };
const THREW = { ok: 'THREW', errors: [{ path: 'THREW', code: 'THREW' }], value: null, context: null, classes: ['THREW'], withheld: ['THREW'] };
const V = x => safely(() => C.validate(x), THREW);
const O = x => safely(() => C.outbound(x), THREW);
const R = x => safely(() => C.validateResponse(x), THREW);
const said = r => r.errors.map(e => e.path + ':' + e.code).join(' ');
/* Refused for this reason, at this place, and for no other, with nothing handed back. */
const refused = (r, want) => r.ok === false && r.value === null && said(r) === want;
const freeze = v => { if (v && typeof v === 'object') { Object.freeze(v); Object.keys(v).forEach(k => freeze(v[k])); } return v; };
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));

const GEMINI = { provider: 'gemini', route: 'direct', grounded: false };
const user = (content, from) => Object.assign({ role: 'user', content }, from ? { apexOrigin: from } : {});
const reply = (content, from) => Object.assign({ role: 'assistant', content }, from ? { apexOrigin: from } : {});
const NOTE = { kind: 'r', id: 'n1', label: 'Invented valve note', publication: 'Invented Atlas 2020', attribution: 'a1b2c3', passage: 'Pz9 · lines 2–4 · chars 11–90', clipped: true };
const ITEM = { kind: 'q', id: 'ZZ_7', label: 'Invented chapter · 7', clipped: false };
const BOOK = { kind: 'b', ref: 1, source: 'Invented Textbook', chapter: '12', section: 'An invented section', page: 530, page_label: '530.e3',
  page_end: '531', content_type: 'figure', figure_id: '12.3', table_id: null, verification: 'machine_corroborated' };
const LEARNER = { examDaysLeft: 40, memories: [{ kind: 'gap', text: 'Mixes up two invented signs.', said: false }] };
const PERFORMANCE = { answered: 20, correct: 15, due: 3, weakChapters: [{ ch: 'Invented chapter', pct: 40, correct: 4, total: 10 }], standing: ['An invented line.'] };
const ALL = { external: true, classes: ['chat', 'media', 'tools', 'summary'], learner: true, performance: true };
const full = over => Object.assign({ version: 1, mode: 'tutor', grounded: false, conversation: { id: 'ZZ_7', messages: [user('Why?', GEMINI), reply('Because.', GEMINI), user('And then?', GEMINI)] },
  learner: LEARNER, performance: PERFORMANCE, evidence: [NOTE, ITEM, BOOK], provider: { id: 'gemini', route: 'direct' }, sharing: ALL }, over || {});
const EMPTY = { version: 1, mode: 'tutor', grounded: false, conversation: { id: null, messages: [] }, learner: null, performance: null, evidence: [],
  provider: null, sharing: { external: false, classes: [], learner: false, performance: false } };

head('no context is a context, as a caller of today has none');
{
  ok('nothing, null and an empty object are each valid, and are the same empty context', [undefined, null, {}].every(x => { const r = V(x); return r.ok === true && same(r.value, EMPTY); }));
  ok('every part given as null is the empty context too', same(V({ version: null, mode: null, grounded: null, conversation: null, learner: null, performance: null, evidence: null, provider: null, sharing: null }).value, EMPTY));
  ok('and it shares nothing: no class, and nothing withheld because nothing was there', same(O(undefined), { ok: true, errors: [], context: EMPTY, classes: [], withheld: [] }));
}

head('a whole context comes back whole');
{
  const given = freeze(full()), r = V(given);
  const want = Object.assign({}, full(), { provider: { id: 'gemini', route: 'direct', capabilities: { history: true, tools: true, images: true, streaming: true } } });
  ok('each field given is the field returned, and the provider gains what it can do', r.ok === true && same(r.value, want), said(r));
  const copy = V(full());
  ok('it is a copy: changing the result does not change what was given', (() => {
    const src = full({ conversation: { id: 'x', messages: [user('first')] }, evidence: [Object.assign({}, NOTE)] }), v = V(src).value;
    if (!v) return false;
    v.conversation.messages[0].content = 'changed'; v.evidence[0].label = 'changed'; v.sharing.classes.push('changed');
    return src.conversation.messages[0].content === 'first' && src.evidence[0].label === NOTE.label && ALL.classes.length === 4;
  })());
  ok('reading a result again gives the same result', copy.ok === true && same(V(copy.value).value, copy.value));
  ok('an object from another page is read as one from this', V(vm.runInNewContext('({ conversation: { messages: [{ role: "user", content: "hi" }] } })')).ok === true);
}

head('optional parts may be left out one at a time');
{
  const bare = V({ conversation: { messages: [user('Hello')] }, learner: {}, performance: {}, evidence: [{ kind: 'r', id: 'n', label: 'l' }], provider: { id: 'claude', route: 'hosted' }, sharing: {} });
  ok('a thread with no id, a learner and a record with nothing in them, a source with only its name', bare.ok === true, said(bare));
  ok('what was not given is absent, never zero or empty', !!bare.value && same(bare.value.learner, {}) && same(bare.value.performance, {}) && same(bare.value.evidence[0], { kind: 'r', id: 'n', label: 'l' }) && bare.value.conversation.id === null);
  ok('sharing not said is sharing refused', !!bare.value && same(bare.value.sharing, EMPTY.sharing));
}

head('messages');
{
  const talk = messages => V({ conversation: { messages } });
  ok('system, tool, a capital and a role with a space are refused at the message', ['system', 'tool', 'User', 'user ', 'constructor', 7].every(role =>
    refused(talk([user('a'), { role, content: 'b' }]), 'conversation.messages[1].role:unknown_role')));
  ok('a message with no role, or no words, is refused', refused(talk([{ content: 'a' }]), 'conversation.messages[0].role:missing') &&
    refused(talk([{ role: 'user' }]), 'conversation.messages[0].content:missing') && refused(talk([user('  ')]), 'conversation.messages[0].content:empty'));
  ok('content that is not text is refused, so no figure rides in one', refused(talk([user([{ type: 'image' }])]), 'conversation.messages[0].content:not_text'));
  ok('a thread that opens on a reply is refused, as a provider would', refused(talk([reply('a'), user('b')]), 'conversation.messages:opens_on_reply'));
  ok('a connection that does not exist is refused on a message too', refused(talk([user('a', { provider: 'claude', route: 'direct', grounded: false })]), 'conversation.messages[0].apexOrigin.route:unknown_route'));
}

head('what is not a context');
{
  ok('text, a number, a list, a date and a map are not one', ['x', 7, [], new Date(0), new Map([['mode', 'x']])].every(x => refused(V(x), ':not_object')));
  ok('nor is a part that is not an object, or a list that is not one', refused(V({ learner: 'x' }), 'learner:not_object') && refused(V({ evidence: {} }), 'evidence:not_list'));
  const secret = 'PRIVATE-WORDS';
  const hidden = [{ [secret]: 1 }, { mode: secret }, { evidence: [Object.assign({ [secret]: 1 }, NOTE)] }, { conversation: { messages: [{ role: secret, content: 7 }] } }].map(V);
  ok('a field nobody named is refused where it lies, and so is one called __proto__', refused(hidden[0], ':unknown_field') && refused(hidden[2], 'evidence[0]:unknown_field') && refused(V(JSON.parse('{"__proto__":{}}')), ':unknown_field'));
  ok('an error never repeats what was sent, neither a value nor a field\'s name', hidden.every(r => r.ok === false && r.errors.length > 0 && JSON.stringify(r).indexOf(secret) < 0));
  ok('an input that throws when it is read is refused, and does not throw', refused(V({ get mode() { throw new Error('torn'); } }), ':unreadable'));
  ok('another version is refused and read no further; its number as text is not the number', refused(V({ version: 2, mode: 'x' }), 'version:unsupported_version') && refused(V({ version: '1' }), 'version:unsupported_version'));
  ok('every fault is reported, not only the first', said(V({ mode: 'x', grounded: 1, provider: { id: 'x' } })) === 'grounded:not_boolean mode:unknown_mode provider.id:unknown_provider');
}

head('too long is refused, not cut');
{
  const L = C.LIMITS, at = n => 'a'.repeat(n);
  const talk = messages => V({ conversation: { messages } });
  ok('sixteen messages are carried, seventeen refused', talk(many(16, () => user('a'))).ok === true && refused(talk(many(17, () => user('a'))), 'conversation.messages:too_many'));
  const longest = talk([user(at(24000))]);
  ok('a message of 24,000 characters is carried whole, one more is refused', !!longest.value && longest.value.conversation.messages[0].content.length === 24000 && refused(talk([user(at(24001))]), 'conversation.messages[0].content:too_long'));
  const words = n => many(16, () => user(at(n)));
  ok('parts that each fit are refused when the whole does not', talk(words(12000)).ok === true && refused(talk(words(12500)), ':too_large'));
  ok('eighty memories and forty sources are carried, one more of either refused', V({ learner: { memories: many(80, () => LEARNER.memories[0]) } }).ok === true && refused(V({ learner: { memories: many(81, () => LEARNER.memories[0]) } }), 'learner.memories:too_many') &&
    V({ evidence: many(40, () => NOTE) }).ok === true && refused(V({ evidence: many(41, () => NOTE) }), 'evidence:too_many'));
  ok('a list of a million is refused by its length, before an item is read', (() => {
    let read = 0; const list = new Proxy(new Array(1e6), { get: (t, k) => { if (/^\d+$/.test(String(k))) read++; return t[k]; } });
    return refused(V({ evidence: list }), 'evidence:too_many') && read === 0;
  })());
  ok('the bounds are fixed: nothing on the page can raise one', Object.isFrozen(L) && Object.isFrozen(C.PROVIDERS) && Object.isFrozen(C.PROVIDERS.local) && Object.isFrozen(C.PROVIDERS.local.capabilities) && Object.isFrozen(C.MODES));
}

head('learner and performance');
{
  ok('days to the exam: 0 and 730 are, -1, 731 and a half are not', [0, 730].every(n => V({ learner: { examDaysLeft: n } }).ok === true) &&
    [-1, 731].every(n => refused(V({ learner: { examDaysLeft: n } }), 'learner.examDaysLeft:out_of_range')) && refused(V({ learner: { examDaysLeft: 1.5 } }), 'learner.examDaysLeft:not_whole'));
  const mem = m => V({ learner: { memories: [m] } });
  ok('a memory that does not say whose words it is is refused, not taken as theirs', refused(mem({ kind: 'fact', text: 'x' }), 'learner.memories[0].said:missing'));
  ok('a kind of memory nobody writes is refused', refused(mem({ kind: 'secret', text: 'x', said: true }), 'learner.memories[0].kind:unknown_kind'));
  ok('more right than answered is refused, and so is right with no answers given', [{ answered: 3, correct: 4 }, { correct: 1 }].every(p => refused(V({ performance: p }), 'performance.correct:more_than_answered')) && V({ performance: { answered: 3, correct: 3 } }).ok === true);
  ok('a share that is NaN or over 100 is refused', refused(V({ performance: { weakChapters: [{ ch: 'A', pct: NaN, correct: 0, total: 1 }] } }), 'performance.weakChapters[0].pct:not_whole') &&
    refused(V({ performance: { weakChapters: [{ ch: 'A', pct: 101, correct: 1, total: 1 }] } }), 'performance.weakChapters[0].pct:out_of_range'));
}

head('a source keeps what it came with');
{
  const kept = s => { const r = V({ evidence: [s] }); return !!r.value && same(r.value.evidence[0], s); };
  ok('a note: its publication, fingerprint, passage label and whether it was clipped', kept(NOTE));
  ok('a question of the bank', kept(ITEM));
  ok('a citation of the textbook: edition, chapter, section, printed page, last page, figure and who read the page', kept(BOOK));
  ok('a null the server writes stays null, and a field an older server left out stays out', kept(Object.assign({}, BOOK, { page_end: null, verification: null })) &&
    kept({ kind: 'b', ref: 2, source: 'S', chapter: '1', section: 'T', page: 4, content_type: 'text' }));
  ok('a note that names no publication keeps the empty name beside its fingerprint', kept(Object.assign({}, NOTE, { publication: '' })));
  const metadata = R({ provider: 'local', route: 'local', mode: 'tutor', grounded: false, status: 'answer', evidence: [NOTE, BOOK], cited: [2] });
  ok('and they are the same after a reply', !!metadata.value && same(metadata.value.evidence, [NOTE, BOOK]) && same(metadata.value.cited, [2]));
}

head('a torn source is refused');
{
  const bad = (base, over, want) => refused(V({ evidence: [Object.assign({}, base, over)] }), want);
  ok('a kind that is not known, or not there', bad(NOTE, { kind: 'z' }, 'evidence[0].kind:unknown_kind') && refused(V({ evidence: [{ id: 'n', label: 'l' }] }), 'evidence[0].kind:missing'));
  ok('something that is not a source at all', refused(V({ evidence: ['n1'] }), 'evidence[0]:not_object') && refused(V({ evidence: [null] }), 'evidence[0]:not_object'));
  ok('a source with no id, or no name', bad(NOTE, { id: '' }, 'evidence[0].id:empty') && bad(ITEM, { label: undefined }, 'evidence[0].label:missing'));
  ok('a passage\'s own words, under any name, on any kind', ['text', 'body', 'excerpt', 'evidence'].every(k => [NOTE, ITEM, BOOK].every(s => bad(s, { [k]: 'words of the book' }, 'evidence[0]:unknown_field'))));
  ok('a publication without its fingerprint, or the fingerprint alone', bad(NOTE, { attribution: undefined }, 'evidence[0]:half_attribution') && bad(NOTE, { publication: undefined }, 'evidence[0]:half_attribution'));
  ok('a passage label longer than the app writes', bad(NOTE, { passage: 'a'.repeat(81) }, 'evidence[0].passage:too_long') && V({ evidence: [Object.assign({}, NOTE, { passage: 'a'.repeat(80) })] }).ok === true);
  ok('a citation with no edition, chapter, section or page', ['source', 'chapter', 'section', 'page'].every(k => bad(Object.assign({}, BOOK, { page_label: null, page_end: null }), { [k]: undefined }, 'evidence[0].' + k + ':missing')));
  ok('page 0', bad(BOOK, { page: 0, page_label: null, page_end: null }, 'evidence[0].page:out_of_range'));
  ok('a page label that is another page\'s', ['53', '5300', '531', '530.e0', '530x'].every(x => bad(BOOK, { page_label: x }, 'evidence[0].page_label:wrong_page')));
  ok('a last page before the first, or the same', ['529', '530.e3', 'x'].every(x => bad(BOOK, { page_end: x }, 'evidence[0].page_end:wrong_page')));
  /* From one printed or electronic page to another: 530, 530.e1, 530.e2, 531. A start of null is a citation with no label, on page 530. */
  const range = (page_label, page_end) => V({ evidence: [Object.assign({}, BOOK, { page_label, page_end })] });
  [['530.e3', '530.e2', false], ['530.e3', '530', false], ['530.e3', '530.e4', true], ['530', '530.e1', true], ['530', '529', false],
    ['530', '531', true], ['530', '530', false], ['530.e3', '531', true], ['530.e3', '529.e4', false], ['530.e9', '530.e10', true], ['530.e10', '530.e9', false],
    [null, '530.e1', true], [null, '531', true], [null, '530', false]].forEach(([from, to, fits]) => {
    const r = range(from, to);
    ok('pages ' + (from || '530 (no label)') + ' to ' + to + ': ' + (fits ? 'taken, both as given' : 'refused at the last page'),
      fits ? r.ok === true && r.value.evidence[0].page_label === from && r.value.evidence[0].page_end === to : refused(r, 'evidence[0].page_end:wrong_page'), said(r));
  });
  ok('a last page that is not a page label is refused, not read as the nearest one', ['530.e', '530.e0', '530.e04', '530.E4', '530.4', '530.e1000', '531.e1.e2', ' 531', '0531', '531-532', '', 531].every(x => refused(range('530.e3', x), 'evidence[0].page_end:wrong_page')));
  ok('nor is a first page, and the last page is then not blamed for it', ['530.e', '530.e0', '530.e04', '530.E3', '530.3', '530.e1000', '', 530].every(x => refused(range(x, '531'), 'evidence[0].page_label:wrong_page')));
  ok('a table\'s name on a figure', bad(BOOK, { table_id: '12.1' }, 'evidence[0].table_id:wrong_content_type'));
  ok('a page confirmed by nobody known', bad(BOOK, { verification: 'confirmed' }, 'evidence[0].verification:unknown_verification'));
  ok('two citations under one number', refused(V({ evidence: [BOOK, NOTE, BOOK] }), 'evidence[2].ref:duplicate_ref'));
  ok('a question of the bank in grounded mode, whose key grounded mode withholds', refused(V({ grounded: true, evidence: [NOTE, ITEM] }), 'evidence[1]:not_grounded') && V({ grounded: true, evidence: [NOTE] }).ok === true);
}

head('teaching modes');
{
  ok('the four modes are kept as asked', same(C.MODES, ['tutor', 'explain', 'socratic', 'quiz']) && C.MODES.every(m => (V({ mode: m }).value || {}).mode === m));
  ok('any other is refused, never read as tutor', ['', 'Tutor', 'exam', 'toString', 0, ['tutor']].every(m => refused(V({ mode: m }), 'mode:unknown_mode')));
  ok('explain runs no tool, and tutor may', same(O(full({ mode: 'explain' })).classes, ['chat', 'media', 'summary']) && same(O(full()).classes, ['chat', 'media', 'tools', 'summary']));
}

head('providers and what they can do');
{
  const p = provider => V({ provider });
  ok('a provider or a route that is not known is refused', refused(p({ id: 'other', route: 'direct' }), 'provider.id:unknown_provider') && refused(p({ id: 'constructor', route: 'direct' }), 'provider.id:unknown_provider') &&
    refused(p({ id: 'claude', route: 'direct' }), 'provider.route:unknown_route') && refused(p({ id: 'local', route: 'hosted' }), 'provider.route:unknown_route') && refused(p({ id: 'gemini' }), 'provider.route:missing'));
  ok('a capability can be turned off', same((p({ id: 'gemini', route: 'hosted', capabilities: { images: false } }).value || { provider: {} }).provider.capabilities, { history: true, tools: true, images: false, streaming: true }) &&
    same(O(full({ provider: { id: 'gemini', route: 'direct', capabilities: { images: false, tools: false } } })).classes, ['chat', 'summary']));
  ok('and never turned on: the local tutor has no tools because a context says so', refused(p({ id: 'local', route: 'local', capabilities: { tools: true } }), 'provider.capabilities.tools:not_supported'));
  ok('a provider cannot call itself private', refused(p({ id: 'gemini', route: 'direct', external: false }), 'provider:unknown_field') && refused(p({ id: 'gemini', route: 'direct', capabilities: { external: false } }), 'provider.capabilities:unknown_field'));
}

head('what a cloud provider may be given');
{
  const given = (sharing, over) => O(full(Object.assign({ sharing }, over)));
  const left = r => r.context ? [r.context.conversation.id, r.context.conversation.messages.length, !!r.context.learner, !!r.context.performance, r.context.evidence.map(e => e.kind).join('')].join() : 'none';
  const why = r => r.withheld.map(w => w.section + ':' + w.reason).join(' ');
  const all = given(ALL);
  ok('with everything allowed: all of it but the textbook', left(all) === 'ZZ_7,3,true,true,rq' && why(all) === 'evidence:private_source', left(all) + ' | ' + why(all));
  const nothing = 'conversation:not_shared learner:not_shared performance:not_shared evidence:private_source evidence:not_shared';
  [['nothing said about sharing', undefined], ['every class, but not external', Object.assign({}, ALL, { external: false })], ['external, but no class', Object.assign({}, ALL, { classes: [] })],
    ['every class but chat', Object.assign({}, ALL, { classes: ['media', 'tools', 'summary'] })]].forEach(([name, s]) => {
    const r = given(s);
    ok(name + ': nothing goes', left(r) === ',0,false,false,' && why(r) === nothing, left(r) + ' | ' + why(r));
  });
  ok('and no class is allowed unless sharing outside is', same(given(Object.assign({}, ALL, { external: false })).classes, []) && same(given({ external: true, classes: ['chat'] }).classes, ['chat']));
  const chat = given({ external: true, classes: ['chat'] });
  ok('chat alone does not carry the learner or their record', left(chat) === 'ZZ_7,3,false,false,rq' && why(chat) === 'learner:not_shared performance:not_shared evidence:private_source', left(chat));
  ok('each of those goes on its own word', left(given({ external: true, classes: ['chat'], learner: true })) === 'ZZ_7,3,true,false,rq' && left(given({ external: true, classes: ['chat'], performance: true })) === 'ZZ_7,3,false,true,rq');
  ok('the textbook goes to neither cloud provider, by any route', [['gemini', 'direct'], ['gemini', 'hosted'], ['claude', 'hosted']].every(([id, route]) => { const r = given(ALL, { provider: { id, route } }); return r.ok === true && r.context.evidence.length === 2 && JSON.stringify(r).indexOf('Invented Textbook') < 0; }));
  const unnamed = given(ALL, { provider: null });
  ok('with no provider named, nothing goes', left(unnamed) === ',0,false,false,' && same(unnamed.classes, []) && why(unnamed) === 'conversation:no_provider learner:no_provider performance:no_provider evidence:private_source evidence:no_provider', why(unnamed));
  ok('a permission that is not one is refused, and nothing is handed over', (() => { const r = given({ external: 'yes', classes: ['everything'] }); return r.ok === false && r.context === null && same(r.classes, []) && said(r) === 'sharing.external:not_boolean sharing.classes[0]:unknown_class'; })());
  ok('what may go is a context itself', V(all.context).ok === true && V(chat.context).ok === true);

  const LOCAL = { provider: 'local', route: 'local', grounded: false };
  const talk = (messages, over) => O(full(Object.assign({ conversation: { messages } }, over)));
  const texts = r => r.context ? r.context.conversation.messages.map(m => m.content).join() : 'none';
  const mixed = talk([user('a', LOCAL), reply('from the book', LOCAL), user('b', GEMINI), reply('c', GEMINI), user('d')]);
  ok('an answer from the owner\'s computer is not sent on to Gemini, and nor is a message that does not say where it was said', texts(mixed) === 'b,c' && why(mixed).indexOf('conversation:other_connection') === 0, texts(mixed));
  ok('the same provider by another route, or in the other mode, is another connection', [{ provider: 'gemini', route: 'hosted', grounded: false }, { provider: 'claude', route: 'hosted', grounded: false }, { provider: 'gemini', route: 'direct', grounded: true }].every(o => texts(talk([user('a', o), user('b', GEMINI)])) === 'b'));
  ok('what is left still opens on a question', texts(talk([user('a', LOCAL), reply('b', GEMINI), user('c', GEMINI)])) === 'c');
}

head('what the owner\'s own computer may be given');
{
  const local = over => O(full(Object.assign({ provider: { id: 'local', route: 'local' }, sharing: undefined }, over)));
  const r = local();
  ok('the learner, their record and every source, with no permission to share outside', !!r.context && !!r.context.learner && !!r.context.performance && r.context.evidence.length === 3);
  ok('but only the last question, since it answers each alone, and the rest is said to be withheld', !!r.context && same(r.context.conversation.messages.map(m => m.content), ['And then?']) && same(r.withheld, [{ section: 'conversation', reason: 'no_history' }]));
  ok('no tool and no picture', same(r.classes, ['chat', 'summary']));
}

head('what is known of a reply');
{
  const base = { provider: 'gemini', route: 'direct', mode: 'tutor', grounded: false, status: 'answer' };
  const a = over => R(Object.assign({}, base, over));
  ok('the least of one, with its defaults', same(a().value, Object.assign({ version: 1 }, base, { withheld: null, reused: false, evidence: [], cited: [] })), said(a()));
  ok('nothing at all is not a reply', refused(R(undefined), ':not_object'));
  ok('one that does not say who answered, how it ended or in which mode is refused', ['provider', 'mode', 'grounded', 'status'].every(k => refused(a({ [k]: undefined }), k + ':missing')));
  ok('an ending that is not one is refused: a tool call is a step, not a reply', refused(a({ status: 'tool_calls' }), 'status:unknown_status'));
  ok('a citation of a source that is not there is refused', refused(a({ evidence: [NOTE], cited: [2] }), 'cited[0]:out_of_range') && refused(a({ evidence: [NOTE], cited: [0] }), 'cited[0]:out_of_range') && refused(a({ cited: [1] }), 'cited[0]:out_of_range') && a({ evidence: [NOTE], cited: [1] }).ok === true);
  ok('and one source cited twice', refused(a({ evidence: [NOTE, ITEM], cited: [1, 1] }), 'cited:duplicate_ref'));
  const none = over => a(Object.assign({ provider: 'local', route: 'local', status: 'insufficient_evidence', withheld: 'failed_check' }, over));
  ok('an answer withheld says why, and cites nothing', none().ok === true && none().value.withheld === 'failed_check' && refused(none({ evidence: [BOOK], cited: [1] }), 'cited:contradicts_status'));
  ok('an answer given was not withheld', refused(a({ withheld: 'no_evidence' }), 'withheld:contradicts_status'));
  ok('a cloud reply that names the textbook is refused: it was never given it', refused(a({ evidence: [BOOK] }), 'evidence:private_source'));
  ok('the reply\'s words have no place in it', refused(a({ text: 'words' }), ':unknown_field'));
}

head('the shapes the app writes today are these');
(async () => {
  const { ApexWire } = require('../src/core/apexwire.js');
  const { ApexSharing } = require('../src/core/apexsharing.js');
  const { ApexTurn } = require('../src/core/apexturn.js');
  const { Memory } = require('../src/core/memory.js');
  const { ApexLocal } = require('../tools/apex_local.js');

  const wire = ApexWire.wire(many(40, i => i % 2 ? reply('r' + i) : user('u' + i)));
  ok('a long thread as ApexWire cuts it is a conversation', wire.length === 16 && V({ conversation: { messages: wire } }).ok === true, wire.length + ' messages');
  ok('and sixteen is ApexWire\'s own number', C.LIMITS.messages === ApexWire.SEND, String(ApexWire.SEND));

  let origin = null, asked = '';
  const bank = { id: 'invented' };
  const share = ApexSharing.create(() => ({ bank, provider: 'gemini', route: 'direct', grounded: false }), (words, decide) => { asked = words; decide(true); });
  share.request(); origin = share.origin();
  ok('the label ApexSharing puts on a turn is the one a message carries', !!asked && same(origin, GEMINI) && V({ conversation: { messages: [user('a', origin)] } }).ok === true);
  ok('its classes are ApexSharing\'s, each accepted there and no other', C.CLASSES.length === 4 && C.CLASSES.every(k => safely(() => typeof share.guard('gemini', 'direct', null, [k]) === 'function', false)) && safely(() => { share.guard('gemini', 'direct', null, ['learner']); return false; }, true));

  /* Whether each provider and route may be asked about at all is ApexSharing's to say. The contract names no cloud connection of its own. */
  const pairs = [].concat(...['gemini', 'claude', 'local', 'other'].map(p => ['direct', 'hosted', 'local'].map(route => [p, route])));
  const shares = pairs.filter(([p, route]) => { let put = false; const at = { bank, provider: p, route, grounded: false }; ApexSharing.create(() => at, () => { put = true; }).request(); return put; }).map(x => x.join(' '));
  const clouds = pairs.filter(([id, route]) => V({ provider: { id, route } }).ok === true && O({ provider: { id, route }, learner: {} }).withheld.length === 1).map(x => x.join(' '));
  ok('the cloud connections are the three ApexSharing will ask about, and no other: Gemini by a key or the relay, Claude by the relay alone', same(shares, ['gemini direct', 'gemini hosted', 'claude hosted']) && same(clouds, shares), clouds.join(', '));

  const hist = [user('Why?', origin)], st = ApexTurn.state();
  st.hits = [{ kind: 'r', id: 'n1', title: 'Invented valve note', passage: NOTE.passage, publication: '', attribution: 'a1b2c3', clipped: true }, { kind: 'q', id: 'ZZ_7', ch: 'Invented chapter', n: 7, clipped: false }];
  const noop = () => {};
  await ApexTurn.run(st, { AbortController, groundedBudget: 0, wire: h => h, oneTurn: async () => ({ text: 'Because.', raw: [], calls: [], outcome: 'answer' }), runTool: noop, exchange: noop,
    grounded: () => false, away: () => false, save: noop, render: noop, setState: noop, flush: noop }, null, hist, '');
  const sources = (hist[1] || {}).sources || [];
  const read = V({ evidence: sources });
  ok('the sources ApexTurn keeps with an answer are evidence, unchanged', sources.length === 2 && read.ok === true && same(read.value.evidence, sources), sources.length + ' sources ' + said(read));

  ok('the kinds of memory are Memory\'s', Memory.KINDS.length === 4 && Memory.KINDS.every(kind => V({ learner: { memories: [{ kind, text: 'x', said: true }] } }).ok === true));

  /* One citation, read by the panel that shows it and by the contract: they take and refuse the same pages, but for a range
     that runs backward within one page's electronic pages, which only the contract refuses (above). */
  const cite = over => { const c = Object.assign({}, BOOK, over); delete c.kind; return c; };
  const panel = c => ApexLocal.parse({ status: 'answered', answer: 'An invented line [1]', citations: [c] }) !== null;
  const mine = c => V({ evidence: [Object.assign({ kind: 'b' }, c)] }).ok;
  const pages = [{}, { page_label: null }, { page_label: '530' }, { page_label: '53' }, { page_label: '530.e0' }, { page_end: null }, { page_end: '529' }, { page_end: '530.e3' }, { page_end: '530.e4' }, { page: 0 }, { table_id: '1' }, { content_type: 'other', figure_id: null }, { section: ' ' }].map(cite);
  const takes = pages.map(panel);
  ok('a citation the local panel shows is evidence here, and one it refuses is not', takes.indexOf(true) >= 0 && takes.indexOf(false) >= 0 && same(takes, pages.map(mine)), takes.map(Number).join('') + ' ' + pages.map(c => +mine(c)).join(''));

  head('beside a request: the page\'s own turn, over invented state');
  {
    const { cut } = require('./_appcut.js');
    const src = n => fs.readFileSync(path.join(__dirname, '..', 'src', 'core', n), 'utf8');
    const APP = 'app/systole.html', J = JSON.stringify;
    /* The page's own lines, in the page's order. What they reach beyond these is invented below. */
    const code = [src('textkit.js'), src('refseed.js'), src('memory.js'), src('profile.js'), src('apexsignals.js'),
      cut(APP, 'const BANK=(window.SYSTOLE_BANK', '\n/* ═══════════ custom line-icon system'),
      cut(APP, '@@SLOT[src:src/core/apexturn.js]@@', "pendingNav:apexTurnView('nav')});", { inclusive: true }),
      cut(APP, '@@SLOT[src:src/core/fence.js]@@', '\n/* ── reference store CRUD'),
      cut(APP, "const APEX_API='/api/apex/gemini';", '\n/* A connection saved, or a menu cached'),
      cut(APP, 'const GROUNDED = `', '\n/* What the fellow can ask of Apex about how they answer'),
      cut(APP, 'function systemPrompt(){', '\n\n/* In grounded mode the library is the whole answer'),
      cut(APP, 'function apexWire(hist){', '\n/* One non-streaming completion'),
      cut(APP, 'async function apexMessages(wire,q){', '\n/* A refusal from this site'),
      cut(APP, 'const APEX_WIRE_ENV={', '\nconst TOOL_LABEL={'),
    ].join('\n');
    const Q = { id: 'ZZ_7', ch: 'Invented chapter', n: 7, ci: 2, s: 'An invented stem.', ex: 'Invented commentary.', o: ['alpha', 'beta', 'gamma'].map((t, i) => ({ l: 'ABC'[i], t, p: 30 + i })) };
    const NOTES_HELD = [{ id: 'n1', title: 'Invented valve note', source: 'Invented Atlas 2020', body: 'Closes late. ' + 'Filler line of an invented note.\n'.repeat(200) }, { id: 'n2', title: 'Second invented note', body: 'Opens early.' }];
    const MEM = [{ id: 'mAAA', text: 'Mixes up two invented signs.', kind: 'gap', src: 'tool', said: false, seq: 3 }, { id: 'mBBB', text: 'Wants the mechanism first.', kind: 'preference', src: 'tool', said: true, seq: 2 },
      { id: 'mCCC', text: 'Too long to be told. ' + 'x'.repeat(1100), kind: 'fact', src: 'tool', said: true, seq: 1 }, { id: 'mDDD', text: 'An older record.', kind: 'fact', seq: 0 }];
    const answered = n => many(n, i => ({ t: 1000 + i, q: 'Z' + i, ch: Q.ch, g: null, ok: i % 2, m: 'practice', ms: 60000, cf: 3, pick: 1 }));

    /* One page. o.without: the page with no context built beside. Two pages differ in nothing else: the clock, the chance and the fence are fixed. */
    function page(o) {
      const w = { sent: [], stored: [], logged: [], built: [] };
      const reply = 'data: ' + J({ candidates: [{ content: { parts: [{ text: 'An invented answer.' }] }, finishReason: 'STOP' }] }) + '\n';
      const callsTool = 'data: ' + J({ candidates: [{ content: { parts: [{ functionCall: { name: 'search_question_bank', args: { query: 'valve' } }, thoughtSignature: 'sig' }] }, finishReason: 'STOP' }] }) + '\n';
      const record = (url, init) => { w.sent.push(J([url, init.method, init.headers, init.body])); };
      const ctx = {
        AbortController, TextEncoder, AI: { provider: o.provider || 'gemini', gemini: { key: o.hosted ? '' : 'INVENTED', model: 'gemini-invented', tiers: {} }, claude: { models: { small: 'c-s', tutor: 'c-t', deep: 'c-d' } } },
        AI_GROUNDED: !!o.grounded, ALL_Q: [Q], POOL: [Q], QBYID: { ZZ_7: Q }, CHAPTERS: [Q.ch], REF: NOTES_HELD, NOTES: { ZZ_7: [{ text: 'My own invented line.' }] }, CHATS: {}, AI_CHAT: 'chat', CTX_BUDGET: 5200,
        BANK_INFO: { id: 'invented', name: 'Invented bank', by: '' }, LOG: answered(12), location: { protocol: 'https:' }, ENDPOINT: { gemini: 'https://invented.example/models' }, TOOLS: [{ name: 'search_question_bank', description: 'search', input_schema: { type: 'object', properties: {} } }],
        S: { screen: 'quiz', questions: [Q], qIdx: 0, answered: false, selected: null, answers: {}, flagged: new Set(), missed: new Set(['ZZ_7']), mocks: [], practice: {}, srs: {}, sessionTotal: 20, sessionCorrect: 15 },
        APEX_ASK: { why: 'WHY' }, apexExplanationCache: new Map(), explanationKey: async () => null, IMGS: {}, figsHeld: () => [], APEX_LAPSED: 'lapsed',
        Vision: { figureContextLine: () => '', withFigures: x => x, withImages: x => x }, RefAssets: { imagesForHits: () => [] },
        FSRS: { daysBetween: () => 1, retrievability: () => 0.9 }, todayISO: () => '2026-10-16', dueQuestions: () => many(3, () => Q), firstTries: () => ({ [Q.ch]: { correct: 4, total: 10 } }), examDaysLeft: () => 40, flaggedQs: () => many(2, () => Q),
        loadJSON: () => MEM.map(m => Object.assign({}, m)), saveJSON: (k, v) => w.stored.push(J([k, v])), console: { log: (...a) => w.logged.push(a), warn: (...a) => w.logged.push(a), error: (...a) => w.logged.push(a), info: (...a) => w.logged.push(a), debug: (...a) => w.logged.push(a) },
        localStorage: { getItem: () => null, setItem: (k, v) => w.stored.push(J([k, v])), removeItem: k => w.stored.push(J([k])) },
        search: (t, x) => NOTES_HELD.map(n => ({ meta: { kind: 'r', id: n.id, title: n.title } })).concat(x && x.kind === 'r' ? [] : [{ meta: { kind: 'q', id: 'ZZ_8', ch: 'Another invented chapter', n: 8 } }]), tok: t => String(t).toLowerCase().split(/\W+/).filter(Boolean),
        apexHosted: () => !!o.hosted || o.provider === 'claude', apexSessionLapsed: () => false, relayAnswered: () => {}, apexAway: () => false, buildAI: () => {}, apexSetState: () => {}, flushNav: () => {}, checkClaudeSession: () => {}, apiError: async () => 'refused',
        runTool: () => ({ result: 'An invented tool answer.', cite: [{ kind: 'q', id: 'ZZ_9', ch: 'Found later', n: 9 }] }), document: { getElementById: () => null }, ApexPanel: { reviewSharing: (words, decide) => { w.asked = words; decide(o.approve !== false); return true; } },
      };
      ctx.window = ctx;
      vm.createContext(ctx);
      vm.runInContext('Date.now = () => 1000000; { let n = 0; Math.random = () => (n = (n + 7) % 97) / 97; }', ctx);
      vm.runInContext(code, ctx);
      vm.runInContext('ALL_Q.push({ id: "ZZ_8", ch: "Another invented chapter", n: 8, ci: 0, s: "Another stem.", ex: "Another commentary.", o: [{ l: "A", t: "aopt" }] });', ctx);
      let asked = 0;
      Object.assign(ctx, {
        cur: () => ctx.AI[ctx.AI.provider], loadClaude: async () => ctx.ApexClaude, geminiFetch: async (url, init) => { record(url, init); return { ok: true, status: 200, text: o.tool && ++asked === 1 ? callsTool : reply }; },
        fetch: async (url, init) => { record(url, init); return { ok: true, status: 200, text: '' }; },
        readApexStream: async (r, reader) => { if (o.provider === 'claude') return { finish: () => ({ text: 'An invented answer.', raw: [], calls: [], outcome: 'answer', completion: 'confirmed' }) };
          const s = reader({ speaking() {}, words() {}, tool() {} }); s.push(r.text); if (s.flush) s.flush(); return s; },
      });
      const CTX = ctx.ApexContext, real = CTX.beside;
      CTX.beside = o.without ? () => null : (...a) => { const r = real(...a); w.built.push(JSON.parse(J(r))); return r; };
      if (o.break) o.break(ctx);
      /* A turn as the panel sends one: the fence rolled, the library searched, the question put on the thread. */
      w.turn = async (words, explain) => {
        const q = o.noQuestion ? null : Q, hist = ctx.CHATS.k || (ctx.CHATS.k = []);
        if (o.approve !== false) ctx.APEX_SHARING_REQUEST();
        ctx.refFenceRoll();
        const extra = ctx.retrievedContext(words, q);
        hist.push({ role: 'user', content: words, apexOrigin: ctx.APEX_ORIGIN() });
        ctx.lastHits = extra.hits;
        ctx.aiBusy = true;
        await ctx.streamReply(q, hist, extra.text, !!explain);
        return hist;
      };
      vm.runInContext('function APEX_SHARING_REQUEST(){ APEX_SHARING.request(); } function APEX_ORIGIN(){ return APEX_SHARING.origin(); }', ctx);
      w.ctx = ctx;
      return w;
    }
    const attempt = async (o, explain, turns) => { const w = page(o); w.hist = await w.turn('Why does the invented valve close late?', explain); for (let i = 1; i < (turns || 1); i++) await w.turn('And then, question ' + i + '?', explain); return w; };

    /* What a request carries, read back from its body in the provider's own shape. */
    const carried = line => {
      const body = JSON.parse(JSON.parse(line)[3]);
      return body.contents
        ? { system: body.systemInstruction.parts.map(p => p.text).join(''), tools: !!body.tools, said: body.contents.map(c => [c.role === 'model' ? 'assistant' : c.role, c.parts.map(p => p.text).join('')]) }
        : { system: body.system.map(b => b.text).join(''), tools: !!body.tools, said: body.messages.map(m => [m.role, typeof m.content === 'string' ? m.content : m.content.map(b => b.text).join('')]) };
    };
    const count = (t, x) => t.split(x).length - 1;
    const connections = [['Gemini with a key', {}], ['Gemini through the relay', { hosted: true }], ['Claude through the relay', { provider: 'claude' }]];
    for (const [name, over] of connections) for (const grounded of [false, true]) for (const explain of [false, true]) {
      const o = Object.assign({ grounded }, over), w = await attempt(o, explain, 2), at = name + (grounded ? ', grounded' : ', open') + (explain ? ', explain only' : '');
      const last = w.built[1], c = last && last.context, r = w.sent.length === 2 ? carried(w.sent[1]) : null;
      ok(at + ': a whole context, with nothing withheld', w.built.length === 2 && w.built.every(b => !!b && b.ok === true && b.withheld.length === 0), w.built.map(b => b ? said(b) + J(b.withheld) : 'none').join(' '));
      if (!c || !r) { ok(at + ': a request to compare it with', false, w.sent.length + ' sent'); continue; }
      ok(at + ': its thread is the thread sent, word for word', c.conversation.messages.length === 3 && same(c.conversation.messages.map(m => [m.role, m.content]), r.said), J(r.said).slice(0, 160));
      ok(at + ': the memories are those the prompt tells, each with whose words it is, and no other', same(c.learner.memories.map(m => [m.text, m.said]).sort(), [['An older record.', false], ['Mixes up two invented signs.', false], ['Wants the mechanism first.', true]]) &&
        c.learner.memories.every(m => r.system.includes('] ' + m.text) || r.system.includes(') ' + m.text)) && count(r.system, '  • [m') === c.learner.memories.length);
      const p = c.performance, weak = p.weakChapters[0];
      ok(at + ': so are the exam, the score, the cards due, the weak chapter and how they answer', c.learner.examDaysLeft === 40 && r.system.includes('The exam is in 40 days.') && r.system.includes('Answered ' + p.correct + '/' + p.answered + ' overall') && p.answered === 20 &&
        r.system.includes(p.due + ' cards due for review') && r.system.includes(weak.ch + ' ' + weak.pct + '% (' + weak.correct + '/' + weak.total + ')') && p.standing.length >= 2 && r.system.includes(p.standing.join('\n')), J(p).slice(0, 200));
      const notes = c.evidence.filter(e => e.kind === 'r'), items = c.evidence.filter(e => e.kind === 'q');
      ok(at + ': each source is one the prompt holds, and the prompt holds no other', notes.length === 2 && notes.every(e => r.system.includes('title: ' + e.label + '\n') && (!grounded || (!!e.passage && !!e.attribution && r.system.includes('passage: ' + e.passage + '\n')))) && count(r.system, '\ntitle: ') === 2 && items.length === (grounded ? 0 : 1) &&
        items.every(e => r.system.includes('--- RELATED ITEM ' + e.label.replace(' · ', ', question ') + '\n')) && count(r.system, '--- RELATED ITEM ') === items.length, J(c.evidence.map(e => e.label)));
      ok(at + ': the sources are the rows kept with the answer', same(c.evidence, JSON.parse(J(w.hist[3].sources))), J(w.hist[3].sources));
      ok(at + ': the mode, the connection and whether tools go are the request\'s', c.mode === (explain ? 'explain' : 'tutor') && c.grounded === grounded && c.provider.id === (over.provider || 'gemini') && c.provider.route === (over.hosted || over.provider ? 'hosted' : 'direct') &&
        last.classes.includes('tools') === r.tools && r.tools === !explain && last.classes.includes('chat') && c.conversation.id === 'ZZ_7');
      const bare = await attempt(Object.assign({ without: true }, o), explain, 2);
      ok(at + ': the address, headers and body are the same characters with the context built and without it', w.sent.length === 2 && w.sent.every(x => x.length > 2000) && same(w.sent, bare.sent), w.sent.map(x => x.length).join('+') + ' characters');
      ok(at + ': and so are the thread and all that was stored, with nothing logged', bare.built.length === 0 && J(w.hist) === J(bare.hist) && w.stored.length > 0 && same(w.stored, bare.stored) && w.logged.length === 0, w.stored.length + ' writes');
    }

    head('beside a request: tools, a long thread, a torn part, and no approval');
    {
      const w = await attempt({ tool: true }), bare = await attempt({ tool: true, without: true });
      ok('a turn that uses a tool builds one context, before its first request, and both requests are unchanged', w.sent.length === 2 && w.built.length === 1 && same(w.sent, bare.sent) && !J(w.built[0]).includes('Found later') && w.sent[1].includes('An invented tool answer.'));
      const long = await attempt({}, false, 12), c = long.built[11] && long.built[11].context, r = carried(long.sent[11]);
      ok('a long thread is the window the request carries, with the line that says it was cut', !!c && r.said.length < 23 && same(c.conversation.messages.map(m => [m.role, m.content]), r.said) && c.conversation.messages[0].content.startsWith('[Earlier messages in this thread are not included'), r.said.length + ' messages');
      const general = await attempt({ noQuestion: true });
      ok('with no question open the thread has no id, and the context is whole', !!general.built[0] && general.built[0].ok === true && general.built[0].context.conversation.id === null && general.sent.length === 1);
      const fresh = await attempt({ break: x => { x.Memory.replaceAll([]); x.LOG.length = 0; x.S.sessionTotal = 2; x.S.sessionCorrect = 1; x.dueQuestions = () => []; x.firstTries = () => ({}); x.examDaysLeft = () => null; x.flaggedQs = () => []; x.search = () => []; } });
      ok('of a fellow nothing is known of, it says nothing, as the prompt does', !!fresh.built[0] && fresh.built[0].ok === true && fresh.built[0].context.learner === null && fresh.built[0].context.performance === null && fresh.built[0].context.evidence.length === 0 && !/Answered |due for review|HOW THE FELLOW ANSWERS/.test(carried(fresh.sent[0]).system));
      for (const [name, spoil] of [['the review queue throws', x => { x.dueQuestions = () => { throw new Error('torn'); }; }], ['the contract is missing', x => { x.ApexContract = undefined; }], ['a memory is a kind nobody writes', x => { const all = x.Memory.all; x.Memory.all = () => all().map(m => Object.assign({}, m, { kind: 'invented' })); }]]) {
        const a = await attempt({ break: spoil }), b = await attempt({ break: spoil, without: true });
        ok('when ' + name + ' the context is lost or refused, and the request goes as it would have', a.built.length === 1 && (a.built[0] === null || a.built[0].ok === false) && a.sent.length === 1 && same(a.sent, b.sent) && J(a.hist) === J(b.hist), a.built[0] ? said(a.built[0]).slice(0, 80) : 'null');
      }
      const off = await attempt({ approve: false });
      ok('with no live approval the turn sends nothing, and the context has no provider, no message, no fellow and no source to give', off.sent.length === 0 && off.built.length === 1 && off.built[0].ok === true && off.built[0].classes.length === 0 &&
        same(off.built[0].context, Object.assign({}, EMPTY)) && off.built[0].withheld.length === 3, J(off.built[0]).slice(0, 200));
      const stopped = page({}); await stopped.turn('First?'); vm.runInContext('APEX_SHARING.revoke()', stopped.ctx); stopped.ctx.APEX_SHARING_REQUEST = () => {}; await stopped.turn('Second?');
      ok('an approval taken back is not remembered by it: the next context gives nothing, and nothing is sent', stopped.sent.length === 1 && stopped.built.length === 2 && stopped.built[1].context.provider === null && stopped.built[1].context.conversation.messages.length === 0 && stopped.built[1].classes.length === 0);
      const shell = require('./_source.js').blankComments(fs.readFileSync(path.join(__dirname, '..', APP), 'utf8'));
      const uses = shell.split('\n').filter(l => /ApexContract|\.beside\(|\.shared\(/.test(l)).map(l => l.trim());
      ok('the page says its name in one line, a statement that keeps nothing it returns', uses.length === 1 && uses[0].startsWith('wire:h=>{ ApexContext.beside(q,h,explainOnly,APEX_CONTEXT_ENV); return apexWire(ApexWire.history(h,APEX_SHARING.origin())); },'), uses.join(' | ').slice(0, 160));
    }
  }

  head('it reaches nothing');
  {
    const touched = [], world = {};
    ['window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'indexedDB', 'fetch', 'XMLHttpRequest', 'WebSocket', 'require', 'process', 'setTimeout', 'crypto', 'ApexSharing', 'ApexWire', 'AI']
      .forEach(k => Object.defineProperty(world, k, { configurable: true, get() { touched.push(k); return undefined; } }));
    vm.createContext(world);
    vm.runInContext('var clock = 0; Date.now = () => { clock++; return 0; }; Math.random = () => { clock++; return 0; };', world);
    const seen = touched.length;
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'apexcontract.js'), 'utf8'), world);
    world.INPUT = JSON.stringify(full());
    const out = safely(() => vm.runInContext('const got = this.ApexContract.outbound(JSON.parse(INPUT)); this.ApexContract.validateResponse({}); got.ok', world), 'THREW');
    /* The last line of every module asks whether there is a window, once. */
    ok('loaded and used, it asks only whether there is a window: no page, network, storage, clock, chance or other module', out === true && same(touched.slice(seen), ['window']) && world.clock === 0, touched.slice(seen).join() + ' ' + world.clock);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.log('  FAIL  the suite ended early  → ' + (e && e.message)); process.exitCode = 1; });
