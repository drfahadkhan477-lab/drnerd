#!/usr/bin/env node
/*
 * The topic search's screen — src/app/search.js.
 *
 *   node tests/verify-search-pure.js
 *
 * Pure Node, over invented questions. The module is given the search's state, the page's, two tables of the
 * bank's chapters and a kit, and returns markup; nothing in the first six parts has a page. The kit it is
 * handed there is stand-ins that say what they were asked (e('x') is "E(x)", clip('x', 9) is "CLIP(x,9)"),
 * so what the screen is expected to say is worked out here and never read back from the module. hl() and
 * snippet() are held with the page's own e() and clip(), because what they do is what they make of text.
 *
 * Not asserted: what hl() does with the letters after a word typed. It finds a word with up to four more
 * letters and then writes the word typed alone, so "valve" shows "aortic valves" as "aortic valve". That is
 * as it was before the screen moved, and is not written into a check here.
 *
 * What is measured, rather than assumed:
 *   - hl(): the text escaped first, words of three letters or more marked where they start a word, in any
 *     case, and nothing typed that a pattern would read as more than letters;
 *   - snippet(): the start of the question with no word in it, else about 70 letters before the first
 *     word found, in the stem or the commentary, cut at a word;
 *   - before anything is typed: the topics, the one typed marked, and the hint with the bank's numbers;
 *   - once something is typed: the count, the chapter, nothing matched, and a row for each match;
 *   - the chapter choice, Quiz these N, Clear, and every action on the screen, with no inline handler;
 *   - that it reads three names of the search, two of the page's state and seven of the kit, and
 *     changes nothing it is given;
 *   - the page's one line: what it hands over is what the module asks for, each action is in the page's table for
 *     its event and calls the page's function, and that line over the page's own helpers draws a search the suite
 *     makes, marks what was typed, and, tapped, typed in and chosen from through the real src/core/actions.js,
 *     calls each function with what its control carries;
 *   - the wiring that moved from the page (docs/ROADMAP.md, E1), over an env that writes down what it is asked and
 *     timers run by hand: the search itself, what is typed and its 160 ms timer, the caret kept, a topic, a chapter,
 *     the way in and the quiz; the ten names it asks of the env, and the page's six one-line names over that env.
 *     Not measured here: that the old bodies and these behave alike on every input. That was replayed when they
 *     moved, outside this suite, and the browser suites that open, type in and quiz from the search hold it since.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const M = require('../src/app/search.js').SearchScreen;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + String(detail).replace(/\s+/g, ' ') : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const run = f => { try { return String(f()); } catch (err) { return 'THREW ' + err.message; } };

/* The page's own helpers, read out of the page with its comments blanked, for hl() and snippet() and for
   the last part. */
const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
const page = blankComments(raw);
const count = text => page.split(text).length - 1;
const whole = (from, to) => { const a = page.indexOf(from); if (a < 0 || page.indexOf(from, a + 1) >= 0) return '\nthrow new Error("not in the page once: ' + from.replace(/["\\]/g, '') + '");\n'; const b = page.indexOf(to, a); return raw.slice(a, b + to.length); };
const helpers = [fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'textkit.js'), 'utf8'), whole('function icon(name, cls){', '\n'), whole('const e=s=>', '\n'), whole('function clip(s,n){', '\n'), whole('function chIcon(ch,cls){', '\n'), whole('const THEME_ENV={', '};\n'), fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'page.js'), 'utf8')].join('\n');
const real = {}; real.window = real; real.themeIsDark = () => false; vm.createContext(real);
try { vm.runInContext(helpers, real); } catch (err) { real.loadError = err.message; }
const PAGE_KIT = { e: s => vm.runInContext('e', real)(s), clip: (s, n) => vm.runInContext('clip', real)(s, n) };
const hl = (t, q) => run(() => M.hl(PAGE_KIT, t, q));
const snip = (q, w) => run(() => M.snippet(PAGE_KIT, q, w));

/* Stand-ins that say what they were asked. None writes a tag, so the words between tags can be read whole. */
const KIT = Object.freeze({ back: 'Labs',
  TOPIC_SUGGEST: Object.freeze(['aortic valve', 'long QT', 'it\'s "x"']), BANK_BY: 'ACC ', TOTAL_Q: 1200,
  chIcon: (ch, cls) => '[chapter ' + ch + ' ' + cls + ']', clip: (s, n) => 'CLIP(' + s + ',' + n + ')', e: s => 'E(' + s + ')',
  icon: (name, cls) => '[icon ' + name + (cls ? ' ' + cls : '') + ']', seen: () => true,
});
const CHAPTERS = Object.freeze(['Arrhythmias', 'Valves']);
const question = (id, over) => Object.assign({ id, ch: 'Arrhythmias', n: 12, s: 'stem of ' + id, ex: 'commentary', o: [{ t: 'wrong' }, { t: 'right answer' }], ci: 1, img: 0 }, over);
const draw = (SQ, opts) => { const o = opts || {}; return run(() => M.screenHtml(SQ, o.S || { flagged: new Set(o.flagged || []), missed: new Set(o.missed || []) }, o.chapters || CHAPTERS, o.kit || KIT)); };
const sq = (q, hits, ch) => ({ q, ch: ch || '', hits: (hits || []).map(x => ({ q: x, score: 1 })), ran: true });

/* The parts of the markup a reader sees. */
const g1 = (s, re) => (s.match(re) || [])[1];
const times = (html, text) => html.split(text).length - 1;
const rowsOf = html => html.split('<button class="hit"').slice(1).map(s => {
  s = s.slice(0, s.indexOf('</button>'));
  return { go: g1(s, /^ data-action="jumpTo" data-qid="([^"]*)"/), hue: /border-left-color|--ch|class="hit-ch" style/.test(s),
    chip: g1(s, /class="hit-ch"[^>]*>([^<]*)</), flags: [...s.matchAll(/<span class="hit-flag[^"]*">([^<]*)<\/span>/g)].map(m => m[1]), fig: g1(s, /<span class="hit-fig">([^<]*)<\/span>/),
    stem: g1(s, /<div class="hit-stem">([\s\S]*?)<\/div>/), ans: g1(s, /<div class="hit-ans">([\s\S]*?)<\/div>/) };
});
/* docs/ROADMAP.md, E2. Attribute names, read tag by tag with each value consumed whole, so text inside a value is never
   taken for a name. */
