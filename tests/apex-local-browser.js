/* The app's local references against the real server, with invented passages and a scripted model.
   node tests/apex-local-browser.js [assembled synthetic app]   (the Apex Python environment active; SYSTOLE_ENGINE
   picks one engine, otherwise both run). Not in scripts/verify.js: it needs Python. */
'use strict';
const assert = require('node:assert/strict');
const {execFileSync, spawn} = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const playwright = require('playwright');
const {booted, BOOT_TIMEOUT} = require('./_render');

const root = path.join(__dirname, '..');
const free = () => new Promise(done => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const {port} = s.address(); s.close(() => done(port)); });
});

const OPEN = () => { if (!document.getElementById('shell').classList.contains('ai-open')) toggleAI(); };

async function exercise(name, origin, file) {
  const browser = await playwright[name].launch();
  const steps = [];
  const step = async (label, run) => { await run(); steps.push(label); };
  try {
    const page = await browser.newPage({viewport:{width:1024,height:768}, hasTouch:true});
    page.setDefaultTimeout(20000);
    const errors = [], outside = [], asked = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith(origin)) outside.push(r.url());
      if (new URL(r.url()).pathname === '/ask') asked.push(r.postDataJSON());
    });
    await page.goto(origin + '/');
    await booted(page);
    const at = s => page.locator(s);
    const open = async () => {
      await page.waitForFunction(() => window.ApexLocal && typeof APEX_BUILD_ENV !== 'undefined');
      await page.evaluate(OPEN);
      await at('#localQuestion').waitFor({timeout:BOOT_TIMEOUT});
    };
    const send = async text => { await at('#localQuestion').fill(text); await at('#localSend').click(); };
    const settled = () => page.waitForFunction(() => !ApexLocal.state.busy);
    await open();
    await step('the panel says that the server and model are ready', () =>
      page.waitForFunction(() => /ready/.test(document.getElementById('localLink').textContent)));
    await step('an answer comes with its printed location', async () => {
      await send('What count does the table list for amber?');
      await settled();
      assert.match(await at('#aiBody').innerText(), /count for amber is three\. \[1\]/);
      assert.match(await at('#aiBody .ref-src').innerText(), /\[1\] Synthetic library · Ch\. Arrhythmias · p\. 5 · .*Table T1/);
      assert.equal(await at('#localQuestion').inputValue(), '');
    });
    await step('the table opens from under its reference, in the figure viewer', async () => {
      await at('#aiBody .local-pic').click();
      await page.waitForFunction(() => figPs && figPs.opener && figPs.opener.isOpen);
      assert.match(await at('.pswp__figv-cap').innerText(), /T1 · p\. 5/);
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('.pswp__img')].some(i => i.naturalWidth === 8)), true);
      await at('.pswp__button--close').click();
      await page.waitForFunction(() => !document.querySelector('.pswp'));
    });
    await step('only the typed question is sent', () =>
      assert.deepEqual(asked, [{question:'What count does the table list for amber?'}]));
    await step('a missing row is not answered and has no reference', async () => {
      await send('What count does the table list for violet?');
      await settled();
      assert.match(await at('#aiBody .msg.bot').last().innerText(), /do not establish an answer/);
      assert.equal(await at('#aiBody .msg.bot').last().locator('.ref-src').count(), 0);
    });
    await step('markup in a question is text', async () => {
      await send('<img src=x onerror=window.bad=1> amber');
      await settled();
      assert.equal(await page.evaluate(() => window.bad), undefined);
      assert.equal(await at('#aiBody .msg img[src="x"]').count(), 0);
    });
    await step('Stop keeps the question', async () => {
      await send('Answer slowly about amber');
      await page.waitForFunction(() => ApexLocal.state.busy);
      await at('#localSend').click();
      await settled();
      assert.match(await at('#aiBody .msg.err').innerText(), /Stopped/);
      assert.equal(await at('#localQuestion').inputValue(), 'Answer slowly about amber');
    });
    await step('a stopped model is named, and the question stays', async () => {
      await send('Say that the model stopped');
      await settled();
      assert.match(await at('#aiBody .msg.err').innerText(), /Local answer unavailable/);
      assert.equal(await at('#localQuestion').inputValue(), 'Say that the model stopped');
      await page.waitForFunction(() => /model is not running/.test(document.getElementById('localLink').textContent));
    });
    await step('a lost server is named', async () => {
      await page.route('**/ask', r => r.abort());
      await page.route('**/ready', r => r.abort());
      await at('#localSend').click();
      await settled();
      await page.waitForFunction(() => /unreachable/.test(document.getElementById('localLink').textContent));
      await page.unroute('**/ask'); await page.unroute('**/ready');
    });
    await step('nothing runs over the side at any width', async () => {
      for (const width of [1024, 768, 507, 375, 320]) {
        await page.setViewportSize({width, height:768});
        assert.equal(await page.evaluate(() => {
          const foot = document.querySelector('.ai-foot');
          return foot.scrollWidth > foot.clientWidth + 1;
        }), false, 'foot at ' + width);
      }
      await page.setViewportSize({width:1024, height:768});
    });
    await step('Settings moves between local references and Gemini', async () => {
      await page.evaluate(() => { openSettings(); });
      await at('#apexProvider').waitFor({state:'attached'});
      const change = v => page.evaluate(value => {
        const c = document.getElementById('apexProvider'); c.value = value; c.dispatchEvent(new Event('change'));
      }, v);
      await change('cloud');
      assert.equal(await page.evaluate(() => ApexLocal.on()), false);
      assert.equal(await page.evaluate(() => ApexLocal.state.turns.length), 0);
      await change('local');
      assert.equal(await page.evaluate(() => ApexLocal.on()), true);
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(outside, [], 'nothing left the computer');
    /* The same build opened without the server has no local provider and looks for none. */
    await step('the build itself holds no local provider', async () => {
      const plain = await browser.newPage();
      const calls = [];
      plain.on('request', r => { if (/\/(ask|ready|stats|health)$/.test(r.url())) calls.push(r.url()); });
      await plain.goto('file://' + file);
      await plain.waitForFunction(() => typeof APEX_BUILD_ENV !== 'undefined');
      assert.equal(await plain.evaluate(() => typeof window.ApexLocal), 'undefined');
      await plain.evaluate(OPEN);
      assert.equal(await plain.locator('#localQuestion').count(), 0);
      assert.deepEqual(calls, []);
    });
  } finally {
    await browser.close();
    for (const label of steps) console.log(`${name}: PASS ${label}`);
  }
}

