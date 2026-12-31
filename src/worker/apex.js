/* ═══════════════════════════════════════════════════════════════════════════
   apex.js — the Cloudflare Worker that holds the hosted provider keys.

   Systole is a local-first app: the question bank, the notes, the figures, the
   scheduling and the tool execution all stay on the iPad. Exactly one thing
   moves to the edge — the hosted provider keys, GEMINI_API_KEY and, if Claude
   is offered, ANTHROPIC_API_KEY — so the app can be opened without anyone
   pasting a secret into it.

   WHY A _worker.js AND NOT A /functions DIRECTORY. Pages builds Functions from
   a functions/ folder, and that folder is ignored by dashboard direct upload,
   which is how this gets deployed: a zip, dragged from the iPad's Files app. A
   _worker.js at the root of the upload IS honoured. So this single module both
   answers /api/apex and serves the static site, and it drops into the zip that
   already exists. No Wrangler, no laptop, no second domain, no CORS.

   The Gemini relay preserves signed parts byte-for-byte. The Claude relay
   forwards Messages with local study tools and fixed upstream destinations.
   The Worker sets the output budget and the streaming mode (the route's, not a
   field of the body); the CLIENT names the model, in ?model=, and the Worker
   checks it against an allowlist (claude-* by default, APEX_CLAUDE_MODELS to
   narrow it; APEX_MODELS for Gemini), as modelRe below does for both.

   WHAT ACTUALLY PROTECTS THE BILL, honestly ordered:
     1. Cloudflare Access in front of the whole project — only a signed-in
        address reaches this at all. This line USED TO BE THE WHOLE PROTECTION:
        the Access identity was read for rate-limit bucketing and never
        required, so a project deployed without that policy — or with it
        removed, or scoped to the wrong path — was a public proxy to this key,
        and nothing in the code would have said so. It is now enforced here
        rather than assumed of the deployment: no identity, no request, unless
        APEX_ALLOW_UNAUTHENTICATED is set to exactly "yes" by someone who meant
        it (wrangler dev, or a deployment kept private some other way). And the
        identity is the token Access SIGNS, checked here against the team's
        published keys (ACCESS_TEAM_DOMAIN, ACCESS_AUD) — not a header naming
        someone, which any client can type. See accessVerifier() below.
     2. The output clamp below, and the input cap beside it (MAX_TEXT,
        MAX_IMAGES, inputProblem()): together they bound what one request can
        cost. The clamp alone does not: a model's whole context of input costs
        more than a clamped answer.
     3. The body cap.
     4. The rate limiter. It counts model listings and validated generations.
        Without a database it is best-effort and says so: a
        Worker isolate has no shared counter, so two isolates keep two tallies,
        a speed bump for a runaway loop, not a quota. Bind a D1 database as
        APEX_DB and every isolate counts against one table (overSharedRate()
        below). Do that before this URL is shared beyond one person.
   ═══════════════════════════════════════════════════════════════════════════ */

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';

/* Vision turns legitimately carry a few base64 figures — four note figures at
   ~130 KB each, plus the question's own — so the cap has to clear about 2 MB
   without being unbounded. */
const MAX_BODY = 6 * 1024 * 1024;
/* WHAT IS LEFT WHEN THE PICTURES ARE TAKEN OUT has its own cap. 6 MB of plain
   text is about a million tokens, a whole context window, on every request a
   guest's daily allowance permits. The app's largest turn is about 270 KB of
   words (six steps of tool results cut at 9,000 characters each, the grounded
   notes, sixteen messages of history) and eight pictures (a question's figures,
   at most four, and four from notes); each cap is about twice that. */
const MAX_TEXT = 512 * 1024;
const MAX_IMAGES = 16;

/* The scan that finds generationConfig used to start with a 64 KB window over
   the head of the body, on the theory that the field is near the front. It was
   removed with the indexOf anchor it belonged to — see objectKeys() below.

   Worth keeping the reason the window was already known to be wrong, because
   it is the same shape of mistake: the streaming body is ordered
   systemInstruction, tools, generationConfig, contents, and systemInstruction
   carries the system prompt PLUS every retrieved note clipped at 4000
   characters PLUS the memory block. Four notes and a full memory is
   comfortably past 64 KB, so a heavy grounded turn pushed generationConfig out
   of the window and got a 400 from its own edge. A fallback covered it. Both
   are gone now: the replacement skips over string contents natively, so the
   payload it was trying to avoid reading is the part it no longer reads. */

const CLAUDE = 'https://api.anthropic.com/v1';
/* The models called when the owner names none. Every chat Gemini, but not the
   picture, sound, live, embedding and agent models the app never offers
   (GEM_NOT_CHAT, src/core/apexwire.js); and the three Claude families
   ApexClaude.pick() chooses from. APEX_MODELS and APEX_CLAUDE_MODELS replace
   these whole. tests/verify-worker.js holds both to what the app would use. */
const DEFAULT_MODEL_RE = /^gemini-(?!(?:.*-)?(?:image|tts|audio|live|embedding|robotics|computer-use|deep-research)(?:-|$))[a-z0-9][a-z0-9.\-]*$/;
const DEFAULT_CLAUDE_RE = /^claude-(?:[a-z0-9.]+-)*(?:haiku|sonnet|opus)(?:-[a-z0-9.]+)*$/;
const DEFAULT_MAX_OUTPUT = 4096;
const DEFAULT_RPM = 20;
const TIMEOUT_MS = 120000;      // generous: a long grounded answer streams for a while

/* Best-effort, per-isolate. See the note at the top of the file. */
const seen = new Map();
function sweep(minute) {
  /* The sweep has to run on the NEW-key path, not only the repeat path. It was
     originally below the early return, which is exactly backwards: a repeat
     caller reuses one entry and grows nothing, while a stream of distinct
     callers — the case the map actually needs defending against — took the
     early return every time and never swept. */
  if (seen.size <= 500) return;
  for (const [k, v] of seen) if (v.minute !== minute) seen.delete(k);
}
function overRate(key, limit) {
  const minute = Math.floor(Date.now() / 60000);
  const at = seen.get(key);
  if (!at || at.minute !== minute) { seen.set(key, { minute, n: 1 }); sweep(minute); return false; }
  at.n++;
  sweep(minute);
  return at.n > limit;
}

/* ── A COUNTER EVERY ISOLATE SHARES, when the deployment has one ─────────────
   overRate() is per isolate. A Pages project cannot have Workers' rate-limiting
   binding (it is not among the bindings Pages lists), and a Durable Object
   needs a second Worker. It can have D1, and D1's single primary makes one
   upsert an atomic count. So: bind a D1 database as APEX_DB (Settings ->
   Bindings -> D1) and every isolate, in every location, counts against one
   row per caller per minute. Unbound, nothing here runs.

   IF THE DATABASE FAILS, THE ISOLATE'S OWN LIMITER ANSWERS. A broken counter
   must not become an open door to the key, and it must not take the tutor
   down either; the per-isolate tally is the speed bump it always was.

   The table is made on first use, and minutes older than two are swept once a
   minute per binding, so the table holds about one row per recent caller. */
