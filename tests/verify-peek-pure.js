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
 *     module is written into the page once, above it.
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

summarised = true;
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
