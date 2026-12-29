#!/usr/bin/env node
/*
 * What a deployment's Worker settings make the relay do, measured offline
 * (roadmap T06).
 *
 *   node scripts/worker-policy.mjs <settings.json> [--json]
 *   npm run worker-policy -- <settings.json>
 *
 * THE SETTINGS FILE is what the Pages dashboard shows for one environment
 * (production or preview), typed by the owner. Variable values, the NAMES of
 * the secrets that are set, and the bindings:
 *
 *   { "environment": "production",
 *     "vars": { "APEX_OWNER_EMAIL": "owner@example.invalid", "APEX_GUEST_DAILY": "50",
 *               "ACCESS_TEAM_DOMAIN": "team.cloudflareaccess.com", "ACCESS_AUD": "…" },
 *     "secrets": ["GEMINI_API_KEY"],
 *     "bindings": { "APEX_DB": { "type": "d1", "database_id": "…" } },
 *     "models": ["gemini-3.8-flash"] }
 *
 * A secret's value is refused, never read: put its name under "secrets".
 * "environments": [ … ] holds several such objects, and two that share a D1
 * database_id are said to share their counters (docs/IPAD.md: isolate preview
 * counters from production).
 *
 * NOTHING HERE IS A SECOND COPY OF THE POLICY. Each verdict is a response from
 * src/worker/apex.js's own handleApex(), the function the deployment runs, given
 * an env built from the file: the secrets as placeholders, APEX_DB as an
 * in-memory SQLite database (node:sqlite) where a D1 binding is listed, Access
 * as a verifier that names a synthetic identity or nobody, and the provider as
 * a stub. The clock is this file's, so a day of requests takes no time. Every
 * other fetch throws: nothing leaves this machine, and no identity, token,
 * address or secret is printed. Cloudflare itself is not asked anything, so
 * this says what the settings do, not that the dashboard holds them: that is
 * the owner's reading of it (docs/IPAD.md, "Hosted settings and bindings").
 *
 * Exit status 1 when a finding is UNSAFE (an open relay, a counter that does
 * not count, a model allowlist that admits names it was not written for), 2 on
 * a file it cannot read, 0 otherwise. tests/verify-workerpolicy-pure.js holds
 * every verdict to a synthetic settings file, and checkPolicy(settings,
 * { worker }) to a copy of the Worker broken on purpose, each break found.
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createRequire } from 'node:module';

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKER = pathToFileURL(resolve(HERE, '..', 'src', 'worker', 'apex.js')).href;
const { strip } = createRequire(import.meta.url)('./strip-comments.js');
const SECRET_NAMES = ['GEMINI_API_KEY', 'ANTHROPIC_API_KEY'];
/* Above this many requests a limit is "not reached", not measured. */
export const CEILING = 2000;
const DAY = 86400000, MINUTE = 60000;

/* Names an allowlist is tried on: what the app asks for, and names of other
   model families, which no allowlist written for those should admit. A longer
   name in the same family (gemini-3.8-flash-lite) is a version, admitted by the
   default allowlists by design, so it is not probed as foreign. */
const PROBE_MODELS = {
  gemini: { expected: ['gemini-3.8-flash', 'gemini-2.5-pro'], foreign: ['gemma-3-27b', 'text-embedding-004', 'imagen-4', 'x-gemini-3.8-flash'] },
  claude: { expected: ['claude-sonnet-4-5', 'claude-haiku-4-5'], foreign: ['x-claude-sonnet-4-5', 'gpt-claude'] },
};
const SHAPE_PROBES = ['../models', 'gemini-3.8-flash:generateContent', 'a/b', '.hidden', ''];

/* The names the Worker's own code reads, its comments left out: they name variables it stopped reading. A name is read as
   env.NAME, or as a quoted 'NAME' it looks up. */
function readNames(worker) {
  const code = strip(readFileSync(worker, 'utf8'));
  return new Set([...code.matchAll(/\benv\.([A-Z][A-Z0-9_]*)|'([A-Z][A-Z0-9_]*)'/g)].map(m => m[1] || m[2]));
}

