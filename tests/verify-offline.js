#!/usr/bin/env node
'use strict';
/*
 * Offline readiness in a real browser: the public build's own worker, installed, refused, saved again, closed and
 * opened with the server gone, upgraded under the page, and reconnected (roadmap T22).
 *
 *   node tests/verify-offline.js            (SYSTOLE_ENGINE=webkit for WebKit)
 *
 * Builds the public app (scripts/build-public.js) into a scratch folder under build/ and serves it from a loopback
 * server this suite can hold a file on, refuse a file on, and stop. The bank is the invented sample package the build
 * writes beside it, imported through the real picker into the real IndexedDB of a persistent profile in a scratch
 * folder, so closing the browser and opening it again keeps what a device keeps. Never a real profile.
 *
 * WHAT IT HOLDS THE APP TO, in Settings' "Offline use" row (src/app/settings.js offlineState):
 *   · while the first install waits on a file it needs, it says so, and a controller is not called "offline";
 *   · an install that was refused a file it needs is not ready, and the app still opens and studies;
 *   · "Save for offline again" finishes the install once the file is there; missing artwork leaves it ready;
 *   · closed and opened with the server stopped, the app opens on its imported bank and is ready, offline now;
 *   · a worker of another build does not certify this page; restoring the build's worker makes it ready again;
 *   · and connection is its own row, which follows the browser.
 * The pure verdicts and the worker's report are tests/verify-offlineready-pure.js. A refused or blocked IndexedDB
 * never reaching the import screen is tests/verify-bankstore.js.
 */
const fs = require('fs');
const http = require('http');
const { createHash } = require('crypto');
const path = require('path');
const { launchOptions, engineName } = require('./_engine.js');
const { booted, resolved, resized, settled } = require('./_render.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const ROOT = path.join(__dirname, '..');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.svg': 'image/svg+xml' };

/* The deploy, served from loopback. rules: a path → 'hold' (answered when released), a status, or a body to serve in
   the file's place. down() stops listening and drops every open connection, which is what offline is to a page. */
function host(dist) {
  const rules = new Map(), held = [], asked = [], sockets = new Set();
  let port = 0;
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    asked.push(p);
    const rule = rules.get(p);
    if (rule === 'hold') { held.push({ p, res }); return; }
    if (typeof rule === 'number') { res.writeHead(rule); return res.end(); }
    const file = path.join(dist, p);
    if (!file.startsWith(dist + path.sep) || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(typeof rule === 'string' ? rule : fs.readFileSync(file));
  });
  srv.on('connection', s => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  return {
    rules, held, asked,
    up: () => new Promise(r => srv.listen(port, '127.0.0.1', () => { port = srv.address().port; r('http://127.0.0.1:' + port + '/'); })),
    down: () => new Promise(r => { srv.close(() => r()); for (const s of sockets) s.destroy(); }),
    release: status => { for (const h of held.splice(0)) { h.res.writeHead(status); h.res.end(); } },
  };
}

/* booted(), and when the page never starts, what it was instead. CI's WebKit stopped here once after an update with no
   more than "Timeout 120000ms exceeded" (December 2026), which says nothing of why. The wait and its limit are booted()'s. */
async function bootedOr(pg, server) {
  try { return await booted(pg); }
  catch (e) {
    const now = await Promise.race([pg.evaluate(() => ({ url: location.pathname, ready: document.readyState, script: typeof S !== 'undefined', screen: typeof S !== 'undefined' ? S.screen : null,
      build: typeof SHELL_BUILD_ID !== 'undefined' ? SHELL_BUILD_ID : null, controlled: !!navigator.serviceWorker.controller, text: (document.body ? document.body.innerText : '').replace(/\s+/g, ' ').slice(0, 160) })),
      new Promise(r => setTimeout(r, 5000, 'the page answers nothing'))]).catch(x => String(x.message).split('\n')[0]);
    throw new Error('the page did not start: ' + JSON.stringify(now) + '; last requests ' + server.asked.slice(-8).join(' ') + '; ' + String(e.message).split('\n')[0]);
  }
}

/* The page as another build's deploy would serve it: its build's name, and the policy's hash of the script that carries it.
   With the old hash the browser refuses the loader, and a page that reloaded into this one stayed on its splash for good. */
