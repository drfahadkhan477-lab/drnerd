/* ═════════════════════════════════════════════
   echolive.js — Echo Studio's hybrid physiology: named hearts stay the baked
   circulation beats; a change of rate, preload, afterload, contractility or
   rhythm is solved again from the same engine and installed as the beat the
   picture reads.

     recipe(id)                 the engine settings tools/echo-bake.js uses
     defaults()                 the controls at rest: 75/min, sinus, multipliers of 1
     changed(over)              true when those controls are not at rest
     solve(id, over)            Circulation.simulate of that recipe with the changes
     pack(run, beats, n)        the channels EchoHeart.beat() reads
     apply(id, over)            solve and EchoHeart.useBeat, or clear when unchanged
     clear(id)                  restore the baked beat
     snapshot(id)               the installed beat's identity: baked or live, hr, rhythm

   Gain is not a parameter here: display gain must never enter this file.
   Pure: no DOM. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const EchoHeart = root.EchoHeart || (typeof require === 'function' ? require('./echoheart.js').EchoHeart : null);

const N = 64, SECONDS = 40, DT = 0.0005;
const CHANNELS = ['vlv', 'vrv', 'vla', 'vra', 'zmv', 'zav', 'ztv', 'zpv', 'umv', 'uav', 'utr', 'upv', 'eA', 'eV'];
/* The split build loads this file before Circulation. Read the engine when a
   solve asks for it, not when the module first runs. */
function engine() {
  if (root.Circulation) return root.Circulation;
  if (typeof require === 'function') {
    try { return require('./circulation.js').Circulation; } catch (_) { return null; }
  }
  return null;
}
const REST = { hr: 75, preload: 1, afterload: 1, contractility: 1, rhythm: 'sinus', seed: 1 };

