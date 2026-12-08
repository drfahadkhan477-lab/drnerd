#!/usr/bin/env node
/**
 * The pearl's card, fitted: src/ui/pearlfit.js, over a card laid out here (roadmap E1).
 *
 *   node tests/verify-pearlfit-pure.js
 *
 * The layout is a model, not a browser: the steps are a height times the text's scale (less when dense), and the column is
 * the card's height less the figure's share while the figure is beside it. Over that model the rules are held. Only where
 * the grid sets the card's height (700 px and wider) is anything scaled. A short pearl grows its text to the most that
 * fits; a long one shrinks it to the largest that fits, never past the floor, 4 px short of the edge; a figure first gives
 * way, two fifths of the card and then less, then folds to a thumbnail, then the text goes dense, then Show all. Every
 * measure starts from the same card. The prose's foot is where its column ends. Show all appears only when the steps run
 * past the column, says Show less when open, and the fade is shown while there is more below. A pearl Home chose that is
 * cut even so is passed over for the next, twelve at most. Show all opens and closes, and closing goes back to the top.
 * The card is measured again when it or its column changes size, when an entrance ends, and when the fonts arrive: on the
 * next frame, once however many ask. And the page keeps all five names as one line each, beside an env with every part the module asks for.
 * tests/verify-pearl.js fits real pearls in a browser.
 */
'use strict';
process.on('uncaughtException', e => { console.log('  FAIL  the suite threw  → ' + e.stack); process.exit(1); });
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..');
const MOD = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'pearlfit.js'), 'utf8');

function classes(init = []) {
  const s = new Set(init);
  return { set: s, add: (...c) => c.forEach(x => s.add(x)), remove: (...c) => c.forEach(x => s.delete(x)), contains: c => s.has(c),
    toggle: (c, on) => { const v = on === undefined ? !s.has(c) : !!on; v ? s.add(c) : s.delete(c); return v; } };
}
/* A card H tall whose steps are T tall at scale 1, with or without a figure, at a width wide or not. */
function world(over = {}) {
  const H = over.H || 400, T = over.T || 300;
  const props = {};
  const card = { classList: classes(over.fig ? ['has-fig'] : []), dataset: {}, clientHeight: H, scrolled: 0,
    style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: k => { delete props[k]; } },
    querySelector: s => s === '.pearl-main' ? { offsetTop: 20, offsetHeight: over.mainH || 280 } : null,
    closest: s => s === '.home-wrap' ? home : null, getBoundingClientRect: () => ({ top: over.above ? -50 : 10 }),
    scrollIntoView: o => { card.scrolled++; card.scrollOpts = o; } };
  const home = { classList: classes() };
  const steps = {};
  const wrap = { hidden: !!over.hidden, scrollTop: over.scrollTop || 0, firstElementChild: over.noSteps ? null : steps };
  const share = () => card.classList.contains('has-fig') && !card.classList.contains('pearl-nofig') && !card.classList.contains('pearl-figthumb') ? +(props['--pf'] || 40) : 0;
  Object.defineProperty(steps, 'offsetHeight', { get: () => T * +(props['--pz'] || 1) * (card.classList.contains('pearl-dense') ? 0.8 : 1) });
  Object.defineProperty(wrap, 'clientHeight', { get: () => Math.round((H - 20) * (1 - share() / 100)) });
  Object.defineProperty(wrap, 'scrollHeight', { get: () => Math.max(wrap.clientHeight, steps.offsetHeight || 0) });
  const fig = over.fig ? { scrollHeight: over.figTall ? 200 : 100, clientHeight: 100 } : null;
  const btn = over.noBtn ? null : { hidden: false, offsetHeight: 30, attrs: {}, lastElementChild: { textContent: '' }, setAttribute(k, v) { this.attrs[k] = v; } };
  const frames = [], observers = [], calls = [];
  const fonts = { thens: [], ready: { then: (f) => fonts.thens.push(f) } };
  const ids = over.noCard ? {} : { pearlBody: wrap, pearlCard: card, pearlFig: fig, pearlMore: btn };
  const ctx = {
    document: { getElementById: id => ids[id] || null, fonts },
    window: { ResizeObserver: true },
    matchMedia: q => ({ matches: /min-width:700px/.test(q) && over.wide !== false }),
    getComputedStyle: () => ({ marginTop: '6px' }),
    requestAnimationFrame: f => { frames.push(f); return frames.length; },
    ResizeObserver: class { constructor(f) { this.f = f; this.seen = []; this.off = false; observers.push(this); } observe(x) { this.seen.push(x); } disconnect() { this.off = true; } },
    String, parseFloat, Math,
  };
  vm.createContext(ctx);
  vm.runInContext(MOD, ctx);
  let skips = over.skips || 0;
  const cur = over.current === undefined ? { id: 'p1' } : over.current;
  const env = { pearlCurrent: () => cur, pearlPicked: () => over.picked === undefined ? cur : over.picked,
    skips: () => skips, setSkips: v => { skips = v; }, pearlNext: a => calls.push('next ' + a) };
  const P = ctx.window.PearlFit || ctx.PearlFit;
  return { ctx, env, P, card, home, wrap, steps, fig, btn, frames, observers, calls, fonts, props, H, T, skips: () => skips,
    fit: () => P.pearlFit(env), scale: () => P.pearlScale(card, wrap, env), run: () => { const f = frames.shift(); if (f) f(); return !!f; } };
}
const fits = w => w.steps.offsetHeight <= w.wrap.clientHeight - 4;
const z = w => +(w.props['--pz'] || 1);

