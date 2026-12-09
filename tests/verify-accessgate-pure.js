#!/usr/bin/env node
/*
 * Telling a reply from the sign-in page an expired session gets instead — src/core/accessgate.js.
 *
 *   node tests/verify-accessgate-pure.js
 *
 * Pure Node, over real fetch Responses made here (Node's own Response), with the one reply no constructor can make,
 * the opaque redirect a redirect:'manual' fetch resolves to, written out as the browser gives it.
 *
 * What is measured, rather than assumed:
 *   - an HTML reply where data was asked for is a lapsed session, whatever the case of its type; JSON, a stream,
 *     plain text, XHTML, no type, no headers or no reply at all is not;
 *   - the sign-in probe says lapsed for an opaque redirect, any 3xx, or the sign-in page under any status, and not
 *     for the manifest it asked for or an error that is not HTML;
 *   - a figure is a reply that is ok and an image, whatever the case of its type; a 200 sign-in page, an image type
 *     on an error, an octet-stream (the older bank's JPEGs before serve.js knew .jpg), no type, or nothing cached is
 *     not;
 *   - the check the Claude adapter is handed throws the message it is given on the sign-in page, and on nothing else
 *     (JSON, a stream, no reply), returning nothing;
 *   - the page's names are the calls into this, written into the page once, above them, and the page keeps no copy.
 *
 * verify-pwa is the browser half: it puts a gated reply in the cache and watches the survey refuse it.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
const G = require('../src/core/accessgate.js').AccessGate;
const J = JSON.stringify;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const safely = fn => { try { return fn(); } catch (e) { return 'THREW ' + e.message; } };

/* A string body gives a Response a text/plain type of its own, so a reply with no type has no body. */
const reply = (status, type, body = 'x') => new Response(type == null || (status >= 300 && status < 400) ? null : body,
  { status, headers: type == null ? {} : { 'content-type': type } });
const SIGNIN = '<!doctype html><title>Sign in</title>';
/* What fetch(…, {redirect:'manual'}) resolves to when the answer was a redirect. */
const OPAQUE = { type: 'opaqueredirect', status: 0, ok: false, headers: new Headers() };
const said = (f, rs) => rs.map(r => String(safely(() => f(r)))).join(' ');

head('a lapsed session, where data was asked for');
{
  const yes = [reply(200, 'text/html; charset=utf-8', SIGNIN), reply(200, 'TEXT/HTML', SIGNIN), reply(200, 'text/html', SIGNIN)];
  ok('an HTML reply is the sign-in page, whatever the case of its type', yes.every(r => safely(() => G.lapsed(r)) === true), said(G.lapsed, yes));
  const no = [reply(200, 'application/json', '{}'), reply(200, 'text/event-stream'), reply(200, 'text/plain'), reply(200, 'application/xhtml+xml')];
  ok('JSON, a stream, plain text and XHTML are not', no.every(r => safely(() => G.lapsed(r)) === false), said(G.lapsed, no));
  const none = [reply(200, null), null, undefined, {}];
  ok('nor is a reply with no type, a reply with no headers, or no reply', none.every(r => safely(() => G.lapsed(r)) === false), said(G.lapsed, none));
}

head('the check the Claude adapter is handed');
{
  const MSG = 'signed out';
  const threw = r => { try { const v = G.check(r, MSG); return v === undefined ? 'returned' : 'returned ' + String(v); } catch (e) { return e instanceof Error ? 'threw ' + e.message : 'threw a non-Error'; } };
  const pages = [reply(200, 'text/html; charset=utf-8', SIGNIN), reply(200, 'TEXT/HTML', SIGNIN)];
  ok('the sign-in page throws an Error carrying the message it is given', pages.every(r => threw(r) === 'threw ' + MSG), pages.map(threw).join(' | '));
  const data = [reply(200, 'application/json', '{}'), reply(200, 'text/event-stream'), reply(500, 'application/json', '{}'), null, undefined];
  ok('data, a stream, an error that is not HTML and no reply pass, returning nothing', data.every(r => threw(r) === 'returned'), data.map(threw).join(' | '));
}

head('the sign-in probe');
{
  const yes = [OPAQUE, reply(302, null), reply(300, null), reply(399, null), reply(200, 'text/html', SIGNIN), reply(401, 'text/html', SIGNIN)];
  ok('lapsed: an opaque redirect, any 3xx, or the sign-in page under any status', yes.every(r => safely(() => G.probeLapsed(r)) === true), said(G.probeLapsed, yes));
  const no = [reply(200, 'application/manifest+json', '{}'), reply(299, 'application/json', '{}'), reply(400, 'application/json', '{}'), reply(404, 'text/plain')];
  ok('not lapsed: the manifest it asked for, or an answer that is neither a redirect nor HTML', no.every(r => safely(() => G.probeLapsed(r)) === false), said(G.probeLapsed, no));
}

head('a figure is an image');
{
  const yes = [reply(200, 'image/webp'), reply(200, 'image/png'), reply(200, 'IMAGE/JPEG'), reply(200, 'image/svg+xml')];
  ok('an ok reply with an image type, whatever its case', yes.every(r => safely(() => G.isImage(r)) === true), said(G.isImage, yes));
  ok('a 200 sign-in page is not a figure', safely(() => G.isImage(reply(200, 'text/html; charset=utf-8', SIGNIN))) === false);
  /* The owner's run with 727 older questions: their figures went out as application/octet-stream, and were refused
     (verify-olderacc-pure holds serve.js to an image type for every figure the split build writes). */
  const no = [reply(200, 'application/octet-stream'), reply(200, null), reply(404, 'image/png'), reply(500, 'image/webp')];
  ok('nor is an octet-stream, a reply with no type, or an image type on an error', no.every(r => safely(() => G.isImage(r)) === false), said(G.isImage, no));
  ok('and nothing cached is no figure', safely(() => G.isImage(undefined)) === false && safely(() => G.isImage(null)) === false);
}

