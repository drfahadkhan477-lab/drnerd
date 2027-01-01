/* ═════════════════════════════════════════════
   apexcontract.js — the one shape a tutoring request and its reply take, whichever tutor answers: Gemini, Claude or the
   owner's own computer. docs/APEX-ARCHITECTURE.md is the whole of it, field by field.

   NO REQUEST PASSES THROUGH THIS YET. The page builds a context beside each turn (ApexContext.beside, apexcontext.js), checks it
   here and uses nothing that comes back: today's requests are built where they were (apexwire.js, geminiturn.js,
   apexclaude.js, tools/apex_local.js). It says what a shared context is, so that a later step can hand one to either
   kind of tutor.

     validate(input)          → { ok, errors, value }   the context with its defaults filled in, a copy; null when it is refused
     outbound(input)          → { ok, errors, context, classes, withheld }   what of it the named provider may be given
     validateResponse(input)  → { ok, errors, value }   what is known of a reply beside its words

   errors are { path, code }. Neither ever quotes what was sent: a path is made of this file's own names, so an error can
   be logged when the context cannot. Nothing here throws, and nothing it is given is changed.

   THE RULES:

     1. It holds no state and copies no rule's owner. The threads, the log, the memories and the sources stay where they are,
        and a caller reads them into this shape when it asks. ApexSharing (apexsharing.js) still decides whether anything
        may leave the device: outbound() narrows what a request carries, and is never the approval.
     2. Evidence is a reference, never a passage. A field this file does not name is refused, not dropped, so a passage put
        in by mistake is a failure that is seen.
     3. Too long is refused, not cut. A cut can take off the "not" or the exception.
     4. An unknown mode, role, provider or version is refused. None is read as the nearest known one.
     5. Permission is what was said, not what was left out: with none, a cloud provider is given nothing. The owner's textbook
        goes to no cloud provider under any permission, and neither does a message that was not said under the same connection.

   Pure: no DOM, network, storage, clock or model, and no other module. ES2015; Safari 13.4 is the floor (README).
   Held by tests/verify-apexcontract-pure.js.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const VERSION = 1;
const ROLES = Object.freeze(['user', 'assistant']);
/* tutor is today's conversation and explain its explain-only turn, which runs no tool. */
const MODES = Object.freeze(['tutor', 'explain', 'socratic', 'quiz']);
/* ApexSharing's own categories, under its names. */
const CLASSES = Object.freeze(['chat', 'media', 'tools', 'summary']);
const CAPABILITIES = Object.freeze(['history', 'tools', 'images', 'streaming']);
const STATUSES = Object.freeze(['answer', 'output_limit', 'stopped', 'insufficient_evidence']);
const WITHHELD = Object.freeze(['no_evidence', 'not_answered', 'failed_check']);     // tools/apex_api.py, Answer.withheld

/* What each provider can do today, and whether asking it sends anything off the owner's machines. A context may say a
   capability is off. It cannot turn one on, and it cannot say that a provider is not external. */
const can = (external, routes, on) => Object.freeze({ external, routes: Object.freeze(routes),
  capabilities: Object.freeze({ history: on, tools: on, images: on, streaming: on }) });
const PROVIDERS = Object.freeze({
  gemini: can(true, ['direct', 'hosted'], true),
  claude: can(true, ['hosted'], true),
  local: can(false, ['local'], false)
});

/* Characters are UTF-16 units, as everywhere in Apex. messages is ApexWire.SEND, and the lengths of a source's fields are the ones
   apexturn.js writes. */
const LIMITS = Object.freeze({ messages: 16, message: 24000, memories: 80, memory: 1000, chapters: 40, lines: 12, line: 600,
  evidence: 40, id: 200, name: 300, label: 160, publication: 160, attribution: 7, passage: 80, examDays: 730, context: 200000 });

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const none = v => v === undefined || v === null;
const plain = v => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === null || Object.getPrototypeOf(p) === null;      // an object literal, from this page or another; not a Map
};