const RATE_TABLE = 'CREATE TABLE IF NOT EXISTS apex_rate (who TEXT NOT NULL, minute INTEGER NOT NULL, ' +
  'n INTEGER NOT NULL, PRIMARY KEY (who, minute))';
const RATE_COUNT = 'INSERT INTO apex_rate (who, minute, n) VALUES (?1, ?2, 1) ' +
  'ON CONFLICT (who, minute) DO UPDATE SET n = n + 1 RETURNING n';
const RATE_SWEEP = 'DELETE FROM apex_rate WHERE minute < ?1';
/* ONE VARIABLE NAMES THE OWNER: APEX_OWNER_EMAIL. Roles, quotas and the
   shared-content guard below all read it through ownerEmail(). The guard used
   to read SYSTOLE_OWNER_EMAIL, a second name nothing documented, so an owner
   who set the documented one was still refused there. docs/IPAD.md lists
   every role and quota variable. */
function ownerEmail(env) {
  return String(env.APEX_OWNER_EMAIL || '').trim().toLowerCase();
}
function roleFor(email, env) {
  const owner = ownerEmail(env);
  return owner && String(email || '').trim().toLowerCase() === owner ? 'owner' : 'guest';
}
function roleQuotasEnabled(env) {
  return Boolean(ownerEmail(env));
}
/* A role's quotas. An explicit 0 means zero, so APEX_GUEST_DAILY=0 shuts guests
   out; it used to be read as "unset" and gave them the default. A value that is
   not a whole number still falls back to the default, as positiveInt() says. */
function roleQuota(env, role) {
  return role === 'owner'
    ? { rpm: positiveInt(env.APEX_OWNER_RPM, 20), daily: positiveInt(env.APEX_OWNER_DAILY, 300) }
    : { rpm: positiveInt(env.APEX_GUEST_RPM, 20), daily: positiveInt(env.APEX_GUEST_DAILY, 20) };
}
/* WHO THE PAGE IS FOR, told to the page. With an owner named, the page itself is answered with the caller's role in a cookie,
   read from the identity Access signed, so the app knows before it draws anything, offline too, that this is a guest's copy
   (src/app/guest.js). It grants nothing, and a guest who deletes it gains only screens: what a guest may not have is refused
   below, by the signed identity. With no owner named there are no roles, and a cookie left from before is taken back. A
   caller nobody vouched for is told nothing. The page is set on the first visit, at each new sign-in, and whenever a new
   build installs, since the service worker then fetches the page again. */
const ROLE_COOKIE = 'systole_role';
async function roleCookie(request, env, path, verifyAccess) {
  if (path !== '/' && path !== '/index.html') return null;
  if (!roleQuotasEnabled(env)) {
    return /(?:^|;\s*)systole_role=/.test(request.headers.get('cookie') || '')
      ? `${ROLE_COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax` : null;
  }
  const access = await verifyAccess(request, env);
  return access.email ? `${ROLE_COOKIE}=${roleFor(access.email, env)}; Path=/; Max-Age=34560000; Secure; SameSite=Lax` : null;
}
/* THE OWNER'S NOTES AND THEIR FIGURES, WHICH A GUEST IS NOT GIVEN. scripts/build-pwa.js writes them as content/refs-seed.json
   and content/refs-images/<unit>.json, and a guest's app asks for neither. The name is looked for anywhere in the decoded
   path, so a path written another way is refused too. */
const OWNER_NOTES = /refs-(?:seed|images)/i;
const NOT_A_GUESTS = 'These notes belong to the site owner and are not shared.';
/* The Worker's own refusals about its quotas. src/core/providererror.js's
   site() recognises each by these words and tells the learner what it means;
   tests/verify-providererror-pure.js and tests/verify-worker.js hold the pair. */
const NO_COUNTER = 'APEX_OWNER_EMAIL is set but no APEX_DB database is bound, so study requests cannot be ' +
  'counted. Bind a D1 database as APEX_DB, or remove APEX_OWNER_EMAIL.';
const COUNTER_DOWN = 'The shared usage counter is temporarily unavailable. Try again shortly.';
const NO_ALLOWANCE = 'This site gives your account no study requests.';
const DAILY_CAP = 'Daily study request limit reached. Resets at midnight UTC.';
const rateReady = new WeakSet(), rateSwept = new WeakMap();
async function overSharedRate(db, key, limit, minute) {
  if (!rateReady.has(db)) { await db.prepare(RATE_TABLE).run(); rateReady.add(db); }
  if (rateSwept.get(db) !== minute) { rateSwept.set(db, minute); await db.prepare(RATE_SWEEP).bind(minute - 2).run(); }
  const row = await db.prepare(RATE_COUNT).bind(key, minute).first();
  const n = row ? Number(row.n) : NaN;
  if (!Number.isFinite(n)) throw new Error('the shared counter returned no count');
  return n > limit;
}

/* EVERY ONE OF THESE IS A STRING FROM A DASHBOARD FIELD, and each of the three
   fails differently when it is a typo:

     APEX_RPM        +"twenty" is NaN, and NaN > 0 is false — so the rate-limit
                     branch is skipped entirely and the limiter silently turns
                     OFF. A misconfigured limit that stops limiting is the worst
                     of the three, because nothing about it looks wrong.
     APEX_MAX_OUTPUT NaN reaches the clamp and gets written into the body as
                     "maxOutputTokens":NaN, which is not valid JSON — so every
                     request fails at Google with an opaque error.
     APEX_MODELS     new RegExp() on a bad pattern throws, is caught by the
                     outer handler, and surfaces as "Could not reach Google" —
                     blaming Google for a typo in your own settings.

   So: parse strictly and fall back to the documented default, and let a bad
   regex say which variable is wrong. */
function positiveInt(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && Math.floor(n) === n ? n : fallback;
}

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });

/* Shaped like Google's own error envelope, because the app's apiError() already
   reads .error.message and turns it into a sentence a fellow can act on. */
const fail = (status, message) => json(status, { error: { message } });

async function fetchProvider(fetchImpl, url, options) {
  // Workers supports manual redirects. Keep the provider key on its intended host.
  const response = await fetchImpl(url, { ...options, redirect: 'manual' });
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel().catch(() => {});
    return fail(502, 'The provider returned an unexpected redirect.');
  }
  return response;
}

/* Stop reading at the byte cap even when Content-Length is absent or false.
   request.text() buffers the entire stream before a caller can reject it. */
async function limitedText(request, max = MAX_BODY) {
  if (!request.body) return '';
  const reader = request.body.getReader(), decoder = new TextDecoder();
  let bytes = 0, raw = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return raw + decoder.decode();
      bytes += value.byteLength;
      if (bytes > max) {
        try { await reader.cancel(); } catch (_) { /* still reject an oversized body */ }
        return null;
      }
      raw += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }
}