/* ── the settings, read and refused ─────────────────────────────────────── */
export function readSettings(raw) {
  const problems = [];
  const one = (s, i) => {
    const where = s && s.environment ? `environment "${s.environment}"` : `environment ${i + 1}`;
    if (!s || typeof s !== 'object') { problems.push(`${where} is not an object`); return null; }
    const vars = s.vars && typeof s.vars === 'object' ? s.vars : {};
    for (const n of SECRET_NAMES) if (n in vars) problems.push(`${where}: ${n} is a secret; list its name under "secrets", never its value`);
    for (const [k, v] of Object.entries(vars)) if (typeof v !== 'string') problems.push(`${where}: ${k} is not a string (dashboard values are text)`);
    const secrets = Array.isArray(s.secrets) ? s.secrets.filter(n => typeof n === 'string') : [];
    const bindings = s.bindings && typeof s.bindings === 'object' ? s.bindings : {};
    const models = Array.isArray(s.models) ? s.models.filter(m => typeof m === 'string') : [];
    return { environment: s.environment || `environment ${i + 1}`, vars, secrets, bindings, models };
  };
  const list = raw && Array.isArray(raw.environments) ? raw.environments : [raw];
  const envs = list.map(one).filter(Boolean);
  return { envs, problems };
}

/* ── the stand-ins: D1, Access, the provider, the clock ─────────────────── */
function d1() {
  const sql = new DatabaseSync(':memory:');
  return { prepare(q) { const st = sql.prepare(q); return { run: async () => st.run(), bind: (...a) => ({ run: async () => st.run(...a), first: async () => st.get(...a) ?? null }) }; } };
}
function workerEnv(s) {
  const env = { ...s.vars };
  for (const n of s.secrets) if (SECRET_NAMES.includes(n)) env[n] = 'placeholder-' + n.toLowerCase();
  const b = s.bindings.APEX_DB;
  if (b && (b === 'd1' || b.type === 'd1')) env.APEX_DB = d1();
  return env;
}
const access = who => async () => who ? { email: who } : { status: 401, message: 'no identity' };
const provider = async (url) => {
  const u = String(url);
  if (/\/models(\?|$)/.test(u)) return new Response(JSON.stringify({ models: [], data: [], has_more: false }), { status: 200, headers: { 'content-type': 'application/json' } });
  return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
};
const BODY = { gemini: () => JSON.stringify({ generationConfig: { maxOutputTokens: 100 }, contents: [{ role: 'user', parts: [{ text: 'synthetic' }] }] }),
  claude: () => JSON.stringify({ max_tokens: 100, messages: [{ role: 'user', content: 'synthetic' }] }) };
const DEFAULT_MODEL = { gemini: 'gemini-3.8-flash', claude: 'claude-sonnet-4-5' };

