#!/usr/bin/env node
/*
 * The page's small text helpers — src/core/textkit.js.
 *
 *   node tests/verify-textkit-pure.js
 *
 * Pure Node, over invented strings. Each expected value is written out here from the rule it checks.
 *
 * What is measured, rather than assumed:
 *   - esc turns each of & < > " ' into its entity, & first so nothing is escaped twice, gives nothing for null and
 *     undefined, and writes numbers, zero and false as text;
 *   - icon writes the sprite's svg, hidden from a screen reader, with a class added only when given; chIcon takes a
 *     chapter's icon from the table it is handed, and the pin for a chapter the table does not have;
 *   - clip leaves a string that fits as it is, cuts one that does not at the last whole word with an ellipsis, cuts a
 *     word longer than n where it stands, and treats a missing value as empty;
 *   - semText gives the -ink step for var(--green), var(--red) and var(--amber) only;
 *   - hasPeers is true only when every option has a number p, and false for no question or no options;
 *   - commentary draws a paragraph for each line, and a table for lines running set in columns by tabs and for nothing else,
 *     its first row the heads unless it holds values, and escapes every word;
 *   - shuffle returns a new array holding the same items, leaves its input as it was, and follows the rand it is
 *     given (Fisher–Yates from the end);
 *   - greeting changes at 5, 12, 17 and 22;
 *   - the page's nine names are the calls into this, and the module is written into the page above them.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
const K = require('../src/core/textkit.js').TextKit;
const J = JSON.stringify;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const safely = fn => { try { return fn(); } catch (e) { return 'THREW ' + e.message; } };
process.on('exit', () => { if (passed + failed === 0) { console.log('no checks ran'); process.exitCode = 1; } });

head('esc: a value made safe to put into HTML');
{
  const s = safely(() => K.esc(`<a href="x">Tom & Jerry's</a>`));
  ok('each of & < > " \' becomes its entity', s === '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;', s);
  ok('an entity already written is escaped once, not left as it was', safely(() => K.esc('&lt;')) === '&amp;lt;', safely(() => K.esc('&lt;')));
  ok('null and undefined are nothing', safely(() => K.esc(null)) === '' && safely(() => K.esc(undefined)) === '');
  ok('a number, zero and false are written as text', safely(() => K.esc(42)) === '42' && safely(() => K.esc(0)) === '0' && safely(() => K.esc(false)) === 'false');
}

head('icon and chIcon: the page\'s line icons');
{
  ok('an icon is an svg using the sprite\'s symbol, hidden from a screen reader', safely(() => K.icon('zap')) === '<svg class="icon" aria-hidden="true"><use href="#i-zap"></use></svg>', safely(() => K.icon('zap')));
  ok('a class given is added to its class, and none is added when none is given', safely(() => K.icon('zap', 'icon-sm')) === '<svg class="icon icon-sm" aria-hidden="true"><use href="#i-zap"></use></svg>'
     && safely(() => K.icon('zap', '')) === safely(() => K.icon('zap')));
  const table = { Arrhythmias: 'zap' };
  ok('a chapter\'s icon is the one its table names', safely(() => K.chIcon(table, 'Arrhythmias', 'x')) === safely(() => K.icon('zap', 'x')));
  ok('and a chapter the table does not have is the pin', safely(() => K.chIcon(table, 'Unknown')) === safely(() => K.icon('pin')), safely(() => K.chIcon(table, 'Unknown')));
}

head('clip: a string cut to a length at a word');
{
  ok('a string that fits is left as it is', safely(() => K.clip('short words', 20)) === 'short words');
  ok('exactly n characters fits', safely(() => K.clip('abcde', 5)) === 'abcde');
  const c = safely(() => K.clip('the quick brown fox', 12));
  ok('a longer one is cut at its last whole word, with an ellipsis', c === 'the quick…', c);
  ok('a word longer than n is cut where it stands', safely(() => K.clip('abcdefghij', 4)) === 'abcd…', safely(() => K.clip('abcdefghij', 4)));
  ok('a missing value is empty', safely(() => K.clip(null, 5)) === '' && safely(() => K.clip(undefined, 5)) === '');
}

head('semText: the text colour for a semantic fill');
{
  ok('green, red and amber become their -ink step', ['green', 'red', 'amber'].every(c => safely(() => K.semText(`var(--${c})`)) === `var(--${c}-ink)`));
  ok('any other value is returned as it came', safely(() => K.semText('var(--teal)')) === 'var(--teal)' && safely(() => K.semText('#123')) === '#123'
     && safely(() => K.semText('var(--green)x')) === 'var(--green)x');
}

head('hasPeers: whether a question carries the candidates\' shares');
{
  ok('every option with a number p', safely(() => K.hasPeers({ o: [{ p: 10 }, { p: 0 }] })) === true);
  ok('one option without it is none', safely(() => K.hasPeers({ o: [{ p: 10 }, { t: 'b' }] })) === false);
  ok('a p that is not a number is none', safely(() => K.hasPeers({ o: [{ p: '10' }] })) === false);
  ok('no question, or no options, is none', safely(() => K.hasPeers(null)) === false && safely(() => K.hasPeers({})) === false && safely(() => K.hasPeers({ o: [null] })) === false);
}

head('answer metadata from older question banks');
{
  const legacy = { ci: 1, o: [{ l: '', p: 0 }, { l: ' ', p: 0 }] };
  const measured = { ci: 0, o: [{ l: 'A', p: 100 }, { l: 'B', p: 0 }] };
  safely(() => K.repairAnswerMetadata([legacy, measured]));
  ok('blank answer letters regain their positions without changing the answer key',
     legacy.o.map(o => o.l).join('') === 'AB' && legacy.ci === 1);
  ok('an all-zero placeholder distribution is dropped and a genuine zero is preserved',
     legacy.o.every(o => !('p' in o)) && !K.hasPeers(legacy) && K.hasPeers(measured) && measured.o[1].p === 0);
}

head('shuffle: a shuffled copy, by the rand it is given');
{
  const a = [1, 2, 3, 4];
  const zero = safely(() => K.shuffle(a, () => 0));
  /* rand() = 0 picks j = 0 at each step from the end: [1,2,3,4] → swap(3,0) [4,2,3,1] → swap(2,0) [3,2,4,1] → swap(1,0) [2,3,4,1]. */
  ok('Fisher–Yates from the end, j = floor(rand × (i + 1))', same(zero, [2, 3, 4, 1]), JSON.stringify(zero));
  const high = safely(() => K.shuffle(a, () => 0.999));
  ok('a rand just under 1 leaves each in place', same(high, [1, 2, 3, 4]), JSON.stringify(high));
  ok('a new array, and the one given is untouched', Array.isArray(zero) && zero !== a && same(a, [1, 2, 3, 4]));
  const r = safely(() => K.shuffle([5, 6, 7, 8, 9], Math.random));
  ok('the same items come back', Array.isArray(r) && same(r.slice().sort(), [5, 6, 7, 8, 9]), JSON.stringify(r));
}