/* WHAT A PROVIDER SAYS WHEN IT REFUSES, WITHOUT THE KEY. Google's refusal of a
   suspended key quotes it ("Consumer 'api_key:…' has been suspended"), in the
   message and again in the details, and the app shows a relay 403 in the
   provider's words: a guest would read the owner's key. So a refusal is read
   here, up to MAX_REFUSAL, and passed on with the key taken out and nothing
   else changed. The key is looked for trimmed: a header is sent without the
   spaces around its value, so that is how it is quoted. An answer that is not
   a refusal is still streamed and never read. */
const MAX_REFUSAL = 64 * 1024;
async function refusalFrom(upstream, key) {
  const headers = { 'content-type': upstream.headers.get('content-type') || 'application/json', 'cache-control': 'no-store' };
  const retryAfter = upstream.headers.get('retry-after');
  if (retryAfter) headers['retry-after'] = retryAfter;
  const text = await limitedText(new Response(upstream.body), MAX_REFUSAL);
  const body = text === null ? JSON.stringify({ error: { message: 'The provider refused the request.' } }) : text;
  if (text === null) headers['content-type'] = 'application/json';
  const secret = key.trim();
  return new Response(secret ? body.split(secret).join('[redacted]') : body, { status: upstream.status, headers });
}

/* The keys of the JSON object that opens at `open`, at that object's own
   level: [{ name, at, valueAt }], plus where the object ends. null if it never
   closes.

   WHY NOT indexOf. The first anchor was raw.indexOf('"generationConfig"'). JSON
   escapes a quote inside a string as \", so the name with bare quotes cannot
   appear inside prose — but it can be a whole string VALUE, and then indexOf
   stopped on a word in the fellow's question and the request was refused with
   "maxOutputTokens is required". So: track string state, count depth, and call
   a string a key only when a colon follows it.

   STRINGS ARE JUMPED, NOT WALKED. A vision request carries figures as inline
   base64 and runs to megabytes; indexOf finds each closing quote natively and
   base64 holds neither quotes nor backslashes, so a figure is crossed in one
   call. The body is parsed once, to refuse what is not strict JSON (the end of
   clampOutput()), and never re-serialised: what Google signed goes back as it
   came.

   A quote closes a string only when an EVEN number of backslashes precedes
   it: \\" ends the string, \" does not. */
function closingQuote(raw, open) {
  for (let close = open; ;) {
    close = raw.indexOf('"', close + 1);
    if (close < 0) return -1;
    let b = close - 1, slashes = 0;
    while (b >= 0 && raw[b] === '\\') { slashes++; b--; }
    if (slashes % 2 === 0) return close;
  }
}
function objectKeys(raw, open) {
  const keys = [];
  let depth = 0;
  for (let i = open; i < raw.length; i++) {
    const c = raw[i];
    if (c === '"') {
      const close = closingQuote(raw, i);
      if (close < 0) return null;
      if (depth === 1) {
        let j = close + 1;
        while (j < raw.length && /\s/.test(raw[j])) j++;
        if (raw[j] === ':') {
          let v = j + 1;
          while (v < raw.length && /\s/.test(raw[v])) v++;
          keys.push({ name: raw.slice(i + 1, close), at: i, valueAt: v });
        }
      }
      i = close;
    } else if (c === '{' || c === '[') depth++;
    else if ((c === '}' || c === ']') && --depth === 0) return { keys, end: i + 1 };
  }
  return null;
}

/* Whether any object in the body, at any depth, holds one name twice. raw has
   already parsed as strict JSON, so a string with a colon after it is a key.
   JSON.parse keeps the last copy; Google may join them or keep the first, so
   what inputProblem() checked would not be all that Google reads. Strings are
   jumped here as in objectKeys(). */
function repeatedKey(raw) {
  const open = [];                    // a Set of names for an object, null for a list
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === '"') {
      const close = closingQuote(raw, i), names = open[open.length - 1];
      if (names) {
        let j = close + 1;
        while (/\s/.test(raw[j])) j++;
        if (raw[j] === ':') {
          const written = raw.slice(i + 1, close);
          const name = written.includes('\\') ? JSON.parse(raw.slice(i, close + 1)) : written;
          if (names.has(name)) return true;
          names.add(name);
        }
      }
      i = close;
    } else if (c === '{') open.push(new Set());
    else if (c === '[') open.push(null);
    else if (c === '}' || c === ']') open.pop();
  }
  return false;
}

/* ── WHAT ONE REQUEST MAY CARRY IN ───────────────────────────────────────────
   Words and pictures, which is all the app sends. A link to a file or a web
   page makes the provider load it as input, and a document or a sound sent as
   data is input too, none of it in proportion to the body, so all are refused.
   Everything that is not a picture counts as text.

   Both take the parsed body and return { error }, or { images, bytes }: how
   many pictures, and how many bytes of the body they are. */
const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
/* Google reads one object where a list is expected as a list of one. */
const listOf = v => Array.isArray(v) ? v : v === undefined || v === null ? [] : [v];
const NOT_CARRIED = { error: 'The request has content the hosted relay does not carry: only text, pictures and study tools.' };
function geminiInput(parsed) {
  let images = 0, bytes = 0;
  for (const content of [...listOf(parsed.contents), ...listOf(parsed.systemInstruction)]) {
    if (!isObject(content)) return NOT_CARRIED;
    for (const part of listOf(content.parts)) {
      /* An underscore is a field's proto name (file_data, inline_data), which
         neither the app nor a reply it plays back ever uses. A name this does
         not know is let through as text: a reply's parts go back as they came,
         and Google may add to them. */
      if (!isObject(part) || 'fileData' in part || Object.keys(part).some(k => k.includes('_'))) return NOT_CARRIED;
      const reply = part.functionResponse, picture = part.inlineData;
      if (reply !== undefined && !(isObject(reply) && Object.keys(reply).every(k => ['name', 'response', 'id'].includes(k)))) return NOT_CARRIED;
      if (picture === undefined) continue;
      if (!isObject(picture) || typeof picture.data !== 'string' || !/^image\//.test(picture.mimeType) ||
          Object.keys(picture).length !== 2) return NOT_CARRIED;
      images++;
      bytes += picture.data.length;
    }
  }
  return { images, bytes };
}
const CLAUDE_BLOCKS = ['text', 'image', 'tool_use', 'tool_result', 'thinking', 'redacted_thinking'];
function claudeInput(parsed) {
  let images = 0, bytes = 0;
  const { system } = parsed;
  if (system !== undefined && typeof system !== 'string' &&
      !(Array.isArray(system) && system.every(b => isObject(b) && b.type === 'text'))) return NOT_CARRIED;
  for (const message of parsed.messages) {
    if (!isObject(message)) return NOT_CARRIED;
    if (typeof message.content === 'string') continue;
    if (!Array.isArray(message.content)) return NOT_CARRIED;
    for (const block of message.content) {
      if (!isObject(block) || !CLAUDE_BLOCKS.includes(block.type)) return NOT_CARRIED;
      if (block.type === 'tool_result' && block.content !== undefined && typeof block.content !== 'string') return NOT_CARRIED;
      if (block.type !== 'image') continue;
      if (!isObject(block.source) || block.source.type !== 'base64' || typeof block.source.data !== 'string') return NOT_CARRIED;
      images++;
      bytes += block.source.data.length;
    }
  }
  return { images, bytes };
}
/* Why this input is not forwarded, as a response, or null. size is the body's in bytes. */
function inputProblem(input, size) {
  if (input.error) return fail(400, input.error);
  if (input.images > MAX_IMAGES) return fail(400, `A request can carry ${MAX_IMAGES} pictures at most.`);
  if (size - input.bytes > MAX_TEXT)
    return fail(413, 'That request has too much text for this site. Shorten your message, or ask it as a new question.');
  return null;
}

