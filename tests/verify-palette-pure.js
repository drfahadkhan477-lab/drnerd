#!/usr/bin/env node
/*
 * The contrast figures written into the palette patches are the figures those
 * palettes actually produce.
 *
 *   node tests/verify-palette-pure.js
 *
 * No browser, no build. AGENTS.md's rule is blunt — "If you write a sentence
 * containing a number, guard it or do not write it" — and two patch headers
 * broke it the day they were written. highcontrast-patch.js quotes relative
 * luminances and contrast ratios to justify every colour it picks, and
 * nothing checked any of it. (calibrationtrack-patch.js quoted a tick ratio
 * for each of six palettes beside the home screen's progress track; those
 * claims went with the track, which the owner took off Home.) Retune one hex and
 * every one of those sentences quietly becomes a lie that reads as evidence.
 *
 * TWO KINDS OF CHECK, AND THE FIRST MATTERS MORE. The properties come first:
 * --border against --card must clear the 3:1 WCAG asks of a non-text
 * boundary, in the one palette that exists for contrast. That is not a
 * documentation concern — the first draft of Contrast measured 2.72:1 there
 * and was nearly shipped. Those assertions are floors and relationships, not
 * snapshots, so retuning a colour for good reasons does not fail them.
 *
 * Then the prose: the quoted numbers are pulled back out of the comments and
 * compared to what the hexes compute to, so a retune must either keep the
 * measurement true or update the sentence. Every one of those has a vacuity
 * guard in front of it, because a regex that stops matching would otherwise
 * find nothing to disagree with and pass — the failure this project has
 * produced more times than any other.
 *
 * WHY THE COLOUR MATH IS LOCAL. Copies of it exist already, in
 * verify-home.js and verify-pearl.js — but they live
 * inside page.evaluate() bodies, so they execute in the browser and cannot
 * require() anything. A shared tests/_colour.js would have exactly one
 * caller, which is an abstraction invented for a second consumer that does
 * not exist. If a second Node-side consumer ever turns up, lift it then.
 *
 * WHAT IT DOES NOT CHECK. Whether any of this looks right; that needs an eye
 * on a real screen.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* The app's own stylesheet, which is what ships. This suite used to read the
   palettes out of the retired patch scripts (theme-, highcontrast- and
   calibrationtrack-patch.js), and by the time the chain was retired those had
   drifted: the app renamed --teal/--teal2 to --accent/--accent-2, so the
   Monitor comparison below was reading a fallback literal, not the palette. */
const CSS_RAW = require('./_appcut.js').stylesheet();
const HC_RAW = CSS_RAW, THEME_RAW = CSS_RAW;
/* Blanked for anything that hunts a PATTERN, raw only where the comments are
   deliberately the subject. Both halves of that are load-bearing: the sweep
   in verify-figfade-pure went red on its own documentation before it was
   blanked, and here the claims live in the comments, so blanking the text the
   claims are read from would leave nothing to read. */
const HC = blankComments(HC_RAW);
const THEME = blankComments(THEME_RAW);

/* ── WCAG relative luminance, sRGB ───────────────────────────────────────── */
const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
function lum(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`not a six-digit hex: ${hex}`);
  const n = parseInt(m[1], 16);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}
const ratio = (a, b) => {
  const x = lum(a), y = lum(b), hi = Math.max(x, y), lo = Math.min(x, y);
  return (hi + 0.05) / (lo + 0.05);
};
const r2 = n => Math.round(n * 100) / 100;
const l3 = n => Math.round(n * 1000) / 1000;

/* A claim is a sentence, and a sentence wraps. The first draft of a check
   here (on the progress track's tick figures, since retired with the track)
   read the source line by line and found four of six figures — "1.34" and
   "on Parchment" sat either side of a line break. It was the vacuity guard that said so rather than the
   comparison, which would otherwise have reported that every claim it could
   find agreed while silently not looking at two of them. So: strip the
   comment furniture and collapse the whitespace before matching anything,
   which also means reflowing a paragraph cannot break these checks. */
const flat = src => src.replace(/^[ \t]*\*[ \t]?/gm, ' ').replace(/\s+/g, ' ');
const HC_FLAT = flat(HC_RAW);

