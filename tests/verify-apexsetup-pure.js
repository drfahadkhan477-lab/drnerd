#!/usr/bin/env node
/**
 * Connecting Apex to a model, src/app/apexsetup.js, over a setup panel, a vendor and the browser's pieces written here
 * (roadmap E1).
 *
 *   node tests/verify-apexsetup-pure.js
 *
 * A key is the one secret this app holds, and the panel writes messages about it, so the first rule is that no message it
 * writes carries a key: not the one being typed, not one saved, raw or escaped. Then what each control promises. The test
 * of the saved connection asks for one generation, gives up after thirty seconds, and says what came back. The key's field
 * cleans a paste and connects on Enter; Show and Hide; Paste, and what to do when Safari blocks the clipboard. Connect
 * refuses another vendor's shape of key before asking anything; asks the vendor which models the key can use, and says what
 * it listed when none can hold a conversation; keeps the models and the model asked for, or picks one and says so; saves;
 * and, from Settings, does nothing once Settings is closed. Connect Claude saves the models the session offers. And the
 * page keeps bindSetup as one line, beside an env with every part the module asks for. tests/verify-gemini.js and
 * tests/verify-settings.js drive the real panel.
 */
'use strict';
process.on('uncaughtException', e => { console.log('  FAIL  the suite threw  → ' + e.stack); process.exit(1); });
process.on('unhandledRejection', e => { console.log('  FAIL  the suite threw  → ' + (e && e.stack || e)); process.exit(1); });
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = JSON.stringify;

const ROOT = path.join(__dirname, '..');
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'app', 'apexsetup.js'), 'utf8');
const SAVED = 'AIzaSAVED<key>123';
/* The page's e(), which is TextKit's escaper (src/core/textkit.js): quotes too, since its output goes inside attributes. */
const esc = require(path.join(ROOT, 'src', 'core', 'textkit.js')).TextKit.esc;
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { for (let i = 0; i < 6; i++) await tick(); };

