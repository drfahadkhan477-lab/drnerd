#!/usr/bin/env node
/*
 * Echo Studio, in a browser: does the Echo code the app ships actually run?
 *
 *   NODE_PATH=$(npm root -g) node tests/verify-echo.js
 *
 * Takes no build. Three suites already cover the thinking — verify-echo-pure
 * (the tables and the arithmetic), verify-echoui-pure (the markup) and
 * verify-echoanchor-pure (the chain's four anchors, until the chain goes).
 * All three are pure Node, and none of them can answer the question this one
 * asks, because all three stop at the point where strings become a document.
 *
 * ── THE FIXTURE GETS THE APP'S OWN CODE, NOT A HAND COPY ────────────────
 *
 * The obvious way to write this is to paste the glue — goEcho, the two
 * document listeners, echoRepaintResults — into a fixture and drive that.
 * That fixture would then be a second copy of the shipped glue, and the first
 * time somebody edited the app this suite would go on proving that the OLD
 * glue worked. This project has had five copies of a comment blanker and two
 * of them had drifted; tests/_source.js exists because of it.
 *
 * So there is no copy. The glue (with both modules filled in from src/, as
 * the build fills them), the nav button and the css are cut out of app/ by
 * tests/_appcut.js, each between anchors that must occur once, and put into a
 * small scaffold. Until the patch chain was retired the same pieces were
 * placed by running scripts/echo-patch.js over the scaffold.
 *
 * ── WHAT THE SCAFFOLD SUPPLIES, AND WHY THAT IS NOT CHEATING ─────────────
 *
 * Five things the rest of the page supplies: an `S` with a screen on it, a
 * `render()` that routes to Echo, an `icon()`, a nav with a theme-wrap in
 * it, and the column the screen stands in. They are the
 * environment, not the subject — each is the smallest thing that makes the
 * anchor real, and none of them is asserted about.
 *
 * ── WHAT THIS DOES NOT COVER, SAID PLAINLY ───────────────────────────────
 *
 * It is NOT the built app. The scaffold has none of the export's markup and
 * none of the theme tokens, so this suite makes no claim about how Echo
 * Studio LOOKS: no layout assertion, no contrast, no measurement of width at
 * a device frame. Those need a real build and belong to verify-layout, which
 * has 'echo' in its SCREENS for exactly that reason. What is held here is
 * behaviour: that the screen routes, that the tabs and the disease list work
 * through a listener nobody re-attaches, that typing does not move the caret,
 * and that a derived row appears only when the inputs it needs are there.
 * The live picture is here because the screen is, and is held by verify-echoview,
 * on the built app.
 *
 * THE CARET CHECK IS THE REASON THIS SUITE EXISTS. The page's Echo glue
 * repaints .echo-out alone on every keystroke instead of calling render(),
 * and echo-patch.js's header said why: re-rendering the screen rebuilds the
 * input being typed into, so the caret jumps to the end after every digit.
 * That is an argument in a comment, and an argument in a comment is not a
 * check. Typing three characters into one field settles it — if the node is
 * rebuilt after the first, focus is gone and the other two never land.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { cut } = require('./_appcut.js');
const { launch, isEngineNoise } = require('./_engine');
const { onDeath } = require('./_deathnote.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = '';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

const ROOT = path.join(__dirname, '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'echo-ui-'));
process.on('exit', () => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (_) {} });

/* ── the scaffold ─────────────────────────────────────────────────────────
   Each place a piece goes appears here exactly once: before the Durable
   memory banner (the glue), before the theme-wrap (the button) and before the
   .nav rule (the css), which is where they sit in the app. */
