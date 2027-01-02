#!/usr/bin/env node
/*
 * The Cloudflare Worker that holds the Gemini key.
 *
 *   node tests/verify-worker.js
 *
 * No browser and no Wrangler — there is no Workers runtime in this
 * environment, so the Worker exports a pure handleApex(request, env, fetchImpl)
 * and this drives it with a fake env and a stubbed fetch. That covers every
 * claim worth making about it: what it forwards, what it refuses, what it
 * attaches, and what it never sends back.
 *
 * The one claim it cannot make is "this runs on Cloudflare". That is verified
 * by deploying it.
 *
 * Nor does it reach Cloudflare Access. The Worker checks the token Access
 * signs against the keys the team publishes; here the team is a key pair this
 * file generates with WebCrypto, its tokens are signed locally, and the global
 * fetch is replaced for the whole file so the Worker's request for the team's
 * keys is answered from that pair. Anything else that reaches the global fetch
 * throws, so no check here can pass by touching the network.
 */
'use strict';

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

/* The team and the application the Worker is told to trust. ISS is what Access
   writes into iss for that team. */
const TEAM = 'systole-test.cloudflareaccess.com';
const ISS = 'https://' + TEAM;
const AUD = 'a1'.repeat(32);
const ENV = { GEMINI_API_KEY: 'AQ.server-side-secret', ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD };

/* ── a stand-in for Access: a team key, an intruder's key, and tokens ──── */
const { subtle } = globalThis.crypto;
const RSA = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const b64u = bytes => Buffer.from(bytes).toString('base64url');
async function keyPair(kid) {
  const k = await subtle.generateKey(RSA, true, ['sign', 'verify']);
  const { n, e } = await subtle.exportKey('jwk', k.publicKey);
  /* Shaped like an entry in the team's certs "keys" list. */
  return { kid, privateKey: k.privateKey, jwk: { kid, kty: 'RSA', alg: 'RS256', use: 'sig', n, e } };
}
const nowS = () => Math.floor(Date.now() / 1000);
/* What Access puts in a token for a signed-in person, for this application. */
const claims = (over = {}) => Object.assign({
  aud: [AUD], email: 'fellow@example.org', exp: nowS() + 3600, iat: nowS(), nbf: nowS(),
  iss: ISS, type: 'app', sub: '00000000-0000-4000-8000-000000000001', country: 'GB',
}, over);
let TEAM_KEY = null, INTRUDER = null;
async function sign(payload, { key = TEAM_KEY, kid = key.kid, alg = 'RS256', header = {} } = {}) {
  const h = b64u(JSON.stringify({ alg, kid, typ: 'JWT', ...header }));
  const p = b64u(JSON.stringify(payload));
  const sig = await subtle.sign('RSASSA-PKCS1-v1_5', key.privateKey, Buffer.from(h + '.' + p));
  return `${h}.${p}.${b64u(sig)}`;
}

/* THE GLOBAL FETCH, for the whole file. The Worker's deployed gate fetches the
   team's keys with it, so the team's certs URL answers from TEAM_KEY. `google`
   is what a test wants the rest of the network to say; when it is null,
   anything else that arrives here throws instead of leaving the machine. */