const attrsOf = tag => [...tag.replace(/^<[a-z0-9-]+/i, '').matchAll(/([^\s=>"'\/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)].map(m => m[1].toLowerCase());
const inlineOf = html => [...html.matchAll(/<[a-z][^>"']*(?:("[^"]*"|'[^']*')[^>"']*)*>/gi)].flatMap(m => attrsOf(m[0])).filter(n => /^on/.test(n));
const actionsOf = html => [...html.matchAll(/data-action="([^"]*)"/g)].map(m => m[1]);
const ACTION_NAMES = ['goHome', 'jumpTo', 'quizFromSearch', 'searchChapter', 'searchClear', 'searchGo', 'searchInput'];
const labelOf = html => g1(html, /<div class="section-label">([^<]*)<\/div>/);

head('hl(): the words typed, marked in text escaped first');
{
  ok('a word typed is marked where it stands, in the case it was written in', hl('Aortic stenosis', 'aortic') === '<mark>Aortic</mark> stenosis', hl('Aortic stenosis', 'aortic'));
  /* A word typed is found with up to four letters after it, and those letters are then dropped (below). Only a
     word typed whole is held here. */
  ok('a word that is longer than the one typed by more than four letters is not marked', hl('cardiac amyloidosis', 'amyl') === 'cardiac amyloidosis', hl('cardiac amyloidosis', 'amyl'));
  ok('every word of three letters or more is marked, every place it is', hl('QTc and QT and the qtc', 'qtc the') === '<mark>QTc</mark> and QT and <mark>the</mark> <mark>qtc</mark>', hl('QTc and QT and the qtc', 'qtc the'));
  ok('a word of fewer than three letters is not looked for', hl('QT is long', 'qt is') === 'QT is long', hl('QT is long', 'qt is'));
  ok('the text is escaped by the page\'s e() first, and only <mark> is markup', hl('<b>aortic</b> & "x"', 'aortic') === '&lt;b&gt;<mark>aortic</mark>&lt;/b&gt; &amp; &quot;x&quot;', hl('<b>aortic</b> & "x"', 'aortic'));
  ok('nothing typed, or nothing to look for, is the text escaped', hl('a < b', '') === 'a &lt; b' && hl('a < b', null) === 'a &lt; b' && hl('a < b', '!!') === 'a &lt; b', hl('a < b', ''));
  ok('what a pattern would read as more than letters is split away: nothing throws and nothing else is marked', hl('a.b.c (abc) a+b', 'a.b (abc) .*+') === 'a.b.c (<mark>abc</mark>) a+b', hl('a.b.c (abc) a+b', 'a.b (abc) .*+'));
  ok('a word is marked only where it starts a word', hl('preaortic aortic', 'aortic') === 'preaortic <mark>aortic</mark>', hl('preaortic aortic', 'aortic'));
}

head('snippet(): where in a question the word typed is');
{
  const q = { s: 'A man of sixty with exertional chest pain on climbing stairs, and a soft second heart sound at the base.', ex: 'Severe aortic stenosis is the cause; ' + 'x '.repeat(200) };
  ok('with no word typed found, it is the stem cut at 180 by the page\'s clip()', snip(q, 'zebra') === vm.runInContext('clip', real)(q.s, 180) && snip(q, '') === q.s, snip(q, 'zebra'));
  const at = snip(q, 'aortic');
  ok('found in the commentary: it starts about seventy letters before the word, with "…", and goes on to "…"', at.startsWith('…') && at.endsWith('…') && at.includes('Severe aortic stenosis') && !at.includes('A man of'), at.slice(0, 80));
  const near = snip(q, 'sixty');
  ok('found near the start: it starts at the start, with no "…" before it', near.startsWith('A man of sixty') && near.endsWith('…'), near.slice(0, 60));
  const long = snip({ s: 'w '.repeat(150) + 'target ' + 'word '.repeat(100), ex: '' }, 'target');
  ok('it is at most 230 letters of the question and its commentary, cut at a word', long.length <= 232 && long.startsWith('…w ') && long.includes(' target word') && /word…$/.test(long) && long.indexOf('target') >= 70 && long.indexOf('target') <= 72, long.length + ' ' + long.indexOf('target'));
  const far = { s: 'x '.repeat(50) + 'alpha ' + 'y '.repeat(150) + 'beta ' + 'z '.repeat(50), ex: '' };
  ok('it looks for the words typed in the order typed and takes the first of them found, wherever the others are',
     snip(far, 'beta alpha').includes('beta') && !snip(far, 'beta alpha').includes('alpha') && snip(far, 'gamma alpha beta').includes('alpha') && !snip(far, 'gamma alpha beta').includes('beta'), snip(far, 'beta alpha').slice(60, 90));
  const caps = snip({ s: 'x '.repeat(60) + 'Aortic stenosis', ex: '' }, 'AORTIC');
  ok('a word is found in any case', caps.startsWith('…') && caps.includes('Aortic stenosis'), caps.slice(-30));
}

head('before anything is typed');
{
  const html = draw(sq('', []));
  /* The stand-in e() escapes nothing, so the third topic's quotes stand as they are; the topic is read up to the end of
     the tag. Its round trip through the page's own e() is held below. */
  const chips = [...html.matchAll(/<button class="chip( hot)?" data-action="searchGo" data-topic="(.*?)">([^<]*)<\/button>/g)].map(m => [!!m[1], m[2], m[3]]);
  ok('a chip for each topic, through e(), each naming searchGo and carrying itself', J(chips) === J([[false, 'E(aortic valve)', 'E(aortic valve)'], [false, 'E(long QT)', 'E(long QT)'], [false, 'E(it\'s "x")', 'E(it\'s "x")']]), J(chips));
  ok('they are headed "Try a topic", and no count is given', labelOf(html) === 'Try a topic' && !/ match/.test(html));
  ok('the hint says what the search looks in, whose commentary through e(), and how many questions',
     html.includes('<div class="sb-hint">Searches every stem, answer option and the full E(ACC )commentary across all 1200 questions. Runs entirely offline — no API key needed.</div>'), g1(html, /<div class="sb-hint">([^<]*)</));
  ok('no row, no "Quiz these", no Clear and no "nothing matched"', !html.startsWith('THREW') && rowsOf(html).length === 0 && !html.includes('quizFromSearch') && !html.includes('sb-x') && !html.includes('sb-none'));
}

head('once something is typed');
{
  const one = draw(sq('long QT', [question('a')]));
  ok('the chip for what is typed is marked, and the topics are no longer offered', !one.includes('class="chips sug"') && times(draw({ q: 'long QT', ch: '', hits: [] }), 'chip hot') === 0, labelOf(one));
  const hot = run(() => M.screenHtml({ q: '', ch: '', hits: [] }, { flagged: new Set(), missed: new Set() }, CHAPTERS, Object.assign({}, KIT, { TOPIC_SUGGEST: [''] })));
  /* Only a topic that is nothing can be marked, since the topics are drawn only while nothing is typed: the
     page's own topics never are. This holds the comparison the markup makes, not something a reader sees. */
  ok('a chip is marked when it is exactly what is typed', times(hot, 'class="chip hot"') === 1, hot.slice(0, 60));
  ok('"1 match", "3 matches", "0 matches"', labelOf(one) === '1 match' && labelOf(draw(sq('x', [question('a'), question('b'), question('c')]))) === '3 matches' && labelOf(draw(sq('x', []))) === '0 matches', labelOf(one));
  ok('with a chapter chosen, in which, through e()', labelOf(draw(sq('x', [question('a')], 'Valves'))) === '1 match in E(Valves)', labelOf(draw(sq('x', [question('a')], 'Valves'))));
  const none = draw(sq('zz<i>', []));
  ok('with nothing found, it says nothing matched what was typed, through e(), and what to try',
     none.includes('<div class="sb-none">Nothing matched <b>E(zz<i>)</b>.<br><span>Try a broader term, or a synonym — the index matches words, not meaning.</span></div>') && !one.includes('sb-none'), g1(none, /<div class="sb-none">([\s\S]*?)<\/div>/));
}

head('a row for each match');
{
  const hits = [question('a', { s: 'stem', o: [{ t: 'one' }, { t: 'two' }, { t: 'the right one' }], ci: 2 }), question('b', { ch: 'Valves', n: 4, img: 2 }), question('c')];
  const rows = rowsOf(draw(sq('word', hits), { flagged: ['a', 'c'], missed: ['b', 'c'] }));
  ok('a row for each, in the order found, each naming jumpTo and carrying its question\'s id through e()', J(rows.map(r => r.go)) === J(['E(a)', 'E(b)', 'E(c)']), J(rows.map(r => r.go)));
  const [a, b, c] = rows.concat([{}, {}, {}]);
  ok('nothing of a row takes its chapter\'s hue, some of which are the signals\' own', !a.hue && !b.hue && rows.length === 3);
  ok('the chip names the chapter, after its icon, and the question\'s number, both through e()', a.chip === '[chapter Arrhythmias icon-sm] E(Arrhythmias) · E(12)' && b.chip === '[chapter Valves icon-sm] E(Valves) · E(4)', a.chip + ' · ' + b.chip);
  ok('"previously missed" before "flagged", each only where it is so', J([a.flags, b.flags, c.flags]) === J([['flagged'], ['previously missed'], ['previously missed', 'flagged']]), J([a.flags, b.flags, c.flags]));
  ok('a question with figures says how many, and one with none says nothing', b.fig === '[icon image icon-sm] 2' && a.fig === undefined, b.fig + ' · ' + a.fig);
  /* With the stand-ins, hl() is the page's e() over what snippet() and clip() made: the stand-in clip()
     writes CLIP(...), and the stand-in e() writes E(...), so the order is on the page. */
  ok('the stem is the snippet where the word typed is, through e(), with the word marked', a.stem === 'E(CLIP(stem,180))', a.stem);
  ok('the answer is the right option cut at 110, through e(), after a tick', a.ans === '[icon check icon-sm] E(CLIP(the right one,110))', a.ans);
  const marked = rowsOf(draw(sq('right', hits), { kit: Object.assign({}, KIT, { e: s => String(s), clip: s => s }) }))[0] || {};
  ok('and what is typed is marked in both', marked.ans === '[icon check icon-sm] the <mark>right</mark> one' && marked.stem === 'stem', marked.ans + ' · ' + marked.stem);
}

head('a question not tried yet keeps its answer');
{
  const kit = Object.assign({}, KIT, { e: s => String(s), clip: s => s, seen: id => id === 'a' });
  const ex = 'The right one is keyed because of torsades, as an invented reason.', o = [{ t: 'x' }, { t: 'the right one' }];
  const html = draw(sq('torsades', [question('a', { ex, o }), question('b', { ex, o })]), { kit });
  const [a, b] = rowsOf(html).concat([{}, {}]);
  ok('one tried before has its answer, and the commentary\'s words where the word typed is', /the right one$/.test(a.ans) && /keyed because of <mark>torsades<\/mark>/.test(a.stem), J([a.ans, a.stem]));
  ok('one not tried has neither, though the word typed is only in its commentary: its stem', b.go === 'b' && b.ans === undefined && b.stem === 'stem of b', J([b.ans, b.stem]));
  const said = h => times(h, 'answer shows here once you have tried it');
  ok('which is said once, and only where an answer is kept back', said(html) === 1 && said(draw(sq('torsades', [question('a', { ex, o })]), { kit })) === 0 && said(draw(sq('zz', []), { kit })) === 0, String(said(html)));
}

head('the controls, and every action on the screen');
{
  const html = draw(sq('word', [question('a'), question('b')], 'Valves'));
  const select = g1(html, /(<select id="sCh"[^>]*>)/);
  const opts = [...html.matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)].map(m => [m[1], !!m[2], m[3]]);
  ok('the chapter choice has a name, names searchChapter, and lists every chapter after "All chapters", through e()',
     select === '<select id="sCh" aria-label="Chapter" data-action="searchChapter">' && J(opts) === J([['', false, 'All chapters'], ['E(Arrhythmias)', false, 'E(Arrhythmias)'], ['E(Valves)', true, 'E(Valves)']]), J(opts));
  ok('with all chapters, none of them is selected', !draw(sq('word', [])).includes(' selected'));
  ok('"Quiz these N" with matches, by the quizFromSearch action', html.includes('<button class="btn btn-next sb-quiz" data-action="quizFromSearch">Quiz these 2 [icon arrow-right icon-sm]</button>') && !draw(sq('word', [])).includes('quizFromSearch'));
  ok('Clear only when something is typed, by the searchClear action', html.includes('<button class="sb-x" data-action="searchClear" aria-label="Clear">[icon x icon-sm]</button>') && !draw(sq('', [])).includes('sb-x'));
  const box = g1(html, /(<input id="sQ"[^>]*>)/) || '';
  ok('the box holds what is typed, through e(), names searchInput, and corrects nothing',
     box.includes(' type="search"') && box.includes(' value="E(word)"') && box.includes(' data-action="searchInput"') && box.includes(' autocomplete="off"') && box.includes(' autocapitalize="off"') && box.includes(' spellcheck="false"'), box);
  ok('it opens with the way back, before its heading: by the goHome action, named for the page of Home that opens', html.indexOf('<button class="btn sb-back" type="button" data-action="goHome">[icon arrow-left icon-sm] Labs</button>') > 0 && html.indexOf('sb-back') < html.indexOf('page-head'), html.slice(0, 160));
  const all = draw(sq('word', [question('a')], 'Valves')) + draw(sq('', []));
  ok('the screen, with something typed and with nothing, names seven actions and carries no inline handler',
     J([...new Set(actionsOf(all))].sort()) === J(ACTION_NAMES) && inlineOf(all).length === 0, [...new Set(actionsOf(all))].sort().join(' ') + ' · ' + (inlineOf(all).join(' ') || 'no on* attribute'));
}

head('it reads what it is given, and changes nothing');
const KIT_READS = new Set(), SQ_READS = new Set(), S_READS = new Set();
{
  const wrote = [];
  const watched = (o, into, name) => new Proxy(o, {
    get(t, k) { if (typeof k === 'string') into.add(k); return t[k]; },
    set(t, k) { wrote.push(name + ' set ' + String(k)); return true; },
    deleteProperty(t, k) { wrote.push(name + ' delete ' + String(k)); return true; },
    defineProperty(t, k) { wrote.push(name + ' define ' + String(k)); return true; },
  });
  const state = () => sq('word', [question('a', { img: 1 }), question('b')], 'Valves');
  const S = { flagged: new Set(['a']), missed: new Set(['b']), screen: 'search', mock: null };
  const html = run(() => M.screenHtml(watched(state(), SQ_READS, 'SQ'), watched(S, S_READS, 'S'), CHAPTERS, watched(Object.assign({}, KIT), KIT_READS, 'kit')));
  run(() => M.screenHtml(watched(sq('', []), SQ_READS, 'SQ'), watched(S, S_READS, 'S'), CHAPTERS, watched(Object.assign({}, KIT), KIT_READS, 'kit')));
  const names = s => [...s].sort().join(' ');
  ok('of the search it reads what is typed, the chapter and the matches, and not whether it ran', !html.startsWith('THREW') && names(SQ_READS) === 'ch hits q', names(SQ_READS));
  ok('of the page\'s state, the flagged and the missed', names(S_READS) === 'flagged missed', names(S_READS));
  ok('of the kit, nine names', names(KIT_READS) === 'BANK_BY TOPIC_SUGGEST TOTAL_Q back chIcon clip e icon seen', names(KIT_READS));
  ok('it sets, deletes and defines nothing on any of them', !html.startsWith('THREW') && wrote.length === 0, wrote.join(', ') || 'nothing');
  const deep = o => { if (o && typeof o === 'object' && !(o instanceof Set)) { Object.values(o).forEach(deep); Object.freeze(o); } return o; };
  const frozen = run(() => M.screenHtml(deep(state()), Object.freeze({ flagged: new Set(['a']), missed: new Set(['b']) }), CHAPTERS, KIT));
  const loose = draw(state(), { flagged: ['a'], missed: ['b'] });
  ok('given the search, its matches, the questions and the kit frozen, it draws the same screen', !frozen.startsWith('THREW') && frozen === loose && rowsOf(frozen).length === 2, frozen.slice(0, 80));
}

head('the page hands the module what it has, and keeps what the markup names');
{
  const SLOT = '@@SLOT[src:src/app/search.js]@@';
  const LINE = 'function buildSearch(){ return SearchScreen.screenHtml(SQ,S,CHAPTERS,{TOPIC_SUGGEST,BANK_BY,TOTAL_Q,chIcon,clip,e,icon,back:homeName(),seen:mockSeen}); }';
  ok('buildSearch() is one line: the search, the page\'s state, the chapters and the kit', count(LINE) === 1 && count('function buildSearch(') === 1, `${count(LINE)} such line(s), ${count('function buildSearch(')} declaration(s)`);
  ok('the module is written into the page once, above that line', count(SLOT) === 1 && page.indexOf(LINE) > page.indexOf(SLOT), `${count(SLOT)} slot(s)`);
  const handed = String(g1(page, /function buildSearch\(\)\{ return SearchScreen\.screenHtml\(SQ,S,CHAPTERS,\{([^}]*)\}\); \}/));
  ok('the kit is the nine names the module was seen to ask for: seven the page\'s own under their own names, back, the name of the page Home opens on, and seen, whether a question has been tried', KIT_READS.size === 9 && handed.split(',').map(x => x.split(':')[0]).sort().join(' ') === [...KIT_READS].sort().join(' ') && handed.split(',').filter(x => x.includes(':')).join() === 'back:homeName(),seen:mockSeen' && count('const mockSeen=id=>MockExam.seen(S,id);') === 1, handed);
  ok('hl() and snippet() are no longer the page\'s, and nothing in it calls them', count('function hl(') === 0 && count('function snippet(') === 0 && !/[^.\w$]hl\(/.test(page) && !/[^.\w$]snippet\(/.test(page), [count('function hl('), count('function snippet(')].join(' '));
  /* The mock block's set-up offers "All chapters" too, so the search's choice is known by its id. */
  const WORDS = ['Try a topic', 'Searches every stem', 'Try a broader term', 'Quiz these ', 'id="sCh"'];
  ok('and the screen\'s own words are no longer in the page', WORDS.every(t => count(t) === 0), WORDS.map(t => count(t)).join(' '));
  /* docs/ROADMAP.md, E2. A tap is looked up in ACTIONS, a key typed in INPUT_ACTIONS and a choice made in
     CHANGE_ACTIONS, so each action is held to the one table for its event, as the page writes it. */
  const TABLES = { ACTIONS: 'click', INPUT_ACTIONS: 'input', CHANGE_ACTIONS: 'change' };
  const tableOf = name => (page.match(new RegExp('const ' + name + '=\\{([\\s\\S]*?)\\n\\};')) || [])[1] || '';
  const ENTRY = { goHome: ['ACTIONS', 'goHome:()=>goHome(),'], searchGo: ['ACTIONS', 'searchGo:el=>searchGo(el.dataset.topic),'], searchClear: ['ACTIONS', 'searchClear:()=>searchGo(\'\'),'],
    jumpTo: ['ACTIONS', 'jumpTo:el=>jumpTo(el.dataset.qid),'], quizFromSearch: ['ACTIONS', 'quizFromSearch:()=>quizFromSearch(),'],
    searchInput: ['INPUT_ACTIONS', 'searchInput:el=>searchInput(el.value),'], searchChapter: ['CHANGE_ACTIONS', 'searchChapter:el=>searchChapter(el.value),'] };
  const keyed = (t, n) => (tableOf(t).match(new RegExp('(^|\\s)' + n + ':', 'g')) || []).length;
  ok('each of the seven actions is in the page\'s table for its event once and in no other: the taps in ACTIONS, the box in INPUT_ACTIONS, the chapter in CHANGE_ACTIONS',
     ACTION_NAMES.every(n => ENTRY[n] && Object.keys(TABLES).every(t => keyed(t, n) === (ENTRY[n][0] === t ? 1 : 0)) && tableOf(ENTRY[n][0]).split(ENTRY[n][1]).length === 2),
     ACTION_NAMES.map(n => n + ':' + Object.keys(TABLES).map(t => keyed(t, n)).join('/') + (ENTRY[n] && tableOf(ENTRY[n][0]).split(ENTRY[n][1]).length === 2 ? '' : ' (not as written)')).join(' '));
  const FUNCS = ['goHome', 'searchGo', 'jumpTo', 'quizFromSearch', 'searchInput', 'searchChapter'];
  const INSTALL = { ACTIONS: 'Actions.install(document,ACTIONS);', INPUT_ACTIONS: "Actions.install(document,INPUT_ACTIONS,'input');", CHANGE_ACTIONS: "Actions.install(document,CHANGE_ACTIONS,'change');" };
  const ACT_SLOT = page.indexOf('@@SLOT[src:src/core/actions.js]@@');
  ok('they call six functions the page declares, once each, and the page listens on the document over each table for its event, below the listener\'s module',
     FUNCS.every(n => count('function ' + n + '(') === 1) && Object.keys(TABLES).every(t => count(INSTALL[t]) === 1 && count('const ' + t + '={') === 1 && ACT_SLOT >= 0 && ACT_SLOT < page.indexOf('const ' + t + '={') && page.indexOf('const ' + t + '={') < page.indexOf(INSTALL[t])),
     FUNCS.map(n => n + ':' + count('function ' + n + '(')).join(' ') + ' · ' + Object.keys(TABLES).map(t => t + ':' + count(INSTALL[t])).join(' '));
  /* The look-ups moved with the wiring (the last part); the box is drawn as id="sQ" and looked for under that id there. */
  const MOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'search.js'), 'utf8'));
  const looks = MOD.split('doc.getElementById(\'sQ\')').length - 1;
  ok('the box the markup draws is the one the wiring looks for, by its id, after typing and on opening', looks === 3 && count('getElementById(\'sQ\')') === 0 && draw(sq('x')).includes('<input id="sQ"'), looks + ' look-up(s) in the module, ' + count('getElementById(\'sQ\')') + ' in the page');

  /* The page's own line and helpers, with this module where its slot stands, in a context that has nothing
     else. The search is made here, as runSearch() leaves it. */
  const ctx = { CH_ICONS: { Arrhythmias: 'zap' }, CHAPTERS: ['Arrhythmias', 'Valves & more'], TOPIC_SUGGEST: ['aortic valve'], BANK_BY: 'ACC ', TOTAL_Q: 3, themeIsDark: () => false,
    S: { flagged: new Set(['v1']), missed: new Set() }, SQ: { q: '', ch: '', hits: [], ran: true }, mockSeen: id => id === 'v1' };
  ctx.window = ctx; vm.createContext(ctx);
  const ask = code => { try { return vm.runInContext(code, ctx); } catch (err) { return 'THREW ' + err.message; } };
  const loaded = ask(helpers + '\nfunction homeName(){ return "Labs"; }\n' + fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'search.js'), 'utf8') + '\n' + LINE + '\n"loaded"');
  const empty = String(ask('buildSearch()'));
  ok('with nothing typed, the page\'s own line offers the topics and says what is searched, of how many',
     loaded === 'loaded' && empty.includes('>aortic valve</button>') && empty.includes('the full ACC commentary across all 3 questions'), String(loaded).slice(0, 80));
  ask(`SQ.q = 'Aortic'; SQ.hits = [{ q: { id: 'v1', ch: 'Valves & more', n: 7, s: 'Severe <b>aortic</b> stenosis & syncope', ex: 'x', o: [{ t: 'TAVR' }, { t: 'Aortic valve replacement' }], ci: 1, img: 0 }, score: 1 }];`);
  const html = String(ask('buildSearch()')), row = rowsOf(html)[0] || {};
  ok('with one match: "1 match", its row going to it, flagged, its chapter escaped by the page\'s e() after its icon, the pin for a chapter with none of its own',
     labelOf(html) === '1 match' && row.go === 'v1' && J(row.flags) === J(['flagged']) && /<span class="hit-ch"><svg class="icon icon-sm" aria-hidden="true"><use href="#i-pin"><\/use><\/svg> Valves &amp; more · 7<\/span>/.test(html), J([labelOf(html), row.go]));
  ok('the stem and the answer are escaped by the page\'s e(), with the word typed marked in each, whatever its case',
     row.stem === 'Severe &lt;b&gt;<mark>aortic</mark>&lt;/b&gt; stenosis &amp; syncope —…' && row.ans === '<svg class="icon icon-sm" aria-hidden="true"><use href="#i-check"></use></svg> <mark>Aortic</mark> valve replacement', row.stem + ' · ' + row.ans);

  /* A tap, a key and a choice, as the page takes them: the real src/core/actions.js listening on a stand-in document
     over the page's three tables, with a recording stand-in for each function the tables call, and as the element each
     control the page's own line drew over its own e(), its attributes read back as a browser reads them. A topic and an
     id that try to close their attribute and write a handler are among them. Every control is tapped, typed in and
     chosen from, in the order drawn; the box holds what was typed and the choice the chapter chosen. */
  const TOPIC = 'it\'s "x" <b> & onclick="no()"', ID = 'v2" onclick="alert(1)';
  ask(`TOPIC_SUGGEST.push(${J(TOPIC)}); SQ.hits.push({ q: { id: ${J(ID)}, ch: 'Arrhythmias', n: 8, s: 's', ex: 'x', o: [{ t: 'a' }], ci: 0, img: 0 }, score: 1 });`);
  const typed = String(ask('buildSearch()'));
  ask(`SQ.q = ''; SQ.hits = [];`);
  const none = String(ask('buildSearch()'));
  ok('over the page\'s own e(), a topic and an id that try to write a handler leave no on* attribute', typed.includes('2 matches') && none.includes('Try a topic') && inlineOf(typed + none).length === 0, inlineOf(typed + none).join(' ') || 'no on* attribute');
  const tcalls = [];
  const tctx = { tcalls }; tctx.window = tctx; vm.createContext(tctx);
  const tables = Object.keys(TABLES).map(t => (page.match(new RegExp('const ' + t + '=\\{[\\s\\S]*?\\n\\};')) || ['const ' + t + '={};'])[0].replace(/^const /, 'var ')).join('\n');
  const called = [...new Set([...tables.matchAll(/=>\s*([A-Za-z_$][\w$]*)\(/g)].map(m => m[1]))];
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'actions.js'), 'utf8') + '\nvar S={chapter:null};\n'
    + called.map(n => `function ${n}(){ tcalls.push(${J(n)} + (arguments.length ? " " + JSON.stringify([].slice.call(arguments)) : "")); }`).join('\n') + '\n' + tables
    + '\nvar listeners=[]; var doc={ addEventListener:(t,f)=>listeners.push([t,f]), removeEventListener(){}, contains:()=>true };\n'
    + Object.keys(TABLES).map(t => `Actions.install(doc,${t},${J(TABLES[t])});`).join('\n'), tctx);
  const unescape = v => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const VALUE = { input: 'long qt', select: 'Valves & more' };
  const controls = html => [...html.matchAll(/<(button|input|select)\b([^>]*)>/g)].map(m => {
    const at = Object.fromEntries([...m[2].matchAll(/([a-z-]+)="([^"]*)"/g)].map(x => [x[1], unescape(x[2])]));
    const dataset = Object.fromEntries(Object.keys(at).filter(k => k.startsWith('data-')).map(k => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), at[k]]));
    const el = { nodeType: 1, tagName: m[1].toUpperCase(), value: VALUE[m[1]], dataset, getAttribute: k => (k in at ? at[k] : null), closest: sel => (sel === '[data-action]' && 'data-action' in at ? el : null) };
    return el; });
  const fire = (type, html) => { tcalls.length = 0; controls(html).forEach(el => tctx.listeners.filter(l => l[0] === type).forEach(l => l[1]({ type, target: el }))); return tcalls.slice(); };
  const tapsTyped = fire('click', typed), tapsNone = fire('click', none);
  ok('tapped, with something typed: the way back goes home, Clear searches for nothing, Quiz these quizzes, and each row goes to its own question by its id as it is; a tap on the box or the choice calls nothing',
     J(tapsTyped) === J(['goHome', 'searchGo [""]', 'quizFromSearch', 'jumpTo ["v1"]', 'jumpTo [' + J(ID) + ']']), J(tapsTyped));
  ok('tapped, with nothing typed: Home goes home, and each topic searches for itself as it is',
     J(tapsNone) === J(['goHome', 'searchGo ["aortic valve"]', 'searchGo [' + J(TOPIC) + ']']), J(tapsNone));
  const keys = fire('input', typed).concat(fire('input', none));
  ok('typed in: the box calls searchInput() with what it holds, each time it is drawn, and a key in any other control calls nothing', J(keys) === J(['searchInput ["long qt"]', 'searchInput ["long qt"]']), J(keys));
  const chose = fire('change', typed).concat(fire('change', none));
  ok('chosen from: the chapter calls searchChapter() with the chapter chosen, and a change anywhere else, the box\'s among them, calls nothing', J(chose) === J(['searchChapter ["Valves & more"]', 'searchChapter ["Valves & more"]']), J(chose));
}

