#!/usr/bin/env node
'use strict';
/*
 * The offline Worker policy checker (roadmap T06), in bare Node.
 *
 *   node tests/verify-workerpolicy-pure.js
 *
 * scripts/worker-policy.mjs runs src/worker/apex.js's handleApex() over a
 * deployment's settings and says what they make it do. Here it is given
 * synthetic settings, one per verdict, and then copies of the Worker broken on
 * purpose (written to a temporary folder, never over the source): a checker
 * that read the settings instead of running the Worker would pass the first
 * half and fail the second. No network is reached; every identity is invented.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const show = v => JSON.stringify(v);

const ACCESS = { ACCESS_TEAM_DOMAIN: 'probe.cloudflareaccess.com', ACCESS_AUD: 'ab'.repeat(32) };
const OWNER = 'owner-probe@example.invalid';
const D1 = { APEX_DB: { type: 'd1', database_id: 'db-prod' } };
const env = (environment, vars, { secrets = ['GEMINI_API_KEY'], bindings = D1, models } = {}) =>
  ({ environment, vars: { ...ACCESS, ...vars }, secrets, bindings, models });
const ids = r => r.findings.map(f => f.id).sort();
const unsafe = r => r.findings.filter(f => f.level === 'unsafe').map(f => f.id).sort();

(async () => {
  const P = await import(path.resolve(__dirname, '..', 'scripts', 'worker-policy.mjs'));
  const run = async (list, opts) => P.checkPolicy(P.readSettings({ environments: list }), opts);

  head('the settings file');
  {
    const r = P.readSettings({ environment: 'x', vars: { GEMINI_API_KEY: 'AIza-not-a-real-key', APEX_RPM: 5 } });
    ok('a secret given as a value is refused, by name only', r.problems.some(p => /GEMINI_API_KEY is a secret/.test(p)) && !r.problems.join(' ').includes('AIza-not'), show(r.problems));
    ok('a value that is not text is refused', r.problems.some(p => /APEX_RPM is not a string/.test(p)));
    ok('one environment or several', P.readSettings({ environment: 'a', vars: {} }).envs.length === 1 && P.readSettings({ environments: [{}, {}] }).envs.length === 2);
  }

  head('a deployment as docs/IPAD.md describes it');
  const [prod] = await run([env('production', { APEX_OWNER_EMAIL: OWNER }, { models: ['gemini-3.8-flash'] })]);
  ok('nobody without an identity is served', prod.measured.unauthenticated === 401, String(prod.measured.unauthenticated));
  ok('the owner is served twenty a minute and three hundred a day, the defaults', show(prod.measured.owner) === show({ perMinute: 20, daily: 300 }), show(prod.measured.owner));
  ok('a guest twenty a minute and twenty a day', show(prod.measured.guest) === show({ perMinute: 20, daily: 20 }), show(prod.measured.guest));
  ok('a second person is served after the first has spent theirs', prod.measured.identities.secondServed === true && prod.measured.identities.sameAddressRespelled === 429, show(prod.measured.identities));
  ok('the default allowlist admits the app\'s models and no other family', show(prod.measured.models.gemini.allowed) === show(['gemini-3.8-flash', 'gemini-2.5-pro']), show(prod.measured.models.gemini));
  ok('and nothing to say but that a day is capped per identity, not for the site', show(ids(prod)) === show(['per-identity-cap']) && !unsafe(prod).length, show(prod.findings));

  head('the limits as set, measured');
  {
    const [r] = await run([env('p', { APEX_OWNER_EMAIL: OWNER, APEX_GUEST_RPM: '3', APEX_GUEST_DAILY: '7', APEX_OWNER_DAILY: '40', APEX_DAILY_LIMIT: '25' })]);
    ok('a guest three a minute and seven a day', show(r.measured.guest) === show({ perMinute: 3, daily: 7 }), show(r.measured.guest));
    ok('the owner held to the lower of their cap and APEX_DAILY_LIMIT', r.measured.owner.daily === 25, show(r.measured.owner));
    const [shut] = await run([env('p', { APEX_OWNER_EMAIL: OWNER, APEX_GUEST_DAILY: '0' })]);
    ok('a guest daily of 0 is no requests at all', shut.measured.guest.perMinute === 0 && shut.measured.guest.daily === 0 && shut.measured.guest.refusedWith === 403, show(shut.measured.guest));
    const [daily] = await run([env('p', { APEX_DAILY_LIMIT: '30' })]);
    ok('without roles, APEX_DAILY_LIMIT caps each caller\'s day in D1', show(daily.measured.caller) === show({ perMinute: 20, daily: 30 }), show(daily.measured.caller));
  }

  head('what it calls unsafe, each from its own settings');
  {
    const [open] = await run([env('p', { APEX_ALLOW_UNAUTHENTICATED: 'yes' }, { bindings: {} })], { ceiling: 300 });
    ok('the escape hatch on a hosted relay is an open relay', unsafe(open).includes('open-relay') && open.measured.unauthenticated === 200, show(unsafe(open)));
    ok('and a typed email header buys no fresh allowance there', open.measured.hatchTypedHeader === 20, String(open.measured.hatchTypedHeader));
    ok('with no D1 the limit is said to be per isolate, and the day uncapped', ids(open).includes('per-isolate') && ids(open).includes('no-daily-cap'), show(ids(open)));
    const [ignored] = await run([env('p', { APEX_OWNER_EMAIL: OWNER, APEX_ALLOW_UNAUTHENTICATED: 'yes' })]);
    ok('with an owner named, the hatch is ignored, and said to be', ignored.measured.unauthenticated === 401 && ids(ignored).includes('bypass-ignored') && !unsafe(ignored).length, show(ids(ignored)));
    const [nodb] = await run([env('p', { APEX_OWNER_EMAIL: OWNER }, { bindings: {} })]);
    ok('roles without a D1 database refuse every study request', unsafe(nodb).includes('no-counter') && nodb.measured.firstSignedRequest === 503, show(nodb.measured));
    const [noaccess] = await run([{ environment: 'p', vars: { APEX_OWNER_EMAIL: OWNER }, secrets: ['GEMINI_API_KEY'], bindings: D1 }]);
    ok('no Access team or audience refuses every signed-in request', unsafe(noaccess).includes('no-access-config') && noaccess.measured.accessUnconfigured === 403, show(noaccess.measured.accessUnconfigured));
    const [wide] = await run([env('p', { APEX_OWNER_EMAIL: OWNER, APEX_MODELS: 'flash' })]);
    ok('an unanchored allowlist admits another family\'s name', unsafe(wide).includes('wide-allowlist') && wide.measured.models.gemini.allowed.includes('x-gemini-3.8-flash'), show(wide.measured.models.gemini));
    const [bad] = await run([env('p', { APEX_OWNER_EMAIL: OWNER, APEX_MODELS: '(' })]);
    ok('an allowlist that is no regular expression refuses everything', unsafe(bad).includes('bad-allowlist'), show(ids(bad)));
    const [narrow] = await run([env('p', { APEX_OWNER_EMAIL: OWNER, APEX_MODELS: '^gemini-2\\.5-pro$' }, { models: ['gemini-3.8-flash'] })]);
    ok('a model the app uses and the allowlist refuses is said', ids(narrow).includes('model-refused') && !unsafe(narrow).length, show(ids(narrow)));
    const [claude] = await run([env('p', { APEX_OWNER_EMAIL: OWNER }, { secrets: ['ANTHROPIC_API_KEY'] })]);
    ok('Claude\'s default allowlist is measured as Gemini\'s is', show(claude.measured.models.claude.allowed) === show(['claude-sonnet-4-5', 'claude-haiku-4-5']) && !claude.measured.models.gemini, show(claude.measured.models));
    const [none] = await run([env('p', {}, { secrets: [] })]);
    ok('no provider secret: nothing measured, and said', ids(none).includes('no-provider'), show(ids(none)));
  }

  head('a variable the Worker does not read');
  {
    /* The deployed project named its owner with SYSTOLE_OWNER_EMAIL, which the Worker had stopped reading: no roles,
       nobody the owner, and this tool said nothing. The name is only in the Worker's comments now, so a scan that read
       those would miss it. */
    const [old] = await run([env('p', { SYSTOLE_OWNER_EMAIL: OWNER, APEX_DAILY_LIMIT: '30' })]);
    const said = old.findings.filter(f => f.id === 'unread-variable');
    ok('the owner\'s old variable is said to do nothing, and what that leaves off', said.length === 1 && said[0].level === 'warn' &&
      /SYSTOLE_OWNER_EMAIL/.test(said[0].text) && /APEX_OWNER_EMAIL is unset/.test(said[0].text), show(old.findings));
    ok('by name, never by value', !P.render([old]).includes(OWNER));
    const [typo] = await run([env('p', { APEX_OWNER_EMAIL: OWNER, APEX_GUEST_DALY: '5' })]);
    ok('and so is a misspelled one', typo.findings.some(f => f.id === 'unread-variable' && /APEX_GUEST_DALY/.test(f.text)), show(ids(typo)));
    const [key] = await run([env('p', { APEX_OWNER_EMAIL: OWNER }, { secrets: ['GEMINI_API_KEY', 'ANTHROIC_API_KEY'] })]);
    ok('and a misspelled secret, beside one that is right', key.findings.some(f => f.id === 'unread-variable' && /ANTHROIC_API_KEY/.test(f.text)) && !key.findings.some(f => /GEMINI_API_KEY/.test(f.text)), show(ids(key)));
    const every = ['APEX_MODELS', 'APEX_CLAUDE_MODELS'].reduce((v, n) => ({ ...v, [n]: '^(?:gemini|claude)-[a-z0-9.-]+$' }), { APEX_OWNER_EMAIL: OWNER, APEX_OWNER_LABEL: 'x', SYSTOLE_ATTRIBUTION: 'x',
      APEX_OWNER_RPM: '20', APEX_OWNER_DAILY: '30', APEX_GUEST_RPM: '20', APEX_GUEST_DAILY: '30', APEX_DAILY_LIMIT: '30', APEX_RPM: '20', APEX_MAX_OUTPUT: '4096', APEX_ALLOW_UNAUTHENTICATED: 'no' });
    const [all] = await run([env('p', every)]);
    ok('every variable docs/IPAD.md lists is one it reads', !ids(all).includes('unread-variable'), show(all.findings.filter(f => f.id === 'unread-variable')));
    /* With no roles the minute is still one person's, however their address is spelled. */
    ok('with no roles, one address respelled is not a second allowance', old.measured.identities.sameAddressRespelled === 429 && !unsafe(old).includes('respelled-identity'), show(old.measured.identities));
  }

  head('preview and production');
  {
    const r = await run([env('production', { APEX_OWNER_EMAIL: OWNER }), env('preview', { APEX_OWNER_EMAIL: OWNER })]);
    ok('one D1 database for both is one counter, and said of the second', ids(r[1]).includes('shared-database') && !ids(r[0]).includes('shared-database'), show(r.map(ids)));
    const s = await run([env('production', { APEX_OWNER_EMAIL: OWNER }), env('preview', { APEX_OWNER_EMAIL: OWNER }, { bindings: { APEX_DB: { type: 'd1', database_id: 'db-preview' } } })]);
    ok('two databases, nothing said', !ids(s[1]).includes('shared-database'), show(ids(s[1])));
  }

  head('what it prints and touches');
  {
    const text = P.render(await run([env('production', { APEX_OWNER_EMAIL: OWNER, APEX_ALLOW_UNAUTHENTICATED: 'yes' })]));
    ok('no identity, audience or team is printed', !text.includes(OWNER) && !text.includes(ACCESS.ACCESS_AUD) && !text.includes(ACCESS.ACCESS_TEAM_DOMAIN), text.slice(0, 80));
    const before = globalThis.fetch, now = Date.now;
    await run([env('p', { APEX_OWNER_EMAIL: OWNER })]);
    ok('the clock and fetch are given back', globalThis.fetch === before && Date.now === now);
  }

  head('a Worker broken on purpose is caught');
  {
    const src = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'worker', 'apex.js'), 'utf8');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worker-policy-'));
    let k = 0;
    const broken = (...pairs) => {
      let out = src;
      for (let i = 0; i < pairs.length; i += 2) {
        if (out.split(pairs[i]).length !== 2) throw new Error('the break no longer applies: ' + pairs[i]);
        out = out.replace(pairs[i], pairs[i + 1]);
      }
      const f = path.join(dir, `apex-${++k}.mjs`); fs.writeFileSync(f, out); return f;
    };
    const base = [env('production', { APEX_OWNER_EMAIL: OWNER })];
    try {
      const [a] = await run([env('p', { APEX_OWNER_EMAIL: OWNER, APEX_ALLOW_UNAUTHENTICATED: 'yes' })], { worker: broken("if (roleQuotas || String(env.APEX_ALLOW_UNAUTHENTICATED || '') !== 'yes') {", "if (String(env.APEX_ALLOW_UNAUTHENTICATED || '') !== 'yes') {") });
      ok('the hatch opened even with roles: an open relay', unsafe(a).includes('open-relay'), show(unsafe(a)));
      /* A day longer than a minute's allowance, or the day's own count, which reads one spelling, refuses first. */
      const [b] = await run([env('production', { APEX_OWNER_EMAIL: OWNER, APEX_GUEST_DAILY: '50' })], { worker: broken('const who = (identity && identity.trim().toLowerCase())', 'const who = identity') });
      ok('one address respelled counted apart: caught', unsafe(b).includes('respelled-identity'), show(unsafe(b)));
      const [b2] = await run([env('p', {})], { worker: broken('const who = (identity && identity.trim().toLowerCase())', 'const who = identity') });
      ok('and caught with no roles set', unsafe(b2).includes('respelled-identity'), show(unsafe(b2)));
      const [c] = await run(base, { worker: broken('const limit = quota ? Math.min(cap, quota.daily) : cap;', 'const limit = cap;') });
      ok('the role\'s daily cap ignored: the day is measured past it', c.measured.guest.daily !== 20, show(c.measured.guest));
      const [d] = await run(base, { worker: broken("const who = (identity && ", "const who = ('shared' || ") });
      ok('every identity in one bucket: the second person is refused', unsafe(d).includes('shared-allowance'), show(unsafe(d)));
      const dotAll = [env('p', { APEX_OWNER_EMAIL: OWNER, APEX_MODELS: '.' })];
      const [e0] = await run(dotAll);
      const [e] = await run(dotAll, { worker: broken("if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(model)) {", "if (false) {") });
      ok('an allowlist of "." still admits only bare model names', !ids(e0).includes('model-shape'), show(ids(e0)));
      ok('and with the Worker\'s shape check removed, a path in a model name is caught', unsafe(e).includes('model-shape'), show(unsafe(e)));
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); console.log(`\n${passed} passed, ${failed + 1} failed`); process.exit(1); });