const CERTS = new Map();
const ATTACKER_KEYS = 'https://keys.attacker.example/certs';
let google = null;
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input.url;
  if (CERTS.has(url)) {
    return new Response(JSON.stringify(CERTS.get(url)), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  if (google) return google(url, init);
  throw new Error('verify-worker reached for the network: ' + url);
};

const body = (extra = {}) => JSON.stringify(Object.assign({
  systemInstruction: { parts: [{ text: 'you are apex' }] },
  generationConfig: { maxOutputTokens: 2000 },
  contents: [{ role: 'user', parts: [{ text: 'hello' }] }],
}, extra));

/* A stub that records what it was asked for and answers plausibly. */
function stub(reply) {
  const calls = [];
  const fn = async (url, opts = {}) => {
    calls.push({ url, opts });
    return reply || {
      status: 200,
      body: 'STREAM-BODY',
      headers: new Map([['content-type', 'text/event-stream']]),
    };
  };
  fn.calls = calls;
  return fn;
}
/* Every request below carries an Access identity, because the Worker now
   refuses one that does not — see the fail-closed block in handleApex. The
   header is added HERE rather than at each call site so that the gate's own
   tests, which deliberately omit it, are the only place in this file where its
   absence appears. Adding it site by site would have meant sixty chances to
   write an authenticated test that was quietly testing the anonymous path.

   The identity is a token signed with the team's key (for fellow@example.org,
   good for an hour), not the cf-access-authenticated-user-email header it
   used to be: a header anyone can type is what the gate no longer accepts.
   Assigned once the key exists, before the first check. */
let ACCESS = null;
const req = (path, init = {}) => new Request('https://systole.pages.dev' + path,
  { ...init, headers: { ...ACCESS, ...(init.headers || {}) } });
const post = (path, b) => req(path, { method: 'POST', body: b === undefined ? body() : b });
/* Deliberately without one. */
const anonPost = (path, b) => new Request('https://systole.pages.dev' + path,
  { method: 'POST', body: b === undefined ? body() : b });

(async () => {
  const { handleApex, accessVerifier, default: worker } = await import('file://' + require('path').resolve(__dirname, '..', 'src', 'worker', 'apex.js'));
  TEAM_KEY = await keyPair('team-key-1');
  INTRUDER = await keyPair('intruder-key');
  CERTS.set(ISS + '/cdn-cgi/access/certs', { keys: [TEAM_KEY.jwk] });
  /* A key server the intruder runs, answering for real: a token that names it
     (jku) would verify, if the Worker ever asked a token where its keys are. */
  CERTS.set(ATTACKER_KEYS, { keys: [INTRUDER.jwk] });
  ACCESS = { 'cf-access-jwt-assertion': await sign(claims()) };

  head('Claude shares the hosted gate and budget and discovers its own models');
  {
    const env = { ...ENV, ANTHROPIC_API_KEY: 'fixture-server', APEX_CLAUDE_MODELS: '^claude-sonnet-', APEX_MAX_OUTPUT: '73', APEX_RPM: '0' };
    const route = '/api/apex/claude/stream?model=claude-sonnet-synthetic';
    const message = { messages: [{role:'user', content:'Fixture'}], max_tokens: 400 };
    const f = stub();
    const denied = await handleApex(anonPost(route, JSON.stringify(message)), env, f);
    const missing = await handleApex(post(route, JSON.stringify(message)), ENV, f);
    const excluded = await handleApex(post(route.replace('sonnet','opus'), JSON.stringify(message)), env, f);
    const hostedTool = await handleApex(post(route, JSON.stringify({...message, tools:[{type:'web_search',name:'web_search'}]})), env, f);
    ok('Claude enforces Access, its own secret, model policy and local tools before forwarding',
      denied.status === 403 && missing.status === 503 && excluded.status === 400 && hostedTool.status === 400 && !f.calls.length);
    const list = stub(Response.json({data:[{id:'claude-opus-example'},{id:'claude-sonnet-synthetic'}],has_more:true,last_id:'opaque cursor'}));
    const listed = await handleApex(req('/api/apex/claude/models?pageToken=previous%20page'),env,list);
    const page = await listed.json(), get = list.calls[0];
    ok('Claude discovery filters by policy, carries the provider cursor and uses the server credential',
      page.models?.join() === 'claude-sonnet-synthetic' && page.nextPageToken === 'opaque cursor' &&
      get?.url === 'https://api.anthropic.com/v1/models?limit=100&after_id=previous+page' &&
      get.opts.headers['x-api-key'] === env.ANTHROPIC_API_KEY && !get.opts.headers['x-goog-api-key']);
    const system = [{type:'text',text:'Stable instruction',cache_control:{type:'ephemeral'}},
      {type:'text',text:'Per-turn context'}];
    const r = await handleApex(post(route, JSON.stringify({...message, system, model:'ignored', stream:false})),env,f);
    const call = f.calls[0], sent = JSON.parse(call?.opts.body || '{}');
    ok('Claude Messages uses the route model, stream mode, version, output clamp and server key',
      r.status === 200 && await r.text() === 'STREAM-BODY' && call?.url === 'https://api.anthropic.com/v1/messages' &&
      sent.model === 'claude-sonnet-synthetic' && sent.stream === true && sent.max_tokens === 73 &&
      call.opts.headers['anthropic-version'] === '2023-06-01' && call.opts.headers['x-api-key'] === env.ANTHROPIC_API_KEY &&
      !call.opts.headers['x-goog-api-key'] && !r.headers.has('x-api-key'));
    ok('Claude system blocks, including the cache breakpoint, reach the provider intact', JSON.stringify(sent.system) === JSON.stringify(system));
  }

  head('provider requests run on Workers and refuse redirects');
  {
    const env = { ...ENV, ANTHROPIC_API_KEY: 'fixture-server', APEX_RPM: '0' };
    const requests = [
      req('/api/apex/claude/models'),
      req('/api/apex/gemini/models'),
      post('/api/apex/claude/stream?model=claude-sonnet-synthetic',
        JSON.stringify({messages: [{role: 'user', content: 'Fixture'}], max_tokens: 50})),
      post('/api/apex/gemini/generate?model=gemini-3-flash-preview'),
    ];
    for (const request of requests) {
      const fetchImpl = stub(new Response(null, {
        status: 302, headers: {location: 'https://redirect.example/'},
      }));
      const response = await handleApex(request, env, fetchImpl);
      const error = await response.json().catch(() => null);
      ok(new URL(request.url).pathname + ' rejects upstream redirects without forwarding them',
        fetchImpl.calls.length === 1 && fetchImpl.calls[0].opts.redirect === 'manual' &&
        response.status === 502 && !response.headers.has('location') &&
        error?.error?.message === 'The provider returned an unexpected redirect.');
    }
  }

  head('the site still works — the line that matters most');
  /* In advanced mode the Worker owns EVERY request to the project. Forgetting
     the ASSETS passthrough does not break the API, it 404s the whole app. */
  {
    let asked = null;
    const env = { ...ENV, ASSETS: { fetch: r => { asked = r.url; return { status: 200, ok: true }; } } };
    await worker.fetch(req('/'), env);
    ok('a request for the site goes to ASSETS, not to the API', asked === 'https://systole.pages.dev/', asked);
    asked = null;
    await worker.fetch(req('/content/questions.json'), env);
    ok('and so does the question bank', /questions\.json$/.test(asked || ''), asked);
    asked = null;
    await worker.fetch(post('/api/apex/gemini/generate?model=gemini-3-flash-preview'),
      { ...env, GEMINI_API_KEY: '' });
    ok('but an /api/apex path never reaches ASSETS', asked === null, String(asked));
  }

  head('who is asking is what Access signed, not what the request says');
  {
    /* THE FINDING THIS CLOSES. The gate read cf-access-authenticated-user-email.
       Access sets that header when it is in front; where it is not — the very
       deployment the gate exists for — the header is the client's own word, and
       one typed header got the key handed out (reproduced: 200, Google called).
       The identity is now the email in the token Access signs, checked against
       the team's keys, the team, this application's AUD and the token's
       lifetime.

       Every refusal is checked for its REASON as well as its status. The checks
       overlap — a token for another application is refused by the aud check,
       and would be by others behind it — so a check that read only 403 would
       stay green with the very check it names removed.

       APEX_RPM '0' unless the check is about the limiter: the buckets are shared
       by the whole file.

       This section runs before the routing checks, in the handler's own order.
       A gate that refused every request would otherwise crash the suite at the
       first check below that reads a forwarded call (f.calls[0].url), and none
       of these would ever report which of them failed. */
    const NORATE = { ...ENV, APEX_RPM: '0' };
    const PATH = 'https://systole.pages.dev/api/apex/gemini/stream?model=gemini-3-flash-preview';
    const send = async (headers, env = NORATE, verify) => {
      const f = stub();
      const r = await handleApex(new Request(PATH, { method: 'POST', body: body(), headers }), env, f, verify);
      const said = r.status === 200 ? '' : String(((await r.json()).error || {}).message || '');
      return { status: r.status, google: f.calls.length, said };
    };
    const jwt = token => ({ 'cf-access-jwt-assertion': token });
    const TYPED = { 'cf-access-authenticated-user-email': 'fellow@example.org' };
    const show = r => `${r.status}, Google called ${r.google}x${r.said ? ', ' + r.said.slice(0, 90) : ''}`;
    const GOOD = await sign(claims());

    {
      /* The owner is named only for the guard's checks: with APEX_OWNER_EMAIL set the quota checks below would be in
         role mode, and they are about APEX_DAILY_LIMIT alone. */
      const config = { ...NORATE, SYSTOLE_ATTRIBUTION: 'Example' };
      const call = (path, method, headers) => worker.fetch(new Request('https://systole.pages.dev' + path,
        { method, headers }), { ...config, APEX_OWNER_EMAIL: 'owner@example.org' });
      const id = await call('/api/apex/identity', 'GET', jwt(GOOD));
      ok('identity is verified and never cached', id.headers.get('cache-control').includes('no-store') &&
        (await id.json()).email === claims().email);
      ok('identity rejects unsigned email', (await call('/api/apex/identity', 'GET', TYPED)).status === 403);
      ok('learner cannot mutate shared data', (await call('/shared', 'PUT', jwt(GOOD))).status === 403);
      const ownerToken = await sign(claims({ email: 'owner@example.org' }));
      ok('owner passes role check without enabling a write API', (await call('/shared', 'PUT', jwt(ownerToken))).status === 405);
      /* One variable names the owner (finding 9 of docs/REVIEW-2026-12-14.md): the guard reads APEX_OWNER_EMAIL, as
         roles and quotas do, and the undocumented SYSTOLE_OWNER_EMAIL names no one. */
      const legacy = await worker.fetch(new Request('https://systole.pages.dev/shared',
        { method: 'PUT', headers: jwt(ownerToken) }), { ...NORATE, SYSTOLE_OWNER_EMAIL: 'owner@example.org' });
      ok('SYSTOLE_OWNER_EMAIL alone names no owner: the one owner variable is APEX_OWNER_EMAIL', legacy.status === 403, String(legacy.status));
      ok('source maps are blocked', (await call('/app.js.map', 'GET', {})).status === 404);
      const { DatabaseSync } = require('node:sqlite');
      const sql = new DatabaseSync(':memory:');
      const db = { prepare(q) {
        const stmt = sql.prepare(q);
        return { run: () => stmt.run(), bind: (...args) => ({ first: () => stmt.get(...args) }) };
      } };
      const f = stub();
      const generate = token => handleApex(new Request(PATH, { method: 'POST', body: body(), headers: jwt(token) }),
        { ...config, APEX_DAILY_LIMIT: '1', APEX_DB: db }, f);
      ok('quota counts once per signed identity', (await generate(GOOD)).status === 200 &&
        (await generate(GOOD)).status === 429 && (await generate(ownerToken)).status === 200 && f.calls.length === 2);
      sql.exec('UPDATE apex_daily SET day = day - 1');
      ok('new day restores quota', (await generate(GOOD)).status === 200);
      sql.close();
      ok('unavailable quota blocks generation', (await generate(GOOD)).status === 503);
    }
    const forged = await send(TYPED);
    ok('a typed cf-access-authenticated-user-email with no token is refused', forged.status === 403 && forged.google === 0, show(forged));
    ok('and the refusal says the request carries no Access token', /no Cloudflare Access token/.test(forged.said), show(forged));

    const good = await send(jwt(GOOD));
    ok('a token the team signed, for this application, in date, is served', good.status === 200 && good.google === 1, show(good));
    const strAud = await send(jwt(await sign(claims({ aud: AUD }))));
    ok('an aud written as one string rather than a list, as RFC 7519 allows, is read', strAud.status === 200, show(strAud));
    const early = await send(jwt(await sign(claims({ iat: nowS() + 5, nbf: nowS() + 5 }))));
    ok('a token minted a few seconds ahead of this clock is not refused for it', early.status === 200, show(early));

    /* alg none and HS256 are the two classic ways round an RS256 check: no
       signature at all, or an HMAC keyed on the public key, which anyone has. */
    const segs = alg => [b64u(JSON.stringify({ alg, kid: TEAM_KEY.kid, typ: 'JWT' })), b64u(JSON.stringify(claims()))];
    const [nh, np] = segs('none');
    const [hh, hp] = segs('HS256');
    const hs256 = `${hh}.${hp}.` + require('crypto').createHmac('sha256', TEAM_KEY.jwk.n).update(`${hh}.${hp}`).digest('base64url');
    const refusals = [
      ['signed with another key under the team key\'s kid', await sign(claims(), { key: INTRUDER, kid: TEAM_KEY.kid }), /signature does not verify/],
      ['signed with a key the team does not publish', await sign(claims(), { key: INTRUDER }), /key the team does not publish/],
      ['that names its own key server (jku) and is signed by it', await sign(claims(), { key: INTRUDER, header: { jku: ATTACKER_KEYS } }), /key the team does not publish/],
      ['that has expired', await sign(claims({ exp: nowS() - 60 })), /has expired/],
      ['with no exp at all', await sign(claims({ exp: undefined })), /no expiry/],
      ['for another Access application (aud)', await sign(claims({ aud: ['b2'.repeat(32)] })), /audience \(aud\)/],
      ['whose one-string aud names another application', await sign(claims({ aud: 'b2'.repeat(32) })), /audience \(aud\)/],
      /* String.prototype.includes is a substring test: an aud read as a string
         and asked .includes(AUD) would accept any longer string containing it. */
      ['whose one-string aud only contains this application\'s', await sign(claims({ aud: 'b2' + AUD })), /audience \(aud\)/],
      ['issued by another team (iss)', await sign(claims({ iss: 'https://another-team.cloudflareaccess.com' })), /issuer \(iss\)/],
      ['not valid for another hour (nbf)', await sign(claims({ nbf: nowS() + 3600 })), /not valid yet/],
      ['that names no email', await sign(claims({ email: undefined })), /no email/],
      ['with alg none and no signature', `${nh}.${np}.`, /RS256/],
      ['with alg HS256, keyed on the team\'s public key', hs256, /RS256/],
      ['that is not a JWT at all', 'fellow@example.org', /not a JWT/],
    ];
    for (const [label, token, why] of refusals) {
      /* With the typed header beside it, so the header cannot rescue a bad token. */
      const r = await send({ ...jwt(token), ...TYPED });
      ok(`a token ${label} is refused, for that reason`, r.status === 403 && r.google === 0 && why.test(r.said), show(r));
    }

    /* Without the two variables the gate cannot know which team or application
       to trust, so it refuses everything — a good token included. */
    const { ACCESS_TEAM_DOMAIN: _team, ...noTeam } = NORATE;
    const { ACCESS_AUD: _aud, ...noAud } = NORATE;
    for (const [label, env, missing] of [
      ['neither variable', { ...NORATE, ACCESS_TEAM_DOMAIN: '', ACCESS_AUD: '' }, /ACCESS_TEAM_DOMAIN and ACCESS_AUD are not set/],
      ['no ACCESS_AUD', noAud, /: ACCESS_AUD is not set/],
      ['no ACCESS_TEAM_DOMAIN', noTeam, /: ACCESS_TEAM_DOMAIN is not set/],
    ]) {
      const r = await send({ ...jwt(GOOD), ...TYPED }, env);
      ok(`with ${label} set, even a good token is refused`, r.status === 403 && r.google === 0, show(r));
      ok('and the refusal says what is missing, and names both variables',
         missing.test(r.said) && /ACCESS_TEAM_DOMAIN \(/.test(r.said) && /ACCESS_AUD \(/.test(r.said), show(r));
    }
    for (const v of ['http://' + TEAM, TEAM + '/cdn-cgi/access/certs', TEAM + ':8443', 'systole-test']) {
      const r = await send(jwt(GOOD), { ...NORATE, ACCESS_TEAM_DOMAIN: v });
      ok(`ACCESS_TEAM_DOMAIN "${v}" is refused by name, not guessed at`,
         r.status === 403 && r.google === 0 && /ACCESS_TEAM_DOMAIN is not a team domain/.test(r.said), show(r));
    }
    for (const v of [ISS, TEAM + '/', TEAM.toUpperCase()]) {
      const r = await send(jwt(GOOD), { ...NORATE, ACCESS_TEAM_DOMAIN: v });
      ok(`ACCESS_TEAM_DOMAIN "${v}" names the same team`, r.status === 200, show(r));
    }

    /* The keys: where they come from, how long they are kept, and what happens
       when they cannot be had. Each verifier here is new, so its cache starts
       empty and its fetches can be counted. */
    const asked = [];
    const listed = accessVerifier(async url => {
      asked.push(url);
      /* Two keys, as the real endpoint lists: the token has to pick its own. */
      return new Response(JSON.stringify({ keys: [INTRUDER.jwk, TEAM_KEY.jwk] }), { status: 200 });
    });
    const three = [];
    for (let i = 0; i < 3; i++) three.push((await send(jwt(GOOD), NORATE, listed)).status);
    ok('the keys are asked of the team in ACCESS_TEAM_DOMAIN, at its certs path', asked[0] === ISS + '/cdn-cgi/access/certs', String(asked[0]));
    ok('the token is checked against the key its kid names, out of several listed', three[0] === 200, three.join(','));
    ok('and the keys are fetched once for three requests, not three times', three.join(',') === '200,200,200' && asked.length === 1,
       `${three.join(',')} after ${asked.length} fetch(es)`);
    const realNow = Date.now;
    let later;
    Date.now = () => realNow() + 6 * 60 * 1000;
    try { later = await send(jwt(GOOD), NORATE, listed); } finally { Date.now = realNow; }
    ok('and fetched again once they are more than five minutes old', later.status === 200 && asked.length === 2,
       `${later.status} after ${asked.length} fetch(es)`);

    for (const [label, src] of [
      /* With the team's real key set in the body, so the status is the only
         thing that can refuse it. */
      ['answers 500, whatever its body says', async () => new Response(JSON.stringify({ keys: [TEAM_KEY.jwk] }), { status: 500 })],
      ['cannot be reached', async () => { throw new Error('getaddrinfo ENOTFOUND'); }],
      ['lists no keys', async () => new Response(JSON.stringify({ keys: [] }), { status: 200 })],
      ['answers with a sign-in page', async () => new Response('<!doctype html><title>Sign in</title>', { status: 200 })],
    ]) {
      const r = await send(jwt(GOOD), NORATE, accessVerifier(src));
      ok(`when the team's certs endpoint ${label}, a good token is refused, not let through`,
         r.status === 503 && r.google === 0 && /signing keys/.test(r.said), show(r));
    }
    let tries = 0;
    const recovers = accessVerifier(async () => new Response(JSON.stringify({ keys: ++tries === 1 ? [] : [TEAM_KEY.jwk] }), { status: 200 }));
    const first = await send(jwt(GOOD), NORATE, recovers), second = await send(jwt(GOOD), NORATE, recovers);
    ok('a failed fetch is not remembered: the next request asks again, and is served',
       first.status === 503 && second.status === 200 && tries === 2, `${first.status} then ${second.status}, ${tries} fetch(es)`);

    /* The rate limiter's bucket is the signed email. The clock is pinned so
       these requests cannot straddle a minute and start a fresh bucket. */
    const RPM1 = { ...ENV, APEX_RPM: '1' };
    const A = await sign(claims({ email: 'bucket-a@example.org' }));
    const B = await sign(claims({ email: 'bucket-b@example.org' }));
    const OPEN = { GEMINI_API_KEY: ENV.GEMINI_API_KEY, APEX_RPM: '1', APEX_ALLOW_UNAUTHENTICATED: 'yes' };
    const at = realNow();
    const lim = [];
    Date.now = () => at;
    try {
      lim.push(await send({ ...jwt(A), 'cf-access-authenticated-user-email': 'x1@example.org', 'cf-connecting-ip': '192.0.2.50' }, RPM1));
      lim.push(await send({ ...jwt(A), 'cf-access-authenticated-user-email': 'x2@example.org', 'cf-connecting-ip': '192.0.2.50' }, RPM1));
      lim.push(await send({ ...jwt(B), 'cf-access-authenticated-user-email': 'x2@example.org', 'cf-connecting-ip': '192.0.2.50' }, RPM1));
      /* The escape hatch: no token to read, so the bucket is the connecting
         address — and a fresh typed email per request must not be a fresh
         allowance per request. */
      lim.push(await send({ 'cf-access-authenticated-user-email': 'y1@example.org', 'cf-connecting-ip': '192.0.2.60' }, OPEN));
      lim.push(await send({ 'cf-access-authenticated-user-email': 'y2@example.org', 'cf-connecting-ip': '192.0.2.60' }, OPEN));
    } finally { Date.now = realNow; }
    const codes = lim.map(x => x.status).join(',');
    ok('the limiter counts the signed email: a second request on one token is limited, whatever email header it carries',
       lim[0].status === 200 && lim[1].status === 429, codes);
    ok('and another signed email, from the same address with the same header, has its own allowance', lim[2].status === 200, codes);
    /* The daily counter reads an address in one case and without spaces; the minute did so only with roles on. */
    const spelled = [];
    Date.now = () => at;
    try {
      for (const email of ['bucket-c@example.org', 'Bucket-C@Example.org', ' bucket-c@example.org ']) spelled.push((await send(jwt(await sign(claims({ email }))), RPM1)).status);
    } finally { Date.now = realNow; }
    ok('one address spelled three ways is one allowance a minute, with no roles set', spelled.join() === '200,429,429', spelled.join());
    ok('with the gate opened on purpose (and no Access variables), the request is served',
       lim[3].status === 200, codes);
    ok('and a new typed email is not a new allowance there either', lim[4].status === 429, codes);

    /* The entry point Cloudflare actually runs, with its own verifier and the
       platform fetch: the property above must hold there, not only in the
       handler a test can hand a verifier to. */
    const ASSETS = { fetch: async () => new Response('site') };
    let viaForged, viaGood;
    google = async () => new Response('ok', { status: 200, headers: { 'content-type': 'text/event-stream' } });
    try {
      viaForged = await worker.fetch(new Request(PATH, { method: 'POST', body: body(), headers: TYPED }), { ...NORATE, ASSETS });
      viaGood = await worker.fetch(new Request(PATH, { method: 'POST', body: body(), headers: jwt(GOOD) }), { ...NORATE, ASSETS });
    } finally { google = null; }
    ok('through the deployed entry point, the typed header alone is refused', viaForged.status === 403, String(viaForged.status));
    ok('and a signed token is served', viaGood.status === 200, String(viaGood.status));
  }

  head('what it refuses');
  {
    const f = stub();
    const r1 = await handleApex(post('/api/apex/gemini/summarise?model=gemini-3-flash-preview'), ENV, f);
    ok('an op that is not on the list is a 404', r1.status === 404, String(r1.status));
    const r2 = await handleApex(post('/api/apex/gemini/generate?model=gpt-4o'), ENV, f);
    ok('a model that is not Gemini is refused', r2.status === 400, String(r2.status));
    const r3 = await handleApex(post('/api/apex/gemini/generate'), ENV, f);
    ok('and so is no model at all', r3.status === 400, String(r3.status));
    const r4 = await handleApex(req('/api/apex/gemini/generate?model=gemini-3-flash-preview'), ENV, f);
    ok('GET on a generate route is refused', r4.status === 405, String(r4.status));
    const big = body({ pad: 'x'.repeat(7 * 1024 * 1024) });
    const r5 = await handleApex(post('/api/apex/gemini/generate?model=gemini-3-flash-preview', big), ENV, f);
    ok('a body over the cap is refused', r5.status === 413, String(r5.status));
    ok('and none of those reached Google', f.calls.length === 0, String(f.calls.length));
    const r6 = await handleApex(post('/api/apex/gemini/generate?model=gemini-3-flash-preview'),
      { GEMINI_API_KEY: '' }, f);
    const j6 = await r6.json();
    ok('a missing secret is a 503 that names it', r6.status === 503 && /GEMINI_API_KEY/.test(j6.error.message),
       j6.error.message.slice(0, 60));
    /* Isolates the Content-Length fast path from the raw.length backstop: the
       body actually attached here is tiny, well under MAX_BODY, so the old
       post-buffering check alone would let this through. Only a check
       against the declared header, made before request.text() ever runs,
       catches it. */
    const spoofed = new Request('https://systole.pages.dev/api/apex/gemini/generate?model=gemini-3-flash-preview',
      { method: 'POST', body: body(), headers: { ...ACCESS, 'content-length': String(50 * 1024 * 1024) } });
    const r7 = await handleApex(spoofed, ENV, f);
    ok('a declared Content-Length over the cap is refused even though the real body is tiny', r7.status === 413, String(r7.status));
  }

  head('the body cap bounds reading, not just forwarding');
  {
    const f = stub(), env = { ...ENV, APEX_RPM: '0' };
    let reads = 0, cancelled = false;
    const chunk = new Uint8Array(1024 * 1024).fill(0x20);
    const stream = new ReadableStream({
      pull(c) { reads++; c.enqueue(chunk); if (reads === 16) c.close(); },
      cancel() { cancelled = true; },
    });
    const request = req('/api/apex/gemini/generate?model=gemini-3-flash-preview',
      { method: 'POST', body: stream, duplex: 'half' });
    const r = await handleApex(request, env, f);
    ok('an oversized chunked body is rejected before Google', r.status === 413 && f.calls.length === 0, String(r.status));
    ok('the unread remainder is cancelled instead of buffered', cancelled && reads < 16, `${reads} chunks, cancelled ${cancelled}`);

    const sent = body({ contents: [{ role: 'user', parts: [{ text: 'µ — اردو 🫀' }] }] });
    const bytes = new TextEncoder().encode(sent);
    let at = 0;
    const small = new ReadableStream({
      pull(c) { if (at === bytes.length) c.close(); else c.enqueue(bytes.slice(at, ++at)); },
    });
    const good = stub();
    const accepted = await handleApex(req('/api/apex/gemini/generate?model=gemini-3-flash-preview',
      { method: 'POST', body: small, duplex: 'half' }), env, good);
    ok('UTF-8 split across chunks is forwarded byte for byte',
       accepted.status === 200 && good.calls.length === 1 && good.calls[0].opts.body === sent, String(accepted.status));
  }

  head('what it attaches, and what it never sends back');
  {
    const f = stub();
    const r = await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview'), ENV, f);
    const call = f.calls[0];
    ok('the request went to the streaming endpoint for that model',
       /\/gemini-3-flash-preview:streamGenerateContent\?alt=sse$/.test(call.url), call.url);
    ok('with the server-side key attached',
       call.opts.headers['x-goog-api-key'] === 'AQ.server-side-secret');
    /* The browser must never be able to read the key back out of a response. */
    const echoed = [...(r.headers || new Headers()).keys ? r.headers.keys() : []];
    ok('and the key is not echoed to the browser in any header',
       !echoed.some(h => /goog-api-key|authorization/i.test(h)), echoed.join(', '));
    /* "Not buffered" is not directly observable from outside, so the claim is
       made two ways: the Worker never awaited the upstream body (it hands back
       a stream, not a string), and what arrives is byte-identical. */
    ok('the reply comes back as a stream rather than a collected string',
       r.body && typeof r.body.getReader === 'function', typeof r.body);
    ok('and it arrives intact', (await r.text()) === 'STREAM-BODY');
    ok('and keeps the content type the SSE reader expects',
       r.headers.get('content-type') === 'text/event-stream', r.headers.get('content-type'));
  }

  head('one request may generate only one candidate');
  {
    const env = { ...ENV, APEX_RPM: '0' };
    const route = '/api/apex/gemini/generate?model=gemini-3-flash-preview';
    for (const value of [2, 8, 0, -1, 1.5, '8', null]) {
      const f = stub();
      const r = await handleApex(post(route, body({ generationConfig: { maxOutputTokens: 2000, candidateCount: value } })), env, f);
      const message = (await r.json().catch(() => ({}))).error?.message || '';
      ok(`candidateCount ${JSON.stringify(value)} is refused before Google`,
         r.status === 400 && /candidateCount/.test(message) && f.calls.length === 0, String(r.status));
    }
    for (const cfg of [
      '"maxOutputTokens":2000,"candidateCount":1,"candidateCount":8',
      '"maxOutputTokens":2000,"candidateCount":1,"candidate\\u0043ount":8',
    ]) {
      const f = stub();
      const r = await handleApex(post(route, '{"generationConfig":{' + cfg + '}}'), env, f);
      ok('ambiguous candidateCount keys are refused before Google', r.status === 400 && f.calls.length === 0, String(r.status));
    }
    /* Protobuf JSON accepts original snake_case field names as well as camelCase.
       Refuse the alias rather than letting it evade or conflict with the cap. */
    for (const cfg of [{ maxOutputTokens: 2000, candidate_count: 8 },
      { maxOutputTokens: 2000, candidateCount: 1, candidate_count: 8 }]) {
      const f = stub();
      const r = await handleApex(post(route, body({ generationConfig: cfg })), env, f);
      ok('the protobuf candidate_count alias cannot bypass the single-answer rule',
         r.status === 400 && f.calls.length === 0, String(r.status));
    }
    for (const cfg of [{ maxOutputTokens: 2000 }, { maxOutputTokens: 2000, candidateCount: 1 },
      { maxOutputTokens: 2000, thinkingConfig: { thinkingBudget: 0 } }]) {
      const f = stub(), sent = body({ generationConfig: cfg });
      const r = await handleApex(post(route, sent), env, f);
      ok('a single candidate or a thinking budget is forwarded intact',
         r.status === 200 && f.calls.length === 1 && f.calls[0].opts.body === sent, String(r.status));
    }
    {
      const f = stub();
      const r = await handleApex(post(route, body({ generationConfig: { maxOutputTokens: 2000, responseSchema: { type: 'OBJECT' } } })), env, f);
      ok('a generationConfig field Apex does not send is refused before Google', r.status === 400 && f.calls.length === 0, String(r.status));
    }
    {
      const f = stub();
      const r = await handleApex(post(route, body({ cachedContent: 'cachedContents/demo' })), env, f);
      ok('a top-level field Apex does not send is refused before Google', r.status === 400 && f.calls.length === 0, String(r.status));
    }
  }

  head('the body is forwarded, not rebuilt');
  {
    /* Every line that rebuilt a turn would be a line that could drop an image
       or break a thought-signature round trip. */
    const f = stub();
    const sent = body({ tools: [{ functionDeclarations: [{ name: 'search_bank' }] }] });
    await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview', sent), ENV, f);
    const got = JSON.parse(f.calls[0].opts.body);
    ok('the conversation arrives at Google unchanged',
       JSON.stringify(got.contents) === JSON.stringify(JSON.parse(sent).contents));
    ok('and so do the tools', got.tools[0].functionDeclarations[0].name === 'search_bank');
    ok('and the system instruction', got.systemInstruction.parts[0].text === 'you are apex');
  }

  head('the output clamp, which is what bounds the bill');
  {
    const f = stub();
    const greedy = body({ generationConfig: { maxOutputTokens: 900000 } });
    await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview', greedy), ENV, f);
    const got = JSON.parse(f.calls[0].opts.body);
    ok('an inflated maxOutputTokens is clamped', got.generationConfig.maxOutputTokens === 4096,
       String(got.generationConfig.maxOutputTokens));
    ok('and the rest of the request survives the rewrite',
       got.contents[0].parts[0].text === 'hello' && got.systemInstruction.parts[0].text === 'you are apex');

    const f2 = stub();
    await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview', body()), ENV, f2);
    ok('a reasonable one is left alone',
       JSON.parse(f2.calls[0].opts.body).generationConfig.maxOutputTokens === 2000);

    /* A note quoting the literal text must not be rewritten — that would
       corrupt the fellow's own prose on its way to the model. */
    const f3 = stub();
    const quoting = JSON.stringify({
      systemInstruction: { parts: [{ text: 'x' }] },
      generationConfig: { maxOutputTokens: 2000 },
      contents: [{ role: 'user', parts: [{ text: 'my note says "maxOutputTokens": 99999 somewhere' }] }],
    });
    await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview', quoting), ENV, f3);
    ok('a note that quotes the field is not rewritten',
       /"maxOutputTokens": 99999 somewhere/.test(JSON.parse(f3.calls[0].opts.body).contents[0].parts[0].text));

    /* THE CHECK ABOVE PASSED FOR A REASON THAT WAS NOT THE ANCHORING. JSON
       escapes a quote inside a string as \\", so "generationConfig" with bare
       quotes cannot occur inside prose — the old indexOf anchor could not be
       fooled by a note no matter what it said, and the comment crediting
       anchoring for that was describing the wrong mechanism.

       Where it DID break is a whole string VALUE, which is not escaped: a
       message whose text is exactly "generationConfig" puts a real token in
       the body. indexOf stopped there, the next { was an unrelated object, and
       the request was refused 400 — the fellow's own question rejected because
       of one word in it. Reproduced at 400 before the fix, against the control
       below which differs only in that word. */
    const withWord = JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: 'generationConfig' }, { text: 'what is it?' }] }],
      generationConfig: { maxOutputTokens: 900000 },
    });
    const fWord = stub();
    const rWord = await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview', withWord), ENV, fWord);
    ok('a message that is exactly the field name is not refused', rWord.status === 200, String(rWord.status));
    ok('and it is still clamped correctly',
       fWord.calls.length === 1 &&
       JSON.parse(fWord.calls[0].opts.body).generationConfig.maxOutputTokens === 4096,
       fWord.calls.length ? String(JSON.parse(fWord.calls[0].opts.body).generationConfig.maxOutputTokens) : 'never sent');
    ok('and the message itself is untouched',
       fWord.calls.length === 1 &&
       JSON.parse(fWord.calls[0].opts.body).contents[0].parts[0].text === 'generationConfig');

    /* The control: identical shape, one word different. If this ever fails the
       one above proves nothing. */
    const control = JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: 'aortic stenosis' }, { text: 'what is it?' }] }],
      generationConfig: { maxOutputTokens: 900000 },
    });
    const fCtrl = stub();
    const rCtrl = await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview', control), ENV, fCtrl);
    ok('the same request without that word behaves identically', rCtrl.status === 200, String(rCtrl.status));

    /* A nested key must not be mistaken for the real one. Here the only
       top-level generationConfig comes second, and the first is a key of an
       object inside contents — depth, not position, is what tells them apart. */
    const nested = JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: 'x' }], meta: { generationConfig: { maxOutputTokens: 7 } } }],
      generationConfig: { maxOutputTokens: 900000 },
    });
    const fNest = stub();
    await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview', nested), ENV, fNest);
    const sentNest = JSON.parse(fNest.calls[0].opts.body);
    ok('a nested generationConfig is not mistaken for the top-level one',
       sentNest.generationConfig.maxOutputTokens === 4096, String(sentNest.generationConfig.maxOutputTokens));
    ok('and the nested one is left exactly as the caller wrote it',
       sentNest.contents[0].meta.generationConfig.maxOutputTokens === 7,
       String(sentNest.contents[0].meta.generationConfig.maxOutputTokens));

    /* THIS USED TO ASSERT A REFUSAL, AND THE REFUSAL WAS WRONG. The rule was
       "generationConfig must be inside the 64 KB head window or the request is
       rejected", on the stated grounds that the app always puts it first. The
       app does not: the streaming body is systemInstruction, tools,
       generationConfig, contents — and systemInstruction carries the system
       prompt plus every retrieved note clipped at 4000 characters plus memory.
       A heavy grounded turn is past 64 KB, so the edge was rejecting its own
       client's real traffic.

       What actually protects the bill is the clamp, not the window. So a
       buried generationConfig is now found and clamped. The property under
       test is the one that always mattered: nothing gets through unclamped. */
    const f4 = stub();
    const buried = '{"contents":[{"role":"user","parts":[{"text":"' + 'y'.repeat(70 * 1024) +
                   '"}]}],"generationConfig":{"maxOutputTokens":900000}}';
    const r4 = await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview', buried), ENV, f4);
    ok('a generationConfig past the head window is still found', f4.calls.length === 1, String(r4.status));
    ok('and clamped rather than let through',
       f4.calls.length === 1 && /"maxOutputTokens":4096/.test(f4.calls[0].opts.body) &&
       !/900000/.test(f4.calls[0].opts.body));

    /* A grounded turn, shaped the way the app actually shapes one. */
    const f5 = stub();
    const grounded = '{"systemInstruction":{"parts":[{"text":"' + 'note. '.repeat(14000) +
                     '"}]},"tools":[],"generationConfig":{"maxOutputTokens":2000},' +
                     '"contents":[{"role":"user","parts":[{"text":"what is takotsubo?"}]}]}';
    const r5 = await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview', grounded), ENV, f5);
    ok('a real grounded turn with 80 KB of notes is forwarded, not refused',
       r5.status === 200 && f5.calls.length === 1, String(r5.status));
    ok('and reaches Google byte-for-byte, since it asked for no more than allowed',
       f5.calls.length === 1 && f5.calls[0].opts.body === grounded);
  }

  head('the model list, so the menu comes from the live key');
  {
    const f = stub({ status: 200, body: '{"models":[]}', headers: new Map([['content-type', 'application/json']]) });
    const r = await handleApex(req('/api/apex/gemini/models'), ENV, f);
    ok('it reaches ListModels with the server key', /\/v1beta\/models\?pageSize=200$/.test(f.calls[0].url),
       f.calls[0].url);
    ok('with the secret attached there too', f.calls[0].opts.headers['x-goog-api-key'] === 'AQ.server-side-secret');
    ok('and comes back as JSON', r.status === 200 && r.headers.get('content-type') === 'application/json');
    const f2 = stub();
    await handleApex(req('/api/apex/gemini/models?pageToken=abc'), ENV, f2);
    ok('pagination is carried through', /pageToken=abc/.test(f2.calls[0].url), f2.calls[0].url);
  }

  head('failures are reported, not swallowed');
  {
    const f = stub({ status: 429, body: '{"error":{"message":"quota"}}',
                     headers: new Map([['content-type', 'application/json'], ['retry-after', '2']]) });
    const r = await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview'), ENV, f);
    ok('an upstream status is preserved, so the app can explain it', r.status === 429, String(r.status));
    ok('the upstream Retry-After reaches the client unchanged', r.headers.get('retry-after') === '2');
    /* apiError() in the app reads .error.message; a thrown fetch must still
       produce that shape rather than an empty 502. */
    const env2 = { ...ENV, ASSETS: { fetch: () => ({ status: 200 }) } };
    const bad = { ...env2 };
    /* Google is down; Access's keys are not. The global fetch still answers the
       team's certs URL, so the request gets past the gate on its own merits and
       what fails is the call this check is about. */
    google = async () => { throw new Error('network down'); };
    const r2 = await worker.fetch(post('/api/apex/gemini/stream?model=gemini-3-flash-preview'), bad);
    google = null;
    const j2 = await r2.json();
    ok('and a network failure is a 502 in Google\'s own error shape',
       r2.status === 502 && typeof j2.error.message === 'string', j2.error.message);
  }

  head('a provider\'s refusal never carries the hosted key to the caller');
  {
    /* Google's refusal of a suspended key quotes the key, in the message and again in the error's details, and the
       app shows a relay 403 in the provider's own words: a guest would read the owner's key. A key saved with a line
       break after it is sent, and quoted back, without it. */
    const key = 'AQ.quoted-back_1-secret', claudeKey = 'sk-fixture-quoted-back';
    const refusal = k => JSON.stringify({ error: { code: 403, status: 'PERMISSION_DENIED',
      message: `Permission denied: Consumer 'api_key:${k}' has been suspended.`,
      details: [{ reason: 'CONSUMER_SUSPENDED', metadata: { containerInfo: 'api_key:' + k, service: 'generativelanguage.googleapis.com' } }] } });
    const answer = (text, status = 403) => async () => new Response(text, { status, headers: { 'content-type': 'application/json', 'retry-after': '7' } });
    const claudeBody = JSON.stringify({ max_tokens: 9, messages: [{ role: 'user', content: 'x' }] });
    for (const [label, path, init, k, env] of [
      ['a Gemini stream', '/api/apex/gemini/stream?model=gemini-3-flash-preview', { method: 'POST', body: body() }, key, { GEMINI_API_KEY: key }],
      ['a Gemini answer', '/api/apex/gemini/generate?model=gemini-3-flash-preview', { method: 'POST', body: body() }, key, { GEMINI_API_KEY: key + '\n' }],
      ['the Gemini model list', '/api/apex/gemini/models', {}, key, { GEMINI_API_KEY: key }],
      ['a Claude answer', '/api/apex/claude/generate?model=claude-sonnet-4-5', { method: 'POST', body: claudeBody }, claudeKey, { ANTHROPIC_API_KEY: claudeKey }],
      ['the Claude model list', '/api/apex/claude/models', {}, claudeKey, { ANTHROPIC_API_KEY: claudeKey }],
    ]) {
      const r = await handleApex(req(path, init), { ...ENV, APEX_RPM: '0', ...env }, answer(refusal(k)));
      const text = await r.text();
      let j = null; try { j = JSON.parse(text); } catch (_) {}
      ok(`${label}: the key is taken out of the message and the details`, !text.includes(k) && text.split('[redacted]').length === 3, text.slice(0, 120));
      ok(`${label}: the rest of the refusal is as the provider wrote it`, r.status === 403 && !!j && j.error.status === 'PERMISSION_DENIED' &&
        /has been suspended/.test(j.error.message) && j.error.details[0].metadata.service === 'generativelanguage.googleapis.com', String(r.status));
    }
    const plain = '{"error":{"message":"quota","details":[{"retryDelay":"9s"}]}}';
    const same = await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview'), { ...ENV, APEX_RPM: '0' }, answer(plain, 429));
    ok('a refusal without the key is passed on byte for byte, with its status and Retry-After',
       same.status === 429 && same.headers.get('retry-after') === '7' && (await same.text()) === plain, String(same.status));
    /* The cap is on what is read, so the body here never ends: reading it all would not return. */
    let pulls = 0, stopped = false;
    const endless = new ReadableStream({ pull(c) { if (++pulls > 500) c.error(new Error('read past the cap')); else c.enqueue(new Uint8Array(4096).fill(120)); }, cancel() { stopped = true; } });
    const huge = await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview'), { ...ENV, APEX_RPM: '0' }, async () => new Response(endless, { status: 500 }));
    const said = await huge.json().catch(() => null);
    ok('a refusal that does not end is cut off, and still answered in the error shape with its status',
       huge.status === 500 && stopped && pulls < 100 && !!said && typeof said.error.message === 'string', `${huge.status}, ${pulls} reads`);
  }

  head('the rate limiter, which is a speed bump and says so');
  {
    const f = stub();
    const env = { ...ENV, APEX_RPM: '3' };
    /* Its OWN identity, not the file's shared one. Buckets are keyed on `who`,
       and `who` now prefers the Access identity over the connecting IP — so a
       burst test sharing the default identity counts against every other test
       in this file and starts already spent. It is also the more realistic
       key: behind Access, one person on two networks is one caller. */
    const burst = await sign(claims({ email: 'burst@example.org' }));
    const mk = () => handleApex(new Request('https://systole.pages.dev/api/apex/gemini/stream?model=gemini-3-flash-preview',
      { method: 'POST', body: body(),
        headers: { 'cf-access-jwt-assertion': burst,
                   'cf-connecting-ip': '203.0.113.9' } }), env, f);
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await mk()).status);
    ok('a burst past the limit is refused', codes.filter(c => c === 429).length >= 1, codes.join(','));
    ok('and the ones under it went through', codes.filter(c => c === 200).length === 3, codes.join(','));
  }

  head('with a D1 database bound, every isolate counts against one table');
  {
    /* A stand-in for D1: one table in memory, the three statements the Worker sends, and a switch that makes every
       statement fail. Rows are keyed who|minute, as the table's primary key is. */
    const d1 = (opts = {}) => {
      const rows = new Map(), log = [];
      return { rows, log, prepare(sql) {
        const st = { args: [], bind(...a) { st.args = a; return st; },
          async run() { log.push(sql.split(' ')[0]); if (opts.fail) throw new Error('D1 is down');
            if (/^DELETE/.test(sql)) for (const k of [...rows.keys()]) if (+k.split('|')[1] < st.args[0]) rows.delete(k);
            return { success: true }; },
          async first() { log.push(sql.split(' ')[0]); if (opts.fail) throw new Error('D1 is down');
            const k = st.args[0] + '|' + st.args[1], n = (rows.get(k) || 0) + 1; rows.set(k, n); return { n }; } };
        return st; } };
    };
    const f = stub();
    const mk = async (who, env) => handleApex(new Request('https://systole.pages.dev/api/apex/gemini/stream?model=gemini-3-flash-preview',
      { method: 'POST', body: body(), headers: { 'cf-access-jwt-assertion': await sign(claims({ email: who })) } }), env, f);

    /* Another isolate has already spent this caller's minute: the table says 2 of 2. This isolate has never seen them. */
    const shared = d1(), now = Math.floor(Date.now() / 60000);
    for (const m of [now, now + 1]) shared.rows.set('elsewhere@example.org|' + m, 2);
    shared.rows.set('elsewhere@example.org|' + (now - 5), 9);
    const r1 = await mk('elsewhere@example.org', { ...ENV, APEX_RPM: '2', APEX_DB: shared });
    ok('a caller another isolate has already counted to the limit is refused here, on their first request here', r1.status === 429, String(r1.status));
    ok('the count is one upsert in the table, made on first use, and old minutes are swept',
       shared.log.includes('CREATE') && shared.log.includes('INSERT') && shared.log.includes('DELETE') && !shared.rows.has('elsewhere@example.org|' + (now - 5)),
       shared.log.join(','));
    const fresh = d1(), codes = [];
    for (let i = 0; i < 3; i++) codes.push((await mk('fresh-d1@example.org', { ...ENV, APEX_RPM: '2', APEX_DB: fresh })).status);
    ok('a caller the table has not seen gets the limit and no more', codes.join() === '200,200,429', codes.join());

    /* The database fails: the isolate's own limiter answers, so the key is neither left open nor the tutor taken down. */
    const down = d1({ fail: true }), dcodes = [];
    for (let i = 0; i < 2; i++) dcodes.push((await mk('d1-down@example.org', { ...ENV, APEX_RPM: '1', APEX_DB: down })).status);
    ok('if the database fails, the isolate\'s own limiter still answers: the first goes through, the next is refused',
       dcodes.join() === '200,429', dcodes.join());
    ok('and an APEX_DB that is not a database is ignored, not trusted', (await mk('not-a-db@example.org', { ...ENV, APEX_RPM: '1', APEX_DB: 'yes' })).status === 200);
  }

  head('the model name is a model name, whatever APEX_MODELS says');
  /* The model is interpolated into a URL path. The DEFAULT regex is anchored
     and refuses anything structural, but APEX_MODELS exists precisely so an
     operator can replace it — and "gemini-" is the obvious thing to write to
     widen the allowlist. Unanchored, it let a model of
     "gemini-2.5-flash/../../../v1beta/tunedModels/private" through, and the
     URL normalised to a different Google endpoint reached with this
     deployment's key attached. The shape check must not be delegable. */
  {
    const traversal = 'gemini-2.5-flash/../../../v1beta/tunedModels/private';
    const loose = { ...ENV, APEX_RPM: '0', APEX_MODELS: 'gemini-' };
    let reached = null;
    const spy = async (url) => { reached = url; return new Response('ok', { status: 200 }); };
    const r = await handleApex(new Request(
      'https://systole.pages.dev/api/apex/gemini/stream?model=' + encodeURIComponent(traversal),
      { method: 'POST', body: body(), headers: ACCESS }), loose, spy);
    ok('a widened allowlist still cannot admit a path', r.status === 400, String(r.status));
    ok('and no request left for anywhere', reached === null, String(reached));

    /* The widened allowlist must still do its actual job. */
    let ok2 = null;
    const spy2 = async (url) => { ok2 = url; return new Response('ok', { status: 200 }); };
    const good = await handleApex(new Request(
      'https://systole.pages.dev/api/apex/gemini/stream?model=gemini-9.9-flash',
      { method: 'POST', body: body(), headers: ACCESS }), loose, spy2);
    ok('while a genuine model it was widened for still goes through',
       good.status === 200 && /\/models\/gemini-9\.9-flash:/.test(ok2 || ''), String(good.status));

    for (const bad of ['gemini-x?key=leak', 'gemini-x#frag', 'gemini-x:generateContent', '../etc', '']) {
      const rr = await handleApex(new Request(
        'https://systole.pages.dev/api/apex/gemini/stream?model=' + encodeURIComponent(bad),
        { method: 'POST', body: body(), headers: ACCESS }), loose, async () => new Response('ok'));
      ok(`"${bad || '(empty)'}" is refused`, rr.status === 400, String(rr.status));
    }
  }

  head('the daily table is made once for a binding (review, Low)');
{
  const { DatabaseSync } = require('node:sqlite');
  const counted = () => {
    const sql = new DatabaseSync(':memory:'), made = [];
    const db = { prepare(q) { if (/CREATE TABLE IF NOT EXISTS apex_daily/.test(q)) made.push(q); const stmt = sql.prepare(q);
      return { run: () => stmt.run(), bind: (...a) => ({ first: () => stmt.get(...a), run: () => stmt.run(...a) }) }; } };
    return { db, made };
  };
  const route = '/api/apex/gemini/stream?model=gemini-3-flash-preview';
  const one = counted(), f = stub(), codes = [];
  const env = db => ({ ...ENV, APEX_RPM: '0', APEX_DAILY_LIMIT: '3', APEX_DB: db });
  for (let i = 0; i < 4; i++) codes.push((await handleApex(post(route), env(one.db), f)).status);
  ok('a daily limit of three serves three signed-in requests and then refuses the fourth', codes.join() === '200,200,200,429', codes.join());
  ok('and the daily table was made once for the binding, not on every generation', one.made.length === 1, String(one.made.length));
  const concurrent = counted();
  await Promise.all([1, 2].map(() => handleApex(post(route), env(concurrent.db), f, async () => ({ email: 'same@example.org' }))));
  ok('simultaneous first requests share daily table setup', concurrent.made.length === 1, String(concurrent.made.length));

  const open = { ...env(counted().db), APEX_ALLOW_UNAUTHENTICATED: 'yes', APEX_DAILY_LIMIT: '1' };
  const minute = { ...ENV, APEX_RPM: '1', APEX_DB: counted().db };
  const now = Date.now, at = now();
  Date.now = () => at;
  try {
    const daily = [], rate = [];
    for (const ip of ['192.0.2.1', '192.0.2.1', '192.0.2.2']) {
      const headers = { 'cf-connecting-ip': ip, 'cf-access-authenticated-user-email': daily.length + '@example.org' };
      const request = new Request('https://systole.pages.dev' + route, { method: 'POST', headers, body: body() });
      daily.push((await handleApex(request, open, f)).status);
    }
    ok('the explicit Access bypass counts daily by address despite changing email headers',
       daily.join() === '200,429,200', daily.join());
    for (const payload of ['{', body(), body()]) rate.push((await handleApex(post(route, payload), minute, f)).status);
    ok('a malformed body leaves the minute allowance for a valid request',
       rate.join() === '400,200,429', rate.join());
  } finally { Date.now = now; }
  const other = counted();
  await handleApex(post(route), env(other.db), f);
  ok('a different binding gets its own table', other.made.length === 1, String(other.made.length));
}

