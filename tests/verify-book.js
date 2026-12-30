#!/usr/bin/env node
/*
 * The reader's own textbook, in the real app: added from a file, kept on the device, searched with no connection.
 *
 *   node tests/verify-book.js build/synthetic/systole.html
 *
 * The app is served from this machine, because a database needs an origin, and the book is invented. It measures:
 *   - the way in from Search your notes, and a file picked through the real picker;
 *   - typing keeps the caret in the same box; a result opens its passage, turns to the next, and goes back to the results;
 *   - a question in everyday words gets the book's own sentence, and a passage is found by meaning;
 *   - its pictures, from a second file: another book's and a damaged one are refused, those a passage calls are drawn,
 *     and one opens in the figure viewer;
 *   - after a reload, and with the connection cut, the book is there and is searched, and from the picking to the end
 *     nothing is asked of any address but the app's own page;
 *   - a damaged file leaves the kept book as it was, and removing it lasts through a reload;
 *   - where the browser refuses to open a database, the book is searched all the same and the screen says until when;
 *   - the screen fits an iPad and a phone without scrolling sideways, and nothing throws.
 * One page is kept through the first scenario on purpose: what survives a reload is its claim.
 */
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const { createHash } = require('crypto');
const { launch } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { booted, onScreen, settled } = require('./_render.js');
const { isolated } = require('./_isolate.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-book.js <build.html>'); process.exit(1); }

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

/* Enough passages that the index is made in several turns, and three that a search can tell apart. */
const passages = Array.from({ length: 1500 }, (_, i) => [0, 0, String(i + 1), 0, '', 0, 'Filler passage number word' + i + ' about nothing at all.']);
passages[700] = [1, 1, '701.e2', 0, '', 0, 'A vexillated beat is treated with the invented agent, '.repeat(12).replace('agent,', 'agent.')];
passages[701] = [1, 1, '702', 0, '', 0, 'The passage after it. See Figs. 2.1 and 9.9 and Table 2.4.'];
passages[1497] = [1, 1, '702', 1, 'Table 2.4', 0, 'An invented grid.'];
passages[1498] = [1, 1, '702', 2, 'Figure 2.1', 0, 'The loop continued.'];
passages[1499] = [1, 1, '701.e2', 2, 'Figure 2.1', 0, 'A diagram of a copper-colored loop.'];
const BOOK = JSON.stringify({ format: 'systole-book', version: 1, title: 'Invented Textbook', chapters: ['1. Filler', '2. Copper rhythm'], sections: ['Nothing', 'Treatment'], passages,
  short: { VB: 'vexillated beat' }, says: { 'odd pulse': 'vexillated beat' },
  sense: { words: ['dizzy'], weights: [100], lists: [Buffer.from([0x80 | (701 & 127), 701 >> 7, 200]).toString('base64')] } });
/* A passage found, not one of the closest sentences above them. */
const HIT = '.ns-list:not(.book-said) .ns-hit';
/* A picture file as tools/apex_figures.py writes one: three plain pictures, two of them of one figure. */
const PNG = { r: 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAEklEQVR4nGM4wcCAFWEXpZMEACM7JYF82yh3AAAAAElFTkSuQmCC', b: 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAGCAIAAABxZ0isAAAAEElEQVR4nGNgYDiBAw2gBADYLCWBem7hKQAAAABJRU5ErkJggg==' };
const pictures = (more = {}, pics = [['Figure 2.1', '701.e2', 'r'], ['Figure 2.1', '702', 'b'], ['Table 2.4', '702', 'b']]) => {
  const all = pics.map(p => Buffer.isBuffer(p[2]) ? p[2] : Buffer.from(PNG[p[2]], 'base64'));
  const h = Buffer.from(JSON.stringify({ format: 'systole-figures', version: 1, title: 'Invented Textbook', type: 'image/png', ...more,
    pictures: pics.map((p, i) => [p[0], p[1], 8, 6, all[i].length, createHash('sha256').update(all[i]).digest('hex')]) }));
  const n = Buffer.alloc(4); n.writeUInt32LE(h.length);
  return Buffer.concat([Buffer.from('SYSFIGS1'), n, h, ...all]);
};
const bin = buffer => ({ name: 'pictures.bin', mimeType: 'application/octet-stream', buffer });
const file = text => ({ name: 'book.json', mimeType: 'application/json', buffer: Buffer.from(text) });

