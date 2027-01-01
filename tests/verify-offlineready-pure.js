#!/usr/bin/env node
/**
 * What Settings says about offline use is what the worker has stored for THIS build (roadmap T22).
 *
 *   node tests/verify-offlineready-pure.js
 *
 * Settings said "offline" whenever the page had a service-worker controller. A controller proves a worker answers
 * this page; it does not prove the worker is this build's, that its install stored every file the app needs to start,
 * or that a bank is on the device. The loader also swallowed a failed registration, so Settings could not say so.
 *
 * WHAT IT RUNS.
 *   - The worker as build-pwa.js writes it (the template evaluated, as verify-swlifetime-pure does), with an in-memory
 *     CacheStorage, asked over a MessageChannel port for its report: the build it belongs to, how many of its required
 *     and optional entries are stored, and how many figures it holds. A stored sign-in page counts as missing.
 *   - offlineState() from src/app/settings.js, the pure verdict Settings draws, over every state it tells apart.
 *   - The loader's text: a rejected registration is recorded where Settings reads it, not swallowed.
 *
 * WHAT IT CANNOT CHECK. A real browser's install, activation, offline restart and reconnect: tests/verify-offline.js.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = x => JSON.stringify(x);

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'scripts', 'build-pwa.js'), 'utf8');
const ORIGIN = 'https://app.test';

/* The worker as build-pwa.js writes it, for a split build that ships its bank and for a code-only one. */
const open = 'const SW = `', at = SRC.indexOf(open), end = SRC.indexOf('\n`;', at);
if (at < 0 || end < 0) throw new Error('build-pwa.js no longer defines the worker as const SW = `...`');
const template = new Function('contentVersion', 'path', 'DIST', 'contentManifest', 'shellDigest',
  'BUILD_ID', 'COMMIT', 'NO_CONTENT', 'fontAssets', 'echoAssets', 'psw', 'heroAssets = []', 'return `' + SRC.slice(at + open.length, end) + '\n`;');
const PSW = { name: 'vendor/photoswipe-0123456789ab.js', css: 'vendor/photoswipe-ba9876543210.css', pf: 'vendor/perfect-freehand-0a1b2c3d4e5f.js', lab: 'vendor/lab-5f4e3d2c1b0a.js',
  circ: 'vendor/circ-111111111111.js', wig: 'vendor/wig-222222222222.js', echo: 'vendor/echo-333333333333.js', claude: 'vendor/claude-444444444444.js', heart3d: 'vendor/heart3d-555555555555.js', book: 'vendor/book-666666666666.js',
  settings: 'vendor/settings-777777777777.js', medical: 'vendor/medical-888888888888.js', voice: 'vendor/voice-999999999999.js', selftest: 'vendor/selftest-aaaaaaaaaaaa.js',
  pages: 'vendor/pages-bbbbbbbbbbbb.js' };
const BUILD = 'bbbbbbbbbbbbbbbb';
const swFor = noContent => template(() => '0123456789abcdef', path, '/dist', {}, 'aaaaaaaaaaaaaaaa', BUILD, 'abc123def456', noContent,
  [['face.woff2']], [['loop.webp']], PSW, ['hero.webp']);