head('the output clamp is bounded by the object, not by a character count');
  /* generationConfig was scanned in a fixed 400-character window. Add
     stopSequences or a responseSchema and maxOutputTokens slides out of it,
     and a request carrying a perfectly good value is refused as though it
     carried none. */
  {
    const big = '{"systemInstruction":{},"generationConfig":{"thinkingConfig":{"thinkingBudget":0},"maxOutputTokens":9999},"contents":[{"role":"user","parts":[{"text":"' + 'x'.repeat(500) + '"}]}]}';
    let sent = null;
    const f = async (u, init) => { sent = init && init.body; return new Response('ok', { status: 200 }); };
    const r = await handleApex(new Request(
      'https://systole.pages.dev/api/apex/gemini/stream?model=gemini-3-flash-preview',
      { method: 'POST', body: big, headers: ACCESS }), { ...ENV, APEX_RPM: '0' }, f);
    ok('a generationConfig larger than the old window is not refused', r.status === 200, String(r.status));
    ok('and its maxOutputTokens is still clamped', /"maxOutputTokens":4096/.test(sent || ''),
       (sent || '').slice(-60));
    ok('the padding either side of it is untouched',
       /"thinkingConfig"/.test(sent || '') && /"contents":\[/.test(sent || ''));
  }

  head('the clamp reads the value Google will read, or refuses');
  /* A review found three ways past the clamp, each reproduced against a stub
     before this was written: the value was read as its leading digits, so
     1e5 read as 1 and went upstream as 100,000 tokens; a second
     maxOutputTokens was never looked at; and the first match anywhere in
     generationConfig counted, so a same-named field inside a responseSchema
     could stand in for the real one. */
  {
    const send = async raw => {
      let sent = null;
      const f = async (u, init) => { sent = init && init.body; return new Response('ok', { status: 200 }); };
      const r = await handleApex(new Request(
        'https://systole.pages.dev/api/apex/gemini/stream?model=gemini-3-flash-preview',
        { method: 'POST', body: raw, headers: ACCESS }), { ...ENV, APEX_RPM: '0' }, f);
      return { status: r.status, sent, said: r.status === 200 ? '' : await r.text() };
    };
    const asked = sent => { try { return JSON.parse(sent).generationConfig.maxOutputTokens; } catch (_) { return 'unparsed'; } };
    const C = '"contents":[{"role":"user","parts":[{"text":"x"}]}]';

    const exp = await send(`{"generationConfig":{"maxOutputTokens":1e5},${C}}`);
    ok('1e5 is read as 100,000 and clamped, not as 1 and let through', exp.status === 200 && asked(exp.sent) === 4096,
       `${exp.status}, sent ${asked(exp.sent)}`);
    const frac = await send(`{"generationConfig":{"maxOutputTokens":5.0e3},${C}}`);
    ok('5.0e3 is the whole number 5000, and clamped', frac.status === 200 && asked(frac.sent) === 4096, `${frac.status}, sent ${asked(frac.sent)}`);
    for (const [label, v] of [['a fraction', '1500.5'], ['zero', '0'], ['a negative', '-5'],
                              ['a string Google would still parse as a number', '"100000"'], ['a number with junk after it', '100000x']]) {
      const r = await send(`{"generationConfig":{"maxOutputTokens":${v}},${C}}`);
      ok(`${label} (${v}) is refused, not reinterpreted`, r.status === 400 && r.sent === null, `${r.status}, sent ${r.sent === null ? 'nothing' : asked(r.sent)}`);
    }

    for (const [label, cfg] of [['2000 then 100000', '"maxOutputTokens":2000,"maxOutputTokens":100000'],
                                ['100000 then 2000', '"maxOutputTokens":100000,"maxOutputTokens":2000']]) {
      const r = await send(`{"generationConfig":{${cfg}},${C}}`);
      ok(`maxOutputTokens twice (${label}) is refused, whichever copy a parser keeps`, r.status === 400 && r.sent === null && /appears 2 times/.test(r.said), `${r.status} ${r.said.slice(0, 80)}`);
    }
    const twoCfg = await send(`{"generationConfig":{"maxOutputTokens":2000},${C},"generationConfig":{"maxOutputTokens":100000}}`);
    ok('generationConfig twice is refused', twoCfg.status === 400 && twoCfg.sent === null, String(twoCfg.status));
    const escaped = await send(`{"generationConfig":{"maxOutputTokens":2000},${C},"generation\\u0043onfig":{"maxOutputTokens":100000}}`);
    ok('a second generationConfig spelled with an escape is refused, not missed', escaped.status === 400 && escaped.sent === null, String(escaped.status));
    const escKey = await send(`{"generationConfig":{"maxOutputTokens":2000,"maxOutput\\u0054okens":100000},${C}}`);
    ok('and so is a second maxOutputTokens spelled that way', escKey.status === 400 && escKey.sent === null, String(escKey.status));

    const nestedCfg = '"thinkingConfig":{"maxOutputTokens":5}';
    const nested = await send(`{"generationConfig":{${nestedCfg},"maxOutputTokens":900000},${C}}`);
    ok('a same-named field inside thinkingConfig does not stand in for the real one', nested.status === 200 && asked(nested.sent) === 4096,
       `${nested.status}, sent ${asked(nested.sent)}`);
    ok('and is itself left as written', nested.sent !== null && JSON.parse(nested.sent).generationConfig.thinkingConfig.maxOutputTokens === 5);
    const onlyNested = await send(`{"generationConfig":{${nestedCfg}},${C}}`);
    ok('with no real one beside it, it is refused as missing', onlyNested.status === 400 && onlyNested.sent === null, String(onlyNested.status));
    const cached = await send(`{"cachedContent":"cachedContents/demo","generationConfig":{"maxOutputTokens":2000},${C}}`);
    ok('cachedContent is refused and nothing is forwarded', cached.status === 400 && cached.sent === null, String(cached.status));

    const trailing = await send(`{"generationConfig":{"maxOutputTokens":2000},${C}}{"generationConfig":{"maxOutputTokens":100000}}`);
    ok('a second object after the first is refused', trailing.status === 400 && trailing.sent === null, String(trailing.status));
    const spaced = await send(`{ "generationConfig" : { "maxOutputTokens" : 900000 } , ${C} }`);
    ok('whitespace around the colon is still a key, and still clamped', spaced.status === 200 && asked(spaced.sent) === 4096, `${spaced.status}, sent ${asked(spaced.sent)}`);
  }

  head('the relay carries the app\'s own tools and no hosted Google tool');
  /* Google bills its hosted tools (search grounding, code execution, URL
     context, maps) on top of tokens, against the deployment's key. The app
     only ever sends functionDeclarations, so anything else is refused before
     it is forwarded. The Claude route already refuses hosted tools. */
  {
    const send = async raw => {
      let sent = null;
      const f = async (u, init) => { sent = init && init.body; return new Response('ok', { status: 200 }); };
      const r = await handleApex(new Request(
        'https://systole.pages.dev/api/apex/gemini/stream?model=gemini-3-flash-preview',
        { method: 'POST', body: raw, headers: ACCESS }), { ...ENV, APEX_RPM: '0' }, f);
      return { status: r.status, sent };
    };
    const G = '"generationConfig":{"maxOutputTokens":2000},"contents":[{"role":"user","parts":[{"text":"x"}]}]';
    const own = await send(`{"tools":[{"functionDeclarations":[{"name":"get_misses"}]}],${G}}`);
    ok('the app\'s own functionDeclarations are forwarded', own.status === 200 && own.sent !== null && /get_misses/.test(own.sent), String(own.status));
    for (const [label, tools] of [['googleSearch', '[{"googleSearch":{}}]'], ['google_search', '[{"google_search":{}}]'],
                                  ['codeExecution', '[{"codeExecution":{}}]'], ['urlContext', '[{"urlContext":{}}]'],
                                  ['a hosted tool beside the app\'s own', '[{"functionDeclarations":[],"googleSearch":{}}]'],
                                  ['a hosted tool in a second entry', '[{"functionDeclarations":[]},{"codeExecution":{}}]'],
                                  ['a hosted key spelled with an escape', '[{"google\\u0053earch":{}}]'],
                                  ['tools that is not a list', '{"googleSearch":{}}']]) {
      const r = await send(`{"tools":${tools},${G}}`);
      ok(`${label} is refused and nothing is forwarded`, r.status === 400 && r.sent === null, `${r.status}, ${r.sent === null ? 'nothing sent' : 'forwarded'}`);
    }
    for (const [label, pair] of [['own then hosted', '"tools":[{"functionDeclarations":[]}],"tools":[{"googleSearch":{}}]'],
                                 ['hosted then own', '"tools":[{"googleSearch":{}}],"tools":[{"functionDeclarations":[]}]']]) {
      const r = await send(`{${pair},${G}}`);
      ok(`tools twice (${label}) is refused, whichever copy a parser keeps`, r.status === 400 && r.sent === null, String(r.status));
    }
  }

  head('the clamp is not stepped round by a field\'s proto name');
  /* Google's JSON reads generation_config and max_output_tokens as well as the
     camelCase names, so either beside the clamped one would set the budget. */
  {
    const send = async raw => {
      let sent = null;
      const f = async (u, init) => { sent = init && init.body; return new Response('ok', { status: 200 }); };
      const r = await handleApex(new Request(
        'https://systole.pages.dev/api/apex/gemini/stream?model=gemini-3-flash-preview',
        { method: 'POST', body: raw, headers: ACCESS }), { ...ENV, APEX_RPM: '0' }, f);
      return { status: r.status, sent };
    };
    const C = '"contents":[{"role":"user","parts":[{"text":"x"}]}]';
    const inner = await send(`{"generationConfig":{"maxOutputTokens":100,"max_output_tokens":65536},${C}}`);
    ok('max_output_tokens beside maxOutputTokens is refused and nothing is forwarded', inner.status === 400 && inner.sent === null, `${inner.status}, ${inner.sent === null ? 'nothing sent' : 'forwarded'}`);
    const outer = await send(`{"generationConfig":{"maxOutputTokens":100},"generation_config":{"maxOutputTokens":65536},${C}}`);
    ok('generation_config beside generationConfig is refused and nothing is forwarded', outer.status === 400 && outer.sent === null, `${outer.status}, ${outer.sent === null ? 'nothing sent' : 'forwarded'}`);
  }

  head('a typo in a dashboard field does not disable a safeguard');
  /* All three of these are strings typed into a Cloudflare settings field, and
     each used to fail differently and quietly:
       APEX_RPM         +"twenty" is NaN and NaN > 0 is false, so the limiter
                        was skipped entirely — a rate limit that stops limiting
                        and looks no different from one that works.
       APEX_MAX_OUTPUT  NaN was written into the body as "maxOutputTokens":NaN,
                        which is not valid JSON, so every request failed at
                        Google with nothing useful said about why.
       APEX_MODELS      new RegExp() threw, the outer handler caught it, and it
                        surfaced as "Could not reach Google" — blaming Google
                        for a typo in your own settings. */
  {
    const codes = [];
    for (let i = 0; i < 25; i++) {
      const r = await handleApex(new Request('https://systole.pages.dev/api/apex/gemini/stream?model=gemini-3-flash-preview',
        { method: 'POST', body: body(), headers: { ...ACCESS, 'cf-connecting-ip': '198.51.100.7' } }),
        { ...ENV, APEX_RPM: 'twenty' }, stub());
      codes.push(r.status);
    }
    ok('a non-numeric APEX_RPM falls back to the default instead of switching the limiter off',
       codes.includes(429), `${codes.filter(c => c === 200).length} ok, ${codes.filter(c => c === 429).length} limited`);

    let sent = null;
    const spy = async (u, i) => { sent = i && i.body; return new Response('ok', { status: 200 }); };
    /* Asks for more than the default, so "fell back to the default" and "passed the request through" differ.
       A request never forwarded leaves sent null, and !/NaN/.test('') and JSON.parse(null) both pass on that —
       so both checks first require that a body was sent. */
    await handleApex(new Request('https://systole.pages.dev/api/apex/gemini/stream?model=gemini-3-flash-preview',
      { method: 'POST', body: body({ generationConfig: { maxOutputTokens: 8000 } }), headers: ACCESS }), { ...ENV, APEX_RPM: '0', APEX_MAX_OUTPUT: '2k' }, spy);
    ok('a non-numeric APEX_MAX_OUTPUT never reaches the body as NaN', typeof sent === 'string' && sent.length > 0 && !/NaN/.test(sent),
       typeof sent === 'string' ? sent.slice(0, 70) : 'nothing was forwarded');
    let fwd = null; try { fwd = JSON.parse(sent); } catch (_) {}
    ok('so what is forwarded is valid JSON, capped at the default of 4096',
       !!fwd && typeof fwd === 'object' && fwd.generationConfig.maxOutputTokens === 4096, fwd ? JSON.stringify(fwd.generationConfig) : String(fwd));

    const r = await worker.fetch(new Request('https://systole.pages.dev/api/apex/gemini/stream?model=gemini-3-flash-preview',
      { method: 'POST', body: body(), headers: ACCESS }),
      { ...ENV, APEX_RPM: '0', APEX_MODELS: 'gemini-([a-z', ASSETS: { fetch: async () => new Response('site') } });
    const msg = (await r.json()).error.message;
    ok('a malformed APEX_MODELS names the variable rather than blaming Google',
       /APEX_MODELS/.test(msg) && !/reach Google/.test(msg), `${r.status} ${msg.slice(0, 60)}`);

    /* And a good configuration is untouched by any of it. */
    let good = null;
    const spy2 = async (u, i) => { good = i && i.body; return new Response('ok', { status: 200 }); };
    const okr = await handleApex(new Request('https://systole.pages.dev/api/apex/gemini/stream?model=gemini-3-flash-preview',
      { method: 'POST', body: body(), headers: ACCESS }), { ...ENV, APEX_RPM: '0', APEX_MAX_OUTPUT: '500' }, spy2);
    ok('a valid APEX_MAX_OUTPUT still clamps to exactly that',
       okr.status === 200 && /"maxOutputTokens":500/.test(good || ''), (good || '').slice(0, 60));
    const zeroFetch = stub();
    const zero = await handleApex(new Request('https://systole.pages.dev/api/apex/gemini/stream?model=gemini-3-flash-preview',
      { method: 'POST', body: body(), headers: ACCESS }), { ...ENV, APEX_RPM: '0', APEX_MAX_OUTPUT: '0' }, zeroFetch);
    ok('APEX_MAX_OUTPUT=0 refuses the generation and does not call the provider',
       zero.status === 403 && zeroFetch.calls.length === 0, String(zero.status));
  }

  head('it will not hand out the key to a caller it cannot name');
{
  /* THE FINDING THIS CLOSES. The Access identity used to be READ and never
     REQUIRED: `who` fell back to the connecting IP and then to 'anon', and the
     request went through either way. The entire protection was a sentence in a
     comment telling the deployer to put Cloudflare Access in front. A project
     deployed without that policy was a public proxy to the owner's Gemini key.

     These checks are what make the protection a property of the code rather
     than of the deployment. */
  const f = stub();
  /* APEX_RPM '0' throughout this block: the limiter is a shared in-memory
     bucket across the whole file, and none of these checks are about it. */
  const NORATE = { ...ENV, APEX_RPM: '0' };
  const r = await handleApex(anonPost('/api/apex/gemini/stream?model=gemini-3-flash-preview'), NORATE, f);
  ok('an unauthenticated request is refused', r.status === 403, String(r.status));
  ok('and Google is never called for it', f.calls.length === 0, String(f.calls.length));
  const said = await r.json();
  ok('and the refusal says how to fix it, both ways',
     /Cloudflare Access/.test(said.error.message) && /APEX_ALLOW_UNAUTHENTICATED/.test(said.error.message),
     String(said.error.message).slice(0, 80));

  /* The escape hatch exists for wrangler dev and for a deployment kept private
     by other means — but it must be typed on purpose. */
  const f2 = stub();
  const r2 = await handleApex(anonPost('/api/apex/gemini/stream?model=gemini-3-flash-preview'),
    { ...NORATE, APEX_ALLOW_UNAUTHENTICATED: 'yes' }, f2);
  ok('an explicit opt-out lets an unauthenticated request through', r2.status === 200, String(r2.status));

  /* And it is the WORD that opts out, not merely the variable existing. A
     deployer who sets it to "no", "false" or "0" meaning to disable it would
     otherwise have switched the protection off with the opposite word. */
  for (const v of ['no', 'false', '0', '', 'true', '1']) {
    const f3 = stub();
    const r3 = await handleApex(anonPost('/api/apex/gemini/stream?model=gemini-3-flash-preview'),
      { ...NORATE, APEX_ALLOW_UNAUTHENTICATED: v }, f3);
    ok(`APEX_ALLOW_UNAUTHENTICATED="${v}" does not open the gate`, r3.status === 403, String(r3.status));
  }

  const f4 = stub();
  const r4 = await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview'), NORATE, f4);
  ok('an authenticated request is served as before', r4.status === 200, String(r4.status));
}

head('the size cap counts bytes, not characters');
{
  /* MAX_BODY is a byte budget and content-length is measured in bytes, but the
     backstop counted raw.length — UTF-16 code units. Urdu, Arabic, an emoji or
     a µ in a caption encodes to two to four bytes per unit, so a body this
     check believed was under 6 MB could be three times that on the wire. It
     mattered precisely where the header is absent or wrong, which is the only
     case the backstop exists for. */
  const enc = new TextEncoder();
  /* Comfortably under the cap as UTF-16 units, comfortably over it as bytes. */
  const fat = 'ت'.repeat(3.2 * 1024 * 1024);
  const payload = JSON.stringify({
    systemInstruction: { parts: [{ text: fat }] },
    generationConfig: { maxOutputTokens: 2000 },
    contents: [{ role: 'user', parts: [{ text: 'hello' }] }],
  });
  ok('the fixture is the shape the bug needed — short in units, long in bytes',
     payload.length < 6 * 1024 * 1024 && enc.encode(payload).length > 6 * 1024 * 1024,
     `${payload.length} units, ${enc.encode(payload).length} bytes`);

  const f = stub();
  /* No content-length, so the header check cannot catch it and the backstop
     is the only thing standing there — exactly the case it is for. */
  const r = await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview', payload),
    { ...ENV, APEX_RPM: '0' }, f);
  ok('a body over the byte cap is refused', r.status === 413, String(r.status));
  ok('and Google is never called for it', f.calls.length === 0, String(f.calls.length));

  /* The other direction: ordinary ASCII well under the cap still goes through,
     so this is a cap and not a blanket refusal. */
  const f2 = stub();
  const r2 = await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview'),
    { ...ENV, APEX_RPM: '0' }, f2);
  ok('an ordinary request is unaffected', r2.status === 200, String(r2.status));
}