function el(id, o = {}) {
  const x = Object.assign({ id, value: '', type: 'password', textContent: '', innerHTML: '', className: '', disabled: false, isConnected: true,
    attrs: {}, listeners: {}, clicks: 0 }, o);
  x.setAttribute = (k, v) => { x.attrs[k] = v; };
  x.addEventListener = (t, f) => { (x.listeners[t] = x.listeners[t] || []).push(f); };
  x.click = () => { x.clicks++; if (x.onclick) return x.onclick(); };
  return x;
}
function world(over = {}) {
  const ids = ['aiTestGeneration', 'aiTestResult', 'aiSave', 'aiKey', 'aiPaste', 'keyMsg', 'aiKeyVisibility', 'claudeConnect', 'aiModel', 'aiRemember'];
  const E = Object.fromEntries(ids.filter(i => !(over.without || []).includes(i)).map(i => [i, el(i)]));
  if (E.aiRemember) E.aiRemember.checked = over.remember === true;
  if (E.aiModel) E.aiModel.value = over.model || 'm1';
  const provs = [el('p1', { dataset: { prov: 'gemini' } }), el('p2', { dataset: { prov: 'other' } })];
  const rootEl = { querySelector: s => E[s.slice(1)] || null, querySelectorAll: s => s === '[data-prov]' ? provs : [] };
  const log = [], timers = [], cleared = [], saved = [], stored = {}, messages = [];
  const fetches = [];
  const ctx = {
    document: rootEl, location: { protocol: over.protocol || 'https:' }, SYSTOLE_PUBLIC: over.pub === true,
    fetch: async (url, o) => { fetches.push({ url, o }); if (over.fetchThrows) throw new Error('offline'); return over.response || { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: 'hi' }] } }] }) }; },
    navigator: { clipboard: { readText: async () => { if (over.clipBlocked) throw new Error('blocked'); return '  AIzaPASTED  '; } } },
    localStorage: { setItem: (k, v) => { if (over.storageFull) throw new Error('quota'); stored[k] = v; } },
    setTimeout: (f, ms) => { timers.push(ms); if (ms !== 30000) f(); return timers.length; }, clearTimeout: id => cleared.push(id),
    AbortController: class { constructor() { this.signal = { aborted: false }; } abort() { this.signal.aborted = true; } },
  };
  vm.createContext(ctx);
  vm.runInContext(MOD, ctx);
  const AI = Object.assign({ provider: 'gemini', gemini: { key: SAVED, model: 'm1' } }, over.AI || {});
  const MODELS = {};
  const abort = { n: 0, abort() { this.n++; } };
  const found = over.found || { models: [['m1', 'Model One'], ['m2', 'Model Two']] };
  const env = {
    APEX_SHARING: () => ({ revoke() {} }),
    AI: () => AI, PROVIDERS: () => [['gemini', 'Gemini'], ['other', 'Other']], KEY_PREFIX: () => ({ gemini: ['AQ.', 'AIza'], other: 'sk-' }),
    MODELS: () => MODELS,
    DISCOVER: () => ({ gemini: { fn: async k => { log.push('discover ' + k); return found; }, cacheKey: 'mk', pickDefault: ms => ms[ms.length - 1][0],
      askMsg: 'Asking Google…', vendor: 'Google', hint: 'HINT' } }),
    aiAbort: () => over.noAbort ? null : abort, APEX_LAPSED: () => 'LAPSED', AI_CFG: () => 'cfg',
    ApexWire: () => ({ gemini: { tiers: (ms, m) => 'tiers:' + m } }),
    gemUrl: (w, m, k) => `https://g/${w}/${m}?key=${k}`, gemHeaders: (k, j) => ({ k, j }),
    apexSessionLapsed: r => r.status === 401,
    apiError: async (r, p) => `the vendor said: ${r.body}`, e: esc,
    loadClaude: async () => ({ connect: async check => { if (over.claudeFails) throw new Error('No <session>'); log.push('check ' + typeof check); return ['opus']; } }),
    checkClaudeSession: () => {}, saveJSON: (k, v) => { saved.push([k, JSON.parse(JSON.stringify(v))]); return over.saveFails ? false : true; },
    cleanKey: k => String(k || '').trim(), validateKey: async (p, k, m) => (log.push(`validate ${p} ${k} ${m}`), over.validate || { ok: true }),
    networkErrorMsg: (err, n) => `could not reach ${n}`, icon: (n, c) => `<i:${n}>`,
    switchProvider: p => log.push('switch ' + p), buildAI: () => log.push('connected'),
  };
  const keyMsgEl = E.keyMsg;
  if (keyMsgEl) Object.defineProperty(keyMsgEl, 'innerHTML', { get: () => keyMsgEl._h || '', set: v => { keyMsgEl._h = v; messages.push(v); } });
  const out = E.aiTestResult;
  if (out) { let t = '', h = ''; Object.defineProperty(out, 'textContent', { get: () => t, set: v => { t = v; messages.push(v); } });
    Object.defineProperty(out, 'innerHTML', { get: () => h, set: v => { h = v; messages.push(v); } }); }
  const bind = (...a) => ctx.ApexSetup.bind(env, rootEl, ...a);
  return { E, provs, log, timers, cleared, saved, stored, messages, fetches, AI, MODELS, abort, env, bind, ctx };
}
const press = async (w, id) => { await w.E[id].onclick(); await settle(); };
const last = w => w.messages[w.messages.length - 1] || '';

