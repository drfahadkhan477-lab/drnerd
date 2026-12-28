#!/usr/bin/env node
/*
 * The app's themes, and which one a saved choice is — src/core/themes.js.
 *
 *   node tests/verify-themes-pure.js
 *
 * Pure Node. The table is the module's; what is held here is what the app relies on of it, and that the script which
 * adopts the saved theme before anything paints (app/systole.html's first inline script, which runs ahead of every
 * module) draws each theme as the table says.
 *
 * What is measured, rather than assumed:
 *   - every theme has an id of its own, a group of light or dark, a mode its group allows (Auto is light's), a
 *     palette or none, and its browser chrome color; swatches are CSS.
 *   - a saved choice is its own theme; the old 'dark' and 'light' are Midnight and Daylight, and the themes still retired
 *     with D6 each the kept theme of its own lightness; anything else is Auto;
 *   - a theme is dark by its mode, and Auto by the system, which is asked only for Auto;
 *   - only Auto follows the system; the next theme after the last is the first;
 *   - the script before paint gives every theme, and every old name, the mode and palette the table gives;
 *   - the page's names are the calls into this, written into the page once, above them.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { blankComments } = require('./_source.js');
const T = require('../src/core/themes.js').Themes;

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const J = v => JSON.stringify(v);
const safely = fn => { try { return fn(); } catch (e) { return 'THREW ' + e.message; } };
const HEX = /^#[0-9A-F]{6}$/i;

head('every theme is one the app can draw');
{
  const ids = T.LIST.map(t => t.id);
  ok('each has an id of its own, and byId finds it', new Set(ids).size === ids.length && ids.every(id => T.byId[id] && T.byId[id].id === id), ids.join(' '));
  ok('each is light or dark, with a mode its group allows: Auto is light\'s', T.LIST.every(t => (t.group === 'light' && ['auto', 'light'].includes(t.mode)) || (t.group === 'dark' && t.mode === 'dark')),
     J(T.LIST.filter(t => !((t.group === 'light' && ['auto', 'light'].includes(t.mode)) || (t.group === 'dark' && t.mode === 'dark'))).map(t => t.id)));
  ok('Auto is the first, and the only one that follows the system', T.LIST[0].id === 'auto' && T.LIST.filter(t => t.mode === 'auto').length === 1);
  ok('each has a palette or none, a name, and only a browser chrome color in the theme table', T.LIST.every(t => (t.palette === null || /^[a-z]+$/.test(t.palette)) && t.name && !('bg' in t) && !('ac' in t) && HEX.test(t.bar)));
}

head('which theme a saved choice is');
{
  ok('a saved id is its own theme', T.LIST.every(t => safely(() => T.def(t.id)) === t));
  ok('the old dark and light are Midnight and Daylight', safely(() => T.def('dark').id) === 'midnight' && safely(() => T.def('light').id) === 'daylight');
  /* D6 retired five themes; the owner brought Nocturne and Monitor back (December 2026). A choice saved under a name
     still retired is the kept theme of the same lightness, so an upgrade never turns someone's page from dark to light
     or back; and no old name is a theme still in the table. */
  const RETIRED = { slate: 'daylight', parchment: 'daylight', cathlab: 'midnight', softdark: 'flexokidark' };   // Soft Dark after D6, by the owner's choice
  ok('Nocturne and Monitor are offered again, dark, each with its own palette, and a choice saved under either is that theme',
     ['nocturne', 'monitor'].every(id => T.byId[id] && T.byId[id].mode === 'dark' && T.byId[id].palette === id && safely(() => T.def(id).id) === id),
     ['nocturne', 'monitor'].map(id => id + ':' + safely(() => T.def(id).id)).join(' '));
  ok('the four retired are not offered', Object.keys(RETIRED).every(id => !T.byId[id]), Object.keys(RETIRED).filter(id => T.byId[id]).join(' ') || 'none of them');
  ok('and a choice saved under one is the kept theme of its own lightness',
     Object.entries(RETIRED).every(([old, now]) => safely(() => T.def(old).id) === now),
     Object.keys(RETIRED).map(old => old + ':' + safely(() => T.def(old).id)).join(' '));
  ok('every old name is a theme the table has, and none is still a theme of its own',
     Object.entries(T.OLD || {}).every(([old, now]) => !T.byId[old] && !!T.byId[now]) && Object.keys(T.OLD || {}).length === 6,
     Object.entries(T.OLD || {}).map(([o, n]) => o + '→' + n).join(' ') || 'no OLD');
  /* A restored backup's theme is any string (ProgressData only asks that it be one), and the table is a plain
     object: "constructor" found Object itself, "__proto__" its prototype, and the page set data-theme="undefined" and
     drew no theme at all. */
  const inherited = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'];
  ok('a name every object inherits is no theme, and is Auto', inherited.every(v => safely(() => T.def(v)) === T.byId.auto), inherited.map(v => { const t = safely(() => T.def(v)); return v + ':' + (t && t.id || typeof t); }).join(' '));
  ok('nothing saved, or a name no theme has, is Auto', [undefined, null, '', 'sepia', 'Midnight'].every(v => safely(() => T.def(v)) === T.byId.auto), [undefined, null, '', 'sepia', 'Midnight'].map(v => safely(() => T.def(v).id)).join(' '));
}