head('role-aware AI quotas and authenticated session identity');
{
  const sql = new (require('node:sqlite').DatabaseSync)(':memory:');
  const db = { prepare(query) {
    const stmt = sql.prepare(query);
    return { run: () => stmt.run(), bind: (...args) => ({
      first: () => stmt.get(...args), run: () => stmt.run(...args)
    }) };
  } };
  const env = { ...ENV, APEX_DB: db, APEX_OWNER_EMAIL: 'owner@example.org',
    APEX_OWNER_LABEL: 'Example owner', APEX_GUEST_RPM: '10', APEX_GUEST_DAILY: '2',
    APEX_OWNER_RPM: '10', APEX_OWNER_DAILY: '4' };
  const route = '/api/apex/gemini/stream?model=gemini-3-flash-preview';
  const f = stub();
  const guestCodes = [];
  for (let i = 0; i < 3; i++) guestCodes.push((await handleApex(post(route), env, f)).status);
  ok('a guest has exactly two successful generation requests', guestCodes.join() === '200,200,429', guestCodes.join());
  const ownerToken = await sign(claims({ email: 'Owner@example.org' }));
  const ownerReq = () => req(route, { method: 'POST', body: body(), headers: { 'cf-access-jwt-assertion': ownerToken } });
  const ownerCodes = [];
  for (let i = 0; i < 5; i++) ownerCodes.push((await handleApex(ownerReq(), env, f)).status);
  ok('owner has a separate higher daily allowance', ownerCodes.join() === '200,200,200,200,429', ownerCodes.join());
  ok('quota refusals never call the provider', f.calls.length === 6, String(f.calls.length));
  sql.exec('DELETE FROM apex_daily');
  const capped = { ...env, APEX_DAILY_LIMIT: '2' };
  const codes = [];
  for (let i = 0; i < 3; i++) codes.push((await handleApex(ownerReq(), capped, f)).status);
  ok('combined policies charge once and respect the lower cap', codes.join() === '200,200,429', codes.join());
  sql.close();
  const unavailable = await handleApex(post(route), { ...env, APEX_DB: undefined }, f);
  ok('strict quotas fail closed if D1 is unavailable', unavailable.status === 503);
  const bypass = await handleApex(anonPost(route), { ...env, APEX_ALLOW_UNAUTHENTICATED: 'yes' }, f);
  ok('configured role mode refuses anonymous override', bypass.status === 403);
  const attribution = await worker.fetch(req('/api/apex/identity'), env);
  const profile = await attribution.json();
  ok('private study attribution receives the verified role and label without caching',
    profile.role === 'guest' && profile.owner === env.APEX_OWNER_LABEL && profile.email === 'fellow@example.org' &&
    attribution.headers.get('Cache-Control') === 'private, no-store');
  /* Exercise the footer shipped by the private build against a real identity response.
     Simulate Settings, role changes and disconnection, including an in-flight response. */
  const noQuotas = await worker.fetch(req('/api/apex/identity'), { ...env, APEX_OWNER_EMAIL: '' });
  const user = await noQuotas.json();
  const source = require('./_source.js').blankComments(require('fs').readFileSync(
    require('path').resolve(__dirname, '../scripts/build-pwa.js'), 'utf8'));
  const footer = source.match(/function showStudyAttribution\(\) \{[\s\S]*?\n\}\n/)[0];
  const events = {}, label = {};
  let opened = false, lookups = 0, mounted = '', role;
  const panel = { appendChild() { mounted = 'settings'; } };
  require('vm').runInNewContext(footer + '\nshowStudyAttribution();', {
    document: {
      body: { appendChild() { mounted = 'body'; } },
      querySelector: sel => opened && sel === '#generalSettings footer' ? panel : null,
      addEventListener(type, fn) { events[type] = fn; },
      createElement: tag => tag === 'span' ? label : { style: {}, setAttribute() {}, appendChild() {}, remove() { mounted = ''; } },
    },
    window: { addEventListener: (type, fn) => { events[type] = fn; } },
    fetch: async url => {
      lookups++;
      return url === '/api/apex/identity' && { ok: noQuotas.ok, json: async () => ({ ...user, role }) };
    },
  });
  await events.online();
  ok('no identity lookup or watermark on study screens', !lookups && !mounted);
  opened = true;
  await events['settings-open']?.();
  ok('attribution mounts inside Settings only', mounted === 'settings');
  ok('with role quotas off the verified identity has no role and still shows the study label',
    user.role === undefined && label.textContent === env.APEX_OWNER_LABEL + ' · Authorized user: fellow@example.org · Private educational use');
  role = 'owner';
  await events.online();
  ok('verified owner sees no attribution', label.textContent === '');
  role = 'guest';
  await events.online();
  ok('guest attribution remains in Settings', label.textContent.includes(user.email));
  events.offline();
  ok('offline clears and detaches the label', !mounted && label.textContent === '');
  const pending = events.online();
  opened = false;
  events['settings-close']?.();
  await pending;
  ok('closing Settings clears identity even during refresh', label.textContent === '');
  /* The identity endpoint is the one place a caller's role is read (the unused /api/apex/session, which answered the same
     question in a drifted shape, is gone: REVIEW-2026-12-14, Low). */
  const spoofed = await worker.fetch(req('/api/apex/identity', { headers: { 'cf-access-authenticated-user-email': 'owner@example.org' } }), env);
  const identity = await spoofed.json();
  ok('identity ignores a spoofed email header', spoofed.status === 200 && identity.email === 'fellow@example.org' && identity.role === 'guest');
  const ownerIdentity = await worker.fetch(req('/api/apex/identity', { headers: { 'cf-access-jwt-assertion': ownerToken } }), env);
  ok('verified owner is identified case-insensitively', (await ownerIdentity.json()).role === 'owner');
  const denied = await worker.fetch(new Request('https://systole.pages.dev/api/apex/identity'), env);
  ok('identity endpoint refuses anonymous callers', denied.status === 403);
  const gone = await worker.fetch(req('/api/apex/session'), env);
  ok('the retired /api/apex/session answers nothing: a 404, with no identity in it', gone.status === 404 && !/fellow@example\.org|owner@example\.org/.test(await gone.text()), String(gone.status));
  const noAssets = { ASSETS: { fetch() { throw new Error('must not reach assets'); } } };
  /* The bank is behind the check the key is behind, including when Access variables are unset. */
  const site = { ASSETS: { fetch: async () => new Response('file') } };
  const file = async (path, extra, headers) => { const r = await worker.fetch(new Request('https://systole.pages.dev' + path, { headers: headers || {} }), { ...env, ...site, ...extra }); return r.status; };
  const bank = ['/content/questions.json', '/content/figures/a.png', '/content%2Fquestions.json', '/Content/questions.json', '//content/refs-seed.json', '/x/../content/questions.json'];
  const refusedAll = []; for (const p of bank) refusedAll.push(await file(p));
  ok('content/ is refused to a request Access did not sign, however the path is written', refusedAll.every(x => x === 403), JSON.stringify(refusedAll));
  ok('and a path encoded twice is still content/', await file('/content%252Fquestions.json') === 403);
  ok('and to one that only names an email', await file(bank[0], {}, { 'cf-access-authenticated-user-email': 'owner@example.org' }) === 403);
  ok('and served to one it did', await file(bank[0], {}, { 'cf-access-jwt-assertion': ownerToken }) === 200);
  /* Pages answers an asset with "public": right for the shell, and not for a file only a signed-in person may have. */
  const paged = { ASSETS: { fetch: async () => new Response('file', { headers: { 'cache-control': 'public, max-age=0, must-revalidate', etag: '"v1"' } }) } };
  const heads = async (path, h) => (await worker.fetch(new Request('https://systole.pages.dev' + path, { headers: h }), { ...env, ...paged })).headers;
  const bankHeads = await heads('/content/questions.json', { 'cf-access-jwt-assertion': ownerToken });
  ok('what content/ answers is private to the person it answered, and is still revalidated by its tag',
     bankHeads.get('cache-control') === 'private, max-age=0, must-revalidate' && bankHeads.get('etag') === '"v1"', bankHeads.get('cache-control'));
  const shellHeads = await heads('/app.js', {});
  ok('the shell keeps the caching Pages gives it', shellHeads.get('cache-control') === 'public, max-age=0, must-revalidate', shellHeads.get('cache-control'));
  const shell = []; for (const p of ['/', '/app.js', '/manifest.webmanifest', '/icons/icon-192.png', '/sw.js']) shell.push(await file(p));
  ok('the shell, its manifest and its icons need no token', shell.every(x => x === 200), JSON.stringify(shell));
  ok('naming half of the application refuses rather than serves', await file(bank[0], { ACCESS_AUD: '' }) === 403);
  ok('a deployment that names no Access application still refuses content/',
     await file(bank[0], { ACCESS_AUD: '', ACCESS_TEAM_DOMAIN: '' }) === 403);
  ok('and the unauthenticated hatch does not open content/',
     await file(bank[0], { APEX_ALLOW_UNAUTHENTICATED: 'yes' }) === 403);
  /* A guest: the page says so to itself in a cookie, and the owner's notes are refused by the signed identity, cookie or no. */
  const guestToken = { 'cf-access-jwt-assertion': await sign(claims()) }, asOwner = { 'cf-access-jwt-assertion': ownerToken };
  const cookies = async (path, h, extra) => (await worker.fetch(new Request('https://systole.pages.dev' + path, { headers: h }), { ...env, ...paged, ...extra })).headers;
  const roleSet = async (path, h, extra) => (await cookies(path, h, extra)).get('set-cookie');
  ok('the page tells a guest\'s app that it is one', /^systole_role=guest; Path=\/; Max-Age=\d+; Secure; SameSite=Lax$/.test(await roleSet('/', guestToken)), await roleSet('/', guestToken));
  ok('by either name of the page', /^systole_role=guest;/.test(await roleSet('/index.html', guestToken) || ''));
  ok('and an owner\'s that it is theirs, however the address is spelled', /^systole_role=owner;/.test(await roleSet('/', asOwner, { APEX_OWNER_EMAIL: ' Owner@Example.org ' }) || ''));
  ok('a page that says a role is that person\'s, not a shared cache\'s', (await cookies('/', guestToken)).get('cache-control') === 'private, max-age=0, must-revalidate');
  ok('no other file says one', await roleSet('/app.js', guestToken) === null && await roleSet('/content/questions.json', guestToken) === null);
  ok('nothing is said to a request nobody signed for, whatever it claims', await roleSet('/', { cookie: 'systole_role=owner', 'cf-access-authenticated-user-email': 'owner@example.org' }) === null);
  ok('with no owner named there are no roles, and one left from before is taken back',
     await roleSet('/', guestToken, { APEX_OWNER_EMAIL: '' }) === null &&
     /^systole_role=; Path=\/; Max-Age=0;/.test(await roleSet('/', { ...guestToken, cookie: 'a=b; systole_role=guest' }, { APEX_OWNER_EMAIL: '' }) || ''));
  const notes = ['/content/refs-seed.json', '/content/refs-images/hf.json', '/content/refs-images/hf.2.json', '//content/refs-seed.json', '/content%2Frefs-seed.json',
    '/content/%72efs-seed.json', '/content/%2572efs-images/hf.json', '/Content/Refs-Seed.json', '/content/x%2F..%2Frefs-seed.json'];
  const toGuest = [], toOwner = []; for (const p of notes) { toGuest.push(await file(p, {}, guestToken)); toOwner.push(await file(p, {}, asOwner)); }
  ok('the owner\'s notes and their figures are refused to a guest, however the path is written', toGuest.every(x => x === 403), JSON.stringify(toGuest));
  ok('and served to the owner', toOwner.every(x => x === 200), JSON.stringify(toOwner));
  ok('a guest who says in a cookie that they are the owner is refused them too', await file(notes[0], {}, { ...guestToken, cookie: 'systole_role=owner' }) === 403);
  ok('a guest is given the questions, their figures and the pearls made for guests',
     (await Promise.all([bank[0], bank[1], '/content/guest-pearls-0123456789ab.json'].map(p => file(p, {}, guestToken)))).every(x => x === 200));
  ok('with no owner named nobody is a guest, and the notes are served as before', await file(notes[0], { APEX_OWNER_EMAIL: '' }, guestToken) === 200);
  ok('static asset writes are refused', (await worker.fetch(post('/index.html'), noAssets)).status === 403);
  ok('source maps are refused', (await worker.fetch(req('/app.js.map'), noAssets)).status === 404);
}

