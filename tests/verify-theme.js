#!/usr/bin/env node
/*
 * Checks for the theme system.
 *
 *   NODE_PATH=$(npm root -g) node tests/verify-theme.js <patched.html|url>
 *
 * The claims worth testing are the ones that would rot silently:
 *
 *   · a theme is a mode (data-theme) paired with a palette (data-palette), and
 *     applying one sets both attributes correctly — including removing the
 *     palette on the default presets rather than leaving a stale one behind;
 *   · each palette actually MOVES the core tokens — a "theme" that resolves to
 *     the same --bg and --accent as another is not a theme;
 *   · the semantic colours are deliberately NOT themed, so green still means
 *     "right answer" under every palette;
 *   · the hero, which is dark under every theme, recolours its accent so the
 *     greeting, the rhythm label and the ECG strip agree — the cohesion fix;
 *   · the picker opens, sets the theme, persists it, and an outside click
 *     dismisses it;
 *   · old saved values (bare 'dark'/'light') still resolve, so nobody's stored
 *     preference breaks on upgrade;
 *   · the pre-paint boot script applies the saved theme before the app mounts,
 *     which is the whole point of it — no flash of the wrong palette.
 */
'use strict';
const path = require('path');
const { launch, isEngineNoise } = require('./_engine');
const { booted, settled, onScreen, atRest, watchTransitions } = require('./_render.js');
const { onDeath } = require('./_deathnote.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-theme.js <patched.html|url>'); process.exit(1); }
const URL = /^https?:\/\//.test(target) ? target : 'file://' + path.resolve(target);

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

