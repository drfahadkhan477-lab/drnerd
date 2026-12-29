#!/usr/bin/env node
/*
 * Green, red and amber text that can be read, in every theme.
 *
 *   node tests/verify-ink.js build/synthetic/systole.html
 *
 * --green, --red and --amber are one colour in every theme (verify-theme, verify-tokens) and fill the letter badges
 * under white type. As text they read at 3.2 to 5.0:1 on the light grounds and 3.0 to 4.9:1 on the dark ones, under the
 * 4.5:1 that text needs, so text in them takes --green-ink, --red-ink or --amber-ink: a step darker in a light theme, a
 * step lighter in a dark one. What is measured, rather than assumed:
 *   · no stylesheet rule writes text in a fill colour (the rules as written, comments blanked);
 *   · in each theme, and in Auto and Daylight on a device of the other scheme, each ink clears 4.5:1
 *     on the page, a card, the raised surface and its own tint; the green ink stays clear of every theme's accent;
 *   · real text the shell colours itself clears 4.5:1 against what is under it in every one of those, and is written in
 *     its ink: an option's peer figure, right and wrong, the Flag button on, and on a quiz's results the score, a
 *     chapter's figure and the retry, the session's filled after a miss and the list's red after none. The mock report writes its score and chapter figures through the same semText,
 *     and is not opened here;
 *   · the correct option's letter badge is still white on the deep green;
 *   · the accent as text takes --teal-ink, the same way: no rule or inline style is written color:var(--teal),
 *     var(--teal2) or var(--accent) (the scan reads that form; the chapter icons' color:var(--accent,var(--teal)) is a
 *     graphic's colour, held to 3:1, and is not read), and in each of those states the ink clears 4.5:1 on the page, a card, the raised surface, the
 *     accent's tint (--teal4) and the green tint some of it sits on;
 *   · real accent and chapter text, in every state: the session's place on the Apex button, and its chapter and counts
 *     at the head of Apex's panel, opened, a chapter's label in search results, a
 *     figure's zoom hint, a note's tags, the source picked in Apex's settings, the rhythm lab's phase chip, a chapter
 *     tile's percentage (in its own chapter's ink, not the accent's), and the Echo screen's selected tab (text on the ink
 *     rather than in it, with no glass sheen under it); a chapter with no colour of its own takes the accent ink;
 *   · the top bar's name and the line under it, on Study (a navy bar) and on Home (a paper one), clear 4.5:1 in every
 *     state;
 *   · every <select> on those screens has a name a screen reader can say (two had none);
 *   · what is drawn rather than written, and the words on a card that carries a glow or a sheen, on Home, Brain and
 *     Chapters with a history to show: Home's live trace, each chapter's icon, Review's own card and button;
 *   · nothing throws.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { launch, isEngineNoise } = require('./_engine');
const { onDeath, watch } = require('./_deathnote.js');
const { booted, onScreen, quiet, atRest } = require('./_render.js');
const { blankComments } = require('./_source.js');
const { isolated } = require('./_isolate.js');
const { seedHistory } = require('./_study-history.js');

const target = process.argv[2];
if (!target) { console.error('usage: node tests/verify-ink.js <build.html>'); process.exit(1); }
const URL = /^https?:\/\//.test(target) ? target : 'file://' + path.resolve(target);

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

/* Exercise every fixed palette against the opposite system scheme, plus Auto and Daylight on both. */
const { Themes } = require('../src/core/themes.js');
const STATES = [['auto','dark','Auto on a dark device'], ['auto','light','Auto on a light device'],
  ['daylight','light','Daylight'], ...Themes.LIST.filter(t=>t.mode!=='auto').map(t=>
    [t.id,t.mode==='light'?'dark':'light',t.id==='daylight'?'Daylight on a dark device':t.name])];
const INKS = ['green', 'red', 'amber'];

/* In the page: colours as rgba arrays, alpha-composited grounds, WCAG contrast. Installed once per page. */
const TOOLS = () => {
  const parse = s => {
    let m = /^rgba?\(([^)]+)\)$/.exec(s);
    if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; }
    m = /^color\(srgb ([^)]+)\)$/.exec(s);
    if (m) { const p = m[1].split(/[\s/]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1]; }
    return null;
  };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const over = (top, under) => { const a = top[3]; return [0, 1, 2].map(i => top[i] * a + under[i] * (1 - a)).concat(1); };
  /* A token as the cascade resolves it on this page now. */
  const colour = expr => { const p = document.createElement('div'); p.style.color = expr; document.body.appendChild(p);
    const c = parse(getComputedStyle(p).color); p.remove(); return c; };
  const token = name => colour('var(' + name + ')');
  /* What lies under an element: its own background and its ancestors', composited until one is opaque. */
  const ground = el => { const layers = []; for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
    let g = [255, 255, 255, 1]; for (let i = layers.length - 1; i >= 0; i--) g = over(layers[i], g); return g; };
  const hue = c => { const [r, g, b] = c.slice(0, 3).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (!d) return 0; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
  window.__ink = { parse, contrast, colour, token, ground, hue, same: (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) < 0.6) };
};