head('the Access certs fetch does not follow a redirect and does not wait forever');
{
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'worker', 'apex.js'), 'utf8');
  ok('the deployed certs fetch uses a timeout and does not follow a redirect',
     /accessVerifier\(url => fetch\(url, \{ redirect: 'manual', signal: AbortSignal\.timeout\(8000\) \}\)\)/.test(src));
}

head('a relay request from another site is refused');
{
  const f = stub({ status: 200, body: '{"models":[]}', headers: new Map([['content-type', 'application/json']]) });
  const foreign = await handleApex(new Request('https://systole.pages.dev/api/apex/gemini/models',
    { headers: { ...ACCESS, Origin: 'https://evil.example' } }), { ...ENV, APEX_RPM: '0' }, f);
  ok('a model list asked from another origin is refused and spends nothing', foreign.status === 403 && f.calls.length === 0, String(foreign.status));
  const own = await handleApex(new Request('https://systole.pages.dev/api/apex/gemini/models',
    { headers: { ...ACCESS, Origin: 'https://systole.pages.dev' } }), { ...ENV, APEX_RPM: '0' }, f);
  ok('and the same site is still answered', own.status === 200 && f.calls.length === 1, String(own.status));
}

head('a quota of 0 is zero, and the site\'s own refusals are told as the site\'s');
{
  /* Findings 3, 4, 5 and 8 of docs/REVIEW-2026-12-14.md. The Worker's real responses are handed to what the app
     says about them (src/core/providererror.js for Gemini, src/core/apexclaude.js for hosted Claude) and to the
     app's retry (src/core/geminifetch.js), so a change of wording on either side is caught here. */
  const P = require('../src/core/providererror.js').ProviderError;
  const G = require('../src/core/geminifetch.js').GeminiFetch;
  globalThis.ProviderError = P;                     // as the page has it; apexclaude.js looks it up when it is asked
  const C = require('../src/core/apexclaude.js').ApexClaude;
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const told = async r => { let j = null; try { j = await r.clone().json(); } catch (_) {}
    return P.message(r, 'gemini', j, () => true, esc, Date.now); };
  const claudeSays = async r => { try { return await C.failure(r.clone()); } catch (e) { return 'THREW: ' + e.message; } };
  const sql = new (require('node:sqlite').DatabaseSync)(':memory:');
  const db = { prepare(query) {
    const stmt = sql.prepare(query);
    return { run: () => stmt.run(), bind: (...args) => ({ first: () => stmt.get(...args), run: () => stmt.run(...args) }) };
  } };
  const env = { ...ENV, ANTHROPIC_API_KEY: 'fixture-server', APEX_DB: db, APEX_OWNER_EMAIL: 'owner@example.org' };
  const route = '/api/apex/gemini/stream?model=gemini-3-flash-preview';
  const ownerToken = await sign(claims({ email: 'owner@example.org' }));
  const asOwner = () => req(route, { method: 'POST', body: body(), headers: { 'cf-access-jwt-assertion': ownerToken } });
  const f = stub();

  const shut = await handleApex(post(route), { ...env, APEX_GUEST_DAILY: '0' }, f);
  ok('APEX_GUEST_DAILY=0 shuts guests out rather than giving them the default', shut.status === 403 && f.calls.length === 0,
     `${shut.status}, provider called ${f.calls.length}x`);
  ok('and the guest is told the site gives their account no study requests', /gives your account no study requests/.test(await told(shut)), await told(shut));
  const rpm0 = await handleApex(post(route), { ...env, APEX_GUEST_RPM: '0' }, f);
  ok('APEX_GUEST_RPM=0 shuts guests out too, rather than turning their limiter off', rpm0.status === 403 && f.calls.length === 0, String(rpm0.status));
  const models0 = await handleApex(req('/api/apex/gemini/models'), { ...env, APEX_GUEST_DAILY: '0' }, f);
  ok('a guest shut out cannot list models either', models0.status === 403 && f.calls.length === 0, String(models0.status));
  ok('the owner is not shut out with the guests', (await handleApex(asOwner(), { ...env, APEX_GUEST_DAILY: '0', APEX_GUEST_RPM: '0' }, f)).status === 200);
  ok('APEX_DAILY_LIMIT=0 shuts everyone out, the owner included', (await handleApex(asOwner(), { ...env, APEX_DAILY_LIMIT: '0' }, f)).status === 403);
  const typo = await handleApex(asOwner(), { ...env, APEX_DAILY_LIMIT: 'fifty' }, f);
  ok('an APEX_DAILY_LIMIT that is not a number still refuses, and names itself', typo.status === 503 && /APEX_DAILY_LIMIT/.test(await told(typo) + (await typo.clone().text())),
     String(typo.status));
  ok('a quota that is not a whole number still falls back to the default', (await handleApex(post(route), { ...env, APEX_GUEST_DAILY: 'fifty' }, f)).status === 200);

  sql.exec('DELETE FROM apex_daily');
  const one = { ...env, APEX_GUEST_DAILY: '1', APEX_GUEST_RPM: '100' };   // the minute is not what is measured here
  await handleApex(post(route), one, f);
  const cap = await handleApex(post(route), one, f);
  const capSaid = await told(cap);
  ok('the Worker\'s daily cap is told as the site\'s, reset at midnight UTC', cap.status === 429 && /this site’s daily allowance/.test(capSaid) && /midnight UTC/.test(capSaid), capSaid);
  ok('not as Gemini\'s daily quota, reset at midnight Pacific', !/Pacific|AI Studio/.test(capSaid), capSaid);
  const capRetry = { asked: 0 };
  await G.fetch({ fetch: async () => { capRetry.asked++; return cap.clone(); }, setTimeout, clearTimeout, now: Date.now, random: () => 0,
    abortError: () => new Error('abort') }, route, {});
  ok('and the app does not ask again', capRetry.asked === 1, `${capRetry.asked} asked`);
  const claudeCap = await handleApex(req('/api/apex/claude/stream?model=claude-sonnet-x', { method: 'POST',
    body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }], max_tokens: 10 }) }), one, f);
  const claudeCapSaid = await claudeSays(claudeCap);
  ok('hosted Claude tells the same cap as the site\'s, reset at midnight UTC, not "wait"', claudeCap.status === 429 &&
     /this site’s daily allowance/.test(claudeCapSaid) && !/Wait before trying again/.test(claudeCapSaid), claudeCapSaid);

  const nodb = await handleApex(post(route), { ...env, APEX_DB: undefined }, f);
  const nodbSaid = await told(nodb);
  ok('with APEX_OWNER_EMAIL and no APEX_DB the app says the site\'s limits are not set up, not that Gemini is down',
     nodb.status === 503 && /usage limits are not set up/.test(nodbSaid) && !/Gemini is temporarily unavailable/.test(nodbSaid), nodbSaid);
  const nodbRetry = { asked: 0 };
  await G.fetch({ fetch: async () => { nodbRetry.asked++; return nodb.clone(); }, setTimeout, clearTimeout, now: Date.now, random: () => 0,
    abortError: () => new Error('abort') }, route, {});
  ok('and the app does not retry that 503', nodbRetry.asked === 1, `${nodbRetry.asked} asked`);
  const claudeNodb = await claudeSays(await handleApex(req('/api/apex/claude/models'), { ...env, APEX_DB: undefined }, f));
  ok('nor does hosted Claude call it a connection problem', /usage limits are not set up/.test(claudeNodb) && !/Check the site connection/.test(claudeNodb), claudeNodb);
  const claudeOther = await claudeSays(new Response(JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }), { status: 529 }));
  ok('any other hosted Claude refusal keeps its status and the provider\'s words', /\(529\)\. Overloaded\. /.test(claudeOther), claudeOther);
  sql.close();
  delete globalThis.ProviderError;
}