/* The one key of that name at the object's own level, or why there is not
   exactly one. Every way the scan and Google's parser could disagree about
   which value counts is refused rather than guessed at:

     - the key twice: a parser may keep the first or the last, so a request
       carrying "maxOutputTokens":2000 and then 100000 was judged on one and
       sent with both;
     - a key name with a backslash in it: "generationConfig" is the
       same key to a parser and a different string to this scan, so it would
       be a second copy the duplicate check could not see. JSON.stringify,
       which is how the app writes its body, never escapes a letter. */
function onlyKey(raw, obj, name, where) {
  if (obj.keys.some(k => k.name.includes('\\')))
    return { error: `${where} has a key written with an escape; send plain key names.` };
  const hits = obj.keys.filter(k => k.name === name);
  if (!hits.length) return { error: `${where === 'the request' ? '' : where + '.'}${name} is required.` };
  if (hits.length > 1) return { error: `${name} appears ${hits.length} times in ${where}; send it once.` };
  return { key: hits[0] };
}

/* Clamp maxOutputTokens without rebuilding the body. Returns { body } or
   { error }.

   THE VALUE IS READ AS A WHOLE JSON NUMBER. It was /(\d+)/, the leading
   digits, so "maxOutputTokens":1e5 read as 1 and went to Google as 100,000
   tokens against a 2,000 cap. Now the whole number token is read, it must
   end where the value ends, and it must be a positive whole number; anything
   else is refused, not reinterpreted. A string such as "100000", which
   Google's int32 parsing would accept, is not a number token and is refused.

   BOUNDED BY THE OBJECT, NOT BY A FIXED NUMBER OF CHARACTERS: only a key at
   generationConfig's own level counts, so a field of the same name inside a
   responseSchema, or a note quoting "maxOutputTokens": 99999, is neither
   read nor rewritten. */
const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/;
function clampOutput(raw, max) {
  let open = 0;
  while (open < raw.length && /\s/.test(raw[open])) open++;
  if (raw[open] !== '{') return { error: 'The request must be a JSON object.' };
  const root = objectKeys(raw, open);
  if (!root) return { error: 'The request is malformed.' };
  if (raw.slice(root.end).trim()) return { error: 'The request has something after its closing brace.' };
  /* Google reads a field by its proto name as well as its camelCase one, so a
     generation_config beside generationConfig, or a max_output_tokens beside
     maxOutputTokens, would set the output budget past the clamp, which reads
     only the camelCase names. Both are refused, as candidate_count is below. */
  if (root.keys.some(k => k.name === 'generation_config'))
    return { error: 'Use generationConfig instead of generation_config.' };
  if (root.keys.some(k => k.name === 'tools')) {
    const tk = onlyKey(raw, root, 'tools', 'the request');
    if (tk.error) return tk;
    if (raw[tk.key.valueAt] !== '[') return { error: 'tools must be an array of local functionDeclarations.' };
    const arr = objectKeys(raw, tk.key.valueAt);
    if (!arr) return { error: 'tools is malformed.' };
    let parsedTools;
    try { parsedTools = JSON.parse(raw.slice(tk.key.valueAt, arr.end)); }
    catch (_) { return { error: 'tools is malformed.' }; }
    const validLocalTool = t => t && typeof t === 'object' && !Array.isArray(t) &&
      Object.keys(t).every(k => k === 'functionDeclarations') && Array.isArray(t.functionDeclarations);
    if (!Array.isArray(parsedTools) || !parsedTools.every(validLocalTool)) {
      return { error: 'Only local functionDeclarations tools are supported on the hosted Gemini relay.' };
    }
  }
  const gc = onlyKey(raw, root, 'generationConfig', 'the request');
  if (gc.error) return gc;
  if (raw[gc.key.valueAt] !== '{') return { error: 'generationConfig must be an object.' };
  const cfg = objectKeys(raw, gc.key.valueAt);
  if (!cfg) return { error: 'generationConfig is malformed.' };
  if (cfg.keys.some(k => k.name === 'max_output_tokens'))
    return { error: 'Use generationConfig.maxOutputTokens instead of max_output_tokens.' };
  const mo = onlyKey(raw, cfg, 'maxOutputTokens', 'generationConfig');
  if (mo.error) return mo;

  /* maxOutputTokens applies to each candidate, not the whole request. Apex
     consumes one answer, so additional candidates only multiply billed output.
     Keep omission (Google's default of one), but refuse ambiguity and anything
     except one when the field is supplied. onlyKey also rejects escaped keys. */
  if (cfg.keys.some(k => k.name === 'candidate_count'))
    return { error: 'Use generationConfig.candidateCount, set to 1, instead of candidate_count.' };
  if (cfg.keys.some(k => k.name === 'candidateCount')) {
    const cc = onlyKey(raw, cfg, 'candidateCount', 'generationConfig');
    if (cc.error) return cc;
    const token = NUMBER.exec(raw.slice(cc.key.valueAt, cc.key.valueAt + 64));
    let end = cc.key.valueAt + (token ? token[0].length : 0);
    while (end < raw.length && /\s/.test(raw[end])) end++;
    if (!token || Number(token[0]) !== 1 || (raw[end] !== ',' && raw[end] !== '}'))
      return { error: 'generationConfig.candidateCount must be 1.' };
  }

  const at = mo.key.valueAt;
  const m = NUMBER.exec(raw.slice(at, at + 64));
  let after = at + (m ? m[0].length : 0);
  while (after < raw.length && /\s/.test(raw[after])) after++;
  const n = m ? Number(m[0]) : NaN;
  if (!m || (raw[after] !== ',' && raw[after] !== '}') || !Number.isInteger(n) || n < 1)
    return { error: 'generationConfig.maxOutputTokens must be a positive whole number.' };
  /* Apex sends contents, tools, systemInstruction and generationConfig, and
     inside that maxOutputTokens, candidateCount and thinkingConfig. Anything
     else, cachedContent or an audio response among them, would go out on the
     hosted key. The body itself is still forwarded, not rebuilt: a rebuild
     could drop an image or a thought signature. */
  const TOP = ['contents', 'tools', 'systemInstruction', 'generationConfig'];
  const CFG = ['maxOutputTokens', 'candidateCount', 'thinkingConfig'];
  if (root.keys.some(k => k.name.includes('\\') || !TOP.includes(k.name)))
    return { error: 'The request has a field the hosted Gemini relay does not send.' };
  if (cfg.keys.some(k => k.name.includes('\\') || !CFG.includes(k.name)))
    return { error: 'generationConfig has a field the hosted Gemini relay does not send.' };
  /* ONLY STRICT JSON IS FORWARDED. Google's parser also reads 'single-quoted'
     and unquoted names, and the scan above knows only the double quote:
     {"generationConfig":{…},'tools':[{'google_search':{}}]} was one key to it
     and two to Google, and a single-quoted string could hide a whole decoy
     generationConfig. JSON.parse reads none of that, so a body it accepts, with
     no name twice, has one meaning. The parse only judges: the body goes on as
     it came. */
  let parsed;
  try { parsed = JSON.parse(raw); } catch (_) { return { error: 'The request is not valid JSON.' }; }
  if (repeatedKey(raw)) return { error: 'The request has the same field twice in one object; send it once.' };
  const input = geminiInput(parsed);
  if (n <= max) return { body: raw, input };
  return { input, body: raw.slice(0, at) + String(max) + raw.slice(at + m[0].length) };
}

