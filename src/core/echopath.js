/* ═════════════════════════════════════════════
   echopath.js — Echo Studio's Tier 1 pathology registry.

   A drawn heart is one EchoHeart already bakes and the Reference tab can show.
   A catheter heart is one the circulation engine can solve and the cath lab
   can read, but Echo Studio does not yet draw. Those two lists stay apart so
   a missing picture is not filled with a guessed outline, and so the recipes
   the owner is still reading are not retuned here.

     TIER1                 every Tier 1 condition this registry names
     drawn(id)             true when EchoHeart.CASES has that heart
     recipe(id)            engine settings for a drawn or catheter heart
     settings(id, over)    those settings with the physiology controls applied
     held()                the recipe numbers this slice must not change

   Pure: no DOM. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

/* The split build loads this file before Circulation, so the engine is asked for when a solve wants it (echolive.js). */
const engine = () => root.Circulation || (typeof require === 'function' ? require('./circulation.js').Circulation : null);
const EchoHeart = root.EchoHeart || (typeof require === 'function' ? require('./echoheart.js').EchoHeart : null);
const EchoLive = root.EchoLive || (typeof require === 'function' ? require('./echolive.js').EchoLive : null);

const TIER1 = [
  { id: 'normal', name: 'Normal heart', drawn: true },
  { id: 'as', name: 'Aortic stenosis', drawn: true },
  { id: 'ar', name: 'Aortic regurgitation', drawn: true },
  { id: 'mr', name: 'Mitral regurgitation', drawn: true },
  { id: 'ms', name: 'Mitral stenosis', drawn: true },
  { id: 'lflg', name: 'Low-flow low-gradient aortic stenosis', drawn: true },
  { id: 'hcm', name: 'Hypertrophic cardiomyopathy', drawn: true },
  { id: 'amyloid', name: 'Cardiac amyloidosis', drawn: true },
  { id: 'tamponade', name: 'Cardiac tamponade', drawn: true },
  { id: 'constriction', name: 'Constrictive pericarditis', drawn: true },
  { id: 'rv-strain', name: 'Acute right ventricular strain', drawn: true },
  { id: 'hfref', name: 'Heart failure with reduced ejection fraction', drawn: true },
  { id: 'hfpef', name: 'Heart failure with preserved ejection fraction', drawn: true },
  { id: 'tr', name: 'Tricuspid regurgitation', drawn: true },
  { id: 'ps', name: 'Pulmonic stenosis', drawn: true },
  { id: 'pr', name: 'Pulmonary regurgitation', drawn: true },
  { id: 'plflg', name: 'Paradoxical low-flow low-gradient aortic stenosis', drawn: true },
  { id: 'fmr', name: 'Functional mitral regurgitation', drawn: true },
  { id: 'amr', name: 'Acute severe mitral regurgitation', drawn: true },
  { id: 'rvi', name: 'Right ventricular infarction', drawn: true },
  { id: 'pnf', name: 'Pseudonormal filling', drawn: true },
  { id: 'rest', name: 'Restrictive filling', drawn: true },
  { id: 'rwma', name: 'Regional wall-motion abnormality', drawn: true },
  { id: 'pms', name: 'Prosthetic mitral stenosis', drawn: true },
];

/* Catheter-only recipes. They start from the engine preset of the same lesion
   and do not rewrite EchoHeart.CASES. Low-flow stenosis is a weak, dilated LV
   emptying through a valve of 1.0 cm² or less, at a velocity under 4 m/s and a mean gradient under 40 mmHg. */
const CATH = {
  ar: { from: 'ar' },
  hfref: { from: 'hfref' },
  lflg: { engine: { valves: { aortic: [0.9, 0] }, lv: { ees: 0.8, vd: 45, p0: 0.6, v0: 85, lam: 0.022 }, stressed: 1600 } },
};

function deep(a, b) {
  const o = Object.assign({}, a);
  for (const k of Object.keys(b || {})) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? deep(a[k] || {}, b[k]) : b[k];
  return o;
}
function byId(id) {
  for (let i = 0; i < TIER1.length; i++) if (TIER1[i].id === id) return TIER1[i];
  return null;
}
function drawn(id) { return !!(EchoHeart && EchoHeart.CASES[id]); }
function recipe(id) {
  const Circulation = engine(); if (!Circulation || !EchoHeart) throw new Error('Circulation and EchoHeart are required');
  if (drawn(id) && EchoLive) return EchoLive.recipe(id);
  const c = CATH[id];
  if (!c) return EchoLive ? EchoLive.recipe('normal') : deep(EchoHeart.BASE, {});
  const p = deep(deep(EchoHeart.BASE, c.from ? Circulation.PRESETS[c.from] : {}), c.engine || {});
  return deep(p, { resp: { depth: 0 } });
}
function settings(id, over) {
  if (drawn(id) && EchoLive) return EchoLive.settings(id, over);
  const Circulation = engine(), o = EchoLive ? EchoLive.clean(over) : { hr: 75, preload: 1, afterload: 1, contractility: 1, rhythm: 'sinus', seed: 1 };
  const base = recipe(id), p = deep(base, {});
  p.hr = o.hr;
  p.stressed = (base.stressed || Circulation.NORMAL.stressed) * o.preload;
  p.sys = deep(p.sys || Circulation.NORMAL.sys, { r: ((base.sys && base.sys.r) || Circulation.NORMAL.sys.r) * o.afterload });
  p.lv = deep(p.lv || Circulation.NORMAL.lv, { ees: ((base.lv && base.lv.ees) || Circulation.NORMAL.lv.ees) * o.contractility });
  p.rhythm = o.rhythm;
  p.seed = o.seed;
  return p;
}
/* The numbers the 26 December recipe readings left with the owner. This slice
   reads them and does not move them. */
function held() {
  const as = EchoHeart.CASES.as, ms = EchoHeart.CASES.ms, mr = EchoHeart.CASES.mr;
  return {
    asAortic: as.engine.valves.aortic[0],
    msMitral: ms.engine.valves.mitral[0],
    mrMitral: mr.engine.valves.mitral.slice(),
  };
}

root.EchoPath = { TIER1, CATH, byId, drawn, recipe, settings, held };
})(typeof window !== 'undefined' ? window : module.exports);
