#!/usr/bin/env node
/**
 * A colour written as a hex literal goes in a token, not in a rule or a script (roadmap D1, part c).
 *
 *   node tests/verify-hexcolours-pure.js
 *
 * WHY. A theme reaches a colour only through a custom property. A rule that writes #EF4444, or a script that hands one to
 * the page, paints the same colour in Daylight, Midnight and Contrast, and nothing says so. D1 asks for one design language:
 * colours declared once, as tokens, and every other place naming the token.
 *
 * WHAT COUNTS. Comments are blanked first (tests/_source.js), so a comment quoting a colour is not one.
 *   - In a stylesheet, hex literals in declarations count. Only tokens.css
 *     and themes.css may introduce them in a custom property's value.
 *   - In scripts and the shell, literals count except HTML character
 *     references. Three, four, six and eight hex digits are supported.
 *
 * KNOWN records exact legacy colors and occurrences by file, including fixed
 * canvas and annotation palettes, browser chrome and the vendored stylesheet.
 * Replacing a grandfathered color with a different one requires a token or
 * an explicit edit to the allowance. Remove entries when a literal moves.
 *
 * The reader is tried on small texts first, one for each way it could be wrong: a reader that finds nothing would pass
 * every file below. It does not read colours written as rgb(), hsl() or names; those are not counted, here or anywhere.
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
const J = JSON.stringify;

const ROOT = path.join(__dirname, '..');
const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9A-Za-z_-])/g;

/* Stylesheet: comments and strings blanked, positions kept. Then each hex literal is read by what stands around it: the
   next of { ; } after it is { for a selector; the declaration it is in starts after the last { ; } before it. */
function cssHexes(css, tokenSheet = false) {
  const t = blankComments(css).replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, m => m.replace(/[^\n]/g, ' '));
  const out = [];
  for (const m of t.matchAll(HEX)) {
    const after = t.slice(m.index).search(/[{;}]/);
    if (after >= 0 && t[m.index + after] === '{') continue;                      // an id in a selector
    const before = Math.max(t.lastIndexOf('{', m.index), t.lastIndexOf(';', m.index), t.lastIndexOf('}', m.index));
    if (tokenSheet && /^\s*--[A-Za-z0-9_-]+\s*:/.test(t.slice(before + 1, m.index))) continue;  // a token's value
    out.push({ hex: m[0], line: t.slice(0, m.index).split('\n').length });
  }
  return out;
}
/* Script, or the shell: comments blanked, strings kept (a colour in a script is in a string). */
function scriptHexes(src) {
  const t = blankComments(src), out = [];
  for (const m of t.matchAll(HEX)) {
    if (m.index > 0 && t[m.index - 1] === '&') continue;                         // &#8212; is a character, not a colour
    out.push({ hex: m[0], line: t.slice(0, m.index).split('\n').length });
  }
  return out;
}

head('the reader, on small texts');
{
  const hx = css => cssHexes(css).map(h => h.hex);
  ok('a colour in a rule is found', J(hx('.a{color:#EF4444}')) === '["#EF4444"]', J(hx('.a{color:#EF4444}')));
  ok('in any of its lengths, 3, 4, 6 and 8', J(hx('.a{color:#fff;background:#ffff;border-color:#a1b2c3;outline-color:#a1b2c3d4}')) === '["#fff","#ffff","#a1b2c3","#a1b2c3d4"]');
  ok('and inside a longer value, as the last declaration of a block', J(hx('.a{box-shadow:0 1px 2px #000}')) === '["#000"]');
  const token = ':root{--red:#DC2626;--edge:0 0 0 1px #fff}';
  ok('a token value is exempt only in a palette stylesheet',
     cssHexes(token, true).length === 0 && J(hx(token)) === '["#DC2626","#fff"]');
  ok('a regular rule in a palette stylesheet is counted',
     J(cssHexes(token + '.a{color:#111}', true).map(h => h.hex)) === '["#111"]');
  ok('an id in a selector is not a colour, nor one with a pseudo-class before it', hx('#fade{color:red}.x:not(#bad) b{color:red}').length === 0);
  ok('a colour in a comment or a string is not one', hx('/* #EF4444 */.a::after{content:"#EF4444"}').length === 0);
  ok('five digits, or a name that runs on, is not a colour', hx('.a{color:#abcde}.b{color:#fff-ish}').length === 0);
  ok('each is reported with its line', (() => { const h = cssHexes('.a{}\n.b{color:#123}'); return h.length === 1 && h[0].line === 2; })());
  const sx = src => scriptHexes(src).map(h => h.hex);
  ok('in a script, a colour in a string is found', J(sx("const c='#EF4444', d=`#0891B2`;")) === '["#EF4444","#0891B2"]');
  ok('and one in a comment is not', sx('// #EF4444\n/* #0891B2 */ const x=1;').length === 0);
  ok('a character reference is not a colour', sx("html='&#8212; &#x2014;'").length === 0);
}