(async () => {
  head('no rule writes text in a fill colour');
  {
    const dir = path.join(__dirname, '..', 'app', 'css');
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.css'));
    const hits = [];
    for (const f of files) {
      const src = blankComments(fs.readFileSync(path.join(dir, f), 'utf8'));
      for (const m of src.matchAll(/(?<![-\w])color\s*:\s*var\(--(green|red|amber|success|danger|warning|warn)(2|-2)?\)/g))
        hits.push(f + ':' + (src.slice(0, m.index).split('\n').length) + ' ' + m[0]);
    }
    ok('the stylesheets were read', files.length >= 10, files.length + ' files');
    ok('no stylesheet sets color: to --green, --red, --amber or their semantic names; text takes the -ink', hits.length === 0, hits.join('; ') || 'none');
    /* The shell's inline styles, and the screens' markup that has left it for src/app/ (roadmap E1 step 3): each screen
       there is the markup the shell used to write, and writes the same inline styles. */
    const appDir = path.join(__dirname, '..', 'src', 'app');
    const markup = [['systole.html', path.join(__dirname, '..', 'app', 'systole.html')]].concat(fs.readdirSync(appDir).filter(f => f.endsWith('.js')).map(f => ['src/app/' + f, path.join(appDir, f)]))
      .map(([name, file]) => [name, blankComments(fs.readFileSync(file, 'utf8'))]);
    const inlineOf = re => markup.flatMap(([name, src]) => [...src.matchAll(re)].map(m => name + ':' + src.slice(0, m.index).split('\n').length));
    const inline = inlineOf(/(?<![-\w])color\s*:\s*var\(--(green|red|amber|success|danger|warning)\)/g);
    ok('the shell and the screens that have left it were read', markup.length >= 10 && markup.some(([n]) => n === 'src/app/stats.js'), markup.length + ' files');
    ok('nor does any inline style the shell or a screen writes', inline.length === 0, inline.length ? inline.join(', ') : 'none');
    /* The accent the same way: as text it read at 3.6-4.1:1 in Daylight and 3.7-4.4:1 in Midnight. */
    const accent = [];
    for (const f of files) {
      const src = blankComments(fs.readFileSync(path.join(dir, f), 'utf8'));
      /* --acc is the option letters' local name for the accent; reaching the accent through it is still the accent. */
      for (const m of src.matchAll(/(?<![-\w])color\s*:\s*var\(--(teal|teal2|accent|accent-2|acc)\)/g)) accent.push(f + ':' + (src.slice(0, m.index).split('\n').length) + ' ' + m[0]);
    }
    const accentInline = inlineOf(/(?<![-\w])color\s*:\s*var\(--(teal|teal2|accent|accent-2)\)/g);
    ok('no stylesheet or inline style is written color:var(--teal), var(--teal2) or var(--accent); accent text takes --teal-ink', accent.length === 0 && accentInline.length === 0,
      accent.concat(accentInline).slice(0, 6).join('; ') || 'none');
  }

  const browser = await launch();
  const errors = [], events = [];
  onDeath(() => ({ section, checks: passed + failed, errors, events: events.length ? events.join(', ') : 'none' }));
  const page = watch(await (await browser.newContext({ viewport: { width: 820, height: 1180 }, serviceWorkers: 'block' })).newPage(), events, '820px');
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !isEngineNoise(m.text())) errors.push(m.text()); });
  await page.goto(URL, { waitUntil: 'load', timeout: 200000 });
  await booted(page);
  await page.evaluate(TOOLS);
  const theme = async (id, scheme) => { await page.emulateMedia({ colorScheme: scheme }); await page.evaluate(id => setTheme(id), id); };

  head('each ink on each ground of each theme');
  for (const [id, scheme, name] of STATES) {
    await theme(id, scheme);
    const m = await page.evaluate(inks => {
      const T = window.__ink;
      return inks.map(k => { const c = T.token('--' + k + '-ink');
        const grounds = [['page', T.token('--bg')], ['card', T.token('--card')], ['raised', T.token('--white')], ['tint', T.token('--' + k + '-bg')]];
        const r = grounds.map(([g, v]) => [g, c && v ? Math.round(T.contrast(c, v) * 100) / 100 : 0]);
        return { k, ink: c && c.slice(0, 3).map(Math.round).join(','), min: Math.min(...r.map(x => x[1])), r }; });
    }, INKS);
    for (const x of m) ok(`${name}: ${x.k} text clears 4.5:1 on the page, a card, the raised surface and its own tint`,
      x.min >= 4.5, `ink ${x.ink}; ` + x.r.map(([g, v]) => g + ' ' + v).join(', '));
  }
  /* --dim writes text too: the Wiggers diagram's axis labels and its phase names, on its canvas (src/ui/wiggers.js),
     which no sweep of the page's text reads. It read 2.56:1 on a Daylight card and 3.50:1 on a Midnight one. */
  head('the dim ink on each ground of each theme');
  for (const [id, scheme, name] of STATES) {
    await theme(id, scheme);
    const t = await page.evaluate(() => { const T = window.__ink, c = getComputedStyle(document.documentElement).getPropertyValue('--dim').trim() ? T.token('--dim') : null;
      const r = [['page', '--bg'], ['card', '--card'], ['raised', '--white']].map(([g, v]) => [g, c ? Math.round(T.contrast(c, T.token(v)) * 100) / 100 : 0]);
      return { ink: c && c.slice(0, 3).map(Math.round).join(','), min: Math.min(...r.map(x => x[1])), r }; });
    ok(`${name}: dim text clears 4.5:1 on the page, a card and the raised surface`, t.min >= 4.5, `ink ${t.ink}; ` + t.r.map(([g, v]) => g + ' ' + v).join(', '));
  }
  head('the accent ink on each ground of each theme');
  for (const [id, scheme, name] of STATES) {
    await theme(id, scheme);
    /* Read only if the theme defines it: an undefined token falls back to the body's text, which reads, and would pass. */
    const t = await page.evaluate(() => { const T = window.__ink, c = getComputedStyle(document.documentElement).getPropertyValue('--teal-ink').trim() ? T.token('--teal-ink') : null;
      const r = [['page', '--bg'], ['card', '--card'], ['raised', '--white'], ['tint', '--teal4'], ['green tint', '--green-bg']].map(([g, v]) => [g, c ? Math.round(T.contrast(c, T.token(v)) * 100) / 100 : 0]);
      return { ink: c && c.slice(0, 3).map(Math.round).join(','), min: Math.min(...r.map(x => x[1])), r }; });
    ok(`${name}: accent text clears 4.5:1 on the page, a card, the raised surface, its tint and the green tint`, t.min >= 4.5, `ink ${t.ink}; ` + t.r.map(([g, v]) => g + ' ' + v).join(', '));
  }
  /* "Correct" must not read as the accent. Held on Monitor alone, whose mint accent sat closest to the green, until D6
     retired it; held now on every theme, as a hue apart on the colour wheel either way round. */
  const aparts = [];
  for (const [id, scheme, name] of STATES) {
    await theme(id, scheme);
    aparts.push([name, await page.evaluate(() => { const T = window.__ink, d = Math.abs(T.hue(T.token('--green-ink')) - T.hue(T.token('--teal'))) % 360;
      return Math.round(Math.min(d, 360 - d)); })]);
  }
  ok('in every theme the green ink is at least 20° of hue from the accent, so "correct" does not read as the accent',
     aparts.length === STATES.length && aparts.every(([, d]) => d >= 20), aparts.map(([n, d]) => n + ' ' + d + '°').join(', '));

  /* Real text, coloured by the stylesheets and the shell's own inline styles. Each is measured against what is under it
     on the page, in every theme, with the page left where it is; and it has to be its ink, so text that reads only because
     it lost its colour (written in --text, say) is caught as well. */
  const measure = probes => page.evaluate(probes => { const T = window.__ink;
    return probes.map(([name, sel, k]) => { const el = document.querySelector(sel); if (!el) return { name, missing: sel };
      const c = T.parse(getComputedStyle(el).color), g = T.ground(el);
      return { name, ratio: Math.round(T.contrast(c, g) * 100) / 100, inked: T.same(c, T.token(k.startsWith('--') ? k : '--' + k + '-ink')) }; }); }, probes);   // k: an ink, or a token by name
  const sweep = async (probes, where) => {
    const per = {};
    // A system change can start a second redraw after setTheme. Wait for the
    // media listener and transitions before comparing the letter and its badge.
    for (const [id, scheme, label] of STATES) {
      await theme(id, scheme);
      await quiet(page);
      await atRest(page);
      for (const r of await measure(probes)) (per[r.name] = per[r.name] || []).push([label, r]);
    }
    for (const [name] of probes) {
      const rows = per[name], bad = rows.filter(([, r]) => r.missing || !(r.ratio >= 4.5));
      ok(`${where}: ${name} clears 4.5:1 in every theme`, bad.length === 0,
        bad.length ? bad.map(([id, r]) => id + ' ' + (r.missing ? 'missing' : r.ratio)).join(', ') : 'lowest ' + Math.min(...rows.map(([, r]) => r.ratio)));
    }
    const off = Object.values(per).flat().filter(([, r]) => !r.inked).map(([id, r]) => r.name + ' in ' + id);
    ok(`${where}: and in every theme that text is written in its ink`, off.length === 0, off.slice(0, 4).join('; ') || 'all');
  };

  head('real text on the quiz');
  await page.evaluate(() => { const q = POOL.find(x => !x.bad); startAdhocQuiz([q], null); });
  const up = await page.waitForFunction(() => S.screen === 'quiz' && !!document.querySelector('.opt'), null, { timeout: 8000 }).then(() => true, () => false);
  await quiet(page);
  await page.evaluate(() => { const q = S.questions[S.qIdx]; selectOpt((q.ci + 1) % q.o.length); toggleFlag(); });
  await page.waitForFunction(() => S.answered === true && !!document.querySelector('.opt.wrong .opt-pct'), null, { timeout: 6000 }).catch(() => {});
  await quiet(page);
  ok('the quiz is up, answered wrong, and flagged (precondition)', up && await page.evaluate(() => S.answered === true && !!document.querySelector('.btn-flag.on')));
  await sweep([['the wrong option\'s peer figure', '.opt.wrong .opt-pct', 'red'], ['the right option\'s peer figure', '.opt.correct .opt-pct', 'green'],
    ['the Flag button, on', '.btn-flag.on', 'amber'], ['an option\'s letter, not chosen', '.opt:not(.correct):not(.wrong) .opt-letter', 'teal']], 'quiz');
  await theme('midnight', 'light');
  const badge = await page.evaluate(() => { const T = window.__ink, el = document.querySelector('.opt.correct .opt-letter'); if (!el) return null;
    const cs = getComputedStyle(el); return { bg: T.same(T.parse(cs.backgroundColor), T.token('--success')), white: T.same(T.parse(cs.color), [255, 255, 255]) }; });
  ok('the right option\'s letter badge is still white on the deep green', !!badge && badge.bg && badge.white, JSON.stringify(badge));

  head('real text on the results');
  /* Two chapters, both missed: a session of one has no row to read (src/app/results.js). */
  await page.evaluate(() => { const a = S.questions[0], b = POOL.find(q => !q.bad && q.ch !== a.ch); S.questions = [a, b]; S.answers = { 0: { selected: (a.ci + 1) % a.o.length }, 1: { selected: (b.ci + 1) % b.o.length } };
    S.qIdx = 1; S.quizTotal = 2; S.quizCorrect = 0; nextQ(); });
  const res = await page.waitForFunction(() => S.screen === 'results' && !!document.querySelector('.score-pct'), null, { timeout: 8000 }).then(() => true, () => false);
  await quiet(page);
  ok('the results are up (precondition)', res);
  await sweep([['the score', '.score-pct', 'red'], ['a chapter\'s figure', '.chp-pct', 'red'], ['Retry This Session\'s Misses, filled', 'button.btn-next[data-action="retrySession"]', '--on-primary']], 'results');
  /* After a session with no miss the button is not the filled one, and is a plain one, in the page's ink. */
  await page.evaluate(() => { S.questions.forEach((q, i) => { S.answers[i].selected = q.ci; }); S.quizCorrect = S.quizTotal; render(); });
  await page.waitForFunction(() => S.screen === 'results' && !!document.querySelector('.btn-next[data-action="goHome"]'), null, { timeout: 8000 }).catch(() => {});
  await quiet(page);
  await sweep([['Retry missed', 'button[data-action="retryMissed"]:not(.btn-next)', '--text']], 'results, no miss');

  head('real accent and chapter text');
  {
    /* Each screen is drawn again for each state: the chapter colour is mixed for the theme when the screen is drawn. */
    /* A screen fades in, so it is read at rest: each entrance and transition that has an end is put at it (what the app's
       settleEntrances does for a redraw); one that goes on for ever is left. Read mid-fade, the text was at 1-3:1. */
    const rest = () => page.evaluate(() => { for (let k = 0; k < 4; k++) { const a = document.getAnimations().filter(x => x.playState === 'running' && x.effect && x.effect.getComputedTiming().iterations !== Infinity); if (!a.length) break; a.forEach(x => { try { x.finish(); } catch (_) {} }); } });
    const at = async (go, then) => { await page.evaluate(`(${go})()`); await quiet(page); if (then) { await page.evaluate(`(${then})()`); await quiet(page); } await rest(); };
    const read = probes => page.evaluate(probes => { const T = window.__ink;
      /* The text as painted: its colour's alpha times the opacity of it and every ancestor, over what is under it. The
         zoom hint was faint by opacity, not by colour. */
      return probes.map(([name, sel]) => { const el = document.querySelector(sel); if (!el) return { name, missing: sel };
        let a = 1; for (let n = el; n && n.nodeType === 1; n = n.parentElement) a *= parseFloat(getComputedStyle(n).opacity);
        const c = T.parse(getComputedStyle(el).color), g = T.ground(el), seen = [0, 1, 2].map(i => c[i] * c[3] * a + g[i] * (1 - c[3] * a));
        let ratio = T.contrast(seen, g);
        // A tile for each chapter, each in its own chapter's ink: every one is read, and how many inks there were.
        if (sel === '.ch-tile .ct-foot b') {
          const all = [...document.querySelectorAll(sel)];
          (window.__tiles = window.__tiles || []).push([new Set(all.map(x => getComputedStyle(x).color)).size, CHAPTERS.length]);
          for (const x of all) ratio = Math.min(ratio, T.contrast(T.parse(getComputedStyle(x).color), T.ground(x)));
        }
        return { name, ratio: Math.round(ratio * 100) / 100 }; }); }, probes);
    const screens = [
      /* The chapter's badge over the question became the master Apex Brain (November 2026): the Apex button says the
         place, and the session at the head of Apex's panel, opened, the chapter and what was answered. The button's ink
         is read as it stands; the session is dark in every theme and paints a colour under its gradient, its lighter
         end, which is the ground read here. The figure's zoom hint is read with Apex shut, under it. */
      ['the quiz, a question with a figure', () => { startAdhocQuiz([POOL.find(x => !x.bad && x.img)], null); }, null,
        [['the session\'s place, on the Apex button', '#aiFab .fab-count'], ['a figure\'s zoom hint', '.fig-zoom-hint']]],
      /* Its pill, opened, says the chapter and the counts in words; the asks wait in the tray under the conversation, opened here to be read, with
         a key so the conversation is drawn rather than the setup (nothing is sent). */
      ['the quiz, with Apex open on the session', () => { startAdhocQuiz([POOL.find(x => !x.bad && x.img)], null); }, () => { AI.provider = 'gemini'; AI.gemini = Object.assign({}, AI.gemini, { key: 'test-key' }); if (!document.getElementById('shell').classList.contains('ai-open')) toggleAI(); apexChipsOpen = true; buildAI();
        /* The session's detail is the module's own state since E1 part 7s: it is opened as the reader opens it, by its row,
           and whether it stood open is kept, so a title read while hidden is a FAIL below rather than a quiet pass. */
        const row = () => document.querySelector('#aiSession .sb-row');
        if (row() && row().getAttribute('aria-expanded') !== 'true') toggleSessionDetail();
        (window.__sbOpen = window.__sbOpen || []).push(!!row() && row().getAttribute('aria-expanded') === 'true' && !!document.querySelector('#aiSession #sbDetail:not([hidden])')); },
        [['its chapter', '#aiSession .sb-title'], ['where the reader is', '#aiSession .sb-where'], ['the right answers it counts', '#aiSession .sb-stat[data-state="right"] b'],
         ['the wrong ones', '#aiSession .sb-stat[data-state="wrong"] b'], ['what each count is', '#aiSession .sb-stat[data-state="right"]'], ['an ask of Apex, in the tray', '#aiChips .sb-ask']]],
      ['the search screen', () => { openSearch(); }, () => {
        /* A word the bank's own questions hold, so there are results on any bank. */
        let w = null;
        for (const q of POOL) { for (const x of (q.s + ' ' + q.ex).split(/[^A-Za-z]+/)) if (x.length >= 7 && search(x, { limit: 5 }).some(h => h.meta.kind === 'q')) { w = x; break; } if (w) break; }
        searchGo(w || ''); }, [['a result\'s chapter label', '.hit-ch']]],
      ['the notes', () => { goRefs(); }, null, [['a note\'s tag', '.ref-tags span:not(.ref-more)']]],
      ['Apex\'s settings', () => { startAdhocQuiz([POOL.find(x => !x.bad)], null); }, () => { if (!document.getElementById('shell').classList.contains('ai-open')) toggleAI(); aiSettings(); },
        [['the source picked', '.prov-pick.on .pp-name']]],
      ['the rhythm lab', () => { goLab(); }, null, [['the phase chip', '#physioPhase']]],
      ['the Echo screen', () => { goEcho(); }, null, [['the selected tab', '.echo-tab.on']]],
      ['Study', () => { goStudy(); }, null, [['a chapter tile\'s percentage', '.ch-tile .ct-foot b']]],
      /* The top bar is navy on every screen but Home, and paper on Home, and one rule once gave the name the page's text
         colour on both: 1.3:1 on the navy in a light theme. axe left it alone (contrast over a translucent, blurred bar is
         "incomplete", not a violation), so it is read here, on a screen of each kind. */
      ['the top bar on Study', () => { goStudy(); }, null, [['the app\'s name', '#navbar .nav-title'], ['the bank under it', '#navbar .nav-sub']]],
      ['the top bar on Home', () => { goHome(); }, null, [['the app\'s name', '#navbar .nav-title'], ['the bank under it', '#navbar .nav-sub']]],
    ];
    const per = {}, names = [], marks = [];
    for (const [id, scheme, label] of STATES) {
      await page.evaluate(() => { apexChipsOpen = false; });
      await theme(id, scheme);
      for (const [where, go, then, probes] of screens) {
        await page.evaluate(() => { if (document.getElementById('shell').classList.contains('ai-open')) toggleAI(); });
        /* Named in the death note: WebKit in CI crashed the page in this section once (30 November 2026), and the note
           could say only the section. Now it says which screen in which theme was being opened. */
        section = `real accent and chapter text: opening ${where} in ${label}`;
        await at(go, then);
        for (const r of await read(probes)) { const k = where + ': ' + r.name; if (!per[k]) { per[k] = []; names.push(k); } per[k].push([label, r]); }
        /* The mark over Apex's settings is a drawing on a gradient, which paints no colour to read, so it is held to 3:1 on the
           gradient's middle, where it is drawn. It took the panel's muted text colour: 1.1:1 in Paper, 1.3:1 in Daylight. */
        if (where === 'Apex\'s settings') marks.push([label, await page.evaluate(() => { const m = document.querySelector('.setup-mark'), k = window.__ink; if (!m) return 0;
          const mid = k.token('--navy3').map((v, i) => (v + k.token('--teal')[i]) / 2); return k.contrast(k.parse(getComputedStyle(m).color), mid); })]);
      }
    }
    const sbOpen = await page.evaluate(() => window.__sbOpen || []);
    ok('the mark over Apex\'s settings clears 3:1 on its ground in every theme', marks.length === STATES.length && marks.every(([, r]) => r >= 3),
       marks.filter(([, r]) => !(r >= 3)).map(([l, r]) => l + ' ' + r.toFixed(2)).join('; ') || 'lowest ' + Math.min(...marks.map(m => m[1])).toFixed(2));
    ok('Apex\'s session was read opened, in every theme', sbOpen.length === STATES.length && sbOpen.every(Boolean), JSON.stringify(sbOpen));
    for (const k of names) {
      const bad = per[k].filter(([, r]) => r.missing || !(r.ratio >= 4.5));
      ok(`${k} clears 4.5:1 in every theme`, bad.length === 0,
        bad.length ? bad.slice(0, 4).map(([l, r]) => l + ' ' + (r.missing ? 'missing' : r.ratio)).join(', ') : 'lowest ' + Math.min(...per[k].map(([, r]) => r.ratio)));
    }
    await theme('daylight', 'light');
    await at(() => { goStudy(); });
    const tile = await page.evaluate(() => { const T = window.__ink, b = document.querySelector('.ch-tile .ct-foot b'); if (!b) return null;
      const t = b.closest('.ch-tile'), ink = T.colour(getComputedStyle(t).getPropertyValue('--ch-ink').trim() || 'transparent'), c = T.parse(getComputedStyle(b).color);
      return { own: T.same(c, ink), accent: T.same(c, T.token('--teal-ink')), ink: getComputedStyle(t).getPropertyValue('--ch-ink').trim() }; });
    ok('a chapter tile\'s percentage is in its own chapter\'s ink, not the accent\'s', !!tile && tile.own && !tile.accent, JSON.stringify(tile));
    ok('a chapter with no colour of its own (a bank\'s own chapters) takes the accent ink', await page.evaluate(() => chInk('var(--teal)') === 'var(--teal-ink)' && /^#[0-9a-f]{6}$/.test(chInk('#6366F1'))));
    await at(() => { goEcho(); });
    const sheen = await page.evaluate(() => { const on = document.querySelector('.echo-tab.on'), off = document.querySelector('.echo-tab:not(.on)');
      return { on: on ? getComputedStyle(on, '::after').backgroundImage : null, off: off ? getComputedStyle(off, '::after').backgroundImage : null }; });
    ok('the selected Echo tab has no glass sheen under its text, where the others have one', !!sheen.on && sheen.on === 'none' && !!sheen.off && /gradient/.test(sheen.off),
      JSON.stringify({ on: sheen.on && sheen.on.slice(0, 40), off: sheen.off && sheen.off.slice(0, 40) }));
    await at(() => { openSearch(); }, () => { if (!document.getElementById('shell').classList.contains('ai-open')) toggleAI(); aiSettings(); });
    const unnamed = await page.evaluate(() => { const s = [...document.querySelectorAll('select')];
      return { n: s.length, bare: s.filter(x => !x.labels.length && !(x.getAttribute('aria-label') || '').trim() && !x.getAttribute('aria-labelledby')).map(x => '#' + x.id) }; });
    const tiles = await page.evaluate(() => window.__tiles || []);
    ok('that was read on a tile for each chapter, in an ink each, in every theme', tiles.length === STATES.length && tiles.every(([inks, n]) => n > 1 && inks === n), JSON.stringify(tiles[0]));
        ok('every <select> on the search screen and in Apex\'s settings has a name', unnamed.n >= 2 && unnamed.bare.length === 0, `${unnamed.n} selects; unnamed: ${unnamed.bare.join(' ') || 'none'}`);
  }

  head('the question card and the ratings');
  {
    await theme('daylight', 'light');
    await page.evaluate(() => { (S.resume = {}, startQuiz)(null); });
    await onScreen(page, 'quiz', { marker: '.q-card' });
    /* The stem is bare text in the card, so a generated layer at z-index 0 or above paints over it. */
    const layers = await page.evaluate(() => { const c = document.querySelector('.q-card');
      return { text: [...c.childNodes].some(n => n.nodeType === 3 && n.data.trim()), bg: getComputedStyle(c).backgroundImage.slice(0, 15),
        over: ['::before', '::after'].filter(p => { const s = getComputedStyle(c, p); return s.content !== 'none' && s.content !== 'normal' && !(parseInt(s.zIndex, 10) < 0); }) }; });
    ok('nothing is drawn over the question\'s stem', layers.text && layers.over.length === 0, JSON.stringify(layers));
    ok('and the card keeps its tint, behind the text', layers.bg === 'radial-gradient', layers.bg);
    const low = [], seen = new Set();
    await page.evaluate(() => goHome());
    await onScreen(page, 'home', { marker: '.hero-h1' });
    await page.evaluate(() => { (S.resume = {}, startQuiz)(null, 'due'); });
    await onScreen(page, 'quiz', { marker: '.opt' });
    await page.evaluate(() => selectOpt(S.questions[S.qIdx].ci));
    for (const [id, scheme, name] of STATES) {
      await theme(id, scheme);
      await quiet(page);
      await atRest(page);
      const r = await page.evaluate(() => { const T = window.__ink; return [...document.querySelectorAll('.rate-btn .rate-label')].map(el =>
        [el.textContent, Math.round(T.contrast(T.parse(getComputedStyle(el).color), T.ground(el)) * 100) / 100]); });
      if (r.length === 4) seen.add(name);
      for (const [l, v] of r) if (!(v >= 4.5)) low.push(`${name} ${l} ${v}`);
    }
    ok('each review rating\'s name clears 4.5:1 on its own button in every theme', seen.size === STATES.length && low.length === 0,
      `${seen.size} of ${STATES.length} themes read; ` + (low.join(', ') || 'none low'));
  }

  head('Home, Brain and Chapters, with a history: what is drawn, and words over a glow');
  await isolated(browser, { viewport: { width: 820, height: 1180 }, serviceWorkers: 'block', reducedMotion: 'reduce' }, async context => {
    const p = watch(await context.newPage(), events, 'history');
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(URL, { waitUntil: 'load', timeout: 200000 });
    await booted(p);
    await p.evaluate(TOOLS);
    const did = await p.evaluate(seedHistory, { days: 42, perDay: 22, seed: 7 });
    ok('the page took a history, so cards are due and chapters are part learned (precondition)', did.cards > 0 && did.rows > 0, JSON.stringify(did));
    const worst = {};                                   // what → [state, contrast, needed]; one the page has not is 0
    const note = (label, rows) => { for (const [what, ratio, need] of rows) (worst[what] = worst[what] || []).push([label, ratio, need]); };
    for (const [id, scheme, label] of STATES) {
      await p.emulateMedia({ colorScheme: scheme });
      await p.evaluate(id => { setTheme(id); goHome(); }, id);
      await onScreen(p, 'home', { marker: '#heroECG' });
      await quiet(p);
      note(label, await p.evaluate(() => { const T = window.__ink, out = [];
        const seen = (el, prop) => T.parse(getComputedStyle(el)[prop]);
        out.push(['Home\'s live trace, in the colour its canvas is given', heroMon ? T.contrast(T.colour(heroMon.o.color), T.ground(document.getElementById('heroECG').parentElement)) : 0, 3]);
        const go = document.querySelector('#homePage1 .brain-actions .brain-go.primary');
        out.push(['Brain\'s Review button, its words on the theme\'s action colour', go && getComputedStyle(go).backgroundImage === 'none' && T.same(seen(go, 'backgroundColor'), T.token('--primary')) ? T.contrast(seen(go, 'color'), seen(go, 'backgroundColor')) : 0, 4.5]);
        /* A chapter's tile: white on its hue under a shade, which is the one colour in its gradient. */
        const tiles = [...document.querySelectorAll('#homePage1 .brain-ch-ic')].map(el => { const hue = seen(el, 'backgroundColor'), shade = /rgba?\([^)]+\)/.exec(getComputedStyle(el).backgroundImage);
          const a = shade ? T.parse(shade[0]) : [0, 0, 0, 0]; return T.contrast(seen(el, 'color'), hue.slice(0, 3).map((v, i) => a[i] * a[3] + v * (1 - a[3]))); });
        out.push(['Brain\'s chapter icons on their tiles', tiles.length === CHAPTERS.length ? Math.min(...tiles) : 0, 3]);
        return out; }));
      await p.evaluate(() => goStudy());
      await onScreen(p, 'study', { marker: '.ch-tile' });
      await quiet(p);
      note(label, await p.evaluate(() => { const T = window.__ink, out = [], ink = el => T.parse(getComputedStyle(el).color);
        const low = (sel, n) => { const v = [...document.querySelectorAll(sel)].map(el => T.contrast(ink(el), T.ground(el))); return v.length === n ? Math.min(...v) : 0; };
        out.push(['Chapters\' ring icons', low('.story-ico .icon', CHAPTERS.length), 3], ['Chapters\' tile icons', low('.ct-ico .icon', CHAPTERS.length), 3]);
        /* The glow is at its strongest under the words when its light, --aura-1, is whole; the sheen is a white wash at the
           card's top. Neither is a background of the words' own ancestors, so each is laid on here, at the opacity it has. */
        const lay = (c, opacity, under) => [0, 1, 2].map(i => c[i] * c[3] * opacity + under[i] * (1 - c[3] * opacity)).concat(1);
        const live = document.querySelector('.review-card.live'), glow = live && live.querySelector('.fc-glow');
        for (const [what, sel] of [['how many are due, on Review\'s card', '.fc-title'], ['the line under it', '.fc-sub'], ['its way in', '.fc-cta']]) {
          const el = live && live.querySelector(sel);
          out.push([what, el && glow ? T.contrast(ink(el), sel === '.fc-cta' ? T.ground(el) /* a filled button, over the glow */ : lay(T.token('--aura-1'), +getComputedStyle(glow).opacity, T.ground(el))) : 0, 4.5]); }
        const all = document.querySelector('.all-card'), badge = all && all.querySelector('.fc-badge'), sheen = all && getComputedStyle(all, '::after');
        const under = badge && lay(T.token('--gl-shine'), sheen.content === 'none' ? 0 : +sheen.opacity, T.token('--hero-a'));
        out.push(['the badge on Shuffle all, under the card\'s sheen', badge ? T.contrast(lay(ink(badge), 1, under), under) : 0, 4.5]);
        return out; }));
    }
    for (const [what, rows] of Object.entries(worst)) {
      const bad = rows.filter(([, v, need]) => !(v >= need));
      ok(`${what} clears ${rows[0][2]}:1 in every theme`, rows.length === STATES.length && bad.length === 0, bad.map(([l, v]) => l + ' ' + v.toFixed(2)).join(', ') || 'lowest ' + Math.min(...rows.map(x => x[1])).toFixed(2));
    }
    /* The gauge says its figure inside two rings, 39 to 63 of the drawing's 66 from its centre. */
    for (const [w, h] of [[390, 844], [820, 1180], [1180, 820], [1180, 740]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.evaluate(() => { goHome(); });
      await onScreen(p, 'home', { marker: '#homePage1 .brain-mid' });
      await quiet(p);
      const g = await p.evaluate(() => { const box = document.querySelector('#homePage1 .brain-gauge').getBoundingClientRect(), k = box.width / 132, cx = box.left + box.width / 2, cy = box.top + box.height / 2;
        return [...document.querySelectorAll('#homePage1 .brain-mid b,#homePage1 .brain-mid span')].map(el => { const range = document.createRange(); range.selectNodeContents(el); const t = range.getBoundingClientRect(), trim = t.height * 0.18;
          const ys = [t.top + trim - cy, t.bottom - trim - cy], far = Math.max(...[t.left - cx, t.right - cx].flatMap(x => ys.map(y => Math.hypot(x, y) / k)));
          return { says: el.textContent, inside: far <= 39, below: ys[0] / k >= 63, far: Math.round(far) }; }); });
      ok(`${w}x${h}: neither the gauge's figure nor its word lies on a ring`, g.length === 2 && g.every(x => x.inside || x.below), JSON.stringify(g));
    }
  });

  head('hygiene');
  ok('the page threw nothing', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