/* ── WHO IS ASKING: the token Access signs, checked here ─────────────────────
   The gate in handleApex used to take the caller's word for it. It read
   cf-access-authenticated-user-email, which Access sets when Access is in
   front — but a deployment WITHOUT Access in front is the case the gate
   exists for, and there that header is whatever the client sent. One typed
   header was an identity, and the key went out.

   What a client cannot type is Cf-Access-Jwt-Assertion: a JWT Access signs
   (RS256) with the team's key on every request it lets through. So that is
   what is checked, with WebCrypto, before the key is used:

     - the signature, against the keys the team publishes at
       <team domain>/cdn-cgi/access/certs, picked by the token's kid;
     - iss, which must be that same team;
     - aud, which must include this application's AUD tag. Every application
       in a team is signed with the same keys, so a token for another of the
       owner's Access applications verifies perfectly and is still not for
       this one;
     - exp, which is required, and nbf when it is present;
     - email, which becomes the identity. Nothing else in the request does.

   Which team and which application come from the Worker's own environment,
   and the gate fails closed without them:

     ACCESS_TEAM_DOMAIN  the Zero Trust team domain, yourteam.cloudflareaccess.com
     ACCESS_AUD          the Application Audience (AUD) tag of the Access
                         application in front of this project

   The keys are fetched from ACCESS_TEAM_DOMAIN and nowhere else — never from
   anything the token names, since a token is free to name a key server its
   author runs. They are kept for CERTS_TTL_MS per isolate. A key Access
   starts signing with is therefore accepted at most that long after it is
   published; until then a token signed with it is refused, never let
   through. A fetch that fails is not remembered, so the next request tries
   again.

   fetchCerts(url) is how the keys are fetched: the platform's fetch in
   production (checkAccess below), a stub in tests/verify-worker.js. */
const CERTS_TTL_MS = 5 * 60 * 1000;
/* Access mints the token on one machine and this reads it on another, so a
   token minted this second can carry an nbf a moment ahead of this clock. It
   is not refused for that. exp gets no such allowance. */
const NBF_SKEW_S = 60;

const SET_ACCESS = 'Set ACCESS_TEAM_DOMAIN (your Zero Trust team domain, like ' +
  'yourteam.cloudflareaccess.com) and ACCESS_AUD (the Application Audience (AUD) tag of the ' +
  'Access application in front of this project) in Settings → Environment variables — or, if ' +
  'this deployment is private by other means, set APEX_ALLOW_UNAUTHENTICATED to "yes". ' +
  'Until then the Gemini key is not handed out.';

/* ACCESS_TEAM_DOMAIN as typed into a dashboard field: the bare domain Zero
   Trust shows, or the same with https:// in front (Cloudflare's own examples
   write it that way), with or without a trailing slash, in any case. Anything
   else — a path, a port, http — is refused by name rather than guessed at: a
   wrong team is a gate that refuses everyone, and the refusal should say
   which setting did it. Returns the bare host, lower-cased, or null. */
function teamHost(value) {
  const host = value.replace(/^https:\/\//i, '').replace(/\/$/, '').toLowerCase();
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : null;
}

/* base64url as a JWT writes it — no padding, - and _ for + and / — to bytes,
   or null if it is not that. */
function unb64url(s) {
  if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
/* A JWT segment that must decode to a JSON object, or null. */
function jsonPart(s) {
  const bytes = unb64url(s);
  if (!bytes) return null;
  try {
    const v = JSON.parse(new TextDecoder().decode(bytes));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch (_) { return null; }
}

/* Returns verifyAccess(request, env), which resolves to { email } for a
   request Access let through, or { status, message } for one it did not. */
export function accessVerifier(fetchCerts) {
  const cache = new Map();          // certs URL → { at, keys: Map(kid → CryptoKey) }

  async function teamKeys(url) {
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < CERTS_TTL_MS) return hit.keys;
    const r = await fetchCerts(url);
    if (!r.ok) throw new Error(`the certs endpoint answered ${r.status}`);
    const listed = ((await r.json()) || {}).keys;
    const keys = new Map();
    for (const k of Array.isArray(listed) ? listed : []) {
      if (!k || k.kty !== 'RSA' || typeof k.kid !== 'string') continue;
      try {
        keys.set(k.kid, await crypto.subtle.importKey('jwk', { kty: 'RSA', n: k.n, e: k.e },
          { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
      } catch (_) { /* one key that will not import does not cost the others */ }
    }
    if (!keys.size) throw new Error('the certs endpoint listed no usable key');
    cache.set(url, { at: Date.now(), keys });
    return keys;
  }

  const refuse = (status, message) => ({ status, message });
  const bad = why => refuse(403, `The Cloudflare Access token on this request was refused: ${why}.`);

  return async function verifyAccess(request, env) {
    const domain = String(env.ACCESS_TEAM_DOMAIN || '');
    const aud = String(env.ACCESS_AUD || '');
    if (!domain || !aud) {
      const missing = [!domain && 'ACCESS_TEAM_DOMAIN', !aud && 'ACCESS_AUD'].filter(Boolean);
      return refuse(403, `This deployment cannot check who is asking: ${missing.join(' and ')} ` +
        `${missing.length > 1 ? 'are' : 'is'} not set. ${SET_ACCESS}`);
    }
    const host = teamHost(domain);
    if (!host) {
      return refuse(403, 'ACCESS_TEAM_DOMAIN is not a team domain: it should read like ' +
        `yourteam.cloudflareaccess.com. ${SET_ACCESS}`);
    }
    const iss = 'https://' + host;

    const token = request.headers.get('cf-access-jwt-assertion');
    if (!token) {
      return refuse(403,
        'This request carries no Cloudflare Access token, so nothing says who is asking. Put ' +
        'Cloudflare Access in front of the project so only you can reach it — or, if it is ' +
        'private by other means, set APEX_ALLOW_UNAUTHENTICATED to "yes" in Settings → ' +
        'Environment variables. Until one of those is true the Gemini key is not handed out.');
    }
    const parts = token.split('.');
    const head = parts.length === 3 ? jsonPart(parts[0]) : null;
    if (!head) return bad('it is not a JWT');
    if (head.alg !== 'RS256') return bad('it is not signed with RS256');
    const claims = jsonPart(parts[1]);
    const sig = unb64url(parts[2]);
    if (!claims || !sig) return bad('it is not a JWT');

    const now = Date.now() / 1000;
    if (claims.iss !== iss) return bad('its issuer (iss) is not the team in ACCESS_TEAM_DOMAIN');
    if (!(Array.isArray(claims.aud) ? claims.aud : [claims.aud]).includes(aud)) {
      return bad('its audience (aud) does not include ACCESS_AUD');
    }
    if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) return bad('it carries no expiry (exp)');
    if (now >= claims.exp) return bad('it has expired (exp); reload the page and sign in again');
    if (claims.nbf !== undefined && !(typeof claims.nbf === 'number' && claims.nbf <= now + NBF_SKEW_S)) {
      return bad('it is not valid yet (nbf)');
    }
    if (typeof claims.email !== 'string' || !claims.email.trim()) return bad('it names no email address');

    let keys;
    try { keys = await teamKeys(iss + '/cdn-cgi/access/certs'); }
    catch (_) {
      return refuse(503, `Could not fetch the signing keys of ${host} to check the Cloudflare ` +
        'Access token, so the request was refused rather than let through. Try again in a ' +
        'moment; if it keeps happening, check ACCESS_TEAM_DOMAIN.');
    }
    const key = typeof head.kid === 'string' && keys.get(head.kid);
    if (!key) return bad('it is signed with a key the team does not publish');
    let verified = false;
    try {
      verified = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig,
        new TextEncoder().encode(parts[0] + '.' + parts[1]));
    } catch (_) { verified = false; }
    if (!verified) return bad('its signature does not verify');
    return { email: claims.email };
  };
}

/* The deployed gate: Access's keys fetched with the platform's own fetch. Its
   cache lives in module scope, so every request this isolate serves shares it. */
const checkAccess = accessVerifier(url => fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8000) }));

