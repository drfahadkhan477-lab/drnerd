#!/usr/bin/env node
/*
 * A related question, shown over the page — src/app/peek.js.
 *
 *   node tests/verify-peek-pure.js
 *
 * Pure Node, with the page's own escaper (src/core/textkit.js) and an invented question whose every field carries
 * markup, so an unescaped field shows as a tag in the card.
 *
 * What is measured, rather than assumed:
 *   - every word from the bank is escaped: chapter, number, stem, option letters and texts, explanation and id;
 *   - the right option, and only it, is marked, whichever place it holds;
 *   - the card is a dialog named "Related question", with Close (closePeek) and Go to this question (jumpTo with the
 *     question's id), and a question with no options still draws;
 *   - the page's peekQuestion() hands the card to this, with its escaper and icons, keeps no markup of its own, and the
 *     module is written into the page once, above it;
 *   - close(), on a stub document and an env that logs each read and write: #peek emptied and the body unlocked; an
 *     open figure taken down at once, marked isDestroying before its destroy() and let go first; a viewer with no
 *     destroy() still let go; the Escape listener removed, the very handler, and let go; syncHomeMotion() called last,
 *     and called with nothing open; a page with no #peek is no error;
 *   - the page: closePeek() is one line into Peek.close(PEEK_ENV), its body gone; PEEK_ENV lends figPs and
 *     peekKeyHandler by getter and setter, syncHomeMotion as an arrow into the page's, and the document, nothing else.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(read('src/core/textkit.js'), ctx);
vm.runInContext(read('src/app/peek.js'), ctx);
const P = ctx.Peek, e = s => ctx.TextKit.esc(s), icon = (n, c) => '[' + n + ':' + c + ']';

let passed = 0, failed = 0, summarised = false;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
process.on('exit', () => { if (!summarised) { console.log('  FAIL  the suite ended before its summary'); process.exitCode = 1; } });

/* Every field carries a tag, so one written unescaped is a tag in the card. */
const q = { id: 'q"1<i>', ch: 'Valves <b>', n: '7<u>', s: 'Stem <script>', ci: 2, ex: 'Because <em>',
  o: [{ l: 'A<s>', t: 'one <a>' }, { l: 'B', t: 'two' }, { l: 'C', t: 'three <q>' }, { l: 'D', t: 'four' }] };
const card = P.cardHtml(q, { e, icon });
const tags = html => [...html.matchAll(/<(\w+)/g)].map(m => m[1]);
const ALLOWED = new Set(['div', 'button', 'p', 'ul', 'li', 'b']);