/* Every stylesheet the pages ship, the shell, and every module in src/. */
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]);
const rel = f => path.relative(ROOT, f).replace(/\\/g, '/');
const files = [
  ...fs.readdirSync(path.join(ROOT, 'app', 'css')).filter(f => f.endsWith('.css')).sort().map(f => path.join(ROOT, 'app', 'css', f)),
  path.join(ROOT, 'app', 'systole.html'),
  ...walk(path.join(ROOT, 'src')).filter(f => f.endsWith('.js')).sort(),
];
const found = new Map(files.map(f => {
  const text = fs.readFileSync(f, 'utf8');
  const file = rel(f);
  const tokenSheet = file === 'app/css/tokens.css' || file === 'app/css/themes.css';
  return [file, f.endsWith('.css') ? cssHexes(text, tokenSheet) : scriptHexes(text)];
}));

/* Legacy allowances. These include artwork, platform colors and vendor CSS. */
const KNOWN = {
  'app/css/apex.css': [
    '#053e2e', '#0c2a5b', '#3f2d06', '#500724', '#6ee7b7', '#93c5fd', '#d1fae5', '#dbeafe', '#e6fbf7',
    '#e6fbf7', '#e6fbf7', '#f9a8d4', '#fcd34d', '#fce7f3', '#fef3c7', '#fff', '#fff',
  ],
  'app/css/cardiac.css': [
    '#000', '#000', '#000', '#000', '#000', '#000', '#000', '#000', '#050d1a',
    '#0b1622', '#0b1622', '#5eead4', '#5eead4', '#fff', '#fff', '#fff',
  ],
  'app/css/gnav.css': [
    '#000', '#000', '#05202e', '#06131f', '#0b2236', '#0b3247', '#113046', '#2a8fa8', '#38bdf8',
    '#4ade80', '#4ade80', '#5eead4', '#5eead4', '#5eead4', '#5eead4', '#5eead4', '#5eead4', '#5eead4',
    '#7dd3fc', '#8ff3ea', '#9af5ec', '#c3cfdc', '#c3cfdc', '#c3cfdc', '#c3cfdc', '#c8fbf5', '#d5dee8',
    '#d5dee8', '#f0f9ff', '#f1f5f9', '#f1f5f9', '#f1f5f9', '#fb7185', '#fbbf24', '#fbbf24', '#fda4af',
    '#fff', '#fff', '#fff',
  ],
  'app/css/home.css': [
    '#000', '#000', '#000', '#04222a', '#2dd4bf', '#2e1065', '#38bdf8', '#38bdf8', '#5eead4',
    '#5ef2b0', '#5ef2b0', '#7dd3fc', '#7dd3fc', '#7dd3fc', '#7dd3fc', '#99f6e4', '#c4b5fd', '#fff',
    '#fff', '#fff', '#fff', '#fff', '#fff', '#fff', '#fff',
  ],
  'app/css/nav.css': [
    '#172c48', '#193652', '#263b54', '#294764', '#352c47', '#86d4ed', '#abc0d7', '#f0a3a7', '#f6e2ba',
    '#fff', '#fff',
  ],
  'app/css/photoswipe.css': ['#000', '#222', '#4f4f4f', '#4f4f4f', '#fff'],
  /* The browser bar colours of the dark themes, written twice by necessity: the pre-paint script in the shell (_B) and
     the theme table run before and outside any stylesheet, and a meta theme-color takes no var(). The five of December
     2026 are Flexoki Dark, Catppuccin Mocha, Nord Night, Soft Dark and Ink. */
  'app/systole.html': [
    '#000000', '#060606', '#07110d', '#0891b2', '#0a1628', '#0e0b1a', '#100f0f', '#10b981', '#111e35', '#121212', '#181825',
    '#242933', '#34d399', '#5eead4',
    '#7dd3fc', '#86efac', '#ef4444', '#eff3f8', '#eff3f8', '#f59e0b', '#f87171', '#f9a8d4', '#fdba74',
    '#fde047',
  ],
  'src/core/physio.js': ['#22b07d', '#2aa9e0', '#4bc3d6', '#a98bf0', '#c79be8', '#f0555f', '#f09a4a'],
  /* The live wallpapers' scenery (December 2026): a sky at each hour, ridges, aurora and grass, drawn into a canvas, which
     takes no var(); artwork, as physio.js's chambers are. */
  'src/ui/wallpaper.js': ['#030716', '#04070f', '#060a1a', '#060a1a', '#06130a', '#070c18', '#0b1028', '#0b1a1a', '#0e1430', '#0e1628', '#0e1a33', '#0e2214', '#141b3a', '#141b3a', '#16213a', '#1e2148', '#262a5c', '#3a2a55', '#3f4566', '#3f4a2c', '#4c4a86', '#5b6fa8', '#5b6fa8', '#5c6b8f', '#5e668e', '#6e7a52', '#6fb4ee', '#7d86ae', '#7fa8d8', '#8ec5f2', '#9b4f72', '#c9a27e', '#c9b8d8', '#d2eafb', '#dceefb', '#f08a5d', '#f4a27a', '#f6d3a2', '#ffffff', '#ffffff'],
  'src/core/themes.js': ['#000000', '#060606', '#07110d', '#0a1628', '#0a1628', '#0e0b1a', '#100f0f', '#121212', '#181825', '#242933', '#eff3f8'],
  'src/lab/ui.js': ['#888'],
  'src/ui/apex.js': ['#fff'],
  'src/ui/ecg12.js': [
    '#0284c7', '#0e1622', '#111827', '#2dd4bf', '#6b7280', '#94a3b8', '#f1f5f9', '#fff8f7',
  ],
  'src/ui/wiggers.js': [
    '#0d9488', '#0e1622', '#0e7fbf', '#0e9463', '#0e97ae', '#0f172a', '#2dd4bf', '#34c48c', '#475569',
    '#4fb8ec', '#5bd0e2', '#6b7c93', '#7c5cd6', '#94a3b8', '#9757c9', '#9aa9bc', '#b79cf5', '#c68a05',
    '#d3abf0', '#d97a17', '#e03b46', '#e7edf5', '#f2c14e', '#f5a85c', '#ff6b74', '#ffffff',
  ],
};
head('the stylesheets, the shell and src/, against what they held');
{
  ok('there is something to read: the stylesheets, the shell and the modules', files.length > 40 && found.get('app/systole.html') !== undefined && [...found.keys()].some(f => f.startsWith('app/css/')), files.length + ' files');
  ok('and the reader finds colours in them, so a reader gone blind cannot pass', [...found.values()].some(hexes => hexes.length > 0));
  const over = [], under = [];
  for (const [file, hexes] of found) {
    const remaining = [...(KNOWN[file] || [])];
    for (const { hex, line } of hexes) {
      const index = remaining.indexOf(hex.toLowerCase());
      if (index < 0) over.push(file + ':' + line + ' ' + hex);
      else remaining.splice(index, 1);
    }
    if (remaining.length) under.push(file + ' ' + remaining.join(', '));
  }
  ok('no file holds a new hex colour outside a shared token', over.length === 0, over.join(' · ') || 'none');
  ok('removed literals are removed from the allowance too', under.length === 0, under.join(' · ') || 'none');
  const gone = Object.keys(KNOWN).filter(f => !found.has(f));
  ok('every file the table names is still read', gone.length === 0, gone.join(' ') || 'none');
}

head('the review ratings are tokens');
{
  const page = blankComments(fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8'));
  const ratings = (page.match(/const RATINGS=\[([\s\S]*?)\];/) || [])[1] || '';
  const names = [...ratings.matchAll(/'var\((--[a-z-]+)\)'/g)].map(m => m[1]);
  ok('the four ratings name a custom property each, and no colour', names.length === 4 && new Set(names).size === 4 && !HEX.test(ratings), J(names));
  HEX.lastIndex = 0;
  const tokens = blankComments(fs.readFileSync(path.join(ROOT, 'app', 'css', 'tokens.css'), 'utf8'));
  const declared = names.filter(n => new RegExp('[{;\\s]' + n + '\\s*:\\s*#[0-9A-Fa-f]{6}\\b').test(tokens));
  ok('and tokens.css declares each, so a theme can reach it', declared.length === 4, J(declared));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