/* ── reading a palette block out of a patch script ───────────────────────── */
function palette(src, id, where) {
  const re = new RegExp('html\\[[^{]*data-palette="' + id + '"\\]\\s*\\{([^}]*)\\}', 'g');
  const hits = [...src.matchAll(re)];
  if (hits.length !== 1) throw new Error(`${where}: expected exactly one "${id}" block, found ${hits.length}`);
  return declarations(hits[0][1]);
}
/* A block's custom properties as a browser reads them: declarations end at a semicolon, and a token counts only when
   its whole value is one six-digit hex. Matching "--name: #hex" anywhere in the text read a token the browser never
   set: a declaration missing its semicolon swallows the next one into its own value, and the regex found the
   swallowed one inside it (seven palettes, December 2026). */
function declarations(body) {
  const out = {};
  for (const d of body.split(';')) {
    const m = /^\s*(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*$/.exec(d);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const CONTRAST = palette(HC, 'contrast', 'the stylesheet');

head('the palettes were actually read');
{
  /* VACUITY GUARD for everything below: a parser that quietly returned an
     empty object would make every ratio check throw or pass on undefined. */
  const need = ['--bg', '--card', '--border', '--border2', '--border3', '--text', '--accent', '--accent-2'];
  const missing = need.filter(k => !CONTRAST[k]);
  ok('the Contrast palette parsed, with every token this suite reads',
     missing.length === 0, missing.length ? `missing ${missing.join(', ')}` : Object.keys(CONTRAST).length + ' tokens');
  /* D6 kept four themes and retired five palettes (src/core/themes.js). A palette block no theme can reach is a
     palette nobody can see and every check still has to read, so the stylesheet styles only the palettes the themes
     name. Read with comments blanked: the comment above the Contrast block names the retired ones. */
  const Themes = require('../src/core/themes.js').Themes;
  const used = new Set(Themes.LIST.map(t => t.palette).filter(Boolean));
  const styled = [...new Set([...THEME.matchAll(/data-palette\s*=\s*"([^"]*)"/g)].map(m => m[1]))];
  ok('the stylesheet styles a palette, so the next check reads something (precondition)', styled.length > 0, styled.join(', ') || 'none found');
  const stray = styled.filter(p => !used.has(p));
  ok('and it styles no palette a theme does not use', stray.length === 0,
     stray.length ? `styled but no theme uses: ${stray.join(', ')}` : `${styled.join(', ')}, each a theme's`);
}

head('the properties Contrast exists for — floors, not snapshots');
{
  const card = CONTRAST['--card'], bg = CONTRAST['--bg'];
  /* THE ONE THAT WAS NEARLY SHIPPED WRONG. WCAG 1.4.11 asks 3:1 of anything
     that bounds a control, and --border is the weight this app bounds them
     with. The first draft measured 2.72:1 here. */
  ok('--border clears 3:1 against --card, the WCAG non-text boundary',
     ratio(CONTRAST['--border'], card) >= 3, `${r2(ratio(CONTRAST['--border'], card))}:1`);
  ok('--border3, the strongest border weight, clears it too',
     ratio(CONTRAST['--border3'], card) >= 3, `${r2(ratio(CONTRAST['--border3'], card))}:1`);
  ok('the ladder is still a ladder — border2 < border < border3',
     ratio(CONTRAST['--border2'], card) < ratio(CONTRAST['--border'], card) &&
     ratio(CONTRAST['--border'], card) < ratio(CONTRAST['--border3'], card),
     [CONTRAST['--border2'], CONTRAST['--border'], CONTRAST['--border3']]
       .map(c => r2(ratio(c, card)) + ':1').join(' < '));

  ok('body text against the ground is far past AA — this is the whole point',
     ratio(CONTRAST['--text'], bg) >= 15, `${r2(ratio(CONTRAST['--text'], bg))}:1`);
  ok('--muted, which carries real text, clears AA against --card',
     ratio(CONTRAST['--muted'], card) >= 4.5, `${r2(ratio(CONTRAST['--muted'], card))}:1`);
  ok('the accent clears AA against the ground as well',
     ratio(CONTRAST['--accent'], bg) >= 4.5, `${r2(ratio(CONTRAST['--accent'], bg))}:1`);
  /* The envelope claim that stood here (the accent no brighter than Monitor's, the brightest accent any sweep had
     passed) went with Monitor (D6). It was a proxy for the composites nothing read. verify-contrast then read every text against the pixels under
     it, until it was removed at the owner's request (December 2026); the composites are unread again. */
}

head('and the figures quoted beside the Contrast palette are those figures');
{
  /* Read from the RAW source: these live in the comments, which is exactly
     what is being checked. */
  const ladder = /Against --card they measure ([\d.]+) \/ ([\d.]+) \/ ([\d.]+):1/.exec(HC_FLAT);
  ok('the border-ladder sentence is still there to check', !!ladder,
     ladder ? ladder[0] : 'the sentence has been reworded — update this regex or drop the claim');
  if (ladder) {
    const want = [ladder[1], ladder[2], ladder[3]].map(Number);
    const got = ['--border2', '--border', '--border3'].map(k => r2(ratio(CONTRAST[k], CONTRAST['--card'])));
    ok('and it matches what the hexes compute to',
       want.every((w, i) => Math.abs(w - got[i]) < 0.011), `says ${want.join(' / ')}, measures ${got.join(' / ')}`);
  }

  /* Each "#HEX (.NNN)" and "#HEX, relative luminance .NNN" / "#HEX, .NNN" in
     the header is a claim about that colour, including the rejected first
     draft — a wrong number is misleading whether or not the colour shipped. */
  const quoted = [...HC_FLAT.matchAll(/(#[0-9A-Fa-f]{6})(?:,(?: relative luminance)?| \()\s*(\.\d{3})\)?/g)]
    .map(m => ({ hex: m[1], claim: Number(m[2]) }));
  ok('the luminance claims are still in the header', quoted.length >= 5, `${quoted.length} found`);
  const wrong = quoted.filter(q => Math.abs(l3(lum(q.hex)) - q.claim) > 0.0011);
  ok('every quoted luminance is what that hex actually measures',
     wrong.length === 0,
     wrong.length ? wrong.map(q => `${q.hex} says ${q.claim}, measures ${l3(lum(q.hex))}`).join(' | ')
                  : quoted.map(q => q.hex + ' ' + q.claim).join(', '));

  const ground = /clearing ([\d.]+):1 against this palette’s own|clearing ([\d.]+):1 against this palette's own/.exec(HC_FLAT);
  ok('the accent-on-ground figure is still quoted', !!ground, ground ? ground[0] : 'sentence reworded');
  if (ground) {
    const want = Number(ground[1] || ground[2]);
    const got = r2(ratio(CONTRAST['--accent'], CONTRAST['--bg']));
    ok('and it matches', Math.abs(want - got) < 0.011, `says ${want}:1, measures ${got}:1`);
  }
}

head('every custom property ends where it should: no declaration swallowed into another\'s value');
{
  /* A declaration without its semicolon runs on into the next, and the browser reads both as one value: invalid
     where a colour is wanted, and the second property never set. Seven palettes lost their stage token and their
     first Labs stop this way (December 2026). Read over the whole stylesheet, comments blanked. */
  const swallowed = [];
  for (const block of THEME.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const d of block[2].split(';')) {
      const m = /^\s*(--[a-z0-9-]+)\s*:([\s\S]*)$/.exec(d);
      if (m && /--[a-z0-9-]+\s*:/.test(m[2])) swallowed.push(`${block[1].trim().split('\n').pop().trim().slice(0, 60)} ${m[1]}`);
    }
  }
  ok('no custom property\'s value holds another declaration', swallowed.length === 0, swallowed.join(' | ') || 'none');
}

head('Home\'s doors: white type on every stop of every palette; and the labs\' monitors, each trace on its ground');
{
  /* docs/DESIGN-PLAN.md, D1. Each door fades from --lab-ground through its two stops, defaults at :root, and a palette
     may set its own. White type sits on all three stops, so each must clear 4.5:1 against white, in every palette and with none. */
  const KEYS = ['rhythm', 'apex'].flatMap(k => ['--lab-' + k + '-mid', '--lab-' + k + '-end']);
  const rootBlock = /:root\s*\{([^}]*--lab-rhythm-mid[^}]*)\}/.exec(THEME);
  const base = {};
  if (rootBlock) Object.assign(base, declarations(rootBlock[1]));
  const navy = (/:root\s*\{[^}]*--navy\s*:\s*(#[0-9a-fA-F]{6})/.exec(THEME) || [])[1];
  ok('the defaults are read: every stop, and the navy the ground defaults to (precondition)', KEYS.every(k => base[k]) && !!navy,
     KEYS.filter(k => !base[k]).join(', ') || Object.keys(base).length + ' stops, navy ' + navy);
  /* And the doors draw from them: a token no rule reads would make every figure below a figure about nothing. */
  const rules = [/\.home-door-labs\s*\{[^}]*var\(--lab-rhythm-mid\)[^}]*var\(--lab-rhythm-end\)/.test(THEME), /\.home-door-apex\s*\{[^}]*var\(--lab-apex-mid\)[^}]*var\(--lab-apex-end\)/.test(THEME)];
  ok('each of the two doors is painted from its ground and its two stops', rules.every(Boolean), JSON.stringify(rules));
  const Themes = require('../src/core/themes.js').Themes;
  const palettes = [null, ...new Set(Themes.LIST.map(t => t.palette).filter(p => p && p !== 'contrast'))];
  /* A lab's card is a monitor of --lab-ground with its signal drawn on it in --lab-trace (design review, December 2026): a
     drawing, so 3:1. */
  const traces = ['rhythm', 'echo', 'practice', 'sessions'].map(k => { const v = (new RegExp('\\.lab-' + k + '\\s*\\{--lab-trace:var\\((--[a-z0-9-]+)\\)\\}').exec(THEME) || [])[1]; return [k, v && (new RegExp(v + '\\s*:\\s*(#[0-9a-fA-F]{6})').exec(THEME) || [])[1]]; });
  const faint = [];
  const low = [], read = [];
  for (const id of palettes) {
    const own = id ? palette(THEME, id, 'the stylesheet') : {};
    for (const [k, hex] of traces) if (!hex || ratio(hex, own['--lab-ground'] || own['--navy'] || navy) < 3) faint.push((id || 'default') + ' ' + k);
    const stops = { '--lab-ground': own['--lab-ground'] || own['--navy'] || navy };
    for (const k of KEYS) stops[k] = own[k] || base[k];
    for (const [k, hex] of Object.entries(stops)) {
      read.push(hex);
      const r = ratio('#FFFFFF', hex);
      if (r < 4.5) low.push(`${id || 'default'} ${k} ${hex} ${r2(r)}:1`);
    }
  }
  ok('each lab has a trace colour, 3:1 or more on its monitor in every palette', new Set(traces.map(t => t[1])).size === 4 && faint.length === 0, faint.join(', ') || JSON.stringify(traces));
  ok(`white type clears 4.5:1 on all ${read.length} stops, ${palettes.length} palettes counting none`,
     read.length === palettes.length * (KEYS.length + 1) && low.length === 0, low.join(' | ') || 'lowest ' + r2(Math.min(...read.map(h => ratio('#FFFFFF', h)))) + ':1');
}

head('DESIGN.md quotes the tokens the stylesheet sets');
{
  /* DESIGN.md's front matter names each value by its token (bg is --bg), in Daylight. A retuned token fails here until
     the document follows it. */
  const front = (/^---\n([\s\S]*?)\n---\n/.exec(read('DESIGN.md')) || [])[1] || '';
  const tokens = blankComments(read('app/css/tokens.css'));
  const value = k => { const m = new RegExp('--' + k + '\\s*:\\s*([^;}]+)').exec(tokens); return m ? m[1].trim() : null; };
  const quoted = [];
  let group = '', role = '';
  for (const line of front.split('\n')) {
    let m;
    if ((m = /^([a-z]+):/.exec(line))) { group = m[1]; role = ''; }
    else if (group === 'typography' && (m = /^  ([\w-]+):$/.exec(line))) role = m[1];
    else if (role && (m = /^    fontSize: "([^"]+)"$/.exec(line))) quoted.push([role, m[1]]);
    else if (/^(colors|rounded|spacing)$/.test(group) && (m = /^  ([\w-]+): "([^"]+)"$/.exec(line))) quoted.push([m[1], m[2]]);
  }
  const wrong = quoted.filter(([k, v]) => value(k) !== v).map(([k, v]) => `${k} ${v}, the stylesheet ${value(k)}`);
  ok('colours, type, radii and spacing were all read from it (precondition)', ['bg', 't-body', 'r', 's4'].every(k => quoted.some(q => q[0] === k)), quoted.length + ' values');
  ok('every value it quotes is the token\'s own', quoted.length > 0 && wrong.length === 0, wrong.join('; ') || 'all agree');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