export async function checkPolicy(settings, opts = {}) {
  const ceiling = opts.ceiling || CEILING;
  const { handleApex } = await import(opts.worker ? pathToFileURL(resolve(opts.worker)).href : WORKER);
  const known = readNames(opts.worker ? resolve(opts.worker) : fileURLToPath(WORKER));
  const realNow = Date.now, realFetch = globalThis.fetch;
  let clock = Date.UTC(2030, 0, 7, 0, 0, 30);
  Date.now = () => clock;
  globalThis.fetch = async () => { throw new Error('worker-policy reaches no network'); };
  let ipSeq = 0;
  const reports = [];
  try {
    for (const s of settings.envs) {
      const findings = [];
      const add = (level, id, text) => findings.push({ level, id, text });
      const providers = ['gemini', 'claude'].filter(p => s.secrets.includes(p === 'claude' ? 'ANTHROPIC_API_KEY' : 'GEMINI_API_KEY'));
      const ownerSet = !!String(s.vars.APEX_OWNER_EMAIL || '').trim();
      const owner = String(s.vars.APEX_OWNER_EMAIL || '').trim();
      /* A name the Worker does not read is a setting that does nothing, and nothing else would say so. */
      for (const name of [...Object.keys(s.vars), ...s.secrets]) if (!known.has(name)) {
        add('warn', 'unread-variable', `${name} is set, and the Worker does not read it: it does nothing.` +
          (/OWNER_EMAIL/.test(name) && !ownerSet ? ' APEX_OWNER_EMAIL is unset, so nobody is the owner and the owner and guest quotas are off.' : ' Check its spelling, or remove it.'));
      }
      const hasDb = !!(s.bindings.APEX_DB && (s.bindings.APEX_DB === 'd1' || s.bindings.APEX_DB.type === 'd1'));
      /* One request through the real handler. A fresh env per measurement, so
         each starts with an empty counter; the isolate's own tally is keyed by
         identity and minute, and each measurement has its own identities. */
      const ask = async (env, { p = providers[0] || 'gemini', op = 'generate', model, who = null, ip, headers = {} } = {}) => {
        const url = `https://relay.invalid/api/apex/${p}/${op}` + (op === 'models' ? '' : `?model=${encodeURIComponent(model ?? DEFAULT_MODEL[p])}`);
        const h = new Headers(headers); if (ip) h.set('cf-connecting-ip', ip);
        const req = new Request(url, op === 'models' ? { headers: h } : { method: 'POST', headers: h, body: BODY[p]() });
        const res = await handleApex(req, env, provider, access(who));
        let message = '';
        if (res.status !== 200) { try { message = (await res.json()).error?.message || ''; } catch (_) {} }
        return { status: res.status, message };
      };
      if (!providers.length) {
        add('note', 'no-provider', 'No provider secret is listed, so every relay request is refused (503) and nothing below can be measured.');
        reports.push({ environment: s.environment, findings, measured: {} });
        continue;
      }
      const p = providers[0];
      const measured = {};

      /* WHO MAY ASK. A caller Access names nobody, and the typed escape hatch. */
      const anon = await ask(workerEnv(s), { ip: `198.51.100.${++ipSeq}` });
      measured.unauthenticated = anon.status;
      if (anon.status === 200) add('unsafe', 'open-relay', 'A caller with no Access identity is served: APEX_ALLOW_UNAUTHENTICATED is "yes" and APEX_OWNER_EMAIL is unset, so anyone who reaches the URL spends the provider key. Keep it for wrangler dev only.');
      else if (String(s.vars.APEX_ALLOW_UNAUTHENTICATED || '') === 'yes') add('warn', 'bypass-ignored', `APEX_ALLOW_UNAUTHENTICATED is "yes" but ignored, because APEX_OWNER_EMAIL is set: a caller with no identity is refused (${anon.status}). Remove the variable.`);
      else if (s.vars.APEX_ALLOW_UNAUTHENTICATED !== undefined) add('note', 'bypass-not-yes', `APEX_ALLOW_UNAUTHENTICATED is set to something other than exactly "yes", so it opens nothing (a caller with no identity: ${anon.status}).`);
      if (!s.vars.ACCESS_TEAM_DOMAIN || !s.vars.ACCESS_AUD) {
        const real = await handleApex(new Request(`https://relay.invalid/api/apex/${p}/generate?model=${DEFAULT_MODEL[p]}`, { method: 'POST', body: BODY[p]() }), workerEnv(s), provider);
        measured.accessUnconfigured = real.status;
        if (real.status !== 200) add('unsafe', 'no-access-config', `ACCESS_TEAM_DOMAIN or ACCESS_AUD is unset, so the Worker can verify no Access token and refuses every signed-in request too (${real.status}).`);
      }

      /* THE COUNTER. Roles and a daily cap count in D1 or refuse. */
      const signed = 'probe-guest-0@example.invalid';
      const first = await ask(workerEnv(s), { who: signed, ip: `198.51.100.${++ipSeq}` });
      measured.firstSignedRequest = first.status;
      if (!hasDb && (ownerSet || s.vars.APEX_DAILY_LIMIT)) {
        if (first.status === 503) add('unsafe', 'no-counter', `${ownerSet ? 'APEX_OWNER_EMAIL' : 'APEX_DAILY_LIMIT'} is set but no D1 database is bound as APEX_DB, so every study request is refused (503). Bind one, or remove the variable.`);
      } else if (!hasDb) add('warn', 'per-isolate', 'No D1 database is bound as APEX_DB, so the per-minute limit is counted per Worker isolate (a speed bump, not a quota) and there is no daily cap.');

      /* THE LIMITS, measured: requests served in one minute, and in one day. */
      const limit = async (label, who, ipFixed) => {
        const env = workerEnv(s);
        let served = 0, refusal = null;
        clock = Math.floor(clock / DAY + 1) * DAY + 30000;   // a fresh UTC day, mid-minute
        for (let i = 0; i < ceiling; i++) {
          const r = await ask(env, { who, ip: ipFixed });
          if (r.status !== 200) { refusal = r; break; }
          served++;
        }
        const perMinute = refusal && refusal.status === 429 && /minute/.test(refusal.message) ? served : null;
        /* The day: step a minute whenever the minute's limit says so. */
        let day = served, dayRefusal = refusal;
        if (perMinute !== null) {
          const start = clock;
          while (day < ceiling && clock - start < DAY - MINUTE) {
            clock += MINUTE;
            let r;
            do { r = await ask(env, { who, ip: ipFixed }); if (r.status === 200) day++; } while (r.status === 200 && day < ceiling);
            if (r.status !== 200 && !(r.status === 429 && /minute/.test(r.message))) { dayRefusal = r; break; }
            dayRefusal = null;
          }
        }
        const daily = dayRefusal && dayRefusal.status === 429 && /Daily/.test(dayRefusal.message) ? day : null;
        const shut = refusal && refusal.status === 403 ? true : false;
        measured[label] = { perMinute: shut ? 0 : perMinute ?? (refusal ? null : `>= ${ceiling}`), daily: shut ? 0 : daily ?? (day >= ceiling ? `>= ${ceiling}` : null), refusedWith: refusal && refusal.status !== 429 ? refusal.status : undefined };
        return measured[label];
      };
      if (first.status === 200 || first.status === 429 || first.status === 403) {
        const guest = await limit(ownerSet ? 'guest' : 'caller', 'probe-guest-1@example.invalid', `198.51.100.${++ipSeq}`);
        if (ownerSet) await limit('owner', owner, `198.51.100.${++ipSeq}`);
        if (guest.daily && typeof guest.daily === 'string') add('warn', 'no-daily-cap', `A signed-in caller was served ${guest.daily} requests in a day without a daily refusal: set APEX_DAILY_LIMIT or APEX_OWNER_EMAIL (with APEX_DB) to cap a day.`);
        if (guest.perMinute && typeof guest.perMinute === 'string') add('warn', 'no-minute-limit', `A signed-in caller was served ${guest.perMinute} requests in one minute: the per-minute limiter is off (APEX_RPM=0) or above the probe.`);
        /* MORE THAN ONE IDENTITY, each from its own address as two people are.
           Each its own allowance; one address, however it is spelled and
           wherever it connects from, one allowance; and under the hatch, no
           allowance per typed header. */
        const env = workerEnv(s);
        clock = Math.floor(clock / DAY + 1) * DAY + 30000;
        const a = 'probe-guest-a@example.invalid', b = 'probe-guest-b@example.invalid';
        let n = 0, r;
        do { r = await ask(env, { who: a, ip: '203.0.113.1' }); if (r.status === 200) n++; } while (r.status === 200 && n < ceiling);
        if (r.status === 429 || r.status === 403) {
          const other = await ask(env, { who: b, ip: '203.0.113.3' });
          const spelled = await ask(env, { who: '  PROBE-Guest-A@Example.Invalid ', ip: '203.0.113.2' });
          measured.identities = { first: n, secondServed: other.status === 200, sameAddressRespelled: spelled.status };
          if (other.status !== 200) add('unsafe', 'shared-allowance', `A second signed-in person was refused (${other.status}) once the first had spent their allowance: identities share one count.`);
          if (spelled.status === 200) add('unsafe', 'respelled-identity', 'The same address in other letter case or spacing was served after its allowance was spent: one person can multiply their quota.');
        } else measured.identities = { first: `>= ${ceiling}` };
        if (anon.status === 200) {
          const hatch = workerEnv(s);
          let m = 0, q;
          do { q = await ask(hatch, { ip: '203.0.113.9', headers: { 'cf-access-authenticated-user-email': `typed-${m}@example.invalid` } }); if (q.status === 200) m++; } while (q.status === 200 && m < ceiling);
          measured.hatchTypedHeader = m;
          if (m >= ceiling) add('unsafe', 'typed-header', 'Under the escape hatch a new typed email header was a new allowance.');
        }
      }

      /* A DAILY CAP IS PER IDENTITY. The Worker has no site-wide ceiling: every
         signed-in person, and every address under the hatch, has a day of their
         own, so a site's spend grows with the people who can sign in. */
      const capped = [measured.owner, measured.guest, measured.caller].some(x => x && typeof x.daily === 'number' && x.daily > 0);
      if (capped) add('note', 'per-identity-cap', 'The daily caps measured here are per identity: the Worker has no site-wide spending ceiling, so the site\'s daily total is each cap times the people Access lets in.');

      /* THE MODELS each listed provider will call. */
      measured.models = {};
      for (const prov of providers) {
        const env = workerEnv(s);
        env.APEX_RPM = '0';
        const allowVar = prov === 'claude' ? 'APEX_CLAUDE_MODELS' : 'APEX_MODELS';
        const mod = { allowed: [], refused: [] };
        const names = [...new Set([...PROBE_MODELS[prov].expected, ...s.models.filter(m => prov === 'claude' ? /^claude/.test(m) : !/^claude/.test(m)), ...PROBE_MODELS[prov].foreign])];
        const roleless = { ...s, vars: { ...s.vars, APEX_OWNER_EMAIL: '', APEX_DAILY_LIMIT: '', APEX_RPM: '0' } };
        for (const m of names) {
          clock += 1;
          const r = await ask(workerEnv(roleless), { p: prov, model: m, who: 'probe-models@example.invalid' });
          if (r.status === 500 && /regular expression/.test(r.message)) { add('unsafe', 'bad-allowlist', `${allowVar} is not a valid regular expression, so every ${prov} request is refused (500).`); break; }
          (r.status === 200 ? mod.allowed : mod.refused).push(m);
        }
        for (const m of SHAPE_PROBES) {
          const r = await ask(workerEnv(roleless), { p: prov, model: m, who: 'probe-models@example.invalid' });
          if (r.status === 200) add('unsafe', 'model-shape', `${prov}: "${m}" was accepted as a model name; it is not a bare model name.`);
        }
        const foreign = PROBE_MODELS[prov].foreign.filter(m => mod.allowed.includes(m));
        if (foreign.length) add('unsafe', 'wide-allowlist', `${allowVar} admits ${foreign.map(m => `"${m}"`).join(', ')}: anchor it (^…$) and name the models meant.`);
        const missing = s.models.filter(m => (prov === 'claude') === /^claude/.test(m) && !mod.allowed.includes(m));
        if (missing.length) add('warn', 'model-refused', `${allowVar} refuses ${missing.map(m => `"${m}"`).join(', ')}, which this file says the app should use.`);
        measured.models[prov] = mod;
      }
      reports.push({ environment: s.environment, findings, measured });
    }

    /* PREVIEW AND PRODUCTION, one counter or two. */
    const ids = new Map();
    for (const s of settings.envs) {
      const id = s.bindings.APEX_DB && s.bindings.APEX_DB.database_id;
      if (!id) continue;
      if (ids.has(id)) {
        const r = reports.find(x => x.environment === s.environment);
        r.findings.push({ level: 'warn', id: 'shared-database', text: `This environment's APEX_DB is the same D1 database as "${ids.get(id)}"'s, so they share one counter: a preview's requests spend production's allowance.` });
      } else ids.set(id, s.environment);
    }
  } finally {
    Date.now = realNow; globalThis.fetch = realFetch;
  }
  return reports;
}