head('every variable the Worker reads is documented, with the Worker\'s defaults');
{
  /* Finding 9. The Worker is read with its comments blanked: they name variables it does not read. ASSETS is the
     platform's own binding, not a setting. The literal model allowlist names are read through env[allowlist]. */
  const fs = require('fs'), path = require('path');
  const { blankComments } = require('./_source.js');
  const src = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'worker', 'apex.js'), 'utf8'));
  const doc = fs.readFileSync(path.join(__dirname, '..', 'docs', 'IPAD.md'), 'utf8');
  const read = new Set([...src.matchAll(/env\.([A-Z][A-Z0-9_]+)/g)].map(m => m[1]).filter(v => v !== 'ASSETS'));
  for (const v of ['APEX_MODELS', 'APEX_CLAUDE_MODELS']) if (src.includes(`'${v}'`)) read.add(v);
  const rows = new Map([...doc.matchAll(/^\| `([A-Z][A-Z0-9_]+)` \| ([^|]+) \|/gm)].map(m => [m[1], m[2].trim()]));
  const missing = [...read].filter(v => !rows.has(v));
  ok('docs/IPAD.md has a row for every variable the Worker reads', read.size > 10 && missing.length === 0, missing.join(', ') || `${read.size} variables`);
  ok('and SYSTOLE_OWNER_EMAIL is no longer one of them', !read.has('SYSTOLE_OWNER_EMAIL'));
  /* A default the table states as a number is the number the Worker falls back to: positiveInt(env.X, n), or a
     named constant it is given. */
  const consts = Object.fromEntries([...src.matchAll(/const ([A-Z_]+) = (\d+);/g)].map(m => [m[1], m[2]]));
  const wrong = [...rows].filter(([, d]) => /^\d+$/.test(d)).filter(([v, d]) => {
    const m = src.match(new RegExp('positiveInt\\(env\\.' + v + ', ([A-Z_]+|\\d+)\\)'));
    return !m || (consts[m[1]] || m[1]) !== d;
  }).map(([v, d]) => `${v} says ${d}`);
  ok('each numeric default in the table is the Worker\'s', [...rows.values()].filter(d => /^\d+$/.test(d)).length >= 5 && wrong.length === 0, wrong.join(', '));
}