head('dark, light, or as the system is');
{
  let asked = 0; const sys = d => () => (asked++, d);
  ok('a dark theme is dark and a light one light, the system not asked', T.isDark(T.byId.midnight, sys(false)) === true && T.isDark(T.byId.daylight, sys(true)) === false && asked === 0, asked + ' asked');
  ok('Auto is as the system is', T.isDark(T.byId.auto, sys(true)) === true && T.isDark(T.byId.auto, sys(false)) === false && asked === 2);
  ok('and light where the system cannot say', T.isDark(T.byId.auto, null) === false && T.isDark(T.byId.auto, () => undefined) === false);
  ok('only Auto follows the system, and no theme at all does', T.followsSystem(T.byId.auto) && !T.followsSystem(T.byId.midnight) && !T.followsSystem(T.byId.contrast) && T.followsSystem(null));
  ok('the next theme is the one after it, and after the last, the first', safely(() => T.next('auto')) === T.LIST[1].id && safely(() => T.next(T.LIST[T.LIST.length - 1].id)) === 'auto');
}

head('the script before paint draws each theme as the table says');
{
  /* It runs ahead of every module, so it has a map of its own. Read with comments blanked, and run on its own. */
  const page = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const m = /var _M=(\{[\s\S]*?\});/.exec(blankComments(page));
  const M = m ? safely(() => new Function('return ' + m[1])()) : null;
  ok('the map is there to read', !!M && typeof M === 'object', m ? 'found' : 'not found');
  const want = t => [t.mode === 'auto' ? '' : t.mode, t.palette || ''];
  const off = M && typeof M === 'object' ? T.LIST.filter(t => J(M[t.id]) !== J(want(t))).map(t => t.id + ': ' + J(M[t.id]) + ' not ' + J(want(t))) : ['no map'];
  ok('every theme, with the mode and palette the table gives', off.length === 0, off.join('; ') || 'all ' + T.LIST.length);
  const olds = Object.keys(T.OLD || {});
  const oldOff = M && typeof M === 'object' ? olds.filter(o => J(M[o]) !== J(want(T.def(o)))).map(o => o + ': ' + J(M[o]) + ' not ' + J(want(T.def(o)))) : ['no map'];
  ok('and every old name as the theme it now is', olds.length > 0 && oldOff.length === 0, oldOff.join('; ') || 'all ' + olds.length);
  ok('and no name the table and its old names do not have', !!M && Object.keys(M).every(k => T.byId[k] || olds.includes(k)), M ? Object.keys(M).filter(k => !T.byId[k] && !olds.includes(k)).join(' ') || 'none' : '');
}

head('Auto\'s pairs, in the module and before paint (D4)');
{
  const A = T.byId.auto, dark = () => true, light = () => false;
  ok('Systole\'s pair, or none, or an unknown one, leaves Auto Auto, and any other theme is itself',
     safely(() => T.resolve(A, 'systole', dark)) === A && safely(() => T.resolve(A, null, dark)) === A && safely(() => T.resolve(A, 'constructor', dark)) === A &&
     safely(() => T.resolve(T.byId.ink, 'nord', dark)) === T.byId.ink);
  const pairsOff = T.PAIRS.filter(p => p[0] !== 'systole').filter(([k, , lt, dk]) => safely(() => T.resolve(A, k, light)) !== T.byId[lt] || safely(() => T.resolve(A, k, dark)) !== T.byId[dk]);
  ok('every other pair draws its light theme by day and its dark one by night, each a theme of the right mode',
     T.PAIRS.length === 4 && pairsOff.length === 0 && T.PAIRS.every(([, , lt, dk]) => T.byId[lt] && T.byId[lt].mode === 'light' && T.byId[dk] && T.byId[dk].mode === 'dark'), J(pairsOff));
  /* The whole script before paint, run against a page of its own: what it writes on <html> for each saved pair, day and
     night, against what applyTheme() would draw for the theme resolve() gives. */
  const page = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const src = (/<script>(\/\* Adopt the saved theme[\s\S]*?)<\/script>/.exec(page) || [])[1];
  const run = (store, isDark) => { const attrs = {}; const html = { setAttribute: (k, v) => { attrs[k] = v; } };
    const env = { localStorage: { getItem: k => Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null },
      document: { documentElement: html, querySelector: () => null },
      window: { matchMedia: q => ({ matches: /dark/.test(q) && isDark }) } };
    try { new Function('localStorage', 'document', 'window', src)(env.localStorage, env.document, env.window); } catch (e) { return 'THREW ' + e.message; }
    return [attrs['data-theme'] || '', attrs['data-palette'] || ''].join('/'); };
  const want = t => [t.mode === 'auto' ? '' : t.mode, t.palette || ''].join('/');
  const cases = [];
  for (const [k] of T.PAIRS.concat([['bogus'], ['constructor']])) for (const d of [false, true]) {
    const store = { 'accsap12.v2': JSON.stringify({ theme: 'auto' }), [T.PAIR_KEY]: k };
    const got = run(store, d), exp = want(T.resolve(A, k, () => d));
    if (got !== exp) cases.push(`${k} ${d ? 'night' : 'day'}: ${got} not ${exp}`);
  }
  const chosen = run({ 'accsap12.v2': JSON.stringify({ theme: 'ink' }), [T.PAIR_KEY]: 'nord' }, false);
  ok('the script before paint draws Auto under each pair, day and night, as resolve() does, and a chosen theme as itself',
     !!src && cases.length === 0 && chosen === 'dark/ink', cases.join('; ') || (src ? 'chosen ' + chosen : 'script not found'));
  ok('the page keeps the pair on the key the module names', page.split("'" + T.PAIR_KEY + "'").length === 2, T.PAIR_KEY);
}

