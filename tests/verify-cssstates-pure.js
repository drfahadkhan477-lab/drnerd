#!/usr/bin/env node
/**
 * Two states a stylesheet must not lose.
 *
 *   node tests/verify-cssstates-pure.js
 *
 * AUTO ON A DARK DEVICE. Auto sets no data-theme, so a token set for html[data-theme="dark"] alone stays light there
 * (AGENTS.md, "A dark rule needs its Auto twin"). Every custom property tokens.css sets in a plain html[data-theme="dark"]
 * rule is set again under @media(prefers-color-scheme:dark), on :root, html:not([data-theme]) or
 * html:not([data-theme="light"]), unless its light value is the same text, which then follows the dark tokens it names.
 * The card shadows --e1 to --e4 had no twin, so Auto on a dark device drew light-desk shadows (December 2026).
 *
 * KEYBOARD FOCUS. An iPad with a keyboard moves focus with Tab. A rule that removes an element's outline must leave a way
 * to see focus: a :focus or :focus-visible rule for the same element (or for something inside it), or a :focus-within
 * rule for an element that holds it. The search field removed its outline and had neither (December 2026).
 * What holds an element is read from its selector; where the markup holds it in an element its selector does not
 * name, HOLDERS says which, and the reason.
 *
 * Both readers are tried on small texts first: a reader that finds nothing would pass every stylesheet below.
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
const CSS = path.join(ROOT, 'app', 'css');

/* Every rule, with the @media it sits in ('' at top level). Comments are blanked first; nesting deeper than one
   @media is read as one level, which these stylesheets do not go past. */
function rules(css) {
  const t = blankComments(css), out = [];
  const walk = (from, media) => {
    let j = from;
    while (j < t.length) {
      const open = t.indexOf('{', j), close = t.indexOf('}', j);
      if (open < 0 || (close >= 0 && close < open)) return close < 0 ? t.length : close + 1;
      const sel = t.slice(j, open).trim().replace(/\s+/g, ' ');
      if (sel.startsWith('@')) {
        if (/^@(media|supports)/.test(sel)) { j = walk(open + 1, sel.replace(/\s+/g, '')); continue; }
        let d = 1, k = open + 1; while (d && k < t.length) { if (t[k] === '{') d++; else if (t[k] === '}') d--; k++; }
        j = k; continue;
      }
      let k = open + 1; while (k < t.length && t[k] !== '}') k++;
      out.push({ media, sel, list: sel.split(/,(?![^(]*\))/).map(s => s.trim()), body: t.slice(open + 1, k) });
      j = k + 1;
    }
    return j;
  };
  walk(0, '');
  return out;
}
const decls = body => {
  const m = new Map();
  for (const d of body.split(';')) { const i = d.indexOf(':'); if (i > 0) m.set(d.slice(0, i).trim(), d.slice(i + 1).trim()); }
  return m;
};

/* The custom properties set for html[data-theme="dark"] with no twin for Auto on a dark device. */
const AUTO_DARK = /^(:root|html:not\(\[data-theme\]\)|html:not\(\[data-theme="light"\]\))$/;
function untwinned(css) {
  const rs = rules(css), dark = new Map(), light = new Map(), auto = new Set();
  for (const r of rs) {
    const ds = [...decls(r.body)].filter(([p]) => p.startsWith('--'));
    if (!r.media && r.sel === 'html[data-theme="dark"]') ds.forEach(([p, v]) => dark.set(p, v));
    if (!r.media && r.sel === ':root') ds.forEach(([p, v]) => light.set(p, v));
    if (/prefers-color-scheme:dark/.test(r.media) && r.list.some(s => AUTO_DARK.test(s.replace(/\s/g, '')))) ds.forEach(([p]) => auto.add(p));
  }
  return { dark: dark.size, missing: [...dark].filter(([p, v]) => !auto.has(p) && light.get(p) !== v).map(([p]) => p) };
}

/* The rules written for html[data-theme="dark"] and something inside it, whose selector has no Auto twin: the same
   selector under html:not([data-theme]), or html:not([data-theme="light"]), in a @media(prefers-color-scheme:dark)
   block. */
function untwinnedRules(sheets) {
  const rs = sheets.flatMap(([file, css]) => rules(css).map(r => Object.assign(r, { file })));
  const auto = new Set();
  for (const r of rs) if (/prefers-color-scheme:dark/.test(r.media)) r.list.forEach(s => {
    const m = /^html:not\(\[data-theme(="light")?\]\) (.+)$/.exec(s); if (m) auto.add(m[2]); });
  const out = [];
  for (const r of rs) if (!r.media) r.list.forEach(s => {
    const m = /^html\[data-theme="dark"\] (.+)$/.exec(s); if (m && !auto.has(m[1])) out.push(r.file + ' ' + m[1]); });
  return out;
}