/* One reading of one input: each method returns the value it was asked for, or records why not and returns undefined. */
function reading() {
  const errors = [];
  const fail = (path, code) => { errors.push({ path, code }); };
  const at = (path, name) => path ? path + '.' + name : name;
  /* An object's own fields, each read once. A field not named is reported at the object: its name is the caller's. */
  function fields(path, v, names) {
    if (!plain(v)) return fail(path, 'not_object');
    const keys = Object.keys(v);
    if (keys.some(k => names.indexOf(k) < 0)) return fail(path, 'unknown_field');
    const out = {};
    keys.forEach(k => { out[k] = v[k]; });
    return out;
  }
  function text(path, v, max) {
    if (typeof v !== 'string') return fail(path, none(v) ? 'missing' : 'not_text');
    if (!v.trim()) return fail(path, 'empty');
    if (v.length > max) return fail(path, 'too_long');
    return v;
  }
  function count(path, v, min, max) {
    if (none(v)) return fail(path, 'missing');
    if (!Number.isSafeInteger(v)) return fail(path, 'not_whole');
    if (v < min || v > max) return fail(path, 'out_of_range');
    return v;
  }
  function flag(path, v) {
    if (typeof v !== 'boolean') return fail(path, none(v) ? 'missing' : 'not_boolean');
    return v;
  }
  function one(path, v, known, code) {
    if (none(v)) return fail(path, 'missing');
    if (typeof v !== 'string' || known.indexOf(v) < 0) return fail(path, code);
    return v;
  }
  /* The length is looked at before any item is. */
  function list(path, v, max, item) {
    if (!Array.isArray(v)) return fail(path, 'not_list');
    if (v.length > max) return fail(path, 'too_many');
    return Array.from(v, (x, i) => item(path + '[' + i + ']', x));
  }
  /* Copy an optional field where it was given. Absent stays absent, and null stays null where the source writes null. */
  function optional(from, to, path, name, read, nullable) {
    if (!has(from, name) || from[name] === undefined) return;
    if (from[name] === null) { if (nullable) to[name] = null; return; }
    to[name] = read(at(path, name), from[name]);
  }
  return { errors, fail, at, fields, text, count, flag, one, list, optional };
}

/* ═══════════ what a context is made of ═══════════ */

function connection(r, path, f) {
  const id = r.one(r.at(path, 'provider'), f.provider, Object.keys(PROVIDERS), 'unknown_provider');
  const route = id && r.one(r.at(path, 'route'), f.route, PROVIDERS[id].routes, 'unknown_route');
  return { provider: id, route };
}

function message(r, path, v) {
  const f = r.fields(path, v, ['role', 'content', 'apexOrigin']);
  if (!f) return;
  const out = { role: r.one(r.at(path, 'role'), f.role, ROLES, 'unknown_role'), content: r.text(r.at(path, 'content'), f.content, LIMITS.message) };
  /* The label ApexSharing puts on a turn: the connection it was said under. */
  r.optional(f, out, path, 'apexOrigin', (p, o) => {
    const g = r.fields(p, o, ['provider', 'route', 'grounded']);
    return g && Object.assign(connection(r, p, g), { grounded: r.flag(r.at(p, 'grounded'), g.grounded) });
  });
  return out;
}

function conversation(r, path, v) {
  const out = { id: null, messages: [] };
  if (none(v)) return out;
  const f = r.fields(path, v, ['id', 'messages']);
  if (!f) return;
  r.optional(f, out, path, 'id', (p, x) => r.text(p, x, LIMITS.id));
  if (!none(f.messages)) out.messages = r.list(r.at(path, 'messages'), f.messages, LIMITS.messages, (p, m) => message(r, p, m));
  const first = out.messages && out.messages[0];
  if (first && first.role === 'assistant') r.fail(r.at(path, 'messages'), 'opens_on_reply');     // apexwire.js, rule 2
  return out;
}

function learner(r, path, v) {
  if (none(v)) return null;
  const f = r.fields(path, v, ['examDaysLeft', 'memories']);
  if (!f) return;
  const out = {};
  r.optional(f, out, path, 'examDaysLeft', (p, x) => r.count(p, x, 0, LIMITS.examDays));
  r.optional(f, out, path, 'memories', (p, x) => r.list(p, x, LIMITS.memories, (q, m) => {
    const g = r.fields(q, m, ['kind', 'text', 'said']);
    /* said is whether these are the fellow's words or Apex's reading of them (memory.js). It is never guessed here. */
    return g && { kind: r.one(r.at(q, 'kind'), g.kind, ['fact', 'gap', 'preference', 'session'], 'unknown_kind'),
      text: r.text(r.at(q, 'text'), g.text, LIMITS.memory), said: r.flag(r.at(q, 'said'), g.said) };
  }));
  return out;
}