/* CacheStorage in memory, keyed by path; match() hands back headers and never needs a body read. */
function storage() {
  const buckets = new Map(), opened = [], faulty = { over: new Set(), always: new Set(), stuck: new Set(), deleted: [] };
  const bucket = n => { if (!buckets.has(n)) buckets.set(n, new Map()); return buckets.get(n); };
  const key = r => new URL(typeof r === 'string' ? r : r.url, ORIGIN + '/').pathname;
  const cache = n => ({
    async match(req) {
      const e = bucket(n).get(key(req));
      return e ? Object.assign(new Response(e.body, { status: 200, headers: { 'content-type': e.type } }), {}) : undefined;
    },
    /* A path named in faulty.over is lost when it is written over, as WebKit lost app.js: put() says nothing, the entry is
       gone, and it cannot be written again until it is deleted (or, in faulty.always, at all). */
    async put(req, res) {
      const k = key(req), e = { body: await res.text(), type: res.headers.get('content-type') };
      if (faulty.always.has(k) || faulty.stuck.has(k) || (faulty.over.has(k) && bucket(n).has(k))) { bucket(n).delete(k); faulty.stuck.add(k); return; }
      bucket(n).set(k, e);
    },
    async delete(req) { const k = key(req); faulty.deleted.push(k); faulty.stuck.delete(k); return bucket(n).delete(k); },
    async keys() { return [...bucket(n).keys()].map(p => new Request(ORIGIN + p)); },
  });
  return {
    caches: { open: async n => { opened.push(n); return cache(n); }, keys: async () => [...buckets.keys()], delete: async n => buckets.delete(n), has: async n => buckets.has(n) },
    put: (n, p, body, type) => bucket(n).set(new URL(p, ORIGIN + '/').pathname, { body, type }),
    drop: (n, p) => bucket(n).delete(new URL(p, ORIGIN + '/').pathname),
    opened, faulty,
  };
}

/* The loader names its app.js by digest; the worker's report compares the two it holds. */
const pin = (code, build = BUILD) => "var SHELL_BUILD_ID = '" + build + "'; var appIntegrity = 'sha256-" + require('crypto').createHash('sha256').update(code).digest('base64') + "';";
function worker(noContent) {
  const handlers = {}, st = storage();
  /* No network unless a case serves one: then every request answers as install would want it, app.js with code and the page pinned to it. */
  const net = { took: 0, code: null, fetched: [], serve: async req => {
    const u = new URL(req.url).pathname.slice(1) || '.';
    net.fetched.push(u);
    if (net.code === null) throw new Error('no network in this suite');
    const body = u === 'app.js' ? net.code : (u === '.' || u === 'index.html') ? pin(net.code, net.build || BUILD) : 'x';
    return new Response(body, { status: 200, headers: { 'content-type': typeOf(u) } });
  } };
  const names = vm.runInNewContext(swFor(noContent) + '\n;({ SHELL, CONTENT, PRECACHE, NICE_TO_HAVE, isContent });', {
    self: { addEventListener: (t, f) => { handlers[t] = f; }, skipWaiting: async () => { net.took++; }, clients: { claim: async () => {} } },
    location: { origin: ORIGIN }, caches: st.caches, fetch: req => net.serve(req), URL, Response, console, crypto: globalThis.crypto, btoa, TextEncoder, Uint8Array,
    /* A worker resolves a relative URL against its own location; Node's Request has none. */
    Request: class extends Request { constructor(u, o) { super(typeof u === 'string' ? new URL(u, ORIGIN + '/').href : u, o); } },
  });
  const typeOf = u => /\.js$/.test(u) ? 'text/javascript' : /\.css$/.test(u) ? 'text/css' : /\.json$/.test(u) ? 'application/json'
    : /\.(png|webp)$/.test(u) ? 'image/' + u.split('.').pop() : /\.woff2$/.test(u) ? 'font/woff2' : /webmanifest$/.test(u) ? 'application/manifest+json' : 'text/html';
  const bucketOf = u => (names.isContent(u) ? names.CONTENT : names.SHELL);
  /* Every entry install would store, as install would store it. */
  const fill = () => { for (const u of [...names.PRECACHE, ...names.NICE_TO_HAVE]) st.put(bucketOf(u), u, u === 'app.js' ? 'x' : (u === '.' || u === 'index.html') ? pin('x') : 'x', typeOf(u)); };
  /* The report, asked the way Settings asks: a message with a port, answered on the port, the event held open. */
  const ask = (data = { type: 'systole-offline' }) => new Promise(resolve => {
    let held = null;
    const port = { postMessage: m => resolve({ reply: m, held }) };
    if (!handlers.message) return resolve({ reply: undefined, held, noHandler: true });
    handlers.message({ data, ports: [port], waitUntil: p => { held = p; } });
    setTimeout(() => resolve({ reply: undefined, held }), 200);
  });
  /* Install, run to its end: 'installed', or why it refused. */
  const install = () => { let work; handlers.install({ waitUntil: p => { work = p; } }); return work.then(() => 'installed', e => e.message); };
  return { st, names, fill, ask, bucketOf, typeOf, net, install };
}