head('greeting: the home screen\'s greeting for an hour');
{
  const at = h => safely(() => K.greeting(h));
  ok('before five, the midnight oil', at(0) === 'Burning the midnight oil' && at(4) === 'Burning the midnight oil');
  ok('five to noon, morning', at(5) === 'Good morning' && at(11) === 'Good morning');
  ok('noon to five, afternoon', at(12) === 'Good afternoon' && at(16) === 'Good afternoon');
  ok('five to ten, evening', at(17) === 'Good evening' && at(21) === 'Good evening');
  ok('from ten, a late session', at(22) === 'Late session' && at(23) === 'Late session');
}

head('commentary: a question\'s plain-text commentary, its tables as tables');
{
  const C = t => String(safely(() => K.commentary(t)));
  const rowsOf = h => [...h.matchAll(/<tr>(.*?)<\/tr>/g)].map(m => [...m[1].matchAll(/<(th|td)[^>]*>(.*?)<\/\1>/g)].map(x => x[1] + ':' + x[2]));
  ok('a paragraph for each line that has words, none for a blank one', C('one\n\ntwo\nthree\n') === '<p>one</p><p>two</p><p>three</p>', C('one\n\ntwo\nthree\n'));
  const t = C('Before it.\nMeasure\tBefore\tAfter\nLVEF\t35 ± 5\t48\nBNP\t4,850\nAfter it.');
  ok('lines set in columns by tabs are one table, between the paragraphs around it', /^<p>Before it\.<\/p><div class="tw"[^>]*><table>.*<\/table><\/div><p>After it\.<\/p>$/.test(t) && t.split('<table>').length === 2, t);
  ok('its first row the heads, and a short row filled out, so every value stays under its own head', J(rowsOf(t)) === J([['th:Measure', 'th:Before', 'th:After'], ['td:LVEF', 'td:35 ± 5', 'td:48'], ['td:BNP', 'td:4,850', 'td:']]), J(rowsOf(t)));
  ok('a first row that holds values is a row, not heads', J(rowsOf(C('LVEF\t35\nBNP\t≤ 10'))) === J([['td:LVEF', 'td:35'], ['td:BNP', 'td:≤ 10']]), J(rowsOf(C('LVEF\t35\nBNP\t≤ 10'))));
  ok('an empty corner head is named for a screen reader', C('\tDrug\tDose\nA\tB\t5').includes('<th scope="col"><span class="sr-only">Column 1</span></th><th scope="col">Drug</th><th scope="col">Dose</th>'), C('\tDrug\tDose\nA\tB\t5'));
  ok('one line with a tab, or lines only indented by one, are text', C('a\tb') === '<p>a b</p>' && C('\tone\n\ttwo') === '<p>one</p><p>two</p>', C('a\tb') + C('\tone\n\ttwo'));
  ok('a blank line ends a table', C('A\tB\nc\td\n\nE\tF\ng\th').split('<table>').length === 3);
  ok('the frame takes the keyboard, since it scrolls', t.includes('<div class="tw" role="group" aria-label="Table" tabindex="0">'));
  ok('every word is escaped, in a paragraph, a head and a cell', C('<i>\n<b>\t"h"\n<u>\t&') === '<p>&lt;i&gt;</p><div class="tw" role="group" aria-label="Table" tabindex="0"><table><thead><tr><th scope="col">&lt;b&gt;</th><th scope="col">&quot;h&quot;</th></tr></thead><tbody><tr><td>&lt;u&gt;</td><td>&amp;</td></tr></tbody></table></div>', C('<i>\n<b>\t"h"\n<u>\t&'));
  ok('no commentary is nothing', C(null) === '' && C(undefined) === '' && C('') === '');
}