function performance(r, path, v) {
  if (none(v)) return null;
  const f = r.fields(path, v, ['answered', 'correct', 'due', 'weakChapters', 'standing']);
  if (!f) return;
  const out = {}, whole = (p, x) => r.count(p, x, 0, Number.MAX_SAFE_INTEGER);
  ['answered', 'correct', 'due'].forEach(k => r.optional(f, out, path, k, whole));
  if (out.correct !== undefined && !(out.correct <= out.answered)) r.fail(r.at(path, 'correct'), 'more_than_answered');
  r.optional(f, out, path, 'weakChapters', (p, x) => r.list(p, x, LIMITS.chapters, (q, c) => {      // Profile.weakChapters()
    const g = r.fields(q, c, ['ch', 'pct', 'correct', 'total']);
    return g && { ch: r.text(r.at(q, 'ch'), g.ch, LIMITS.name), pct: r.count(r.at(q, 'pct'), g.pct, 0, 100),
      correct: whole(r.at(q, 'correct'), g.correct), total: whole(r.at(q, 'total'), g.total) };
  }));
  r.optional(f, out, path, 'standing', (p, x) => r.list(p, x, LIMITS.lines, (q, s) => r.text(q, s, LIMITS.line)));   // ApexSignals.standing()
  return out;
}

/* r and q are the rows apexturn.js keeps with an answer, a note and a question of the bank. b is a citation of the owner's textbook as
   tools/apex_api.py returns it, with kind added. Every field keeps its name and its value. */
function source(r, path, v) {
  const kind = plain(v) ? r.one(r.at(path, 'kind'), v.kind, ['r', 'q', 'b'], 'unknown_kind') : r.fail(path, 'not_object');
  if (!kind) return;
  return kind === 'b' ? citation(r, path, v) : row(r, path, v, kind);
}

function row(r, path, v, kind) {
  const f = r.fields(path, v, kind === 'r' ? ['kind', 'id', 'label', 'publication', 'attribution', 'passage', 'clipped'] : ['kind', 'id', 'label', 'clipped']);
  if (!f) return;
  const out = { kind, id: r.text(r.at(path, 'id'), f.id, LIMITS.id), label: r.text(r.at(path, 'label'), f.label, LIMITS.label) };
  /* publication may be the empty string: a note need not name one, and its fingerprint still counts. */
  r.optional(f, out, path, 'publication', (p, x) => x === '' ? x : r.text(p, x, LIMITS.publication));
  r.optional(f, out, path, 'attribution', (p, x) => r.text(p, x, LIMITS.attribution));
  if (has(out, 'publication') !== has(out, 'attribution')) r.fail(path, 'half_attribution');
  r.optional(f, out, path, 'passage', (p, x) => r.text(p, x, LIMITS.passage));
  r.optional(f, out, path, 'clipped', r.flag);
  return out;
}

function citation(r, path, v) {
  const f = r.fields(path, v, ['kind', 'ref', 'source', 'chapter', 'section', 'page', 'page_label', 'page_end', 'content_type',
    'figure_id', 'table_id', 'verification']);
  if (!f) return;
  const name = k => r.text(r.at(path, k), f[k], LIMITS.name);
  const out = { kind: 'b', ref: r.count(r.at(path, 'ref'), f.ref, 1, LIMITS.evidence), source: name('source'), chapter: name('chapter'),
    section: name('section'), page: r.count(r.at(path, 'page'), f.page, 1, Number.MAX_SAFE_INTEGER),
    content_type: r.one(r.at(path, 'content_type'), f.content_type, ['text', 'table', 'figure'], 'unknown_content_type') };
  /* 530.e3 is the third electronic page after 530, and is page 530's. A last page comes after the first: 530, 530.e1, 530.e2, 531.
     tools/apex_local.js looks at the whole number alone, so it shows 530.e3 to 530.e2; here that is refused. */
  const printed = /^[1-9]\d*(\.e[1-9]\d{0,2})?$/;
  const after = (x, y) => { const [a, b] = [x, y].map(l => l.split('.e').map(Number)); return a[0] - b[0] || (a[1] || 0) - (b[1] || 0); };
  r.optional(f, out, path, 'page_label', (p, x) => typeof x === 'string' && printed.test(x) && x.split('.')[0] === String(out.page) ? x : r.fail(p, 'wrong_page'), true);
  r.optional(f, out, path, 'page_end', (p, x) => typeof x === 'string' && printed.test(x) &&
    after(x, out.page_label || String(out.page)) > 0 ? x : r.fail(p, 'wrong_page'), true);
  ['figure', 'table'].forEach(kind => r.optional(f, out, path, kind + '_id', (p, x) =>
    out.content_type === kind ? r.text(p, x, LIMITS.name) : r.fail(p, 'wrong_content_type'), true));
  r.optional(f, out, path, 'verification', (p, x) => r.one(p, x, ['owner_confirmed', 'machine_corroborated'], 'unknown_verification'), true);
  return out;
}