function pageOf(page, from, to) {
  const stamp = b => "var SHELL_BUILD_ID = '" + b + "'", hash = t => createHash('sha256').update(t).digest('base64');
  const loader = page.split('<script>').slice(1).map(t => t.slice(0, t.indexOf('</script>'))).filter(t => t.includes(stamp(from)));
  if (loader.length !== 1 || !page.includes(hash(loader[0]))) throw new Error('the page has not one loader its policy names');
  const next = loader[0].replace(stamp(from), stamp(to));
  return page.replace(loader[0], () => next).split(hash(loader[0])).join(hash(next));
}
/* Settings' rows, once the offline row has its verdict. The wait is a precondition: what is there is reported. */
async function offlineRow(pg) {
  for (let i = 0; ; i++) {
    try { return await readOfflineRow(pg); }
    catch (e) { if (i >= 2 || !/context was destroyed|navigat/i.test(e.message)) throw e; await pg.waitForLoadState('load').catch(() => null); await booted(pg); }
  }
}
async function readOfflineRow(pg) {
  await pg.evaluate(() => { if (document.getElementById('generalSettings')) closeSettings(); openSettings(); });
  await pg.waitForFunction(() => { const c = document.getElementById('settingsOffline'); return c && c.dataset.state; }, null, { timeout: 15000 }).catch(() => null);
  return pg.evaluate(() => {
    const rows = Object.fromEntries([...document.querySelectorAll('#settingsDevice > div')].map(d => [d.querySelector('dt').textContent, d.querySelector('dd')]));
    const c = document.getElementById('settingsOffline'), act = document.getElementById('settingsOfflineAct');
    return { state: c ? c.dataset.state || '' : 'no row', text: c ? c.textContent : '', action: act ? act.textContent : '',
             running: rows['Running as'] ? rows['Running as'].textContent : '', connection: rows['Connection'] ? rows['Connection'].textContent : '' };
  });
}
/* The registration has stopped installing: a worker is active, or the install was refused and nothing is left installing. */
const installSettled = pg => resolved(pg, () => navigator.serviceWorker.getRegistration().then(r => !!r && !r.installing && !r.waiting),
  null, { timeout: 30000, interval: 250 }).catch(() => null);
const workerBuild = pg => pg.evaluate(() => navigator.serviceWorker.getRegistration().then(r => new Promise(done => {
  if (!r || !r.active) return done(null);
  const ch = new MessageChannel(); const t = setTimeout(() => done(null), 3000);
  ch.port1.onmessage = ev => { clearTimeout(t); done(ev.data && ev.data.build); };
  r.active.postMessage({ type: 'systole-offline' }, [ch.port2]);
})));

/* Until the active worker reports build b. An update's controllerchange reloads the page once (the loader's guard),
   which destroys any evaluate in flight: that is the app working, so the poll waits through it. An install is refused
   when one file it needs does not arrive, and is tried again at the next update, so the poll asks again every five seconds
   while nothing is installing: asked once, one lost request on a busy runner failed every check after it. A worker that
   never comes is still false. */
async function untilWorker(pg, b) {
  const end = Date.now() + 30000;
  let ask = Date.now() + 5000;
  while (Date.now() < end) {
    const now = await workerBuild(pg).catch(() => undefined);
    if (now === b) return true;
    if (Date.now() >= ask) {
      ask = Date.now() + 5000;
      await pg.evaluate(() => navigator.serviceWorker.getRegistration().then(r => { if (r && !r.installing && !r.waiting) r.update().catch(() => null); })).catch(() => null);
    }
    await pg.waitForTimeout(500);
  }
  return false;
}