head('every word from the bank is escaped');
{
  const stray = tags(card).filter(t => !ALLOWED.has(t));
  ok('no tag but the card\'s own: chapter, number, stem, option letters and texts, explanation', stray.length === 0, stray.join(' '));
  ok('each is there, escaped', ['Valves &lt;b&gt;', 'item 7&lt;u&gt;', 'Stem &lt;script&gt;', '<b>A&lt;s&gt;.</b>', 'one &lt;a&gt;', 'three &lt;q&gt;', 'Because &lt;em&gt;'].every(s => card.includes(s)));
  ok('the id is written into data-qid escaped, so a quote cannot close the attribute', card.includes('data-qid="q&quot;1&lt;i&gt;"'), (card.match(/data-qid="[^"]*"/) || [''])[0]);
}

head('the right option, and only it, is marked');
{
  const lis = [...card.matchAll(/<li([^>]*)>(.*?)<\/li>/g)];
  ok('four options, in order', lis.length === 4 && lis.map(m => m[2].slice(3, 4)).join('') === 'ABCD', lis.map(m => m[2]).join(' | '));
  ok('the third, the right one, is marked ok with a check; no other is', lis.map(m => (m[1].includes('ok') ? 1 : 0) + (m[2].includes('[check:icon-sm]') ? 1 : 0)).join('') === '0020');
  const first = P.cardHtml(Object.assign({}, q, { ci: 0 }), { e, icon });
  ok('whichever place it holds', (first.match(/class="ok"/g) || []).length === 1 && /<li class="ok"><b>A&lt;s&gt;\.<\/b>/.test(first));
}

head('the card and its two ways out');
{
  ok('a dialog named Related question', card.includes('class="peek-card" role="dialog" aria-label="Related question"'));
  ok('Close is closePeek, named for a screen reader', /aria-label="Close" data-action="closePeek">\[x:icon-sm\]<\/button>/.test(card));
  ok('Go to this question is jumpTo with the question\'s id', /data-action="jumpTo" data-qid="[^"]+">Go to this question \[arrow-right:icon-sm\]<\/button>/.test(card));
  let none; try { none = P.cardHtml({ id: 'x', ch: 'C', n: 1, s: 'S', ex: 'E' }, { e, icon }); } catch (err) { none = 'threw ' + err.message; }
  ok('a question with no options still draws, with an empty list', /<ul class="peek-opts"><\/ul>/.test(none), String(none).slice(0, 80));
}

head('the page hands the card to this');
{
  const pg = blankComments(read('app/systole.html'));
  const at = pg.indexOf('function peekQuestion(id){'), body = at < 0 ? '' : pg.slice(at, pg.indexOf('\n}\n', at));
  ok('peekQuestion() hands the question, the escaper and the icons to Peek.cardHtml, once',
     body.split('wrap.innerHTML=Peek.cardHtml(q,{e,icon});').length === 2 && pg.split('function peekQuestion(').length === 2, body.slice(0, 60));
  ok('and keeps no markup of its own', !/peek-card|peek-opts|<li|role="dialog"/.test(body));
  const slot = pg.indexOf('@@SLOT[src:src/app/peek.js]@@');
  ok('the module is written into the page once, above peekQuestion()', slot >= 0 && pg.indexOf('@@SLOT[src:src/app/peek.js]@@', slot + 1) < 0 && slot < at);
}

head('close(): the overlay and any figure over the page, gone at once');
/* A stub document that logs what it is asked, and an env whose getters and setters log each read and write, as the
   page's PEEK_ENV reads and writes its lets. */
function world({ peek = true, fig = true, destroy = true, handler = true } = {}) {
  const log = [], lets = {};
  const peekEl = peek ? { className: 'peek-open', innerHTML: '<div class="peek-card"></div>' } : null;
  const doc = {
    getElementById: id => (log.push('find ' + id), id === 'peek' ? peekEl : null),
    body: { classList: { remove: c => log.push('unlock ' + c) } },
    removeEventListener: (t, f) => log.push('unlisten ' + t + ' ' + (f === lets.peekKeyHandler0 ? 'the handler' : 'another')),
  };
  const viewer = fig ? { isDestroying: false } : null;
  if (viewer && destroy) viewer.destroy = () => log.push('destroy marked=' + viewer.isDestroying + ' let=' + (lets.figPs === null ? 'null' : 'kept'));
  lets.figPs = viewer;
  lets.peekKeyHandler = handler ? function onEscape() {} : null;
  lets.peekKeyHandler0 = lets.peekKeyHandler;
  const env = {
    get figPs() { log.push('read figPs'); return lets.figPs; }, set figPs(v) { log.push('write figPs ' + v); lets.figPs = v; },
    get peekKeyHandler() { log.push('read peekKeyHandler'); return lets.peekKeyHandler; }, set peekKeyHandler(v) { log.push('write peekKeyHandler ' + v); lets.peekKeyHandler = v; },
    syncHomeMotion: () => log.push('syncHomeMotion'),
    doc,
  };
  return { log, lets, env, peekEl, viewer };
}
const run = w => { try { P.close(w.env); return 'ok'; } catch (err) { return 'THREW ' + err.message; } };
{
  const w = world();
  const got = run(w), L = w.log, at = t => L.indexOf(t);
  ok('#peek is emptied: no class, no card', got === 'ok' && w.peekEl.className === '' && w.peekEl.innerHTML === '', got + ' ' + JSON.stringify(w.peekEl));
  ok('and the body unlocked', L.includes('unlock peek-locked'), JSON.stringify(L));
  ok('an open figure is destroyed at once, marked isDestroying first, after the page has let it go',
     w.viewer.isDestroying === true && JSON.stringify(L.filter(l => l.startsWith('destroy'))) === '["destroy marked=true let=null"]'
     && at('write figPs null') < at('destroy marked=true let=null') && w.lets.figPs === null, JSON.stringify(L));
  ok('the Escape listener is removed, the very handler the page keeps, and the page lets it go',
     L.includes('unlisten keydown the handler') && at('unlisten keydown the handler') < at('write peekKeyHandler null') && w.lets.peekKeyHandler === null, JSON.stringify(L));
  ok('then, last, Home\'s motion is synced', L[L.length - 1] === 'syncHomeMotion' && L.filter(l => l === 'syncHomeMotion').length === 1 && at('write peekKeyHandler null') < at('syncHomeMotion'), JSON.stringify(L));

  const w2 = world({ fig: false, handler: false });
  const got2 = run(w2);
  ok('with nothing open: no figure, no listener touched, nothing written, and the motion is still synced',
     got2 === 'ok' && !w2.log.some(l => /^(write|unlisten|destroy)/.test(l)) && w2.log[w2.log.length - 1] === 'syncHomeMotion', got2 + ' ' + JSON.stringify(w2.log));
  const w3 = world({ destroy: false });
  const got3 = run(w3);
  ok('a viewer with no destroy() is still let go, and not marked', got3 === 'ok' && w3.lets.figPs === null && w3.viewer.isDestroying === false, got3 + ' ' + JSON.stringify(w3.log));
  const w4 = world({ peek: false });
  const got4 = run(w4);
  ok('a page with no #peek is no error: the body is still unlocked and the rest still done',
     got4 === 'ok' && w4.log.includes('unlock peek-locked') && w4.lets.figPs === null && w4.lets.peekKeyHandler === null && w4.log[w4.log.length - 1] === 'syncHomeMotion', got4 + ' ' + JSON.stringify(w4.log));
}

head('the page closes through this');
{
  const pg = blankComments(read('app/systole.html')), n = t => pg.split(t).length - 1;
  const LINE = 'function closePeek(){ Peek.close(PEEK_ENV); }';
  ok('closePeek() is one line into Peek.close, handed PEEK_ENV, defined once', n(LINE) === 1 && n('function closePeek(') === 1, n(LINE) + ' of that line');
  const GONE = ["document.body.classList.remove('peek-locked')", 'v.isDestroying=true', "document.removeEventListener('keydown',peekKeyHandler)"];
  ok('and its body is no longer in the page', GONE.every(t => n(t) === 0), GONE.map(t => n(t)).join(' '));
  const ENV = "const PEEK_ENV={get figPs(){ return figPs; },set figPs(v){ figPs=v; },get peekKeyHandler(){ return peekKeyHandler; },set peekKeyHandler(v){ peekKeyHandler=v; },\n  syncHomeMotion:()=>syncHomeMotion(),doc:document};";
  ok('PEEK_ENV lends figPs and peekKeyHandler by getter and setter, syncHomeMotion into the page\'s own, and the document; nothing else',
     n(ENV) === 1 && n('const PEEK_ENV=') === 1, n(ENV) + ' of that env');
  ok('and both lets stay the page\'s, declared once each', n('let figPs=null;') === 1 && n('let peekKeyHandler=null;') === 1, n('let figPs=null;') + ' ' + n('let peekKeyHandler=null;'));
  /* The env the page hands over is the one close() is run on here: its keys, run against two lets of the page's names. */
  const envCtx = { figPs: { destroy() { envCtx.destroyed = this.isDestroying; } }, peekKeyHandler: 'H', syncHomeMotion() { envCtx.synced = (envCtx.synced || 0) + 1; },
    document: { getElementById: () => null, body: { classList: { remove() {} } }, removeEventListener: (t, f) => { envCtx.removed = t + ' ' + f; } }, Peek: P };
  vm.createContext(envCtx);
  const ran = (() => { try { return vm.runInContext('var figPs=this.figPs, peekKeyHandler=this.peekKeyHandler;' + (pg.match(/const PEEK_ENV=\{[\s\S]*?doc:document\};/) || ['throw new Error("no PEEK_ENV")'])[0] + '\n' + LINE + '\nclosePeek(); [figPs, peekKeyHandler]', envCtx); } catch (err) { return 'THREW ' + err.message; } })();
  ok('and the page\'s own line and env, run, let go of both lets and sync the motion once', Array.isArray(ran) && ran[0] === null && ran[1] === null && envCtx.destroyed === true && envCtx.removed === 'keydown H' && envCtx.synced === 1,
     JSON.stringify(ran) + ' ' + JSON.stringify({ d: envCtx.destroyed, r: envCtx.removed, s: envCtx.synced }));
}

summarised = true;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