function evidence(r, path, v, grounded) {
  if (none(v)) return [];
  const out = r.list(path, v, LIMITS.evidence, (p, x) => source(r, p, x));
  const refs = [];
  (out || []).forEach((s, i) => {
    if (!s) return;
    const p = path + '[' + i + ']';
    /* Grounded mode teaches from the notes. A question of the bank is the key by another name (apexsignals.js, rule 2). */
    if (s.kind === 'q' && grounded === true) r.fail(p, 'not_grounded');
    if (s.kind !== 'b' || !s.ref) return;
    if (refs.indexOf(s.ref) >= 0) r.fail(r.at(p, 'ref'), 'duplicate_ref');
    refs.push(s.ref);
  });
  return out;
}

function provider(r, path, v) {
  if (none(v)) return null;
  const f = r.fields(path, v, ['id', 'route', 'capabilities']);
  if (!f) return;
  const id = r.one(r.at(path, 'id'), f.id, Object.keys(PROVIDERS), 'unknown_provider');
  if (!id) return;
  const most = PROVIDERS[id].capabilities, out = { id, route: r.one(r.at(path, 'route'), f.route, PROVIDERS[id].routes, 'unknown_route'), capabilities: Object.assign({}, most) };
  const said = none(f.capabilities) ? {} : r.fields(r.at(path, 'capabilities'), f.capabilities, CAPABILITIES) || {};
  Object.keys(said).forEach(k => {
    const p = r.at(r.at(path, 'capabilities'), k), on = r.flag(p, said[k]);
    if (on && !most[k]) r.fail(p, 'not_supported');
    else if (on !== undefined) out.capabilities[k] = on;
  });
  return out;
}

function sharing(r, path, v) {
  const out = { external: false, classes: [], learner: false, performance: false };
  if (none(v)) return out;
  const f = r.fields(path, v, ['external', 'classes', 'learner', 'performance']);
  if (!f) return;
  ['external', 'learner', 'performance'].forEach(k => r.optional(f, out, path, k, r.flag));
  r.optional(f, out, path, 'classes', (p, x) => r.list(p, x, CLASSES.length, (q, c) => r.one(q, c, CLASSES, 'unknown_class')));
  return out;
}

function version(r, f) {
  if (none(f.version) || f.version === VERSION) return true;
  r.fail('version', 'unsupported_version');
  return false;
}

/* Run one reading. A getter or a proxy of the caller's can throw: that input cannot be read, and is refused. */
function read(make) {
  const r = reading();
  let value = null;
  try { value = make(r); } catch (_) { r.fail('', 'unreadable'); }
  const ok = !r.errors.length;
  return { ok, errors: r.errors, value: ok ? value : null };
}

function validate(input) {
  return read(r => {
    const f = none(input) ? {} : r.fields('', input, ['version', 'mode', 'grounded', 'conversation', 'learner', 'performance', 'evidence', 'provider', 'sharing']);
    if (!f || !version(r, f)) return null;
    const grounded = none(f.grounded) ? false : r.flag('grounded', f.grounded);
    const value = { version: VERSION, mode: none(f.mode) ? 'tutor' : r.one('mode', f.mode, MODES, 'unknown_mode'), grounded,
      conversation: conversation(r, 'conversation', f.conversation), learner: learner(r, 'learner', f.learner),
      performance: performance(r, 'performance', f.performance), evidence: evidence(r, 'evidence', f.evidence, grounded),
      provider: provider(r, 'provider', f.provider), sharing: sharing(r, 'sharing', f.sharing) };
    if (!r.errors.length && JSON.stringify(value).length > LIMITS.context) r.fail('', 'too_large');
    return value;
  });
}