head('the text\'s scale');
{
  const narrow = world({ wide: false }); narrow.props['--pz'] = '1.3'; narrow.scale();
  const all = world(); all.card.classList.add('pearl-all'); all.props['--pz'] = '1.3'; all.scale();
  const hid = world({ hidden: true }); hid.props['--pz'] = '1.3'; hid.scale();
  ok('only where the grid sets the card\'s height: narrow, open, hidden, the scale is the page\'s own', !('--pz' in narrow.props) && !('--pz' in all.props) && !('--pz' in hid.props));
  const short = world({ T: 100 }); short.scale();
  ok('a short pearl grows to the most there is, 1.6', z(short) === 1.6 && fits(short));
  const mid = world({ T: 330 }); mid.scale();
  ok('a longer one to the largest that fits, 4 px short of the edge', fits(mid) && z(mid) > 1 && (() => { mid.props['--pz'] = String(z(mid) + 0.01); return !fits(mid); })(), String(z(mid)));
  const long = world({ T: 420 }); long.scale();
  ok('one that needs it shrinks, to no less than 0.84, and to the largest that fits', fits(long) && z(long) < 1 && z(long) >= 0.84 && (() => { long.props['--pz'] = String(z(long) + 0.01); return !fits(long); })(), String(z(long)));
  const dense = world({ T: 520 }); dense.scale();
  ok('past the floor, the text goes dense before anything is cut', dense.card.classList.contains('pearl-dense') && fits(dense), String(z(dense)));
  const over = world({ T: 900 }); over.scale();
  ok('and a pearl that fits at nothing keeps the floor, dense', over.card.classList.contains('pearl-dense') && z(over) === 0.84 && !fits(over));
}

head('a figure gives way first');
{
  const w = world({ fig: true, T: 200 }); w.scale();
  ok('two fifths and more of the card while the text fits beside it', +w.props['--pf'] === 44 && fits(w) && !w.card.classList.contains('pearl-figthumb'), w.props['--pf']);
  const less = world({ fig: true, T: 260 }); less.scale();
  ok('then less of it, the largest share the text still fits beside', +less.props['--pf'] === 28 && fits(less), less.props['--pf']);
  const big = world({ fig: true, T: 150 }); big.scale();
  ok('with a figure, the text grows to no more than 1.12', z(big) === 1.12 && +big.props['--pf'] === 44, String(z(big)));
  const thumb = world({ fig: true, T: 360 }); thumb.scale();
  ok('then it folds to a thumbnail, and the text has the column', thumb.card.classList.contains('pearl-figthumb') && !('--pf' in thumb.props) && fits(thumb), String(z(thumb)));
}

