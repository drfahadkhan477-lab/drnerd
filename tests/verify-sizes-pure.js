#!/usr/bin/env node
/*
 * A size, a space or a corner goes in a token, not in a rule (DESIGN.md: "Do take every colour, size, radius and space from
 * a token"; verify-hexcolours-pure does the same for colours).
 *
 *   node tests/verify-sizes-pure.js
 *   node tests/verify-sizes-pure.js --write     after taking typed sizes out: writes the shorter list, and refuses a longer one
 *
 * WHY. The audit of December 2026 found most sizes typed in the feature sheets, about half of the spaces off the four-point
 * scale. Those whose value a token has became the token, so nothing moved. What is left, by file, is in tests/size-literals.json:
 * values no token has, and sizes inside calc(), min(), max() and clamp(). It may only get shorter.
 *
 * SHAPE (December 2026, the design review). Three corners and three shadows: no corner of 7px or more is typed (a smaller one is
 * a hairline mark's own), and a shadow that falls (off to a side and blurred) is --e1, --e2 or --e3. A ring, a glow and an
 * inset line are not elevation, and are left to their rules. And capitals: a label is written as a sentence.
 *
 * WHAT COUNTS. In every stylesheet but tokens.css and the vendored viewer's: px in font-size, in font (its size alone), in a
 * border-radius, and in padding, margin and gap. Comments are blanked first. Not read: widths, heights and offsets, which are
 * a thing's own measure; rem and em; and styles written in markup or by a script.
 *
 * The reader is tried on small texts first, one for each way it could be wrong: a reader that finds nothing would pass every
 * file below.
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

const ROOT = path.join(__dirname, '..'), CSS = path.join(ROOT, 'app', 'css'), LIST = path.join(__dirname, 'size-literals.json');
const KINDS = [
  ['font', /(?<![-\w])(font-size|font)\s*:\s*([^;{}]+)(?=[;}])/g, /^--t-/],
  ['radius', /(?<![-\w])(border(?:-(?:top|bottom)-(?:left|right))?-radius)\s*:\s*([^;{}]+)(?=[;}])/g, /^--(r[23]?|pill)$/],
  ['space', /(?<![-\w])((?:padding|margin)(?:-(?:top|right|bottom|left))?|(?:row-|column-)?gap)\s*:\s*([^;{}]+)(?=[;}])/g, /^--s\d+$/],
];

/* tokens.css → { font: { 13: '--t-meta' }, … }, and any of those names given more than one value. */
function scales(css) {
  const seen = {}, twice = [];
  for (const m of blankComments(css).matchAll(/(--[a-z0-9-]+)\s*:\s*(\d+)px\s*(?=[;}])/g)) {
    if (!KINDS.some(([, , name]) => name.test(m[1]))) continue;
    if (seen[m[1]] !== undefined) twice.push(m[1]); else seen[m[1]] = m[2];
  }
  const by = {};
  for (const [kind, , name] of KINDS) by[kind] = Object.fromEntries(Object.entries(seen).filter(([n]) => name.test(n)).map(([n, v]) => [v, n]));
  return { by, twice, names: Object.keys(seen) };
}
/* A stylesheet → each typed size: { kind, px, line, inside } (inside a function, or a negative: neither can be swapped for a
   token as it stands). A nought needs no token. */