(async () => {
  head('a key never appears in a message');
  {
    const typed = 'AIzaTYPED<9>xyz';
    const w = world({ response: { ok: false, body: `bad key ${SAVED} / ${esc(SAVED)}` } });
    w.bind(); w.E.aiKey.value = typed;
    await press(w, 'aiTestGeneration');
    w.env.DISCOVER = () => ({ gemini: { fn: async () => ({ error: `rejected ${typed} and ${esc(typed)} and ${SAVED}` }) } });
    await press(w, 'aiSave');
    const all = w.messages.join('\n');
    ok('not the key saved, not the key typed, raw or escaped', !all.includes(SAVED) && !all.includes(esc(SAVED)) && !all.includes(typed) && !all.includes(esc(typed)) && (all.match(/\[redacted\]/g) || []).length >= 5, all.slice(0, 200));
    const s = world(); s.bind(); s.E.aiKey.value = 'abc';
    s.env.DISCOVER = () => ({ gemini: { fn: async () => ({ error: 'abc is fine to show' }) } });
    s.env.KEY_PREFIX = () => ({ gemini: [''] });
    await press(s, 'aiSave');
    ok('and four characters or fewer are not taken for a key', last(s) === 'abc is fine to show', last(s));
  }

  head('testing the saved connection');
  {
    const w = world(); w.bind(); await press(w, 'aiTestGeneration');
    const f = w.fetches[0] || {};
    ok('one generation, with the saved model and key, as a POST', f.url === `https://g/generate/m1?key=${SAVED}` && f.o.method === 'POST' && /"maxOutputTokens"/.test(f.o.body || '') && !!f.o.signal, f.url);
    ok('given thirty seconds, then the timer is cleared and the button is back', w.timers.includes(30000) && w.cleared.length === 1 && w.E.aiTestGeneration.disabled === false);
    ok('a reply with text: generation succeeded', /^Generation succeeded with the saved connection/.test(w.E.aiTestResult.textContent));
    const empty = world({ response: { ok: true, json: async () => ({ candidates: [{ content: { parts: [{}] } }] }) } }); empty.bind(); await press(empty, 'aiTestGeneration');
    ok('a reply without text: not confirmed', /returned no generated text/.test(empty.E.aiTestResult.textContent));
    const lapsed = world({ response: { ok: false, status: 401 } }); lapsed.bind(); await press(lapsed, 'aiTestGeneration');
    ok('a lapsed sign-in says to sign in again', lapsed.E.aiTestResult.textContent === 'LAPSED');
    const down = world({ fetchThrows: true }); down.bind(); await press(down, 'aiTestGeneration');
    ok('no answer at all: the network is named, and the button is back', /could not reach the service/.test(down.E.aiTestResult.textContent) && down.E.aiTestGeneration.disabled === false);
    const file = world({ protocol: 'file:', AI: { gemini: { key: '', model: 'm1' } } }); file.bind(); await press(file, 'aiTestGeneration');
    ok('opened as a file with no key saved: asked to save one, and nothing sent', file.E.aiTestResult.textContent === 'Save a key before testing.' && file.fetches.length === 0);
    const pubT = world({ pub: true, AI: { gemini: { key: '', model: 'm1' } } }); pubT.bind(); await press(pubT, 'aiTestGeneration');
    ok('the public build with no key saved: asked to save one, and nothing sent to a relay it does not have', pubT.E.aiTestResult.textContent === 'Save a key before testing.' && pubT.fetches.length === 0);
    const gone = world(); gone.bind(); const p = gone.E.aiTestGeneration.onclick(); gone.E.aiTestGeneration.isConnected = false; await p; await settle();
    ok('a panel closed while it waited is not written to', !/Generation succeeded/.test(gone.E.aiTestResult.textContent));
  }

  head('the key\'s field, Show and Paste');
  {
    const w = world(); w.bind();
    w.E.aiKey.value = '  AIzaX  '; w.E.aiKey.listeners.paste[0]();
    ok('a paste is cleaned', w.E.aiKey.value === 'AIzaX');
    let prevented = 0, connects = 0; w.E.aiSave.onclick = () => { connects++; };
    w.E.aiKey.listeners.keydown[0]({ key: 'Enter', preventDefault: () => prevented++ }); w.E.aiKey.listeners.keydown[0]({ key: 'a', preventDefault: () => prevented++ });
    ok('Enter connects, and nothing else does', connects === 1 && prevented === 1);
    w.E.aiKeyVisibility.onclick();
    const shown = w.E.aiKey.type === 'text' && w.E.aiKeyVisibility.textContent === 'Hide key' && w.E.aiKeyVisibility.attrs['aria-pressed'] === 'true';
    w.E.aiKeyVisibility.onclick();
    ok('Show shows the key and says so; Hide hides it again', shown && w.E.aiKey.type === 'password' && w.E.aiKeyVisibility.textContent === 'Show key' && w.E.aiKeyVisibility.attrs['aria-pressed'] === 'false');
    const p = world(); p.bind(); await press(p, 'aiPaste');
    ok('Paste fills the field, cleaned, and says to Connect', p.E.aiKey.value === 'AIzaPASTED' && last(p) === 'Pasted — tap Connect.');
    const b = world({ clipBlocked: true }); b.bind(); await press(b, 'aiPaste');
    ok('a blocked clipboard says to paste by hand', /paste into the field by hand/.test(last(b)) && b.E.keyMsg.className === 'key-msg warn');
    w.provs[1].onclick();
    ok('a provider\'s button switches to it', w.log.includes('switch other'));
  }

  head('Connect Claude');
  {
    const w = world(); w.bind(); await press(w, 'claudeConnect');
    ok('saves the models the session offers, makes Claude the provider, and stops a reply in flight', JSON.stringify(w.AI.claude) === '{"models":["opus"]}' && w.AI.provider === 'claude' && w.saved.length === 1 && w.saved[0][0] === 'cfg' && w.abort.n === 1);
    ok('checks the session as it goes, and the panel is drawn connected', w.log.includes('check function') && w.log.includes('connected') && w.E.claudeConnect.disabled === false);
    const f = world({ claudeFails: true }); f.bind(); await press(f, 'claudeConnect');
    ok('a failure is said, escaped, and the button is back', last(f) === 'No &lt;session&gt;' && f.E.keyMsg.className === 'key-msg bad' && f.E.claudeConnect.disabled === false && f.AI.provider === 'gemini');
  }

  head('Connect');
  {
    const file = world({ protocol: 'file:' }); file.bind(); await press(file, 'aiSave');
    ok('opened as a file with no key: asked to paste one first', last(file) === 'Paste your key first.' && file.log.length === 0);
    const pubC = world({ pub: true }); pubC.bind(); await press(pubC, 'aiSave');
    ok('the public build with no key: asked to paste one first', last(pubC) === 'Paste your key first.' && pubC.log.length === 0);
    const wrong = world(); wrong.bind(); wrong.E.aiKey.value = 'sk-nope'; await press(wrong, 'aiSave');
    ok('another vendor\'s shape of key is refused before anything is asked', /A Gemini key starts with <b>AQ\.<\/b> or <b>AIza<\/b>/.test(last(wrong)) && wrong.log.length === 0 && wrong.saved.length === 0, last(wrong));
    const w = world(); w.bind(); w.E.aiKey.value = 'AIzaNEW1'; await press(w, 'aiSave');
    ok('the vendor is asked which models the key can use', w.log[0] === 'discover AIzaNEW1' && w.messages.includes('Asking Google…'));
    ok('they are kept, and cached for the next launch', JSON.stringify(w.MODELS.gemini) === JSON.stringify([['m1', 'Model One'], ['m2', 'Model Two']]) && w.stored.mk === JSON.stringify(w.MODELS.gemini));
    ok('the key and the model asked for are saved, a reply in flight stopped', JSON.stringify(w.saved[0]) === JSON.stringify(['cfg', { provider: 'gemini', gemini: { key: 'AIzaNEW1', model: 'm1', remember: false } }]) && w.abort.n === 1);
    /* Roadmap T05: a key is remembered on the device only when Remember is ticked (src/core/aikeys.js). */
    const kept = world({ remember: true }); kept.bind(); kept.E.aiKey.value = 'AIzaNEW1'; await press(kept, 'aiSave');
    ok('Remember ticked: the key is saved as remembered', kept.saved[0] && kept.saved[0][1].gemini.remember === true, JSON.stringify(kept.saved[0] && kept.saved[0][1].gemini));
    const unsaved = world({ saveFails: true }); unsaved.bind(); unsaved.E.aiKey.value = 'AIzaNEW1'; await press(unsaved, 'aiSave');
    ok('settings that could not be stored are said after Connect, not called a plain success (#748\'s review)', /could not be stored/.test(last(unsaved)) && unsaved.E.keyMsg.className === 'key-msg bad', last(unsaved) + ' ' + unsaved.E.keyMsg.className);
    ok('it says Connected with the model\'s name, and the panel is drawn connected', last(w) === '<i:check> Connected — Model One' && w.E.keyMsg.className === 'key-msg good' && w.log.includes('connected') && w.timers.includes(700));
    const pick = world({ model: 'm9' }); pick.bind(); pick.E.aiKey.value = 'AIzaNEW1'; await press(pick, 'aiSave');
    ok('a model the key cannot use is replaced by the vendor\'s pick, and that is said', pick.saved[0][1].gemini.model === 'm2' && /Model Two <span class="err-raw">\(the model you picked is not on this key\)<\/span>/.test(last(pick)), last(pick));
    const hosted = world(); hosted.bind(); hosted.E.aiKey.value = ''; await press(hosted, 'aiSave');
    ok('with no key, through the site, the free tiers are kept in place of a key', JSON.stringify(hosted.saved[0][1].gemini) === JSON.stringify({ key: '', model: 'm1', tiers: 'tiers:m1' }));
    const full = world({ storageFull: true }); full.bind(); full.E.aiKey.value = 'AIzaNEW1'; await press(full, 'aiSave');
    ok('a full storage does not stop the connection', full.saved.length === 1 && /Connected/.test(last(full)));
    const err = world({ found: { error: 'Google said no', models: [] } }); err.bind(); err.E.aiKey.value = 'AIzaNEW1'; await press(err, 'aiSave');
    ok('the vendor\'s refusal is said, and Connect is back', last(err) === 'Google said no' && err.E.aiSave.disabled === false && err.E.aiSave.textContent === 'Connect' && err.saved.length === 0);
    const raw = Array.from({ length: 10 }, (_, i) => 'embed-' + i);
    const notice = world({ found: { error: '<b>Retry</b> &amp; <em>later</em> <em title="info">detail</em>' } });
    notice.bind(); notice.E.aiKey.value = 'AIzaNEW1'; await press(notice, 'aiSave');
    ok('only fixed help tags survive, with no arbitrary attributes or double escaping',
       last(notice) === '<b>Retry</b> &amp; &lt;em&gt;later&lt;/em&gt; &lt;em title=&quot;info&quot;&gt;detail&lt;/em&gt;');
    const none = world({ found: { models: [], raw } }); none.bind(); none.E.aiKey.value = 'AIzaNEW1'; await press(none, 'aiSave');
    ok('a key that reaches no model that can talk: what the vendor listed, the first eight, and the hint', /That key reached Google, but nothing it returned can hold a conversation\. Google listed: <span class="err-raw">embed-0, .*embed-7 …<\/span>\. HINT$/.test(last(none)) && !last(none).includes('embed-8') && none.saved.length === 0, last(none));
    const empty = world({ found: { models: [], raw: [] } }); empty.bind(); empty.E.aiKey.value = 'AIzaNEW1'; await press(empty, 'aiSave');
    ok('and one whose vendor listed nothing says that', /Google listed no models at all\. HINT$/.test(last(empty)));
    const gone = world(); gone.bind(undefined, undefined, undefined, true); gone.E.aiKey.value = 'AIzaNEW1';
    const p = gone.E.aiSave.onclick(); gone.E.aiSave.isConnected = false; await p; await settle();
    ok('from Settings, closed while it asked: nothing is saved or drawn', gone.saved.length === 0 && !gone.log.includes('connected') && !Object.keys(gone.MODELS).length);
  }

  head('Connect, for a vendor that cannot be asked for its models');
  {
    const w = world({ AI: { provider: 'other' } }); w.bind(); w.E.aiKey.value = 'sk-abc'; await press(w, 'aiSave');
    ok('the key is checked with the model chosen, saved, and said to be connected', w.log[0] === 'validate other sk-abc m1' && JSON.stringify(w.saved[0][1].other) === '{"key":"sk-abc","model":"m1","remember":false}' && last(w) === '<i:check> Connected' && w.timers.includes(450));
    const unsaved = world({ AI: { provider: 'other' }, saveFails: true }); unsaved.bind(); unsaved.E.aiKey.value = 'sk-abc'; await press(unsaved, 'aiSave');
    ok('settings that could not be stored are said here too', /could not be stored/.test(last(unsaved)) && unsaved.E.keyMsg.className === 'key-msg bad', last(unsaved));
    const bad = world({ AI: { provider: 'other' }, validate: { ok: false, body: 'nope' } }); bad.bind(); bad.E.aiKey.value = 'sk-abc'; await press(bad, 'aiSave');
    ok('a refused key: the vendor\'s reason, and Connect is back', last(bad) === 'the vendor said: nope' && bad.E.aiSave.disabled === false && bad.saved.length === 0);
    const net = world({ AI: { provider: 'other' } }); net.env.validateKey = async () => { throw new Error('down'); }; net.bind(); net.E.aiKey.value = 'sk-abc'; await press(net, 'aiSave');
    ok('no answer: the network is named, and Connect is back', last(net) === 'could not reach Other' && net.E.aiSave.textContent === 'Connect');
  }

  head('a panel without every control');
  {
    const w = world({ without: ['aiSave', 'aiTestGeneration'] }); w.bind();
    ok('binds the controls it has: the field, Paste and the providers, without Connect', w.E.aiKey.listeners.paste && typeof w.E.aiPaste.onclick === 'function' && typeof w.provs[0].onclick === 'function');
    const d = world(); d.bind(); d.provs[0].onclick();
    ok('and with no provider handed in, the page\'s own switch is used', d.log.includes('switch gemini'));
  }

  head('the panel\'s markup');
  {
    const ctxH = { location: { protocol: 'https:' } };
    vm.createContext(ctxH); vm.runInContext(MOD, ctxH);
    const H = (over = {}) => {
      ctxH.location.protocol = over.file ? 'file:' : 'https:';
      ctxH.SYSTOLE_PUBLIC = over.pub === true;
      const AI = Object.assign({ provider: 'gemini', gemini: { key: '', model: 'm2' }, openai: { key: 'sk-<saved>', model: 'gpt' },
        claude: { models: over.claudeModels || {} } }, over.AI || {});
      const env = { AI: () => AI, e: esc, icon: (n, c) => `<i:${n}>`,
        PROVIDERS: () => [['gemini', 'Gemini', 'free <tier>', 'Gemini note.'], ['openai', 'OpenAI', 'paid', 'OpenAI note.'], ['claude', 'Claude', 'hosted', 'Claude note.']],
        MODELS: () => over.MODELS || ({ gemini: [['m1', 'Model One'], ['m2', 'Model Two']], openai: [['gpt', 'GPT']] }), KEY_PREFIX: () => ({ gemini: ['AQ.', 'AIza'], openai: 'sk-' }) };
      return ctxH.ApexSetup.html(env, over.p);
    };
    const site = H(), file = H({ file: true });
    const provs = h => [...h.matchAll(/data-prov="(\w+)"/g)].map(m => m[1]);
    ok('a button for each provider on the site, Gemini alone opened as a file, the one in use marked, names escaped',
       J(provs(site)) === J(['gemini', 'openai', 'claude']) && J(provs(file)) === J(['gemini']) && /class="prov-pick on" data-prov="gemini"/.test(site) && site.includes('free &lt;tier&gt;'));
    ok('by default the provider in use', provs(H({ AI: { provider: 'openai' } })).length === 3 && /class="prov-pick on" data-prov="openai"/.test(H({ AI: { provider: 'openai' } })));
    const pub = H({ pub: true });
    ok('the public build is set up as a file is: Gemini alone, the one-time setup, and no hosted key in use (docs/PUBLIC-APP.md)',
       J(provs(pub)) === J(['gemini']) && pub.includes('<h2>One-time setup</h2>') && !pub.includes('Active connection') && !pub.includes('Hosted key'));
    ok('on the site its settings, as a file the one-time setup', site.includes('<h2>Provider settings</h2>') && file.includes('<h2>One-time setup</h2>'));
    ok('the key\'s field: the vendor\'s shape as its hint, or a plain one, and the saved key escaped', site.includes('placeholder="AQ...."') && H({ p: 'openai' }).includes('placeholder="sk-..."') && H({ p: 'openai' }).includes('value="sk-&lt;saved&gt;"'));
    ok('Paste, named, with its clipboard; Show; the message line; the test and its result', site.includes('<button class="key-paste" id="aiPaste" title="Paste from clipboard"><i:clipboard></button>') && site.includes('id="aiKeyVisibility" aria-pressed="false">Show key<') && site.includes('<div id="keyMsg" class="key-msg" role="status"></div>') && site.includes('id="aiTestGeneration"') && site.includes('<p id="aiTestResult" role="status">'));
    ok('what is in use: a key for this session, one remembered on the device, the site\'s, or none, and the model', H({ p: 'openai' }).includes('Active connection: This session’s key · gpt') &&
      H({ p: 'openai', AI: { openai: { key: 'sk-<saved>', model: 'gpt', remember: true } } }).includes('Active connection: This device’s saved key · gpt') && site.includes('Active connection: Hosted key · m2') && !file.includes('Active connection'));
    /* Before a connection there is nothing to test, show or choose a model for (design review, December 2026). */
    const bare = [file, pub, H({ p: 'openai', AI: { openai: { key: '', model: 'gpt' } } })], extra = ['aiTestGeneration', 'aiKeyVisibility', 'Active connection'];
    ok('with no connection: the provider, the key and Connect, and nothing to test or show, for a file, the public build and a provider with no key on the site', bare.every(h => extra.every(x => !h.includes(x)) && /data-prov=/.test(h) && /id="aiKey"/.test(h) && /id="aiSave"/.test(h) && /<select id="aiModel" aria-label="Model" hidden>/.test(h)));
    ok('with one, a key or the site\'s own for Gemini, all of it', [site, H({ p: 'openai' })].every(h => extra.every(x => h.includes(x)) && !/id="aiModel"[^>]* hidden/.test(h)));
    ok('and it does not promise a key kept for the session will not be asked for again', !/not be asked again/.test(file));
    ok('the provider\'s models, the one in use selected, then Connect and the provider\'s note', site.includes('<option value="m1">Model One</option><option value="m2" selected>Model Two</option>') && site.includes('id="aiSave"') && site.includes('Gemini note. Kept in this tab for this session, not on the device') && !/forgotten when|deleted when|cleared when/i.test(site));
    ok('Remember, unticked unless the key in use was remembered', site.includes('<input type="checkbox" id="aiRemember"> Remember this key on this device') &&
      H({ AI: { gemini: { key: 'AIzaK', model: 'm2', remember: true } } }).includes('id="aiRemember" checked>'));
    /* The list is the vendor's (ListModels) or one saved on this device, so its ids and names are text, not markup. */
    const odd = H({ MODELS: { gemini: [['m"><img src=x onerror=alert(1)>', 'Pro <b>new</b> & "fast"'], ['m2', 'Model Two']] } });
    ok('a model\'s id and name are escaped, so neither can close the option or add an element',
       odd.includes('<option value="m&quot;&gt;&lt;img src=x onerror=alert(1)&gt;">Pro &lt;b&gt;new&lt;/b&gt; &amp; &quot;fast&quot;</option>') && !odd.includes('<img') && !odd.includes('<b>'),
       (odd.match(/<select id="aiModel"[^]*?<\/select>/) || [''])[0]);
    const cl = H({ p: 'claude', claudeModels: { tutor: 'opus <t>', small: 'haiku', deep: 'opus-deep' } });
    ok('hosted Claude: its connect button and, once found, its models, escaped', cl.includes('<h2>Hosted Claude</h2>') && cl.includes('id="claudeConnect"') && cl.includes('Tutoring · opus &lt;t&gt;') && cl.includes('Summary · haiku') && !cl.includes('aiKey'));
    ok('and none listed before they are found', !H({ p: 'claude' }).includes('Tutoring'));
  }

  head('the page keeps the name, and hands the module every part it asks for');
  {
    const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
    const line = 'function bindSetup(root,provider,switched,connected,detachCancels){ return ApexSetup.bind(APEX_SETUP_ENV,root,provider,switched,connected,detachCancels); }';
    ok('the escaper this suite draws with is the page\'s own: its e() is one line into TextKit\'s, which escapes all five', app.includes('const e=s=>TextKit.esc(s);') && app.split('const e=').length === 2 && esc(`&<>"'`) === '&amp;&lt;&gt;&quot;&#39;');
    ok('bindSetup and setupHtml are one line each into the module', app.split(line).length === 2 && app.split('function setupHtml(p){ return ApexSetup.html(APEX_SETUP_ENV,p); }').length === 2);
    const slot = app.indexOf('@@SLOT[src:src/app/apexsetup.js]@@'), env = app.indexOf('const APEX_SETUP_ENV={');
    ok('the module is slotted once, before the env and the name', app.split('@@SLOT[src:src/app/apexsetup.js]@@').length === 2 && slot >= 0 && slot < env && env < app.indexOf(line));
    const asked = [...new Set([...MOD.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
    const given = [...app.slice(env, app.indexOf(line)).matchAll(/[{,]\s*(\w+)(?=\s*[:,}])/g)].map(m => m[1]);
    const missing = asked.filter(k => !given.includes(k));
    ok('every part the module asks of env, the page\'s env gives', asked.length >= 20 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
  }

  head('permission is local to this bank, provider, route and mode');
  {
    const { ApexSharing } = require('../src/core/apexsharing.js');
    const state = { bank: { id: 'demo' }, provider: 'gemini', route: 'direct', grounded: false };
    const prompts = [];
    let answer, sent = 0;
    const paused = ApexSharing.create(() => state, (_, decide) => { answer = decide; return true; });
    paused.request(() => sent++);
    const stale = answer;
    paused.revoke();
    if (stale) stale(true);
    paused.request(() => sent++);
    state.grounded = true;
    if (answer) answer(true);
    state.grounded = false;
    ok('a revoked or changed prompt cannot send', typeof stale === 'function' && sent === 0);
    paused.request(() => sent++);
    if (answer) { answer(true); answer(true); }
    ok('approval sends once even on repeated taps', sent === 1);
    const gate = ApexSharing.create(() => state, (text, decide) => { prompts.push(text); decide(true); return true; });
    const blocked = fn => { try { fn(); return false; } catch (_) { return true; } };
    ok('no silent approval for a summary', blocked(() => gate.guard('gemini', 'direct', null, ['summary'])) && !prompts.length);
    for (const change of [{ provider: 'claude', route: 'hosted' }, { route: 'hosted' }, { grounded: true },
      { bank: { id: 'another' } }, { bank: { id: 'demo', aiPolicy: 'local-only' } }]) {
      const original = { ...state };
      gate.request();
      const check = gate.guard('gemini', 'direct', [], ['chat', 'media']);
      Object.assign(state, change);
      ok('a pending send stops after changing ' + Object.keys(change).join('/') + ' ' + (change.bank?.aiPolicy || ''), blocked(check));
      Object.assign(state, original);
    }
    const wire = [];
    gate.request();
    ok('unreviewed data classes stay local', blocked(() => gate.guard('gemini', 'direct', wire, ['chat', 'unreviewed'])));
    const before = prompts.length;
    const check = gate.guard('gemini', 'direct', wire, ['chat', 'tools']);
    ok('approval covers this session without repeat prompts', gate.request() && prompts.length === before && !blocked(check));
    gate.revoke();
    ok('revocation stops retries and summaries', blocked(check) && blocked(() => gate.guard('gemini', 'direct', null, ['summary'])));
    gate.request();
    ok('a new approval does not revive an older tool exchange', blocked(() => gate.guard('gemini', 'direct', wire, ['chat', 'tools'])));
    const count = prompts.length;
    state.bank.aiPolicy = 'local-only';
    ok('bank restrictions override consent without a prompt', !gate.request() && prompts.length === count &&
      blocked(() => gate.guard('gemini', 'direct', null, ['summary'])));
    delete state.bank.aiPolicy;
    state.provider = 'unknown';
    ok('an unreviewed provider is refused', !gate.request() && prompts.length === count);
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