head('the page\'s names are the calls into this');
{
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const n = t => page.split(t).length - 1;
  const lines = ['const THEMES=Themes.LIST, THEME_BY_ID=Themes.byId;', 'function themeDef(){ return Themes.def(S.theme); }',
    "function themeIsDark(t){ return Themes.isDark(t||themeDrawn(),()=>!!(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches)); }",
    'function themeFollowsSystem(){ return Themes.followsSystem(themeDef()); }'];
  const missing = lines.filter(l => n(l) !== 1);
  ok('each is one line handing over what the page holds', missing.length === 0, missing.join(' | ') || 'all ' + lines.length);
  const slot = page.indexOf('@@SLOT[src:src/core/themes.js]@@');
  ok('the module is written into the page once, above them', slot >= 0 && n('@@SLOT[src:src/core/themes.js]@@') === 1 && slot < page.indexOf('const THEMES=Themes.LIST'), slot < 0 ? 'no slot' : 'slot at ' + slot);
  ok('and the page keeps no second table', n("{id:'midnight'") === 0 && n('Object.fromEntries(THEMES') === 0);
}

head('one theme\'s row in Settings, moved from the page (roadmap E1, the readers)');
{
  const kit = { e: s => 'E(' + s + ')', icon: n => '[icon ' + n + ']' };
  const val = f => { try { return f(); } catch (err) { return 'THREW ' + err.message; } };
  const on = val(() => T.optHtml({ id: 'dark', name: 'Dark' }, 'dark', kit)), off = val(() => T.optHtml({ id: 'dark', name: 'Dark' }, 'light', kit));
  ok('the theme in use is checked, marked on and in the tab order', /class="theme-opt on" role="menuitemradio" tabindex="0" aria-checked="true"/.test(on), on.slice(0, 90));
  ok('another is not checked, not marked and out of the tab order', /class="theme-opt" role="menuitemradio" tabindex="-1" aria-checked="false"/.test(off), off.slice(0, 90));
  /* The swatch carries the drawing of Home Settings shows (D3), hidden from assistive technology: the name says it. */
  ok('each names its theme and the setTheme action, its name through the escape and the check through the icons',
     on.includes('data-theme-id="dark" data-action="setTheme"') && on.includes('<span class="tk">E(Dark)</span>') && on.includes('<span class="tc">[icon check]</span>') && on.includes('<span class="theme-sw" aria-hidden="true"><i class="pv-hero"></i><i class="pv-q"></i><i class="pv-b"></i><i class="pv-l"></i><i class="pv-a"></i></span>'));
  const page = blankComments(fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8'));
  const LINE = 'function themeOptHtml(t){ return Themes.optHtml(t,themeDef().id,{e,icon}); }';
  ok('the page keeps themeOptHtml() as one line handing over the theme in use and its escape and icons, defined once, and no copy',
     page.split(LINE).length === 2 && page.split('function themeOptHtml(').length === 2 && !page.includes('class="theme-opt'), String(page.split(LINE).length - 1));
}

head('the shelves of the picker (D3)');
{
  const keys = T.SHELVES.map(x => x[0]), on = T.LIST.map(t => [t.id, T.shelf(t)]);
  ok('four shelves, Light, Dark, Night reading and Accessibility, in that order',
     J(T.SHELVES.map(x => x[1])) === J(['Light', 'Dark', 'Night reading', 'Accessibility']), J(T.SHELVES));
  ok('every theme stands on one of them, and none is empty',
     on.every(([, k]) => keys.includes(k)) && keys.every(k => on.some(([, s]) => s === k)), J(on));
  ok('Amber and Ink are for night reading, Contrast for accessibility, and Foundry with the dark',
     T.shelf(T.byId.amber) === 'night' && T.shelf(T.byId.ink) === 'night' &&
     T.shelf(T.byId.contrast) === 'access' && T.shelf(T.byId.foundry) === 'dark' && T.shelf(T.byId.auto) === 'light', J(on));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
