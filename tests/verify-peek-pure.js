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
 *   - not shown, the card says nothing of the answer; Show answer (peekReveal) draws it with it, and a question tried before
 *     opens with it;
 *   - the right option, and only it, is marked, whichever place it holds;
 *   - the card is a dialog named "Question from your bank", with Close (closePeek) and Go to this question (jumpTo with the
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
const commentary = t => ctx.TextKit.commentary(t), KIT = { e, icon, commentary, shown: true };
const card = P.cardHtml(q, KIT);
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
  const first = P.cardHtml(Object.assign({}, q, { ci: 0 }), KIT);
  ok('whichever place it holds', (first.match(/class="ok"/g) || []).length === 1 && /<li class="ok"><b>A&lt;s&gt;\.<\/b>/.test(first));
}

head('a question not tried yet keeps its answer until asked');
{
  const shut = P.cardHtml(q, Object.assign({}, KIT, { shown: false }));
  ok('its options are there and none is marked, and its explanation is not in the card', (shut.match(/<li>/g) || []).length === 4 && !/class="ok"|check|peek-ex|Because/.test(shut), shut.slice(-260));
  ok('it offers Show answer, for this question; the card that shows it does not', /data-action="peekReveal" data-qid="q&quot;1&lt;i&gt;">Show answer<\/button>/.test(shut) && !card.includes('peekReveal'));
}

head('the card and its two ways out');
{
  ok('a dialog named Question from your bank, since Results opens it too', card.includes('class="peek-card" role="dialog" aria-label="Question from your bank" aria-modal="true"'));
  ok('Close is closePeek, named for a screen reader', /aria-label="Close" data-action="closePeek">\[x:icon-sm\]<\/button>/.test(card));
  ok('Go to this question is jumpTo with the question\'s id', /data-action="jumpTo" data-qid="[^"]+">Go to this question \[arrow-right:icon-sm\]<\/button>/.test(card));
  let none; try { none = P.cardHtml({ id: 'x', ch: 'C', n: 1, s: 'S', ex: 'E' }, KIT); } catch (err) { none = 'threw ' + err.message; }
  ok('a question with no options still draws, with an empty list', /<ul class="peek-opts"><\/ul>/.test(none), String(none).slice(0, 80));
}

head('the page hands the card to this');
{
  const pg = blankComments(read('app/systole.html'));
  /* Since E1 part 7k, opening the card is Peek.open, and the page keeps peekQuestion() as one line over PEEK_ENV. */
  const at = pg.indexOf('function peekQuestion(id){'), body = at < 0 ? '' : pg.slice(at, pg.indexOf('\n', at));
  const mod = blankComments(read('src/app/peek.js'));
  ok('peekQuestion() is one line into Peek.open over PEEK_ENV, which hands the question, the escaper and the icons to cardHtml, once',
     body === 'function peekQuestion(id){ Peek.open(id,PEEK_ENV); }' && pg.split('function peekQuestion(').length === 2
     && mod.split('wrap.innerHTML=cardHtml(q,{e:env.e,icon:env.icon,commentary:env.commentary,shown:env.seen(id)});').length === 2 && pg.split('Peek.cardHtml(').length === 1, body.slice(0, 60));
  ok('and keeps no markup of its own', !/peek-card|peek-opts|<li|role="dialog"/.test(body) && !pg.includes("wrap.className='peek-open'"));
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
  ok('PEEK_ENV\'s keys are each a function or a getter and setter, and name the document, the two lets, Home\'s motion, and since E1 part 7k the bank, closePeek, e and icon, and what draws the commentary and says whether a question was tried',
     parts.length > 0 && bad.length === 0 && J(names) === J(['ALL_Q', 'closePeek', 'commentary', 'doc', 'e', 'figPs', 'icon', 'peekKeyHandler', 'seen', 'syncHomeMotion']) && /syncHomeMotion:\(\)=>syncHomeMotion\(\)/.test(envText)
     && parts.includes('ALL_Q:()=>ALL_Q') && parts.includes('closePeek:()=>closePeek()') && parts.includes('e:s=>e(s)') && parts.includes('icon:(name,cls)=>icon(name,cls)') && parts.includes('commentary:t=>commentary(t)') && parts.includes('seen:id=>mockSeen(id)') && n('const mockSeen=id=>MockExam.seen(S,id);') === 1, bad.join(' | ') || J(names));
  ok('Show answer is the page\'s peekReveal(), one line into Peek.reveal, in ACTIONS once', n('function peekReveal(id){ Peek.reveal(id,PEEK_ENV); }') === 1 && n('peekReveal:el=>peekReveal(el.dataset.qid),') === 1);
  ok('figPs and peekKeyHandler are still the page\'s lets', n('let figPs=null;') === 1 && n('let peekKeyHandler=null;') === 1);
}