export function render(reports) {
  const out = [];
  for (const r of reports) {
    out.push(`\n── ${r.environment} ──`);
    const m = r.measured;
    if (m.unauthenticated !== undefined) out.push(`  a caller with no Access identity      ${m.unauthenticated === 200 ? 'SERVED' : 'refused (' + m.unauthenticated + ')'}`);
    for (const role of ['owner', 'guest', 'caller']) if (m[role]) out.push(`  ${role.padEnd(6)} served a minute / a day   ${m[role].perMinute ?? '—'} / ${m[role].daily ?? '—'}${m[role].refusedWith ? '  (refused ' + m[role].refusedWith + ')' : ''}`);
    if (m.identities) out.push(`  a second person after the first's allowance  ${m.identities.secondServed === undefined ? 'not reached' : m.identities.secondServed ? 'served' : 'REFUSED'}`);
    for (const [p, mod] of Object.entries(m.models || {})) out.push(`  ${p} models allowed: ${mod.allowed.join(', ') || 'none'}`);
    for (const f of r.findings) out.push(`  ${f.level.toUpperCase().padEnd(6)} ${f.text}`);
    if (!r.findings.length) out.push('  no findings');
  }
  return out.join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.argv.slice(2).find(a => !a.startsWith('--'));
  if (!file) { console.error('usage: node scripts/worker-policy.mjs <settings.json> [--json]'); process.exit(2); }
  let raw;
  try { raw = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { console.error(`worker-policy: cannot read ${file}: ${e.message}`); process.exit(2); }
  const settings = readSettings(raw);
  if (settings.problems.length) { for (const p of settings.problems) console.error('worker-policy: ' + p); process.exit(2); }
  const reports = await checkPolicy(settings);
  if (process.argv.includes('--json')) console.log(JSON.stringify(reports, null, 2));
  else console.log(render(reports));
  const unsafe = reports.flatMap(r => r.findings).filter(f => f.level === 'unsafe').length;
  console.log(`\n${unsafe ? unsafe + ' unsafe finding(s)' : 'no unsafe finding'}: measured offline on src/worker/apex.js; Cloudflare was not asked.`);
  process.exit(unsafe ? 1 : 0);
}