head('fitting the card');
{
  const w = world({ fig: true, T: 200, mainH: 300 }); w.card.classList.add('pearl-figthumb', 'pearl-dense'); w.props['--pz'] = '0.9'; w.props['--pf'] = '24';
  w.card.dataset.pearlFitId = 'p1'; w.fit();
  ok('the prose\'s foot is where its column ends', w.props['--pc-foot'] === String(400 - 20 - 300) + 'px');
  ok('every measure starts from the same card: the thumbnail and the scale are let go first', !w.card.classList.contains('pearl-figthumb') && +w.props['--pf'] === 44);
  ok('the same pearl keeps going dense, a new one starts from not', w.card.classList.contains('pearl-dense') && (() => { const n = world({ T: 200 }); n.card.classList.add('pearl-dense'); n.card.dataset.pearlFitId = 'old'; n.fit(); return !n.card.classList.contains('pearl-dense') && n.card.dataset.pearlFitId === 'p1'; })());
  const tall = world({ fig: true, figTall: true, T: 100 }); tall.fit();
  ok('a figure whose caption would be cut is a thumbnail from the start', tall.card.classList.contains('pearl-figthumb'));
  const fine = world({ T: 200 }); fine.fit();
  ok('a pearl that fits: no Show all, no fade, and Home is content with it', fine.btn.hidden === true && !fine.card.classList.contains('pearl-more') && fine.skips() === 0 && fine.frames.length === 0);
  const cut = world({ T: 900, wide: false }); cut.fit();
  ok('one that runs past its column: Show all, and the fade', cut.btn.hidden === false && cut.btn.lastElementChild.textContent === 'Show all' && cut.btn.attrs['aria-expanded'] === 'false' && cut.card.classList.contains('pearl-more'));
  const end = world({ T: 900, wide: false, scrollTop: 10000 }); end.fit();
  ok('scrolled to its end, no fade', !end.card.classList.contains('pearl-more') && end.btn.hidden === false);
  const open = world({ T: 900 }); open.card.classList.add('pearl-all'); open.fit();
  ok('open, it says Show less', open.btn.hidden === false && open.btn.lastElementChild.textContent === 'Show less' && open.btn.attrs['aria-expanded'] === 'true' && !open.card.classList.contains('pearl-more'));
  const hid = world({ T: 900, hidden: true }); hid.card.classList.add('pearl-all'); hid.fit();
  ok('a hidden statement has no Show all, even open', hid.btn.hidden === true);
  const room = world({ T: 400, wide: false }); room.fit();
  ok('measured as if the button were not there: one a little past its column still gets Show all', room.btn.hidden === false, `${room.steps.offsetHeight} in ${room.wrap.clientHeight}`);
}

head('a pearl Home chose that is cut');
{
  const w = world({ T: 900 }); w.fit();
  ok('is passed over for the next, on the next frame', w.skips() === 1 && w.calls.length === 0 && (w.run(), w.calls[0] === 'next true'));
  const many = world({ T: 900, skips: 12 }); many.fit();
  ok('twelve at most', many.skips() === 12 && many.frames.length === 0);
  const own = world({ T: 900, picked: { id: 'other' } }); own.fit();
  ok('not one the fellow picked themselves', own.skips() === 0 && own.frames.length === 0);
  const narrow = world({ T: 900, wide: false }); narrow.fit();
  ok('nor on a narrow screen, where it scrolls', narrow.skips() === 0 && narrow.frames.length === 0);
  const fits2 = world({ T: 100, skips: 5 }); fits2.fit();
  ok('and one that fits starts the count again', fits2.skips() === 0);
  const moved = world({ T: 900 }); moved.fit(); moved.env.pearlPicked = () => ({ id: 'changed' }); moved.run();
  ok('changed before the frame, it is left alone', moved.calls.length === 0);
}

head('the fade as it scrolls, and Show all');
{
  const w = world({ T: 900, wide: false }); w.P.pearlScroll(w.env);
  const shown = w.card.classList.contains('pearl-more');
  w.wrap.scrollTop = 10000; w.P.pearlScroll(w.env);
  ok('the fade while there is more below, and not at the end', shown && !w.card.classList.contains('pearl-more'));
  const t = world({ T: 900 }); t.wrap.scrollTop = 200; t.P.pearlToggleAll(t.env);
  ok('Show all opens the card, and the page around it', t.card.classList.contains('pearl-all') && t.home.classList.contains('pearl-all-open') && t.btn.lastElementChild.textContent === 'Show less');
  t.P.pearlToggleAll(t.env);
  ok('Show less closes it, back at the top of the statement', !t.card.classList.contains('pearl-all') && !t.home.classList.contains('pearl-all-open') && t.wrap.scrollTop === 0 && t.card.scrolled === 0);
  const up = world({ T: 900, above: true }); up.P.pearlToggleAll(up.env); up.P.pearlToggleAll(up.env);
  ok('and the card brought back into view when it had scrolled above', up.card.scrolled === 1 && up.card.scrollOpts.block === 'start');
}