(async () => {
  const { buildPublic } = require('../scripts/build-public.js');
  fs.mkdirSync(path.join(ROOT, 'build'), { recursive: true });
  const scratch = fs.mkdtempSync(path.join(ROOT, 'build', 'offline-'));
  const profile = fs.mkdtempSync(path.join(scratch, 'profile-'));
  const playwright = require('playwright');
  let ctx = null;
  try {
    const out = path.join(scratch, 'public');
    buildPublic(out, []);
    const dist = path.join(out, 'dist');
    const sw = fs.readFileSync(path.join(dist, 'sw.js'), 'utf8');
    const build = /const BUILD_ID\s*=\s*'([0-9a-f]{16})'/.exec(sw)[1];
    /* A file the install must store and the first screen does not wait on: the figure viewer's library. */
    const needed = '/' + /["'](vendor\/photoswipe-[0-9a-f]{12}\.js)["']/.exec(sw)[1];
    const server = host(dist);
    const url = await server.up();
    const open = async () => {
      ctx = await playwright[engineName()].launchPersistentContext(profile, launchOptions({ viewport: { width: 1180, height: 820 }, hasTouch: true }));
      return ctx.pages()[0] || ctx.newPage();
    };

    head('the first install, before it has stored what the app needs');
    server.rules.set(needed, 'hold');
    server.rules.set('/icons/icon-192.png', 404);
    let pg = await open();
    await pg.goto(url);
    await pg.waitForSelector('#bankImport', { timeout: 20000 }).catch(() => null);
    await pg.setInputFiles('#bankFile', path.join(out, 'public-sample-content.zip'));
    await booted(pg);
    ok('the imported bank opens the app while the install still waits', await pg.evaluate(() => typeof TOTAL_Q !== 'undefined' && TOTAL_Q > 0));
    const holdUntil = Date.now() + 15000;
    while (server.held.length === 0 && Date.now() < holdUntil) await new Promise(r => setTimeout(r, 50));
    ok('the install is holding a file it needs', server.held.length > 0, String(server.held.length));
    const waiting = await offlineRow(pg);
    ok('while it installs, Settings says it is saving, not that it is offline', waiting.state === 'pending' && /Saving/.test(waiting.text) && !/offline/i.test(waiting.running), JSON.stringify(waiting));
    ok('connection is its own row', waiting.connection === 'Online', waiting.connection);
    server.release(503);
    await installSettled(pg);
    const refused = await offlineRow(pg);
    ok('an install refused a file it needs is not ready, and offers to save again', refused.state === 'pending' && refused.action === 'Save for offline again', JSON.stringify(refused));
    ok('and the app still studies on its bank', await pg.evaluate(() => ALL_Q.length > 0 && !document.getElementById('bankRecovery')));

    head('saving again finishes the install; missing artwork leaves it ready');
    server.rules.delete(needed);
    await pg.focus('#settingsOfflineAct');
    await pg.keyboard.press('Enter');
    await pg.waitForFunction(() => { const c = document.getElementById('settingsOffline'); return c && c.dataset.state === 'ready'; }, null, { timeout: 40000 }).catch(() => null);
    const focus = await pg.evaluate(() => document.activeElement?.id);
    ok('after keyboard retry removes the button, focus stays on the offline result', focus === 'settingsOffline', String(focus));
    const saved = await offlineRow(pg);
    ok('"Save for offline again" stores what was refused, and Settings says ready', saved.state === 'ready' && !saved.action, JSON.stringify(saved));
    ok('the icon that never came is named as artwork, and study is unaffected', /artwork/i.test(saved.text), saved.text);
    ok('the worker it asked is this build\'s', await workerBuild(pg) === build);

    /* This persistent profile is intentional. Follow a real answer and flag
       through both browser restarts and the intervening worker changes. */
    await pg.keyboard.press('Escape');
    await pg.evaluate(() => startQuiz(CHAPTERS[0], 'all'));
    await settled(pg, () => S.screen === 'quiz' && !!document.querySelector('.opt'), { label: 'practice question' });
    const id = await pg.evaluate(() => S.questions[S.qIdx].id);
    await pg.tap('#qFlag');
    await pg.locator('.opt').first().tap();
    await settled(pg, () => S.answered && !!document.querySelector('.reveal-header'), { label: 'answer revealed' });
    const savedStudy = () => pg.evaluate(async id => {
      await Store.ready();
      return { flagged: S.flagged.has(id), card: S.srs[id], practice: S.practice[id],
               picks: LOG.filter(row => row.q === id && row.m === 'practice').map(row => row.pick) };
    }, id);
    const study = await savedStudy();
    await pg.evaluate(async () => { flushLog(); await Store.flush(); });
    const keptStudy = async () => study.flagged && !!study.card?.due && study.practice?.n === 1 &&
      study.picks.length === 1 && study.picks[0] === 0 && JSON.stringify(await savedStudy()) === JSON.stringify(study);

    head('closed, and opened again with the server gone');
    await ctx.close(); ctx = null;
    await server.down();
    /* Offline is the stopped server: nothing answers on that port. The browser's own offline flag is set only once
       the page is open, for the Connection row: set before the launch, Playwright's WebKit refused the navigation the
       worker would have answered, a condition of the emulation that a stopped server does not need. */
    pg = await open();
    await pg.goto(url).catch(() => null);
    await booted(pg, { timeout: 30000 }).catch(() => null);
    ok('the app opens offline on the bank it imported', await pg.evaluate(() => typeof TOTAL_Q !== 'undefined' && TOTAL_Q > 0 && !document.getElementById('bankImport')).catch(() => false));
    ok('the answer, flag and first FSRS card survive an offline browser restart', await keptStudy());
    /* Read each change before reopening Settings, which would mask a stale reading. */
    await offlineRow(pg);
    /* WebKit can expose the new viewport before it delivers resize. Wait for
       the browser event independently of the text the sheet must update. */
    await pg.evaluate(() => {
      window.addEventListener('resize', function portrait() {
        if (innerWidth !== 820 || innerHeight !== 1180) return;
        window.removeEventListener('resize', portrait);
        window.__portraitResize = true;
      });
    });
    await resized(pg, 820, 1180);
    await settled(pg, () => window.__portraitResize && innerWidth === 820 && innerHeight === 1180,
      { label: 'portrait resize event' });
    const portrait = await pg.evaluate(() => {
      const dialog = document.getElementById('generalSettings');
      const row = [...dialog.querySelectorAll('dt')].find(el => el.textContent === 'Screen');
      return { size: row?.nextElementSibling?.textContent, overflow: dialog.scrollWidth - dialog.clientWidth };
    });
    ok('the open sheet reports portrait dimensions and fits after rotation',
       /^820 × 1180 /.test(portrait.size) && portrait.overflow <= 1, JSON.stringify(portrait));
    const connection = async offline => {
      await ctx.setOffline(offline);
      await settled(pg, expected => navigator.onLine === expected, { arg: !offline, label: 'browser connection event' });
      return pg.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve({
        text: document.getElementById('settingsConnection')?.textContent,
        state: document.getElementById('settingsOffline')?.dataset.state
      }))));
    };
    const lostNetwork = await connection(true);
    ok('the open dialog follows disconnection without losing offline readiness',
       lostNetwork.text === 'Offline now' && lostNetwork.state === 'ready', JSON.stringify(lostNetwork));
    const away = await offlineRow(pg);
    ok('Settings says ready, from what is stored', away.state === 'ready', JSON.stringify(away));
    ok('and connection says offline now, apart from readiness', away.connection === 'Offline now', away.connection);

    head('a worker of another build does not certify this page');
    const restored = await connection(false);
    ok('the open dialog follows reconnection without losing offline readiness',
       restored.text === 'Online' && restored.state === 'ready', JSON.stringify(restored));
    await server.up();
    const other = 'f'.repeat(16) === build ? 'e'.repeat(16) : 'f'.repeat(16);
    /* The whole deploy, page and worker: install refuses a worker whose server still answers another build's page. This page
       stays as it is, as one that reloaded for an update less than half a minute ago does (the loader's reloadedLately()). */
    const page = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
    /* It never calls skipWaiting by itself, so it only takes over because the page asks it to: Chromium can leave a worker that
       did call it waiting for good, when the old one was answering a message as the new one came in (the loader's askToTakeOver). */
    const asks = '    await self.skipWaiting();\n';
    if (sw.split(asks).length !== 2) throw new Error('install does not call skipWaiting where this suite takes it out');
    server.rules.set('/sw.js', sw.replace("const BUILD_ID  = '" + build + "'", "const BUILD_ID  = '" + other + "'").replace(asks, ''));
    await pg.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()).catch(() => null)).catch(() => null);
    await installSettled(pg);
    ok('a new worker beside the last build\'s page is not installed, and the one it had still serves', await untilWorker(pg, build) && await workerBuild(pg) === build);
    server.rules.set('/index.html', pageOf(page, build, other));
    /* The loader's note of its last reload, answered from the page and not from storage: WebKit on CI lost the page's session
       storage to an error of its own ("WebKit encountered an internal error"), the loader found no note and rightly
       reloaded, and the page this step is about was gone (22 and 23 December 2026). */
    await pg.evaluate(() => { const read = Storage.prototype.getItem;
      Storage.prototype.getItem = function (k) { return k === 'accsap12.swreloaded' ? String(Date.now()) : read.call(this, k); }; });
    await pg.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()).catch(() => null)).catch(() => null);
    const took = await untilWorker(pg, other);
    await pg.waitForLoadState('load').catch(() => null);
    await bootedOr(pg, server);
    const stale = await offlineRow(pg);
    ok('the worker took the update, asked to by the page', took);
    ok('its caches do not make this page ready: Settings says an update is being saved', stale.state === 'stale' && stale.action === 'Reopen Systole', JSON.stringify(stale));

    head('reconnected, the build\'s own worker makes it ready again');
    server.rules.delete('/sw.js');
    server.rules.delete('/index.html');
    server.rules.delete('/icons/icon-192.png');
    await pg.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()).catch(() => null)).catch(() => null);
    ok('the build\'s own worker comes back', await untilWorker(pg, build));
    await pg.waitForLoadState('load').catch(() => null);
    await bootedOr(pg, server);
    const back = await offlineRow(pg);
    ok('ready again, online, with the artwork now saved', back.state === 'ready' && back.connection === 'Online' && !/artwork/i.test(back.text), JSON.stringify(back));

    /* The worker is current, so registering again installs nothing: only it can fetch what its caches lost. */
    head('an installed worker that lost a file is mended by saving again');
    const shellDo = (what, arg) => pg.evaluate(([what, arg]) => caches.keys().then(async ks => {
      const c = await caches.open(ks.find(k => k.indexOf('accsap-shell-') === 0));
      if (what === 'drop') return c.delete(arg, { ignoreSearch: true });
      if (what === 'swap') return c.put('app.js', new Response('/* another build */', { headers: { 'content-type': 'text/javascript' } })).then(() => true);
      const r = await c.match(arg, { ignoreSearch: true }); return r ? r.text() : null;
    }), [what, arg]);
    ok('the cached file is gone', await shellDo('drop', needed));
    const lost = await offlineRow(pg);
    ok('Settings says a file is not saved, and offers to save again', lost.state === 'incomplete' && lost.action === 'Save for offline again', JSON.stringify(lost));
    await pg.click('#settingsOfflineAct');
    await pg.waitForFunction(() => { const c = document.getElementById('settingsOffline'); return c && c.dataset.state && c.dataset.state !== 'incomplete' && !/Checking/.test(c.textContent); }, null, { timeout: 40000 }).catch(() => null);
    const mended = await offlineRow(pg);
    ok('saving again fetches it into the same worker\'s cache, and Settings says ready', mended.state === 'ready' && (await shellDo('read', needed)) !== null, JSON.stringify(mended));

    head('a page and code from two builds are not ready, and saving again pairs them');
    await shellDo('swap');
    const mixed = await offlineRow(pg);
    ok('a different app.js beside the cached page is not ready, though every file is stored', mixed.state === 'incomplete' && /different versions/.test(mixed.text) && mixed.action === 'Save for offline again', JSON.stringify(mixed));
    await pg.click('#settingsOfflineAct');
    await pg.waitForFunction(() => { const c = document.getElementById('settingsOffline'); return c && c.dataset.state && c.dataset.state !== 'incomplete' && !/Checking/.test(c.textContent); }, null, { timeout: 40000 }).catch(() => null);
    const paired = await offlineRow(pg);
    ok('saving again stores the page and its code together, and Settings says ready', paired.state === 'ready' && (await shellDo('read', 'app.js')) === fs.readFileSync(path.join(dist, 'app.js'), 'utf8'), JSON.stringify(paired));
    await ctx.close(); ctx = null;
    await server.down();
    pg = await open();
    await pg.goto(url).catch(() => null);
    await booted(pg, { timeout: 30000 }).catch(() => null);
    ok('and it opens offline from what was mended', await pg.evaluate(() => typeof TOTAL_Q !== 'undefined' && TOTAL_Q > 0).catch(() => false));
    ok('the same answer, flag and schedule survive worker updates, repair and another offline restart', await keptStudy());
    await ctx.close(); ctx = null;
  } finally {
    if (ctx) await ctx.close().catch(() => {});
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  console.log(`\n${passed} passed, ${failed} failed  (${engineName()})`);
  process.exit(failed || !passed ? 1 : 0);
})().catch(e => { console.error('FAIL  the suite threw: ' + e.message); process.exit(1); });