head('the Gemini relay forwards strict JSON only, so Google cannot read a field the Worker did not');
{
  /* A review on 28 December 2026 found that Google's parser also reads 'single-quoted' and unquoted names, which the
     Worker's scan does not see: each body below reached Google whole, with the field it hides. Google's own parser was
     asked, without a key, and named the hidden fields. */
  const C = '"contents":[{"role":"user","parts":[{"text":"x"}]}]', G = '"generationConfig":{"maxOutputTokens":100}';
  const send = async raw => {
    const f = stub();
    const r = await handleApex(post('/api/apex/gemini/stream?model=gemini-3-flash-preview', raw), { ...ENV, APEX_RPM: '0' }, f);
    return { status: r.status, asked: f.calls.length, sent: f.calls[0] && f.calls[0].opts.body };
  };
  for (const [label, raw] of [
    ['hosted tools under a single-quoted name', `{${G},'tools':[{'google_search':{}},{'code_execution':{}}],${C}}`],
    ['cachedContent under an unquoted name', `{${G},${C},cachedContent:"cachedContents/x"}`],
    ['eight candidates under an unquoted name', `{"generationConfig":{"maxOutputTokens":100,candidateCount:8},${C}}`],
    ['the real output budget outside a decoy inside a single-quoted string',
      `{'contents':[{'role':'user','parts':[{'text':'hi }]}],"generationConfig":{"maxOutputTokens":1},[{[{ '}]}],generationConfig:{maxOutputTokens:65536}}`],
    ['a trailing comma', `{${G},${C},}`],
    ['a comment', `{${G},/* */${C}}`],
  ]) {
    const r = await send(raw);
    ok(`${label} is refused before Google`, r.status === 400 && r.asked === 0, `${r.status}, asked ${r.asked}x`);
  }
  /* A name twice in one object is two readings of one body, at any depth: contents is checked below on one copy. */
  for (const [label, raw] of [
    ['contents twice', `{${G},"contents":[{"role":"user","parts":[{"fileData":{"fileUri":"https://x.invalid/v"}}]}],${C}}`],
    ['parts twice', `{${G},"contents":[{"role":"user","parts":[{"fileData":{"fileUri":"https://x.invalid/v"}}],"parts":[{"text":"x"}]}]}`],
    ['parts twice, once spelled with an escape', `{${G},"contents":[{"role":"user","\\u0070arts":[{"fileData":{"fileUri":"https://x.invalid/v"}}],"parts":[{"text":"x"}]}]}`],
  ]) {
    const r = await send(raw);
    ok(`${label} is refused before Google`, r.status === 400 && r.asked === 0, `${r.status}, asked ${r.asked}x`);
  }
  const talk = body({ contents: [{ role: 'user', parts: [{ text: 'why \'single\', "double": {unquoted: 1}, // and \\ "parts": "parts":' }] },
    { role: 'user', parts: [{ text: 'parts' }, { text: 'parts' }] }] });
  const kept = await send(talk);
  ok('the same marks inside a question are only words, and it is forwarded byte for byte', kept.status === 200 && kept.sent === talk, String(kept.status));
}