const SCAFFOLD = `<!doctype html>
<html><head><meta charset="utf-8"><title>echo fixture</title><style>
.nav{color:#fff;height:var(--navh);display:flex;align-items:center;
  justify-content:space-between}
body{margin:0}
#app{padding:0 16px}   /* the app's column (base.css), which Echo's sliding rows run to the edge of on a phone */
.icon{width:18px;height:18px}   /* as the app sizes them (refinements.css): an svg with no size is 300 px wide */
</style></head><body>
<div id="chrome"></div>
<div id="app"></div>
<script>
var S = { screen: 'echo', hearts: {}, questions: [], examDate: null };
/* What the page has before Echo's own code: the scheduler and the hearts on it, as they ship, and today. The Labs card reads how
   many are due from its kit. */
@@STUDY@@
var kit = { hearts: 0 };
function todayISO(){ return FSRS.todayISO(); }
function save(){}
function fmtInterval(d){ return 'in ' + d + ' days'; }
function icon(n){ return '<svg class="icon" data-icon="' + n + '"></svg>'; }
function buildMemory(){ return '<p>memory</p>'; }
function buildStudy(){ return '<p>study</p>'; }

/* The nav lives in a template literal because it does in the app: the button
   Echo adds interpolates \${icon('zap')}, which is markup only if
   something evaluates it. */
function navHtml(){ return \`
  <nav class="nav"><div class="nav-right">
      <div class="theme-wrap">
        <button class="icon-btn" id="themeBtn">\${icon('palette')}</button>
      </div>
  </div></nav>\`; }

function render(){
  document.getElementById('chrome').innerHTML = navHtml();
  document.getElementById('app').innerHTML =
    S.screen==='echo'?buildEchoScreen()
    :S.screen==='memory'?buildMemory():S.screen==='study'?buildStudy()
    :'<p>other</p>';
  mountEcho();   // as the app's draw does last (src/app/page.js), so the live picture goes where the screen was just drawn
}
/* ══════════════ Durable memory — see src/core/memory.js ══════════════ */
</script>
<script>render();</script>
</body></html>
`;

/* Echo as the page ships it. Until the patch chain was retired this ran
   echo-patch.js over the scaffold; the four things it inserted now live in
   app/, so each is cut out of the file it ships in (tests/_appcut.js: each
   anchor once, src slots filled as the build fills them) and put where the
   patch put it. The router line the patch added is already in the scaffold. */
const OUT = path.join(TMP, 'out.html');
let pieces = null, cutError = '';
try {
  pieces = {
    glue: cut('app/systole.html', '/* ═════════ Echo Studio — see src/core/echo.js, src/ui/echo.js ═════════ */',
      '/* ══════════ Search your notes — see src/core/notesearch.js').replace(/@@SLOT\[asset:(assets\/echo\/[^\]]+)\]@@/g, (_, file) => fs.readFileSync(path.join(ROOT, file)).toString('base64')),
    /* The way in is the Labs card (the bar lost its Echo button); here it is put in the scaffold's bar. The Labs page's
       markup left the shell for src/app/home.js (roadmap E1 step 3), so the card is cut from there. */
    door: cut('src/app/home.js', '      <button class="lab-card lab-echo" data-action="goEcho">',
      '      <button class="lab-card lab-practice" data-action="goPractice">'),
    /* The card names an action (docs/ROADMAP.md, E2), so the page's listener and its table come with it: the real
       src/core/actions.js, filled into its slot, and ACTIONS as the page writes it, installed on the document. */
    actions: cut('app/systole.html', '@@SLOT[src:src/core/actions.js]@@', 'Actions.install(document,ACTIONS);', { inclusive: true }),
    css: fs.readFileSync(path.join(ROOT, 'app', 'css', 'echo.css'), 'utf8'),
    palette: cut('app/css/tokens.css', ':root{\n  /* Core palette */', '  /* Type —') + '}',
  };
} catch (e) { cutError = e.message; }