head('measured again when it changes');
{
  const w = world({ T: 900, picked: { id: 'mine' } }); let measured = 0; const cur = w.env.pearlCurrent; w.env.pearlCurrent = () => (measured++, cur());
  w.P.pearlWatch(w.env);
  const ro = w.observers[0];
  ok('the column and the card are watched', ro && ro.seen.length === 2 && ro.seen[0] === w.wrap && ro.seen[1] === w.card);
  ok('and the card measured on the next frame', w.frames.length === 1);
  w.run();
  const m0 = measured; ro.f(); ro.f(); ro.f();
  ok('a burst of changes is one measure, on the next frame, never inside the observer', measured === m0 && w.frames.length === 1 && (w.run(), measured > m0));
  ro.f();
  ok('and the next change is measured again', w.frames.length === 1);
  w.run();
  /* The steps rise in together and their entrances end in the same frame: four ends are one measure on the next frame, not
     one each as they come. measured counts the reads of the pearl up, several to a measure, so one measure's count is
     taken first, from a measure made directly. */
  const k0 = measured; w.fit(); const one = measured - k0;
  const m1 = measured, end = w.wrap.onanimationend || (() => {});
  end(); end(); end(); end();
  const queued = { measures: (measured - m1) / one, frames: w.frames.length };
  w.run();
  ok('entrances ending, all four in one frame, are one measure, on the next frame', one > 0 && queued.measures === 0 && queued.frames === 1 && measured - m1 === one,
     JSON.stringify({ before: queued, after: (measured - m1) / one }));
  const m2 = measured; (w.fonts.thens[0] || (() => {}))();
  const waiting = measured === m2 && w.frames.length === 1;
  w.run();
  ok('and the fonts arriving measure it, on the next frame', one > 0 && waiting && measured - m2 === one);
  w.P.pearlWatch(w.env);
  ok('watched again, the old observer is let go', ro.off === true && w.observers.length === 2);
  const none = world({ noCard: true }); none.P.pearlWatch(none.env);
  ok('with no card, nothing is watched', none.observers.length === 0 && none.frames.length === 0);
}

head('the page keeps the names, and hands the module every part it asks for');
{
  const app = fs.readFileSync(path.join(ROOT, 'app', 'systole.html'), 'utf8');
  const lines = ['function pearlScroll(){ return PearlFit.pearlScroll(PEARL_FIT_ENV); }', 'function pearlFit(){ return PearlFit.pearlFit(PEARL_FIT_ENV); }',
    'function pearlScale(card,wrap){ return PearlFit.pearlScale(card,wrap,PEARL_FIT_ENV); }', 'function pearlWatch(){ return PearlFit.pearlWatch(PEARL_FIT_ENV); }',
    'function pearlToggleAll(){ return PearlFit.pearlToggleAll(PEARL_FIT_ENV); }'];
  /* The pearl up and the one Home picked are HOME_STATE's since E1 part 5f, pearlCurrent and pearlPicked views of its fields. */
  ok('all five are one line each into the module, and the page keeps the count, and the pearls as views of HOME_STATE', lines.every(l => app.split(l).length === 2) && /\nlet pearlSkips=0;/.test(app) && !/\nlet pearlRO=/.test(app)
     && app.includes('pearlCurrent:{get(){ return HOME_STATE.current; },set(v){ HOME_STATE.current=v; },configurable:true}') && app.includes('pearlPicked:{get(){ return HOME_STATE.picked; },set(v){ HOME_STATE.picked=v; },configurable:true}'));
  const slot = app.indexOf('@@SLOT[src:src/ui/pearlfit.js]@@'), env = app.indexOf('const PEARL_FIT_ENV={');
  ok('the module is slotted once, before the env and the names', app.split('@@SLOT[src:src/ui/pearlfit.js]@@').length === 2 && slot >= 0 && slot < env && lines.every(l => env < app.indexOf(l)));
  const asked = [...new Set([...MOD.matchAll(/\benv\.(\w+)/g)].map(m => m[1]))].sort();
  const given = [...app.slice(env, app.indexOf(lines[0])).matchAll(/[{,]\s*(\w+)(?=\s*[:,}])/g)].map(m => m[1]);
  const missing = asked.filter(k => !given.includes(k));
  ok('every part the module asks of env, the page\'s env gives', asked.length >= 5 && missing.length === 0, missing.join(', ') || `${asked.length} parts`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