head('the page\'s names are the calls into this');
{
  /* Read with its comments blanked: the shell explains itself, and quotes what is looked for. */
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = t => page.split(t).length - 1;
  const lines = ['function apexSessionLapsed(r){ return AccessGate.lapsed(r); }', 'function offlineIsImage(res){ return AccessGate.isImage(res); }',
    'function checkClaudeSession(r){ AccessGate.check(r,APEX_LAPSED); }',
    'function signinLapsed(){ return AccessGate.signinLapsed(APEX_CHAT_ENV); }', 'function showSigninBar(){ AccessGate.showBar(); }'];
  const missing = lines.filter(l => n(l) !== 1).concat(['apexSessionLapsed', 'offlineIsImage', 'signinLapsed', 'showSigninBar', 'checkClaudeSession'].filter(x => n('function ' + x + '(') !== 1).map(x => x + '() not defined once'));
  ok('each is one line handing over the reply, and is defined once', missing.length === 0, missing.join(' | ') || 'all six');
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'accessgate.js'), 'utf8'));
  ok('the probe is read by the module\'s own probeLapsed, and when it was last asked is the module\'s alone', MOD.split('.then(r=>{ const lapsed=probeLapsed(r);').length === 2 && n('signinAsked') === 0 && MOD.split('let signinAsked=0;').length === 2);
  const slot = page.indexOf('@@SLOT[src:src/core/accessgate.js]@@');
  ok('the module is written into the page once, above them', slot >= 0 && n('@@SLOT[src:src/core/accessgate.js]@@') === 1
     && ['function apexSessionLapsed(', 'function signinLapsed(', 'function offlineIsImage(', 'function checkClaudeSession('].every(t => page.indexOf(t) > slot), slot < 0 ? 'no slot' : 'slot at ' + slot);
  ok('and the page keeps no copy of the rules', n('opaqueredirect') === 0 && n("indexOf('image/')") === 0 && n("indexOf('text/html')") === 0 && n('throw new Error(APEX_LAPSED)') === 0);
}

head('a lapsed sign-in, said and renewed: moved from the page in E1, part 7q');
(async () => {
  const vm = require('vm');
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'accessgate.js'), 'utf8');
  const world = (over = {}) => {
    const log = [], kids = [];
    const make = () => { const el = { id: '', style: {}, attrs: {}, setAttribute: (k, v) => { el.attrs[k] = v; }, innerHTML: '', onclick: null,
      querySelector: sel => (sel === 'button' ? (el.btn = el.btn || { onclick: null }) : null) }; return el; };
    const c = { Date, Promise, location: Object.assign({ protocol: 'https:', pathname: '/app/', href: '' }, over.location || {}), navigator: { onLine: over.offline ? false : true },
      document: { getElementById: id => kids.find(k => k.id === id) || null, createElement: () => make(), body: { appendChild: el => kids.push(el) } },
      fetch: (u, init) => { log.push(['fetch', u, init.cache, init.redirect, init.credentials]); return over.fetchFails ? Promise.reject(new Error('offline')) : Promise.resolve(over.reply || { ok: true, status: 200, type: 'basic', headers: { get: () => 'application/manifest+json' } }); } };
    c.window = c; vm.createContext(c); vm.runInContext(SRC, c);
    const env = { showSigninBar: () => { log.push('bar'); c.AccessGate.showBar(); } };
    return { A: c.AccessGate, c, env, log, kids };
  };
  { const w = world();
    const fine = await w.A.signinLapsed(w.env);
    ok('a session still signed in: the probe asked of the network alone, by redirect kept opaque, and no bar', fine === false && J(w.log) === J([['fetch', 'manifest.webmanifest?signin=probe', 'no-store', 'manual', 'same-origin']]), J(w.log));
    const again = await w.A.signinLapsed(w.env);
    ok('and not asked again within thirty seconds', again === false && w.log.length === 1, J(w.log)); }
  { const w = world({ reply: { ok: false, status: 0, type: 'opaqueredirect', headers: { get: () => null } } });
    const lapsed = await w.A.signinLapsed(w.env);
    ok('a lapsed session: true, and the bar shown through the page\'s name', lapsed === true && w.log.includes('bar') && w.kids.length === 1 && w.kids[0].id === 'signinBar' && w.kids[0].attrs.role === 'alert', J(w.log));
    w.A.showBar();
    ok('the bar is shown once, with insets, and its button opens the app at ?signin', w.kids.length === 1 && /env\(safe-area-inset-top/.test(w.kids[0].style.cssText) && (w.kids[0].btn.onclick(), /^\/app\/\?signin=\d+$/.test(w.c.location.href)), w.c.location.href); }
  { const off = world({ offline: true }), file = world({ location: { protocol: 'file:' } }), broke = world({ fetchFails: true });
    const r = [await off.A.signinLapsed(off.env), await file.A.signinLapsed(file.env), await broke.A.signinLapsed(broke.env)];
    ok('offline, or from a file, nothing is asked; a probe that fails is no lapse', J(r) === J([false, false, false]) && off.log.length === 0 && file.log.length === 0 && broke.log.length === 1 && !broke.log.includes('bar'), J([r, off.log, file.log, broke.log])); }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(err => { console.log('  FAIL  the sign-in checks threw before the tally  → ' + err.message); process.exit(1); });