(async () => {
  const html = fs.readFileSync(path.resolve(target));
  const server = http.createServer((q, r) => {
    if (q.url !== '/') { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(html);
  });
  await new Promise(go => server.listen(0, '127.0.0.1', go));
  const URL = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await launch();
  const errors = [], events = [];
  onDeath(() => ({ section, checks: passed + failed, errors, events: events.length ? events.join(', ') : 'none' }));

  const start = async (context, name) => {
    const page = watch(await context.newPage(), events, name);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await booted(page);
    return page;
  };
  const toBook = async page => {
    await page.evaluate(() => goNoteSearch());
    await onScreen(page, 'notesearch', { marker: '[data-action="goBook"]' });
    await page.click('[data-action="goBook"]');
    await settled(page, () => S.screen === 'book' && (BOOK.state === 'none' || BOOK.state === 'ready') && !!document.querySelector('[data-action="bookAdd"]'), { label: 'the textbook screen, opened' });
  };
  const pick = async (page, f) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-action="bookAdd"]')]);
    await chooser.setFiles(f);
  };
  const ready = page => settled(page, () => BOOK.state === 'ready' && !!document.getElementById('bookQ'), { label: 'the book, ready to search' });
  const find = async (page, q) => { await page.fill('#bookQ', q); return page.$$eval(HIT, a => a.map(b => b.innerText)); };
  const wide = page => page.evaluate(() => Math.max(...[...document.querySelectorAll('#app *')].map(x => x.getBoundingClientRect().right)) - document.documentElement.clientWidth);

  await isolated(browser, { viewport: { width: 1210, height: 834 } }, async context => {
    const page = await start(context, 'ipad');
    head('adding a book');
    await toBook(page);
    ok('with no book the screen offers to add one, and has no search box', await page.$('#bookQ') === null && /stays here/.test(await page.innerText('.ns-screen')));
    const asked = [];
    context.on('request', r => { if (!/^(blob|data):/.test(r.url())) asked.push({ u: r.url(), m: r.method() }); });
    await pick(page, file(BOOK));
    await ready(page);
    ok('the file picked is ready to search, under its own title', await page.innerText('h1.page-title') === 'Invented Textbook' && /1,500 passages/.test(await page.innerText('.ns-out')));

    head('searching it');
    await page.evaluate(() => { window.__box = document.getElementById('bookQ'); });
    await page.focus('#bookQ');
    await page.keyboard.type('vexillated agent');
    const typed = await page.evaluate(() => ({ same: window.__box === document.getElementById('bookQ') && document.activeElement === window.__box, v: window.__box.value }));
    ok('a word typed a key at a time arrives whole, in the same box with the caret in it', typed.same && typed.v === 'vexillated agent', JSON.stringify(typed));
    const hit = await page.$$eval(HIT, a => a.map(b => ({ t: b.innerText, m: b.querySelectorAll('mark').length, h: b.getBoundingClientRect().height })));
    ok('the passage is found, with its chapter, its printed page and its words marked, in a button a finger can press', hit.length === 1 && /2\. Copper rhythm · p\. 701\.e2/.test(hit[0].t) && hit[0].m > 1 && hit[0].h >= 44, JSON.stringify(hit.map(h => [h.m, h.h])));
    await page.click(HIT);
    await settled(page, () => !!document.querySelector('.book-text'), { label: 'the passage, open' });
    const one = await page.innerText('.ns-note');
    ok('it opens whole, with its page and that a machine read the page', /p\. 701\.e2\. Page numbers were read by machine/.test(one) && (one.match(/invented agent/g) || []).length === 12);
    ok('an open passage does not scroll sideways', await wide(page) <= 1);
    await page.click('text=Next passage');
    await settled(page, () => /The passage after it/.test(document.querySelector('.book-text').textContent), { label: 'the next passage' });
    ok('Next passage shows the one after it in the book', /p\. 702/.test(await page.innerText('.ns-source')));
    await page.click('[data-action="bookBack"]');
    await settled(page, () => !!document.getElementById('bookQ'), { label: 'the results again' });
    ok('and Results goes back to what was typed and found', await page.inputValue('#bookQ') === 'vexillated agent' && (await page.$$(HIT)).length === 1);

    await page.fill('#bookQ', 'VB odd pulse treated with what');
    const said = await page.evaluate(() => ({ q: (document.querySelector('.book-said .book-quote') || {}).innerText, i: (document.querySelector('.book-said .ns-hit') || { dataset: {} }).dataset.i, out: document.querySelector('.ns-out').innerText }));
    ok('a question in everyday words is answered by the book\'s own sentence, over the passages, with an abbreviation written out', said.i === '700' && /^A vexillated beat is treated with/.test(said.q) && /^VB vexillated beat/.test(said.out), JSON.stringify(said).slice(0, 160));
    ok('and that does not scroll sideways', await wide(page) <= 1);
    await page.fill('#bookQ', 'dizzy spells');
    ok('a passage that never says the word is found by its meaning', await page.$$eval(HIT, a => a.map(b => b.dataset.i).join()) === '701');

    head('its pictures');
    const shown = () => settled(page, () => { const a = [...document.querySelectorAll('img[data-pic]')]; return a.length > 0 && a.every(i => i.complete && i.naturalWidth === 8); }, { label: 'the pictures, drawn' }).then(() => true, () => false);
    const numbers = () => page.$$eval('.book-pic', a => a.map(b => b.innerText.trim()).join(', '));
    await pick(page, bin(pictures({ title: 'Another Book' })));
    await settled(page, () => /pictures of another book: Another Book/.test(document.body.innerText), { label: 'why the pictures were refused' });
    ok('the pictures of another book are refused by its name, and none is shown', await page.evaluate(() => BOOK.pics === null && !BOOK.work));
    const bent = pictures(); bent[bent.length - 3] ^= 1;
    await pick(page, bin(bent));
    await settled(page, () => /picture file is damaged/.test(document.body.innerText) && !BOOK.work, { label: 'why the damaged pictures were refused' });
    ok('one with a changed byte is refused, and leaves nothing half kept', await page.evaluate(() => Figureshelf.load().then(v => v === null && BOOK.pics === null)));
    await pick(page, bin(pictures()));
    await settled(page, () => !!BOOK.pics && !BOOK.work && !document.getElementById('bookWork'), { label: 'the pictures, kept' });
    await page.fill('#bookQ', 'dizzy spells');
    ok('a passage found brings the pictures its words call, each drawn from this device with its page', await shown() && await numbers() === 'Figure 2.1 · p. 701.e2, Figure 2.1 · p. 702, Table 2.4 · p. 702', await numbers());
    ok('and a finger can press each, with no sideways scroll', await page.$$eval('.book-pic', a => a.every(b => b.getBoundingClientRect().height >= 44)) && await wide(page) <= 1);
    await page.click('.book-pic >> nth=2');
    await settled(page, () => !!figPs && !!figPs.opener && figPs.opener.isOpen && !!document.querySelector('.pswp__figv-cap'), { label: 'the picture, open' });
    const cap = await page.innerText('.pswp__figv-cap'), count = await page.innerText('.pswp__counter');
    ok('one opens in the figure viewer, saying what it is, its page and that a machine cut it out', /Table 2\.4 · p\. 702/.test(cap) && /by machine/.test(cap) && /3 of 3/.test(count), cap + ' / ' + count);
    await page.click('.pswp__button--close');
    await settled(page, () => !document.querySelector('.pswp'), { label: 'the viewer, closed' });

    head('replacing the pictures');
    // Store the installed fixture in the layout used by earlier versions.
    await page.evaluate(async () => {
      const list = await Figureshelf.load();
      const bytes = await Promise.all(list.pics.map(async (_, i) => (await Figureshelf.blob(list, i)).arrayBuffer()));
      delete list.copy;
      await new Promise((resolve, reject) => {
        const request = indexedDB.open(Figureshelf.DB);
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result, tx = db.transaction(['list', 'pics'], 'readwrite');
          const pictures = tx.objectStore('pics');
          pictures.clear();
          bytes.forEach((b, i) => pictures.put(b, i));
          tx.objectStore('list').put(list, 'list');
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = () => { db.close(); reject(tx.error); };
        };
      });
    });
    await page.reload({ waitUntil: 'load', timeout: 200000 });
    await booted(page); await toBook(page); await page.fill('#bookQ', 'dizzy spells');
    ok('pictures kept by the earlier app still open', await shown() && (await page.$$('.book-pic')).length === 3);
    const current = () => page.evaluate(async () => {
      const list = await Figureshelf.load();
      if (!list) return null;
      const bytes = await (await Figureshelf.blob(list, 0)).arrayBuffer();
      const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
      return { count: list.pics.length, sum };
    });
    const original = await current();
    const keeps = async expected => JSON.stringify(await current()) === JSON.stringify(expected);
    const restore = async () => {
      if (!(await keeps(original))) {
        await pick(page, bin(pictures()));
        await settled(page, () => !!BOOK.pics && !BOOK.work, { label: 'the original fixture, restored for the next check' });
      }
    };

    await pick(page, bin(pictures({}, [['Figure 2.1', '701', 'b']])));
    await settled(page, () => /No pictures match/.test(document.body.innerText) && !BOOK.work, { label: 'the wrong printed page, refused' });
    ok('a same-title replacement with the wrong electronic page preserves the library', await keeps(original) && await shown());
    await pick(page, bin(bent));
    await settled(page, () => /picture file is damaged/.test(document.body.innerText) && !BOOK.work, { label: 'the replacement, refused' });
    ok('a damaged replacement preserves the active pictures and their bytes', await keeps(original) && await shown());
    await restore();

    const replacement = pictures({}, [['Figure 2.1', '701.e2', 'b']]);
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name === 'pics') {
          IDBObjectStore.prototype.put = put;
          const request = put.call(this, value, key);
          this.transaction.abort();
          return request;
        }
        return put.call(this, value, key);
      };
    });
    await pick(page, bin(replacement));
    await settled(page, () => /would not keep the pictures/.test(document.body.innerText) && !BOOK.work, { label: 'the simulated quota failure' });
    ok('a failed picture write preserves the active library', await keeps(original) && await shown());
    await restore();

    const interrupted = pictures({}, [
      ['Figure 2.1', '701.e2', Buffer.alloc(8 << 20, 1)],
      ['Figure 2.1', '702', 'b'],
    ]);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-action="bookAdd"]')]);
    await page.evaluate(() => {
      const add = Figureshelf.add;
      Figureshelf.add = (file, tell) => add(file, (done, of) => {
        tell(done, of);
        // Leave the next FileReader pending so that navigation interrupts the import.
        if (done === 1 && of === 2) FileReader.prototype.readAsArrayBuffer = function () {};
      });
    });
    await chooser.setFiles(bin(interrupted));
    await settled(page, () => /Adding the pictures: 1 of 2/.test(BOOK.work), { label: 'one of two batches staged' });
    ok('the old pictures are still available while the replacement copies', await keeps(original));
    await page.reload({ waitUntil: 'load', timeout: 200000 });
    await booted(page); await toBook(page);
    ok('an interrupted import leaves the original library available after reload', await keeps(original));
    await restore();
    await page.fill('#bookQ', 'dizzy spells');
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, key) {
        const request = put.call(this, value, key);
        if (this.name === 'list' && key === 'list') {
          IDBObjectStore.prototype.put = put;
          this.transaction.abort();
        }
        return request;
      };
    });
    await pick(page, bin(replacement));
    await settled(page, () => /would not keep the pictures/.test(document.body.innerText) && !BOOK.work, { label: 'the final switch, refused' });
    ok('a failed switch rolls back the old picture deletion', await keeps(original) && await shown());
    await restore();
    await pick(page, bin(replacement));
    await settled(page, () => !!BOOK.pics && !BOOK.work && BOOK.pics.list.pics.length === 1, { label: 'the new library published' });
    const updated = await current();
    ok('a retry after interruption publishes the replacement bytes', updated.count === 1 && updated.sum !== original.sum);
    const mixed = pictures({}, [
      ['Figure 2.1', '701', 'b'], ['Figure 2.1', '701.e2', 'r'],
      ['Figure 2.1', '702', 'b'], ['Table 2.4', '702', 'b'],
    ]);
    await pick(page, bin(mixed));
    await settled(page, () => !!BOOK.pics && !BOOK.work && BOOK.pics.list.pics.length === 4, { label: 'mixed picture library, kept' });

    head('kept on the device');
    await page.reload({ waitUntil: 'load', timeout: 200000 });
    await booted(page);
    await context.setOffline(true);
    await toBook(page);
    const kept = await ready(page).then(() => true, () => false);
    ok('after a reload, with the connection cut, the book is there and is searched', kept && (await find(page, 'vexillated')).length === 1);
    const exact = await find(page, 'Fig. 2–1');
    ok('an exact figure label finds its printed page offline', exact.length === 2 &&
      /p\. 701\.e2 · Figure 2\.1/.test(exact.join()) && await page.locator('.book-said').count() === 0);
    await find(page, 'vexillated');
    await page.click(HIT);
    await page.click('[data-step="start"][data-action="bookQuiz"]');
    ok('the quiz works offline and hides the answer', !/vexillated/.test(await page.innerText('.ns-note')) &&
      /701\.e2/.test(await page.innerText('.ns-source')) && await wide(page) <= 1);
    await page.click('[data-step="reveal"]');
    ok('reveal shows the original word', await page.innerText('.book-text mark') === 'vexillated');
    await page.click('[data-step="known"]');
    ok('finishing restores the passage', (await page.innerText('.book-text')).split('invented agent').length === 13);
    await page.click('[data-action="bookBack"]');
    /* WebKit under setOffline refuses to read a picked file ("The I/O read operation failed"), which is the emulation, and
       drew no picture from its blob: address either: here the connection is really gone, because the server is. */
    await context.setOffline(false);
    const port = server.address().port;
    await new Promise(go => { server.close(go); server.closeAllConnections(); });
    await page.fill('#bookQ', 'dizzy spells');
    ok('after reload, the unmatched picture stays hidden and the warning remains',
      /1 picture hidden/.test(await page.innerText('.ns-screen')) && !/p\. 701,/.test(await numbers()) &&
      /p\. 701\.e2/.test(await numbers()));
    ok('and so are its pictures, drawn with no server to reach', await shown() && (await page.$$('.book-pic')).length === 3,
      await page.evaluate(() => JSON.stringify({ list: !!BOOK.pics, drawn: [...document.querySelectorAll('img[data-pic]')].map(i => [i.src.slice(0, 5), i.naturalWidth]) })));
    await pick(page, file(BOOK));
    await settled(page, () => BOOK.state === 'ready' && BOOK.q === '' && !!document.getElementById('bookQ'), { label: 'the book, added again with no server' });
    ok('a book is added with no server to reach', (await find(page, 'vexillated')).length === 1);
    await pick(page, file(BOOK.slice(0, -40)));
    await settled(page, () => /not a book file/.test(document.body.innerText), { label: 'why the file was refused' });
    await ready(page);
    ok('a damaged file is refused, and the kept book is still searched', (await find(page, 'vexillated')).length === 1);
    ok('from the picking on, nothing was asked of any address but the app\'s own, and nothing was sent', asked.length > 0 && asked.every(a => a.u.startsWith(URL) && a.m === 'GET' && !/vexil|agent/.test(a.u)), asked.map(a => a.m + ' ' + a.u.slice(0, 80)).join(' '));
    await new Promise(go => server.listen(port, '127.0.0.1', go));
    await page.click('[data-action="bookAsk"]');
    await page.click('[data-action="bookRemove"]');
    await settled(page, () => BOOK.state === 'none', { label: 'the book, taken away' });
    await page.reload({ waitUntil: 'load', timeout: 200000 });
    await booted(page); await toBook(page);
    ok('once taken away, it is gone after a reload too, pictures and all', await page.evaluate(() => Figureshelf.load().then(v => BOOK.state === 'none' && v === null)));
  });

  await isolated(browser, { viewport: { width: 390, height: 844 } }, async context => {
    head('where the browser keeps nothing');
    await context.addInitScript(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, v) { if (name === 'systole-book') throw new DOMException('refused', 'SecurityError'); return open.call(this, name, v); };
    });
    const page = await start(context, 'phone');
    await toBook(page);
    ok('the screen still opens, and offers to add a book', await page.evaluate(() => BOOK.state) === 'none');
    await pick(page, file(BOOK));
    const here = await ready(page).then(() => true, () => false);
    ok('the book is searched all the same, and the screen says it is here only until Systole is closed', here && /only until Systole is closed/.test(await page.innerText('.ns-screen')) && (await find(page, 'vexillated')).length === 1);
    ok('a phone does not scroll sideways', await wide(page) <= 1);
  });

  head('and nothing threw');
  ok('no page error in either', !errors.length, errors.slice(0, 3).join(' | '));
  await browser.close(); server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
