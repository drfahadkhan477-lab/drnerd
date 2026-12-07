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
 *   - close() (the page's closePeek, E1 part 4b) on a stub document: the card emptied and the body unlocked; an open
 *     figure taken down at once, marked as being destroyed, with figPs cleared before destroy() runs; the Escape
 *     listener removed and cleared; Home's motion asked last; no card, no figure and a figure with no destroy() are
 *     no error; and the page's closePeek() one line into it, with PEEK_ENV's keys each a function or an accessor.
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
const J = JSON.stringify;
const r = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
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

head('close(): the card put away, and an open figure with it');
/* A stub page: #peek, a body whose class list records, a document that logs its listeners, and PEEK_ENV's shape. */
function closeWorld({ card = true, viewer = 'live', handler = true } = {}) {
  const log = [], book = {};
  const cls = new Set(['peek-locked', 'other']);
  const peek = card ? { className: 'peek-open', innerHTML: '<div class="peek-card"></div>' } : null;
  const doc = { getElementById: id => (id === 'peek' ? peek : null), body: { classList: { remove: c => { cls.delete(c); log.push('unlock:' + c); } } },
    removeEventListener: (t, f) => log.push('removeEventListener:' + t + ':' + (f === book.handler0 ? 'the handler' : 'another')) };
  if (viewer === 'live') book.figPs = { isDestroying: false, destroy() { log.push('destroy figPs=' + (book.figPs === null ? 'null' : 'set') + ' marked=' + this.isDestroying); } };
  else if (viewer === 'bare') book.figPs = { isDestroying: false };
  else book.figPs = null;
  book.peekKeyHandler = handler ? (book.handler0 = () => {}) : null;
  const viewerObj = book.figPs;
  const env = { doc: () => doc, get figPs() { return book.figPs; }, set figPs(v) { book.figPs = v; },
    get peekKeyHandler() { return book.peekKeyHandler; }, set peekKeyHandler(v) { book.peekKeyHandler = v; },
    syncHomeMotion: () => log.push('syncHomeMotion') };
  return { log, book, peek, cls, env, viewerObj };
}
{
  const w = closeWorld();
  const res = r(() => { P.close(w.env); return 'returned'; });
  ok('the card is emptied and the body unlocked', res === 'returned' && w.peek.className === '' && w.peek.innerHTML === '' && !w.cls.has('peek-locked') && w.cls.has('other'), J(w.log));
  ok('an open figure is taken down at once, marked as being destroyed, with figPs already cleared',
     J(w.log.filter(x => x.startsWith('destroy'))) === J(['destroy figPs=null marked=true']) && w.book.figPs === null, J(w.log));
  ok('the Escape listener the card added is removed, and cleared', w.log.includes('removeEventListener:keydown:the handler') && w.book.peekKeyHandler === null, J(w.log));
  ok('and Home\'s motion is asked last, once', w.log.filter(x => x === 'syncHomeMotion').length === 1 && w.log[w.log.length - 1] === 'syncHomeMotion', J(w.log));
}
{
  const none = closeWorld({ card: false, viewer: null, handler: false });
  const res = r(() => { P.close(none.env); return 'returned'; });
  ok('with no card, no figure and no listener it is no error, and still asks Home\'s motion', res === 'returned'
     && J(none.log) === J(['unlock:peek-locked', 'syncHomeMotion']), res + ' ' + J(none.log));
  const bare = closeWorld({ viewer: 'bare' });
  const res2 = r(() => { P.close(bare.env); return 'returned'; });
  ok('a figure with no destroy() is let go, not an error', res2 === 'returned' && bare.book.figPs === null && bare.viewerObj.isDestroying === false, res2);
}
{
  const pg = blankComments(read('app/systole.html'));
  const n = t => pg.split(t).length - 1;
  ok('the page\'s closePeek() is one line into Peek.close, and its body is gone',
     n('function closePeek(){ Peek.close(PEEK_ENV); }') === 1 && n('function closePeek(') === 1 && n('v.isDestroying=true') === 0 && n("classList.remove('peek-locked')") === 0);
  const envText = (pg.match(/const PEEK_ENV=\{([\s\S]*?)\};\n/) || [])[1] || '';
  const parts = []; { let d = 0, cur = ''; for (const ch of envText) { if ('({['.includes(ch)) d++; if (')}]'.includes(ch)) d--; if (ch === ',' && d === 0) { parts.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) parts.push(cur.trim()); }
  const bad = parts.filter(p => !/^(get|set) \w+\(\w*\)\{/.test(p) && !/^\w+:(\(\w*(,\w+)*\)|\w+)=>/.test(p));
  const names = [...new Set(parts.map(p => (p.match(/^(?:(?:get|set) )?(\w+)/) || [])[1]))].sort();
  ok('PEEK_ENV\'s keys are each a function or a getter and setter, and name the document, the two lets and Home\'s motion',
     parts.length > 0 && bad.length === 0 && J(names) === J(['doc', 'figPs', 'peekKeyHandler', 'syncHomeMotion']) && /syncHomeMotion:\(\)=>syncHomeMotion\(\)/.test(envText), bad.join(' | ') || J(names));
  ok('figPs and peekKeyHandler are still the page\'s lets', n('let figPs=null;') === 1 && n('let peekKeyHandler=null;') === 1);
}

summarised = true;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
