#!/usr/bin/env node
'use strict';
/*
 * Glass: every promise the glass rules make, in a real browser.
 *
 *   node tests/verify-glass.js
 *
 * No build is needed, on purpose: the rules and the script are cut out of
 * app/css/systole.css and app/systole.html and put into a page that carries
 * the same class names, which is opened in the engine the other suites use.
 * The page is built from what tools/button-census.js found in the owner's
 * build: the same class names, the same --card token, a ::before already on
 * .opt, a fixed .ai-fab, answer states painted with colours other than --card.
 *
 * So what this proves is that the rules behave as designed ON THOSE NAMES:
 * neutral controls turn to see-through copies of the theme's card, but for
 * buttons, which are solid and flat (design review, December 2026), colours
 * that mean something are left alone, High contrast stays solid, the light
 * moves and stops moving under reduced motion. Whether the real screens look
 * right is a matter for the owner's eyes and for the census re-run on a build.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { launch } = require('./_engine.js');
const { onDeath, watch } = require('./_deathnote.js');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
let section = 'start';
const head = t => { section = t; console.log('\n── ' + t + ' ──'); };

const FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><style>
:root{--card:#FFFFFF;--bg:#EDF0F6;--navh:56px;--green-bg:#ECFDF5;--red-bg:#FFF1F1}
html[data-theme="dark"]{--card:#111E35;--bg:#0A1628}
html[data-theme="dark"][data-palette="contrast"]{--card:#121212;--bg:#000000}
body{background:var(--bg);font:16px sans-serif;padding:20px}
.btn{background:var(--card);border:1px solid #ccc;border-radius:12px;padding:10px 16px;transition:all .2s}
.btn-next{background:#0F1E3D;color:#fff;border:0}
.btn.danger{background:var(--red-bg);color:#DC2626}
.opt{display:block;position:relative;overflow:hidden;background:var(--card);border-radius:16px;margin:6px 0;padding:14px;
  transition:transform .2s,box-shadow .2s,border-color .2s,background .2s}
.opt::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:#0284C7}
.opt.correct{background:var(--green-bg)} .opt.wrong{background:var(--red-bg)}
.chip{background:var(--card);border-radius:99px;padding:4px 10px;transition:transform .2s,border-color .2s}
.chip.hot{color:#0284C7;border:1px solid #0284C7}
.ch-tile,.feed-card{position:relative;overflow:hidden;background:var(--card);border-radius:16px;padding:20px}
.door{background:rgba(255,255,255,.74);border-radius:16px;padding:16px}
.ai-fab{position:fixed;right:16px;bottom:16px;width:50px;height:50px;border-radius:25px;border:0;
  background-image:linear-gradient(135deg,#2C4A82,#0284C7)}
.icon-btn{background:rgba(255,255,255,.12);border-radius:10px}
.nav{color:#fff;height:var(--navh);display:flex;align-items:center;
  justify-content:space-between;background:#0F1E3D}
</style></head><body>
<nav class="nav"><span>Systole</span><button class="icon-btn" id="icon">i</button></nav>
<button class="btn" id="btn">Plain</button>
<button class="btn btn-next" id="next">Next</button>
<button class="btn danger" id="danger">Reset</button>
<button class="opt" id="opt">A</button><button class="opt correct" id="ok">B</button><button class="opt wrong" id="bad">C</button>
<button class="chip" id="chip">chip</button><button class="chip hot" id="hot">hot</button>
<button class="ch-tile" id="tile">tile</button><button class="door" id="door">door</button>
<button class="ai-fab" id="fab"></button>
<script>
/* ══════════════ Durable memory — see src/core/memory.js ══════════════ */
var S = {};
</script></body></html>`;

(async () => {
  head('the glass is read from the app that ships');
  /* Until the patch chain was retired this ran glass-patch.js over the
     fixture. The glass now takes its tokens from app/css/tokens.css, its
     control rules from app/css/nav.css, and its --card-glass calculation
     from app/systole.html. Cut each piece from the source the app ships. */
  const once = (src, a, where) => {
    const n = src.split(a).length - 1;
    if (n !== 1) throw new Error(`${where}: expected the anchor once, found ${n}: ${a.slice(0, 50)}`);
    return src.indexOf(a);
  };
  const APP_CSS = require('./_appcut.js').stylesheet();
  const APP_HTML = fs.readFileSync(path.join(__dirname, '..', 'app', 'systole.html'), 'utf8');
  const NAV = '.nav{color:#fff;height:var(--navh);display:flex;align-items:center;';        /* the fixture's own rule */
  const APP_NAV = '.nav{color:var(--ink-on-dark);height:var(--navh);display:flex;align-items:center;'; /* the shipped one */
  const MEMORY = '/* ══════════════ Durable memory — see src/core/memory.js ══════════════ */';
  const BANNER = '/* ── glass — why, in app/systole.html "Glass" ── */';
  const cssFrom = once(APP_CSS, BANNER, 'the stylesheet') + BANNER.length;
  const glassTokens = '/* Navigation glass */';
  const nextTokens = '/* Explicit Daylight and Midnight */';
  const tokenFrom = once(APP_CSS, glassTokens, 'the stylesheet') + glassTokens.length;
  const tokens = APP_CSS.slice(tokenFrom, once(APP_CSS, nextTokens, 'the stylesheet'));
  const css = tokens + APP_CSS.slice(cssFrom, once(APP_CSS, APP_NAV, 'the stylesheet'));
  const jsFrom = once(APP_HTML, '/* ══════════════ Glass ══════════════', 'app/systole.html');
  /* Since E1 part 7g the colour is src/app/page.js's Page.glassSync, and the page's block runs it through GLASS_ENV: the
     module goes in front of the block, as its slot stands above it in the app. */
  const block = APP_HTML.slice(jsFrom, APP_HTML.indexOf(MEMORY, jsFrom));
  const js = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'page.js'), 'utf8') + '\n' + block;
  /* What the content checks read: the same text with its comments blanked. The slices above cut at comments, so they are
     taken from the raw text, and the fixture takes the raw text too; a check that a rule is, or is not, in the CSS or the
     script reads these, so a comment quoting ":is()" is not the rule and a comment naming one is not it either
     (REVIEW-2026-12-14 finding 15). */
  const { blankComments } = require('./_source.js');
  const tokensCode = blankComments(tokens), cssCode = blankComments(css), blockCode = blankComments(block), jsCode = blankComments(js);
  ok('the tokens, rules and script were found, and are whole', /--gl-shine:/.test(tokensCode) && css.length > 2000 && /backdrop-filter/.test(cssCode) &&
     block.length > 300 && /--card-glass/.test(jsCode) && /Page\.glassSync\(GLASS_ENV\)/.test(blockCode) && /\}\)\(\);\s*$/.test(blockCode), `css ${css.length}, script ${js.length} characters`);
  /* Functions, not strings, as the replacement: a "$'" in the css would
     otherwise be read as a replacement pattern. */
  const out = FIXTURE.replace(NAV, () => css + NAV).replace(MEMORY, () => js + MEMORY);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glass-'));
  const OUT = path.join(dir, 'out.html');
  fs.writeFileSync(OUT, out);
  ok('and the fixture took them where the app has them', out !== FIXTURE && out.includes(css) && out.includes(js));

  head('nothing the iPad\'s Safari 13.4 cannot parse, and nothing outside High contrast\'s reach');
  ok('no :is(), no inset shorthand, no color-mix()', !!css && !/:is\(|[;{\s]inset:|color-mix\(/.test(cssCode));
  const blurs = (cssCode.match(/(^|[^-])backdrop-filter:/g) || []).length, wk = (cssCode.match(/-webkit-backdrop-filter:/g) || []).length;
  ok('every backdrop blur carries its -webkit- twin', blurs > 0 && blurs === wk, `${blurs} blur, ${wk} -webkit-`);
  const selectors = cssCode.replace(/@keyframes[^{]*\{[^{}]*\{[^}]*\}[^{}]*\{[^}]*\}\s*\}/g, '')
    .replace(/@media[^{]*\{/g, '').split('}').map(r => r.split('{')[0]).join(',').split(',')
    .map(s => s.trim()).filter(s => s && !/^(:root|html\[data-theme="dark"\]|html:not\(\[data-theme\]\))$/.test(s));
  const loose = selectors.filter(s => !s.startsWith('html:not([data-palette="contrast"]) '));
  ok('every control rule is scoped out of High contrast', selectors.length > 20 && loose.length === 0, loose.slice(0, 3).join(' | ') || `${selectors.length} selectors`);

  const browser = await launch();
  const errors = [], events = [];
  onDeath(() => ({ section, checks: passed + failed, errors, events: events.length ? events.join(', ') : 'none' }));
  const page = watch(await (await browser.newContext({ viewport: { width: 900, height: 900 } })).newPage(), events, 'main');
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + OUT);
  const style = (id, pseudo, props) => page.evaluate(([id, pseudo, props]) => {
    const cs = getComputedStyle(document.getElementById(id), pseudo || null);
    return Object.fromEntries(props.map(p => [p, cs.getPropertyValue(p)]));
  }, [id, pseudo, props]);
  /* The controls transition their background (the app's .btn transitions
     all), so a theme change FADES the glass in. Reading a colour before the
     fade has finished reads a colour on its way; so every reading waits for
     the page's finite animations and transitions to finish first. */
  const settle = () => page.evaluate(() => Promise.all(document.getAnimations()
    .filter(a => a.effect && a.effect.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))));
  const bg = async id => { await settle(); return (await style(id, null, ['background-color']))['background-color']; };
  const theme = (t, p) => page.evaluate(([t, p]) => {
    const h = document.documentElement;
    if (t) h.setAttribute('data-theme', t); else h.removeAttribute('data-theme');
    if (p) h.setAttribute('data-palette', p); else h.removeAttribute('data-palette');
  }, [t, p]).then(settle);

  head('neutral controls turn to glass; colours that mean something do not');
  ok('a plain button is the theme\'s own card, solid', await bg('btn') === 'rgb(255, 255, 255)', await bg('btn'));
  ok('an unanswered option is that card, see-through', await bg('opt') === 'rgba(255, 255, 255, 0.62)', await bg('opt'));
  ok('the right answer keeps its green, exactly', await bg('ok') === 'rgb(236, 253, 245)', await bg('ok'));
  ok('the wrong answer keeps its red, exactly', await bg('bad') === 'rgb(255, 241, 241)', await bg('bad'));
  ok('a destructive button keeps its red, exactly', await bg('danger') === 'rgb(255, 241, 241)', await bg('danger'));
  ok('the primary stays filled', await bg('next') === 'rgb(15, 30, 61)', await bg('next'));
  const blurOf = async id => { await settle(); const s = await style(id, null, ['backdrop-filter', '-webkit-backdrop-filter']); return s['backdrop-filter'] || s['-webkit-backdrop-filter']; };
  ok('options are frosted, and buttons are not', /blur\(14px\)/.test(await blurOf('opt')) && (await blurOf('btn')) === 'none', (await blurOf('opt')) + ' · ' + await blurOf('btn'));
  ok('chips are glass without a blur — two thousand of them share the notes screen', await bg('chip') === 'rgba(255, 255, 255, 0.62)' && (await blurOf('chip')) === 'none',
     `${await bg('chip')}, blur ${await blurOf('chip')}`);

  head('lit from within, under the label');
  const pane = await style('chip', '::after', ['content', 'position', 'z-index', 'pointer-events']);
  const host = await style('chip', null, ['position', 'isolation']);
  ok('a pane is drawn in ::after, beneath the label and above the colour', pane.content === '""' && pane.position === 'absolute' && pane['z-index'] === '-1' &&
     pane['pointer-events'] === 'none' && host.isolation === 'isolate' && host.position === 'relative', JSON.stringify({ ...pane, ...host }));
  const optBefore = await style('opt', '::before', ['content', 'width']), optAfter = await style('opt', '::after', ['content']);
  ok('on an option it takes ::after and leaves the ::before already there', optBefore.content === '""' && optBefore.width === '4px' && optAfter.content === '""');
  ok('the right answer is lit too — glossy green, not glass', (await style('ok', '::after', ['content'])).content === '""');
  const flat = await Promise.all(['btn', 'next', 'danger'].map(async id => [(await style(id, '::after', ['content'])).content, (await style(id, null, ['background-image', 'box-shadow']))]));
  ok('a button is flat, whatever kind it is: no pane, no light in it and no lift', flat.every(([c, s]) => c === 'none' && s['background-image'] === 'none' && s['box-shadow'] === 'none'), JSON.stringify(flat));
  const fab = await style('fab', null, ['position']), icon = await style('icon', null, ['position']), iconAfter = await style('icon', '::after', ['content']);
  ok('the Apex button stays fixed; the nav icons keep their place and get no pane', fab.position === 'fixed' && icon.position === 'static' && iconAfter.content === 'none',
     `fab ${fab.position}, icon ${icon.position}, icon::after ${iconAfter.content}`);

  head('the theme is followed, whatever it is');
  /* Midnight's card (base.css), the dark theme kept with D6; it was Cath Lab's amber-brown until that theme retired. */
  await theme('dark', null);
  ok('Midnight: the glass is Midnight\'s card, see-through', await bg('chip') === 'rgba(17, 30, 53, 0.62)', await bg('chip'));
  ok('and the light is dimmed for a dark ground', /rgba\(255, 255, 255, 0\.16\)/.test((await style('chip', '::after', ['box-shadow']))['box-shadow']));
  await theme('dark', 'contrast');
  ok('High contrast: solid, as it was', await bg('opt') === 'rgb(18, 18, 18)', await bg('opt'));
  ok('with no pane and no blur', (await style('opt', '::after', ['content'])).content === 'none' && (await blurOf('opt')) === 'none');
  await theme(null, null);
  ok('and back to the default, glass again', await bg('opt') === 'rgba(255, 255, 255, 0.62)', await bg('opt'));
  await page.emulateMedia({ colorScheme: 'dark' });
  ok('"auto" on a dark system gets the dim light too', /rgba\(255, 255, 255, 0\.16\)/.test((await style('chip', '::after', ['box-shadow']))['box-shadow']));
  await page.emulateMedia({ colorScheme: 'light' });

  head('a light that moves');
  const sweepTo = async (id, act) => {
    const done = page.evaluate(id => new Promise(res => {
      const el = document.getElementById(id);
      const t = setTimeout(() => res('no transition ended'), 3000);
      el.addEventListener('transitionend', e => { if (e.pseudoElement === '::after' && /^background-position/.test(e.propertyName)) { clearTimeout(t); res('ended'); } });
    }), id);
    await act();
    const how = await done;
    return { how, at: (await style(id, '::after', ['background-position']))['background-position'] };
  };
  await page.mouse.move(890, 890);
  const hover = await sweepTo('chip', () => page.hover('#chip'));
  ok('the pointer arriving sends a band of light across', hover.how === 'ended' && /^-30%/.test(hover.at), JSON.stringify(hover));
  await page.mouse.move(890, 890);
  ok('the glance: doors and tiles catch the light once as they appear; a chip does not',
     (await style('tile', '::after', ['animation-name']))['animation-name'] === 'glGlance' && (await style('door', '::after', ['animation-name']))['animation-name'] === 'glGlance' &&
     (await style('chip', '::after', ['animation-name']))['animation-name'] === 'none');
  const box = await page.locator('#chip').boundingBox();
  const pressed = page.evaluate(() => new Promise(res => {
    const el = document.getElementById('chip'), t = setTimeout(() => res('none'), 3000);
    el.addEventListener('transitionend', e => { if (e.propertyName === 'transform' && !e.pseudoElement) { clearTimeout(t); res(getComputedStyle(el).transform); } });
  }));
  await page.mouse.move(box.x + 5, box.y + 5); await page.mouse.down();
  const t = await pressed; await page.mouse.up();
  ok('a press sinks a chip a little', /^matrix\(0\.97, 0, 0, 0\.97/.test(t), t);

  head('reduced motion: nothing moves');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const still = await style('chip', '::after', ['transition-duration']);
  ok('no glide', /^0s/.test(still['transition-duration']), still['transition-duration']);
  ok('no glance', (await style('door', '::after', ['animation-name']))['animation-name'] === 'none');
  const b2 = await page.locator('#btn').boundingBox();
  await page.mouse.move(b2.x + 5, b2.y + 5); await page.mouse.down();
  const t2 = (await style('btn', null, ['transform'])).transform; await page.mouse.up();
  ok('no press', t2 === 'none', t2);
  ok('and the page threw nothing throughout', errors.length === 0, errors.join('; ') || 'none');

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