/* The daily table is made once per binding in an isolate, as the rate table is, not on every generation. */
const dailyReady = new WeakMap();
/* ONE ROW PER IDENTITY (the email, or the address where there is none), rewritten when its UTC day passes, and removed
   once it is older than DAILY_KEEP_DAYS: today and the six days before it, the owner's choice (roadmap T07). Only
   today's row is read, so a sweep cannot give anyone their allowance back. tests/verify-dailyretention-pure.js runs
   these statements, by dailyStatements(), against local SQLite; scripts/daily-retention.js tries other lengths. */
const DAILY_KEEP_DAYS = 7;
const DAILY_TABLE = 'CREATE TABLE IF NOT EXISTS apex_daily (who TEXT PRIMARY KEY, day INTEGER NOT NULL, n INTEGER NOT NULL)';
const DAILY_COUNT = 'INSERT INTO apex_daily (who, day, n) VALUES (?1, ?2, 1) ' +
  'ON CONFLICT(who) DO UPDATE SET day = excluded.day, n = CASE WHEN day = excluded.day THEN n + 1 ELSE 1 END ' +
  'WHERE day < excluded.day OR (day = excluded.day AND n < ?3) RETURNING n';
const DAILY_SWEEP = 'DELETE FROM apex_daily WHERE day < ?1';
export function dailyStatements() {
  return { table: DAILY_TABLE, count: DAILY_COUNT, sweep: DAILY_SWEEP, keepDays: DAILY_KEEP_DAYS };
}
/* Once a UTC day for a binding in an isolate, after a request is counted. A failure is no reason to refuse that
   request: it is forgotten, and the next one tries again. */
const dailySwept = new WeakMap();
async function sweepDaily(db, day) {
  if (dailySwept.get(db) === day) return;
  dailySwept.set(db, day);
  try { await db.prepare(DAILY_SWEEP).bind(day - DAILY_KEEP_DAYS + 1).run(); }
  catch (_) { dailySwept.delete(db); }
}