head('one request carries a question\'s worth of text and pictures, not a context window');
{
  /* The 6 MB cap has to clear the figures, and so let through 6 MB of plain text: about a million tokens of a model's
     input, up to fifty times a day for each guest. */
  const env = { ...ENV, ANTHROPIC_API_KEY: 'fixture-server', APEX_RPM: '0' };
  const ask = async (path, raw) => {
    const f = stub();
    const r = await handleApex(post(path, typeof raw === 'string' ? raw : JSON.stringify(raw)), env, f);
    return { status: r.status, asked: f.calls.length, sent: f.calls[0] && f.calls[0].opts.body, said: r.status === 200 ? '' : (await r.json()).error.message };
  };
  const show = r => `${r.status}, asked ${r.asked}x`;
  const GEM = '/api/apex/gemini/stream?model=gemini-3-flash-preview', CLA = '/api/apex/claude/stream?model=claude-sonnet-synthetic';
  const gem = (parts, extra) => body({ contents: [{ role: 'user', parts }], ...extra });
  const cla = (content, extra) => ({ messages: [{ role: 'user', content }], max_tokens: 100, ...extra });
  const refused = (label, r, status = 400) => ok(`${label} is refused before the provider`, r.status === status && r.asked === 0, show(r));

  const long = 'word '.repeat(200 * 1024);                       // about 1 MB, well under the 6 MB body cap
  const g1 = await ask(GEM, gem([{ text: long }]));
  refused('1 MB of words to Gemini', g1, 413);
  ok('and the refusal says it is the words, not the figures', /too much text/.test(g1.said), g1.said);
  refused('1 MB of words to Claude', await ask(CLA, cla(long)), 413);
  refused('1 MB of words in the system instruction', await ask(GEM, gem([{ text: 'x' }], { systemInstruction: { parts: [{ text: long }] } })), 413);

  /* WHAT THE APP SENDS STILL GOES. The app's largest turn: the question's four figures and four from notes at 130 KB
     each, then 270 KB of words, which is six steps of tool results cut at 9,000 characters, the grounded notes and
     sixteen messages of history. */
  const picture = 'A'.repeat(Math.ceil(130 * 1024 / 3) * 4), words = 'w'.repeat(270 * 1024);
  const eight = f => Array.from({ length: 8 }, f);
  const bigG = gem([...eight(() => ({ inlineData: { mimeType: 'image/webp', data: picture } })), { text: words }]);
  const g2 = await ask(GEM, bigG);
  ok('the app\'s largest turn reaches Gemini byte for byte', g2.status === 200 && g2.sent === bigG, `${show(g2)}, ${bigG.length} bytes`);
  const c2 = await ask(CLA, cla([...eight(() => ({ type: 'image', source: { type: 'base64', media_type: 'image/webp', data: picture } })), { type: 'text', text: words }]));
  ok('and reaches Claude', c2.status === 200 && JSON.parse(c2.sent).messages[0].content.length === 9, show(c2));
  const exchange = await ask(CLA, { messages: [{ role: 'user', content: 'q' },
    { role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'redacted_thinking', data: 'd' }, { type: 'text', text: 't' }, { type: 'tool_use', id: '1', name: 'n', input: {} }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: '1', content: 'r' }] }], max_tokens: 100 });
  ok('a Claude tool exchange, its thinking kept, goes back', exchange.status === 200, show(exchange));
  const replay = body({ contents: [{ role: 'user', parts: [{ text: 'q' }] },
    { role: 'model', parts: [{ text: 't', thought: true }, { functionCall: { name: 'n', args: { file_data: 1 } }, thoughtSignature: 's' }] },
    { role: 'user', parts: [{ functionResponse: { name: 'n', response: { content: 'r' }, id: '1' } }] }] });
  const g3 = await ask(GEM, replay);
  ok('and so does a Gemini one, its signature unchanged', g3.status === 200 && g3.sent === replay, show(g3));

  /* A LINK IS INPUT THE BODY'S SIZE DOES NOT SHOW, and so is a document or a sound: the app sends pictures only. */
  const pic = { inlineData: { mimeType: 'image/png', data: 'AAAA' } };
  for (const [label, part] of [
    ['a file link', { fileData: { fileUri: 'https://x.invalid/v' } }],
    ['a file link under its proto name', { file_data: { file_uri: 'https://x.invalid/v' } }],
    ['a PDF sent as data', { inlineData: { mimeType: 'application/pdf', data: 'AAAA' } }],
    ['a sound under its proto name', { inline_data: { mime_type: 'audio/mp3', data: 'AAAA' } }],
    ['a file link inside a tool result', { functionResponse: { name: 'n', response: {}, parts: [{ fileData: { fileUri: 'https://x.invalid/v' } }] } }],
  ]) refused(`Gemini: ${label}`, await ask(GEM, gem([part])));
  refused('Gemini: a file link in the system instruction', await ask(GEM, gem([{ text: 'x' }], { systemInstruction: { parts: [{ fileData: { fileUri: 'https://x.invalid/v' } }] } })));
  refused('Gemini: a file link in contents written as one object', await ask(GEM, body({ contents: { role: 'user', parts: { fileData: { fileUri: 'https://x.invalid/v' } } } })));
  for (const [label, block] of [
    ['a picture by link', { type: 'image', source: { type: 'url', url: 'https://x.invalid/p' } }],
    ['a document by link', { type: 'document', source: { type: 'url', url: 'https://x.invalid/d' } }],
    ['a document inside a tool result', { type: 'tool_result', tool_use_id: '1', content: [{ type: 'document', source: { type: 'url', url: 'https://x.invalid/d' } }] }],
  ]) refused(`Claude: ${label}`, await ask(CLA, cla([block])));
  refused('Claude: a document in the system prompt', await ask(CLA, cla('x', { system: [{ type: 'document', source: { type: 'url', url: 'https://x.invalid/d' } }] })));
  refused('seventeen small pictures to Gemini', await ask(GEM, gem(Array.from({ length: 17 }, () => pic))));
  refused('seventeen small pictures to Claude', await ask(CLA, cla(Array.from({ length: 17 }, () => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } })))));
}

head('with no allowlist set, only the models the app would use are called');
{
  const env = { ...ENV, ANTHROPIC_API_KEY: 'fixture-server', APEX_RPM: '0' };
  const code = async (provider, model, over) => (await handleApex(post(`/api/apex/${provider}/generate?model=${model}`,
    provider === 'claude' ? JSON.stringify({ messages: [{ role: 'user', content: 'x' }], max_tokens: 10 }) : body()), { ...env, ...over }, stub())).status;
  const codes = async (provider, ids) => (await Promise.all(ids.map(async m => `${m} ${await code(provider, m)}`)));
  const root = {};
  for (const n of ['apexwire', 'apexclaude']) new Function('window', require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'core', n + '.js'), 'utf8'))(root);
  const gemini = ['gemini-3-flash-preview', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-pro-preview', 'gemini-4-carbon', 'gemini-flash-latest', 'gemini-pro-latest',
    'gemini-3-pro-image', 'gemini-3.8-flash-image-preview', 'gemini-3-flash-tts', 'gemini-live-3-flash', 'gemini-3-flash-live', 'gemini-3-flash-native-audio', 'gemini-embedding-001', 'gemini-robotics-er-2', 'gemini-3-computer-use'];
  const offered = gemini.filter(m => root.ApexWire.gemini.usable(m, false)), not = gemini.filter(m => !offered.includes(m));
  const yes = await codes('gemini', offered), no = await codes('gemini', not);
  ok('every Gemini model the app offers is called', offered.length === 7 && yes.every(x => / 200$/.test(x)), yes.join(', '));
  ok('a picture, sound, live or embedding model it never offers is not', not.length === 9 && no.every(x => / 400$/.test(x)), no.join(', '));
  const claude = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-3-5-sonnet-latest'];
  const picked = ['small', 'tutor', 'deep'].map(t => root.ApexClaude.pick(['claude-costly-9', ...claude], t));
  const cYes = await codes('claude', [...claude, ...picked]), cNo = await codes('claude', ['claude-costly-9', 'claude-opusculum-1']);
  ok('every Claude model the app would pick is called', cYes.every(x => / 200$/.test(x)), cYes.join(', '));
  ok('a Claude family it never picks is not', cNo.every(x => / 400$/.test(x)), cNo.join(', '));
  ok('unless the owner names it in APEX_CLAUDE_MODELS', await code('claude', 'claude-costly-9', { APEX_CLAUDE_MODELS: '^claude-costly-9$' }) === 200);
}

console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