/* Where the markup holds an element in one its selector does not name: the selector, and the holder whose :focus-within
   shows focus for it. */
const HOLDERS = {
  '.sb-row input': '.search-bar',   // src/app/search.js: the field sits in .sb-row, in .search-bar
};
const SHOWS = /^(outline(-color|-width|-style)?|box-shadow|border(-color)?|transform|stroke(-width)?|background(-color)?)$/;
const shows = body => [...decls(body)].some(([p, v]) => SHOWS.test(p) && !/^(none|0)$/.test(v));

/* The selectors that remove an outline and leave no way to see focus. */
function unfocusable(sheets) {
  const rs = sheets.flatMap(rules), removed = [], focusSel = new Set();
  for (const r of rs) {
    if (/(^|;)\s*outline\s*:\s*(none|0)\s*(;|$)/.test(r.body + ';')) r.list.forEach(s => removed.push(s));
    else if (shows(r.body)) r.list.forEach(s => focusSel.add(s));
  }
  const lost = removed.filter(s => {
    const base = s.replace(/:focus(-visible)?$/, '');
    const parts = base.split(' ');
    const candidates = [base + ':focus', base + ':focus-visible'];
    for (let i = 1; i <= parts.length; i++) candidates.push(parts.slice(0, i).join(' ') + ':focus-within');
    if (HOLDERS[base]) candidates.push(HOLDERS[base] + ':focus-within');
    const inside = [...focusSel].some(f => f.startsWith(base + ':focus-visible ') || f.startsWith(base + ':focus '));
    return !inside && !candidates.some(c => focusSel.has(c) && c !== s);
  });
  return { removed: removed.length, lost };
}

head('the readers, on small texts');
{
  const t = untwinned(':root{--a:#fff;--b:var(--x)}html[data-theme="dark"]{--a:#000;--b:var(--x);--c:#111}'
    + '@media(prefers-color-scheme:dark){html:not([data-theme]){--c:#111}}');
  ok('a dark token with no Auto twin is found, and one whose light value is the same text is not',
    t.dark === 3 && t.missing.join() === '--a', JSON.stringify(t));
  const u = unfocusable(['.a input{outline:none}.b{outline:none}.b:focus-visible{outline:2px solid red}'
    + '.c i{outline:none}.c:focus-within{box-shadow:0 0 0 3px blue}.d{outline:none}.d:focus{outline:none}']);
  ok('an element that drops its outline with no focus style is found, and one with a style, its own or its holder\'s, is not',
    u.removed === 5 && u.lost.join() === '.a input,.d,.d:focus', JSON.stringify(u));
}

head('Auto on a dark device');
{
  const t = untwinned(fs.readFileSync(path.join(CSS, 'tokens.css'), 'utf8'));
  ok('tokens.css sets dark tokens for the reader to read', t.dark > 0, `${t.dark}`);
  ok('every token set for html[data-theme="dark"] is set for Auto on a dark device too', t.missing.length === 0, t.missing.join(' '));
}

{
  const t = untwinnedRules([['a.css', 'html[data-theme="dark"] .x{opacity:.2}html[data-theme="dark"] .y{opacity:.2}'
    + 'html[data-theme="dark"] .z{opacity:.2}@media(prefers-color-scheme:dark){html:not([data-theme]) .y{opacity:.2}'
    + 'html:not([data-theme="light"]) .z{opacity:.2}}']]);
  ok('a dark rule with no Auto twin is found, and one with its twin is not', t.join() === 'a.css .x', JSON.stringify(t));
  const all = fs.readdirSync(CSS).filter(f => f.endsWith('.css')).map(f => [f, fs.readFileSync(path.join(CSS, f), 'utf8')]);
  ok('every rule for something inside html[data-theme="dark"] has its twin for Auto on a dark device', untwinnedRules(all).length === 0,
    untwinnedRules(all).join(' | '));
}

head('keyboard focus');
{
  /* photoswipe.css is the lightbox's vendored stylesheet: it removes the outline from its own root, which its script
     focuses to hold the dialog, and from an icon inside a button, which is never focused itself. */
  const sheets = fs.readdirSync(CSS).filter(f => f.endsWith('.css') && f !== 'photoswipe.css').map(f => fs.readFileSync(path.join(CSS, f), 'utf8'));
  const u = unfocusable(sheets);
  ok('the stylesheets remove outlines for the reader to read', u.removed > 0, `${u.removed}`);
  ok('every element whose outline is removed shows keyboard focus another way', u.lost.length === 0, u.lost.join(' | '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