head('the page hands its nine names to this');
{
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const once = text => page.split(text).length - 1 === 1;
  const lines = ['function icon(name, cls){ return TextKit.icon(name,cls); }', 'function chIcon(ch,cls){ return TextKit.chIcon(CH_ICONS,ch,cls); }', 'const e=s=>TextKit.esc(s);', 'function clip(s,n){ return TextKit.clip(s,n); }', 'function semText(v){ return TextKit.semText(v); }',
    'const hasPeers=q=>TextKit.hasPeers(q);', 'const commentary=t=>TextKit.commentary(t);', 'function shuf(a){ return TextKit.shuffle(a,Math.random); }', 'function greet(){ return HomeScreen.greet(HOME_ENV); }'];
  const defs = ['function icon(', 'function chIcon(', 'const e=', 'function clip(', 'function semText(', 'const hasPeers=', 'const commentary=', 'function shuf(', 'function greet('];
  const missing = lines.filter((l, i) => !once(l) || !once(defs[i]));
  ok('each old name is one line handing over what it was given, the clock and Math.random its own, and is defined once', missing.length === 0, missing.join(' | ') || 'all nine');
  /* greet() is the Home screen's own since E1 part 5d: one line into HomeScreen, whose env hands it the clock's hour and
     this module's greeting (verify-homescreen-pure holds HOME_ENV). */
  ok('greet() reaches TextKit.greeting through HOME_ENV, over the clock\'s hour', once('hour:()=>new Date().getHours(),') && once('greeting:h=>TextKit.greeting(h),'), 'HOME_ENV');
  const slot = page.indexOf('@@SLOT[src:src/core/textkit.js]@@');
  ok('and the module is written into the page once, above all nine', slot >= 0 && page.indexOf('@@SLOT[src:src/core/textkit.js]@@', slot + 1) < 0
     && defs.every(d => page.indexOf(d) > slot), slot < 0 ? 'no slot' : 'slot at ' + slot);
}

head('a screen\'s heading, moved from the page (roadmap E1, the readers)');
{
  const val = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  ok('a screen with a title and no h1 of its own gets the title as a hidden h1 first, escaped', val(() => K.withScreenTitle('<div>x</div>', 'Quiz <b>')) === '<h1 class="sr-only">Quiz &lt;b&gt;</h1><div>x</div>');
  const same = [['<h1>own</h1>', 'Quiz'], ['<H1 class="a">x</H1>', 'Quiz'], ['<div>x</div>', undefined], ['', 'Quiz'], [null, 'Quiz']].map(([h, t]) => JSON.stringify(val(() => K.withScreenTitle(h, t))) === JSON.stringify(h)).join(' ');
  ok('one with an h1 of its own (any case), no title, or no markup is left as it is', same === 'true true true true true', same);
  ok('an element that only begins with h1 is not an h1', val(() => K.withScreenTitle('<h1x>no</h1x>', 'Quiz')) === '<h1 class="sr-only">Quiz</h1><h1x>no</h1x>');
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const LINE = 'function withScreenTitle(html){ return TextKit.withScreenTitle(html,SCREEN_TITLES[S.screen]); }';
  ok('the page keeps withScreenTitle() as one line handing over the screen\'s title, defined once, and no copy',
     page.split(LINE).length === 2 && page.split('function withScreenTitle(').length === 2 && !page.includes('<h1 class="sr-only">'), String(page.split(LINE).length - 1));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