export async function handleApex(request, env, fetchImpl, verifyAccess) {
  const doFetch = fetchImpl || fetch;
  const url = new URL(request.url);
  const route = /^\/api\/apex\/(gemini|claude)\/(models|stream|generate)\/*$/.exec(url.pathname);
  if (!route) return fail(404, 'No such Apex route.');
  /* A page on another site can make the browser send the Access cookie. The relay answers this site only. */
  const origin = request.headers.get('Origin');
  if (origin) {
    let same = false;
    try { same = new URL(origin).origin === url.origin; } catch (_) {}
    if (!same) return fail(403, 'This request did not come from this site.');
  }
  const [, provider, op] = route;
  const claude = provider === 'claude';
  const secretName = claude ? 'ANTHROPIC_API_KEY' : 'GEMINI_API_KEY';
  const key = claude ? env.ANTHROPIC_API_KEY : env.GEMINI_API_KEY;
  if (!key) return fail(503, `This deployment has no ${secretName} set. Ask the site owner to configure the hosted connection.`);

  /* ── WHO IS ASKING, AND WHETHER THEY MAY ────────────────────────────────
     This used to READ the Access identity and never REQUIRE it: `who` fell
     back to the connecting IP and then to the string 'anon', and the request
     proceeded either way. The whole protection was a sentence in the header
     comment telling the deployer to put Cloudflare Access in front. A project
     deployed without that policy — or with it removed, or scoped to the wrong
     path — was a public proxy to the owner's Gemini key, spending their quota
     for anyone who found the URL, and nothing anywhere would have said so.

     So it fails closed. No verified Access identity, no request — and
     "verified" means the token Access signed, not a header that names
     someone; accessVerifier() above says why. The escape hatch is
     deliberate and explicit, because a local `wrangler dev` has no Access in
     front of it and neither does a deployment someone has decided to keep
     private by other means — but it has to be TYPED, once, by a person who
     meant it, and it is named so that it cannot be set by accident. */
  let identity = null;
  const roleQuotas = roleQuotasEnabled(env);
  if (roleQuotas || String(env.APEX_ALLOW_UNAUTHENTICATED || '') !== 'yes') {
    const access = await (verifyAccess || checkAccess)(request, env);
    if (!access.email) return fail(access.status, access.message);
    identity = access.email;
  }
  const role = roleFor(identity, env);
  const quota = roleQuotas ? roleQuota(env, role) : null;
  /* A role given 0 requests a minute or 0 a day is shut out, before anything is
     counted. Without this, rpm 0 would skip the limiter below (0 there means
     "no limiter" for APEX_RPM) and open the door it was set to close. */
  if (quota && (quota.rpm === 0 || quota.daily === 0)) return fail(403, NO_ALLOWANCE);
  const rpm = quota ? quota.rpm : positiveInt(env.APEX_RPM, DEFAULT_RPM);
  /* Rate limiting buckets on the verified identity, and on the connecting
     address where there is none (the escape hatch). Never on the typed email
     header: under the hatch that is still the client's word, and a new word
     per request was a new allowance per request. An address is one person
     however it is spelled, as the daily count below reads it. */
  const who = (identity && identity.trim().toLowerCase()) || request.headers.get('cf-connecting-ip') || 'anon';
  async function chargeMinute() {
    if (!rpm) return;
    let over;
    const db = env.APEX_DB;
    if (db && typeof db.prepare === 'function') {
      try { over = await overSharedRate(db, who, rpm, Math.floor(Date.now() / 60000)); }
      catch (_) {
        if (roleQuotas) return fail(503, COUNTER_DOWN);
        over = overRate(who, rpm);
      }
    } else {
      if (roleQuotas) return fail(503, NO_COUNTER);
      over = overRate(who, rpm);
    }
    if (over) return fail(429, 'Too many requests in a minute — wait a moment and try again.');
  }
  const allowlist = claude ? 'APEX_CLAUDE_MODELS' : 'APEX_MODELS';
  let modelRe;
  try { modelRe = env[allowlist] ? new RegExp(env[allowlist]) : (claude ? DEFAULT_CLAUDE_RE : DEFAULT_MODEL_RE); }
  catch (_) {
    return fail(500, allowlist + ' is not a valid regular expression. Fix it in the Cloudflare dashboard under Settings \u2192 Environment variables, or remove it to use the default.');
  }
  const maxOut = positiveInt(env.APEX_MAX_OUTPUT, DEFAULT_MAX_OUTPUT);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const auth = claude ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : { 'x-goog-api-key': key };
  const headers = { ...auth, 'content-type': 'application/json' };

  /* ── the model list, so the menu is built from what the key can reach ── */
  if (op === 'models') {
    if (request.method !== 'GET') return fail(405, 'Use GET for the model list.');
    const refusal = await chargeMinute();
    if (refusal) return refusal;
    const page = url.searchParams.get('pageToken');
    if (claude) {
      const target = new URL(CLAUDE + '/models');
      target.searchParams.set('limit', '100');
      if (page) target.searchParams.set('after_id', page);
      const r = await fetchProvider(doFetch, target.href, { headers: auth, signal });
      if (r.status >= 400) return refusalFrom(r, key);
      const list = await r.json();
      // Preserve the upstream cursor even when the allowlist hides the entire page.
      return Response.json({ models: list.data.filter(m => modelRe.test(m.id)).map(m => m.id),
        nextPageToken: list.has_more ? list.last_id : null }, { headers: { 'cache-control': 'no-store' } });
    }
    const target = `${GEMINI}?pageSize=200${page ? '&pageToken=' + encodeURIComponent(page) : ''}`;
    const r = await fetchProvider(doFetch, target, { headers: auth, signal });
    if (r.status >= 400) return refusalFrom(r, key);
    if (env.APEX_MODELS) {
      const list = await r.json();
      list.models = (list.models || []).filter(m => modelRe.test(String(m.name).replace(/^models\//, '')));
      return Response.json(list, { headers: { 'cache-control': 'no-store' } });
    }
    return new Response(r.body, { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  }

  if (op !== 'stream' && op !== 'generate') return fail(404, 'No such Apex route.');
  if (request.method !== 'POST') return fail(405, 'Use POST.');
  if (maxOut === 0) return fail(403, 'This deployment allows no model output.');

  const model = url.searchParams.get('model') || '';
  /* THE SHAPE CHECK COMES FIRST, AND DOES NOT DEPEND ON APEX_MODELS. The model
     is interpolated into a URL path, so anything structural in it — a slash, a
     dot-dot, a query or fragment marker, a second colon — can steer the request
     somewhere other than the model it names, with this deployment's key
     attached. The DEFAULT regex is anchored and already refuses all of that;
     a custom APEX_MODELS need not be, and an operator writing "gemini-" to
     widen the allowlist would not expect to have opened a path traversal.
     A configurable allowlist may choose WHICH models are permitted; it may not
     choose whether the value is still a bare model name. */
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(model)) {
    return fail(400, `"${model}" is not a valid model name.`);
  }
  if (!modelRe.test(model)) return fail(400, `"${model}" is not a model this deployment will call.`);

  /* Content-Length is the cheap rejection. The streaming reader below also
     enforces the byte cap when that header is absent or false. */
  const declaredLength = +(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_BODY) {
    return fail(413, 'That request is too large. Try again without attaching so many figures.');
  }

  const raw = await limitedText(request);
  /* Decoding invalid UTF-8 replaces bytes with U+FFFD, which may expand the
     encoded body. Preserve the outgoing byte cap as well as the read cap. */
  const size = raw === null ? Infinity : new TextEncoder().encode(raw).length;
  if (size > MAX_BODY) {
    return fail(413, 'That request is too large. Try again without attaching so many figures.');
  }

  let body, target;
  if (claude) {
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { return fail(400, 'Invalid Messages body.'); }
    if (!Array.isArray(parsed?.messages) || !Number.isSafeInteger(parsed.max_tokens) || parsed.max_tokens < 1)
      return fail(400, 'Messages and a positive max_tokens are required.');
    // Only local study tools may be requested. Hosted tools can incur separate charges.
    if (parsed.tools !== undefined && (!Array.isArray(parsed.tools) || parsed.tools.some(t => !t || t.type || !t.name || !t.input_schema)))
      return fail(400, 'Only local study tool definitions are supported.');
    const problem = inputProblem(claudeInput(parsed), size);
    if (problem) return problem;
    body = JSON.stringify({ model, messages: parsed.messages, system: parsed.system,
      tools: parsed.tools, max_tokens: Math.min(maxOut, parsed.max_tokens), stream: op === 'stream' });
    target = CLAUDE + '/messages';
  } else {
    const clamped = clampOutput(raw, maxOut);
    if (clamped.error) return fail(400, clamped.error);
    const problem = inputProblem(clamped.input, size);
    if (problem) return problem;
    body = clamped.body;
    const method = op === 'stream' ? 'streamGenerateContent?alt=sse' : 'generateContent';
    target = `${GEMINI}/${model}:${method}`;
  }
  const refusal = await chargeMinute();
  if (refusal) return refusal;
  /* Count validated generation attempts across isolates. Model listings are free.
     One atomic charge per generation, even when both policies apply.

     THE CHARGE IS MADE BEFORE THE PROVIDER ANSWERS, AND EVERY GENERATION IS ONE.
     So each step of a tool turn (src/core/apexturn.js, up to six) is a unit, and
     so is each retry src/core/geminifetch.js makes of an overloaded Gemini: one
     question during an outage can spend several. That is kept, deliberately: a
     charge after the answer would let a burst of concurrent requests through
     before any was counted, and nothing measured here shows the outage case
     costs a learner a day. The learner is told instead: the daily-cap message
     (providererror.js site()) says retries and tool steps count, and
     docs/IPAD.md says so to the owner. */
  if (roleQuotas || env.APEX_DAILY_LIMIT) {
    const cap = env.APEX_DAILY_LIMIT ? positiveInt(env.APEX_DAILY_LIMIT, NaN) : Infinity;
    if (Number.isNaN(cap)) return fail(503, 'APEX_DAILY_LIMIT is not a whole number. Fix it in the Cloudflare dashboard, or remove it.');
    const limit = quota ? Math.min(cap, quota.daily) : cap;
    if (limit === 0) return fail(403, NO_ALLOWANCE);
    if (!env.APEX_DB) return fail(503, roleQuotas ? NO_COUNTER : 'APEX_DAILY_LIMIT is set but no APEX_DB database is bound, so study requests cannot be counted. Bind a D1 database as APEX_DB.');
    try {
      const db = env.APEX_DB;
      const day = Math.floor(Date.now() / 86400000);
      if (!dailyReady.has(db)) {
        const setup = db.prepare(DAILY_TABLE).run();
        // Share an in-flight creation too. A transient failure must allow a retry.
        dailyReady.set(db, Promise.resolve(setup).catch(error => { dailyReady.delete(db); throw error; }));
      }
      await dailyReady.get(db);
      const row = await db.prepare(DAILY_COUNT)
        .bind(identity ? identity.trim().toLowerCase() : 'ip:' + who, day, limit).first();
      await sweepDaily(db, day);
      if (!row) return fail(429, DAILY_CAP);
    } catch (_) { return fail(503, COUNTER_DOWN); }
  }
  const upstream = await fetchProvider(doFetch, target, { method: 'POST', headers, body, signal });
  if (upstream.status >= 400) return refusalFrom(upstream, key);

  /* The stream is passed through, never buffered — collecting it here would
     turn a live answer into a long pause and then a wall of text. The upstream
     content-type is kept so the app's SSE reader sees what it expects. */
  const out = new Headers();
  const ct = upstream.headers.get('content-type');
  if (ct) out.set('content-type', ct);
  out.set('cache-control', 'no-store');
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

/* Kept in step with scripts/csp.js by scripts/build-pwa.js, which refuses to
   write _worker.js if this string and that module's HEADER_POLICY differ. It
   is spelled out here rather than substituted from a placeholder because this
   file is deployed verbatim and imported verbatim by tests/verify-worker.js —
   a half-built worker carrying '__CSP__' would be a valid file shipping an
   inert policy, which is the failure that looks most like success.

   frame-ancestors appears here and not in the shell's <meta>, because a meta
   policy ignores it. See scripts/csp.js for what this policy contains and,
   more importantly, what it does not claim to prevent. */
const SECURITY_HEADERS = {
  /* ONE UNBROKEN LITERAL, and it has to stay that way. scripts/build-pwa.js
     refuses to write _worker.js unless this file CONTAINS scripts/csp.js's
     policy as a substring, and tests/verify-csp.js asserts the same. Splitting
     it across a concatenation for line length defeats both: the runtime value
     stays correct while every textual check silently stops matching. That is
     not hypothetical — it is what the first version of this did, and the build
     guard would have thrown on every build. */
  // eslint-disable-next-line max-len
  'Content-Security-Policy': "base-uri 'none'; object-src 'none'; form-action 'none'; frame-src 'none'; connect-src 'self' blob: https://generativelanguage.googleapis.com; img-src 'self' data: blob:; frame-ancestors 'none'",
  'Permissions-Policy': 'geolocation=(), payment=(), usb=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/apex/identity') {
      if (request.method !== 'GET') return fail(405, 'Read only.');
      const access = await checkAccess(request, env);
      if (!access.email) return fail(access.status, access.message);
      const result = json(200, { email: access.email, owner: env.APEX_OWNER_LABEL || env.SYSTOLE_ATTRIBUTION || 'Systole',
        role: roleQuotasEnabled(env) ? roleFor(access.email, env) : undefined });
      result.headers.set('Cache-Control', 'private, no-store');
      return result;
    }
    if (url.pathname.startsWith('/api/apex/')) {
      try {
        const res = await handleApex(request, env);
        const out = new Response(res.body, res);
        out.headers.set('Cache-Control', 'private, no-store');
        out.headers.set('X-Content-Type-Options', 'nosniff');
        out.headers.set('Referrer-Policy', 'no-referrer');
        return out;
      } catch (err) {
        const timedOut = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
        return fail(timedOut ? 504 : 502,
          timedOut ? 'The provider did not answer in time. Try again.'
                   : 'Could not reach the provider from the server. Try again.');
      }
    }
    // Study requests above never edit shared content. Guard all other mutations
    // before dispatch, including any future shared-content handler.
    if (!['GET', 'HEAD'].includes(request.method)) {
      const access = await checkAccess(request, env);
      const owner = ownerEmail(env);
      if (!owner || !access.email || access.email.trim().toLowerCase() !== owner)
        return fail(403, 'Only the owner can change shared content.');
      return fail(405, 'No shared editing endpoint is enabled.');
    }
    let path;
    try {
      path = url.pathname;
      for (let i = 0; i < 4; i++) {
        const next = decodeURIComponent(path);
        if (next === path) break;
        path = next;
      }
    } catch (_) { return fail(400, 'Invalid path.'); }
    if (/(?:\.map$|(?:^|\/)(?:\.env(?:\.[^/]*)?|\.git|_worker\.js)(?:\/|$))/i.test(path))
      return fail(404, 'Not found.');
    /* THE BANK IS BEHIND THE SAME CHECK AS THE KEY. Access in front of the project is what keeps content/ (the licensed
       questions, figures and notes) to the people let in, and this Worker used to serve it to whoever reached it: with
       that policy off, or missing an address, the bank was public and nothing said so. content/ needs the token Access
       signed, even when the Access variables are unset: a deployment that forgot them used to publish the bank.
       APEX_ALLOW_UNAUTHENTICATED opens the relay for wrangler, not the bank. The shell needs none: iOS fetches the
       manifest and the icons without one. */
    const gated = /(?:^|[\\/])content(?:[\\/]|$)/i.test(path);
    if (gated) {
      const access = await checkAccess(request, env);
      if (!access.email) return fail(access.status, access.message);
      if (roleQuotasEnabled(env) && OWNER_NOTES.test(path) && roleFor(access.email, env) !== 'owner') return fail(403, NOT_A_GUESTS);
    }
    /* EVERYTHING ELSE IS THE SITE. In advanced mode this Worker owns every
       request to the project, so forgetting this line does not break the API —
       it 404s the entire app.

       It is also why the security headers go here and not in a dist/_headers
       file: Pages honours _headers only when no _worker.js is present, and
       this one owns every request, so _headers would be silently ignored and
       the policy would look shipped while doing nothing. */
    const role = await roleCookie(request, env, path, checkAccess);
    const res = await env.ASSETS.fetch(request);
    /* new Response(body, res) copies status and headers and gives back a
       MUTABLE header set; the one on the ASSETS response is immutable, so
       setting on it directly throws. */
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
    /* Pages marks every asset public. One that needed a signed identity is that person's: a cache shared between people
       may not keep it. Revalidation stays as it was, and the app's own offline copy is the service worker's. */
    if (gated || role) out.headers.set('Cache-Control', 'private, max-age=0, must-revalidate');
    if (role) out.headers.append('Set-Cookie', role);
    return out;
  },
};
