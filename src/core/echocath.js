/* ═════════════════════════════════════════════
   echocath.js — catheter traces of an Echo Studio heart, solved from Circulation.

   Named hearts keep their baked volumes for the picture. The catheter needs
   pressures, and those are not in the bake, so opening the cath lab solves the
   same recipe. Left atrial mean pressure is reported as left atrial mean
   pressure. This model has no separate wedge catheter, so nothing here is
   labelled PCWP.

     solve(id, over)     one kept window and the readings Circulation.measure takes
     last(id, over)      the cached solve for that heart and those controls
     clear()             forget the cache

   Display gain is not an input. Pure: no DOM. ES2015; Safari 13.4 is the floor.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

/* The split build loads this file before Circulation, so the engine is asked for when a solve wants it (echolive.js). */
const engine = () => root.Circulation || (typeof require === 'function' ? require('./circulation.js').Circulation : null);
const EchoHeart = root.EchoHeart || (typeof require === 'function' ? require('./echoheart.js').EchoHeart : null);
const EchoLive = root.EchoLive || (typeof require === 'function' ? require('./echolive.js').EchoLive : null);
const EchoPath = root.EchoPath || (typeof require === 'function' ? require('./echopath.js').EchoPath : null);

/* What a heart's own numbers need said beside them (docs/REVIEW-2026-12-28-echo-clinical.md, decided by the owner). Two hearts are
   given a strong atrial kick so that there is an A wave to see; in this model that leaves the atrium's mean well under the
   ventricle's end-diastolic pressure, and in patients the two are usually closer. Tamponade is drawn at the rate of the others. */
const NOTES = { tamponade: 'The rate is held at 75 a minute to begin with, as every heart\'s here is, so that they can be compared. About three in four patients with tamponade have a tachycardia.',
  rvi: 'The tricuspid valve of this heart does not shut fully in systole. That is a fault of the model and not a sign of infarction, so its valve motion is not to be read.' };
['hfpef', 'pnf'].forEach(id => { NOTES[id] = 'This heart is given a strong atrial kick, so that its A wave can be seen. That makes its left atrial mean read low for its end-diastolic pressure: in patients the two are usually much closer.'; });
const SECONDS = 40, DT = 0.0005, EVERY = 4;
const cache = {};

function keyOf(id, over) {
  const o = EchoLive ? EchoLive.clean(over) : (over || {});
  /* and which version of the heart it is, for an unknown one can be another patient's (EchoHeart.useVersion) */
  return [id || 'normal', EchoHeart.version(id || 'normal'), o.hr, o.preload, o.afterload, o.contractility, o.rhythm, o.seed].join('|');
}
function mean(a, i0, i1) {
  let s = 0, n = 0;
  for (let i = i0; i < i1 && i < a.length; i++) { s += a[i]; n++; }
  return n ? s / n : NaN;
}
function peakGrad(up, down, i0, i1) {
  let m = -Infinity;
  for (let i = i0; i < i1; i++) { const g = up[i] - down[i]; if (g > m) m = g; }
  return m;
}
function crossings(up, down) {
  const out = [];
  for (let i = 1; i < up.length; i++) {
    const a = up[i - 1] - down[i - 1], b = up[i] - down[i];
    if (a === 0 || (a < 0 && b >= 0) || (a > 0 && b <= 0)) out.push(i);
  }
  return out;
}
function sampleBeat(run) {
  const beat = run.beat, dt = run.dt, n = Math.max(1, Math.round(beat / dt));
  let i1 = run.t.length, i0 = Math.max(0, i1 - n), whole = true;
  /* In fibrillation the last nominal beat starts in one beat and ends in another, and its loop does not close. The one drawn is the
     last whole beat kept, from one activation of the ventricle to the next; with none, what is there is drawn open. */
  if (run.rhythm === 'afib' || (run.p && run.p.rhythm === 'afib')) {
    const on = []; for (let i = 1; i < run.t.length; i++) if (run.eV[i - 1] <= 1e-3 && run.eV[i] > 1e-3) on.push(i - 1);
    if (on.length > 1) { i0 = on[on.length - 2]; i1 = on[on.length - 1]; } else whole = false;
  }
  const take = name => run[name].slice(i0, i1);
  return {
    i0, i1, beat, whole, fib: run.rhythm === 'afib' || !!(run.p && run.p.rhythm === 'afib'),
    plv: take('plv'), pao: take('pao'), pla: take('pla'),
    prv: take('prv'), pra: take('pra'), ppa: take('ppa'), ppv: take('ppv'),
    vlv: run.v.lv.slice(i0, i1),
  };
}
function readings(run, beat) {
  const m = engine().measure(run);
  const i0 = beat.i0, i1 = beat.i1;
  return {
    hr: 60 / run.beat,
    ef: m.ef,
    co: m.co,
    sv: m.sv,
    lvSys: m.lvSys,
    lvEdp: m.lvEdp,
    aoSys: m.aoSys,
    aoDia: m.aoDia,
    laMean: m.laMean,
    laV: m.laV,
    raMean: m.raMean,
    rvSys: m.rvSys,
    rvEdp: m.rvEdp,
    paSys: m.paSys,
    paDia: m.paDia,
    pvMean: mean(run.ppv, i0, i1),
    peakAvGrad: m.peakAvGrad,
    meanAvGrad: m.avGrad,
    meanMvGrad: m.mvGrad,
    peakLvAo: peakGrad(run.plv, run.pao, i0, i1),
    peakRvPa: peakGrad(run.prv, run.ppa, i0, i1),
  };
}
function solve(id, over) {
  const Circulation = engine(); if (!Circulation) throw new Error('Circulation is not loaded');
  id = id || 'normal';
  const key = keyOf(id, over);
  if (cache[key]) return cache[key];
  const p = EchoPath.settings(id, over);
  const beats = ((EchoHeart.CASES[id] || {}).beats) || (p.rhythm === 'afib' ? 5 : 2);
  const run = Circulation.simulate(p, { seconds: SECONDS, dt: DT, keep: beats * (60 / p.hr), every: EVERY });
  const beat = sampleBeat(run);
  const out = {
    id, key, hr: p.hr, rhythm: p.rhythm || 'sinus',
    beat, readings: readings(run, beat),
    events: {
      aortic: crossings(beat.plv, beat.pao),
      mitral: crossings(beat.plv, beat.pla),
    },
    note: 'Left atrial mean pressure is the model\'s left atrial pressure. Pulmonary venous mean is the pressure upstream of the left atrium. Neither is a wedge pressure: this model has no separate wedge catheter.' + (NOTES[id] ? ' ' + NOTES[id] : '') +
      (p.rhythm === 'afib' ? ' In fibrillation the table is the mean of the beats kept, and the curves are one of them, whose loop ends where the next beat begins.' : ''),
  };
  cache[key] = out;
  return out;
}
function last(id, over) {
  return cache[keyOf(id || 'normal', over)] || null;
}
function clear() { Object.keys(cache).forEach(k => { delete cache[k]; }); }

root.EchoCath = { solve, last, clear, keyOf, NOTES };
})(typeof window !== 'undefined' ? window : module.exports);