head('Echo is read from the app that ships');
ok('its glue, its way in, the page\'s listener and its css were each found once', !!pieces, cutError || 'four pieces');
ok('and each is whole: its modules filled in, the button, its action in the page\'s table, the tabs',
   !!pieces && /var EchoUI\b|EchoUI\s*=/.test(pieces.glue) && /function buildEchoScreen\(\)/.test(pieces.glue) &&
   /data-action="goEcho"/.test(pieces.door) && /goEcho:\(\)=>goEcho\(\),/.test(pieces.actions) && /\.echo-tabs\{/.test(pieces.css),
   pieces ? `glue ${pieces.glue.length}, door ${pieces.door.length}, css ${pieces.css.length}` : 'nothing cut');
if (!pieces) { console.log(`\n${passed} passed, ${failed} failed`); process.exit(1); }
const CIRC = fs.readFileSync(path.join(ROOT, 'src', 'core', 'circulation.js'), 'utf8');
fs.writeFileSync(OUT, SCAFFOLD.replace('@@STUDY@@', () => ['fsrs', 'echostudy'].map(f => fs.readFileSync(path.join(ROOT, 'src', 'core', f + '.js'), 'utf8')).join('\n'))
  .replace('/* ══════════════ Durable memory — see src/core/memory.js ══════════════ */', m => CIRC + '\n' + pieces.glue + '\n' + pieces.actions + '\n' + m)
  .replace('      <div class="theme-wrap">', m => pieces.door + m)
  .replace('.nav{color:#fff;height:var(--navh);display:flex;align-items:center;', m => pieces.palette + '\n' + pieces.css + m), 'utf8');

/* The panel is repainted by innerHTML, so node identity is the whole question
   in the caret section. A dataset marker survives a repaint that leaves the
   node alone and dies with one that rebuilds it. */
const MARK = 'echomark';

(async () => {
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1194, height: 834 } });
  const errors = [];
  /* Whatever the page said before this died, printed rather than collected
     and dropped — see tests/_deathnote.js. The patched file is named too:
     this suite's fixture lives in a temp directory that is removed on exit,
     so without it there is nothing left to look at afterwards. */
  onDeath(() => ({ section, checks: passed + failed, errors, fixture: OUT }));
  page.on('pageerror', e => errors.push(String(e.message).slice(0, 120)));
  page.on('console', m => {
    if (m.type() === 'error' && !isEngineNoise(m.text())) errors.push('console: ' + m.text().slice(0, 120));
  });
  await page.goto('file://' + OUT);

  const $ = sel => page.locator(sel);

  head('the patched page runs');
  ok('nothing threw on load', errors.length === 0, errors.slice(0, 2).join(' | ') || 'clean');
  ok('the Echo screen rendered', await $('section.echo-studio').count() === 1,
     `${await $('section.echo-studio').count()} .echo-studio`);
  const MODULES = ['Echo', 'EchoBeats', 'EchoHeart', 'EchoScan', 'EchoSigns', 'EchoLive', 'EchoPath', 'EchoCath', 'EchoTeach', 'EchoSound', 'EchoView', 'EchoUI', 'EchoCathUI', 'EchoTeachUI', 'EchoSoundUI', 'EchoControls', 'EchoScreen'];
  ok('every module reached the page',
     await page.evaluate(names => names.every(n => typeof window[n] === 'object'), MODULES),
     await page.evaluate(names => names.map(n => n + ':' + typeof window[n]).join(' '), MODULES));

  head('the way in');
  ok('the Labs card that leads to Echo is there',
     await page.evaluate(() => !!document.querySelector('.nav [data-action="goEcho"]')),
     await page.evaluate(() => {
       const b = document.querySelector('.nav [data-action="goEcho"]');
       return b ? b.textContent.trim().replace(/\s+/g, ' ') : 'absent';
     }));
  ok('and its glyph was interpolated rather than printed',
     await page.evaluate(() => {
       const b = document.querySelector('.nav [data-action="goEcho"]');
       return !!b && !!b.querySelector('svg') && !/\$\{/.test(b.innerHTML);
     }));
  /* Leave the screen, come back through the button: this is the router edit
     and the nav edit checked together, which is how the fellow meets them. */
  await page.evaluate(() => { S.screen = 'memory'; render(); });
  ok('leaving the screen really leaves it', await $('section.echo-studio').count() === 0,
     `${await $('section.echo-studio').count()} .echo-studio`);
  await page.click('.nav [data-action="goEcho"]');
  ok('and the button brings it back', await $('section.echo-studio').count() === 1,
     await page.evaluate(() => S.screen));

  head('two tabs, delegated from the document');
  /* THE TRANSITION, NOT THE DESTINATION. A first draft asserted only that
     .echo-list was on screen after clicking Reference — and when an injected
     mount-style binding killed the listener, that check passed anyway,
     because the screen had never left Reference to begin with. It was
     reporting "the click worked" on the strength of nothing having happened.
     So each of these requires the state it came FROM as well as the state it
     is in, and the second cannot pass unless the first did. */
  const tabNow = () => page.evaluate(() => {
    const t = document.querySelector('.echo-tab.on');
    return t ? t.getAttribute('data-echo-tab') : null;
  });
  const first = await tabNow();
  ok('Reference is the tab shown first', first === 'reference', String(first));
  await page.click('[data-echo-tab="calculator"]');
  const onCalc = await tabNow();
  ok('clicking Calculator switches to it',
     onCalc === 'calculator' && await $('.echo-calc').count() === 1,
     `${first} → ${onCalc}`);
  await page.click('[data-echo-tab="reference"]');
  const backRef = await tabNow();
  ok('and clicking Reference switches back',
     onCalc === 'calculator' && backRef === 'reference' && await $('.echo-list').count() === 1,
     `${onCalc} → ${backRef}`);
  /* THE POINT OF THE DELEGATION. render() replaced the panel twice by now. A
     listener bound to the tab elements at mount would be gone; one bound to
     the document is not, and nothing re-attached it. */
  const picked = await page.evaluate(() => {
     const b = document.querySelector('[data-echo-disease]');
     return b ? b.getAttribute('data-echo-disease') : null;
  });
  if (picked) await page.click(`[data-echo-disease="${picked}"]`);
  ok('a disease click still lands after two full repaints',
     await page.evaluate(id => {
       const b = document.querySelector(`[data-echo-disease="${id}"]`);
       return !!b && b.classList.contains('on');
     }, picked), String(picked));

  head('typing does not move the caret');
  await page.click('[data-echo-tab="calculator"]');
  /* NULL-SAFE ON PURPOSE. If the calculator tab never opened, these nodes do
     not exist — and an evaluate() that throws here would end the run early,
     so the suite would report fewer checks than it contains. scripts/verify.js
     reads a suite's count off its summary line, so a suite whose size moves
     with its outcome writes a wrong number into the record. That happened
     once today already, by a different route. */
  const marked = await page.evaluate(m => {
    const el = document.querySelector('[data-echo-field="lvotD"]');
    const box = document.querySelector('.echo-fields');
    if (el) { el.dataset[m] = '1'; el.focus(); }
    if (box) box.dataset[m] = '1';
    return !!el && !!box;
  }, MARK);
  if (marked) await page.keyboard.type('2.1');
  const typed = await page.evaluate(m => {
    const el = document.querySelector('[data-echo-field="lvotD"]');
    const box = document.querySelector('.echo-fields');
    const act = document.activeElement;
    return {
      value: el ? el.value : null,
      focusedField: act && act.getAttribute ? act.getAttribute('data-echo-field') : null,
      sameNode: !!act && !!act.dataset && act.dataset[m] === '1',
      fieldsSurvived: !!box && box.dataset[m] === '1',
    };
  }, MARK);
  ok('all three keystrokes landed in the field', typed.value === '2.1', `value "${typed.value}"`);
  ok('the field still has focus', typed.focusedField === 'lvotD', String(typed.focusedField));
  ok('and it is the same element, not one rebuilt under the caret', typed.sameNode,
     typed.sameNode ? 'marker survived' : 'marker gone — the node was replaced');
  ok('the field block was not repainted at all', typed.fieldsSurvived,
     typed.fieldsSurvived ? '.echo-fields untouched' : '.echo-fields was rebuilt');

  head('a row appears only when every input it needs is present');
  /* The VALUE, not the row. A first draft read the whole row's text and
     rejected any em-dash in it — but the row's grade was an em-dash by design
     for stroke volume, which has no severity table, so the check failed on a
     correct row. It was scanning a field the data does not have, which is the
     shape AGENTS.md lists among its disguises. Narrowed to the cell it meant. */
  const svRow = () => page.evaluate(() => {
    const tr = [...document.querySelectorAll('.echo-res')]
      .find(r => /Stroke volume/.test(r.textContent));
    if (!tr) return null;
    const v = tr.querySelector('.echo-value');
    return { row: tr.textContent.replace(/\s+/g, ' ').trim(), value: v ? v.textContent.trim() : null };
  });
  ok('with one of the two inputs there is no stroke-volume row', (await svRow()) === null,
     JSON.stringify(await svRow()));
  ok('and it says so by name rather than silently',
     await page.evaluate(() => /Stroke volume/.test(
       (document.querySelector('.echo-missing') || {}).textContent || '')),
     await page.evaluate(() => ((document.querySelector('.echo-missing summary') || {}).textContent || 'none')));
  if (await $('[data-echo-field="lvotVti"]').count() === 1) {
    await page.click('[data-echo-field="lvotVti"]');
    await page.keyboard.type('22');
  }
  const row = await svRow();
  ok('with both, the row appears', row !== null, row ? row.row : 'still absent');
  ok('and its value cell carries a computed number, not a placeholder',
     !!row && /^\d+(\.\d+)?\s*mL$/.test(row.value || ''), row ? `"${row.value}"` : '-');

  /* Clearing removes the row. NARROWER THAN IT FIRST LOOKED, and the note is
     here because the injection that was supposed to prove it came back green:
     replacing the glue's `delete ECHO.fields[id]` with `= 0` changed nothing
     for this row, because src/core/echo.js refuses lvotVti <= 0 on its own.
     So this holds "the row goes away", which is worth holding, and says
     nothing about WHICH of the two layers made it go away. The check below
     is the one that separates them. */
  await page.evaluate(() => {
    const el = document.querySelector('[data-echo-field="lvotVti"]');
    if (el) { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  ok('clearing a field takes the row away again',
     row !== null && (await svRow()) === null,
     row === null ? 'there was no row to clear' : JSON.stringify(await svRow()));

  /* ABSENT IS NOT ZERO, on the one row where the core cannot cover for the
     glue. RA pressure is a lookup, not arithmetic: raPressure() accepts a
     collapse of 0 as a real measurement, because an IVC that does not
     collapse is a finding rather than a missing number. So a glue that wrote
     0 for an empty field would not blank the row — it would report a dilated
     non-collapsing IVC and 15 mmHg, which is a confident wrong answer on a
     study screen and exactly what this screen is built not to do. */
  const rapRow = () => page.evaluate(() => {
    const tr = [...document.querySelectorAll('.echo-res')]
      .find(r => /RA pressure/.test(r.textContent));
    if (!tr) return null;
    const v = tr.querySelector('.echo-value');
    return v ? v.textContent.trim() : '';
  });
  const enter = async (id, text) => {
    if (await $(`[data-echo-field="${id}"]`).count() !== 1) return false;
    await page.click(`[data-echo-field="${id}"]`);
    await page.keyboard.type(text);
    return true;
  };
  await enter('ivcD', '2.5');
  await enter('ivcCollapse', '60');
  const rapBefore = await rapRow();
  ok('a collapsing IVC gives an RA pressure', rapBefore !== null, String(rapBefore));
  await page.evaluate(() => {
    const el = document.querySelector('[data-echo-field="ivcCollapse"]');
    if (el) { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  /* Requires the row to have BEEN there: "it is gone" is not evidence of
     anything when nothing was ever computed. Same vacuity the tab checks
     above had, found the same way — by injecting a defect and watching this
     stay green while its own precondition went red. */
  const rapAfter = await rapRow();
  ok('and clearing the collapse reports it missing, not as a non-collapsing IVC',
     rapBefore !== null && rapAfter === null,
     rapBefore === null ? 'there was no RA pressure to clear'
       : rapAfter === null ? 'row gone' : `still says ${rapAfter}`);
  ok('nothing on the panel reads NaN',
     await page.evaluate(() => {
       const p = document.querySelector('.echo-panel');
       return !!p && !/NaN/.test(p.textContent);
     }));
  ok('and no error was raised by any of it', errors.length === 0,
     errors.slice(0, 2).join(' | ') || 'clean');

  head('keyboard navigation and small-screen layout');
  await page.click('[data-echo-tab="reference"]');
  await page.focus('[data-echo-tab="reference"]');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');                        // over the Simulator, to the third of them
  ok('arrow navigation moves focus without activating a tab', await page.evaluate(() =>
    document.activeElement.getAttribute('data-echo-tab') === 'calculator' &&
    document.querySelector('[aria-selected="true"]').getAttribute('data-echo-tab') === 'reference'));
  await page.keyboard.press('Enter');
  ok('Enter activates the focused tab and preserves focus with linked panel semantics', await page.evaluate(() => {
    const t = document.activeElement, p = document.querySelector('.echo-panel');
    return t.getAttribute('data-echo-tab') === 'calculator' && t.getAttribute('aria-selected') === 'true' &&
      p.id === t.getAttribute('aria-controls') && p.getAttribute('aria-labelledby') === t.id;
  }));
  await page.setViewportSize({width: 375, height: 812});
  /* How far past the edge the page reaches, and what does, by name, so that a failure on another machine says where to look.
     The rows of names slide in a box of their own, so what is in them is not asked. */
  const past = () => page.evaluate(() => ({ by: document.documentElement.scrollWidth - innerWidth,
    who: [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 0.5 && !e.closest('.echo-list,.echo-views')).slice(0, 4).map(e => e.tagName.toLowerCase() + '.' + (e.getAttribute('class') || '')) }));
  const calcFits = await past();
  ok('grouped calculator fits a phone viewport', await $('.echo-group').count() === 4 && calcFits.by <= 0, JSON.stringify(calcFits));
  await page.click('[data-echo-tab="visual"]');
  ok('the visual guide has the live picture, named for a reader who does not see it, and a branched study flow',
    await $('.echo-screen canvas[role="img"][aria-label]').count() === 1 &&
    await $('.echo-flow>li').count() === 5 && await $('.echo-flow-branches').count() === 2);
  for (const image of await $('.echo-teaching-image').all()) {
    await image.scrollIntoViewIfNeeded();
    await image.evaluate(i => i.decode().catch(() => null));
  }
  ok('both attributed teaching images decode from the embedded public assets', await page.evaluate(() => {
    const images = Array.from(document.querySelectorAll('.echo-teaching-image'));
    return images.length === 2 && images.every(i => i.naturalWidth > 100) &&
      document.querySelector('.echo-image-grid').textContent.includes('Kjetil Lenes') &&
      !!document.querySelector('a[href="https://creativecommons.org/licenses/by/2.5/"]');
  }));
  const guideFits = await past();
  ok('the visual guide fits a phone viewport', await $('.echo-visual').count() === 1 && guideFits.by <= 0, JSON.stringify(guideFits));

  head('cath lab and teaching');
  await page.setViewportSize({ width: 1194, height: 834 });
  await page.click('[data-echo-tab="cath"]');
  ok('Cath lab opens from its control', await page.evaluate(() => {
    const t = document.querySelector('[data-echo-tab="cath"]');
    return t && t.getAttribute('aria-pressed') === 'true' && !!document.querySelector('.echo-cath');
  }));
  await page.waitForFunction(() => {
    const td = document.querySelector('.echo-cath-read td');
    return td && /\d/.test(td.textContent);
  }, null, { timeout: 20000 });
  ok('the cath lab writes a numeric heart rate from the solve', await page.evaluate(() => {
    const row = Array.from(document.querySelectorAll('.echo-cath-read tr')).find(r => /Heart rate/.test(r.textContent));
    return !!(row && /\d/.test(row.textContent));
  }));
  ok('the readings name left atrial mean and do not name a PCWP row', await page.evaluate(() => {
    const text = document.querySelector('.echo-cath-read').textContent;
    return /Left atrial mean/.test(text) && !/PCWP/.test(text);
  }));
  await page.click('[data-echo-path="ar"]');
  await page.waitForFunction(() => {
    const on = document.querySelector('[data-echo-path="ar"]');
    const row = Array.from(document.querySelectorAll('.echo-cath-read tr')).find(r => /Aorta/.test(r.textContent));
    return on && on.getAttribute('aria-pressed') === 'true' && row && /\d/.test(row.textContent);
  }, null, { timeout: 20000 });
  ok('choosing aortic regurgitation solves that heart on the catheter', await page.evaluate(() => {
    const on = document.querySelector('[data-echo-path="ar"]');
    return on && on.getAttribute('aria-pressed') === 'true' && !/does not yet draw/.test(document.querySelector('.echo-cath').textContent);
  }));
  await page.click('[data-echo-tab="teach"]');
  await page.waitForFunction(() => document.querySelector('.echo-teach-lines li'), null, { timeout: 20000 });
  ok('Teach shows an offline explanation and says nothing is sent to Apex', await page.evaluate(() => {
    const text = document.querySelector('.echo-teach').textContent;
    return document.querySelectorAll('.echo-teach-lines li').length >= 2 && /Nothing here is a diagnosis/.test(text) && /not sent to Apex|Nothing here is a diagnosis, and nothing is sent to Apex/.test(text);
  }));
  const vivaAsk = await page.evaluate(() => {
    const q = EchoTeach.viva(EchoTeach.snapshot(ECHO.pathCase || ECHO.disease || 'normal', EchoUI.physioOf(ECHO)));
    return q;
  });
  await page.fill('[data-echo-viva]', String(vivaAsk.value));
  await page.click('[data-echo-viva-check]');
  ok('the viva accepts the model reading', await page.evaluate(() => /matches the model/.test(document.querySelector('.echo-viva-said').textContent)), vivaAsk && vivaAsk.ask);
  await page.fill('[data-echo-viva]', String(vivaAsk.value + 25));
  await page.click('[data-echo-viva-check]');
  ok('the viva refuses a distant answer and names the model reading', await page.evaluate(v => document.querySelector('.echo-viva-said').textContent.indexOf(String(v)) >= 0, vivaAsk.value));
  await page.setViewportSize({ width: 375, height: 812 });
  const teachFits = await past();
  ok('the teaching tab fits a phone viewport', teachFits.by <= 0, JSON.stringify(teachFits));

  head('sounds stop when the page hides or the heart changes');
  await page.setViewportSize({ width: 1194, height: 834 });
  await page.click('[data-echo-tab="reference"]');
  await page.waitForFunction(() => document.querySelector('[data-echo-listen]'), null, { timeout: 10000 });
  await page.evaluate(() => {
    window.__echoStops = 0;
    const proto = AudioBufferSourceNode.prototype, stop = proto.stop;
    proto.stop = function () { window.__echoStops++; return stop.apply(this, arguments); };
    window.__echoSuspends = 0;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && AC.prototype.suspend) {
      const suspend = AC.prototype.suspend;
      AC.prototype.suspend = function () { window.__echoSuspends++; return suspend.apply(this, arguments); };
    }
  });
  await page.click('[data-echo-listen]');
  ok('Listen starts the heart sounds', await page.evaluate(() => document.querySelector('[data-echo-listen]').getAttribute('aria-pressed') === 'true'));
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  ok('hiding the page stops the sound source', await page.evaluate(() => window.__echoStops > 0), String(await page.evaluate(() => window.__echoStops)));
  ok('hiding the page suspends the audio context', await page.evaluate(() => window.__echoSuspends > 0), String(await page.evaluate(() => window.__echoSuspends)));
  ok('and the Listen key says Listen again', await page.evaluate(() => {
    const b = document.querySelector('[data-echo-listen]');
    return b && b.getAttribute('aria-pressed') === 'false' && b.textContent === 'Listen';
  }));
  await page.evaluate(() => {
    delete document.hidden;
    delete document.visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
    window.__echoStops = 0;
  });
  await page.click('[data-echo-listen]');
  await page.click('[data-echo-disease="as"]');
  await page.waitForFunction(() => {
    const on = document.querySelector('[data-echo-disease="as"]');
    return on && on.getAttribute('aria-current') === 'true';
  }, null, { timeout: 10000 });
  ok('choosing another heart stops the sound source', await page.evaluate(() => window.__echoStops > 0), String(await page.evaluate(() => window.__echoStops)));
  if (process.env.SYSTOLE_ECHO_SCREENSHOT) await page.screenshot({path: process.env.SYSTOLE_ECHO_SCREENSHOT, fullPage: true});
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