/* ═══════════ what the provider may be given ═══════════
   The context with every part the provider may not have taken out, each named in withheld with the reason: no_provider, not_shared,
   private_source, other_connection or no_history. classes are ApexSharing's categories that are both allowed and possible.
   The input is validated here again, so a context that is not one yields nothing. */
function outbound(input) {
  const v = validate(input);
  if (!v.ok) return { ok: false, errors: v.errors, context: null, classes: [], withheld: [] };
  const c = v.value, p = c.provider, s = c.sharing, withheld = [];
  const drop = (section, reason) => { withheld.push({ section, reason }); };
  const external = !p || PROVIDERS[p.id].external;
  const reason = p ? 'not_shared' : 'no_provider';
  const allowed = k => !external || (!!p && s.external && s.classes.indexOf(k) >= 0);
  const chat = allowed('chat');

  const said = c.conversation.messages;
  let messages = said;
  if (said.length && !chat) { messages = []; drop('conversation', reason); }
  else if (said.length && external) {
    /* The same label is needed, and is not enough: ApexWire.history() asks for the live approval itself. */
    messages = said.filter(m => m.apexOrigin && m.apexOrigin.provider === p.id && m.apexOrigin.route === p.route && m.apexOrigin.grounded === c.grounded);
    while (messages.length && messages[0].role !== 'user') messages = messages.slice(1);
    if (messages.length < said.length) drop('conversation', 'other_connection');
  }
  if (p && !p.capabilities.history && messages.length) {
    const last = messages.slice(-1).filter(m => m.role === 'user');
    if (last.length < messages.length) drop('conversation', 'no_history');
    messages = last;
  }
  c.conversation.messages = messages;
  if (!chat) c.conversation.id = null;                        // a question's id says what is being studied
  ['learner', 'performance'].forEach(k => {
    if (c[k] && external && !(chat && s[k])) { c[k] = null; drop(k, reason); }
  });
  if (external && c.evidence.some(e => e.kind === 'b')) {
    c.evidence = c.evidence.filter(e => e.kind !== 'b');
    drop('evidence', 'private_source');
  }
  if (c.evidence.length && !chat) { c.evidence = []; drop('evidence', reason); }

  const possible = { chat: true, summary: true, media: !!p && p.capabilities.images, tools: !!p && p.capabilities.tools && c.mode !== 'explain' };
  return { ok: true, errors: [], context: c, classes: CLASSES.filter(k => allowed(k) && possible[k]), withheld };
}

/* ═══════════ what is known of a reply ═══════════
   Not its words. cited are places in evidence, counted from one, as a reader sees them. */
function validateResponse(input) {
  return read(r => {
    const f = r.fields('', input, ['version', 'provider', 'route', 'mode', 'grounded', 'status', 'withheld', 'reused', 'evidence', 'cited']);
    if (!f || !version(r, f)) return null;
    const from = connection(r, '', f), grounded = r.flag('grounded', f.grounded);
    const out = Object.assign({ version: VERSION }, from, { mode: r.one('mode', f.mode, MODES, 'unknown_mode'), grounded,
      status: r.one('status', f.status, STATUSES, 'unknown_status'), withheld: null, reused: false,
      evidence: evidence(r, 'evidence', f.evidence, grounded), cited: [] });
    r.optional(f, out, '', 'withheld', (p, x) => r.one(p, x, WITHHELD, 'unknown_reason'));
    r.optional(f, out, '', 'reused', r.flag);
    const total = out.evidence ? out.evidence.length : 0;
    r.optional(f, out, '', 'cited', (p, x) => r.list(p, x, LIMITS.evidence, (q, n) => r.count(q, n, 1, total)));
    const cited = out.cited || [];
    if (cited.some((n, i) => n !== undefined && cited.indexOf(n) !== i)) r.fail('cited', 'duplicate_ref');
    if (out.status === 'insufficient_evidence' ? cited.length : out.withheld) r.fail(cited.length ? 'cited' : 'withheld', 'contradicts_status');
    if (from.provider && PROVIDERS[from.provider].external && (out.evidence || []).some(e => e && e.kind === 'b')) r.fail('evidence', 'private_source');
    return out;
  });
}

root.ApexContract = { VERSION, ROLES, MODES, CLASSES, CAPABILITIES, STATUSES, WITHHELD, PROVIDERS, LIMITS, validate, outbound, validateResponse };

})(typeof window !== 'undefined' ? window : this);