(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'apex-local-'));
  let server;
  try {
    let file = process.argv[2] && path.resolve(process.argv[2]);
    if (!file) {
      const run = (...a) => execFileSync('node', a, {cwd:root, stdio:'ignore'});
      file = path.join(temp, 'app.html');
      run('scripts/synthetic-export.js', path.join(temp, 'export.html'));
      run('scripts/assemble-app.js', path.join(temp, 'export.html'), '--refs', path.join(temp, 'refs'),
        '--ref-images', path.join(temp, 'refs-images'), '--out', file);
    }
    const port = await free(), origin = 'http://127.0.0.1:' + port;
    server = spawn('python', [path.join(__dirname, 'apex_local_server.py'), file, String(port)], {stdio:'inherit'});
    for (let tries = 0; ; tries++) {
      try { if ((await fetch(origin + '/health')).ok) break; } catch (_) {}
      if (tries > 150 || server.exitCode !== null) throw new Error('the server did not start');
      await new Promise(done => setTimeout(done, 200));
    }
    for (const name of process.env.SYSTOLE_ENGINE ? [process.env.SYSTOLE_ENGINE] : ['chromium', 'webkit'])
      await exercise(name, origin, file);
    console.log('Apex local browser checks passed');
  } finally {
    if (server) server.kill();
    fs.rmSync(temp, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exit(1); });