/* offlineState, from the module Settings runs. */
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'app', 'settings.js'), 'utf8');
const ctx = {}; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(MOD, ctx);
const state = f => {
  const fn = ctx.SettingsScreen && ctx.SettingsScreen.offlineState;
  if (typeof fn !== 'function') return { state: 'NO offlineState' };
  try { return fn(Object.assign({ file: false, sw: true, failed: '', active: true, installing: false, page: BUILD, bank: 'shipped', figuresTotal: 4,
    worker: { build: BUILD, required: 12, missing: 0, optional: 5, optionalMissing: 0, figures: 4, paired: true } }, f)); } catch (err) { return { state: 'THREW ' + err.message }; }
};

(async () => {
  head('the worker reports what it holds for its own build');
  for (const noContent of [false, true]) {
    const kind = noContent ? 'code-only' : 'split';
    const w = worker(noContent);
    ok(kind + ': required entries are the precache, and the split build\'s include its bank',
      w.names.PRECACHE.includes('app.js') && w.names.PRECACHE.includes('index.html') && w.names.PRECACHE.includes('content/questions.json') === !noContent);
    w.fill();
    const full = await w.ask();
    ok(kind + ': a full install answers on the port with its build and nothing missing',
      !!full.reply && full.reply.build === BUILD && full.reply.required === w.names.PRECACHE.length && full.reply.missing === 0
        && full.reply.optional === w.names.NICE_TO_HAVE.length && full.reply.optionalMissing === 0, J(full.reply));
    ok(kind + ': the reply is held open by the event that asked', !!full.held && typeof full.held.then === 'function');
    ok(kind + ': it names its own content cache, the one its fetch handler serves figures from', !!full.reply && full.reply.content === w.names.CONTENT, J(full.reply && full.reply.content));
    w.st.drop(w.bucketOf('app.js'), 'app.js');
    const gap = await w.ask();
    ok(kind + ': a required file not stored is counted missing', !!gap.reply && gap.reply.missing === 1, J(gap.reply));
    w.st.put(w.bucketOf('app.js'), 'app.js', '<html>sign in</html>', 'text/html; charset=utf-8');
    const poisoned = await w.ask();
    ok(kind + ': a sign-in page stored as app.js is counted missing, not held', !!poisoned.reply && poisoned.reply.missing === 1, J(poisoned.reply));
    w.st.put(w.bucketOf('app.js'), 'app.js', 'x', 'text/javascript');
    w.st.drop(w.bucketOf('icons/icon-192.png'), 'icons/icon-192.png');
    const art = await w.ask();
    ok(kind + ': a missing optional icon is counted apart from what the app needs', !!art.reply && art.reply.missing === 0 && art.reply.optionalMissing === 1, J(art.reply));
  }
  {
    const w = worker(false);
    w.fill();
    w.st.put(w.names.CONTENT, 'content/figures/a.webp', 'x', 'image/webp');
    w.st.put(w.names.CONTENT, 'content/figures/b.png', 'x', 'image/png');
    w.st.put(w.names.CONTENT, 'content/refs-seed.json', 'x', 'application/json');
    const figs = await w.ask();
    ok('figures are counted from the content cache\'s keys, and only figures', !!figs.reply && figs.reply.figures === 2, J(figs.reply));
    const other = await w.ask({ type: 'something-else' });
    ok('any other message is left alone', !other.noHandler && other.reply === undefined && other.held === null);
    const caches = new Set(w.st.opened);
    ok('the report opens only this build\'s own two caches', caches.size > 0 && [...caches].every(n => n === w.names.SHELL || n === w.names.CONTENT), J([...caches]));
  }

  head('the page and the code it pins are from one build');
  for (const noContent of [false, true]) {
    const kind = noContent ? 'code-only' : 'split';
    const w = worker(noContent);
    w.fill();
    const same = await w.ask();
    ok(kind + ': a page pinned to the app.js beside it is paired', !!same.reply && same.reply.paired === true && same.reply.missing === 0, J(same.reply));
    /* A mixed pair, as a worker from before install checked it could leave: a newer app.js beside the old page. */
    w.st.put(w.bucketOf('app.js'), 'app.js', 'newer code', 'text/javascript');
    const mixed = await w.ask();
    ok(kind + ': a newer app.js beside the old page is not paired, though both are keepable', !!mixed.reply && mixed.reply.paired === false && mixed.reply.missing === 0, J(mixed.reply));
    w.st.put(w.bucketOf('index.html'), 'index.html', pin('newer code'), 'text/html');
    const half = await w.ask();
    ok(kind + ': a page and its start URL pinned to different code is not paired', !!half.reply && half.reply.paired === false, J(half.reply));
    w.st.put(w.bucketOf('.'), '.', pin('newer code', 'cccccccccccccccc'), 'text/html');
    const other = await w.ask();
    ok(kind + ': a page of another build is not paired, though it pins the app.js beside it', !!other.reply && other.reply.paired === false, J(other.reply));
    w.st.put(w.bucketOf('.'), '.', '<html>no pin</html>', 'text/html');
    const bare = await w.ask();
    ok(kind + ': a page that pins no code is not paired', !!bare.reply && bare.reply.paired === false, J(bare.reply));
  }

  head('install stores one whole build, or nothing');
  for (const noContent of [false, true]) {
    const kind = noContent ? 'code-only' : 'split';
    const held = async w => { const c = await w.st.caches.open(w.names.SHELL); return (await c.keys()).length; };
    const good = worker(noContent); good.net.code = 'code';
    const done = await good.install(), after = await good.ask();
    ok(kind + ': a server on this build installs whole, and the pair is reported', done === 'installed' && after.reply.missing === 0 && after.reply.paired === true, done);
    /* The deploy lands between the requests: the page is still the last build's, or the code is. */
    for (const [what, late, body] of [['page', 'index.html', pin('old code', 'cccccccccccccccc')], ['start URL', '.', pin('old code', 'cccccccccccccccc')], ['app.js', 'app.js', 'old code']]) {
      const w = worker(noContent), serve = w.net.serve; w.net.code = 'code';
      w.net.serve = async req => ((new URL(req.url).pathname.slice(1) || '.') === late ? new Response(body, { status: 200, headers: { 'content-type': w.typeOf(late) } }) : serve(req));
      const said = await w.install();
      ok(kind + ': another build\'s ' + what + ' refuses the install, and nothing is stored', /both this build/.test(said) && await held(w) === 0, said);
    }
  }

  head('saving again repairs what an installed worker lost');
  {
    const w = worker(false);
    w.fill();
    w.st.drop(w.bucketOf('app.js'), 'app.js');
    w.st.drop(w.bucketOf('icons/icon-192.png'), 'icons/icon-192.png');
    const down = await w.ask({ type: 'systole-offline-repair' });
    ok('offline, a repair stores nothing and says what is still missing', !!down.reply && down.reply.missing === 1 && down.reply.build === BUILD && !!down.held, J(down.reply));
    w.net.code = 'x'; w.net.fetched.length = 0;
    const up = await w.ask({ type: 'systole-offline-repair' });
    ok('online, a repair stores the lost file and the report says nothing is missing', !!up.reply && up.reply.missing === 0 && up.reply.paired === true && up.reply.optionalMissing === 0, J(up.reply));
    ok('it fetched what was lost, with the page and start URL that pin app.js, and nothing else', w.net.fetched.slice().sort().join() === ['.', 'app.js', 'icons/icon-192.png', 'index.html'].join(), J(w.net.fetched));
    w.st.put(w.bucketOf('app.js'), 'app.js', '<html>sign in</html>', 'text/html');
    w.net.fetched.length = 0;
    const signin = await w.ask({ type: 'systole-offline-repair' });
    ok('a sign-in page held as app.js is fetched again', !!signin.reply && signin.reply.missing === 0 && w.net.fetched.includes('app.js'), J(w.net.fetched));
    /* Mixed after a deploy: the page and its code come back together, from one answer of the server. */
    w.st.put(w.bucketOf('app.js'), 'app.js', 'newer code', 'text/javascript');
    w.net.code = 'served code'; w.net.fetched.length = 0;
    const mended = await w.ask({ type: 'systole-offline-repair' });
    ok('a page and code from two builds are fetched again together, and pair', !!mended.reply && mended.reply.paired === true
      && ['.', 'index.html', 'app.js'].every(u => w.net.fetched.includes(u)), J({ r: mended.reply, f: w.net.fetched }));
    /* The server answers app.js but not the page: the three land together or not at all, so the old pair stays. */
    w.st.drop(w.bucketOf('app.js'), 'app.js');
    w.net.fetched.length = 0;
    const realServe = w.net.serve;
    w.net.serve = async req => /index\.html$|\/$/.test(new URL(req.url).pathname) ? new Response('down', { status: 503 }) : realServe(req);
    const partial = await w.ask({ type: 'systole-offline-repair' });
    w.net.serve = realServe;
    ok('when the page cannot be fetched, the new app.js is not stored beside the old page', !!partial.reply && partial.reply.missing === 1 && partial.reply.paired === false, J(partial.reply));
    await w.ask({ type: 'systole-offline-repair' });
    /* A deploy whose worker could not install: the server answers the next build's page and code, which pin each other. */
    const before = await w.st.caches.open(w.names.SHELL).then(c => c.match('app.js')).then(r => r.text());
    w.st.drop(w.bucketOf('app.js'), 'app.js');
    w.net.build = 'cccccccccccccccc'; w.net.code = 'next build code';
    const next = await w.ask({ type: 'systole-offline-repair' });
    const after = await w.st.caches.open(w.names.SHELL).then(c => c.match('index.html')).then(r => r && r.text());
    ok('a repair never stores another build\'s page and code in this worker\'s caches', !!next.reply && next.reply.missing === 1 && next.reply.paired === false
      && !/cccccccccccccccc/.test(after || ''), J(next.reply));
    w.net.build = null; w.net.code = before;
    await w.ask({ type: 'systole-offline-repair' });
    w.net.fetched.length = 0;
    const whole = await w.ask({ type: 'systole-offline-repair' });
    ok('a whole install fetches nothing on repair', !!whole.reply && whole.reply.missing === 0 && w.net.fetched.length === 0, J(w.net.fetched));
  }

  head('a file is stored once it is seen to be (WebKit can lose one written over)');
  {
    const w = worker(false); w.net.code = 'code';
    await w.install();
    const before = w.st.faulty.deleted.length;
    w.net.code = 'code of the next commit';
    const plain = await w.install();
    ok('an update over a stored build deletes nothing when every file is there after it', plain === 'installed' && before === 0 && w.st.faulty.deleted.length === 0, J(w.st.faulty.deleted));
    w.st.faulty.over.add('/app.js'); w.net.code = 'and the next';
    const over = await w.install(), held = await w.ask();
    ok('one that loses app.js as it is written over writes it again, and nothing is missing', over === 'installed' && held.reply.missing === 0 && held.reply.paired === true && w.st.faulty.deleted.join() === '/app.js', J([over, held.reply, w.st.faulty.deleted]));
    /* A device that lost it under the last worker, with the entry past writing until it is deleted. */
    w.st.faulty.over.clear(); w.st.drop(w.bucketOf('app.js'), 'app.js'); w.st.faulty.stuck.add('/app.js');
    const mend = await w.ask({ type: 'systole-offline-repair' });
    ok('"Save for offline again" brings back one lost that way', !!mend.reply && mend.reply.missing === 0 && mend.reply.paired === true, J(mend.reply));
    w.st.faulty.always.add('/app.js');
    const never = await w.install();
    ok('one that cannot be stored at all refuses the install, by name', /not stored: .*app\.js/.test(never), never);
  }

  head('Settings tells each state apart, and a controller alone is not "ready"');
  const s = f => state(f).state;
  ok('a single file opens without a connection', s({ file: true }) === 'single-file');
  ok('a browser with no service worker cannot keep it', s({ sw: false }) === 'unsupported');
  ok('a rejected registration is a failure, with a local action', s({ failed: 'SecurityError' }) === 'failed' && state({ failed: 'SecurityError' }).action === 'retry');
  ok('an install still running is pending', s({ active: false, installing: true }) === 'pending');
  ok('no worker at all is not ready, and offers to save', s({ active: false, installing: false }) === 'pending' && state({ active: false }).action === 'retry');
  ok('an active worker that does not answer is unknown, not ready', s({ worker: null }) === 'unknown');
  ok('a worker of another build cannot certify this one', s({ worker: { build: 'cccccccccccccccc', required: 12, missing: 0, optional: 5, optionalMissing: 0, figures: 0 } }) === 'stale');
  ok('a page with no build stamp cannot be matched, so it is not certified', s({ page: '' }) === 'stale');
  ok('a required file missing is incomplete, with a local action', s({ worker: { build: BUILD, required: 12, missing: 2, optional: 5, optionalMissing: 0, figures: 0 } }) === 'incomplete'
    && state({ worker: { build: BUILD, required: 12, missing: 2, optional: 5, optionalMissing: 0, figures: 0 } }).action === 'retry');
  const mixed = state({ worker: { build: BUILD, required: 12, missing: 0, optional: 5, optionalMissing: 0, figures: 4, paired: false } });
  ok('a page and code from two builds are incomplete, with a local action, though nothing is missing', mixed.state === 'incomplete' && mixed.action === 'retry' && /version|build/i.test(mixed.text), J(mixed));
  ok('a report that does not say the two pair cannot certify ready', s({ worker: { build: BUILD, required: 12, missing: 0, optional: 5, optionalMissing: 0, figures: 4 } }) !== 'ready');
  ok('a saved shell with no bank on the device is not study-ready', s({ bank: 'none' }) === 'no-bank');
  ok('everything stored for this build, with a bank, is ready', s({}) === 'ready');
  ok('an imported bank is ready without any figure in the cache', s({ bank: 'imported', figuresTotal: 0, worker: { build: BUILD, required: 12, missing: 0, optional: 5, optionalMissing: 0, figures: 0, paired: true } }) === 'ready');
  const thin = state({ worker: { build: BUILD, required: 12, missing: 0, optional: 5, optionalMissing: 3, figures: 1, paired: true } });
  ok('missing artwork and unsaved figures leave core study ready, and say so', thin.state === 'ready' && /1 of 4 figures/.test(thin.text) && /artwork/i.test(thin.text), J(thin));
  ok('a ready state offers no action', state({}).state === 'ready' && !state({}).action);
  ok('connection is not part of the verdict', s({ online: false }) === 'ready' && J(state({ online: false })) === J(state({ online: true })));

  head('a worker left waiting takes over when it is asked');
  {
    const w = worker(false), said = await w.ask({ type: 'systole-take-over' });
    ok('asked to take over, the worker calls skipWaiting once, holds the event open for it, and answers nothing', w.net.took === 1 && !!said.held && said.reply === undefined, J([w.net.took, !!said.held, said.reply]));
    await w.ask(); await w.ask({ type: 'systole-offline-repair' }); await w.ask({ type: 'another' });
    ok('and no other message makes it take over', w.net.took === 1, String(w.net.took));
  }

  head('the loader records a failed registration where Settings reads it');
  const loader = (() => { const a = SRC.indexOf('const LOADER = `'), b = SRC.indexOf('</script>`;', a); return blankComments(SRC.slice(a, b)); })();
  ok('the registration\'s rejection is kept on window, by its name', /serviceWorker\.register\('sw\.js'\)[\s\S]{0,200}SYSTOLE_SW_FAILED\s*=/.test(loader));
  ok('and the registration is no longer swallowed by an empty catch', !/serviceWorker\.register\('sw\.js'\);\s*\}\s*catch\s*\(_\)\s*\{\s*\}/.test(loader));
  const settingsCode = blankComments(MOD);
  ok('Settings no longer calls a controller "offline"', !/serviceWorker\??\.controller\s*\?[^:]*offline/.test(settingsCode));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('FAIL  the suite threw: ' + e.message); process.exit(1); });
