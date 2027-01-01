#!/usr/bin/env node
/*
 * The home screen and its three pages — src/app/home.js: the Home page with the hero and the pearl, the Brain
 * page and the Labs page.
 *
 *   node tests/verify-homescreen-pure.js
 *
 * Pure Node, over invented apps. The module is given the page's state, the chapters, how many cards are due and
 * a kit, and returns markup; nothing before the last part has a page. The kit there is stand-ins: icon('x')
 * is "[icon x]", e('x') is "E(x)", the notes are an array this file made, Memory.count() a number this file
 * chose, and the brain's layout is one this file wrote, drawn with the real BrainMap's shapes, so what the
 * pages are expected to say is worked out here and never read back from the module.
 *
 * What is measured, rather than assumed:
 *   - the Labs page: what it is, a card for each of the four labs, and the six study tools;
 *   - what Sessions, Chapters, Notes and Memory say of the app as it stands, and without notes or memory;
 *   - the Home page: the three pages and the tabs, the intro or the pearl, the hero and its menu, the session
 *     strip, the greeting for someone new, and what it hands the Brain and Labs pages;
 *   - the Brain page: what it is, the brain and the chosen neuron in their places, the gauge, the figures, the
 *     way to review, and a row for each chapter;
 *   - the brain: nothing without BrainMap or neurons; a neuron for each part, chosen or not; lobes, axons,
 *     signals, glow, flashes, sparks and branches as the layout says; and what the chosen neuron holds;
 *   - that each reads the names it should of the state and the kit, and changes nothing;
 *   - Home's motion (syncMotion, E1 part 4d) over a stub env: what makes Home visible, pause and Reduce Motion, the
 *     anatomy mounted once per slot, the pause button, the three loops, the rotation, the page's callback, and the
 *     page's one line and HOME_MOTION_ENV read from the page;
 *   - the page's lines, the actions the markup names (each in the page's table as written; no inline handler
 *     but the scroll and key ones left), and those lines over the page's own helpers: the Labs
 *     page with and without notes and Apex's memory, the Brain page over the real FSRS and BrainMap, the Home
 *     page over the page's own pearl and greeting, and the two heart images where the split build finds them;
 *     and every control those lines drew tapped through the real src/core/actions.js;
 *   - Home's handlers (E1 parts 7u and 7v): the pearl harvested, opened and changed, the welcome let go, the
 *     wallpaper and the heart's model, motion paused, the heart's menu, the brain's neurons picked by tap and key,
 *     and the pager's frame, depth, marking, glide, doors and remount, over a stub document, with the page's twenty
 *     lines and HOME_PAGE_ENV read from the page and run.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { blankComments } = require('./_source.js');
const homeModule = require('../src/app/home.js');
const M = homeModule.HomeScreen;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + String(detail).replace(/\s+/g, ' ') : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const run = f => { try { return String(f()); } catch (err) { return 'THREW ' + err.message; } };
const g1 = (s, re) => (s.match(re) || [])[1];
const times = (html, text) => html.split(text).length - 1;
const handlersOf = html => [...html.matchAll(/\son[a-z]+="([^"]*)"/g)].map(m => m[1]);
const attrsOf = tag => [...tag.replace(/^<[a-z0-9-]+/i, '').matchAll(/([^\s=>"'\/]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g)].map(m => m[1].toLowerCase());
const inlineOf = html => [...html.matchAll(/<[a-z][^>"']*(?:("[^"]*"|'[^']*')[^>"']*)*>/gi)].flatMap(m => attrsOf(m[0])).filter(n => /^on/.test(n));
const actionsOf = html => [...html.matchAll(/data-action="([^"]*)"/g)].map(m => m[1]);

const CH = ['One', 'Two', 'Three'];
const kitOf = over => Object.assign({ REF: [{}, {}, {}, {}], Memory: { count: () => 6 }, TOTAL_Q: 50, recent: [], e: s => 'E(' + s + ')', icon: (name, cls) => '[icon ' + name + (cls ? ' ' + cls : '') + ']' }, over);
const labs = (sOver, dueN, kOver, chapters) => run(() => M.labsHtml(Object.assign({ mock: null }, sOver), chapters || CH, dueN === undefined ? 7 : dueN, kitOf(kOver)));
/* A card of the Labs grid: its class, its action, its id if it has one, the icon beside its name, its name and what it says. */
const cards = html => [...html.matchAll(/<button class="lab-card ([a-z-]+)"(?: id="([^"]*)")? data-action="([^"]*)">([\s\S]*?)<\/button>/g)].map(m => {
  const inner = m[4]; return { cls: m[1], id: m[2], go: m[3], art: (inner.match(/<svg class="lab-art"[^>]*aria-hidden="true">([\s\S]*?)<\/svg>/) || [])[1], name: g1(inner, /<span class="lab-txt"><b>([^<]*)<\/b>/), says: g1(inner, /<span class="lab-txt"><b>[^<]*<\/b><i>([^<]*)<\/i>/) };
});
/* A door of the study tools: whether it is the wide one, its action, its icon, its name and what it says. */
const doors = html => [...html.matchAll(/<button class="(door(?: door-wide)?)" data-action="([^"]*)">\s*<span class="door-ic" aria-hidden="true">([^<]*)<\/span>\s*<span class="door-txt"><b>([^<]*)<\/b><i>([^<]*)<\/i><\/span>/g)].map(m => m.slice(1));

head('the Labs page');
{
  const html = labs();
  ok('what Labs is', html.startsWith('<header class="page-head"><span class="page-eyebrow">[icon activity icon-sm] Labs</span>') && html.includes('<h1 class="page-title">Hear it, see it, read it</h1>') && html.includes('<p class="page-sub">Traces drawn live, echo views to explore, and sounds and strips to practise on.</p></header>'));
  const c = cards(html);
  ok('a card for each lab, in order: the Rhythm Lab, Echo Studio, the Practice Lab, Sessions', J(c.map(x => [x.cls, x.name])) === J([['lab-rhythm', 'Rhythm Lab'], ['lab-echo', 'Echo Studio'], ['lab-practice', 'Practice Lab'], ['lab-sessions', 'Sessions']]), J(c.map(x => [x.cls, x.name])));
  ok('each a way in to its own lab, and no other, by its action', J(c.map(x => x.go)) === J(['goLab', 'goEcho', 'goPractice', 'goSessions']), J(c.map(x => x.go)));
  ok('each with a drawing of its own, hidden from a screen reader, and no "Open": the card is the button', c.every(x => /<path/.test(x.art || '')) && new Set(c.map(x => x.art)).size === 4 && !/Open|lab-go|\[icon (?:activity|echo|heart|alarm)\]/.test(html), c.map(x => (x.art || '').length).join(' '));
  ok('what the first three are for', J(c.slice(0, 3).map(x => x.says)) === J(['Every trace, drawn live', 'Views, findings and the arithmetic', 'Sounds, tracings, strips']), J(c.slice(0, 3).map(x => x.says)));
  /* From where the grid opens to the tools' heading: one div opened and closed, so the cards are inside it. */
  const grid = html.slice(html.indexOf('<div class="labs-grid">'), html.indexOf('<h2 class="page-h3">Study tools</h2>'));
  ok('the grid holds the four cards, nothing else is a card, and none is outside it', c.length === 4 && times(html, 'class="lab-card') === 4 && cards(grid).length === 4 && times(grid, '<div') === 1 && times(grid, '</div>') === 1, cards(grid).length + ' cards in a grid of ' + times(grid, '<div') + ' div');
  ok('Sessions is found by its id, and says what it holds', c.length === 4 && c[3].id === 'labSessions' && c.slice(0, 3).every(x => x.id === undefined) && c[3].says === 'Timed mock exam · voice drill', J(c[3] || null));
  ok('or, with a mock block open, that one is, to resume', (cards(labs({ mock: { ids: ['a'] } }))[3] || {}).says === 'A mock block is open · resume it', (cards(labs({ mock: { ids: ['a'] } }))[3] || {}).says);
}

head('the study tools');
{
  const html = labs();
  const d = doors(html);
  /* From where the row opens to the page's end: one div opened and closed, so the doors are inside it. */
  const row = html.slice(html.indexOf('<div class="door-row lab-doors">'));
  ok('under their heading, after the labs, and all in their row, which ends the page', html.indexOf('<h2 class="page-h3">Study tools</h2>') > html.indexOf('lab-sessions') && html.indexOf('<div class="door-row lab-doors">') > html.indexOf('Study tools') && html.endsWith('</button>\n    </div>') && doors(row).length === 4 && times(row, '<div') === 1 && times(row, '</div>') === 1, doors(row).length + ' doors in a row of ' + times(row, '<div') + ' div');
  /* Chapters left Labs for Brain (the owner's choice, December 2026): its way in is Brain's "Browse all chapters". */
  ok('four doors in order: Search, Notes, Memory, Annotations (the order the bento shows them, so the keyboard goes the way the eye does)', times(html, '<button class="door') === 4 && J(d.map(x => [x[0], x[3]])) === J([['door', 'Search'], ['door', 'Notes'], ['door', 'Memory'], ['door', 'Annotations']]), J(d.map(x => [x[0], x[3]])));
  ok('each opens its own tool, and no other, by its action, and none is Chapters', J(d.map(x => x[1])) === J(['openSearch', 'goRefs', 'goMemory', 'goAnnotations']) && !html.includes('goStudy'), J(d.map(x => x[1])));
  ok('each with its own icon', J(d.map(x => x[2])) === J(['[icon search]', '[icon folder]', '[icon pin]', '[icon highlighter]']), J(d.map(x => x[2])));
  ok('Search and Annotations say what they are', J([d[0], d[3]].map(x => (x || [])[4])) === J(['the whole bank', 'flags and notes']));
  const notes = (ref) => (doors(labs({}, 7, { REF: ref }))[1] || [])[4];
  ok('Notes says how many references there are', notes([{}, {}, {}, {}]) === '4 references' && notes([{}]) === '1 reference', notes([{}, {}, {}, {}]));
  ok('or "your references" with none, and where the app has no notes at all', notes([]) === 'your references' && notes(undefined) === 'your references', notes([]) + ' | ' + notes(undefined));
  const memory = mem => (doors(labs({}, 7, { Memory: mem }))[2] || [])[4];
  ok('Memory says how many things Apex knows', memory({ count: () => 6 }) === '6 things Apex knows' && memory({ count: () => 1 }) === '1 thing Apex knows', memory({ count: () => 6 }) + ' | ' + memory({ count: () => 1 }));
  ok('or "what Apex knows" with none, and where its memory is not loaded', memory({ count: () => 0 }) === 'what Apex knows' && memory(undefined) === 'what Apex knows', memory({ count: () => 0 }) + ' | ' + memory(undefined));
  ok('the notes\' count and the memory\'s are each their own', (doors(labs({}, 7, { REF: [{}, {}], Memory: { count: () => 9 } })) || []).slice(1, 3).map(x => x[4]).join(' | ') === '2 references | 9 things Apex knows');
}

/* The Brain page, over a stand-in kit: the art and the info are the page's own lines, here recorded in the order called. */
const BCH = ['Valves & "more"', 'Rhythm', 'Quiet'];
const BPOOL = [{ id: 'v1', ch: BCH[0] }, { id: 'v2', ch: BCH[0] }, { id: 'v3', ch: BCH[0] }, { id: 'r1', ch: 'Rhythm' }, { id: 'r2', ch: 'Rhythm' }];
const BMAST = { [BCH[0]]: 0.666, Rhythm: 0.25, Quiet: 0 };
const calls = [];
const brainKit = over => Object.assign({ POOL: BPOOL, TOTAL_Q: 5, avgRetention: () => 81, masteryFor: ch => BMAST[ch], todayISO: () => '2026-11-17', chInk: c => 'INK(' + c + ')', chIcon: ch => '[ch ' + ch + ']',
  buildBrainArt: () => (calls.push('art'), '[ART]'), brainInfoHtml: () => (calls.push('info'), '[INFO]'), e: s => 'E(' + String(s).replace(/"/g, '&quot;') + ')', icon: (name, cls) => '[icon ' + name + (cls ? ' ' + cls : '') + ']' }, over);
const BS = { srs: { v1: { due: '2026-11-17' }, v2: { due: '2026-11-18' }, r1: { due: '2026-11-01' } }, practice: { v3: { c: 1 } } };
const brainPage = (sOver, nums, kOver, colors) => run(() => M.brainHtml(Object.assign({}, BS, sOver), BCH, colors || { [BCH[0]]: '#112233' }, ...(nums || [2, 4, 80, 30, { a: 5, c: 3 }]), brainKit(kOver)));

head('the Brain page');
{
  calls.length = 0;
  const html = brainPage();
  ok('what it is', html.startsWith('<header class="page-head"><span class="page-eyebrow">[icon brain icon-sm] Your brain</span>') && html.includes('<h1 class="page-title">What you remember</h1>') && html.includes("It is memory of questions you have met, not a score on new ones."));
  ok('the brain in its stage, its legend, then the chosen neuron, each found by its id', /<div class="brain-3d" id="brain3d"><div class="brain-tilt" id="brainTilt">\[ART\]<\/div><\/div>\s*<div class="brain-legend" aria-hidden="true">[\s\S]*?<\/div>\s*<div class="brain-info" id="brainInfo" aria-live="polite">\[INFO\]<\/div>/.test(html));
  ok('drawn in that order: the art first, which can lay the brain out anew, then the info, which reads that layout', J(calls) === J(['art', 'info']), J(calls));
  ok('the legend: solid, fading, weak, not seen yet, and live', J([...html.matchAll(/<span><i data-state="([a-z]+)"><\/i>([^<]*)<\/span>/g)].map(m => m[1] + ':' + m[2])) === J(['solid:solid', 'fading:fading', 'weak:weak', 'new:not seen yet']) && html.includes('<span class="brain-livetag"><i></i>live</span>'));
  ok('the gauge: mastered within seen, said to a screen reader, each ring as far round as its share', html.includes('<div class="brain-gauge" role="img" aria-label="30% remembered, 80% seen">') && /class="bg-seen"[^>]*data-frac="80"/.test(html) && /class="bg-mast"[^>]*data-frac="30"/.test(html) && html.includes('<div class="brain-mid">[icon brain]<b>30%</b><span>remembered</span></div>'));
  const stats = h => [...h.matchAll(/<span class="brain-stat (bs-[a-z]+)"><b>([^<]*)<\/b><i>([^<]*)<\/i><\/span>/g)].map(m => m.slice(1));
  ok('seen of the bank, due, answered today with how many right, and the recall of the cards scheduled', J(stats(html)) === J([['bs-seen', '80%', 'seen · 4 of 5'], ['bs-due', '2', 'due for review'], ['bs-today', '5', 'answered today · 3 right'], ['bs-ret', '81%', 'remembered, of those seen']]), J(stats(html)));
  ok('nothing answered today says no number right; with nothing scheduled, recall is a dash', J(stats(brainPage({}, [2, 4, 80, 30, { a: 0, c: 0 }], { avgRetention: () => null })).slice(2).map(x => x[1] + ' ' + x[2])) === J(['0 answered today', '— remembered, of those seen']));
  ok('with cards due, the way to review them all, by startDue', html.includes('<div class="brain-actions"><button class="brain-go primary" data-action="startDue">[icon repeat icon-sm] Review 2 due</button></div>') && !brainPage({}, [0, 4, 80, 30, { a: 5, c: 3 }]).includes('brain-actions'));
  const rows = h => [...h.matchAll(/<button class="brain-ch" style="--c:([^;]*);--ci:([^"]*)" data-action="startChapter" data-ch="([^"]*)"\s*aria-label="([^"]*)">\s*<span class="brain-ch-ic" aria-hidden="true">([^<]*)<\/span>\s*<span class="brain-ch-main"><b>([^<]*)<\/b>\s*<span class="brain-bar" aria-hidden="true"><i data-w="(\d+)"><\/i><\/span>\s*<span class="brain-ch-meta">(.*?)<\/span><\/span>\s*<span class="brain-ch-pct" aria-hidden="true">([^<]*)<\/span>\s*<\/button>/g)].map(m => m.slice(1));
  const r = rows(html);
  ok('under "Chapters", a row for each chapter, in the bank\'s order, in its accent or the teal, with its ink', html.indexOf('<h2 class="page-h3">Chapters</h2>') > html.indexOf('brain-hero') && J(r.map(x => [x[0], x[1]])) === J([['#112233', 'INK(#112233)'], ['var(--teal)', 'INK(var(--teal))'], ['var(--teal)', 'INK(var(--teal))']]), J(r.map(x => [x[0], x[1]])));
  ok('each a way to practise its chapter, by startChapter, its name in data-ch through e()', J(r.map(x => x[2])) === J(['E(Valves & &quot;more&quot;)', 'E(Rhythm)', 'E(Quiet)']), J(r.map(x => x[2])));
  ok('its mastery, rounded: as the bar, the figure, and to a screen reader', J(r.map(x => [x[6], x[8]])) === J([['67', '67%'], ['25', '25%'], ['0', '0%']]), J(r.map(x => [x[6], x[8]])));
  ok('seen counts a card scheduled or practised; due, a scheduled card due today or before', J(r.map(x => x[7])) === J(['3 of 3 seen · <em>1 due</em>', '1 of 2 seen · <em>1 due</em>', '0 of 0 seen']), J(r.map(x => x[7])));
  ok('the same said to a screen reader, the name through e(), "due" only where some are', J(r.map(x => x[3])) === J(['E(Valves & &quot;more&quot;): 67 percent remembered, 3 of 3 seen, 1 due', 'E(Rhythm): 25 percent remembered, 1 of 2 seen, 1 due', 'E(Quiet): 0 percent remembered, 0 of 0 seen']), J(r.map(x => x[3])));
  ok('its own icon, and its name through e()', J(r.map(x => [x[4], x[5]])) === J([['[ch Valves & "more"]', 'E(Valves & &quot;more&quot;)'], ['[ch Rhythm]', 'E(Rhythm)'], ['[ch Quiet]', 'E(Quiet)']]), J(r.map(x => [x[4], x[5]])));
}

/* The brain, over the real BrainMap's shapes and a layout written here: three neurons in two chapters, two axons. */
const BrainMap = require('../src/core/brain.js');
const NODES = [{ x: 300, y: 300, r: 12, key: 'Valves:0', docId: 'Valves & <b>', ci: 0, state: 'solid', title: 'Valves & <b> · questions 1–3', recall: 91 },
  { x: 400, y: 320, r: 12, key: 'Valves:1', docId: 'Valves & <b>', ci: 1, state: 'new', title: 'Valves & <b> · questions 4–6', recall: null },
  { x: 600, y: 280, r: 10, key: 'Rhythm:0', docId: 'Rhythm', ci: 0, state: 'weak', title: 'Rhythm · questions 1–2', recall: 40 }];
const LAY = { nodes: NODES, edges: [{ a: 0, b: 1, kind: 'local', lit: 2, state: 'solid' }, { a: 0, b: 2, kind: 'bridge', lit: 0, state: 'new' }],
  units: [{ docId: 'Valves & <b>', name: 'Valves & <b>', x: 350, y: 310, n: 2 }, { docId: 'Rhythm', name: 'Rhythm', x: 600, y: 280, n: 1 }], gap: 40 };
const TUNE = { MAX_SPARKS: 5 }, LABEL = { solid: 'solid', fading: 'fading', weak: 'weak', 'new': 'not seen yet' };
const artKit = over => Object.assign({ BrainMap, brainLayoutNow: () => LAY, brainSel: -1, BRAIN_TUNE: TUNE, BRAIN_STATE_LABEL: LABEL, e: s => 'E(' + s + ')' }, over);
const art = (kOver, colors) => run(() => M.brainArtHtml(colors || { 'Valves & <b>': '#112233' }, artKit(kOver)));
const hash = t => { let x = 7; for (let i = 0; i < t.length; i++) x = (x * 31 + t.charCodeAt(i)) >>> 0; return x; };

head('the brain');
{
  const html = art();
  ok('nothing where BrainMap is not loaded, or where there are no neurons', art({ BrainMap: undefined }) === '' && art({ brainLayoutNow: () => ({ nodes: [], edges: [], units: [], gap: 0 }) }) === '');
  ok('an svg found by its id, in BrainMap\'s view, tapped and keyed by its brainTap action, with no inline handler', html.startsWith('<svg class="brain-svg" id="brainArt" viewBox="' + BrainMap.BRAIN.VIEW + '" role="group"') && J(actionsOf(html)) === J(['brainTap']) && inlineOf(html).length === 0 && html.endsWith('</g></svg>'));
  ok('said to a screen reader: how many of the neurons are lit, and how to move and practise', html.includes('aria-label="Your brain: 2 of 3 parts of the bank lit. Arrow keys move between them; Enter practises that chapter."'));
  const neurons = h => [...h.matchAll(/<g class="neuron( sel)?" data-i="(\d+)" data-state="([a-z]+)" role="button" tabindex="(-?\d+)" aria-label="([^"]*)" aria-pressed="(true|false)">/g)].map(m => m.slice(1));
  ok('a neuron for each part, in order, with its state, its title, the state\'s word and its recall, through e()', J(neurons(html).map(n => [n[1], n[2], n[4]])) === J([['0', 'solid', 'E(Valves & <b> · questions 1–3, solid, recall 91% today)'], ['1', 'new', 'E(Valves & <b> · questions 4–6, not seen yet)'], ['2', 'weak', 'E(Rhythm · questions 1–2, weak, recall 40% today)']]), J(neurons(html).map(n => n[4])));
  ok('none chosen: none pressed, and the first takes the keyboard', J(neurons(html).map(n => [n[0] || '', n[3], n[5]])) === J([['', '0', 'false'], ['', '-1', 'false'], ['', '-1', 'false']]));
  ok('the one chosen is marked, pressed and takes the keyboard', J(neurons(art({ brainSel: 2 })).map(n => [n[0] || '', n[3], n[5]])) === J([['', '-1', 'false'], ['', '-1', 'false'], [' sel', '0', 'true']]));
  const lobes = [...html.matchAll(/<circle cx="(\d+)" cy="(\d+)" r="(\d+)" fill="([^"]*)" fill-opacity="\.14"\/>/g)].map(m => m.slice(1));
  ok('a lobe for each chapter, in its accent or the default blue, as wide as its parts', J(lobes) === J([['350', '310', String(Math.round(40 * (1.2 + Math.SQRT2))), '#112233'], ['600', '280', '88', 'var(--brain-lobe-default)']]), J(lobes));
  const axon = (a, b, i) => { const c = BrainMap.axonCtrl(a, b, i); return 'M' + a.x + ' ' + a.y + 'Q' + c.x + ' ' + c.y + ' ' + b.x + ' ' + b.y; };
  const axons = [...g1(html, /<g class="brain-axons" aria-hidden="true">([\s\S]*?)<\/g>/).matchAll(/<path d="([^"]*)" data-fired="(\d)" data-state="([a-z]+)" data-kind="([a-z]+)" data-e="(\d+)"\/>/g)].map(m => m.slice(1));
  ok('an axon for each edge, curved as BrainMap curves it, saying whether it fired, its state, its kind and its place', J(axons) === J([[axon(NODES[0], NODES[1], 0), '2', 'solid', 'local', '0'], [axon(NODES[0], NODES[2], 1), '0', 'new', 'bridge', '1']]), J(axons.map(x => x.slice(1))));
  const signals = [...g1(html, /<g class="brain-signals" aria-hidden="true">([\s\S]*?)<\/g>/).matchAll(/<path d="([^"]*)" data-state="([a-z]+)" style="animation-delay:-([\d.]+)s"\/>/g)].map(m => m.slice(1));
  ok('a signal along each axon that fired twice, and no other, its delay from the hash of where it starts', J(signals) === J([[axon(NODES[0], NODES[1], 0), 'solid', String((hash('Valves:0') % 30) / 10)]]), J(signals));
  const glow = [...g1(html, /<g class="brain-glow" aria-hidden="true">([\s\S]*?)<\/g>/).matchAll(/<circle cx="(\d+)" cy="(\d+)" r="([\d.]+)" fill="url\(#(\w+)\)" style="animation-delay:-([\d.]+)s"\/>/g)].map(m => m.slice(1));
  ok('a glow round each neuron seen, two and a half times its size, in its state\'s gradient, and none round one not seen yet', J(glow) === J([['300', '300', '31.2', 'sbGlowSolid', String((hash('Valves:0') % 36) / 10)], ['600', '280', '26.0', 'sbGlowWeak', String((hash('Rhythm:0') % 36) / 10)]]), J(glow));
  const flashes = [...html.matchAll(/<circle class="flash" data-i="(\d+)" cx="\d+" cy="\d+" r="([\d.]+)" fill="url\(#(\w+)\)" style="opacity:0"\/>/g)].map(m => m.slice(1));
  ok('a flash, unseen, for every neuron', J(flashes) === J([['0', '40.8', 'sbGlowSolid'], ['1', '40.8', 'sbGlowNew'], ['2', '34.0', 'sbGlowWeak']]), J(flashes));
  ok('as many sparks, hidden, as the page\'s tuning allows', times(html, '<g class="bspark" style="display:none">') === 5 && times(art({ BRAIN_TUNE: { MAX_SPARKS: 2 } }), '<g class="bspark"') === 2);
  const dend = h => [...h.matchAll(/<path class="dendrite" d="([^"]*)"\/>/g)].map(m => m[1]);
  const d = dend(html);
  ok('each neuron has four branches, forked at two, starting at its edge', d.length === 3 && d.every(p => (p.match(/Q/g) || []).length === 4 && (p.match(/L/g) || []).length === 2) && d.every((p, i) => { const m = /^M([\d.-]+) ([\d.-]+)/.exec(p); return m && Math.abs(Math.hypot(+m[1] - NODES[i].x, +m[2] - NODES[i].y) - NODES[i].r * 0.8) < 0.2; }), d.map(p => p.slice(0, 24)).join(' | '));
  ok('and the branches differ with the neuron, not with where it sits', new Set(d.map((p, i) => p.replace(/[\d.-]+/g, ''))).size >= 1 && d[0] !== d[1] && dend(run(() => M.brainArtHtml({}, artKit({ brainLayoutNow: () => Object.assign({}, LAY, { nodes: [Object.assign({}, NODES[0], { key: 'Valves:1' })].concat(NODES.slice(1)) }) }))))[0] !== d[0]);
  const nuclei = [...html.matchAll(/<circle class="nucleus" cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)"\/>/g)].map(m => m.slice(1).map(Number));
  ok('each neuron\'s body its size, and its nucleus up and to the left of its middle, a third of its size', J(nuclei) === J(NODES.map(n => [+(n.x - n.r * 0.25).toFixed(1), +(n.y - n.r * 0.25).toFixed(1), +(n.r * 0.34).toFixed(1)])) && NODES.every(n => html.includes('<circle class="soma" cx="' + n.x + '" cy="' + n.y + '" r="' + n.r + '"/>')), J(nuclei));
  ok('the cortex, its folds and its parts are BrainMap\'s', html.includes('<path class="brain-cortex" d="' + BrainMap.BRAIN.cerebrum + '" fill="url(#sbTissue)"/>') && html.includes('<clipPath id="sbCblClip"><path d="' + BrainMap.BRAIN.cerebellum + '"/></clipPath>') && times(html, '<path class="major"') === 3 * BrainMap.BRAIN.SULCI.length);
}

head('what the chosen neuron holds');
{
  const I = over => run(() => M.brainInfoHtml(Object.assign({ brainArtL: { sig: 'x', L: LAY }, brainSel: -1, BRAIN_STATE_LABEL: LABEL, e: s => 'E(' + s + ')', icon: (n, c) => '[icon ' + n + (c ? ' ' + c : '') + ']' }, over)));
  const HINT = '<span class="brain-info-hint">[icon zap icon-sm] Tap a neuron: it fires, and says what it holds.</span>';
  ok('with none chosen, before the brain is laid out, or with a choice the layout does not have: how to choose one', I() === HINT && I({ brainArtL: null, brainSel: 0 }) === HINT && I({ brainSel: 7 }) === HINT);
  const html = I({ brainSel: 0 });
  ok('the chosen neuron\'s chapter, its questions, its state and its recall, through e()', html.startsWith('<span class="brain-info-k">This neuron</span> <b>E(Valves & <b>)</b>') && html.includes('<span class="brain-info-m">E(questions 1–3) · solid · recall 91% today</span>'), html.slice(0, 160));
  ok('and the way to practise its chapter, by startChapter, its name in data-ch through e(), and no inline handler', html.endsWith('<button class="brain-go primary" data-action="startChapter" data-ch="E(Valves & <b>)">[icon play icon-sm] Practise this chapter</button>') && J(actionsOf(html)) === J(['startChapter']) && inlineOf(html).length === 0);
  ok('a neuron not seen yet says so, and no recall', I({ brainSel: 1 }).includes('<span class="brain-info-m">E(questions 4–6) · not seen yet</span>'), g1(I({ brainSel: 1 }), /<span class="brain-info-m">([^<]*)</));
}

/* The Home page, over a stand-in kit: the pearl and the pages beside it are the page's own functions, recorded here. */
const hcalls = [];
const PEARL = { concept: 'A <b>rule</b>', title: 'Title', chapter: 'Valves & "more"', source: 'Note <i>7</i>' };
const LESIONS = [['normal', 'Normal'], ['as', 'AS "x"'], ['ar', 'AR']];
const homeKit = over => Object.assign({ POOL: BPOOL, TOTAL_Q: 5, atlas3D: true, atlasPaused: false, atlasReading: true, heroCutaway: false, heroLesion: 'normal', PHYSIO_LESIONS: LESIONS, greet: () => 'Good <evening>',
  ATLAS_IMG: '[ATLAS-IMG]', HERO_IMG: '[HERO-IMG]', dueQuestions: () => ['a', 'b'], startedCount: () => 4, todayISO: () => '2026-11-17', masteryFor: ch => BMAST[ch],
  pearlNow: () => (hcalls.push('pearlNow'), PEARL), pearlAll: () => [1, 2, 3], pearlLadder: p => '[LADDER ' + p.title + ']', showHello: () => false,
  buildBrain: (...a) => (hcalls.push('brain ' + J(a)), '[BRAIN]'), buildLabs: (...a) => (hcalls.push('labs ' + J(a)), '[LABS]'),
  CH_COLORS: { [BCH[0]]: 'var(--c-valves)', Rhythm: 'var(--c-rhythm)' }, dailyHtml: () => '[DAILY]', nextStep: () => null,
  e: s => 'E(' + String(s).replace(/"/g, '&quot;') + ')', icon: (name, cls) => '[icon ' + name + (cls ? ' ' + cls : '') + ']' }, over);
const HS = { sessionTotal: 4, sessionCorrect: 3, daily: { '2026-11-17': { a: 6, c: 4 }, '2026-11-16': { a: 9, c: 9 } }, homeLayout: 'focus' };
const homePage = (sOver, kOver) => run(() => M.homeHtml(Object.assign({}, HS, sOver), BCH, homeKit(kOver)));

head('the Home page');
{
  hcalls.length = 0;
  const html = homePage();
  /* One page to the reader (the owner's choice, November 2026): the pager still holds the three pages, but no tab bar; Home
     ends with a door to each of the others, and each of them begins with a way Home, all by homeOpen with the page in
     data-page. */
  ok('three pages side by side in a pager, scrolled by its homePagerScroll action, each a region named for itself, and no tab bar', /^<div class="home-pages" id="homePages">\s*<div class="home-pager" id="homePager" data-action="homePagerScroll">/.test(html) && J([0, 1, 2].map(i => g1(html, new RegExp('id="homePage' + i + '" role="region" aria-label="([^"]*)"')))) === J(['Home', 'Brain', 'Labs']) && !/home-tabs|role="tab|homeTab/.test(html) && html.endsWith('</div>\n  </div>'));
  /* The doors are words now (the owner's choice, December 2026): no icon before either. The Brain door carries the
     bullseye, drawn into its canvas once the page is up, and says how much is mastered, seen and due, and the two
     chapters furthest behind; Labs is its name and its line. */
  const doors = [...html.matchAll(/<button class="home-door (home-door-mastery|home-door-labs)" data-action="homeOpen" data-page="(\d)"[^>]*>\s*([\s\S]*?)<\/button>/g)].map(m => [m[1], m[2], m[3]]);
  ok('at Home\'s foot, a door to Brain and one to Labs, each by homeOpen with its page in data-page, after the pearl and before the next page',
     J(doors.map(d => [d[0], d[1]])) === J([['home-door-mastery', '1'], ['home-door-labs', '2']]) && html.indexOf('class="home-doors"') > html.indexOf('id="pearlCard"') && html.indexOf('class="home-doors"') < html.indexOf('id="homePage1"'), J(doors.map(d => d.slice(0, 2))));
  ok('Brain begins with its bullseye, and Labs and Apex have shortcut icons',
     doors.length === 2 && doors[0][2].startsWith('<canvas class="home-bullseye" id="homeBullseye" aria-hidden="true"></canvas>') && doors[1][2].includes('[icon activity]</span>') && doors[1][2].includes('<b>Labs</b><i>Rhythm · Echo · Practice · Sessions</i>')
     && html.includes('data-action="openHomeApex"'), doors.map(d => d[2].slice(0, 60)).join(' | '));
  /* Its words are its name: an aria-label of its own left out what it shows ("What you remember", the weakest chapters), which
     WCAG 2.5.3 asks a name to hold (axe 4.14's label-content-name-mismatch). */
  ok('the Brain door says what it is, and how much is mastered, seen and due, in words that are its name',
     doors[0][2].includes('<b>Brain</b><i>What you remember</i>') && doors[0][2].includes('<em><strong>50%</strong> remembered</em><em>80% seen</em><em>2 due</em>')
     && !/<button class="home-door home-door-mastery"[^>]*aria-label/.test(html), g1(doors[0][2], /(<span class="hm-stats">[\s\S]*?<\/span>)/));
  /* The weakest first, by mastery, among chapters with questions: Quiet has none, so Rhythm (25%) then Valves (67%). */
  const weak = [...g1(doors[0][2], /<span class="hm-weak">([\s\S]*?)<\/span>\s*<\/span>/).matchAll(/style="--c:([^"]*)"><\/i>([^<]*) <b>(\d+)%<\/b>/g)].map(m => m.slice(1));
  ok('and the two chapters furthest behind, in their colours, through e(); a chapter with no questions is not one of them',
     J(weak) === J([['var(--c-rhythm)', 'E(Rhythm)', '25'], ['var(--c-valves)', 'E(Valves & &quot;more&quot;)', '67']]), J(weak));
  const kept = hcalls.length, fresh = homePage({}, { startedCount: () => 0 }); hcalls.length = kept;   // this draw's calls are not the ones held below
  ok('with nothing started yet, no chapter is called behind: it says each lights up as it is answered',
     fresh.includes('<span class="hm-weak hm-new">Each chapter lights up as you answer it.</span>') && !/style="--c:/.test(g1(fresh, /<nav class="home-doors"[^>]*>([\s\S]*?)<\/nav>/)));
  const BACK = '<button class="home-back" data-action="homeOpen" data-page="0">[icon arrow-left icon-sm]<span>Home</span></button>';
  ok('the Brain and Labs pages are the page\'s, each opening with the way Home, handed what was counted here: due, started, the share explored, the share mastered, and today', html.includes('<section class="home-page home-brain" id="homePage1" role="region" aria-label="Brain"><div class="home-page-in">' + BACK + '[BRAIN]</div></section>') && html.includes('<div class="home-page-in">' + BACK + '[LABS]</div></section>')
     && J(hcalls.filter(c => !c.startsWith('pearl'))) === J(['brain [2,4,80,50,{"a":6,"c":4}]', 'labs [2]']), J(hcalls));
  ok('in the layout chosen, through e(), reading when there is a pearl, and paused when the heart is', html.includes('<div class="home-wrap anim-fade atlas-reading" data-home="E(focus)">') && homePage({}, { atlasReading: false }).includes('<div class="home-wrap anim-fade" data-home="E(focus)">') && homePage({}, { atlasPaused: true }).startsWith('<div class="home-pages atlas-paused" id="homePages">'));
  ok('with no pearl being read, what the daily pearl is for, the three steps, and the way to the notes', homePage({}, { atlasReading: false, pearlNow: () => null }).includes('<section class="atlas-intro" id="atlasIntro" aria-labelledby="atlasTitle">') && html.includes('<section class="atlas-intro" id="atlasIntro" hidden aria-labelledby="atlasTitle">') && html.includes('<h1 id="atlasTitle">Make one <br>idea stick.</h1>') && html.includes('<button class="atlas-primary" data-action="goRefs">Open notes[icon arrow-right]</button>') && (html.match(/<strong>(Observe|Explain|Recall)<\/strong>/g) || []).length === 3);
}

head('the pearl');
{
  const html = homePage();
  ok('the card, shown when there is a pearl to read, hidden when not, and none without a pearl', html.includes('<div class="pearl-card pearl-compact" id="pearlCard">') && homePage({}, { atlasReading: false }).includes('<div class="pearl-card pearl-compact" id="pearlCard" hidden>') && !homePage({}, { pearlNow: () => null }).includes('pearl-card'));
  /* Words alone on Home (the owner's choice, December 2026): no note's figure and no chapter's emblem beside them. */
  ok('compact, in words alone: no figure and no emblem on the card', !/has-fig|pearl-fig|pearl-emblem|\[EMBLEM\]|<img|<figure/.test(g1(html, /(<div class="pearl-card[\s\S]*?)\[DAILY\]/)), String((html.match(/has-fig|pearl-fig|pearl-emblem|<img|<figure/) || [''])[0]));
  ok('its chapter, shown beside the tag, through e(), or "From your notes"', html.includes('<span class="pearl-cap" id="pearlCap">E(Valves & &quot;more&quot;)</span>') && homePage({}, { pearlNow: () => ({ concept: 'C' }) }).includes('id="pearlCap">E(From your notes)</span>'));
  ok('another pearl, by pearlNext, only where there are two or more', /<button class="pearl-next" data-action="pearlNext"\s*title="Another pearl" aria-label="Another pearl">\[icon rotate-ccw icon-sm\]<\/button>/.test(html) && /aria-label="Another pearl" disabled>/.test(homePage({}, { pearlAll: () => [1] })));
  ok('what it is about, through e(), or its title where it has no concept', html.includes('<h1 class="pearl-concept" id="pearlConcept" tabindex="-1">E(A <b>rule</b>)</h1>') && homePage({}, { pearlNow: () => ({ title: 'T<x>' }) }).includes('tabindex="-1">E(T<x>)</h1>'));
  ok('the statement as the page\'s ladder lays it out, scrolled by its pearlScroll action', html.includes('<div class="pearl-bodywrap" id="pearlBody" role="region" aria-labelledby="pearlConcept" tabindex="0" data-action="pearlScroll">[LADDER Title]</div>'));
  ok('Show all, by pearlToggleAll, drawn hidden and collapsed: the page shows it once it has measured the statement past its box', html.includes('<button class="pearl-morecue" id="pearlMore" data-action="pearlToggleAll" aria-controls="pearlBody" aria-expanded="false" hidden>[icon chevron-down icon-sm]<span>Show all</span></button>'));
  const acts = h => [...g1(h, /<div class="pearl-actions">([\s\S]*?)<\/div>/).matchAll(/data-action="([^"]*)"/g)].map(m => m[1]);
  /* The owner's marked screenshot (November 2026): Recall, Paragraph and Source are gone, and the way into the note stays. */
  ok('one way on: open the note, by pearlOpen', J(acts(html)) === J(['pearlOpen']), J(acts(html)));
  ok('the note it is from, through e(), as the open button\'s title; or "Your reference notes"', html.includes('title="E(Note <i>7</i>)">Read note [icon arrow-right icon-sm]</button>') && homePage({}, { pearlNow: () => ({ concept: 'C' }) }).includes('title="E(Your reference notes)">Read note'));
  ok('and no recall prompt, paragraph view or source panel left behind', !/pearlPrompt|pearlRecall|pearlReading|pearlSource|Explain it in your own words/.test(html), String((html.match(/pearlPrompt|pearlRecall|pearlReading|pearlSource|Explain it in your own words/) || [''])[0]));
  /* The duo opens with the iPad mini's switch, Pearl and Question (December 2026), drawn only there (home.css). */
  ok('and the question of the day beside it, in one duo that opens with the iPad mini\'s switch and closes after both', /<div class="home-duo" id="homeDuo"><div class="duo-tabs" role="group" aria-label="Show on Home">\n        <button class="duo-tab" type="button" data-action="duoShow" data-view="p" aria-pressed="true">Pearl<\/button>\n        <button class="duo-tab" type="button" data-action="duoShow" data-view="q" aria-pressed="false">Question<\/button>\n      <\/div><div class="pearl-card pearl-compact" id="pearlCard">[\s\S]*<\/div>\n      <\/div>\[DAILY\]<\/div>/.test(html)
     && !homePage({}, { pearlNow: () => null }).includes('home-duo'), String(html.includes('[DAILY]')));
}

head('the hero');
{
  const html = homePage();
  ok('the anatomy and the beating heart are the page\'s two images, each in its place', html.includes('<div class="hero-live atlas-3d">\n      [ATLAS-IMG]\n') && html.includes('<div class="h-beat">[HERO-IMG]</div>'));
  /* The owner's screenshot of December 2026: the hero's heading is the welcome, the greeting for the hour large under a
     small "Welcome back" ("Welcome" for someone new), then the rhythm. Systole's name, the owner's credit (now under the
     name in the header) and the bank's line are gone from it. */
  const heroOf = h => String(g1(h, /<div class="hero-inner">([\s\S]*?)<div class="hero-rhythm-label"/) || '');
  /* The one next step (src/core/nextstep.js, December 2026), between the greeting and the rhythm's name, which changes as
     the rhythm does: under it, the button moved. */
  const stepped = o => homePage({}, Object.assign({ nextStep: () => ({ title: 'Resume <Valves>', detail: '7 of 20', action: 'startChapter', data: { ch: 'Valves & "more"' } }) }, o));
  const BUTTON = '<button type="button" class="hero-next" data-action="startChapter" data-ch="E(Valves & &quot;more&quot;)"><span><b>E(Resume <Valves>)</b> <i>E(7 of 20)</i></span>[icon arrow-right]</button>';
  ok('the next step: one button after the greeting and before the rhythm\'s name, by the step\'s own action, its data, title and detail through e()',
     /<\/div>\s*$/.test(heroOf(stepped()).split(BUTTON)[0]) && heroOf(stepped()).split(BUTTON).length === 2 && !heroOf(stepped()).split(BUTTON)[1].trim(), g1(stepped(), /(<button type="button" class="hero-next"[\s\S]*?<\/button>)/));
  ok('with nothing to add, its title alone; with no step, no button, and the hero not told of one',
     stepped({ nextStep: () => ({ title: 'T', detail: '', action: 'startDue', data: {} }) }).includes('data-action="startDue"><span><b>E(T)</b></span>') && stepped().includes('class="hero-live atlas-3d hero-next-on"')
     && !html.includes('hero-next'));
  /* With no pearl the question and the introduction are one block; a phone stacks Home in the markup's order. */
  const order = h => [h.indexOf('class="home-without-pearl"'), h.indexOf('class="hero-live')], bare = stepped({ pearlNow: () => null }), quiet = homePage({}, { pearlNow: () => null });
  ok('with no pearl, the hero comes before the question where there is a step, and after it where there is none, the question once either way',
     order(bare)[1] < order(bare)[0] && order(bare)[1] > 0 && order(quiet)[0] < order(quiet)[1] && order(quiet)[0] > 0 && [bare, quiet].every(h => h.split('[DAILY]').length === 2), J([order(bare), order(quiet)]));
  const askedFor = []; const first = stepped({ showHello: () => true, nextStep: () => { askedFor.push(1); return null; } });
  ok('and none on the first day, whose one filled button is the welcome\'s: the step is not even asked for', !first.includes('hero-next') && askedFor.length === 0 && first.includes('class="hello-study"'));
  ok('the welcome, then the greeting the page hands over, through e(), as the hero\'s heading',
     html.includes('<div class="hero-greet">Welcome back</div>\n        <div class="hero-h1">E(Good <evening>)</div>')
     && homePage({}, { showHello: () => true }).includes('<div class="hero-greet">Welcome</div>\n        <div class="hero-h1">E(Good <evening>)</div>'), heroOf(html).trim().slice(0, 140));
  ok('and the hero says nothing else: no Systole, no credit, no line of counts', heroOf(html).length > 0
     && !/Systole|Fahad|hero-owner|hero-line|hl-item|questions/.test(heroOf(html)) && !html.includes('class="hero-line"'), heroOf(html).replace(/\s+/g, ' ').slice(0, 140));
  ok('and the rhythm, written in by the page', html.includes('<div class="hero-rhythm-label" id="heroRhythmLabel">&nbsp;</div>'));
  ok('no badge, no switch to the illustration, and no pause beside the heart: its menu has motion', !/hero-live-status|atlasExplore|atlasLandingPause|toggleAtlas3D|The living heart/.test(html) && homePage({}, { atlas3D: false }).includes('<div class="hero-live">'));
  ok('pause or play, by toggleAtlasMotion in the heart\'s menu, as the heart is', homePage({}, { atlasPaused: true }).includes('id="atlasPause" data-action="toggleAtlasMotion" aria-pressed="true">[icon play icon-sm]<span>Play motion</span>') && html.includes('id="atlasPause" data-action="toggleAtlasMotion" aria-pressed="false">[icon pause icon-sm]<span>Pause motion</span>'));
  ok('the heart\'s menu, hidden, opened by toggleHeroMenu: chambers and flow, the lesion, motion, and the model\'s credit', html.includes('<div class="hero-menu" id="heroMenu" role="group" aria-label="Heart model" hidden>') && /id="heroHeartBtn" data-action="toggleHeroMenu"/.test(html) && J(actionsOf(String(g1(html, /(<div class="hero-menu"[\s\S]*?<\/div>)/)))) === J(['toggleHeroMechanics', 'heroLesion', 'toggleAtlasMotion', 'toggleHeroCredit']));
  /* docs/ROADMAP.md, S8: the lesion the heart shows, chosen from the cycle panel's list. */
  const opts = h => [...String(g1(h, /<select id="heroLesion" data-action="heroLesion">([\s\S]*?)<\/select>/)).matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)].map(m => [m[1], m[3], !!m[2]]);
  ok('and the lesion it shows: an option for each, its name through e(), the chosen one selected',
     J(opts(homePage({}, { heroLesion: 'as' }))) === J([['E(normal)', 'E(Normal)', false], ['E(as)', 'E(AS &quot;x&quot;)', true], ['E(ar)', 'E(AR)', false]]), J(opts(homePage({}, { heroLesion: 'as' }))));
  ok('and none offered by a page with no lesions to offer', !homePage({}, { PHYSIO_LESIONS: undefined }).includes('heroLesion') && !homePage({}, { PHYSIO_LESIONS: undefined }).startsWith('THREW'));
  ok('chambers and flow pressed only with the cutaway on', homePage({}, { heroCutaway: true }).includes('id="heroMechanics" data-action="toggleHeroMechanics"\n          aria-pressed="true"') && html.includes('aria-pressed="false">[icon layers icon-sm]<span>Chambers and flow</span>'));
}

head('no session strip, and no bank line in the hero');
{
  /* The owner took the strip away (November 2026): its counts are the Brain page's, its button the plans in Chapters
     and the review on Brain. */
  const html = homePage();
  /* What the line says, item by item: each item's number and the word after it. */
  const all = [html, homePage({}, { dueQuestions: () => [] }), homePage({}, { dueQuestions: () => [], startedCount: () => 0 }), homePage({}, { showHello: () => true })];
  homeModule.HERO_MEDICAL_ASSET = true;
  const medical = homePage();
  delete homeModule.HERO_MEDICAL_ASSET;
  /* No icons under the mechanical heart (the owner's choice, December 2026): the model is its own pause button, and its
     choice, motion and credit are in Settings (Home heart; the credit is held there by verify-heroheart-pure). */
  ok('a configured medical model has a native viewer slot, and is its own pause button with no icon bar under it',
    medical.includes('id="heroMedicalHeart"') && /<button type="button" class="hero-medical-tap" id="medicalPause" data-action="toggleAtlasMotion" aria-label="Pause motion"><\/button>/.test(medical)
    && !medical.includes('hero-medical-bar') && !medical.includes('Brian Trepanier') && !medical.includes('<iframe')
    && !html.includes('id="heroMedicalHeart"'));
  ok('Home omits the hero study shortcut', all.every(h => !/hero-study|Continue studying|atlas-session|observatory-/.test(h)));
  /* The bank's line left the hero with the owner's screenshot of December 2026: its counts are the Brain page's. */
  ok('the hero has no line of counts, started or not, answered today or not', all.concat(homePage({ daily: {} }, { startedCount: () => 0 })).every(h => !h.includes('hero-line') && !h.includes('hl-item')));
  ok('mastery is the chapters\' weighed by their size: (0.666×3 + 0.25×2 + 0×0) of 5 is 50%, handed to the Brain page', (hcalls.length = 0, homePage(), hcalls.some(c => c.startsWith('brain [2,4,80,50,'))), J(hcalls));
  ok('for someone new, the bank size and a way to show the daily question', homePage({}, { showHello: () => true }).includes('<i>Explore 5 questions by chapter.') && homePage({}, { showHello: () => true }).includes('<button class="hello-x" data-action="dismissHello">Show today’s question</button>') && !html.includes('homeHello'));
  const withoutPearl=homePage({}, { showHello: () => true, pearlNow: () => null });
  ok('without a pearl, the chapter shortcut comes before the daily question on phones',
     withoutPearl.includes('data-action="goStudy"') && withoutPearl.indexOf('data-action="goStudy"') < withoutPearl.indexOf('[DAILY]'));
}

head('what was last done in the Labs');
{
  const recent = [{ go: 'goPractice', what: 'Practice Lab', did: '9 of 12 right', when: 'today' }, { go: 'goSessions', what: 'Mock block', did: '7 of 10 right · A & B', when: '3 days ago' }];
  const none = labs(), some = labs({}, 0, { recent });
  ok('with nothing done there is no heading and no box', !none.startsWith('THREW') && !/Recent activity|lab-recent/.test(none));
  const rows = [...some.matchAll(/<button type="button" data-action="([^"]*)"><b>([^<]*)<\/b><span>([^<]*)<\/span><i>([^<]*)<\/i><\/button>/g)].map(m => m.slice(1));
  ok('else a line each under the study tools, last on the page, which goes there: what, how it went, and when', J(rows) === J([['goPractice', 'Practice Lab', 'E(9 of 12 right)', 'today'], ['goSessions', 'Mock block', 'E(7 of 10 right · A & B)', '3 days ago']]) && some.indexOf('Recent activity') > some.indexOf('goAnnotations') && /<\/i><\/button><\/div>$/.test(some), J(rows));
}

head('it reads what it is given and changes nothing');
const KIT_READS = new Set(), S_READS = new Set();
{
  const wrote = [];
  const watched = (o, into, name) => new Proxy(o, {
    get(t, k) { if (typeof k === 'string') into.add(k); return t[k]; },
    set(t, k) { wrote.push(name + ' set ' + String(k)); return true; },
    deleteProperty(t, k) { wrote.push(name + ' delete ' + String(k)); return true; },
    defineProperty(t, k) { wrote.push(name + ' define ' + String(k)); return true; },
  });
  const none = () => new Set();
  const outs = [null, { ids: ['a'] }].map(mock => run(() => M.labsHtml(watched({ screen: 'home', mock: mock && watched(mock, none(), 'block'), mocks: [], homeLayout: 'signal' }, S_READS, 'S'), watched(CH.slice(), none(), 'CHAPTERS'), 7,
    watched(kitOf({ REF: watched([{}, {}], none(), 'REF'), Memory: watched({ count: () => 6 }, none(), 'Memory') }), KIT_READS, 'kit'))));
  const names = s => [...s].sort().join(' ');
  ok('of the state it reads whether a block is open, and nothing else', !outs.some(o => o.startsWith('THREW')) && names(S_READS) === 'mock', names(S_READS) + ' · ' + outs.map(o => o.slice(0, 30)).join(' | '));
  ok('of the kit, seven names', names(KIT_READS) === 'Memory REF TOTAL_Q e hearts icon recent', names(KIT_READS));
  ok('it sets, deletes and defines nothing on the state, the block, the chapters, the notes, the memory or the kit', wrote.length === 0, wrote.join(', ') || 'nothing');
  const deep = o => { if (o && typeof o === 'object') { Object.values(o).forEach(deep); Object.freeze(o); } return o; };
  const frozen = run(() => M.labsHtml(deep({ mock: { ids: ['a'] } }), deep(CH.slice()), 7, deep(kitOf())));
  ok('given everything frozen, it draws the same page', !frozen.startsWith('THREW') && frozen === labs({ mock: { ids: ['a'] } }) && frozen.includes('A mock block is open'), frozen.slice(0, 60));
}
const HK_READS = new Set(), HS_READS = new Set();
{
  const wrote = [];
  const watched = (o, into, name) => new Proxy(o, {
    get(t, k) { if (typeof k === 'string') into.add(k); return t[k]; },
    set(t, k) { wrote.push(name + ' set ' + String(k)); return true; },
    deleteProperty(t, k) { wrote.push(name + ' delete ' + String(k)); return true; },
    defineProperty(t, k) { wrote.push(name + ' define ' + String(k)); return true; },
  });
  const none = () => new Set();
  const outs = [true, false].map(hello => run(() => M.homeHtml(watched(Object.assign({ screen: 'home', srs: {}, mock: null }, JSON.parse(J(HS)), { daily: watched(JSON.parse(J(HS.daily)), none(), 'daily') }), HS_READS, 'S'),
    watched(BCH.slice(), none(), 'CHAPTERS'), watched(homeKit({ showHello: () => hello, pearlNow: () => watched(Object.assign({}, PEARL), none(), 'pearl'), POOL: watched(BPOOL.slice(), none(), 'POOL') }), HK_READS, 'kit'))));
  const names = s => [...s].sort().join(' ');
  ok('the Home page reads, of the state, the session\'s score, the days and the layout, and nothing else', !outs.some(o => o.startsWith('THREW')) && names(HS_READS) === 'daily homeLayout sessionCorrect sessionTotal', names(HS_READS));
  ok('of its kit, twenty-seven names', names(HK_READS) === 'ATLAS_IMG CH_COLORS HERO_IMG PHYSIO_LESIONS POOL TOTAL_Q atlas3D atlasPaused atlasReading buildBrain buildLabs buildProgress dailyHtml dueQuestions e greet heroCutaway heroLesion icon masteryFor nextStep pearlAll pearlLadder pearlNow showHello startedCount todayISO', names(HK_READS));
  ok('it sets, deletes and defines nothing on the state, the days, the chapters, the pool, the pearl or the kit', wrote.length === 0, wrote.join(', ') || 'nothing');
  const deep = o => { if (o && typeof o === 'object') { Object.values(o).forEach(deep); Object.freeze(o); } return o; };
  ok('given everything frozen, it draws the same', run(() => M.homeHtml(deep(JSON.parse(J(HS))), deep(BCH.slice()), deep(homeKit({ pearlNow: () => deep(Object.assign({}, PEARL)) })))) === homePage());
}
const BK_READS = new Set(), BS_READS = new Set(), ART_READS = new Set(), INFO_READS = new Set();
{
  const wrote = [];
  const watched = (o, into, name) => new Proxy(o, {
    get(t, k) { if (typeof k === 'string') into.add(k); return t[k]; },
    set(t, k) { wrote.push(name + ' set ' + String(k)); return true; },
    deleteProperty(t, k) { wrote.push(name + ' delete ' + String(k)); return true; },
    defineProperty(t, k) { wrote.push(name + ' define ' + String(k)); return true; },
  });
  const none = () => new Set();
  const page = run(() => M.brainHtml(watched({ screen: 'home', srs: watched(JSON.parse(J(BS.srs)), none(), 'srs'), practice: watched(JSON.parse(J(BS.practice)), none(), 'practice'), mock: null, homeLayout: 'signal' }, BS_READS, 'S'),
    watched(BCH.slice(), none(), 'CHAPTERS'), watched({ [BCH[0]]: '#112233' }, none(), 'CH_COLORS'), 2, 4, 80, 30, watched({ a: 5, c: 3 }, none(), 'today'), watched(brainKit({ POOL: watched(BPOOL.map(q => watched(q, none(), 'question')), none(), 'POOL') }), BK_READS, 'kit')));
  const L = JSON.parse(J(LAY)), wL = watched(Object.assign(L, { nodes: watched(L.nodes.map(n => watched(n, none(), 'node')), none(), 'nodes'), edges: watched(L.edges, none(), 'edges') }), none(), 'layout');
  const artOut = run(() => M.brainArtHtml(watched({ 'Valves & <b>': '#112233' }, none(), 'CH_COLORS'), watched(artKit({ brainLayoutNow: () => wL, brainSel: 2 }), ART_READS, 'kit')));
  const infoOut = run(() => M.brainInfoHtml(watched({ brainArtL: watched({ sig: 'x', L: wL }, none(), 'brainArtL'), brainSel: 0, BRAIN_STATE_LABEL: LABEL, e: String, icon: () => '' }, INFO_READS, 'kit')));
  const names = s => [...s].sort().join(' ');
  ok('the Brain page reads the exam date and the scheduled and practised cards', !page.startsWith('THREW') && names(BS_READS) === 'examDate practice srs', names(BS_READS) + ' · ' + page.slice(0, 40));
  ok('of its kit, eleven names; the art, six; the info, five', names(BK_READS) === 'POOL TOTAL_Q avgRetention brainInfoHtml buildBrainArt chIcon chInk e icon masteryFor todayISO' && names(ART_READS) === 'BRAIN_STATE_LABEL BRAIN_TUNE BrainMap brainLayoutNow brainSel e' && names(INFO_READS) === 'BRAIN_STATE_LABEL brainArtL brainSel e icon',
     names(BK_READS) + ' | ' + names(ART_READS) + ' | ' + names(INFO_READS));
  ok('none of the three sets, deletes or defines anything on what it is given, the layout and its neurons included', wrote.length === 0 && !artOut.startsWith('THREW') && !infoOut.startsWith('THREW'), wrote.join(', ') || 'nothing');
  const deep = o => { if (o && typeof o === 'object') { Object.values(o).forEach(deep); Object.freeze(o); } return o; };
  const fz = deep(JSON.parse(J(LAY)));
  ok('given everything frozen, each draws the same', run(() => M.brainHtml(deep(JSON.parse(J(BS))), deep(BCH.slice()), deep({ [BCH[0]]: '#112233' }), 2, 4, 80, 30, deep({ a: 5, c: 3 }), deep(brainKit()))) === brainPage()
     && run(() => M.brainArtHtml(deep({ 'Valves & <b>': '#112233' }), artKit({ brainLayoutNow: () => fz, brainSel: 2, BRAIN_TUNE: deep({ MAX_SPARKS: 5 }) }))) === art({ brainSel: 2 })
     && run(() => M.brainInfoHtml(deep({ brainArtL: { sig: 'x', L: fz }, brainSel: 0, BRAIN_STATE_LABEL: LABEL, e: s => 'E(' + s + ')', icon: (n, c) => '[icon ' + n + (c ? ' ' + c : '') + ']' }))).includes('recall 91% today'));
}

head('the pearl\'s steps, and a key on its figure');
{
  /* A Pearl of the test's own: lesson() hands back the steps written here, so what each step becomes is worked out by
     hand (the harness below draws a real pearl through the real Pearl). */
  const P = (steps, throws) => ({ lesson: t => { if (throws) throw new Error('no'); return steps; }, FAMILY: { 'Key point': 'core', 'Key fact': 'core', Cause: 'why', Avoid: 'act' }, mark: x => 'MARK(' + x + ')' });
  const kit = (pearl) => ({ Pearl: pearl, e: x => 'E(' + x + ')', icon: (n, c) => '[icon ' + n + ' ' + c + ']' });
  const L = (steps, throws) => run(() => M.pearlLadderHtml({ text: 'the text' }, kit(P(steps, throws))));
  ok('fewer than two steps, or none it could find, is the statement as written, its numbers marked',
     L([]) === '<p class="pearl-body pearl-in">MARK(E(the text))</p>' && L([{ label: 'Cause', text: 'one' }]) === L([]) && L(null, true) === L([]), L([]));
  const two = L([{ label: 'Cause', lead: 'Why:', text: 'stiff LV' }, { label: 'Avoid', text: 'nitrates' }]);
  const li = two.split('<li ').slice(1);
  ok('two or more are a numbered list, each step in its family with its name', /^<ol class="pearl-steps pearl-in">/.test(two) && li.length === 2
     && /^class="pearl-step" data-kind="why" data-label="E\(Cause\)" style="--i:0"><span class="pearl-n">1<\/span>/.test(li[0])
     && /^class="pearl-step" data-kind="act" data-label="E\(Avoid\)" style="--i:1"><span class="pearl-n">2<\/span>/.test(li[1]), li.map(t => t.slice(0, 90)).join(' | '));
  ok('each says what it is with its icon, then its lead if it has one, then its words with their numbers marked',
     li[0].includes('<span class="pearl-role">[icon zap icon-sm]E(Cause)</span>') && li[0].includes('<em class="pearl-lead">E(Why:)</em> MARK(E(stiff LV))')
     && li[1].includes('<span class="pearl-role">[icon x-circle icon-sm]E(Avoid)</span>') && !li[1].includes('pearl-lead') && li[1].includes('MARK(E(nitrates))'), li[0].slice(90, 260));
  const odd = L([{ label: 'Whatever', text: 'a' }, { label: '', text: 'b' }, { text: 'c' }]).split('<li ').slice(1);
  ok('a step with a name it has no icon for is the key point when first, and a key fact after',
     odd.length === 3 && odd[0].includes('data-label="E(Key point)"') && odd[0].includes('[icon target icon-sm]') && odd[1].includes('data-label="E(Key fact)"') && odd[2].includes('[icon check-circle icon-sm]'),
     odd.map(t => (t.match(/data-label="[^"]*"/) || [''])[0]).join(' '));

  /* The pearl's figure and its keys went when the pearl on Home became words alone (December 2026). */
  /* Read with its comments blanked: the shell explains itself, and quotes what is looked for. */
  const pg = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = t => pg.split(t).length - 1;
  const lines = ["function pearlLadder(p){ return HomeScreen.pearlLadderHtml(p,{Pearl:typeof Pearl!=='undefined'?Pearl:null,e,icon}); }"];
  ok('the page\'s pearlLadder() is one line, the page keeps no table of kinds, and nothing of the pearl\'s figure is left',
     lines.every(l => n(l) === 1) && n('function pearlLadder(') === 1 && n('PEARL_KINDS') === 0 && n("'Key point':icon(") === 0
     && n('pearlFigure') === 0 && n('pearlEmblem') === 0 && n('openPearlFigure') === 0 && !/figureKey/.test(blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'home.js'), 'utf8'))),
     lines.filter(l => n(l) !== 1).join(' | ') || 'both');
}

head('the greeting and the welcome, moved from the page (docs/ROADMAP.md, E1 part 5d)');
{
  const call = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  /* An env over a state, a log and a store of this file's, writing down each name it is asked for and each key read. */
  const envOf = (o = {}) => {
    const asked = [], read = [];
    const raw = {
      state: () => { if (o.stateThrows) throw new Error('no S'); return { srs: o.srs }; },
      log: () => { if (o.logThrows) throw new Error('LOG in its dead zone'); return o.log; },
      storage: () => { if (o.storeGone) throw new Error('SecurityError'); return { getItem: k => { read.push(k); if (o.getThrows) throw new Error('no'); return o.stored === undefined ? null : o.stored; } }; },
      hour: () => o.hour, greeting: h => 'greeting for ' + h };
    return { env: new Proxy(raw, { get: (t, k) => { asked.push(String(k)); return t[k]; } }), asked, read };
  };
  const g = envOf({ hour: 21 });
  ok('greet(): the greeting for the hour the clock gives, and nothing else asked', call(() => M.greet(g.env)) === 'greeting for 21' && J(g.asked) === J(['greeting', 'hour']), J(g.asked));
  const seen = o => { const w = envOf(o); return [call(() => M.helloSeen(w.env)), w.read]; };
  ok('helloSeen(): the welcome dismissed when the store holds "1" under accsap12.welcomed, and only then',
     J(seen({ stored: '1' })) === J([true, ['accsap12.welcomed']]) && seen({}).join() === 'false,accsap12.welcomed' && seen({ stored: '0' })[0] === false && seen({ stored: '' })[0] === false, J([seen({ stored: '1' }), seen({})]));
  ok('and counted as dismissed when the store cannot be read, or cannot be reached', seen({ getThrows: true })[0] === true && seen({ storeGone: true })[0] === true);
  const hello = o => { const w = envOf(o); return [call(() => M.showHello(w.env)), w.asked.filter(k => k !== 'storage')]; };
  ok('showHello(): someone new, not yet welcomed, with no cards and no reviews, is welcomed',
     J(hello({ srs: {}, log: [] })) === J([true, ['state', 'log']]) && hello({})[0] === true && hello({ srs: {} })[0] === true, J([hello({ srs: {}, log: [] }), hello({})]));
  ok('once welcomed, no welcome, and neither the state nor the log is asked', J(hello({ stored: '1', srs: {}, log: [] })) === J([false, []]) && J(hello({ storeGone: true })) === J([false, []]), J(hello({ stored: '1' })));
  ok('a card scheduled, or a review logged, means no welcome', hello({ srs: { q1: {} } })[0] === false && J(hello({ srs: { q1: {} }, log: [1] })[1]) === J(['state']) && hello({ srs: {}, log: [{ q: 'x' }] })[0] === false,
     J([hello({ srs: { q1: {} } }), hello({ srs: {}, log: [{}] })]));
  /* envOf's state is asked by name here, for the hearts are not one of what it makes. */
  const heartOnly = { state: () => ({ srs: {}, hearts: { as: {} } }), storage: () => ({ getItem: () => null }), log: () => [] };
  ok('nor does a heart of Echo Studio on the schedule, or Home would hide the review it is due', M.showHello(heartOnly) === false && M.showHello(Object.assign({}, heartOnly, { state: () => ({ srs: {}, hearts: {} }) })) === true);
  ok('a state or a log that cannot be read is let be, as the page let it be', hello({ stateThrows: true, log: [] })[0] === true && hello({ srs: {}, logThrows: true })[0] === true && hello({ stateThrows: true, log: [1] })[0] === false,
     J([hello({ stateThrows: true, log: [] }), hello({ srs: {}, logThrows: true })]));

  /* The page's lines: the three names one line each, HOME_ENV over the page's names, the bodies gone. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'), page = blankComments(raw), n = t => page.split(t).length - 1;
  const SLOT = '@@SLOT[src:src/app/home.js]@@';
  const LINES = ['function greet(){ return HomeScreen.greet(HOME_ENV); }', 'function helloSeen(){ return HomeScreen.helloSeen(HOME_ENV); }', 'function showHello(){ return HomeScreen.showHello(HOME_ENV); }'];
  ok('greet(), helloSeen() and showHello() are one line each over HOME_ENV, each declared once', LINES.every(l => n(l) === 1) && ['greet', 'helloSeen', 'showHello'].every(f => n('function ' + f + '(') === 1), LINES.map(l => n(l)).join(' '));
  /* HOME_ENV opens with the five names greet() and the welcome read; part 5f added Home's own after them (held below). */
  const ENV = "const HOME_ENV={state:()=>S,log:()=>typeof LOG!=='undefined'?LOG:undefined,storage:()=>localStorage,hour:()=>new Date().getHours(),\n  greeting:h=>TextKit.greeting(h),";
  ok('HOME_ENV is written once, opening as here, below the module\'s slot and above buildHome()', n(ENV) === 1 && n('const HOME_ENV=') === 1 && page.indexOf(ENV) > page.indexOf(SLOT) && page.indexOf(ENV) < page.indexOf('function buildHome(){'), String(n('const HOME_ENV=')));
  const GONE = ["localStorage.getItem('accsap12.welcomed')", 'Object.keys(S.srs).length) return false', "typeof LOG!=='undefined'&&LOG&&LOG.length", 'TextKit.greeting(new Date().getHours())'];
  ok('and their bodies are no longer the page\'s', GONE.every(t => n(t) === 0), GONE.map(t => t.slice(0, 20) + ':' + n(t)).join(' '));
  /* HOME_ENV from the page's own line, over stand-ins of the page's names: a context with a LOG, and one with none. */
  const at = page.indexOf('const HOME_ENV={');
  const envSrc = at < 0 ? 'var HOME_ENV={};' : raw.slice(at, page.indexOf('};', at) + 2).replace(/^const /, 'var ');
  const mk = withLog => { const c = { S: { s: 1 }, localStorage: { ls: 1 }, TextKit: { greeting: h => 'TK ' + h }, Date: class { getHours() { return 7; } } }; if (withLog) c.LOG = ['r']; vm.createContext(c);
    try { vm.runInContext(envSrc, c); } catch (err) { c.err = err.message; } return c; };
  const c1 = mk(true), c2 = mk(false), E1 = c1.HOME_ENV || {}, E2 = c2.HOME_ENV || {};
  ok('HOME_ENV lends the page\'s S, LOG, localStorage, the clock\'s hour and TextKit\'s greeting, each as it is when asked',
     call(() => E1.state()) === c1.S && call(() => E1.log()) === c1.LOG && call(() => E1.storage()) === c1.localStorage && call(() => E1.hour()) === 7 && call(() => E1.greeting(9)) === 'TK 9'
       && (vm.runInContext('S={t:2}', c1), call(() => E1.state()).t === 2), String(c1.err || 'read'));
  ok('and where the page has no LOG, log() is undefined rather than an error', call(() => E2.log()) === undefined && !c2.err, String(call(() => E2.log())));
}

head('the Brain page\'s own, moved from the page (docs/ROADMAP.md, E1 part 5e)');
{
  const call = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  const spy = (raw, asked) => new Proxy(raw, { get: (t, k) => { asked.push(String(k)); return t[k]; } });
  const a = call(() => M.brainState()), b = call(() => M.brainState());
  ok('brainState() is { art: null }, a fresh one each time', J(a) === J({ art: null }) && a !== b, J(a));
  { const asked = [], got = [], S = { srs: { q: 1 }, practice: { p: 1 } }, POOL = [{ id: 'q' }], CHS = ['One'];
    const env = spy({ state: () => S, pool: () => POOL, chapters: () => CHS, today: () => '2026-11-17', per: () => 16, progressStats: () => ({ brain: (...x) => { got.push(x); return 'UNITS'; } }) }, asked);
    const u = call(() => M.brainUnits(env));
    ok('brainUnits(): ProgressStats.brain over the bank, the chapters, the schedule, the practice, today and BRAIN_PER, and what it gives',
       u === 'UNITS' && got.length === 1 && got[0][0] === POOL && got[0][1] === CHS && got[0][2] === S.srs && got[0][3] === S.practice && got[0][4] === '2026-11-17' && got[0][5] === 16 && got[0].length === 6, J(got));
    ok('and it asks the env for those six and nothing else', J([...new Set(asked)].sort()) === J(['chapters', 'per', 'pool', 'progressStats', 'state', 'today']), J([...new Set(asked)].sort())); }
  { /* Neurons whose sections say a state and a recall; a BrainMap that counts its layouts and hands back a fresh one each time. */
    let units = [{ sections: [{ state: 'solid', recall: 0.9 }, { state: 'new', recall: null }] }];
    const asked = [], laid = [];
    const env = spy({ units: () => units, brainMap: () => ({ brainLayout: u => { laid.push(u); return { n: laid.length }; } }) }, asked);
    const st = M.brainState();
    const L1 = call(() => M.brainLayout(st, env)), L2 = call(() => M.brainLayout(st, env));
    ok('brainLayout(): laid out by BrainMap over the page\'s neurons, kept in the state with what they showed, and returned',
       L1 && L1.n === 1 && laid[0] === units && st.art && st.art.L === L1 && st.art.sig === J([['solid0.9', 'new']]), J(st.art));
    ok('drawn again over neurons that show the same, BrainMap is not asked again and the same layout comes back', L2 === L1 && laid.length === 1, String(laid.length));
    units = [{ sections: [{ state: 'solid', recall: 0.9 }, { state: 'new', recall: null }] }];
    ok('new neurons that show the same are the same: still not laid out again', call(() => M.brainLayout(st, env)) === L1 && laid.length === 1, String(laid.length));
    const steps = [['a section\'s state', () => { units = [{ sections: [{ state: 'fading', recall: 0.9 }, { state: 'new', recall: null }] }]; }],
      ['a section\'s recall', () => { units = [{ sections: [{ state: 'fading', recall: 0.7 }, { state: 'new', recall: null }] }]; }],
      ['a neuron more', () => { units = units.concat([{ sections: [] }]); }], ['the layout cleared', () => { st.art = null; }]];
    const moved = steps.map(([label, change]) => { const n = laid.length; change(); const r = call(() => M.brainLayout(st, env)); return [label, laid.length - n, r === st.art.L]; });
    ok('laid out again, once, when a section\'s state or recall changes, a neuron is added, or the layout is cleared', moved.every(m => m[1] === 1 && m[2]), J(moved));
    ok('it asks the env for the neurons and BrainMap, and nothing else', J([...new Set(asked)].sort()) === J(['brainMap', 'units']), J([...new Set(asked)].sort())); }
  { const asked = [], COLS = { One: '#112233' }, AK = artKit({ brainSel: 1 });
    const out = call(() => M.brainArt(spy({ colors: () => COLS, artKit: () => AK }, asked)));
    ok('brainArt(): brainArtHtml() over the chapters\' accents and the page\'s art kit, asking for nothing else', out === M.brainArtHtml(COLS, AK) && out.length > 0 && J(asked) === J(['colors', 'artKit']), J(asked)); }
  { const asked = [], S = { srs: {}, practice: {}, examDate: null }, CHS = ['One'], COLS = {}, PK = { POOL: [], TOTAL_Q: 0, avgRetention: () => 0, masteryFor: () => 0, todayISO: () => '2026-11-17',
      chInk: x => x, chIcon: () => '', buildBrainArt: () => '[ART]', brainInfoHtml: () => '[INFO]', e: String, icon: () => '' };
    const out = call(() => M.brainPage(spy({ state: () => S, chapters: () => CHS, colors: () => COLS, pageKit: () => PK }, asked), 1, 2, 50, 37, { a: 3, c: 2 }));
    ok('brainPage(): brainHtml() over the state, the chapters, their accents, the counts handed on and the page\'s page kit',
       out === M.brainHtml(S, CHS, COLS, 1, 2, 50, 37, { a: 3, c: 2 }, PK) && out.includes('[ART]') && J(asked.sort()) === J(['chapters', 'colors', 'pageKit', 'state']), J(asked)); }

  /* The page's lines. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'), page = blankComments(raw), n = t => page.split(t).length - 1;
  const SLOT = '@@SLOT[src:src/app/home.js]@@';
  const LINES = ['function brainUnits(){ return HomeScreen.brainUnits(BRAIN_ENV); }', 'function brainLayoutNow(){ return HomeScreen.brainLayout(BRAIN_STATE,BRAIN_ENV); }',
    'const BRAIN_STATE=HomeScreen.brainState();', "Object.defineProperties(window,{brainArtL:{get(){ return BRAIN_STATE.art; },set(v){ BRAIN_STATE.art=v; },configurable:true}});"];
  ok('brainUnits() and brainLayoutNow() are one line each; the layout is BRAIN_STATE, made by the module, and brainArtL a view of it, all below the slot',
     LINES.every(l => n(l) === 1 && page.indexOf(l) > page.indexOf(SLOT)) && ['brainUnits', 'brainLayoutNow'].every(f => n('function ' + f + '(') === 1), LINES.map(l => n(l)).join(' '));
  ok('and the page declares no brainArtL of its own, nor writes it', !/(let|var|const)\s+brainArtL\b/.test(page) && !/[^.\w$]brainArtL\s*=[^=]/.test(page) && n('BrainMap.brainLayout(') === 0, String(n('BrainMap.brainLayout(')));
  const ENV = "const BRAIN_ENV={state:()=>S,pool:()=>POOL,chapters:()=>CHAPTERS,colors:()=>CH_COLORS,today:()=>todayISO(),per:()=>BRAIN_PER,\n"
    + "  progressStats:()=>ProgressStats,brainMap:()=>typeof BrainMap!=='undefined'?BrainMap:undefined,units:()=>brainUnits(),\n"
    + "  pageKit:()=>({POOL,TOTAL_Q,avgRetention,masteryFor,todayISO,chInk,chIcon,buildBrainArt,brainInfoHtml,e,icon}),\n"
    + "  artKit:()=>({BrainMap:typeof BrainMap!=='undefined'?BrainMap:undefined,brainLayoutNow,brainSel,BRAIN_TUNE,BRAIN_STATE_LABEL,e})};";
  ok('BRAIN_ENV is written once, as here, below the slot', n(ENV) === 1 && n('const BRAIN_ENV=') === 1 && page.indexOf(ENV) > page.indexOf(SLOT), String(n('const BRAIN_ENV=')));
  /* BRAIN_ENV from the page's own line over stand-ins of the page's names: a page with BrainMap, and one without. */
  const at = page.indexOf('const BRAIN_ENV={'), envSrc = at < 0 ? 'var BRAIN_ENV={};' : raw.slice(at, page.indexOf('})};', at) + 4).replace(/^const /, 'var ');
  const KIT = ['POOL', 'TOTAL_Q', 'avgRetention', 'masteryFor', 'todayISO', 'chInk', 'chIcon', 'buildBrainArt', 'brainInfoHtml', 'e', 'icon', 'brainLayoutNow', 'brainSel', 'BRAIN_TUNE', 'BRAIN_STATE_LABEL'];
  const mk = withMap => { const c = { S: { s: 1 }, CHAPTERS: ['c'], CH_COLORS: { c: 1 }, BRAIN_PER: 16, ProgressStats: { ps: 1 }, todayISO: () => 'TODAY', brainUnits: () => 'UNITS' };
    KIT.forEach(k => { if (!(k in c)) c[k] = { kit: k }; }); if (withMap) c.BrainMap = { bm: 1 }; vm.createContext(c); try { vm.runInContext(envSrc, c); } catch (err) { c.err = err.message; } return c; };
  const c1 = mk(true), c2 = mk(false), E1 = c1.BRAIN_ENV || {}, E2 = c2.BRAIN_ENV || {};
  ok('BRAIN_ENV lends the page\'s S, POOL, CHAPTERS, CH_COLORS, todayISO(), BRAIN_PER, ProgressStats, BrainMap and brainUnits()',
     call(() => E1.state()) === c1.S && call(() => E1.pool()) === c1.POOL && call(() => E1.chapters()) === c1.CHAPTERS && call(() => E1.colors()) === c1.CH_COLORS && call(() => E1.today()) === 'TODAY'
       && call(() => E1.per()) === 16 && call(() => E1.progressStats()) === c1.ProgressStats && call(() => E1.brainMap()) === c1.BrainMap && call(() => E1.units()) === 'UNITS', String(c1.err || 'read'));
  const pk = call(() => E1.pageKit()), ak = call(() => E1.artKit()), ak2 = call(() => E2.artKit());
  ok('its page kit is the eleven names the Brain page reads, and its art kit the six the art reads, each the page\'s own as it stands',
     J(Object.keys(pk).sort()) === J([...BK_READS].sort()) && Object.keys(pk).every(k => pk[k] === c1[k]) && J(Object.keys(ak).sort()) === J([...ART_READS].sort()) && ak.BrainMap === c1.BrainMap && ak.brainSel === c1.brainSel,
     J([Object.keys(pk).length, Object.keys(ak).length]));
  ok('and where BrainMap is not loaded, brainMap() and the art kit\'s BrainMap are undefined rather than an error', !c2.err && call(() => E2.brainMap()) === undefined && !!ak2 && typeof ak2 === 'object' && ak2.BrainMap === undefined && 'BrainMap' in ak2, String(c2.err || (typeof ak2 === 'object' ? 'read' : ak2)));
}

head('the Home page\'s own, moved from the page (docs/ROADMAP.md, E1 part 5f)');
{
  const call = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  const spy = (raw, asked) => new Proxy(raw, { get: (t, k) => { asked.push(String(k)); return t[k]; } });
  const a = call(() => M.homeState()), b = call(() => M.homeState());
  ok('homeState() is { reading: true, current: null, picked: null }, a fresh one each time: a pearl to read before the first drawing, as the page\'s let was', J(a) === J({ reading: true, current: null, picked: null }) && a !== b, J(a));
  const P1 = { concept: 'One' }, P2 = { concept: 'Two' };
  const pick = (o = {}) => { const asked = [], picks = []; const st = Object.assign(M.homeState(), o.st || {});
    const env = spy({ pearlAll: () => (o.all === undefined ? [P1, P2] : o.all), pearl: () => (o.noPearl ? undefined : { pick: (all, prev) => { picks.push([all.length, prev]); if (o.throws) throw new Error('no'); return all[1]; } }) }, asked);
    return { got: call(() => M.pearlNow(st, env)), st, asked, picks }; };
  const fresh = pick();
  ok('pearlNow(): with none up, Pearl.pick over the pearls with nothing to avoid, kept as the one up and as Home\'s own pick',
     fresh.got === P2 && fresh.st.current === P2 && fresh.st.picked === P2 && J(fresh.picks) === J([[2, null]]) && J(fresh.asked) === J(['pearlAll', 'pearl']), J([fresh.picks, fresh.asked]));
  const up = pick({ st: { current: P1, picked: null } });
  ok('with one up, that one, and nothing asked: not the pearls, not Pearl, and Home\'s pick left as it was', up.got === P1 && up.st.picked === null && J(up.asked) === J([]), J(up.asked));
  const none = pick({ all: [] });
  ok('with no notes, no card: null, and nothing kept', none.got === null && none.st.current === null && none.st.picked === null && J(none.asked) === J(['pearlAll']), J(none));
  const threw = pick({ throws: true }), missing = pick({ noPearl: true });
  ok('a Pearl.pick that throws, or no Pearl at all, takes the first pearl, kept as both', threw.got === P1 && threw.st.picked === P1 && missing.got === P1 && missing.st.current === P1 && missing.st.picked === P1, J([threw.got, missing.got]));
  { const asked = []; const r = call(() => M.avgRetention(spy({ retention: () => ({ percent: 73, count: 4 }) }, asked)));
    ok('avgRetention(): the percent of the page\'s retention summary, and nothing else asked', r === 73 && J(asked) === J(['retention']), J([r, asked])); }
  { const order = [], S = { sessionTotal: 0, sessionCorrect: 0, daily: {}, homeLayout: 'signal' }, st = M.homeState();
    const kit = homeKit({});
    const env = { state: () => S, chapters: () => BCH, pearlNow: () => { order.push('pearlNow'); return PEARL; }, homeKit: () => { order.push('kit, reading ' + st.reading); return Object.assign({}, kit, { atlasReading: st.reading }); } };
    const html = call(() => M.home(st, env));
    ok('home(): whether there is a pearl is decided first and kept, then the kit asked for, which holds it',
       J(order) === J(['pearlNow', 'kit, reading true']) && st.reading === true, J(order));
    ok('and the screen is homeHtml() over the state, the chapters and that kit', typeof html === 'string' && html === M.homeHtml(S, BCH, Object.assign({}, kit, { atlasReading: true })) && html.includes('pearl-card'), String(html).slice(0, 60));
    const st2 = M.homeState(), order2 = [];
    call(() => M.home(st2, { state: () => S, chapters: () => BCH, pearlNow: () => null, homeKit: () => { order2.push('kit, reading ' + st2.reading); return kit; } }));
    ok('with no pearl, the reading is false before the kit is asked for', st2.reading === false && J(order2) === J(['kit, reading false']), J(order2)); }

  /* The page's lines. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'), page = blankComments(raw), n = t => page.split(t).length - 1;
  const SLOT = '@@SLOT[src:src/app/home.js]@@';
  const LINES = ['function pearlNow(){ return HomeScreen.pearlNow(HOME_STATE,HOME_ENV); }', 'function avgRetention(){ return HomeScreen.avgRetention(HOME_ENV); }',
    'function buildHome(){ return HomeScreen.home(HOME_STATE,HOME_ENV); }', 'const HOME_STATE=HomeScreen.homeState();'];
  ok('pearlNow(), avgRetention() and buildHome() are one line each, and what they write is HOME_STATE, made by the module below its slot',
     LINES.every(l => n(l) === 1) && ['pearlNow', 'avgRetention', 'buildHome'].every(f => n('function ' + f + '(') === 1) && page.indexOf(LINES[3]) > page.indexOf(SLOT), LINES.map(l => n(l)).join(' '));
  const VIEWS = "Object.defineProperties(window,{atlasReading:{get(){ return HOME_STATE.reading; },set(v){ HOME_STATE.reading=v; },configurable:true},\n"
    + "  pearlCurrent:{get(){ return HOME_STATE.current; },set(v){ HOME_STATE.current=v; },configurable:true},\n"
    + "  pearlPicked:{get(){ return HOME_STATE.picked; },set(v){ HOME_STATE.picked=v; },configurable:true}});";
  ok('atlasReading, pearlCurrent and pearlPicked are views of its three fields, written once, just below it', n(VIEWS) === 1 && page.indexOf(VIEWS) > page.indexOf(LINES[3]), String(n(VIEWS)));
  ok('and the page declares none of the three of its own', !/(let|var|const)\s+(atlasReading|pearlCurrent|pearlPicked)\b/.test(page) && !/,\s*(atlasReading|pearlCurrent|pearlPicked)\s*=/.test(page.replace(VIEWS, '')), 'no declaration');
  const GONE = ['atlasReading=!!pearlNow();', 'pearlCurrent=Pearl.pick(all, null)', 'return retentionSummary().percent', 'HomeScreen.homeHtml(S,CHAPTERS,'];
  ok('and the bodies are no longer the page\'s', GONE.every(t => n(t) === 0), GONE.map(t => t.slice(0, 16) + ':' + n(t)).join(' '));
  /* HOME_ENV's part 5f names from the page's own line, over stand-ins of the page's names. */
  const at = page.indexOf('const HOME_ENV={'), envSrc = at < 0 ? 'var HOME_ENV={};' : raw.slice(at, page.indexOf('})};', at) + 4).replace(/^const /, 'var ').replace(/@@SLOT\[[^\]]+\]@@/g, 'SLOT');
  const mk = withPearl => { const c = { S: {}, CHAPTERS: ['c'], pearlAll: () => 'ALL', pearlNow: () => 'NOW', retentionSummary: () => ({ percent: 9 }) };
    [...HK_READS].forEach(k => { if (!(k in c)) c[k] = { kit: k }; }); if (withPearl) c.Pearl = { p: 1 }; vm.createContext(c); try { vm.runInContext(envSrc, c); } catch (err) { c.err = err.message; } return c; };
  const c1 = mk(true), c2 = mk(false), E1 = c1.HOME_ENV || {}, E2 = c2.HOME_ENV || {};
  ok('HOME_ENV lends the page\'s pearlAll(), Pearl, pearlNow(), retentionSummary() and CHAPTERS, each as it is when asked',
     call(() => E1.pearlAll()) === 'ALL' && call(() => E1.pearl()) === c1.Pearl && call(() => E1.pearlNow()) === 'NOW' && J(call(() => E1.retention())) === J({ percent: 9 }) && call(() => E1.chapters()) === c1.CHAPTERS, String(c1.err || 'read'));
  ok('and where Pearl is not loaded, pearl() is undefined rather than an error', !c2.err && call(() => E2.pearl()) === undefined, String(c2.err || ''));
  const hk = call(() => E1.homeKit());
  ok('its Home kit is the twenty-seven names homeHtml() reads, each the page\'s own as it stands, the two images whole',
     hk && typeof hk === 'object' && J(Object.keys(hk).sort()) === J([...HK_READS].sort()) && Object.keys(hk).filter(k => !/_IMG$|buildProgress/.test(k)).every(k => hk[k] === c1[k]) && /^<img [^>]*src="data:image\/webp;base64,SLOT"/.test(hk.HERO_IMG) && /^<img class="atlas-anatomy"/.test(hk.ATLAS_IMG),
     hk && typeof hk === 'object' ? Object.keys(hk).length + ' names' : String(hk));
}

head('Home\'s motion, moved from the page (docs/ROADMAP.md, E1 part 4d)');
{
  /* A stub page: the four elements syncMotion() asks the document for, the three loops, the timer and a log of every
     call, in order. clearInterval is the module's global, so it is replaced here for the length of each call. */
  const SELF = function pageSync() {};
  const world = (o = {}) => {
    const log = [], w = { timer: o.timer === undefined ? null : o.timer, self: SELF };
    const loop = name => ({ start: () => log.push(name + '.start'), stop: () => log.push(name + '.stop'), resume: () => log.push(name + '.resume'), pause: () => log.push(name + '.pause') });
    const attrs = {};
    const pause = { hidden: 'unset', getAttribute: k => (k in attrs ? attrs[k] : null), setAttribute: (k, v) => { attrs[k] = v; log.push('pause.' + k + '=' + v); }, attrs };
    const els = { heroMedicalHeart: o.noPanel ? null : { id: 'panel' }, homePages: { id: 'pages' }, heroHeart3dSlot: o.slot || { dataset: {} }, medicalPause: o.noPause ? null : pause };
    const doc = { visibilityState: o.hidden ? 'hidden' : 'visible', getElementById: id => els[id] === undefined ? null : els[id] };
    const win = { HERO_MEDICAL_ASSET: o.noAsset ? undefined : { model: 'm' } };
    if (o.prepare) win.prepareHeroMesh = cb => log.push(['prepare', cb]);
    const env = {
      S: () => ({ screen: o.screen || 'home' }), homePage: () => (o.homePage === undefined ? 0 : o.homePage), figPs: () => o.figPs || null,
      apexIsFull: () => !!o.apexFull, atlasPaused: () => !!o.paused, atlas3D: () => o.atlas3D !== false, atlasReading: () => o.reading !== false,
      reduced: () => !!o.reduced, doc: () => doc, win: () => win,
      MedicalHeart: () => ({ sync: (panel, cfg, active, stop, cb) => log.push(['medical', panel && panel.id, cfg === win.HERO_MEDICAL_ASSET, active, stop, cb]), failed: () => !!o.failed }),
      Wallpaper: () => ({ sync: (host, opt) => log.push(['wallpaper', host && host.id, opt]) }),
      prefersSteampunk: () => !!o.mechanical, homeWallpaper: () => 'dusk', themeIsDark: () => !!o.dark,
      mountHeroHeart3d: () => log.push('mount'),
      heroMon: () => (o.noMon ? null : loop('heroMon')), heroHeart3d: () => (o.noHeart ? null : loop('heroHeart3d')), pearlTrace: () => (o.noTrace ? null : loop('pearlTrace')),
      rotateTimer: () => w.timer, setRotateTimer: v => { w.timer = v; log.push('setTimer ' + v); },
      startHeroRotation: () => { log.push('startHeroRotation'); return 'T' + (log.filter(x => x === 'startHeroRotation').length); },
      self: () => w.self,
    };
    const sync = () => { const ci = global.clearInterval; global.clearInterval = t => log.push('clearInterval ' + t);
      try { return M.syncMotion(env); } catch (err) { log.push('THREW ' + err.message); } finally { global.clearInterval = ci; } };
    return { log, w, env, els, attrs, pause, sync, win };
  };
  const wp = w => (w.log.find(x => x[0] === 'wallpaper') || [])[2] || {};
  const med = w => w.log.find(x => x[0] === 'medical') || [];
  const loops = w => w.log.filter(x => typeof x === 'string' && /^(heroMon|heroHeart3d|pearlTrace)\./.test(x));
  ok('syncMotion is the module\'s', typeof M.syncMotion === 'function');

  const base = world({ mechanical: true }); base.sync();
  ok('on Home, its own page, shown, no figure, Apex not full: visible — the wallpaper active and moving, in the page\'s theme',
     J(wp(base)) === J({ kind: 'dusk', active: true, still: false, dark: false }) && (base.log.find(x => x[0] === 'wallpaper') || [])[1] === 'pages', J(wp(base)));
  ok('and the mechanical heart told it is active, not stopped, over its panel and the page\'s model', J(med(base).slice(1, 5)) === J(['panel', true, true, false]), J(med(base).slice(1, 5)));
  const CONDS = { 'another screen': { screen: 'quiz' }, 'the Brain page': { homePage: 1 }, 'a hidden document': { hidden: true }, 'a figure open': { figPs: {} }, 'Apex full': { apexFull: true } };
  const notVisible = Object.entries(CONDS).map(([k, c]) => { const w = world(Object.assign({ mechanical: true }, c)); w.sync();
    return [k, wp(w).active === false && med(w)[3] === false && J(loops(w)) === J(['heroMon.stop', 'heroHeart3d.stop', 'pearlTrace.pause'])]; });
  ok('each condition alone makes Home not visible: the wallpaper and the mechanical heart inactive, every loop stopped',
     notVisible.every(x => x[1]), J(notVisible));

  const paused = world({ paused: true }), reduced = world({ reduced: true }); paused.sync(); reduced.sync();
  ok('paused, and Reduce Motion, each stop it: the wallpaper still, the mechanical heart told to stop',
     wp(paused).still === true && wp(reduced).still === true && med(paused)[4] === true && med(reduced)[4] === true && wp(paused).active === true, J([wp(paused), wp(reduced)]));
  ok('paused stops the loops; Reduce Motion alone leaves them to run (each draws its own still frame)',
     J(loops(paused)) === J(['heroMon.stop', 'heroHeart3d.stop', 'pearlTrace.pause']) && J(loops(reduced)) === J(['heroMon.start', 'heroHeart3d.start', 'pearlTrace.resume']), J([loops(paused), loops(reduced)]));
  ok('the pause button: paused, "Play motion", pressed, shown', paused.attrs['aria-label'] === 'Play motion' && paused.attrs['aria-pressed'] === 'true' && paused.pause.hidden === false, J([paused.attrs, paused.pause.hidden]));
  ok('Reduce Motion alone: "Pause motion", not pressed, and hidden (Settings holds the rest)', reduced.attrs['aria-label'] === 'Pause motion' && reduced.attrs['aria-pressed'] === 'false' && reduced.pause.hidden === true, J([reduced.attrs, reduced.pause.hidden]));
  ok('moving: "Pause motion", not pressed, shown', base.attrs['aria-label'] === 'Pause motion' && base.attrs['aria-pressed'] === 'false' && base.pause.hidden === false, J([base.attrs, base.pause.hidden]));
  { const w = world(); w.sync(); const n = w.log.length; w.sync();
    ok('a label already right is not written again; pressed is', w.log.slice(n).filter(x => /^pause\.aria-label/.test(x)).length === 0 && w.log.slice(n).includes('pause.aria-pressed=false'), J(w.log.slice(n).filter(x => /^pause/.test(x)))); }
  { const w = world({ noPause: true, noPanel: true }); w.sync(); ok('with no pause button and no panel, nothing throws', !w.log.some(x => /THREW/.test(x)), J(w.log.filter(x => /THREW/.test(x)))); }

  { const slot = { dataset: {} }, w = world({ slot }); w.sync(); w.sync();
    ok('the 3D anatomy heart is mounted once per slot: the slot marked, mountHeroHeart3d() once over two syncs', w.log.filter(x => x === 'mount').length === 1 && slot.dataset.anatomyMounted === '1', J(w.log.filter(x => x === 'mount')));
    const fresh = world({ slot: { dataset: {} } }); fresh.sync();
    ok('and a new slot is mounted again', fresh.log.filter(x => x === 'mount').length === 1); }
  { const slot = { dataset: {} }, w = world({ slot, prepare: true }); w.sync();
    ok('with the split build\'s prepareHeroMesh, that is asked instead, the slot left unmarked', w.log.filter(x => x === 'mount').length === 0 && w.log.filter(x => x[0] === 'prepare').length === 1 && !slot.dataset.anatomyMounted, J(w.log.filter(x => x === 'mount' || x[0] === 'prepare').map(x => x === 'mount' ? x : x[0]))); }
  const noMount = { 'not visible': { homePage: 1 }, 'the illustration (no 3D)': { atlas3D: false }, 'the mechanical heart, working': { mechanical: true } };
  const nm = Object.entries(noMount).map(([k, c]) => { const w = world(c); w.sync(); return [k, w.log.filter(x => x === 'mount').length === 0 && !w.els.heroHeart3dSlot.dataset.anatomyMounted]; });
  ok('no anatomy mounted when Home is not visible, in the illustration, or while the mechanical heart works', nm.every(x => x[1]), J(nm));
  { const w = world({ mechanical: true, failed: true }); w.sync(); ok('but one is when the mechanical heart failed', w.log.filter(x => x === 'mount').length === 1); }
  { const w = world({ mechanical: true }); w.sync();
    ok('while the mechanical heart works the 3D heart is stopped, and the strip still runs', J(loops(w)) === J(['heroMon.start', 'heroHeart3d.stop', 'pearlTrace.resume']), J(loops(w))); }
  { const w = world({ atlas3D: false }); w.sync(); ok('in the illustration the strip and the 3D heart stop', J(loops(w)) === J(['heroMon.stop', 'heroHeart3d.stop', 'pearlTrace.resume']), J(loops(w))); }
  { const w = world({ reading: false }); w.sync(); ok('with no pearl to read, the pearl\'s trace pauses', J(loops(w)) === J(['heroMon.start', 'heroHeart3d.start', 'pearlTrace.pause']), J(loops(w))); }
  { const w = world({ noMon: true, noHeart: true, noTrace: true }); w.sync(); ok('with no loops made yet, nothing is started and nothing throws', loops(w).length === 0 && !w.log.some(x => /THREW|startHeroRotation/.test(x)), J(w.log.filter(x => typeof x === 'string'))); }

  { const w = world(); w.sync(); w.sync();
    ok('the rotation is started once while Home moves, and kept', w.log.filter(x => x === 'startHeroRotation').length === 1 && w.w.timer === 'T1', J(w.log.filter(x => /Rotation|Timer/.test(x))));
    w.env.atlasPaused = () => true; w.sync();
    ok('and cleared, and forgotten, when it stops', w.log.includes('clearInterval T1') && w.w.timer === null, J(w.log.filter(x => /clearInterval|setTimer/.test(x)))); }
  { const w = world({ homePage: 1 }); w.sync(); ok('with no timer and nothing moving, nothing is cleared or started', !w.log.some(x => /clearInterval|setTimer|startHeroRotation/.test(x))); }
  { const w = world({ noMon: true }); w.sync(); ok('with no strip, the rotation is not started', !w.log.includes('startHeroRotation')); }
  { const order = world({ mechanical: true, failed: true }); order.sync();
    const names = order.log.map(x => Array.isArray(x) ? x[0] : x.replace(/[ =].*/, '').replace(/\.(start|stop|resume|pause)$/, ''));
    ok('in the page\'s order: the mechanical heart, the wallpaper, the mount, the pause button, the strip, the 3D heart, the trace, the rotation',
       J(names.filter((x, i) => names.indexOf(x) === i)) === J(['medical', 'wallpaper', 'mount', 'pause.aria-label', 'pause.aria-pressed', 'heroMon', 'heroHeart3d', 'pearlTrace', 'startHeroRotation', 'setTimer']), J(names)); }

  { const w = world({ mechanical: true, prepare: true }); const other = function replaced() {}; w.sync(); w.w.self = other; w.env.MedicalHeart = () => ({ sync: (...a) => w.log.push(['medical2', a[4]]), failed: () => true }); w.sync();
    const first = med(w)[5], prep = w.log.filter(x => x[0] === 'prepare').map(x => x[1]), second = (w.log.find(x => x[0] === 'medical2') || [])[1];
    ok('the callback handed to MedicalHeart.sync and prepareHeroMesh is the page\'s own syncHomeMotion, asked each time, so a replaced one is the one called back',
       first === SELF && second === other && prep.length === 1 && prep[0] === other, J([first && first.name, second && second.name, prep.map(f => f && f.name)])); }

  /* The page's lines. */
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'), page = blankComments(raw), n = t => page.split(t).length - 1;
  const LINE = 'function syncHomeMotion(){ return HomeScreen.syncMotion(HOME_MOTION_ENV); }';
  ok('syncHomeMotion() is one line into the module, declared once, and its body is no longer the page\'s',
     n(LINE) === 1 && n('function syncHomeMotion(') === 1 && n("const visible=S.screen==='home'") === 0 && n('heroRotateTimer=startHeroRotation()') === 0, n(LINE) + ' ' + n('function syncHomeMotion('));
  const at = page.indexOf('const HOME_MOTION_ENV={'), envEnd = at < 0 ? -1 : page.indexOf('};\n', at) + 2;
  ok('HOME_MOTION_ENV stands below the module\'s slot and above the line', at > page.indexOf('@@SLOT[src:src/app/home.js]@@') && page.indexOf('@@SLOT[src:src/app/home.js]@@') >= 0 && envEnd > 0 && envEnd < page.indexOf(LINE), J([at, envEnd, page.indexOf(LINE)]));
  /* mountHero() is src/ui/heroheart.js's since roadmap E1, part 7t, and clears the page's let through HERO_ENV's setter. */
  const HERO = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'heroheart.js'), 'utf8'));
  ok('and the page keeps heroRotateTimer as its own let, which mountHero() clears too', /\nlet heroMon=null,[^\n]*\bheroRotateTimer=null\b/.test(page)
     && /function mountHero\(env\)\{[\s\S]*?clearInterval\(env\.heroRotateTimer\); env\.heroRotateTimer=null;/.test(HERO)
     && /get heroRotateTimer\(\)\{ return heroRotateTimer; \},set heroRotateTimer\(v\)\{ heroRotateTimer=v; \}/.test(page));
  /* The page's own line as it stands, wherever it is, not the line this file expects. */
  const lineAt = page.indexOf('function syncHomeMotion('), own = lineAt < 0 ? '' : raw.slice(lineAt, raw.indexOf('\n', lineAt));
  const src = at < 0 ? '' : raw.slice(at, envEnd).replace(/^const /, 'var ') + '\n' + own;
  const names = { S: { s: 1 }, homePage: 0, figPs: { f: 1 }, atlasPaused: true, atlas3D: false, atlasReading: true, MedicalHeart: { m: 1 }, Wallpaper: { w: 1 },
    heroMon: { mon: 1 }, heroHeart3d: { h: 1 }, pearlTrace: { t: 1 }, heroRotateTimer: 'T9', document: { d: 1 }, queries: [] };
  const c = Object.assign({}, names, { apexIsFull: () => 'FULL', prefersSteampunk: () => 'STEAM', homeWallpaper: () => 'aurora', themeIsDark: () => 'DARK',
    mountHeroHeart3d: () => 'MOUNTED', startHeroRotation: () => 'ROT', matchMedia: q => { c.queries.push(q); return { matches: 'REDUCED' }; },
    Lazy: { medicalHeart: () => c.MedicalHeart }, HomeScreen: { syncMotion: env => { c.handed = env; return 'R'; } } });
  c.window = { win: 1 }; vm.createContext(c);
  try { vm.runInContext(src, c); } catch (err) { c.err = err.message; }
  const E = c.HOME_MOTION_ENV || {}, call = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  ok('the page\'s line hands the module HOME_MOTION_ENV and returns what it returns', call(() => c.syncHomeMotion()) === 'R' && c.handed === E && !!c.HOME_MOTION_ENV, String(c.err || ''));
  const read = Object.keys(names).filter(k => k !== 'queries' && k !== 'document' && k !== 'heroRotateTimer').every(k => call(() => E[k]()) === c[k]);
  ok('HOME_MOTION_ENV lends the page\'s S, homePage, figPs, atlasPaused, atlas3D, atlasReading, MedicalHeart, Wallpaper, heroMon, heroHeart3d and pearlTrace, as they are when asked',
     read && (c.heroMon = { mon: 2 }, call(() => E.heroMon()) === c.heroMon), String(c.err || 'read'));
  ok('and its functions: apexIsFull, prefersSteampunk, homeWallpaper, themeIsDark, mountHeroHeart3d, startHeroRotation, the document and the window',
     J(['apexIsFull', 'prefersSteampunk', 'homeWallpaper', 'themeIsDark', 'mountHeroHeart3d', 'startHeroRotation'].map(k => call(() => E[k]()))) === J(['FULL', 'STEAM', 'aurora', 'DARK', 'MOUNTED', 'ROT']) && call(() => E.doc()) === c.document && call(() => E.win()) === c.window,
     J(['apexIsFull', 'prefersSteampunk', 'homeWallpaper', 'themeIsDark', 'mountHeroHeart3d', 'startHeroRotation'].map(k => call(() => E[k]()))) + ' doc ' + (call(() => E.doc()) === c.document) + ' win ' + (call(() => E.win()) === c.window));
  ok('reduced() asks the page\'s matchMedia for Reduce Motion', call(() => E.reduced()) === 'REDUCED' && J(c.queries) === J(['(prefers-reduced-motion: reduce)']), J(c.queries));
  ok('rotateTimer() reads heroRotateTimer, and setRotateTimer() writes it', call(() => E.rotateTimer()) === 'T9' && (call(() => E.setRotateTimer('T10')), c.heroRotateTimer === 'T10') && call(() => E.rotateTimer()) === 'T10', String(c.heroRotateTimer));
  const before = call(() => E.self()), other = function other() {}; c.syncHomeMotion = other;
  ok('self() is the page\'s syncHomeMotion as it stands when asked: a suite that replaces it is the one handed out', typeof before === 'function' && /HomeScreen\.syncMotion/.test(String(before)) && call(() => E.self()) === other);
  const asked = [...new Set([...String(M.syncMotion).matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  ok('every part the module asks of env, the page\'s env gives, and it gives nothing more', asked.length >= 20 && J(asked) === J(Object.keys(E).sort()), J(asked.filter(k => !(k in E))) + ' / ' + J(Object.keys(E).filter(k => !asked.includes(k))));
}

head('the E1 panel\'s count of screens is the map\'s (docs/ROADMAP.html, docs/SHELL-MAP.md)');
{
  /* The map's Screens table, as tools/shell-map.js wrote it; each screen's own functions; and each function's kind. A screen
     counts when every function it owns is its builder or a one-line call into a module ("a call into"). */
  const map = fs.readFileSync(path.join(__dirname, '..', 'docs', 'SHELL-MAP.md'), 'utf8');
  const table = map.slice(map.indexOf('### 4. Screens'), map.indexOf('What each screen owns:'));
  const rows = [...table.matchAll(/^\| `(build\w+)` \|/gm)].map(m => m[1]);
  const owns = Object.fromEntries([...map.matchAll(/^- `(build\w+)`: (.*)$/gm)].map(m => [m[1], [...m[2].matchAll(/`(\w+)`/g)].map(x => x[1])]));
  const kind = f => (map.match(new RegExp('^- \\*\\*`' + f + '\\([^)]*\\)`\\*\\* — \\*([^*]+)\\*', 'm')) || [])[1] || '';
  const left = rows.filter(r => !(owns[r] || []).every(f => f === r || kind(f).startsWith('a call into')));
  const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen'];
  const html = fs.readFileSync(path.join(__dirname, '..', 'docs', 'ROADMAP.html'), 'utf8');
  const said = (html.match(/(\w+) of (\w+) screens keep nothing of their own in the shell/) || []);
  ok('the panel\'s "N of M screens keep nothing of their own in the shell" is the map\'s: M its screens, N those whose own functions are all one-line calls into a module',
     rows.length > 0 && said.length === 3 && words.indexOf(said[2]) === rows.length && words.indexOf(said[1]) === rows.length - left.length, `map: ${rows.length - left.length} of ${rows.length}${left.length ? ' (not yet: ' + left.join(' ') + ')' : ''}; panel: ${said[1]} of ${said[2]}`);
}

head('the page hands the module what it has, and keeps what the markup names');
{
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const page = blankComments(raw);
  const count = text => page.split(text).length - 1;
  const SLOT = '@@SLOT[src:src/app/home.js]@@';
  const LINE = "function buildLabs(dueN){ return HomeScreen.labsHtml(S,CHAPTERS,dueN,{REF:typeof REF!=='undefined'?REF:undefined,Memory:typeof Memory!=='undefined'?Memory:undefined,TOTAL_Q,e,icon,hearts:heartsDue(),recent:LabActivity.recent(S,todayISO(),()=>localStorage)}); }";
  ok('buildLabs() is one line: the state, the chapters, how many are due, and the kit, the notes and the memory asked for before they are read', count(LINE) === 1 && count('function buildLabs(') === 1);
  ok('the module is written into the page once, above the first of its lines, buildBrain()', count(SLOT) === 1 && page.indexOf(LINE) > page.indexOf(SLOT) && page.indexOf('function buildBrain(') > page.indexOf(SLOT) && page.indexOf('function buildBrain(') < page.indexOf(LINE));
  const handed = String(g1(page, /HomeScreen\.labsHtml\(S,CHAPTERS,dueN,\{([^}]*)\}\); \}/)).replace(/\((?:[^()]|\(\))*\)/g, '()').split(',').map(x => x.split(':')[0]);
  ok('the kit is the seven names the module was seen to ask for', KIT_READS.size === 7 && handed.slice().sort().join(' ') === [...KIT_READS].sort().join(' '), handed.join(','));
  const mod = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'home.js'), 'utf8'));
  ok('the Home page draws the Labs page with the page\'s line, handing on the count of cards due; nothing in the page calls it', mod.split("<button class=\"home-back\" data-action=\"homeOpen\" data-page=\"0\">${icon('arrow-left','icon-sm')}<span>Home</span></button>${buildLabs(dueN)}</div></section>").length === 2 && (page.match(/[^.\w$]buildLabs\(/g) || []).length === 1, String((page.match(/[^.\w$]buildLabs\(/g) || []).length));
  const WORDS = ['Hear it, see it, read it', 'Study tools', 'Views, findings and the arithmetic', 'Every trace, drawn live', 'Sounds, tracings, strips', 'things Apex knows', 'A mock block is open · resume it'];
  ok('and the Labs page\'s own words are no longer in the page', WORDS.every(t => count(t) === 0), WORDS.map(t => count(t)).join(' '));
  const all = labs() + labs({ mock: { ids: ['a'] } }, 0);
  const la = [...new Set(actionsOf(all))].sort();
  ok('its markup names eight actions and carries no inline handler', J(la) === J(['goAnnotations', 'goEcho', 'goLab', 'goMemory', 'goPractice', 'goRefs', 'goSessions', 'openSearch']) && inlineOf(all).length === 0, la.join(' ') + ' · ' + (inlineOf(all).join(' ') || 'no on* attribute'));

  const BRAIN = "function buildBrain(dueN,seenN,covered,masteryPct,today){ return HomeScreen.brainPage(BRAIN_ENV,dueN,seenN,covered,masteryPct,today); }";
  const ART = "function buildBrainArt(){ return HomeScreen.brainArt(BRAIN_ENV); }";
  const INFO = "function brainInfoHtml(){ return HomeScreen.brainInfoHtml({brainArtL,brainSel,BRAIN_STATE_LABEL,e,icon}); }";
  ok('buildBrain(), buildBrainArt() and brainInfoHtml() are each one line over the module (the art\'s kit, asking for BrainMap before it reads it, is BRAIN_ENV\'s)', [BRAIN, ART, INFO].every(l => count(l) === 1) && ['function buildBrain(', 'function buildBrainArt(', 'function brainInfoHtml('].every(f => count(f) === 1) && page.indexOf(BRAIN) > page.indexOf(SLOT));
  const HOME = 'function buildHome(){ return HomeScreen.home(HOME_STATE,HOME_ENV); }';
  ok('buildHome() is one line over the module, which decides whether there is a pearl to read and then draws, the slot above it', count(HOME) === 1 && count('function buildHome(') === 1 && page.indexOf(HOME) > page.indexOf(SLOT) && page.indexOf('function buildHome(') < page.indexOf('function buildBrain('));
  /* The Home kit stays the page's (the build fills the heart images' slots in the page only), lent as HOME_ENV.homeKit. */
  const KIT_TEXT = String(g1(raw, /(homeKit:\(\)=>\(\{[\s\S]*?dailyHtml\}\))/));
  const homeKitNames = String(g1(page, /homeKit:\(\)=>\(\{([\s\S]*?)\}\)\}/)).replace(/'[^']*'/g, '').replace(/\s+/g, '').split(',').map(x => x.split(':')[0]).sort().join(' ');
  ok('it hands the twenty-seven names the Home page was seen to ask for', homeKitNames === [...HK_READS].sort().join(' '), homeKitNames);
  /* The split build (scripts/build-pwa.js) takes each heart image out of the app's code by its whole <img> element. Built as
     the build builds it, the page's line still holds both, where those patterns find them. */
  const pwa = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'build-pwa.js'), 'utf8');
  const HERO_RE = '/(<img data-hero-heart="img" src=")data:image\\/webp;base64,[A-Za-z0-9+/=]+(")/', ATLAS_RE = '/(<img class="atlas-anatomy" data-atlas-heart="img" src=")data:image\\/webp;base64,([A-Za-z0-9+/=]+)(")/';
  const built = KIT_TEXT.replace(/@@SLOT\[asset:([^\]]+)\]@@/g, (m, f) => fs.readFileSync(path.join(__dirname, '..', f)).toString('base64'));
  const re = src => new RegExp(src.slice(1, src.lastIndexOf('/')));
  ok('the split build\'s patterns for the two heart images are the ones held here, and each finds its image in the page\'s line as built', pwa.includes('const heroRe = ' + HERO_RE + ';') && pwa.includes('const atlasRe = ' + ATLAS_RE + ';') && re(HERO_RE).test(built) && re(ATLAS_RE).test(built) && built.length > 60000,
     pwa.includes('const heroRe = ' + HERO_RE + ';') + ' ' + pwa.includes('const atlasRe = ' + ATLAS_RE + ';') + ' ' + built.length);
  ok('each image is filled from the asset the splash shares, once each in the page\'s line, and in no module', (count('@@SLOT[asset:assets/hero-heart/heart.webp]@@') >= 2) && (KIT_TEXT.split('@@SLOT[asset:').length - 1) === 2 && !fs.readdirSync(path.join(__dirname, '..', 'src', 'app')).some(f => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', f), 'utf8').includes('@@SLOT[')), String(count('@@SLOT[asset:assets/hero-heart/heart.webp]@@')));
  const HWORDS = ['Make one <br>idea stick.', 'questions</span>', 'Rhythms, echo, sessions', 'New here?', 'Chambers and flow'];
  ok('and the Home page\'s own words are no longer in the page', HWORDS.every(t => count(t) === 0), HWORDS.map(t => count(t)).join(' '));
  const hall = homePage({}, { showHello: () => true }) + homePage({}, { dueQuestions: () => [], startedCount: () => 0 }) + homePage({}, { dueQuestions: () => [] });
  const ha = [...new Set(actionsOf(hall))].sort();
  ok('the Home page names its actions', J(ha) === J(['dismissHello', 'duoShow', 'goRefs', 'goStudy', 'heroLesion', 'homeOpen', 'homePagerScroll', 'openHomeApex', 'pearlNext', 'pearlOpen', 'pearlScroll', 'pearlToggleAll', 'toggleAtlasMotion', 'toggleHeroCredit', 'toggleHeroMechanics', 'toggleHeroMenu']), ha.join(' '));
  ok('and the strip\'s review of every card due is gone from the tables with it', ['ACTIONS', 'INPUT_ACTIONS', 'CHANGE_ACTIONS', 'KEY_ACTIONS', 'SCROLL_ACTIONS'].every(t => !new RegExp('(^|\\s)reviewAllDue:').test((page.match(new RegExp('const ' + t + '=\\{([\\s\\S]*?)\\n\\};')) || [])[1] || '')));
  ok('and the four the old hero and pearl named are gone from the page with their functions', ['pearlRecall', 'pearlReading', 'pearlSourceToggle', 'toggleAtlas3D'].every(n => count('function ' + n + '(') === 0 && !new RegExp('[^.\\w$]' + n + '[:(]').test(page)), ['pearlRecall', 'pearlReading', 'pearlSourceToggle', 'toggleAtlas3D'].map(n => n + ':' + count('function ' + n + '(')).join(' '));
  ok('and carries no inline handler', inlineOf(hall).length === 0, inlineOf(hall).join(' ') || 'no on* attribute');
  const kitNames = re => String(g1(page, re)).replace(/\s+/g, '').split(',').map(x => x.split(':')[0]).sort().join(' ');
  ok('each hands the names its member was seen to ask for', kitNames(/pageKit:\(\)=>\(\{([^}]*)\}\)/) === [...BK_READS].sort().join(' ') && kitNames(/artKit:\(\)=>\(\{([^}]*)\}\)/) === [...ART_READS].sort().join(' ') && kitNames(/HomeScreen\.brainInfoHtml\(\{([^}]*)\}\); \}/) === [...INFO_READS].sort().join(' '),
     kitNames(/HomeScreen\.brainArtHtml\(CH_COLORS,\{([^}]*)\}\); \}/));
  ok('the Home page draws Brain from its counts and places Progress after it; brainPick() refreshes its info', mod.split('<span>Home</span></button>${buildBrain(dueN,seenN,covered,masteryPct,today)}${buildProgress?`<section id="brainProgress" aria-label="Progress">${buildProgress()}</section>`:\'\'}</div></section>').length === 2 && mod.split("const info=document.getElementById('brainInfo'); if(info) info.innerHTML=env.brainInfoHtml();").length === 2
     && (page.match(/[^.\w$]buildBrain\(/g) || []).length === 1 && (page.match(/[^.\w$]buildBrainArt\(/g) || []).length === 1 && (page.match(/[^.\w$]brainInfoHtml\(/g) || []).length === 2);
  ok('brainHash(), brainDendrites() and brainAxon() are no longer the page\'s; brainUnits(), brainLayoutNow() and brainPick() are', ['brainHash', 'brainDendrites', 'brainAxon'].every(n => count('function ' + n + '(') === 0 && !new RegExp('[^.\\w$]' + n + '\\(').test(page)) && ['brainUnits', 'brainLayoutNow', 'brainPick'].every(n => count('function ' + n + '(') === 1));
  const BWORDS = ['What you remember', 'remembered, of those seen', 'Practise this chapter', 'Tap a neuron', 'parts of the bank lit', 'percent remembered'];
  ok('and the Brain page\'s own words are no longer in the page', BWORDS.every(t => count(t) === 0), BWORDS.map(t => count(t)).join(' '));
  const ballx = brainPage() + art() + run(() => M.brainInfoHtml({ brainArtL: { L: LAY }, brainSel: 0, BRAIN_STATE_LABEL: LABEL, e: String, icon: () => '' }));
  const ba = [...new Set(actionsOf(ballx))].sort();
  ok('the Brain page names four actions, Chapters\' among them, and carries no inline handler', J(ba) === J(['brainTap', 'goStudy', 'startChapter', 'startDue']) && inlineOf(ballx).length === 0,
     ba.join(' ') + ' · ' + inlineOf(ballx).join(' '));
  /* A tap is looked up in ACTIONS, a key in KEY_ACTIONS and a scroll in SCROLL_ACTIONS: each action the three pages name
     is held to the tables it is in, each entry as written, and to no other table. A tab and the brain are in two. */
  const tableOf = name => (page.match(new RegExp('const ' + name + '=\\{([\\s\\S]*?)\\n\\};')) || [])[1] || '';
  const keyed = (t, n) => (tableOf(t).match(new RegExp('(^|\\s)' + n + ':', 'g')) || []).length;
  const TABLES = ['ACTIONS', 'INPUT_ACTIONS', 'CHANGE_ACTIONS', 'KEY_ACTIONS', 'SCROLL_ACTIONS'];
  const ENTRY = { showSteampunk: 'showSteampunk:()=>chooseSteampunk(true),', closeSteampunk: 'closeSteampunk:()=>chooseSteampunk(false),', openHomeApex: 'openHomeApex:()=>openHomeApex(),', goAnnotations: 'goAnnotations:()=>goAnnotations(),', goEcho: 'goEcho:()=>goEcho(),', goLab: 'goLab:()=>goLab(),', goMemory: 'goMemory:()=>goMemory(),', goPractice: 'goPractice:()=>goPractice(),',
    goRefs: 'goRefs:()=>goRefs(),', goSessions: 'goSessions:()=>goSessions(),', goStats: 'goStats:()=>goStats(),', goStudy: 'goStudy:()=>goStudy(),', openSearch: 'openSearch:()=>openSearch(),',
    dismissHello: 'dismissHello:()=>dismissHello(),', duoShow: 'duoShow:el=>duoShow(el.dataset.view),', homeOpen: 'homeOpen:el=>homeOpen(Number(el.dataset.page)),', pearlNext: 'pearlNext:()=>pearlNext(),', pearlOpen: 'pearlOpen:()=>pearlOpen(),',
    pearlToggleAll: 'pearlToggleAll:()=>pearlToggleAll(),', toggleAtlasMotion: 'toggleAtlasMotion:()=>toggleAtlasMotion(),', toggleHeroCredit: 'toggleHeroCredit:()=>toggleHeroCredit(),',
    toggleHeroMechanics: 'toggleHeroMechanics:()=>toggleHeroMechanics(),', toggleHeroMenu: 'toggleHeroMenu:(el,ev)=>toggleHeroMenu(undefined,ev),', brainTap: 'brainTap:(el,ev)=>brainTap(ev),',
    startChapter: 'startChapter:el=>startQuiz(el.dataset.ch),', startDue: "startDue:()=>startQuiz(null,'due'),", heroLesion: 'heroLesion:el=>setHeroLesion(el.value),'};
  /* Where an action is in a table besides ACTIONS, or only there: the table and the entry. */
  const ELSEWHERE = { brainTap: [['KEY_ACTIONS', 'brainTap:(el,ev)=>brainKey(ev),']],
    homePagerScroll: [['SCROLL_ACTIONS', 'homePagerScroll:()=>homePagerScroll(),']], pearlScroll: [['SCROLL_ACTIONS', 'pearlScroll:()=>pearlScroll(),']],
    heroLesion: [['CHANGE_ACTIONS', 'heroLesion:el=>setHeroLesion(el.value),']] };
  /* Not in ACTIONS at all: the two scrolls, and the lesion, which a change chooses, not a tap. */
  const SCROLL_ONLY = new Set(['homePagerScroll', 'pearlScroll', 'heroLesion']);
  const entries = n => (SCROLL_ONLY.has(n) ? [] : [['ACTIONS', ENTRY[n]]]).concat(ELSEWHERE[n] || []);
  const held = n => (SCROLL_ONLY.has(n) || ENTRY[n]) && TABLES.every(t => keyed(t, n) === (entries(n).some(e => e[0] === t) ? 1 : 0)) && entries(n).every(([t, e]) => tableOf(t).split(e).length === 2);
  const named = [...new Set(la.concat(ha, ba))].sort();
  ok('the actions of the three pages: each in the tables for what it answers once, as written, and in no other; the brain in ACTIONS and KEY_ACTIONS, the two scrolls in SCROLL_ACTIONS alone, the lesion in CHANGE_ACTIONS alone',
     named.length === 26 && named.every(held),
     named.length + ' · ' + named.map(n => n + ':' + TABLES.map(t => keyed(t, n)).join('/') + (held(n) ? '' : ' (not as held)')).join(' '));
  const CALLS = ['brainTap', 'dismissHello', 'goAnnotations', 'goEcho', 'goLab', 'goMemory', 'goPractice', 'goRefs', 'goSessions', 'goStats', 'goStudy', 'homeGo', 'openSearch', 'pearlNext', 'pearlOpen',
    'pearlToggleAll', 'startQuiz', 'toggleAtlasMotion', 'toggleHeroCredit', 'toggleHeroMechanics', 'toggleHeroMenu', 'homeOpen', 'brainKey', 'homePagerScroll', 'pearlScroll'];
  ok('they call twenty-five functions the page declares, once each, and the page listens on the document for taps, for keys, and for scrolls as they go down, acting only for the element scrolled',
     CALLS.length === 25 && CALLS.every(n => count('function ' + n + '(') === 1) && count('Actions.install(document,ACTIONS);') === 1 && count("Actions.install(document,KEY_ACTIONS,'keydown');") === 1 && count("Actions.install(document,SCROLL_ACTIONS,'scroll',{capture:true,own:true});") === 1, CALLS.map(n => n + ':' + count('function ' + n + '(')).join(' '));
  /* The live brain, which looks up the tilt and the net, is src/ui/brainlive.js since roadmap E1 moved it out of the page;
     what the page looks for is its own script, that module, read only while the page slots it, and src/app/home.js. */
  const LIVE = '@@SLOT[src:src/ui/brainlive.js]@@';
  const live = page.includes(LIVE) ? blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'brainlive.js'), 'utf8')) : '';
  /* brainPick(), which looks up the info and the neurons, is src/app/home.js's since roadmap E1, part 7v: that is read too. */
  const shipped = text => count(text) + live.split(text).length - 1 + mod.split(text).length - 1;
  ok('and the ids the page looks for are drawn: the brain, its tilt, its net and the info', ['brain3d', 'brainTilt', 'brainInfo'].every(id => times(brainPage(), 'id="' + id + '"') === 1) && ['brainArt', 'brainNet'].every(id => times(art(), 'id="' + id + '"') === 1)
     && ["getElementById('brainInfo')", "getElementById('brainTilt')", "getElementById('brainNet')"].every(t => shipped(t) >= 1) && shipped("'#brainArt") >= 1, ["getElementById('brainInfo')", "getElementById('brainTilt')", "getElementById('brainNet')", "'#brainArt"].map(t => shipped(t)).join(' '));

  /* The page's own line and its icon(), over an app made here: first with neither notes nor memory declared at all,
     as the page asks before it reads either, then with both. */
  const whole = (from, to) => { const a = page.indexOf(from); if (a < 0 || page.indexOf(from, a + 1) >= 0) return '\nthrow new Error("not in the page once: ' + from.replace(/["\\]/g, '') + '");\n'; const b = page.indexOf(to, a); return raw.slice(a, b + to.length); };
  const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const parts = [read('src/core/textkit.js'), whole('function icon(name, cls){', '\n'), read('src/app/home.js'), whole('function buildLabs(dueN){', '\n')].join('\n');
  const ctx = { CHAPTERS: ['A', 'B'], TOTAL_Q: 40, S: { mock: null }, heartsDue: () => 0, LabActivity: { recent: () => [] }, todayISO: () => '', e: String };
  ctx.window = ctx; vm.createContext(ctx);
  const ask = code => { try { return vm.runInContext(code, ctx); } catch (err) { return 'THREW ' + err.message; } };
  const loaded = ask(parts + '\n"loaded"');
  const bare = String(ask('buildLabs(3)'));
  /* With the page's icons a door holds an svg, so what each says is read from its text alone. */
  const says = h => [...h.matchAll(/<span class="door-txt"><b>([^<]*)<\/b><i>([^<]*)<\/i>/g)].map(m => m[2]);
  ok('the page\'s own line draws the Labs page in an app with no notes and no memory, without reading either', loaded === 'loaded' && J(says(bare)) === J(['the whole bank', 'your references', 'what Apex knows', 'flags and notes']), String(loaded).slice(0, 60) + ' · ' + J(says(bare)));
  ok('with the page\'s own icons: five of them, and the four drawings on the cards, nine svgs', times(bare, 'class="lab-card') === 4 && times(bare, '<svg') === 9 && !bare.includes('[icon') && !bare.includes('undefined'), times(bare, 'class="lab-card') + ' cards, ' + times(bare, '<svg') + ' svgs');
  const lab = n => { ctx.heartsDue = () => n; return g1(String(ask('buildLabs(3)')), /<b>Echo Studio<\/b><i>([^<]*)</); };
  ok('Echo Studio\'s card says how many hearts are due for review, and what the lab is while none is', J([0, 1, 3].map(lab)) === J(['Views, findings and the arithmetic', '1 heart due for review', '3 hearts due for review']), J([0, 1, 3].map(lab)));
  ctx.heartsDue = () => 0;
  ask('REF=[{},{},{}]; Memory={count:()=>2}; S.mock={ids:["a"]}');
  const full = String(ask('buildLabs(0)'));
  ok('and once the app has notes, a memory and a block open, the next drawing says so', full.includes('<i>3 references</i>') && full.includes('<i>2 things Apex knows</i>') && full.includes('<i>A mock block is open · resume it</i>'), g1(full, /<b>Notes<\/b><i>([^<]*)</) + ' | ' + g1(full, /<b>Memory<\/b><i>([^<]*)</));

  /* The Brain page as the page draws it: its own lines and helpers over the real FSRS and BrainMap, a bank of three
     chapters made here, and the clock held at one moment. The layout starts unmade and a neuron already chosen, so the
     info can only say what the chosen one holds if the art has laid the brain out first. */
  const NOWB = new Date(2026, 10, 17, 9, 0).getTime();
  class FixedDate extends Date { constructor(...a) { if (a.length) super(...a); else super(NOWB); } static now() { return NOWB; } }
  const bparts = [read('src/core/textkit.js'), read('src/core/fsrs.js'), read('src/core/progressstats.js'), read('src/core/brain.js'), whole('function icon(name, cls){', '\n'), whole('const e=s=>', '\n'), whole('function chIcon(ch,cls){', '\n'), whole('function chInk(hex){', '\n'), whole('const THEME_ENV={', '};\n'), fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'page.js'), 'utf8'),
    whole('function isoLocal(d){', '\n'), whole('function todayISO(){', '\n'), whole('function masteryFor(ch){', '\n'), whole('function retentionSummary(){', '\n'), whole('function avgRetention(){', '\n'), whole('const BRAIN_PER=16,', '\n'), whole('const BRAIN_TUNE={', '\n'),
    read('src/app/home.js'), whole('const HOME_STATE=', '\n'), whole('Object.defineProperties(window,{atlasReading:', '}});\n'), whole('const HOME_ENV={', '})};\n'), whole('const BRAIN_STATE=', '\n'), whole('Object.defineProperties(window,{brainArtL:', '\n'), whole('let brainLiveRun=null,', '\n'),
    whole('function qRecall(q){', '\n'), whole('function brainUnits(){', '\n'), whole('function brainLayoutNow(){', '\n'), whole('function buildBrain(dueN,', '\n'), whole('function buildBrainArt(){', '\n'), whole('function brainInfoHtml(){', '\n'),
    whole('const BRAIN_ENV={', '})};\n')].join('\n');
  const bctx = { Date: FixedDate, themeIsDark: () => false, CHAPTERS: ['Valves & more', 'Rhythm', 'Empty'], CH_COLORS: { Rhythm: '#102030' }, CH_ICONS: {}, TOTAL_Q: 4,
    POOL: [{ id: 'v1', ch: 'Valves & more' }, { id: 'v2', ch: 'Valves & more' }, { id: 'r1', ch: 'Rhythm' }, { id: 'r2', ch: 'Rhythm' }],
    S: { srs: { v1: { stability: 1e9, difficulty: 5, last: '2026-11-10', due: '2026-11-17', reps: 3, lapses: 0 } }, practice: { r1: { c: 2, a: 2 } } } };
  bctx.window = bctx; vm.createContext(bctx);
  const bask = code => { try { return vm.runInContext(code, bctx); } catch (err) { return 'THREW ' + err.message; } };
  const bloaded = bask(bparts + '\nbrainSel=0;\n"loaded"');
  const bpage = String(bask('buildBrain(1,2,50,37,{a:3,c:2})'));
  const neuronsDrawn = (bpage.match(/<g class="neuron/g) || []).length;
  ok('the page\'s own lines draw the Brain page over the real BrainMap: a neuron for each question, since a chapter of fewer than sixteen gives each its own part', bloaded === 'loaded' && neuronsDrawn === 4 && bpage.includes('id="brainArt"'), String(bloaded).slice(0, 60) + ' · ' + neuronsDrawn + ' neurons');
  const states = [...bpage.matchAll(/<g class="neuron[^"]*" data-i="(\d)" data-state="([a-z]+)"/g)].map(m => m[2]);
  ok('each neuron lit as the page\'s own recall says: the certain card solid, the one practised twice weak, the others not seen yet', J(states) === J(['solid', 'new', 'weak', 'new']), J(states));
  ok('and the info, drawn after the art laid the brain out, says what the chosen neuron holds: the first chapter\'s first question, certain to be recalled', /<div class="brain-info" id="brainInfo" aria-live="polite"><span class="brain-info-k">This neuron<\/span> <b>Valves &amp; more<\/b>\s*<span class="brain-info-m">questions 1–1 · solid · recall 100% today<\/span>/.test(bpage), g1(bpage, /<div class="brain-info"[^>]*>([\s\S]{0,160})/));
  const brows = [...bpage.matchAll(/<span class="brain-ch-meta">(.*?)<\/span><\/span>\s*<span class="brain-ch-pct" aria-hidden="true">([^<]*)</g)].map(m => m[1] + ' ' + m[2]);
  ok('the rows as the page computes them: one of two certain is 50%; one practised twice of two is 22%; the empty chapter none of none', J(brows) === J(['1 of 2 seen · <em>1 due</em> 50%', '1 of 2 seen 22%', '0 of 0 seen 0%']) && bpage.includes('--c:#102030;--ci:#'), J(brows));
  ok('and the page\'s figures as buildHome() handed them, with the real recall of the one scheduled card', bpage.includes('<b>50%</b><i>seen · 2 of 4</i>') && bpage.includes('<b>100%</b><i>remembered, of those seen</i>') && bpage.includes('answered today · 2 right'), g1(bpage, /bs-ret"><b>([^<]*)</));
  bask('brainSel=2');
  ok('once another neuron is chosen, the page\'s own lines say so: the info, and the art marking it', String(bask('brainInfoHtml()')).includes('<b>Rhythm</b>') && String(bask('buildBrainArt()')).includes('<g class="neuron sel" data-i="2"'), g1(String(bask('brainInfoHtml()')), /<b>([^<]*)<\/b>/));
  /* The layout the page keeps (E1 part 5e): BRAIN_STATE, made by the module, and brainArtL a view of its field. Laid out by
     the real BrainMap, counted here; the live brain's env, from the page's own line, reads the same layout. */
  bask('var __lays=0, __bl=BrainMap.brainLayout; BrainMap.brainLayout=u=>{ __lays++; return __bl(u); };');
  const lay1 = bask('brainLayoutNow()'), lay2 = bask('brainLayoutNow()');
  ok('brainArtL is a view of BRAIN_STATE.art: what the art laid out, read by either name',
     bask('brainArtL===BRAIN_STATE.art && !!brainArtL && brainArtL.L===brainLayoutNow()') === true && bask('brainArtL.L.nodes.length') === 4, String(bask('typeof brainArtL')));
  ok('laid out once: drawn again over the same neurons, BrainMap is not asked again, and the same layout comes back', lay1 === lay2 && bask('__lays') === 0, String(bask('__lays')));
  ok('the layout cleared through brainArtL is laid out again, once, on the next drawing', (bask('brainArtL=null; buildBrainArt(); buildBrainArt();'), bask('__lays')) === 1 && bask('BRAIN_STATE.art!==null'), String(bask('__lays')));
  bask('S.practice.v2={c:1,a:1};');
  ok('and a neuron that shows something new lays the brain out again', (bask('buildBrainArt()'), bask('__lays')) === 2, String(bask('__lays')));
  bask('BrainMap.brainLayout=__bl; delete S.practice.v2;');
  const liveEnv = bask(whole('const BRAIN_LIVE_ENV={', '};\n').replace(/^const /, 'var ') + '\nBRAIN_LIVE_ENV.brainArtL()===BRAIN_STATE.art && BRAIN_LIVE_ENV.brainArtL()===brainArtL');
  ok('the live brain\'s env, as the page writes it, reads that same layout', liveEnv === true, String(liveEnv));

  /* The Home page as the page draws it: its own buildHome() and its own pearl and greeting helpers, the real Pearl, and
     icon() and e(); the Brain and Labs pages are recorded stand-ins here, held above. First with a note's pearl, then with
     none, then for someone new. */
  const hparts = [read('src/core/pearl.js'), read('src/core/textkit.js'), whole('function icon(name, cls){', '\n'), whole('const e=s=>', '\n'), whole('function chIcon(ch,cls){', '\n'),
    whole('let pearlCache=null;', '\n'), whole('function greet(){', '\n'), whole('function pearlAll(){', '\n'), whole('function pearlNow(){', '\n'), whole('let pearlSkips=0;', '\n'),
    whole('function pearlMark(escaped){', '\n'), whole('function pearlLadder(p){', '\n'),
    read('src/core/nextstep.js'), whole('const NEXT_ENV={', '};\n'), whole('function nextStep(){', '\n'),
    read('src/app/dailyq.js'), whole('const DAILYQ_KEY=', '\n'), whole('let dailyRec=', '\n'), whole('function dailyList(){', '\n'), whole('function dailyNow(){', '\n'), whole('function dailyHtml(){', '\n}'),
    whole('function helloSeen(){', '\n'), whole('function showHello(){', '\n'), read('src/app/home.js'), whole('const HOME_STATE=', '\n'), whole('Object.defineProperties(window,{atlasReading:', '}});\n'), whole('const HOME_ENV={', '})};\n'), whole('function buildHome(){', '\n'),
    /* pearlAll() is src/app/home.js's since roadmap E1, part 7u, over the page's HOME_PAGE_ENV. */
    whole('const HOME_PAGE_ENV={', '};\n')].join('\n');
  const store = {};
  /* Each question with a stem, two options and an answer, so the question of the day has one to draw from the page's own lines. */
  const QO = [{ l: 'A', t: 'first' }, { l: 'B', t: 'second' }];
  const hctx = { CHAPTERS: ['Valves & more', 'Rhythm'], CH_ICONS: {}, CH_COLORS: {}, POOL: [{ id: 'v1', ch: 'Valves & more', s: 'Stem one', o: QO, ci: 1 }, { id: 'r1', ch: 'Rhythm', s: 'Stem two', o: QO, ci: 0 }], TOTAL_Q: 2, LOG: [],
    loadJSON: (k, d) => d, hasPeers: () => false, CH_SHORT: {}, Resume: { unfinished: () => [] }, newQuestionsForReview: () => [], planNow: () => ({ items: [1, 2] }),
    S: { srs: {}, sessionTotal: 0, sessionCorrect: 0, daily: {}, homeLayout: 'signal' }, localStorage: { getItem: k => store[k] || null },
    dueQuestions: () => [], heartsDue: () => 0, startedCount: () => 0, todayISO: () => '2026-11-17', masteryFor: () => 0, buildBrain: () => '[BRAIN]', buildLabs: () => '[LABS]', buildStats: embedded => embedded ? '[PROGRESS]' : '[STANDALONE]' };
  hctx.window = hctx; vm.createContext(hctx);
  const hask = code => { try { return vm.runInContext(code, hctx); } catch (err) { return 'THREW ' + err.message; } };
  const hloaded = hask(hparts + '\nvar atlasPaused=false, atlas3D=true;\natlasReading=false;\nvar heroCutaway=false, heroLesion=\'normal\', PHYSIO_LESIONS=[[\'normal\',\'Normal\'],[\'as\',\'AS\']];\npearlCache=[{concept:"Dose & timing",title:"T",text:"Give 5 mg within 12 hours of onset.",chapter:"Rhythm notes",source:"My note"}];\n"loaded"');
  const withPearl = String(hask('buildHome()'));
  /* The everyday Home, the welcome dismissed: on the first day the welcome stands in the question's place (checked next). */
  store['accsap12.welcomed'] = '1'; const everyday = String(hask('buildHome()')); delete store['accsap12.welcomed'];
  ok('Progress is embedded in Brain', everyday.indexOf('[PROGRESS]') > everyday.indexOf('id="homePage1"') && everyday.indexOf('[PROGRESS]') < everyday.indexOf('id="homePage2"'));
  ok('the page\'s own buildHome() over its own pearl: the card shown, the reading flag set, the statement with its numbers marked, no emblem, and the question of the day beside it', hloaded === 'loaded' && everyday.includes('<div class="home-duo" id="homeDuo"><div class="duo-tabs" role="group" aria-label="Show on Home">') && everyday.includes('</div><div class="pearl-card pearl-compact" id="pearlCard">') && hask('atlasReading') === true && everyday.includes('<b class="pearl-num">5 mg</b>') && everyday.includes('Dose &amp; timing</h1>') && !everyday.includes('pe-cap') && everyday.includes('<section class="dq-card" id="dailyQ"'),
     String(hloaded).slice(0, 60) + ' · ' + hask('atlasReading'));
  ok('the hero\'s two images as the page hands them over, with the build\'s slots in them', withPearl.includes('<img class="atlas-anatomy" data-atlas-heart="img" src="data:image/webp;base64,@@SLOT[asset:assets/atlas-heart/heart.webp]@@"') && withPearl.includes('<div class="h-beat"><img data-hero-heart="img" src="data:image/webp;base64,@@SLOT[asset:assets/hero-heart/heart.webp]@@"'));
  /* The first day (the owner's choice, December 2026): beside the pearl the welcome stands in the question of the day's place. */
  ok('on the first day the welcome stands beside the pearl in the question of the day\'s place, with no row of its own',
     /<div class="home-duo" id="homeDuo">[\s\S]*<div class="hello hello-duo" id="homeHello">[\s\S]*<\/div>\s*<\/div><\/div>/.test(withPearl) && !withPearl.includes('id="dailyQ"') && (withPearl.match(/id="homeHello"/g) || []).length === 1,
     String(withPearl.includes('hello-duo')) + ' · ' + withPearl.includes('id="dailyQ"'));
  ok('someone new, with no history and not yet welcomed, is greeted with the bank\'s size', withPearl.includes('Explore 2 questions by chapter') && (store['accsap12.welcomed'] = '1', !String(hask('buildHome()')).includes('homeHello')));
  /* The notes gone and the pearl let go; the last pick (pearlPicked) is left as it stands, so a pearlNow() that fell
     back to it would draw a card. */
  hask('pearlCache=[]; pearlCurrent=null;');
  const noPearl = String(hask('buildHome()'));
  ok('with no notes, no card: the reading flag cleared and the intro shown', !noPearl.includes('pearl-card') && hask('atlasReading') === false && noPearl.includes('<section class="atlas-intro" id="atlasIntro" aria-labelledby="atlasTitle">'), String(hask('atlasReading')));
  /* What Home writes is HOME_STATE (E1 part 5f): atlasReading, pearlCurrent and pearlPicked are views of its fields, written
     and read as the pearl's handlers and the browser suites write and read them. */
  ok('the three names are views of HOME_STATE: the reading just cleared, and no pearl up or picked',
     hask('atlasReading===HOME_STATE.reading && pearlCurrent===HOME_STATE.current && pearlPicked===HOME_STATE.picked') === true && hask('HOME_STATE.reading') === false && hask('HOME_STATE.current') === null);
  hask('pearlCache=[{concept:"Alpha",title:"A",text:"First.",chapter:"Rhythm notes",source:"N1"},{concept:"Beta",title:"B",text:"Second.",chapter:"Rhythm notes",source:"N2"}]; pearlCurrent=null; pearlPicked=null;');
  const firstDraw = String(hask('buildHome()'));
  ok('drawn with notes, Home picks a pearl, keeps it as the one up and as its own pick, and reads it',
     hask('!!HOME_STATE.current && HOME_STATE.current===pearlCurrent && HOME_STATE.picked===HOME_STATE.current && HOME_STATE.reading===true && atlasReading===true') === true && firstDraw.includes('pearl-card'), String(hask('HOME_STATE.current&&HOME_STATE.current.concept')));
  const chosen = hask('pearlCurrent=pearlCache.find(p=>p!==HOME_STATE.current); pearlCurrent.concept');
  const setDraw = String(hask('buildHome()'));
  ok('a pearl set through pearlCurrent, as the suites and pearlNext() set it, is the one Home draws, and Home\'s own pick is left as it was',
     setDraw.includes(chosen + '</h1>') && hask('HOME_STATE.current.concept') === chosen && hask('HOME_STATE.picked!==HOME_STATE.current') === true, String(chosen));
  hask('pearlCurrent=null; pearlCache=[];');

  /* A tap, as the page takes it: the real src/core/actions.js listening on a stand-in document over the page's three
     tables, with a recording stand-in for each function they call, and as the element each control the page's own lines
     drew, its attributes read back as a browser reads them (so a chapter's name is the name, not its escaped text). A
     disabled button is not tapped, as a browser fires no click on one. Every other control is tapped, in the order drawn:
     the Labs page as drawn above with notes, a memory and a block open; the Brain page as drawn above, the first neuron
     chosen and a card due; and the Home page with two pearls, a card due, and someone new to greet. An action handed the
     event is recorded as "the click", so it is seen to be handed the click it was tapped with. */
  const tcalls = [];
  const tctx = { tcalls }; tctx.window = tctx; vm.createContext(tctx);
  const tables = TABLES.map(t => (page.match(new RegExp('const ' + t + '=\\{[\\s\\S]*?\\n\\};')) || ['const ' + t + '={};'])[0].replace(/^const /, 'var ')).join('\n');
  const called = [...new Set([...tables.matchAll(/([A-Za-z_$][\w$]*)\(/g)].map(m => m[1]))].filter(n => n !== 'Number');
  /* Each stand-in is a function put on the context under the name the tables call, so no name read from the page is
     written into code. */
  called.forEach(n => { tctx[n] = (...args) => {
    const a = args.map(x => (x === tctx.__ev ? 'the event' : x === undefined ? 'undefined' : x));
    tcalls.push(n + (a.length ? ' ' + JSON.stringify(a) : ''));
    return n === 'dueQuestions' ? 'DUE' : undefined;
  }; });
  vm.runInContext(read('src/core/actions.js') + '\nvar S={chapter:null,mock:{i:0}}, offlineJob={busy:false};\n' + tables
    + '\nvar listeners=[]; var doc={ addEventListener:(t,f)=>listeners.push([t,f]), removeEventListener(){}, contains:()=>true };\nActions.install(doc,ACTIONS);\nActions.install(doc,INPUT_ACTIONS,"input");\nActions.install(doc,CHANGE_ACTIONS,"change");\nActions.install(doc,KEY_ACTIONS,"keydown");\nActions.install(doc,SCROLL_ACTIONS,"scroll",{capture:true,own:true});', tctx);
  const unescape = v => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const controls = h => [...h.matchAll(/<([a-z][a-z0-9]*)\b([^>]*)>/g)].map(m => {
    const at = Object.fromEntries([...m[2].matchAll(/([a-z-]+)(?:="([^"]*)")?/g)].map(x => [x[1], unescape(x[2] || '')]));
    const dataset = Object.fromEntries(Object.keys(at).filter(k => k.startsWith('data-')).map(k => [k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), at[k]]));
    /* A <select> is read as the lesion chooser is used: AS chosen. */
    const el = { nodeType: 1, value: m[1] === 'select' ? 'as' : '', dataset, disabled: 'disabled' in at, getAttribute: k => (k in at ? at[k] : null), closest: sel => (sel === '[data-action]' && 'data-action' in at ? el : null) };
    return el; }).filter(el => !el.disabled);
  const fire = (type, h) => { tcalls.length = 0; controls(h).forEach(el => { const ev = { type, target: el }; tctx.__ev = ev; tctx.listeners.filter(l => l[0] === type).forEach(l => l[1](ev)); }); return tcalls.slice(); };
  const labTaps = fire('click', full);
  ok('tapped, the Labs page: each lab, then each tool, each its own function',
     J(labTaps) === J(['goLab', 'goEcho', 'goPractice', 'goSessions', 'openSearch', 'goRefs', 'goMemory', 'goAnnotations']), J(labTaps));
  const brainTaps = fire('click', bpage);
  ok('tapped, the Brain page: the brain handed the click, the chosen neuron\'s chapter, the review, Chapters, and each chapter\'s row, each by its own name',
     J(brainTaps) === J(['brainTap ["the event"]', 'startQuiz ["Valves & more"]', 'startQuiz [null,"due"]', 'goStudy', 'startQuiz ["Valves & more"]', 'startQuiz ["Rhythm"]', 'startQuiz ["Empty"]']), J(brainTaps));
  delete store['accsap12.welcomed'];
  hask('pearlCache=[{concept:"One",title:"A",text:"First.",chapter:"Rhythm notes",source:"N1"},{concept:"Two",title:"B",text:"Second.",chapter:"Rhythm notes",source:"N2"}]; pearlCurrent=null; dueQuestions=()=>[1];');
  const greeted = String(hask('buildHome()'));
  const homeTaps = fire('click', greeted);
  /* The first day: the welcome's Got it where the question of the day will be (the owner's choice, December 2026). */
  ok('tapped, the first day\'s Home: the notes, the heart\'s menu (handed the click), its chambers, motion and credit, the pearl\'s three, Got it in the question\'s place, the doors to Brain and Labs, and the way Home from each',
     greeted.includes('homeHello') && greeted.includes('pearl-card') && J(homeTaps) === J(['goRefs', 'toggleHeroMenu ["undefined","the event"]', 'toggleHeroMechanics', 'toggleAtlasMotion', 'toggleHeroCredit',
       'duoShow ["p"]', 'duoShow ["q"]', 'pearlNext', 'pearlToggleAll', 'pearlOpen', 'goStudy', 'dismissHello', 'homeOpen [1]', 'homeOpen [2]', 'openHomeApex', 'homeOpen [0]', 'homeOpen [0]']), J(homeTaps));
  store['accsap12.welcomed'] = '1';
  const dayTaps = fire('click', String(hask('buildHome()')));
  delete store['accsap12.welcomed'];
  ok('tapped, the everyday Home: the next step (a card is due), the pearl\'s three, then the question of the day\'s options each with its place and its question, Another, and no Got it',
     J(dayTaps) === J(['goRefs', 'startQuiz [null,"due"]', 'toggleHeroMenu ["undefined","the event"]', 'toggleHeroMechanics', 'toggleAtlasMotion', 'toggleHeroCredit',
       'duoShow ["p"]', 'duoShow ["q"]', 'pearlNext', 'pearlToggleAll', 'pearlOpen', 'dailyAnswer [0,"' + hask('dailyNow().id') + '"]', 'dailyAnswer [1,"' + hask('dailyNow().id') + '"]', 'dailyAnother', 'homeOpen [1]', 'homeOpen [2]', 'openHomeApex', 'homeOpen [0]', 'homeOpen [0]']), J(dayTaps));
  const keys = fire('keydown', full + bpage + greeted), scrolls = fire('scroll', full + bpage + greeted);
  ok('a key: on the brain, brainKey() handed the key; on anything else, nothing (no tab is left to walk)',
     J(keys) === J(['brainKey ["the event"]']), J(keys));
  ok('a scroll: of the pager, homePagerScroll(); of the pearl\'s statement, pearlScroll(); of anything else, nothing', J(scrolls) === J(['homePagerScroll', 'pearlScroll']), J(scrolls));
  ok('something typed calls nothing here, and choosing AS as the heart\'s lesion calls setHeroLesion() with it, once',
     J(fire('input', full + bpage + greeted)) === J([]) && J(fire('change', full + bpage + greeted)) === J(['setHeroLesion ["as"]']), J(fire('change', full + bpage + greeted)));

}

/* ── Home's handlers (roadmap E1, parts 7u and 7v): the page's pearlAll() … mountHomePager() are src/app/home.js's, over
   HOME_PAGE_ENV. Each run is a fresh copy of the module (the pager's pending frame and its resize listener are its own),
   a stub document whose elements record what is done to them, and an env that records what it is asked. ── */
function stubEl(id, o = {}) {
  const el = { id, cls: new Set(o.cls || []), attrs: {}, dataset: Object.assign({}, o.dataset), style: { props: {}, setProperty(k, v) { this.props[k] = v; } },
    hidden: o.hidden, textContent: '', innerHTML: '', outerHTML: '', parentNode: o.detached ? null : {}, focused: 0, kids: o.kids || {}, all: o.all || {},
    clientWidth: o.width || 0, scrollLeft: o.scrollLeft || 0, scrollTop: 5, isConnected: true, rects: o.rects === undefined ? 1 : o.rects,
    classList: { add: c => el.cls.add(c), remove: c => el.cls.delete(c), contains: c => el.cls.has(c), toggle: (c, on) => { if (on === undefined ? !el.cls.has(c) : on) el.cls.add(c); else el.cls.delete(c); } },
    setAttribute(k, v) { el.attrs[k] = String(v); }, getAttribute: k => el.attrs[k], removeAttribute(k) { delete el.attrs[k]; },
    querySelector: q => el.kids[q] || null, querySelectorAll: q => el.all[q] || [], contains: x => x === el || Object.values(el.kids).includes(x),
    closest: q => (o.closest && o.closest[q]) || null, focus() { el.focused++; doc.activeElement = el; }, remove() { el.removed = true; el.parentNode = null; },
    getClientRects: () => ({ length: el.rects }) };
  return el;
}
let doc;
function homeWorld(o = {}) {
  const log = [], ids = {}, sels = {}, frames = [], timers = [], store = Object.assign({}, o.store), listeners = [];
  doc = { activeElement: null, body: stubEl('body'), getElementById: id => ids[id] || null, querySelector: q => sels[q] || null,
    querySelectorAll: q => (o.all && o.all[q]) || [] };
  const ctx = { document: doc, Math, JSON, String, Number, Object, Array,
    localStorage: { getItem: k => { if (o.noStorage) throw new Error('blocked'); return k in store ? store[k] : null; },
      setItem: (k, v) => { if (o.noStorage) throw new Error('blocked'); store[k] = String(v); } },
    window: { matchMedia: q => ({ matches: q === '(prefers-reduced-motion: reduce)' && !!o.reduced }), addEventListener: (t, f) => listeners.push([t, f]) },
    requestAnimationFrame: f => { frames.push(f); return frames.length; }, cancelAnimationFrame: h => log.push('cancel ' + h),
    setTimeout: (f, ms) => { timers.push([f, ms]); return timers.length; }, performance: { now: () => 1000 } };
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'home.js'), 'utf8'), ctx);
  const rec = (k, back) => (...a) => { log.push(k + (a.length ? ' ' + J(a) : '')); return back; };
  const env = { pearlCache: null, pearlCurrent: null, pearlPicked: null, pearlSkips: 3, atlasPaused: false, homePage: 0, homeTween: 0, homeLastGo: null,
    brainSel: -1, brainArtL: null, brainLiveRun: null, REF: ['note'], REF_PEARLS: undefined, Pearl: undefined,
    Wallpaper: { KINDS: ['plain', 'aurora', 'dusk'] }, BrainMap: { liveFire: rec('liveFire') }, StatsScreen: { survey: rec('survey') }, STATS_ENV: 'STATS_ENV',
    pearlAll: () => env.__pearls || [], goRefs: rec('goRefs'), pearlLadder: p => 'LADDER ' + p.concept, pearlFit: rec('pearlFit'), dailyHtml: () => 'DAILY',
    toggleHeroMenu: rec('toggleHeroMenu'), syncHomeMotion: rec('syncHomeMotion'), setInert: (el, on) => log.push('inert ' + el.id + ' ' + on),
    homeFillBrain: rec('homeFillBrain'), homeMark: rec('homeMark'), homePagerSync: rec('homePagerSync'), gnavSync: rec('gnavSync'),
    brainInfoHtml: () => 'INFO ' + env.brainSel, brainPick: rec('brainPick'), startQuiz: rec('startQuiz'), homeGo: rec('homeGo'), homeMotionOK: () => !o.reduced,
    icon: (n, c) => '[' + n + ' ' + c + ']' };
  return { H: ctx.window.HomeScreen, env, log, ids, sels, frames, timers, store, listeners, ctx,
    tick() { const f = frames.splice(0); f.forEach(fn => fn(2000)); }, run: f => { try { return f(); } catch (err) { log.push('THREW ' + err.message); } } };
}

head('the pearl (part 7u)');
{
  const P = { harvest: (ref, baked) => [{ ref, baked }], pick: (all, id) => all.find(x => x.id !== id) };
  const a = homeWorld(); a.env.Pearl = P; a.env.REF_PEARLS = { baked: 1 };
  const got = a.run(() => a.H.pearlAll(a.env));
  ok('harvested once from the notes with the build\'s pearls, and kept: the page\'s pearlCache', J(got) === J([{ ref: ['note'], baked: { baked: 1 } }]) && a.env.pearlCache === got && a.run(() => a.H.pearlAll(a.env)) === got);
  const b = homeWorld(); b.env.Pearl = P; b.env.REF_PEARLS = 'not an object';
  ok('pearls not baked are harvested without them; no Pearl or no notes is none; a harvest that throws is none',
     J(b.run(() => b.H.pearlAll(b.env))) === J([{ ref: ['note'], baked: null }]) && (() => { const c = homeWorld(); return J(c.H.pearlAll(c.env)) === '[]'; })()
     && (() => { const c = homeWorld(); c.env.Pearl = P; c.env.REF = undefined; return J(c.H.pearlAll(c.env)) === '[]'; })()
     && (() => { const c = homeWorld(); c.env.Pearl = { harvest() { throw new Error('x'); } }; return J(c.H.pearlAll(c.env)) === '[]'; })());
  const o = homeWorld(); o.H.pearlOpen(o.env); o.env.pearlCurrent = { id: 'n7' }; o.H.pearlOpen(o.env);
  ok('Read note opens the pearl\'s note, and with no pearl does nothing', J(o.log) === J(['goRefs ["n7"]']), J(o.log));
  const pearls = [{ id: 'a', concept: 'Alpha', title: 'A', chapter: 'Ch', source: 'Src', text: 'The longer.' }, { id: 'b', concept: '', title: 'Beta', text: 'Short.' }];
  const n = homeWorld(); n.env.Pearl = P; n.env.__pearls = [pearls[0]]; n.run(() => n.H.pearlNext(undefined, n.env));
  ok('with fewer than two pearls, Another pearl does nothing', n.env.pearlCurrent === null && n.log.length === 0);
  const m = homeWorld(); m.env.Pearl = P; m.env.__pearls = pearls; m.env.pearlCurrent = pearls[1];
  ['pearlBody', 'pearlAnnounce', 'pearlConcept', 'pearlCap'].forEach(id => { m.ids[id] = stubEl(id); });
  const card = stubEl('pearlCard', { cls: ['pearl-all'] }), wrap = stubEl('wrap', { cls: ['pearl-all-open'] }); card.closest = q => (q === '.home-wrap' ? wrap : null); m.ids.pearlCard = card;
  m.sels['.pearl-open'] = stubEl('open');
  m.run(() => m.H.pearlNext(undefined, m.env));
  ok('asked for: another pearl, not Home\'s pick, the skips reset, announced, painted in place, unfolded, to the top, and fitted',
     m.env.pearlCurrent === pearls[0] && m.env.pearlPicked === null && m.env.pearlSkips === 0 && m.ids.pearlAnnounce.textContent === 'New pearl: Alpha'
     && m.ids.pearlBody.innerHTML === 'LADDER Alpha' && m.ids.pearlBody.hidden === false && m.ids.pearlConcept.textContent === 'Alpha' && m.ids.pearlCap.textContent === 'Ch'
     && m.sels['.pearl-open'].title === 'Src' && !card.cls.has('pearl-all') && !wrap.cls.has('pearl-all-open') && m.ids.pearlBody.scrollTop === 0 && J(m.log) === J(['pearlFit']), J(m.log));
  m.log.length = 0; m.env.pearlSkips = 4; m.ids.pearlAnnounce.textContent = ''; m.run(() => m.H.pearlNext(true, m.env));
  ok('Home\'s own retry: kept as Home\'s pick, the skips counted on, nothing announced, a title for a pearl with no concept and a plain cap',
     m.env.pearlCurrent === pearls[1] && m.env.pearlPicked === pearls[1] && m.env.pearlSkips === 4 && m.ids.pearlAnnounce.textContent === '' && m.ids.pearlConcept.textContent === 'Beta'
     && m.ids.pearlCap.textContent === 'From your notes' && m.sels['.pearl-open'].title === 'Your reference notes');
  /* A library of five lengths, a pick that takes the longest it is offered, and a card that says which run past it. */
  const lengths = ns => ns.map(n => ({ id: 'p' + n, concept: 'P' + n, text: 'x'.repeat(n) })), five = lengths([50, 40, 30, 20, 10]), given = (cut, auto, from, shelf = five) => {
    const w = homeWorld(), offered = []; w.env.__pearls = shelf; w.env.pearlCurrent = from || null;
    w.env.Pearl = { pick: (all, id) => { offered.push(all.map(p => p.id).join()); return all.find(p => p.id !== id) || all[0]; } };
    ['pearlBody', 'pearlAnnounce', 'pearlConcept', 'pearlCap', 'pearlCard'].forEach(id => { w.ids[id] = stubEl(id); });
    w.ids.pearlAnnounce.said = []; Object.defineProperty(w.ids.pearlAnnounce, 'textContent', { set(v) { this.said.push(v); } });
    let fits = 0; w.env.pearlFit = () => { fits++; return cut(w.env.pearlCurrent); }; w.run(() => w.H.pearlNext(auto, w.env));
    return { is: w.env.pearlCurrent.id, picked: w.env.pearlPicked && w.env.pearlPicked.id, offered, fits, said: w.ids.pearlAnnounce.said, log: w.log }; };
  const third = given(p => p.text.length > 30), none = given(() => true), many = given(() => true, false, null, lengths(Array.from({ length: 30 }, (_, i) => 300 - i)));
  const alone = given(p => p.text.length > 10, false, five[4]), retry = given(() => true, true, five[1]), end = given(() => true, true, five[4]);
  ok('one that runs past the card is followed by a shorter one, until one fits, and only that one is announced',
     third.is === 'p30' && third.fits === 3 && J(third.offered) === J(['p50,p40,p30,p20,p10', 'p40,p30,p20,p10', 'p30,p20,p10']) && J(third.said) === J(['New pearl: P30']) && third.picked === null && third.log.length === 0, J(third));
  ok('where none fits, the first it picked is given as it is, and no more than twelve are tried', none.is === 'p50' && none.fits === 6 && J(none.said) === J(['New pearl: P50']) && many.is === 'p300' && many.offered.length === 12 && many.fits === 13, J([none.is, none.fits, none.said, many.is, many.offered.length, many.fits]));
  ok('and it is another: the one on the card is not given again, though it is the only one that fits', alone.is === 'p50' && alone.offered.slice(1).every(x => !x.split(',').includes('p10')), J(alone));
  ok('Home\'s own retry tries one at a time, a frame apart, each shorter than the last, and stays with the shortest', retry.fits === 1 && J(retry.offered) === J(['p30,p20,p10']) && retry.picked === 'p30' && retry.said.length === 0 && end.is === 'p10' && end.fits === 0, J([retry, end]));
}

head('the welcome, the wallpaper and the heart\'s model (part 7u)');
{
  const w = homeWorld(); w.H.dismissHello(w.env);
  ok('Got it remembers the welcome, even with no card on the screen', w.store['accsap12.welcomed'] === '1' && w.timers.length === 0);
  const q = homeWorld({ noStorage: true }); const ran = q.run(() => { q.H.dismissHello(q.env); return 'ok'; });
  ok('storage that refuses is passed over', ran === 'ok');
  const r = homeWorld(); r.ids.homeHello = stubEl('homeHello'); r.H.dismissHello(r.env);
  ok('the card fades, and goes after a quarter second', r.ids.homeHello.cls.has('gone') && r.timers.length === 1 && r.timers[0][1] === 260 && !r.ids.homeHello.removed);
  r.timers[0][0]();
  ok('a card on its own row is removed', r.ids.homeHello.removed === true);
  const d = homeWorld(); const opt = stubEl('opt'), tab = stubEl('tab'); d.ids.homeHello = stubEl('homeHello', { cls: ['hello-duo'], kids: { x: 'child' } });
  d.sels['#homeDuo .duo-tab[data-view="q"]'] = tab; d.sels['#dailyQ .dq-opt'] = opt; doc.activeElement = 'child';
  d.H.dismissHello(d.env); d.timers[0][0]();
  ok('beside the pearl, the question of the day takes its place, its tab named, and the keyboard goes to its first option', d.ids.homeHello.outerHTML === 'DAILY' && tab.textContent === 'Question' && opt.focused === 1);
  const g = homeWorld(); g.ids.homeHello = stubEl('homeHello', { cls: ['hello-duo'], detached: true }); g.H.dismissHello(g.env); g.timers[0][0]();
  ok('a card already gone is left alone', g.ids.homeHello.outerHTML === '');
  const wp = st => { const x = homeWorld({ store: st }); return x.H.wallpaper(x.env); };
  ok('the wallpaper is the stored kind; none for an unknown one, the first kind, nothing stored or storage that refuses',
     wp({ 'systole.wallpaper': 'dusk' }) === 'dusk' && wp({ 'systole.wallpaper': 'plain' }) === 'none' && wp({ 'systole.wallpaper': 'x' }) === 'none' && wp({}) === 'none' && (() => { const x = homeWorld({ noStorage: true }); return x.H.wallpaper(x.env); })() === 'none');
  const sp = st => { const x = homeWorld(st); return x.H.prefersSteampunk(x.env); };
  ok('the mechanical heart unless anatomy was chosen, and when storage refuses', sp({ store: { 'systole.heartModel': 'anatomical' } }) === false && sp({ store: { 'systole.heartModel': 'steampunk' } }) === true && sp({}) === true && sp({ noStorage: true }) === true);
  const c = homeWorld(); const med = stubEl('heroMedicalHeart', { cls: ['is-ready'] }), mb = stubEl('mb'), hb = stubEl('hb');
  c.ids.heroMedicalHeart = med; c.sels['#heroMedicalHeart button'] = mb; c.sels['#heroHeartBtn'] = hb;
  c.H.chooseSteampunk(true, c.env);
  ok('a model chosen: remembered, the menu closed, motion synced, and the mechanical heart\'s button focused once it is ready',
     c.store['systole.heartModel'] === 'steampunk' && J(c.log) === J(['toggleHeroMenu [false]', 'syncHomeMotion']) && mb.focused === 1 && hb.focused === 0, J(c.log));
  c.H.chooseSteampunk(false, c.env); med.cls.delete('is-ready'); c.H.chooseSteampunk(true, c.env);
  ok('anatomy, or a mechanical heart not ready, focuses the heart', c.store['systole.heartModel'] === 'steampunk' && hb.focused === 2 && mb.focused === 1);
}

head('motion and the heart\'s menu (part 7u)');
{
  const t = homeWorld(); t.ids.homePages = stubEl('homePages'); t.ids.atlasPause = stubEl('atlasPause');
  t.H.toggleMotion(t.env);
  ok('paused: the page\'s atlasPaused set, the pages told, the button says Play, pressed, and motion synced',
     t.env.atlasPaused === true && t.ids.homePages.cls.has('atlas-paused') && t.ids.atlasPause.innerHTML === '[play icon-sm]<span>Play motion</span>' && t.ids.atlasPause.attrs['aria-pressed'] === 'true' && J(t.log) === J(['syncHomeMotion']));
  t.H.toggleMotion(t.env);
  ok('and playing again', t.env.atlasPaused === false && !t.ids.homePages.cls.has('atlas-paused') && t.ids.atlasPause.innerHTML === '[pause icon-sm]<span>Pause motion</span>' && t.ids.atlasPause.attrs['aria-pressed'] === 'false');
  const n = homeWorld(); n.ids.heroMenu = stubEl('heroMenu', { hidden: true });
  ok('with no heart button, the menu is left alone', n.run(() => { n.H.toggleMenu(undefined, undefined, n.env); return 'ok'; }) === 'ok' && n.ids.heroMenu.hidden === true);
  const m = homeWorld(); const first = stubEl('first'); m.ids.heroMenu = stubEl('heroMenu', { hidden: true, kids: { 'button:not([hidden])': first } }); m.ids.heroHeartBtn = stubEl('heroHeartBtn');
  m.H.toggleMenu(undefined, { detail: 1 }, m.env);
  ok('a tap opens it, says so, and leaves focus be', m.ids.heroMenu.hidden === false && m.ids.heroHeartBtn.attrs['aria-expanded'] === 'true' && first.focused === 0);
  m.H.toggleMenu(undefined, undefined, m.env);
  ok('a second shuts it', m.ids.heroMenu.hidden === true && m.ids.heroHeartBtn.attrs['aria-expanded'] === 'false');
  m.H.toggleMenu(undefined, { detail: 0 }, m.env);
  ok('opened from the keyboard, focus goes to its first button', m.ids.heroMenu.hidden === false && first.focused === 1);
  m.H.toggleMenu(true, undefined, m.env); const kept = m.ids.heroMenu.hidden; m.H.toggleMenu(false, undefined, m.env);
  ok('and a forced state is that state', kept === false && m.ids.heroMenu.hidden === true);
}

head('the brain\'s neurons (part 7v)');
{
  const L = { nodes: [{ docId: 'Valves' }, { docId: 'Rhythm' }, { docId: 'HF' }] };
  const neurons = [0, 1, 2].map(i => stubEl('n' + i, { dataset: { i: String(i) } }));
  const world = o => { const w = homeWorld(o); w.env.brainArtL = { L }; w.ids.brainInfo = stubEl('brainInfo'); w.ctx.document.querySelectorAll = q => (q === '#brainArt .neuron' ? neurons : []); return w; };
  const n = homeWorld(); n.H.brainPick(0, true, n.env);
  ok('with no layout, a neuron cannot be picked', n.env.brainSel === -1 && n.log.length === 0);
  const p = world(); p.H.brainPick(1, false, p.env);
  ok('picked: the page\'s brainSel, the neuron marked and pressed and the others not, its info drawn in place',
     p.env.brainSel === 1 && J(neurons.map(x => [x.cls.has('sel'), x.attrs['aria-pressed']])) === J([[false, 'false'], [true, 'true'], [false, 'false']]) && p.ids.brainInfo.innerHTML === 'INFO 1' && p.log.length === 0, J(p.log));
  p.H.brainPick(9, true, p.env);
  ok('a neuron the layout has not is passed over', p.env.brainSel === 1);
  const f = world(); f.env.brainLiveRun = { L, st: 'ST' }; f.H.brainPick(2, true, f.env);
  /* Math.random, a function, is null once recorded as JSON. */
  ok('tapped while the brain is live on this layout, the neuron fires', J(f.log) === J(['liveFire ' + J(['ST', L, 2, null, -1, 'tap'])]), J(f.log));
  const s = world(); s.env.brainLiveRun = { L: { nodes: [] }, st: 'ST' }; s.H.brainPick(2, true, s.env);
  ok('but not on a layout it was not given', !s.log.some(x => x.startsWith('liveFire')));
  const t = world(); const g = stubEl('g', { dataset: { i: '2' } });
  t.H.brainTap({ target: { closest: q => (q === '.neuron' ? g : null) } }, t.env); t.H.brainTap({ target: { closest: () => null } }, t.env);
  ok('a tap on a neuron picks it, as a tap; anywhere else, nothing', J(t.log) === J(['brainPick [2,true]']), J(t.log));
  const k = world(); const at = i => stubEl('k' + i, { dataset: { i: String(i) } }); const cur = at(2), next = at(0);
  k.ctx.document.querySelector = q => (q === '#brainArt .neuron[data-i="0"]' ? next : null);
  let prevented = 0; const key = (key, el) => ({ key, target: { closest: q => (q === '.neuron' ? el : null) }, preventDefault: () => prevented++ });
  k.H.brainKey(key('Enter', cur), k.env);
  ok('Enter on a neuron picks it and practises its chapter', J(k.log) === J(['brainPick [2,true]', 'startQuiz ["HF"]']) && prevented === 1, J(k.log));
  k.log.length = 0; k.H.brainKey(key('ArrowRight', cur), k.env);
  ok('an arrow walks to the next neuron, round from the last to the first, and takes the tab stop with it', next.focused === 1 && cur.attrs.tabindex === '-1' && next.attrs.tabindex === '0' && prevented === 2 && k.log.length === 0);
  k.H.brainKey(key('a', cur), k.env); k.H.brainKey(key('Enter', null), k.env);
  ok('another key, or a key off the brain, does nothing', prevented === 2 && k.log.length === 0);
}

head('the pager (part 7v)');
{
  const m = homeWorld(); const r = homeWorld({ reduced: true });
  ok('motion is allowed unless Reduce Motion is asked for', m.H.motionOK(m.env) === true && r.H.motionOK(r.env) === false);
  const s = homeWorld(); s.H.pagerScroll(s.env); s.H.pagerScroll(s.env);
  ok('a scroll asks for one frame however many scrolls come before it', s.frames.length === 1 && s.log.length === 0);
  s.tick(); s.H.pagerScroll(s.env);
  ok('and the frame syncs the pager, after which the next scroll asks again', J(s.log) === J(['homePagerSync']) && s.frames.length === 1, J(s.log));
  const pages = [0, 1, 2].map(i => stubEl('p' + i));
  const y = homeWorld(); y.ids.homePager = stubEl('homePager', { width: 100, scrollLeft: 130, all: { '.home-page': pages } }); y.ids.homePages = stubEl('homePages');
  y.H.pagerSync(y.env);
  ok('each page\'s depth is its distance from where the scroller is, and the nearest page is marked current',
     J(pages.map(x => x.style.props['--hp-d'])) === J(['1.0000', '0.3000', '0.7000']) && y.env.homePage === 1 && J(y.log) === J(['homeMark']), J([pages.map(x => x.style.props['--hp-d']), y.log]));
  y.log.length = 0; y.ids.homePages.dataset.page = '1'; y.H.pagerSync(y.env);
  ok('on the same page, nothing is marked again', y.log.length === 0);
  const z = homeWorld(); z.run(() => z.H.pagerSync(z.env)); z.ids.homePager = stubEl('homePager', { width: 100 }); z.run(() => z.H.pagerSync(z.env));
  ok('with no pager, or no pages, on the screen, nothing', z.log.length === 0, J(z.log));
  const k = homeWorld(); k.ids.homePages = stubEl('homePages'); [0, 1, 2].forEach(i => { k.ids['homePage' + i] = stubEl('homePage' + i); }); k.env.homePage = 1;
  k.H.mark(k.env);
  ok('the current page marked: read by a screen reader and live, the others hidden and inert; the Brain page filled and surveyed; motion and the capsule synced',
     k.ids.homePages.dataset.page === '1' && !doc.body.cls.has('home-dashboard-active') && k.ids.homePage1.attrs['aria-hidden'] === undefined && k.ids.homePage0.attrs['aria-hidden'] === 'true'
     && J(k.log) === J(['inert homePage0 true', 'inert homePage1 false', 'inert homePage2 true', 'homeFillBrain', 'survey ["STATS_ENV"]', 'syncHomeMotion', 'gnavSync']), J(k.log));
  k.log.length = 0; k.env.homePage = 0; k.H.mark(k.env);
  ok('Home itself: the dashboard\'s class, and no Brain to fill', doc.body.cls.has('home-dashboard-active') && !k.log.includes('homeFillBrain'), J(k.log));
  const b = homeWorld(); const circ = stubEl('c', { dataset: { frac: '42.25' } }), zero = stubEl('z', { dataset: { frac: '0' } }), bar = stubEl('b', { dataset: { w: '30' } });
  b.ids.homePage1 = stubEl('homePage1', { all: { 'circle[data-frac]': [circ, zero], '.brain-bar i[data-w]': [bar] } });
  b.H.fillBrain(b.env);
  ok('the Brain page fills two frames after it is first seen', b.ids.homePage1.dataset.filled === '1' && circ.style.strokeDasharray === undefined && (b.tick(), b.tick(), circ.style.strokeDasharray === '42.3 100' && circ.cls.has('is-on') && !zero.cls.has('is-on') && bar.style.width === '30%'));
  const before = b.frames.length; b.H.fillBrain(b.env);
  ok('and only once', b.frames.length === before);
  const gr = homeWorld({ reduced: true }); gr.ids.homePager = stubEl('homePager', { width: 100 });
  gr.H.go(5, gr.env);
  ok('Go, without motion: to the last page at most, marked, and there at once', gr.env.homePage === 2 && gr.ids.homePager.scrollLeft === 200 && J(gr.env.homeLastGo) === J({ to: 2, glide: false }) && J(gr.log) === J(['homeMark', 'homePagerSync']), J(gr.log));
  const gg = homeWorld(); gg.ids.homePager = stubEl('homePager', { width: 100 }); gg.env.homeTween = 7;
  gg.H.go(1, gg.env);
  ok('Go, with motion: the last glide stopped, the snap lifted, and a glide begun', J(gg.env.homeLastGo) === J({ to: 1, glide: true }) && gg.log.includes('cancel 7') && gg.ids.homePager.style.scrollSnapType === 'none' && gg.env.homeTween === 1);
  gg.tick();
  ok('which lands on the page, the snap given back and the pager synced', gg.ids.homePager.scrollLeft === 100 && gg.ids.homePager.style.scrollSnapType === '' && gg.env.homeTween === 0 && gg.log[gg.log.length - 1] === 'homePagerSync', J(gg.log));
  const op = homeWorld(); const back = stubEl('back'); op.sels['#homePage1 .home-back'] = back; op.env.homeTween = 3;
  op.H.open(1, op.env);
  ok('a door glides to its page and offers focus to the way back once the glide is over', J(op.log) === J(['homeGo [1]']) && (op.tick(), back.focused === 0) && (op.env.homeTween = 0, op.tick(), back.focused === 1));
  const oh = homeWorld(); const door = stubEl('door'); oh.sels['#homePage0 .home-door[data-page="2"]'] = door; oh.env.homePage = 2;
  oh.H.open(0, oh.env); oh.tick();
  ok('and Home gives focus back to the door that was used', door.focused === 1);
  const cap = homeWorld(); const item = stubEl('item'); cap.sels['#homePage2 .home-back'] = stubEl('hiddenBack', { rects: 0 }); cap.sels['#gnav .gnav-it[data-go="home"]'] = item;
  cap.H.open(2, cap.env); cap.tick();
  ok('with the page\'s own Home button set aside, the capsule\'s Home item takes it', item.focused === 1);
  const mp = homeWorld(); mp.ids.homePager = stubEl('homePager', { width: 300 }); mp.env.homePage = 2;
  mp.H.mountPager(mp.env); mp.H.mountPager(mp.env);
  ok('after each drawing, back on the page that was showing, synced and marked, with one resize listener',
     mp.ids.homePager.scrollLeft === 600 && J(mp.log) === J(['homePagerSync', 'homeMark', 'homePagerSync', 'homeMark']) && mp.listeners.length === 1 && mp.listeners[0][0] === 'resize');
  mp.ids.homePager.clientWidth = 400; mp.log.length = 0; mp.listeners[0][1]();
  ok('which keeps the page when the iPad turns', mp.ids.homePager.scrollLeft === 800 && J(mp.log) === J(['homePagerSync', 'homeMark']));
}

head('the page keeps each name as one line over HOME_PAGE_ENV (parts 7u and 7v)');
{
  const raw = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'), page = blankComments(raw), n = t => page.split(t).length - 1;
  const LINES = { pearlAll: ['', 'pearlAll('], pearlOpen: ['', 'pearlOpen('], pearlNext: ['auto', 'pearlNext(auto,'], dismissHello: ['', 'dismissHello('],
    homeWallpaper: ['', 'wallpaper('], prefersSteampunk: ['', 'prefersSteampunk('], chooseSteampunk: ['open', 'chooseSteampunk(open,'], toggleAtlasMotion: ['', 'toggleMotion('],
    toggleHeroMenu: ['force,ev', 'toggleMenu(force,ev,'], brainPick: ['i,tap', 'brainPick(i,tap,'], brainTap: ['ev', 'brainTap(ev,'], brainKey: ['ev', 'brainKey(ev,'],
    homeMotionOK: ['', 'motionOK('], homePagerScroll: ['', 'pagerScroll('], homePagerSync: ['', 'pagerSync('], homeMark: ['', 'mark('], homeFillBrain: ['', 'fillBrain('],
    homeGo: ['i', 'go(i,'], homeOpen: ['i', 'open(i,'], mountHomePager: ['', 'mountPager('] };
  const bad = Object.entries(LINES).filter(([k, [a, call]]) => n(`function ${k}(${a}){ return HomeScreen.${call}HOME_PAGE_ENV); }`) !== 1 || n(`function ${k}(`) !== 1).map(([k]) => k);
  ok('each of the twenty is one line into HomeScreen, declared once', bad.length === 0, bad.join(' '));
  ok('and the bodies are no longer the page\'s, nor the pager\'s frame and listener', n('homeRaf') === 0 && n('homeSized') === 0 && n("localStorage.setItem('accsap12.welcomed'") === 0 && n('Pearl.harvest(') === 0);
  const env = page.indexOf('const HOME_PAGE_ENV={'), envEnd = env < 0 ? -1 : page.indexOf('};\n', env) + 2;
  ok('HOME_PAGE_ENV once, below the module\'s slot and above the boot\'s first draw', n('const HOME_PAGE_ENV={') === 1 && env > page.indexOf('@@SLOT[src:src/app/home.js]@@') && envEnd > 0 && envEnd < page.lastIndexOf('\nrender();'));
  ok('and the page keeps the lets the browser suites read and set', /\nlet pearlCache=null;/.test(page) && /\nlet pearlSkips=0;/.test(page) && /\nlet atlasPaused=false, atlas3D=true;/.test(page)
     && /\nlet homePage=0, homeTween=0, homeLastGo=null;/.test(page) && /\nlet brainLiveRun=null, brainSel=-1;/.test(page));
  const c = { calls: [] }; vm.createContext(c);
  const lets = ['pearlCache', 'pearlCurrent', 'pearlPicked', 'pearlSkips', 'atlasPaused', 'homePage', 'homeTween', 'homeLastGo', 'brainSel', 'brainArtL', 'brainLiveRun', 'REF', 'REF_PEARLS', 'Pearl', 'Wallpaper', 'BrainMap', 'StatsScreen', 'STATS_ENV'];
  const fns = ['pearlAll', 'goRefs', 'pearlLadder', 'pearlFit', 'dailyHtml', 'toggleHeroMenu', 'syncHomeMotion', 'setInert', 'homeFillBrain', 'homeMark', 'homePagerSync', 'gnavSync', 'brainInfoHtml', 'brainPick', 'startQuiz', 'homeGo', 'homeMotionOK', 'icon'];
  const ran = (() => { try { vm.runInContext(lets.map(k => `var ${k}='page ${k}';`).join('\n') + '\n' + fns.map(k => `function ${k}(...a){ calls.push(['${k}',...a]); return '${k} back'; }`).join('\n') + '\n' + (envEnd > 0 ? page.slice(env, envEnd).replace(/^const /, 'var ') : ''), c); return 'ran'; } catch (err) { return 'THREW ' + err.message; } })();
  const E = c.HOME_PAGE_ENV || {};
  const HMOD = blankComments(fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'home.js'), 'utf8'));
  const part = HMOD.slice(Math.max(0, HMOD.indexOf('let homeRaf=0, homeSized=false;')), HMOD.indexOf('function goLabs('));   // 7m's goLabs is handed GO_ENV
  const asked = [...new Set([...part.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  ok('every part Home\'s handlers ask of env, HOME_PAGE_ENV gives', ran === 'ran' && asked.length === 36 && asked.every(k => k in E), ran !== 'ran' ? ran : asked.filter(k => !(k in E)).join(' ') || asked.length + ' parts');
  const reads = lets.filter(k => E[k] !== 'page ' + k);
  ok('each name read is the page\'s, asked for when read', reads.length === 0 && (vm.runInContext("homePage='later'", c), E.homePage === 'later'), reads.join(' '));
  const rebound = [...new Set([...part.matchAll(/\benv\.(\w+)=(?!=)/g)].map(m => m[1]))].sort();
  const unset = rebound.filter(k => { try { E[k] = 'SET ' + k; return vm.runInContext(k, c) !== 'SET ' + k; } catch (_) { return true; } });
  ok('each name the module rebinds is the page\'s, set through HOME_PAGE_ENV', J(rebound) === J(['atlasPaused', 'brainSel', 'homeLastGo', 'homePage', 'homeTween', 'pearlCache', 'pearlCurrent', 'pearlPicked', 'pearlSkips']) && unset.length === 0, J(rebound) + ' unset ' + unset.join(' '));
  const arrows = fns.filter(k => k !== 'icon').filter(k => { c.calls.length = 0; const r = E[k]('A1', 'A2'); return r !== k + ' back' || J(c.calls) !== J([[k, ...['A1', 'A2'].slice(0, E[k].length)]]); });
  ok('each function called is an arrow into the page\'s name, so a replacement made in the page is the one reached', arrows.length === 0 && E.icon === c.icon, arrows.join(' '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