function typed(css) {
  const t = blankComments(css), out = [];
  for (const [kind, re] of KINDS) for (const d of t.matchAll(re)) {
    const value = d[2], from = d.index + d[0].length - value.length;
    let sizes = [...value.matchAll(/(?<![\w.#])(-?)(\d*\.?\d+)px\b/g)];
    if (d[1] === 'font') sizes = sizes.filter(m => !value.slice(0, m.index).includes('/')).slice(0, 1);
    for (const m of sizes) {
      if (+m[2] === 0) continue;
      const before = value.slice(0, m.index), inside = !!m[1] || (before.match(/\(/g) || []).length > (before.match(/\)/g) || []).length;
      out.push({ kind, px: m[1] + String(+m[2]), line: t.slice(0, from + m.index).split('\n').length, inside });
    }
  }
  return out;
}

head('the reader, on texts it could be wrong about');
{
  const say = css => typed(css).map(x => x.kind + ' ' + x.px + (x.inside ? ' in' : '')).join(', ');
  ok('a size, a corner and each side of a space are found, in a rule and at its end', say('.a{font-size:13px;border-radius:8px;padding:4px 12px}') === 'font 13, radius 8, space 4, space 12', say('.a{font-size:13px;border-radius:8px;padding:4px 12px}'));
  ok('a font\'s size is found, and its line height and its family are not', say('.a{font:700 13px/20px var(--font-sans);margin:0}') === 'font 13', say('.a{font:700 13px/20px var(--font-sans);margin:0}'));
  ok('one side, one corner and either gap are found', say('.a{margin-left:6px;border-top-left-radius:5px;row-gap:7px}') === 'radius 5, space 6, space 7', say('.a{margin-left:6px;border-top-left-radius:5px;row-gap:7px}'));
  ok('a token, a comment, a width, a scroll margin, a media query and a nought are not', say('/* gap:9px */@media(max-width:699px){.a{width:44px;scroll-margin:9px;padding:var(--s2) 0px;--pad:9px}}') === '', say('/* gap:9px */@media(max-width:699px){.a{width:44px;scroll-margin:9px;padding:var(--s2) 0px;--pad:9px}}') || 'none');
  ok('one in a function, or below nought, is told from one that stands alone', say('.a{padding:max(12px,var(--sat)) 12px;margin-top:-8px}') === 'space 12 in, space 12, space -8 in', say('.a{padding:max(12px,var(--sat)) 12px;margin-top:-8px}'));
}

head('the scales');
const { by, twice, names } = scales(fs.readFileSync(path.join(CSS, 'tokens.css'), 'utf8'));
const sheets = fs.readdirSync(CSS).filter(f => f.endsWith('.css') && f !== 'tokens.css' && f !== 'photoswipe.css').sort();
const text = Object.fromEntries(sheets.map(f => [f, fs.readFileSync(path.join(CSS, f), 'utf8')]));
ok('tokens.css holds the type ladder, the spaces and the corners', Object.keys(by.font).length === 11 && Object.keys(by.space).length === 12 && Object.keys(by.radius).length === 4, J(by));
const again = twice.concat(sheets.flatMap(f => [...blankComments(text[f]).matchAll(/(--[a-z0-9-]+)\s*:/g)].map(m => m[1]).filter(n => names.includes(n)).map(n => f + ' ' + n)));
ok('and each is given its value once, so a token is the same size on every screen', again.length === 0, again.join(', ') || 'none again');

head('the feature stylesheets');
const found = Object.fromEntries(sheets.map(f => [f, typed(text[f])]));
ok('there is something to read, and the reader finds sizes in it, so a reader gone blind cannot pass', sheets.length >= 15 && Object.values(found).flat().length > 100, sheets.length + ' sheets');
const swap = sheets.flatMap(f => found[f].filter(x => !x.inside && by[x.kind][x.px]).map(x => `${f}:${x.line} ${x.px}px is var(${by[x.kind][x.px]})`));
ok('no size is typed where a token has it', swap.length === 0, swap.slice(0, 6).join(' · ') || 'none');

/* file → "kind px" → how many */
const tally = list => { const n = {}; for (const x of list) { const k = x.kind + ' ' + x.px; n[k] = (n[k] || 0) + 1; } return Object.fromEntries(Object.entries(n).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))); };
const now = Object.fromEntries(sheets.map(f => [f, tally(found[f])]).filter(([, t]) => Object.keys(t).length));
const kept = fs.existsSync(LIST) ? JSON.parse(fs.readFileSync(LIST, 'utf8')) : null;
const keys = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])];
const more = [], fewer = [];
if (kept) for (const f of keys(now, kept)) for (const k of keys(now[f], kept[f])) {
  const has = (now[f] || {})[k] || 0, may = (kept[f] || {})[k] || 0;
  if (has > may) more.push(`${f}:${(found[f] || []).filter(x => x.kind + ' ' + x.px === k).map(x => x.line).join(',')} ${k}px, ${has} where ${may} may be`);
  if (has < may) fewer.push(`${f} ${k}px, ${has} of ${may}`);
}
if (process.argv.includes('--write')) {
  if (more.length) { console.error('\nnot written: the list may only get shorter\n  ' + more.join('\n  ')); process.exit(1); }
  fs.writeFileSync(LIST, JSON.stringify(now, null, 1) + '\n');
  console.log('\nwrote ' + path.relative(ROOT, LIST)); process.exit(0);
}
const total = Object.values(now).flatMap(t => Object.values(t)).reduce((a, b) => a + b, 0);
ok('no sheet has a typed size it did not have: a new one is a token', !!kept && more.length === 0, more.slice(0, 6).join(' · ') || total + ' left, none new');
ok('and one taken out is taken off the list (--write)', !!kept && fewer.length === 0, fewer.slice(0, 6).join(' · ') || 'none');

