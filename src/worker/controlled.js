// Appended to apex.js by private-worker.js. Only verified owners reach the
// original application, content, AI routes or static asset fallback.
const edition = 'quiz-2';
function privateReply(body, type, status = 200) {
  return new Response(body, {status, headers: {
    'Content-Type': type, 'Cache-Control': 'private, no-store',
    'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
    'Cross-Origin-Resource-Policy':'same-origin',
    'Content-Security-Policy': "default-src 'none'; connect-src 'self'; img-src 'self' blob:; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  }});
}
const resultJSON = data => privateReply(JSON.stringify(data), 'application/json');
const stopDemo = status => privateReply('Sign in again or contact the owner.', 'text/plain', status);
function demoPage() {
  const nonce = crypto.randomUUID();
  const page = privateReply(demoDocument.replaceAll('DEMO_NONCE', nonce), 'text/html; charset=utf-8');
  page.headers.append('X-Frame-Options','DENY');
  page.headers.set('Content-Security-Policy', page.headers.get('Content-Security-Policy') +
    "; style-src 'nonce-" + nonce + "'; script-src 'nonce-" + nonce + "'");
  return page;
}

export async function controlled(request, env, verify = checkAccess) {
  const url = new URL(request.url), path = url.pathname;
  if (!ownerEmail(env)) return stopDemo(503);
  const identity = await verify(request, env);
  if (!identity.email) return stopDemo(identity.status || 403);
  const email = identity.email.trim().toLowerCase();
  if (roleFor(email, env) === 'owner') {
    if (path === '/api/session/receipts') {
      if (request.method !== 'GET') return stopDemo(405);
      const rows = await env.APEX_DB.prepare('SELECT email, installation, edition, reported FROM systole_migrations ORDER BY reported DESC LIMIT 100').all();
      return resultJSON(rows.results);
    }
    if (path.startsWith('/api/session/')) return stopDemo(403);
    const response = await ownerApp.fetch(request, env);
    const out = new Response(response.body, response);
    out.headers.set('Cache-Control', 'private, no-store');
    return out;
  }
  // A policy change must never silently enroll another account. A suspended
  // learner loses API access even before the next Access session renewal.
  const enrolled = await env.APEX_DB.prepare('SELECT enabled FROM systole_learners WHERE email=?')
    .bind(email).first();
  if (enrolled?.enabled !== 1) return stopDemo(403);
  // No path normalization or role cookie is used to grant guest capabilities.
  if (request.method === 'GET') {
    if (path === '/' || path === '/index.html') return demoPage();
    if (path === '/sw.js') return privateReply(demoWorker, 'application/javascript');
    if (path === '/api/session/status') return resultJSON({edition, role:'guest', hasOab});
    if (path === '/manifest.webmanifest') return resultJSON({name:'Systole Quiz', start_url:'/', display:'standalone'});
  }
  if (request.method !== 'POST' || request.headers.get('Origin') !== url.origin ||
      request.headers.get('X-Systole-Edition') !== edition) return stopDemo(403);
  if (path === '/api/session/installed') {
    const installation = request.headers.get('X-Installation');
    if (!/^[a-f0-9-]{36}$/.test(installation || '')) return stopDemo(400);
    await env.APEX_DB.prepare('INSERT OR REPLACE INTO systole_migrations (email,installation,edition,reported) VALUES (?,?,?,unixepoch())')
      .bind(email,installation,edition).run();
    return resultJSON({edition});
  }
  if (path !== '/api/session/quiz') return stopDemo(403);
  const selected = url.searchParams.get('bank') || 'primary';
  if (selected !== 'primary' && !(hasOab && selected === 'oab')) return stopDemo(404);
  const base = selected === 'oab' ? '/content/oab/' : '/content/';
  const bank = await env.ASSETS.fetch(new URL(base+'questions.json', url).href);
  if (!bank.ok) return stopDemo(503);
  // Match the full quiz's quarantine and omit incomplete items from this
  // scored deck. Apply the same predicate to direct id and figure requests.
  const questions = (await bank.json()).filter(q =>
    !q.bad && q.flag !== missingPanelsFlag && q.s && q.ex &&
    Number.isInteger(q.ci) && q.ci >= 0 && q.ci < q.o.length &&
    q.o.every(option => (typeof option === 'string' ? option : option.t)?.trim()));
  const param = key => url.searchParams.get(key);
  if (!param('id')) return resultJSON(questions.map(({id,ch}) => ({id,ch})));
  const q = questions.find(row => row.id === param('id'));
  if (!q) return stopDemo(404);
  const choice = param('choice');
  const answered = choice !== null && q.o.some((_, i) => String(i) === choice);
  if (choice !== null && !answered) return stopDemo(400);
  const figures = (q.figs || []).map((_,i)=>i).filter(i=>answered || !(q.figafter || []).includes(i));
  if (param('figure') !== null) {
    const i = Number(param('figure'));
    if (!figures.includes(i)) return stopDemo(404);
    const name = q.figs[i];
    if (!/^[\w.-]+\.(webp|png|jpg|jpeg)$/i.test(name)) return stopDemo(404);
    const image = await env.ASSETS.fetch(new URL(base+'figures/' + name, url).href);
    if (!image.ok) return stopDemo(404);
    return privateReply(image.body, image.headers.get('Content-Type'));
  }
  return resultJSON({id:q.id, ch:q.ch, s:q.s, flag:q.flag, figures,
    o:q.o.map(option=>typeof option === 'string' ? option : option.t),
    ...(answered ? {ci:q.ci, ex:q.ex} : {})});
}
export default {
  async fetch(request, env) {
    try { return await controlled(request, env); }
    catch { return stopDemo(503); }
  }
};