(async () => {
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 460, height: 900 }, deviceScaleFactor: 2 });
  /* The waits below read window.__vtLive, which only watchTransitions() sets. Without it the name is undefined,
     so `!window.__vtLive` was true from the start, in the middle of a view transition too: each wait returned at
     once and the check after it could read the screen being replaced (tests/_render.js). */
  await watchTransitions(page);
  const errors = [];
  const events = [];
  page.on('crash', () => events.push('the browser CRASHED the page'));
  page.on('close', () => events.push('the page closed'));
  page.on('requestfailed', r => {
    const why = (r.failure() || {}).errorText || '';
    if (why) events.push(`request failed: ${String(r.url()).slice(-50)} — ${why}`);
  });
  /* A crash and a close are different diagnoses; Playwright reports both
     as "Target page, context or browser has been closed" on the next call,
     so only the event says which. See tests/_deathnote.js. */
  onDeath(() => ({ section, checks: passed + failed, errors,
                   events: events.length ? events.join(', ') : 'none' }));
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !isEngineNoise(m.text())) errors.push(m.text()); });

  await page.addInitScript(() => localStorage.setItem('systole.heartModel', 'anatomical'));
  await page.goto(URL, { waitUntil: 'load', timeout: 250000 });
  await booted(page, { timeout: 150000 });

  head('the presets');
  const presets = await page.evaluate(() => ({
    n: THEMES.length,
    light: THEMES.filter(t => t.group === 'light').map(t => t.id),
    dark: THEMES.filter(t => t.group === 'dark').map(t => t.id),
    modes: THEMES.map(t => t.mode),
    everyHasSwatch: THEMES.every(t => {
      const host = document.createElement('div');
      host.hidden = true;
      host.innerHTML = themeOptHtml(t);
      document.body.appendChild(host);
      const swatch = host.querySelector('.theme-sw');
      const hasGradient = swatch && getComputedStyle(swatch).backgroundImage.startsWith('linear-gradient(');
      host.remove();
      return hasGradient;
    }),
  }));
  /* Sixteen since December 2026: the seven, and Flexoki, Catppuccin and Nord each light and dark, Amber and Ink, and Foundry (D2). Soft Dark was
     the seventeenth until the owner folded it into Flexoki Dark. */
  ok('there are sixteen themes including the reading palettes and Foundry', presets.n === 16, String(presets.n));
  ok('Paper, Flexoki, Catppuccin Latte, Nord Snow and Amber join Auto and Daylight in the light group; nine themes are dark, Foundry among them',
     ['paper', 'flexoki', 'latte', 'nord', 'amber'].every(id => presets.light.includes(id)) && presets.light.length === 7 && presets.dark.length === 9,
     `light ${presets.light.join(',')} | dark ${presets.dark.join(',')}`);
  ok('every theme carries a two-colour swatch', presets.everyHasSwatch);

  head('applying a theme sets both axes');
  const applied = await page.evaluate(() => {
    const out = {};
    for (const t of THEMES) {
      setTheme(t.id);
      const h = document.documentElement;
      out[t.id] = { theme: h.getAttribute('data-theme'), palette: h.getAttribute('data-palette') };
    }
    return out;
  });
  ok('auto removes data-theme and uses no palette',
     applied.auto.theme === null && applied.auto.palette === null, JSON.stringify(applied.auto));
  ok('midnight is dark with no palette override', applied.midnight.theme === 'dark' && applied.midnight.palette === null);
  ok('contrast is dark with the contrast palette', applied.contrast.theme === 'dark' && applied.contrast.palette === 'contrast', JSON.stringify(applied.contrast));
  ok('daylight is light with no palette override — no stale palette left behind',
     applied.daylight.theme === 'light' && applied.daylight.palette === null, JSON.stringify(applied.daylight));

  head('each palette actually moves the tokens');
  const tokens = await page.evaluate(() => {
    const read = () => {
      const cs = getComputedStyle(document.documentElement);
      return { bg: cs.getPropertyValue('--bg').trim(), teal: cs.getPropertyValue('--teal').trim(),
               text: cs.getPropertyValue('--text').trim(), hero: cs.getPropertyValue('--hero-accent').trim(),
               green: cs.getPropertyValue('--green').trim(), red: cs.getPropertyValue('--red').trim() };
    };
    const out = {};
    for (const t of THEMES) { setTheme(t.id); out[t.id] = read(); }
    return out;
  });
  const explicit = Object.keys(tokens).filter(k => k !== 'auto'), bgs = new Set(explicit.map(k => tokens[k]?.bg));
  ok('the fifteen explicit themes have fifteen distinct backgrounds, including Paper on a light palette',
     explicit.length === 15 && bgs.size === 15 && !bgs.has(undefined) && !bgs.has('') && applied.paper?.theme === 'light' && applied.paper?.palette === 'paper', `${bgs.size} distinct of ${explicit.length}`);
  ok('each of the eight of December 2026 is drawn in its own mode, with its own palette and accent',
     ['flexoki', 'latte', 'nord', 'amber'].every(id => applied[id]?.theme === 'light' && applied[id]?.palette === id)
     && ['flexokidark', 'mocha', 'nordnight', 'ink'].every(id => applied[id]?.theme === 'dark' && applied[id]?.palette === id)
     && ['flexoki', 'latte', 'nord', 'amber', 'flexokidark', 'mocha', 'nordnight', 'ink'].every(id => !!tokens[id]?.teal && tokens[id].teal !== tokens.daylight.teal),
     JSON.stringify(Object.fromEntries(['flexoki', 'amber', 'ink'].map(id => [id, applied[id]]))))
  ok('Nocturne and Monitor each have an accent of their own, unlike each other and the default blue',
     new Set(['nocturne', 'monitor', 'midnight'].map(k => tokens[k].teal)).size === 3 && !!tokens.nocturne.teal && !!tokens.monitor.teal,
     `Nocturne ${tokens.nocturne.teal}, Monitor ${tokens.monitor.teal}, Midnight ${tokens.midnight.teal}`);
  /* Daylight and Midnight share the default accent (#0284C7; verify-tokens holds it per theme). Contrast has its own. */
  ok('Contrast has an accent of its own, not the default blue', !!tokens.contrast.teal && tokens.contrast.teal !== tokens.daylight.teal && tokens.daylight.teal === tokens.midnight.teal,
     `Contrast ${tokens.contrast.teal}, Daylight ${tokens.daylight.teal}, Midnight ${tokens.midnight.teal}`);
  ok('Contrast is the high-contrast ground, near black, not Midnight\'s navy', /^#0[0-9a-f]0[0-9a-f]0[0-9a-f]$/i.test(tokens.contrast.bg), tokens.contrast.bg);

  head('semantic colours are not themed');
  const greens = new Set(Object.values(tokens).map(t => t.green.toLowerCase()));
  const reds = new Set(Object.values(tokens).map(t => t.red.toLowerCase()));
  /* The foreground green and red that MEAN right and wrong stay put in every theme. (Parchment softened its answer
     backgrounds and was allowed that exception; it retired with D6, and the exception with it.) */
  ok('"correct" green is the same in every theme', greens.size === 1, [...greens].join(' '));
  ok('"wrong" red is the same in every theme', reds.size === 1, [...reds].join(' '));

  head('the hero recolours as one');
  /* The greeting is the hero's heading when a pearl is showing, and a line of its own above the empty-library prompt.
     The check that stood here passed any rgb() colour at all; it compares the greeting under two themes now, a light
     and a dark one (Midnight and Contrast share their accent ink, so the two of them would read alike). */
  const heroCohesion = await page.evaluate(() => {
    const read = id => { setTheme(id); const cs = getComputedStyle(document.documentElement);
      return { hero: cs.getPropertyValue('--hero-accent').trim().toLowerCase(),
               greet: getComputedStyle(document.querySelector('.hero-greet') || document.querySelector('#homePage0 .hero-h1')).color }; };
    return { contrast: read('contrast'), midnight: read('midnight'), daylight: read('daylight') };
  });
  ok('the Contrast hero accent is its own light blue', heroCohesion.contrast.hero === '#7dd3fc', heroCohesion.contrast.hero);
  ok('and the greeting follows the theme rather than holding one colour',
     !!heroCohesion.daylight.greet && heroCohesion.daylight.greet !== heroCohesion.midnight.greet,
     `Daylight ${heroCohesion.daylight.greet}, Midnight ${heroCohesion.midnight.greet}`);

  head('the picker');
  await page.evaluate(() => setTheme('midnight'));
  const menu = await page.evaluate(async () => {
    openSettings();
    await new Promise(r => setTimeout(r, 60));
    const m = document.getElementById('generalSettings');
    const openNow = m.open;
    const opts = m.querySelectorAll('.theme-opt').length;
    const checked = m.querySelector('.theme-opt.on .tk')?.textContent;
    return { openNow, opts, checked };
  });
  ok('the menu opens', menu.openNow);
  ok('it lists all sixteen themes', menu.opts === 16, String(menu.opts));
  ok('the active theme is marked', /midnight/i.test(menu.checked || ''), menu.checked);

  const picked = await page.evaluate(async () => {
    document.querySelector('#generalSettings .theme-opt[data-theme-id="contrast"]').click();
    await new Promise(r => setTimeout(r, 60));
    return { theme: S.theme, attr: document.documentElement.getAttribute('data-palette'),
             menuOpen: !!document.getElementById('generalSettings')?.open };
  });
  ok('clicking an option applies that theme', picked.theme === 'contrast' && picked.attr === 'contrast');
  ok('and keeps Settings open', picked.menuOpen === true);

  await atRest(page, { timeout: 15000 });
  const reset = await page.evaluate(() => {
    const button = document.querySelector('#generalSettings [data-action="resetDisplaySettings"]');
    const swatch = document.createElement('span');
    swatch.style.cssText = 'background:var(--card);color:var(--text)';
    button.parentElement.append(swatch);
    const colors = el => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color].join('/');
    const result = { actual: colors(button), expected: colors(swatch) };
    swatch.remove();
    return result;
  });
  ok('Contrast paints Reset display settings with the card and text colors', reset.actual === reset.expected, JSON.stringify(reset));

  /* The key itself, pressed with focus inside the dialog: a synthetic cancel event would pass with Escape broken. */
  const wasOpen = await page.evaluate(async () => { openSettings(); await new Promise(r => setTimeout(r, 60));
    return !!document.getElementById('generalSettings')?.open && document.getElementById('generalSettings').contains(document.activeElement); });
  await page.keyboard.press('Escape');
  const dismiss = await page.evaluate(async () => { await new Promise(r => setTimeout(r, 60)); return { nowOpen: !!document.getElementById('generalSettings')?.open }; });
  dismiss.wasOpen = wasOpen;
  ok('Escape dismisses Settings', dismiss.wasOpen && dismiss.nowOpen === false);
  /* A theme chosen in Settings redraws the page under it: the Home theme button was drawn for the old theme. */
  await page.evaluate(() => { setTheme('daylight'); goHome(); });
  await settled(page, () => S.screen === 'home' && !window.__vtLive, { timeout: 15000, label: 'Home after a theme chosen in Settings' });
  await page.evaluate(() => { openSettings(); setTheme('midnight'); closeSettings(); });
  await settled(page, () => !window.__vtLive, { timeout: 15000, label: 'the redraw after Settings closes' });
  const homeBtn = await page.evaluate(() => { const b = [...document.querySelectorAll('.nav [aria-label]')].find(x => /Switch to (light|dark) theme/.test(x.getAttribute('aria-label'))); return b ? b.getAttribute('aria-label') : null; });
  ok('a theme chosen in Settings redraws the page, so the Home theme button names the theme now in use', homeBtn === 'Switch to light theme', String(homeBtn));

  /* docs/ROADMAP.md, E2: the bar (buildNav()) names actions and carries no inline handler, so its buttons are tapped here
     through the page's one listener on the document: the light and dark button, the brand and the search. Focus mode,
     the notes search and Settings are tapped by verify-focus, verify-notesearch and verify-settings. */
  head('the bar names actions');
  const inlineIn = sel => page.evaluate(s => { const n = document.querySelector(s); return n ? [n, ...n.querySelectorAll('*')].flatMap(el => [...el.attributes].filter(a => /^on/i.test(a.name)).map(a => el.tagName + ' ' + a.name)) : ['no ' + s]; }, sel);
  const homeBar = await inlineIn('#navbar .nav');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => setAutoPair('nord'));
  const shortcut = page.locator('#navbar [data-action="toggleLightDark"]');
  await shortcut.focus();
  await page.keyboard.press('Enter');
  const night = await page.evaluate(() => [S.theme, themeDrawn().id, themeIsDark(), document.activeElement.dataset.action]);
  const announcement = await page.locator('#srLive').textContent();
  ok('the Home shortcut announces the temporary palette', announcement.includes('Nord Night') && announcement.includes('preview'), announcement);
  await shortcut.click();
  const day = await page.evaluate(() => [S.theme, themeDrawn().id, autoPair()]);
  ok('the Home shortcut keeps keyboard focus and returns to the selected Auto pair',
    night.join() === 'auto,nordnight,true,toggleLightDark' && day.join() === 'auto,nord,nord', JSON.stringify({night,day}));
  await page.evaluate(() => { setAutoPair('systole'); setTheme('midnight'); });
  await page.click('#navbar [aria-label="Switch to light theme"]');
  await settled(page, () => !window.__vtLive, { timeout: 15000, label: 'the redraw after the light and dark button' });
  const flipped = await page.evaluate(() => ({ theme: S.theme, dark: themeIsDark(),
    label: (document.querySelector('#navbar [aria-label^="Switch to"]') || {}).getAttribute?.('aria-label') }));
  ok('the Home bar\'s light and dark button, tapped, turns the page light and then offers dark', flipped.theme === 'daylight' && !flipped.dark && flipped.label === 'Switch to dark theme', JSON.stringify(flipped));
  await page.evaluate(() => { startAdhocQuiz([POOL.find(q => !q.bad)], null); });
  await onScreen(page, 'quiz', { marker: '.q-card' });
  const quizBar = await inlineIn('#navbar .nav');
  ok('the bar carries no inline handler, on Home and on a question', homeBar.length === 0 && quizBar.length === 0, [...homeBar, ...quizBar].join(', ') || 'none');
  await page.click('#navbar .nav-brand');
  await onScreen(page, 'home', { marker: '.hero-h1' }).catch(() => {});
  ok('its brand, tapped on a question, goes Home', await page.evaluate(() => S.screen === 'home'), await page.evaluate(() => S.screen));
  await page.click('#navbar [data-action="openSearch"]');
  await onScreen(page, 'search', { marker: '#sQ' }).catch(() => {});
  ok('and its search, tapped, opens the topic search', await page.evaluate(() => S.screen === 'search' && !!document.getElementById('sQ')), await page.evaluate(() => S.screen));

  head('it persists, and old preferences still resolve');
  const persisted = await page.evaluate(() => {
    setTheme('contrast');
    return JSON.parse(localStorage.getItem('accsap12.v2')).theme;
  });
  ok('the choice is saved', persisted === 'contrast');

  const legacy = await page.evaluate(() => {
    /* Someone who saved 'dark' before this system existed should land on the
       dark default, not on a broken unknown id. */
    S.theme = 'dark'; applyTheme();
    const a = { theme: document.documentElement.getAttribute('data-theme'), def: themeDef().id };
    S.theme = 'light'; applyTheme();
    const b = { theme: document.documentElement.getAttribute('data-theme'), def: themeDef().id };
    /* And a theme still retired from D6: the kept one of its own lightness, with no palette left behind, and marked as the
       chosen one in Settings. */
    const was = {};
    for (const id of ['slate', 'parchment', 'cathlab']) {
      S.theme = id; applyTheme();
      was[id] = { theme: document.documentElement.getAttribute('data-theme'), palette: document.documentElement.getAttribute('data-palette'), def: themeDef().id };
    }
    S.theme = 'cathlab'; applyTheme(); openSettings();
    const marked = (document.querySelector('#generalSettings .theme-opt.on') || {}).dataset?.themeId || null;
    closeSettings();
    return { a, b, was, marked };
  });
  ok('a saved "dark" resolves to a dark theme', legacy.a.theme === 'dark' && legacy.a.def === 'midnight', JSON.stringify(legacy.a));
  ok('a saved "light" resolves to a light theme', legacy.b.theme === 'light' && legacy.b.def === 'daylight', JSON.stringify(legacy.b));
  const RETIRED = { slate: ['light', 'daylight'], parchment: ['light', 'daylight'], cathlab: ['dark', 'midnight'] };
  ok('a theme retired with D6 resolves to the kept one of its lightness, with no palette left behind',
     Object.entries(RETIRED).every(([id, [mode, def]]) => legacy.was[id] && legacy.was[id].theme === mode && legacy.was[id].def === def && legacy.was[id].palette === null),
     Object.entries(legacy.was).map(([id, w]) => `${id}: ${w.theme}/${w.palette}/${w.def}`).join(', '));
  ok('and Settings marks that kept theme as the one chosen', legacy.marked === 'midnight', String(legacy.marked));

  head('the pre-paint boot script applies the theme on a cold load');
  /* Each cold page starts with the saved preference in its real localStorage.
     The earlier persistence check covers the app's write. These pages measure
     the separate read before startup, without reloading the active UI page. */
  const coldLoad = async saved => {
    const cold = await browser.newPage();
    try {
      await cold.addInitScript(theme => {
        localStorage.setItem('accsap12.v2', JSON.stringify({ theme }));
        // The palette script precedes the splash in the document. Capture the
        // attributes there before app startup can write them again.
        const observer = new MutationObserver(() => {
          if (!document.getElementById('splash')) return;
          observer.disconnect();
          const root = document.documentElement;
          window.__themeAtSplash = {
            beforeApp: typeof S === 'undefined',
            theme: root.getAttribute('data-theme'),
            palette: root.getAttribute('data-palette'),
            metaTheme: (document.querySelector('meta[name="theme-color"]') || {}).content || '',
            savedFromStorage: JSON.parse(localStorage.getItem('accsap12.v2') || '{}').theme,
          };
        });
        observer.observe(document, { childList: true, subtree: true });
      }, saved);
      await cold.goto(URL, { waitUntil: 'load', timeout: 250000 });
      await settled(cold, () => !!window.__themeAtSplash, { label: 'the cold document to reach its splash' });
      return await cold.evaluate(() => window.__themeAtSplash);
    } finally {
      await cold.close();
    }
  };
  /* A retired theme, saved before D6: the script before paint draws its successor, so the first paint is not a palette
     the stylesheet no longer has (a dark page with no palette, which is Midnight). */
  const retired = await coldLoad('cathlab');
  ok('a cold load of a theme retired with D6 paints the kept theme of its lightness, before the app is there',
     retired.beforeApp && retired.theme === 'dark' && retired.palette === null && retired.savedFromStorage === 'cathlab', JSON.stringify(retired));
  /* Soft Dark, retired after them, has a palette to go to: Flexoki Dark's, on the first paint too, with its bar. */
  const soft = await coldLoad('softdark');
  ok('a cold load of Soft Dark paints Flexoki Dark, its palette and its bar, before the app is there',
     soft.beforeApp && soft.theme === 'dark' && soft.palette === 'flexokidark' && soft.metaTheme.toUpperCase() === '#100F0F' && soft.savedFromStorage === 'softdark', JSON.stringify(soft));
  const early = await coldLoad('contrast');
  ok('a cold load restores the saved palette from localStorage, attributes and all',
     early.beforeApp && early.theme === 'dark' && early.palette === 'contrast' && early.savedFromStorage === 'contrast', JSON.stringify(early));
  const daylightCold = await coldLoad('daylight');
  const paperCold = await coldLoad('paper');
  ok('a cold load sets meta[name="theme-color"] before paint so light themes never flash dark chrome',
     daylightCold.beforeApp && daylightCold.metaTheme.toUpperCase() === '#EFF3F8' &&
     paperCold.beforeApp && paperCold.metaTheme.toUpperCase() === '#EFF3F8' &&
     retired.metaTheme.toUpperCase() === '#0A1628' && early.metaTheme.toUpperCase() === '#060606',
     JSON.stringify({ daylight: daylightCold.metaTheme, paper: paperCold.metaTheme, retired: retired.metaTheme, contrast: early.metaTheme }));

  await page.goto(URL, { waitUntil: 'load', timeout: 250000 });
  await booted(page);
  head('no painted surface is blind to the palette');
  /* The theme checks above assert that the surfaces we tokenised read their
     tokens. They cannot catch a surface nobody thought to tokenise, and three
     had been missed for exactly that reason — the shuffle-all card, the review
     card's glow and Apex's launcher kept the export's literal hexes, so a slab
     of default blue sat in the middle of Parchment, Cath Lab and Monitor
     (palettes since retired with D6).

     So instead of naming surfaces, render under two themes chosen to share
     nothing — Daylight's paper against Contrast's black — and diff the computed
     background of every element large enough to be seen. Anything identical
     under both either reads no token at all, or is a semantic that is meant to
     stay put. There are no unthemed semantics on the home screen, so the
     expected count here is zero, and a new hardcoded colour anywhere on it will
     fail this check on the day it is added. */
  /* MATCHED ON THE ELEMENT, NOT ON THE KEY. The key is derived from the first
     two class names, so an element that gains a class at runtime changes key —
     the hero medallion picks up .heart-3d-active the moment a WebGL context
     mounts, and a FIXED list written as strings silently stopped matching it.
     Asking the element whether it matches a selector cannot drift that way. */
  const paint = async (id, fixedSel) => {
    await page.evaluate(t => setTheme(t), id);
    await page.waitForTimeout(500);
    return page.evaluate(sel => {
      const out = {}, fixed = {};
      for (const el of document.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        const bg = cs.backgroundImage !== 'none' ? cs.backgroundImage : cs.backgroundColor;
        if (!bg || bg === 'rgba(0, 0, 0, 0)') continue;
        const r = el.getBoundingClientRect();
        if (r.width * r.height < 3000) continue;
        const key = el.tagName.toLowerCase() + '.' + (el.className || '').toString().trim().split(/\s+/).slice(0, 2).join('.');
        if (!(key in out)) out[key] = bg;
        if (sel.some(x => el.matches(x))) fixed[key] = true;
      }
      return { out, fixed };
    }, fixedSel);
  };
  /* ONE SURFACE IS MEANT TO STAY PUT, AND IT IS ASSERTED RATHER THAN SKIPPED.
     The hero medallion holds a photograph that carries its own dark ground;
     the plate behind it is that ground continued, which is what lets one
     picture read on Daylight's paper and Contrast's near-black without being
     masked out of its background. Following the palette would put a cream
     plate behind a navy photograph.

     An exemption list is how a sweep like this rots, so this is not one. The
     plate is REQUIRED to be identical under both palettes and everything else
     is required to move — so the check now fails in both directions: if the
     medallion starts following the theme, and if anything else stops. */
  /* ONE fixed surface, and it is the still photograph's frame. The picture has
     a dark ground baked into it, so the plate behind it carries that ground on
     purpose and cannot follow the palette.

     The turning heart is NOT on this list, and that is the point: its canvas
     paints nothing at all, so the sweep never sees it. It used to have the same
     dark plate and this list named it — then the plate was removed so the model
     would sit on the hero rather than in a black box, and this check went red
     because it was still expecting two. That it went red is the sweep working;
     what it needed was the claim below, which asserts the transparency
     directly rather than inferring it from an absence. */
  const FIXED_SEL = ['.hero-heart-plate'];
  /* A PRECONDITION: the splash has left the document. dismissSplash() removes it a frame and
     520 ms after boot, faded out but still in the tree until then, and the sweep reads every
     element's computed ground, visible or not. In WebKit on CI, frames came slowly enough that
     the sweep found the splash's own dark plate (.sp-heart-mount) and reported it as a surface
     that ignores the palette. */
  await settled(page, () => !document.getElementById('splash'),
    { label: 'the splash to leave the document before the sweep' });
  const w = await paint('daylight', FIXED_SEL), g = await paint('contrast', FIXED_SEL);
  const warm = w.out, green = g.out;
  const FIXED = Object.keys(w.fixed);
  const painted = Object.keys(warm).length;
  const blind = Object.keys(warm).filter(k => k in green && warm[k] === green[k]);
  ok('the sweep found surfaces to compare at all', painted >= 8, `${painted} painted surfaces`);
  ok('the hero medallion is on screen to be judged', FIXED.length === 1,
     FIXED.length ? FIXED.join(', ') : 'the plate did not paint — has the hero art been renamed?');
  /* Asserted, not assumed. A background creeping back onto the canvas — a
     token, a debugging fill, a copied rule — puts a black rectangle around the
     model on every theme, and it is the kind of thing that looks deliberate in
     a diff. */
  const modelBg = await page.evaluate(() => {
    const cv = document.querySelector('.hero-heart-3d');
    if (!cv) return null;
    const cs = getComputedStyle(cv);
    return { color: cs.backgroundColor, image: cs.backgroundImage };
  });
  ok('and the turning heart has no ground behind it', modelBg
     && (modelBg.color === 'rgba(0, 0, 0, 0)' || modelBg.color === 'transparent')
     && modelBg.image === 'none',
     modelBg ? `${modelBg.color} / ${modelBg.image}` : 'no canvas');
  ok('it holds its own ground across two palettes that share nothing',
     FIXED.length > 0 && FIXED.every(k => warm[k] === green[k]),
     FIXED.map(k => `${k} ${warm[k]}`).join(' · '));
  const others = blind.filter(k => !FIXED.includes(k));
  ok('and every other painted surface moves when the palette does',
     others.length === 0,
     others.join(', ') || `${painted - FIXED.length}/${painted - FIXED.length} follow the palette`);

  /* Borders carry the same risk and hid one more: the review card's edge was a
     fixed teal, so it stayed teal on an amber page. The rule here has to be
     narrower than the one above, because a hairline of pure white or black at
     low alpha is *meant* to be palette-independent — it is a highlight, not a
     colour. So only borders carrying hue are required to move. */
  const edges = async id => {
    await page.evaluate(t => setTheme(t), id);
    await page.waitForTimeout(500);
    return page.evaluate(() => {
      const out = {};
      for (const el of document.querySelectorAll('*')) {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        if (r.width * r.height < 3000) continue;
        if (parseFloat(cs.borderTopWidth) < 0.5) continue;
        const c = cs.borderTopColor;
        if (!c || c === 'rgba(0, 0, 0, 0)') continue;
        const [x, y, z] = c.match(/[\d.]+/g).map(Number);
        if (x === y && y === z) continue;                    /* neutral hairline */
        const key = el.tagName.toLowerCase() + '.' + (el.className || '').toString().trim().split(/\s+/).slice(0, 2).join('.');
        if (!(key in out)) out[key] = c;
      }
      return out;
    });
  };
  const warmE = await edges('daylight'), greenE = await edges('contrast');
  const stuck = Object.keys(warmE).filter(k => k in greenE && warmE[k] === greenE[k]);
  ok('and every coloured border moves with it too', stuck.length === 0,
     stuck.length ? stuck.join(', ') : `${Object.keys(warmE).length} coloured borders, all themed`);

  head('glass, on the browser this is meant to be installed from');
  /* iPadOS Safari shipped backdrop-filter behind -webkit- and only dropped the
     prefix in Safari 18. A glass surface written with the unprefixed property
     alone does not blur there — it is a flat translucent panel, which is worse
     than not having tried. Every use must carry both spellings. */
  /* Read the stylesheet as text rather than through the CSSOM: Chromium drops
     a property it does not recognise, so -webkit-backdrop-filter is not in the
     parsed rule at all and the very thing under test would be invisible. */
  const prefixes = await page.evaluate(() => {
    const css = [...document.querySelectorAll('style')].map(s => s.textContent).join('\n');
    const plain = [], missing = [];
    for (const m of css.matchAll(/\{[^{}]*\}/g)) {
      const block = m[0];
      const bare = block.replace(/-webkit-backdrop-filter/g, '');
      if (!/backdrop-filter\s*:/.test(bare)) continue;
      plain.push(block.slice(0, 60));
      if (!/-webkit-backdrop-filter\s*:/.test(block)) missing.push(block.slice(0, 90));
    }
    return { plain, missing };
  });
  ok('the app actually uses glass', prefixes.plain.length >= 6, String(prefixes.plain.length));
  ok('and every glass surface carries the -webkit- spelling Safari needs',
     prefixes.missing.length === 0, prefixes.missing.join(', '));

  head('auto follows the system, not just the first paint');
  {
    /* THE FAILURE THIS DEFENDS AGAINST. Auto is the default, and it only ever
       read prefers-color-scheme at load. When the iPad flips to dark at sunset
       with the app open, the CSS follows on its own — so this looked fine —
       but the three canvas renderers hold their own palette and are only told
       through notifyThemeRenderers(), which nothing called. The heart, the
       12-lead and the cardiac cycle stayed light on a dark page until reload.

       emulateMedia is a real change event, the same one the OS fires. */
    await page.evaluate(() => setTheme('auto'));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForTimeout(250);
    const before = await page.evaluate(() => ({
      dark: themeIsDark(),
      bar: (document.querySelector('meta[name="theme-color"]') || {}).content,
      heart: typeof heroHeart3d !== 'undefined' && heroHeart3d ? !!heroHeart3d.isDark : null,
    }));

    /* The renderers do not expose their palette, so the change is observed the
       way the app makes it: count the calls that carry it to them. */
    await page.evaluate(() => {
      window.__notified = 0;
      const real = window.notifyThemeRenderers;
      window.notifyThemeRenderers = function () { window.__notified++; return real.apply(this, arguments); };
    });
    await page.emulateMedia({ colorScheme: 'dark' });
    /* WAIT FOR THE EVENT, NOT FOR A STOPWATCH. This was a flat 400ms, which is
       plenty on an idle machine and not always enough beside two other
       browsers: the flip reaches the page immediately — themeIsDark() reads
       matchMedia directly — while notifyThemeRenderers runs from the change
       listener, and a sample taken before that listener has run reports zero
       notifications and an unchanged status bar. Reproduced one run in three
       under `node scripts/verify.js --jobs 3`, and never once alone.

       This does not soften the check. The assertion below is still
       `notified > 0`; a build that never tells the renderers still fails,
       eight seconds later instead of four tenths. */
    await page.waitForFunction(() => window.__notified > 0, null, { timeout: 8000 }).catch(() => {});
    const after = await page.evaluate(() => ({
      dark: themeIsDark(),
      bar: (document.querySelector('meta[name="theme-color"]') || {}).content,
      notified: window.__notified,
      attr: document.documentElement.getAttribute('data-theme'),
    }));

    ok('the emulated flip actually reached the page',
       before.dark === false && after.dark === true, `${before.dark} → ${after.dark}`);
    ok('the canvases are told the palette moved under them',
       after.notified > 0, `${after.notified} notification(s)`);
    ok('and the status-bar colour follows it',
       before.bar !== after.bar, `${before.bar} → ${after.bar}`);
    ok('auto still leaves data-theme off, so the CSS keeps deciding for itself',
       after.attr === null, String(after.attr));

    /* And the other half: a theme you chose is a decision, and the sun going
       down is not a reason to revisit it. */
    await page.evaluate(() => { setTheme('daylight'); window.__notified = 0; });
    await page.emulateMedia({ colorScheme: 'light' });
    /* A FIXED WAIT IS THE RIGHT INSTRUMENT HERE, and a longer one is stricter.
       You cannot wait for an event that must not arrive, so this one is slept
       through — but 300ms was short enough that a busy machine could report
       "no notification" about a listener that simply had not run yet, which is
       a PASS for the wrong reason. Widening the window can only catch more of
       what it forbids. */
    await page.waitForTimeout(1200);
    const chosen = await page.evaluate(() => ({ notified: window.__notified, dark: themeIsDark(), id: themeDef().id }));
    ok('a theme you picked is not overridden by the system',
       chosen.notified === 0 && chosen.dark === false && chosen.id === 'daylight',
       `${chosen.id}, ${chosen.notified} notification(s)`);

    await page.emulateMedia({ colorScheme: null });
    await page.evaluate(() => setTheme('auto'));
  }

  head('Auto follows the device within the pair chosen (D4)');
  {
    /* Catppuccin tapped in Settings, by day: Auto, drawn as Latte; the device turned dark: Mocha, from the same change
       listener as above, with the renderers told. Then Systole's pair puts Auto back to the CSS deciding. */
    await page.emulateMedia({ colorScheme: 'light' });
    await page.evaluate(() => { setTheme('daylight'); openSettings(); });
    await page.locator('#settingsAutoPair [data-pair="catppuccin"]').click({ noWaitAfter: true });
    await page.waitForFunction(() => document.documentElement.getAttribute('data-palette') === 'latte', null, { timeout: 4000 }).catch(() => {});
    const day = await page.evaluate(() => ({ theme: S.theme, mode: document.documentElement.getAttribute('data-theme'), palette: document.documentElement.getAttribute('data-palette'),
      checked: document.querySelector('#settingsAutoPair [aria-checked="true"]')?.dataset.pair, autoOn: document.querySelector('#settingsThemes [data-theme-id="auto"]')?.getAttribute('aria-checked') }));
    ok('Catppuccin chosen by day: Auto, drawn as Latte, the pair and Auto both checked in Settings',
       day.theme === 'auto' && day.mode === 'light' && day.palette === 'latte' && day.checked === 'catppuccin' && day.autoOn === 'true', JSON.stringify(day));
    /* Auto's tile draws its pair: two halves, Latte's and Mocha's, each in that palette's ground, read against the
       palette itself (each applied in turn, then Auto put back). */
    const tile = await page.evaluate(() => {
      const halves = [...document.querySelectorAll('#settingsThemes [data-theme-id="auto"] .theme-sw .pv-half')];
      const got = halves.map(h => ({ id: h.dataset.swatch, bg: getComputedStyle(h).backgroundColor, w: Math.round(h.getBoundingClientRect().width),
        doors: !!h.querySelector('.pv-l') && h.querySelector('.pv-l').getBoundingClientRect().width > 0 }));
      const probe = document.createElement('i'); document.documentElement.appendChild(probe);
      const ground = id => { const t = THEMES.find(x => x.id === id); document.documentElement.setAttribute('data-palette', t.palette);
        document.documentElement.setAttribute('data-theme', t.mode); probe.style.color = 'var(--bg)'; return getComputedStyle(probe).color; };
      const want = got.map(h => ground(h.id)); probe.remove(); applyTheme();
      return { got, want };
    });
    ok('Auto\'s tile draws its pair, Latte\'s day beside Mocha\'s night, each in its own ground',
       tile.got.length === 2 && tile.got[0].id === 'latte' && tile.got[1].id === 'mocha' && tile.got.every((h, i) => h.bg === tile.want[i] && h.w > 20) &&
       tile.got[1].doors && tile.want[0] !== tile.want[1], JSON.stringify(tile));
    await page.evaluate(() => { window.__notified = 0; });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() => document.documentElement.getAttribute('data-palette') === 'mocha' && window.__notified > 0, null, { timeout: 8000 }).catch(() => {});
    const night = await page.evaluate(() => ({ mode: document.documentElement.getAttribute('data-theme'), palette: document.documentElement.getAttribute('data-palette'),
      bar: (document.querySelector('meta[name="theme-color"]') || {}).content, want: Themes.byId.mocha.bar, notified: window.__notified, dark: themeIsDark() }));
    ok('the device turned dark: Mocha, its bar colour, and the canvases told',
       night.mode === 'dark' && night.palette === 'mocha' && night.bar === night.want && !!night.want && night.notified > 0 && night.dark === true, JSON.stringify(night));
    await page.locator('#settingsAutoPair [data-pair="systole"]').click({ noWaitAfter: true });
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-palette'), null, { timeout: 4000 }).catch(() => {});
    const back = await page.evaluate(() => ({ theme: S.theme, mode: document.documentElement.getAttribute('data-theme'), palette: document.documentElement.getAttribute('data-palette') }));
    ok('Systole\'s pair: Auto as it always was, data-theme off and the CSS deciding',
       back.theme === 'auto' && back.mode === null && back.palette === null, JSON.stringify(back));
    await page.evaluate(() => { try { localStorage.removeItem(Themes.PAIR_KEY); } catch (_) {} closeSettings(); setTheme('auto'); });
    await page.emulateMedia({ colorScheme: null });
  }

  head('a swatch is a promise about the palette');
  {
    /* Read the same swatches the Settings menu renders, and compare with
       a gradient of that theme's computed palette. Auto previews Daylight.
       Midnight previews the lighter accent, as its swatch always has. */
    const drift = await page.evaluate(() => {
      const host = document.createElement('div');
      host.hidden = true;
      host.innerHTML = THEMES.map(themeOptHtml).join('');
      const reference = document.createElement('span');
      host.appendChild(reference);
      document.body.appendChild(host);
      const out = [];
      for (const t of THEMES) {
        setTheme(t.id === 'auto' ? 'daylight' : t.id);
        const cs = getComputedStyle(document.body);
        const bg = cs.getPropertyValue('--bg').trim();
        const ac = cs.getPropertyValue(t.id === 'midnight' ? '--accent-2' : '--teal').trim();
        reference.style.backgroundImage = `linear-gradient(135deg,${bg} 0 55%,${ac} 55% 100%)`;
        const expected = getComputedStyle(reference).backgroundImage;
        const swatch = host.querySelector(`[data-theme-id="${t.id}"] .theme-sw`);
        const actual = swatch ? getComputedStyle(swatch).backgroundImage : 'missing';
        if (!bg || !ac || expected === 'none' || actual !== expected) out.push(`${t.id}: ${actual} vs ${expected}`);
        /* The drawing of Home in Settings (D3): its card, text, Labs and Apex doors, each the palette's own, compared as
           colours the browser has read (a reference element's color), so #fff and #FFFFFF are one. */
        const opt = host.querySelector(`[data-theme-id="${t.id}"]`), ocs = opt ? getComputedStyle(opt) : null;
        const col = v => { reference.style.color = ''; reference.style.color = v; return v ? getComputedStyle(reference).color : ''; };
        for (const [sw, tok] of [['--swatch-card','--card'],['--swatch-text','--text'],['--swatch-labs','--lab-rhythm-end'],['--swatch-apex','--lab-apex-end']]) {
          const want = col(cs.getPropertyValue(tok).trim()), got = ocs ? col(ocs.getPropertyValue(sw).trim()) : '';
          if (!want || !got || got !== want) out.push(`${t.id} ${sw}: ${got || 'missing'} vs ${tok} ${want || 'missing'}`);
        }
      }
      host.remove();
      setTheme('auto');
      return out;
    });
    ok('every swatch, and its drawing of Home, still shows the palette it claims to preview',
       drift.length === 0, drift.slice(0, 3).join(' | '));
  }

  head('native controls are drawn in the theme\'s scheme');
  {
    /* A select's box and menu are the browser's own. Until the page said which scheme it was in, they drew light in the
       dark themes while the theme made their text white: the chapter pickers on Search and Sessions read white on white
       (the owner's review of November 2026). What is read is the scheme the root element computes, which every control
       inherits. */
    const scheme = async (theme, system) => {
      if (system) await page.emulateMedia({ colorScheme: system });
      await page.evaluate(t => setTheme(t), theme);
      return page.evaluate(() => getComputedStyle(document.documentElement).colorScheme || '');
    };
    const seen = {
      daylight: await scheme('daylight', 'dark'), midnight: await scheme('midnight', 'light'), contrast: await scheme('contrast', 'light'),
      autoDark: await scheme('auto', 'dark'), autoLight: await scheme('auto', 'light'),
    };
    await page.emulateMedia({ colorScheme: null });
    ok('Midnight and Contrast declare a dark scheme, and so does Auto on a dark device',
       ['midnight', 'contrast', 'autoDark'].every(k => /\bdark\b/.test(seen[k])), JSON.stringify(seen));
    ok('and Daylight, and Auto on a light device, do not', !/\bdark\b/.test(seen.daylight) && !/\bdark\b/.test(seen.autoLight), JSON.stringify(seen));
  }

  head('installed standalone status-bar legibility in light mode');
  {
    /* Installed iPadOS standalone status bar under black-translucent: iPadOS draws white (#FFFFFF) clock and battery
       glyphs across the top 24px (--sat). Measure actual rendered pixels on Home in every light-group theme the page
       offers (Auto, Daylight, Paper), and on Quiz in Daylight. */
    const blank = await browser.newPage();
    try {
      await page.setViewportSize({ width: 1194, height: 834 });
      await page.emulateMedia({ colorScheme: 'light' });
      await page.evaluate(() => document.documentElement.classList.add('installed'));
      const lightIds = await page.evaluate(() => THEMES.filter(t => t.group === 'light').map(t => t.id));
      const home = () => { goHome(); homeGo(0, false); };
      const statusBar = [];
      for (const [themeId, screenName, go] of [
        ...lightIds.map(id => [id, 'Home', home]),
        ['daylight', 'Quiz', () => { const q = POOL.find(x => !x.bad); startAdhocQuiz([q], q.ch); }],
      ]) {
        await page.evaluate(id => setTheme(id), themeId);
        await page.evaluate(`(${go})()`);
        await settled(page, () => !window.__vtLive, { timeout: 15000, label: 'status-bar screen change' });
        await atRest(page, { timeout: 15000 });
        const stripPng = (await page.screenshot({ clip: { x: 0, y: 0, width: 1194, height: 24 } })).toString('base64');
        const ratio = await blank.evaluate(async png => {
          const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
          const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
          const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
          const d = g.getImageData(0, 0, cv.width, cv.height).data;
          const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
          const rs = [];
          for (let i = 0; i < cv.width * cv.height; i += 16) {
            const lum = 0.2126 * lin(d[i * 4]) + 0.7152 * lin(d[i * 4 + 1]) + 0.0722 * lin(d[i * 4 + 2]);
            rs.push(1.05 / (lum + 0.05));
          }
          rs.sort((a, b) => a - b);
          return +rs[Math.floor(rs.length / 2)].toFixed(2);
        }, stripPng);
        statusBar.push({ where: `${themeId}/${screenName}`, ratio });
      }
      await page.evaluate(() => document.documentElement.classList.remove('installed'));
      await page.emulateMedia({ colorScheme: null });
      ok('installed standalone status-bar strip clears 4.5:1 under white iPadOS clock/battery glyphs in every light theme',
         lightIds.includes('auto') && lightIds.includes('daylight') && lightIds.includes('paper') &&
         statusBar.length === lightIds.length + 1 && statusBar.every(s => s.ratio >= 4.5),
         statusBar.map(s => `${s.where} ${s.ratio}:1`).join(', '));
    } finally {
      await blank.close();
    }
  }

  ok('no console or page errors across the run', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