function deep(a, b) {
  const o = Object.assign({}, a);
  for (const k of Object.keys(b || {})) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? deep(a[k] || {}, b[k]) : b[k];
  return o;
}
function recipe(id) {
  const Circulation = engine();
  if (!Circulation) throw new Error('Circulation is not loaded');
  const c = EchoHeart.CASES[id] || EchoHeart.CASES.normal;
  const p = deep(deep(EchoHeart.BASE, c.from ? Circulation.PRESETS[c.from] : {}), c.engine);
  return c.beats ? p : deep(p, { resp: { depth: 0 } });
}
function defaults() { return Object.assign({}, REST); }
function num(v, fallback) { return typeof v === 'number' && isFinite(v) ? v : fallback; }
function clean(over) {
  const o = over || {};
  return {
    hr: Math.max(40, Math.min(140, num(o.hr, REST.hr))),
    preload: Math.max(0.6, Math.min(1.6, num(o.preload, REST.preload))),
    afterload: Math.max(0.6, Math.min(1.8, num(o.afterload, REST.afterload))),
    contractility: Math.max(0.5, Math.min(1.8, num(o.contractility, REST.contractility))),
    rhythm: o.rhythm === 'afib' ? 'afib' : 'sinus',
    seed: Math.max(1, Math.round(num(o.seed, REST.seed))),
  };
}
function changed(over) {
  const o = clean(over);
  return o.hr !== REST.hr || o.preload !== REST.preload || o.afterload !== REST.afterload || o.contractility !== REST.contractility || o.rhythm !== REST.rhythm;
}
function settings(id, over) {
  const Circulation = engine();
  if (!Circulation) throw new Error('Circulation is not loaded');
  const o = clean(over), base = recipe(id), p = deep(base, {});
  p.hr = o.hr;
  p.stressed = (base.stressed || Circulation.NORMAL.stressed) * o.preload;
  p.sys = deep(p.sys || Circulation.NORMAL.sys, { r: (base.sys && base.sys.r || Circulation.NORMAL.sys.r) * o.afterload });
  p.lv = deep(p.lv || Circulation.NORMAL.lv, { ees: (base.lv && base.lv.ees || Circulation.NORMAL.lv.ees) * o.contractility });
  p.rhythm = o.rhythm;
  p.seed = o.seed;
  return p;
}
function sample(run, name, i) {
  if (name === 'vlv') return run.v.lv[i];
  if (name === 'vrv') return run.v.rv[i];
  if (name === 'vla') return run.v.la[i];
  if (name === 'vra') return run.v.ra[i];
  return run[name][i];
}
function atTime(run, name, t) {
  const ts = run.t;
  if (t <= ts[0]) return sample(run, name, 0);
  if (t >= ts[ts.length - 1]) return sample(run, name, ts.length - 1);
  let lo = 0, hi = ts.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ts[mid] <= t) lo = mid; else hi = mid; }
  const f = (t - ts[lo]) / Math.max(1e-12, ts[hi] - ts[lo]);
  return sample(run, name, lo) * (1 - f) + sample(run, name, hi) * f;
}
function channels(run, beats, n, beatSec) {
  const V = run.p.valves, through = (q, area, z) => q > 0 ? q / (area * Math.max(0.3, z)) / 100 : 0, across = (up, down) => Math.sqrt(Math.max(0, up - down) / 4);
  const ch = {};
  CHANNELS.forEach(name => { ch[name] = { a: new Float32Array(beats * n), lo: Infinity, hi: -Infinity }; });
  const t0 = run.t[0];
  for (let i = 0; i < beats * n; i++) {
    const t = t0 + i * beatSec / n;
    const qmv = atTime(run, 'qmv', t), qav = atTime(run, 'qav', t), qpv = atTime(run, 'qpv', t);
    const zav = atTime(run, 'zav', t), zpv = atTime(run, 'zpv', t);
    const row = {
      vlv: atTime(run, 'vlv', t), vrv: atTime(run, 'vrv', t), vla: atTime(run, 'vla', t), vra: atTime(run, 'vra', t),
      zmv: atTime(run, 'zmv', t), zav: zav, ztv: atTime(run, 'ztv', t), zpv: zpv,
      umv: qmv > 0 ? through(qmv, V.mitral[0], atTime(run, 'zmv', t)) : V.mitral[1] ? -across(atTime(run, 'plv', t), atTime(run, 'pla', t)) : 0,
      uav: qav > 0 ? through(qav, V.aortic[0], zav) : V.aortic[1] && zav < 0.05 ? -across(atTime(run, 'pao', t), atTime(run, 'plv', t)) : 0,
      utr: across(atTime(run, 'prv', t), atTime(run, 'pra', t)),
      upv: qpv > 0 ? through(qpv, V.pulmonic[0], zpv) : V.pulmonic[1] && zpv < 0.05 ? -across(atTime(run, 'ppa', t), atTime(run, 'prv', t)) : 0,
      eA: atTime(run, 'eA', t),
      eV: atTime(run, 'eV', t),
    };
    CHANNELS.forEach(name => {
      ch[name].a[i] = row[name];
      if (row[name] < ch[name].lo) ch[name].lo = row[name];
      if (row[name] > ch[name].hi) ch[name].hi = row[name];
    });
  }
  return { n: beats * n, beats, beatSec, hr: 60 / beatSec, rhythm: run.rhythm || 'sinus', ch };
}
function solve(id, over) {
  const Circulation = engine();
  if (!Circulation) throw new Error('Circulation is not loaded');
  const beats = ((EchoHeart.CASES[id] || {}).beats) || (clean(over).rhythm === 'afib' ? 5 : 1);
  const p = settings(id, over), beatSec = 60 / p.hr;
  /* Keep a denser window than the 64-point beat, then read that beat on its own clock.
     A rounded stride can otherwise leave 63 samples and the live solve throws. */
  const every = Math.max(1, Math.floor(beatSec / N / DT / 2));
  const run = Circulation.simulate(p, { seconds: SECONDS, dt: DT, keep: beats * beatSec, every });
  if (run.t.length < 2) throw new Error(id + ': the engine gave ' + run.t.length + ' samples');
  return channels(run, beats, N, beatSec);
}
const KEEP = 6, kept = new Map();
function apply(id, over) {
  if (!changed(over)) { clear(id); return { baked: true, id, hr: 75, rhythm: 'sinus' }; }
  /* The same heart, version and controls are the same solve: a redraw asks again, and going back to a setting does. */
  const key = JSON.stringify([id, EchoHeart.version(id), clean(over)]);
  let packed = kept.get(key);
  if (packed) kept.delete(key); else { packed = solve(id, over); packed.live = true; }
  kept.set(key, packed); if (kept.size > KEEP) kept.delete(kept.keys().next().value);
  /* Installed already, it is not a new beat, and nothing drawn or playing from it is out of date. */
  if (EchoHeart.beat(id) !== packed) EchoHeart.useBeat(id, packed);
  return { baked: false, id, hr: packed.hr, rhythm: packed.rhythm, beats: packed.beats };
}
function clear(id) {
  if (id) EchoHeart.useBeat(id, null);
  else Object.keys(EchoHeart.CASES).forEach(k => EchoHeart.useBeat(k, null));
}
function snapshot(id) {
  const b = EchoHeart.beat(id || 'normal');
  return { id: id || 'normal', baked: !b.live, hr: b.hr || 75, rhythm: b.rhythm || 'sinus', beats: b.beats, beatSec: b.beatSec || 0.8 };
}

root.EchoLive = { recipe, defaults, changed, clean, settings, solve, pack: channels, apply, clear, snapshot, REST, CHANNELS };
})(typeof window !== 'undefined' ? window : module.exports);