head('open(): the card shown over the page (moved from the page in E1, part 7k)');
{
  const world = (o = {}) => {
    const log = [], book = { peekKeyHandler: null };
    const made = [];
    const existing = o.existing ? { id: 'peek', className: '', innerHTML: '' } : null;
    const doc = { getElementById: id => (id === 'peek' ? existing || made[0] || null : null), createElement: t => { const d = { tag: t, className: '', innerHTML: '' }; made.push(d); return d; },
      body: { appendChild: d => log.push('append ' + d.id) }, addEventListener: (t, f) => log.push('listen ' + t + (f === book.peekKeyHandler ? ' the handler' : ' another')) };
    const bank = [{ id: 'a', ch: 'C', n: 1, s: 'S', o: [{ l: 'A', t: 't' }], ci: 0, ex: 'E' }];
    const env = { doc: () => doc, ALL_Q: () => bank, closePeek: () => log.push('closePeek'), e, icon, commentary, seen: id => (o.seen || []).includes(id),
      get peekKeyHandler() { return book.peekKeyHandler; }, set peekKeyHandler(v) { book.peekKeyHandler = v; } };
    return { log, book, made, existing, env, bank, doc };
  };
  { const w = world(); P.open('zz', w.env);
    ok('an id the bank does not have opens nothing, and closes nothing', w.log.length === 0 && w.made.length === 0, J(w.log)); }
  { const w = world(); P.open('a', w.env); const wrap = w.made[0];
    ok('what was open is closed first, then a #peek made once on the body and opened', w.log[0] === 'closePeek' && w.log[1] === 'append peek' && w.made.length === 1 && wrap.id === 'peek' && wrap.className === 'peek-open', J(w.log));
    ok('holding the card for that question, its answer kept back', wrap.innerHTML === P.cardHtml(w.bank[0], Object.assign({}, KIT, { shown: false })) && !wrap.innerHTML.includes('class="ok"'));
    ok('Escape is listened for on the document, by the handler kept in the page\'s peekKeyHandler', typeof w.book.peekKeyHandler === 'function' && w.log[2] === 'listen keydown the handler', J(w.log));
    let prevented = 0; w.book.peekKeyHandler({ key: 'Enter', preventDefault: () => prevented++ }); const quiet = w.log.length; w.book.peekKeyHandler({ key: 'Escape', preventDefault: () => prevented++ });
    ok('which closes the card on Escape only', quiet === 3 && w.log.length === 4 && w.log[3] === 'closePeek' && prevented === 1, J(w.log));
    wrap.onclick({ target: {} }); const inside = w.log.length; wrap.onclick({ target: wrap });
    ok('and a tap on the backdrop closes it, a tap on the card does not', inside === 4 && w.log.length === 5 && w.log[4] === 'closePeek', J(w.log)); }
  { const w = world({ seen: ['a'] }); P.open('a', w.env);
    ok('a question tried before opens with its answer', w.made[0].innerHTML === P.cardHtml(w.bank[0], KIT) && w.made[0].innerHTML.includes('class="ok"')); }
  { const w = world({ existing: true }); P.open('a', w.env);
    const did = [], part = n => ({ focus: () => did.push('focus ' + n), scrollIntoView: () => did.push('show ' + n) });
    w.existing.querySelector = s => part(s); P.reveal('a', w.env);
    ok('Show answer draws the same card with its answer, the keyboard on the explanation and the right option in view', w.existing.innerHTML === P.cardHtml(w.bank[0], KIT) && J(did) === J(['focus .peek-ex', 'show .peek-opts .ok']) && w.log.filter(x => x === 'closePeek').length === 1, J(did)); }
  { /* The keyboard: on the card's Close as it opens, and back on what opened it when it is closed from inside, not when the
       keyboard has gone elsewhere. */
    const w = world({ existing: true }), went = [], opener = { isConnected: true, focus: () => { went.push('opener'); w.doc.activeElement = opener; } }, shut = { focus: () => { went.push('close'); w.doc.activeElement = shut; } };
    w.doc.activeElement = opener; w.doc.body.classList = { remove() {} }; w.doc.removeEventListener = () => {}; w.env.syncHomeMotion = () => {}; w.existing.contains = x => x === shut; w.existing.querySelector = s => (s === '[data-action="closePeek"]' ? shut : null);
    P.open('a', w.env); P.close(w.env); const first = went.join(' ');
    P.open('a', w.env); w.doc.activeElement = { elsewhere: true }; P.close(w.env);
    ok('the keyboard goes to its Close, and back to what opened it when it is closed from inside', first === 'close opener' && went.join(' ') === 'close opener close', went.join(' ')); }
  { const w = world({ existing: true }); P.open('a', w.env);
    ok('an existing #peek is used, not another made', w.made.length === 0 && w.existing.className === 'peek-open' && !w.log.includes('append peek'), J(w.log)); }
}

summarised = true;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