head('three corners, three shadows, and labels as sentences');
{
  const big = f => typed(text[f]).filter(x => x.kind === 'radius' && !x.inside && +x.px >= 7);
  ok('a corner of 7px or more is found, and a smaller one is not taken for it', typed('.a{border-radius:14px}.b{border-radius:3px}').filter(x => x.kind === 'radius' && +x.px >= 7).length === 1);
  const corners = sheets.flatMap(f => big(f).map(x => `${f}:${x.line} ${x.px}px`));
  ok('no sheet types a corner of its own: they are --r, --r2, --r3 or the pill', corners.length === 0, corners.slice(0, 6).join(' · ') || 'none');

  /* Each layer of each box-shadow that falls: not inset, moved, and blurred. */
  const falls = css => { const t = blankComments(css), out = [];
    for (const m of t.matchAll(/(?<![-\w])box-shadow\s*:\s*([^;{}]+)/g)) { let d = 0, cur = ''; const layers = [];
      for (const ch of m[1]) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { layers.push(cur); cur = ''; } else cur += ch; } layers.push(cur);
      for (const l of layers) { const n = /^\s*(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+([\d.]+)/.exec(l);
        if ((n && !/\binset\b/.test(l) && (+n[1] || +n[2]) && +n[3]) || /var\(--(?!e[123]\b)(?:e\d|shadow(?!-glow)|gl-(?:lift|drop))/.test(l)) out.push(t.slice(0, m.index).split('\n').length + ' ' + l.trim().slice(0, 40)); } }
    return out; };
  ok('a shadow that falls is found; a ring, a glow, an inset line and a step are not', falls('.a{box-shadow:0 4px 9px red}').length === 1 && falls('.a{box-shadow:var(--e1),0 8px 24px rgba(0,0,0,.2)}').length === 1 && falls('.a{box-shadow:var(--e4)}').length === 1
    && falls('.a{box-shadow:0 0 0 2px red,0 0 8px red,inset 0 1px 2px red,var(--e2),var(--shadow-glow)}').length === 0);
  const drops = sheets.flatMap(f => falls(text[f]).map(x => f + ':' + x));
  ok('no sheet draws a shadow of its own: they are --e1, --e2 or --e3', drops.length === 0, drops.slice(0, 5).join(' · ') || 'none');
  const steps = [...new Set([...blankComments(fs.readFileSync(path.join(CSS, 'tokens.css'), 'utf8')).matchAll(/--e(\d+)\s*:/g)].map(m => m[1]))].sort();
  ok('and tokens.css has those three, and no other step', J(steps) === J(['1', '2', '3']), J(steps));

  /* The concept's first letter, which is a sentence's own capital, and the echo monitor's readout, which is the machine's. */
  const caps = f => [...blankComments(text[f]).matchAll(/([^{}]*)\{[^{}]*text-transform\s*:\s*uppercase/g)].map(m => m[1].trim().split('\n').pop()).filter(s => !/^\.pearl-concept::first-letter$|^\.echo-signal$/.test(s));
  const loud = sheets.flatMap(f => caps(f).map(s => f + ' ' + s));
  ok('no label is set in capitals, but for the echo monitor\'s readout', loud.length === 0 && /uppercase/.test(text['echo.css']), loud.slice(0, 5).join(' · ') || 'none');
}

head('a button is the app\'s, whatever kind it is');
{
  const plain = (blankComments(text['base.css']).match(/(?:^|})\s*\.btn\{([^}]*)\}/) || [])[1] || '';
  ok('a plain .btn is given a ground, an ink and a border, so none is the browser\'s grey', ['background:var(--card)', 'color:var(--text)', 'border:1.5px solid var(--border)'].every(d => plain.includes(d)), plain);
  const later = sheets.filter(f => /(?:^|})\s*\.btn\{[^}]*(?:background|border\s*:|[;{]color)/.test(blankComments(text[f])) && f !== 'base.css');
  ok('and no other sheet takes one of them back from every button', later.length === 0, later.join(' ') || 'none');
  const lifted = sheets.filter(f => /\.btn-next[^{},]*\{[^}]*box-shadow\s*:\s*(?!none)/.test(blankComments(text[f])));
  ok('nor does any sheet lift the filled button, a pointer over it or not', lifted.length === 0, lifted.join(' ') || 'none');
  ok('the filled button is flat: no sheen, light or lift is laid on a button (nav.css)', !/\.btn[^,{]*::after/.test(blankComments(text['nav.css'])) && !/\.btn-next[^{]*\{[^}]*(gradient|box-shadow)/.test(blankComments(text['nav.css'])));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