head('the wiring: the search, what is typed, the way in and the quiz (docs/ROADMAP.md, E1)');
{
  /* The module's six over an env that writes down what it is asked, in order, and a stand-in document whose box says
     where its caret is and writes down what it is told. Timers are held by hand: a key typed is not searched until the
     suite runs the timer, as 160 ms passing would. Every answer below is worked out here from the questions made here. */
  const bank = [question('a1'), question('a2', { ch: 'Valves' }), question('a3', { bad: true }), question('a4'), question('a5', { ch: 'Valves' })];
  const timers = [];
  const clock = { set: (f, ms) => { timers.push({ f, ms, live: true }); return timers.length; }, clear: id => { if (timers[id - 1]) timers[id - 1].live = false; } };
  const tick = () => { const due = timers.filter(t => t.live); due.forEach(t => { t.live = false; t.f(); }); return due.map(t => t.ms); };
  const realSet = global.setTimeout, realClear = global.clearTimeout;
  const held = f => { global.setTimeout = clock.set; global.clearTimeout = clock.clear; try { return f(); } catch (err) { return 'THREW ' + err.message; } finally { global.setTimeout = realSet; global.clearTimeout = realClear; } };
  const make = (over) => {
    const o = over || {}, log = [];
    const st = o.state || { q: '', ch: '', hits: [], ran: false };
    const env = { state: () => st, questions: () => bank, screen: x => log.push('screen ' + x), render: () => { log.push('render'); if (o.onRender) o.onRender(); }, top: () => log.push('top'),
      warm: () => log.push('warm'), quiz: qs => log.push('quiz ' + qs.map(q => q.id).join(',')), shuffle: a => { log.push('shuffle'); return a.slice().reverse(); }, toast: m => log.push('toast ' + m),
      search: (t, opts) => { log.push('search ' + J([t, opts])); return (o.found || ['a1', 'a2', 'a3', 'zz', 'a4', 'a5']).map((id, i) => ({ meta: { id }, score: 10 - i })); } };
    return { st, env, log };
  };
  const box = (pos, opts) => { const b = { said: [], selectionStart: pos };
    b.focus = () => b.said.push('focus'); b.setSelectionRange = (x, y) => { if (opts && opts.throws) throw new Error('no range'); b.said.push('range ' + x + ',' + y); }; return b; };
  const docOf = (boxes, live = null) => {
    let n = 0;
    return { asked: () => n, getElementById: id => {
      if (id === 'srLive') return live;
      n++; return id === 'sQ' ? boxes.shift() || null : null;
    } };
  };
  const ids = st => st.hits.map(h => h.q.id + ':' + h.score).join(' ');

  /* run() */
  let w = make();
  held(() => M.run(w.env, '  aortic  ', 'Valves'));
  ok('run(): what is typed kept as typed, the chapter given kept, and that it has run', w.st.q === '  aortic  ' && w.st.ch === 'Valves' && w.st.ran === true, J([w.st.q, w.st.ch, w.st.ran]));
  ok('run(): the index asked once, for the words trimmed, at most 400 questions', J(w.log) === J(['search ["aortic",{"limit":400,"kind":"q"}]']), J(w.log));
  ok('run(): the matches in the chapter chosen, with their scores', ids(w.st) === 'a2:9 a5:5', ids(w.st));
  held(() => M.run(w.env, 'aortic'));
  ok('run() with no chapter given keeps the one chosen', w.st.ch === 'Valves' && ids(w.st) === 'a2:9 a5:5', w.st.ch + ' · ' + ids(w.st));
  held(() => M.run(w.env, 'aortic', ''));
  ok('run() with every chapter: every match the bank has, in the index\'s order, the bad one left out', w.st.ch === '' && ids(w.st) === 'a1:10 a2:9 a4:6 a5:5', ids(w.st));
  const many = make({ found: Array.from({ length: 70 }, () => 'a1') });
  held(() => M.run(many.env, 'x', ''));
  ok('run(): at most 60 matches', many.st.hits.length === 60, String(many.st.hits.length));
  w.log.length = 0; held(() => M.run(w.env, '   '));
  ok('run() with only spaces typed: no match and no search, but it has run, with what was typed kept', w.st.hits.length === 0 && w.log.length === 0 && w.st.ran && w.st.q === '   ', J([w.st.hits.length, w.log, w.st.q]));

  /* input() */
  timers.length = 0;
  w = make(); const b1 = box(3), b2 = box(99); let doc = docOf([b1, b2]);
  held(() => { M.input(doc, 'lo', w.env); M.input(doc, 'lon', w.env); });
  ok('input(): what is typed kept at once, and nothing searched or drawn before the timer', w.st.q === 'lon' && w.log.length === 0 && doc.asked() === 0, J([w.st.q, w.log]));
  const ran = held(tick);
  ok('input(): a key typed clears the one before it, so one search runs, for the last, 160 ms after it', J(ran) === J([160]) && J(w.log) === J(['search ["lon",{"limit":400,"kind":"q"}]', 'render']), J([ran, w.log]));
  ok('input(): the caret read from the box before the page is drawn, and put back, focused, in the box drawn after', J(b1.said) === J([]) && J(b2.said) === J(['focus', 'range 3,3']) && doc.asked() === 2, J([b1.said, b2.said, doc.asked()]));
  timers.length = 0;
  w = make(); const b3 = box(2, { throws: true }); doc = docOf([null, b3]);
  const t1 = held(() => { M.input(doc, 'qt', w.env); return J(tick()); });
  ok('input(): with no box to read, the caret is not moved, the box drawn after still focused', t1 === '[160]' && J(b3.said) === J(['focus']), t1 + ' ' + J(b3.said));
  timers.length = 0;
  w = make(); const b5 = box(4, { throws: true }); doc = docOf([box(4), b5]);
  const t1b = held(() => { M.input(doc, 'qt', w.env); return J(tick()); });
  ok('input(): a caret the box drawn after cannot take is let go, the box still focused', t1b === '[160]' && J(b5.said) === J(['focus']), t1b + ' ' + J(b5.said));
  timers.length = 0;
  w = make(); doc = docOf([box(1), null]);
  const t2 = held(() => { M.input(doc, 'qt', w.env); return J(tick()); });
  ok('input(): with no box after the page is drawn, nothing is focused and nothing throws', t2 === '[160]' && J(w.log) === J(['search ["qt",{"limit":400,"kind":"q"}]', 'render']), t2 + ' ' + J(w.log));

  /* A redraw replaces the results. Only the persistent status outside the screen can tell a reader what changed. */
  const announced = (query, found, away = false) => {
    const live = { textContent: 'previous' }, field = box(1);
    const fixture = make({ found });
    const result = held(() => { M.input(docOf([box(1), away ? null : field], live), query, fixture.env); return J(tick()); });
    return result === '[160]' ? live.textContent : result;
  };
  ok('an empty result suggests a broader search without repeating the query', announced('private terms', []) === 'No matches. Try a broader term or a synonym.');
  ok('one usable result has a singular announcement', announced('qt', ['a1', 'a3']) === '1 match.');
  ok('the announcement counts only visible results', announced('qt', ['a1', 'a2', 'a3', 'zz']) === '2 matches.');
  ok('blank input clears the last announcement', announced('  ', []) === '');
  ok('leaving search before the redraw preserves the next screen’s announcement', announced('qt', [], true) === 'previous');

  /* go() and chapter() */
  w = make(); held(() => M.go(w.env, 'long QT'));
  ok('go(): searched for the topic, the screen shown, drawn, and put at its top, in that order', w.st.q === 'long QT' && J(w.log) === J(['search ["long QT",{"limit":400,"kind":"q"}]', 'screen search', 'render', 'top']), J(w.log));
  w = make({ state: { q: 'aortic', ch: '', hits: [], ran: true } }); held(() => M.chapter(w.env, 'Valves'));
  ok('chapter(): the same words searched in the chapter chosen and drawn, with no new screen and no move to the top', w.st.ch === 'Valves' && ids(w.st) === 'a2:9 a5:5' && J(w.log) === J(['search ["aortic",{"limit":400,"kind":"q"}]', 'render']), J(w.log));

  /* open() */
  timers.length = 0;
  w = make(); const b4 = box(0); doc = docOf([b4]);
  const t3 = held(() => { M.open(doc, w.env); const before = J(w.log); return before + ' | ' + J(tick()); });
  ok('open(), never run: the screen shown, run once for nothing (no search), drawn, at its top, the index warmed', w.st.ran === true && w.st.hits.length === 0 && t3.startsWith(J(['screen search', 'render', 'top', 'warm'])), t3);
  ok('open(): the box given the caret 80 ms later', t3.endsWith('| [80]') && J(b4.said) === J(['focus']), t3 + ' ' + J(b4.said));
  const kept = [{ q: bank[0], score: 1 }];
  w = make({ state: { q: 'old', ch: 'Valves', hits: kept, ran: true } });
  held(() => { M.open(docOf([]), w.env); tick(); });
  ok('open(), run before: what was found and typed is kept, and nothing searched again', w.st.hits === kept && w.st.q === 'old' && w.st.ch === 'Valves' && J(w.log) === J(['screen search', 'render', 'top', 'warm']), J(w.log));

  /* quiz() */
  w = make({ state: { q: 'aortic', ch: '', hits: [], ran: true } }); held(() => M.quiz(w.env));
  ok('quiz() with no match: nothing shuffled, started or said', w.log.length === 0, J(w.log));
  w = make({ state: { q: 'aortic', ch: '', hits: [{ q: bank[0], score: 3 }, { q: bank[3], score: 2 }], ran: true } }); held(() => M.quiz(w.env));
  ok('quiz(): the matches shuffled, the quiz started over what the shuffle returned, and a toast that says from what and how many',
     J(w.log) === J(['shuffle', 'quiz a4,a1', 'toast Quiz built from “aortic” — 2 questions.']), J(w.log));

  /* What the six ask of the env, each run once over an env that writes down every name read from it. */
  const readNames = new Set();
  const spy = e => new Proxy(e, { get: (t, k) => { readNames.add(String(k)); return t[k]; } });
  timers.length = 0;
  const sp = make({ state: { q: 'aortic', ch: '', hits: [{ q: bank[0], score: 1 }], ran: false } }), spEnv = spy(sp.env);
  const spOut = held(() => { M.run(spEnv, 'a', ''); M.input(docOf([box(0), box(0)]), 'ao', spEnv); M.go(spEnv, 'x'); M.chapter(spEnv, ''); sp.st.ran = false; M.open(docOf([box(0)]), spEnv); sp.st.hits = [{ q: bank[0], score: 1 }]; M.quiz(spEnv); tick(); return 'ran'; });
  const NAMES = ['questions', 'quiz', 'render', 'screen', 'search', 'shuffle', 'state', 'toast', 'top', 'warm'];
  ok('the six ask the env for those ten names and no other', spOut === 'ran' && J([...readNames].sort()) === J(NAMES), spOut + ' ' + J([...readNames].sort()));
  /* The page: six one-line names over one env, the bodies gone. */
  const SLOT = '@@SLOT[src:src/app/search.js]@@';
  const LINES = ['function runSearch(q,ch){ SearchScreen.run(SEARCH_ENV,q,ch); }', 'function searchInput(v){ SearchScreen.input(document,v,SEARCH_ENV); }',
    'function searchGo(t){ SearchScreen.go(SEARCH_ENV,t); }', 'function searchChapter(c){ SearchScreen.chapter(SEARCH_ENV,c); }',
    'function openSearch(){ SearchScreen.open(document,SEARCH_ENV); }', 'function quizFromSearch(){ SearchScreen.quiz(SEARCH_ENV); }'];
  ok('the page keeps the six names, each one line that hands the module the page\'s env, below the module\'s slot', LINES.every(l => count(l) === 1 && page.indexOf(l) > page.indexOf(SLOT)), LINES.map(l => count(l)).join(' '));
  const ENV = (page.match(/const SEARCH_ENV=\{[\s\S]*?\};/) || [''])[0];
  const LENDS = ['state:()=>SQ', 'search:(t,o)=>search(t,o)', 'questions:()=>ALL_Q', 'screen:s=>{ S.screen=s; }', 'render:()=>render()', 'top:()=>toTop()', 'warm:()=>warmIndex()',
    'quiz:qs=>startAdhocQuiz(qs,null)', 'shuffle:a=>shuf(a)', 'toast:m=>toast(m)'];
  const lent = ENV.replace(/^const SEARCH_ENV=\{|\};$/g, '').replace(/\s*\n\s*/g, '');
  ok('the env lends the ten names the module asks for, each the page\'s own, asked when used', count('const SEARCH_ENV={') === 1 && LENDS.every(l => ENV.includes(l)) && lent.length === LENDS.join(',').length, lent);
  const GONE = ['let sTimer', 'clearTimeout(sTimer)', 'SQ.hits=raw', 'raw=search(term', 'toast(`Quiz built from', 'if(!SQ.ran)runSearch', 'const qs=SQ.hits'];
  ok('and the bodies are no longer the page\'s', GONE.every(t => count(t) === 0), GONE.map(t => t + ':' + count(t)).join(' '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
