/* ═════════════════════════════════════════════
   echoheart.js — the heart Echo Studio's live picture is a slice of: what it measures in each diagnosis at any moment of
   the beat, and its outline in each of the views the Reference tab names.

   WHERE THE MOTION COMES FROM. Chamber volumes, how far each valve is open and how fast blood goes through it are the
   circulation engine's (src/core/circulation.js), run once for each recipe in CASES and kept in src/core/echobeats.js
   (tools/echo-bake.js writes it; tests/verify-echoheart-pure.js runs the engine again and compares). So the picture, its
   ECG and its Doppler trace are one event, as the rest of the app's physiology is. Named hearts keep those baked beats.
   A change of rate, preload, afterload, contractility or rhythm is solved again by src/core/echolive.js and installed
   here with useBeat(), so the picture still reads one beat.

   WHAT IS DRAWN AND NOT COMPUTED, said here because the picture cannot say it: the shapes. Where a wall runs, how a
   leaflet domes, the septal bounce, a free wall caving in: these are teaching shapes, set so that each sign the
   Reference tab describes is there to be seen. Sizes are in centimetres and follow from the volumes. The openings of a
   narrowed valve in short axis are to scale: the hole drawn has the area the engine was given.

     CASES                   'normal' and each of Echo.DISEASES' ids: { from, engine } the recipe the engine is run with
                             (a preset of its own, then the changes on it), and the shape (SHAPE's fields, below)
     state(id, t, set)       the heart at time t, in beats (five make a breath): plain numbers, so two can be blended;
                             `set` replaces fields of the shape (a bicuspid valve in the same stenosis)
     blend(a, b, k)          the state k of the way from a to b
     pose(view, state)       that heart in that view: { shapes, flow, depth, chest, labels, marks, ghost }
                               shapes   [tissue, outline, dx, dy] in the order they lie, dx and dy how far the tissue has
                                        moved, so its speckle goes with it
                               flow     the streams of blood, for colour Doppler
                               labels   [name, x, y]          marks   where each sign is: [x, y, radius]
                               ghost    the outlines the normal heart is laid over another by
     ecg(f, low)             the ECG at fraction f of the beat, in mV
     VERSIONS                further patients with the same heart, each a change on its recipe: 1 is the first, 0 the recipe
     useVersion(id, k)       that heart is version k from now on, wherever it is read; with no id every heart is its own recipe
     version(id)             which one it is
     atRest(id, f)           f() with that heart at rest, though a control has been moved
     POSES                   the views that can be drawn
     TISSUE                  the tissues, as src/core/echoscan.js reads them

   Centimetres; the probe at (0, 0), x to the right of the picture, y away from the probe. The picture is laid out as
   the ASE lays it: the index mark on the right, the apex at the top of an apical view.

   Pure: no DOM, no clock, no randomness. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const mix = (a, b, k) => a + (b - a) * k;
const smooth = x => { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c); };
/* Up from a to b, held to c, down to d. */
const hump = (t, a, b, c, d) => t <= a || t >= d ? 0 : t < b ? smooth((t - a) / (b - a)) : t > c ? smooth((d - t) / (d - c)) : 1;
const lerp = (p, q, k) => [mix(p[0], q[0], k), mix(p[1], q[1], k)];

const TISSUE = { VOID: 0, CHEST: 1, LUNG: 2, BLOOD: 3, MUSCLE: 4, VALVE: 5, PERI: 6, CALC: 7, FLUID: 8, LIVER: 9, SMOKE: 10, FAT: 11, CHORD: 12 };
const K = TISSUE;

/* ── the recipes ──────────────────────────────────────────────────────────────────────────────────────
   BASE is laid under every one. The engine's resting atria are weak for an echo: its normal heart fills with an E wave
   nearly four times its A, which on a Doppler trace is restrictive filling. A stronger kick and a longer column of blood
   in the mitral valve give the E over A of 1 to 2 a normal trace has, with the pressures still normal. */
const BASE = { la: { ees: 0.27 }, ra: { ees: 0.27 }, dyn: { l: { mitral: 1.4 } } };

/* The shape, and what it is in a normal heart. Thicknesses, widths and the effusion are in cm; the rest are 0 to 1. */
const SHAPE = {
  tS: 0.90, tP: 0.88,         // the septum and the posterior (lateral) wall, at end-diastole
  thicken: 1,                 // how much of the normal thickening the septum still does
  asc: 3.0,                   // the ascending aorta's width
  avT: 0, avOpen: 1, bic: 0,  // aortic cusps: thickened and calcified; how far they swing in long axis; two instead of three
  mvT: 0, mvOpen: 1, dome: 0, // mitral leaflets the same; the tips fused, so the belly domes and the tips do not part
  avGap: 0,                   // how far short of each other the shut aortic cusps stop, cm: a leak through the middle
  prol: 0, teth: 0, sam: 0,   // the front leaflet falls back into the atrium; both held down; it is drawn to the septum
  bulge: 0,                   // the septum's own bulge into the outflow tract
  eff: 0, peri: 0,            // fluid in the sac; the sac thick and bright
  spark: 0, ias: 0, smoke: 0, // sparkling muscle; a thick atrial septum (cm); stagnant blood in the left atrium
  spare: 0,                   // only the apex still squeezes
  still: 0,                   // the posterior wall does not thicken; the septum still does
  rvIn: 0, raIn: 0,           // the right ventricle caves in in early diastole, the right atrium in systole
  bounce: 0,                  // the septum follows the breath and bounces in early diastole
  rvBig: 0, rvStill: 0, flat: 0, // the right ventricle reaches the apex; its free wall does not move; it flattens the septum
  laK: 1,                     // the left atrium's size against what its volume gives
  low: 0,                     // the QRS is small
  deep: 0,                    // how many centimetres deeper an apical view is set, for an atrium that needs it
  ivc: [1.7, 0.62],           // the vena cava's width, and how much of it a breath takes
  tissue: [10, 8.5, 9],       // the medial mitral annulus on tissue Doppler, cm/s: early and late diastole, systole
  tapseK: 1,                  // annular travel against the normal scale; below 1 only where the right ventricle is the lesion
  tr: 0,                      // a tricuspid leak drawn on the four-chamber view
};
/* The dagger of a dynamic obstruction: little until mid-systole, a peak two thirds of the way through, and gone by the
   end. The engine has no outflow tract that narrows as it empties, so this one curve is drawn, and colour and Doppler
   both read it. */
const DAGGER = { from: 0.27, to: 0.64, peak: 4.4 };
function dagger(f) {
  const u = (f - DAGGER.from) / (DAGGER.to - DAGGER.from); if (u <= 0 || u >= 1) return 0;
  return DAGGER.peak * (u < 0.70 ? 0.20 * smooth(u / 0.22) + 0.80 * Math.pow(u / 0.70, 3.2) : 1 - Math.pow((u - 0.70) / 0.30, 2));
}

const CASES = {
  normal: { engine: { lv: { ees: 2.5, p0: 2.8 }, sys: { r: 0.9 }, stressed: 1050 } },
  /* Its left atrium is not raised, so its e′ keeps E/e′ under 14 (the owner's calibration of 28 December 2026, as for plflg, amr,
     tamponade and rest: docs/REVIEW-2026-12-28-echo-clinical.md). */
  as: { from: 'as', engine: { valves: { aortic: [0.8, 0] }, stressed: 1150 },
    tS: 1.35, tP: 1.3, asc: 3.9, avT: 1, avOpen: 0.5, mvT: 0.12, tissue: [8, 9, 7] },
  /* Its stretched atrium kicks less than a normal one's 0.15, so that the leak's v wave stands over the a wave and the atrium's
     mean is near the ventricle's filling pressure (docs/REVIEW-2026-12-28-echo-clinical.md). */
  mr: { engine: { valves: { mitral: [5, 0.55] }, la: { v0: 55, lam: 0.022, ees: 0.1 }, lv: { ees: 1.35, p0: 0.6, v0: 60, lam: 0.022 }, sys: { r: 0.68 }, stressed: 1900 },
    prol: 1, mvT: 0.32, deep: 3, tissue: [11, 8, 10], tapseK: 1.12 },
  /* Its RV is the normal one, not the preset's stronger one: this recipe is held as it was read on 26 December 2026. */
  ms: { from: 'ms', engine: { valves: { mitral: [1.0, 0] }, la: { ees: 0.15, lam: 0.10, v0: 125 }, rv: { ees: 0.6 }, pul: { cv: 3 }, stressed: 1900 },
    dome: 1, mvT: 1, mvOpen: 0.62, smoke: 1, deep: 1, ivc: [2.0, 0.45], tissue: [7, 7, 8], tapseK: 1.15 },
  hcm: { engine: { lv: { ees: 5.5, vd: 8, p0: 0.7, lam: 0.044, v0: 30, hill: [0.24, 0.38, 1.6, 20] }, stressed: 1600 },
    tS: 1.95, tP: 1.05, thicken: 0.45, bulge: 1, sam: 1, mvT: 0.18, tissue: [5, 8, 6], tapseK: 1.15 },
  amyloid: { engine: { lv: { ees: 2.6, vd: 5, p0: 0.5, lam: 0.066, v0: 28 }, rv: { ees: 0.55, vd: 20, p0: 0.8, lam: 0.034, v0: 40 }, la: { ees: 0.14, vd: 10, p0: 0.35, lam: 0.034, v0: 35 }, stressed: 2150 },
    tS: 1.6, tP: 1.55, thicken: 0.7, avT: 0.28, mvT: 0.5, spark: 1, ias: 0.42, eff: 0.35, spare: 1, low: 1, ivc: [2.3, 0.35], tissue: [4, 3, 4], tapseK: 1.50 },
  tamponade: { from: 'tamponade', engine: { peri: { fluid: 580 }, sys: { r: 0.95 }, la: { ees: 0.2 }, ra: { ees: 0.2 } }, beats: 5,
    eff: 1.7, rvIn: 1, raIn: 1, ivc: [2.5, 0.12], tissue: [8, 8, 8] },
  constriction: { from: 'constriction', engine: { la: { ees: 0.15 }, ra: { ees: 0.15 } }, beats: 5,
    peri: 1, bounce: 1, ivc: [2.6, 0.10], tissue: [13, 7, 8], tapseK: 1.15 },
  'rv-strain': { engine: { pul: { r: 0.42, ca: 1.1 }, rv: { ees: 0.33, vd: 40, p0: 0.5, lam: 0.020, v0: 75 }, sys: { r: 1.1 }, stressed: 2000 },
    rvBig: 1, rvStill: 1, flat: 1, ivc: [2.5, 0.20], tissue: [9, 9, 9] },
  hfpef: { from: 'hfpef', engine: { la: { ees: 0.5 }, lv: { lam: 0.054 }, stressed: 1620 },
    tS: 1.2, tP: 1.18, laK: 1.12, ivc: [2.0, 0.45], tissue: [5, 7, 6], tapseK: 1.15 },
  /* The three hearts the catheter already solved. Their recipes match EchoPath, and they do not retune the held stenosis and leak. */
  /* Its leak is the preset's, written here so the colour can draw the shells for that orifice (`ero`, below). Its aorta is
     stiffer than the preset's and its ventricle a little too: the two pressures then meet sooner, as they do once a large leak
     is no longer borne well, and the half-time is clear of the 200 ms line however it is read. On the preset it was read as 175
     or 198 ms by where the line is laid (docs/REVIEW-2026-12-28-echo.md). */
  ar: { from: 'ar', engine: { valves: { aortic: [4.0, 0.65] }, sys: { ca: 1.2 }, lv: { lam: 0.022 } },
    avT: 0.15, avOpen: 0.92, avGap: 0.5, deep: 1, tissue: [9, 8, 9], tapseK: 1.12 },
  hfref: { from: 'hfref', engine: {},
    thicken: 0.7, laK: 1.08, ivc: [2.1, 0.40], tissue: [6, 7, 6], tapseK: 1.40 },
  lflg: { engine: { valves: { aortic: [0.9, 0] }, lv: { ees: 0.8, vd: 45, p0: 0.6, v0: 85, lam: 0.022 }, stressed: 1600 },
    avT: 0.85, avOpen: 0.62, thicken: 0.75, tissue: [6, 8, 6], tapseK: 1.42 },
  /* Right-heart lesions. They do not retune the held left-heart recipes. */
  /* Full enough that its right atrium is at the pressure its wide vena cava says, for its pressure is asked for (echoblind.js). */
  tr: { engine: { valves: { tricuspid: [7.0, 0.50] }, ra: { v0: 36 }, stressed: 2000, pul: { r: 0.15 } },
    tr: 1, rvBig: 0.35, ivc: [2.2, 0.38], tissue: [9, 8, 9] },
  ps: { engine: { valves: { pulmonic: [1.1, 0] } },
    tissue: [8, 8, 8], tapseK: 1.10 },
  pr: { engine: { valves: { pulmonic: [4.0, 0.40] }, stressed: 1500 },
    tissue: [9, 8, 9] },
  /* Tier 2 hearts. They do not retune the held stenosis and leak. */
  plflg: { engine: { valves: { aortic: [0.70, 0] }, lv: { ees: 3.3, v0: 28, lam: 0.033 }, la: { ees: 0.25 }, stressed: 1150, sys: { r: 1.5 } },
    avT: 0.9, avOpen: 0.55, tS: 1.25, tP: 1.2, thicken: 0.9, tissue: [6, 8, 6], tapseK: 1.24 },
  fmr: { engine: { valves: { mitral: [5, 0.32] }, lv: { ees: 0.75, v0: 88, vd: 48 }, la: { v0: 48 }, stressed: 1800 },
    teth: 1, thicken: 0.72, laK: 1.05, deep: 2, tissue: [6, 7, 6], tapseK: 1.60 },
  /* An atrium that has not stretched is stiff: its mean and its v wave stand over the chronic leak's. */
  amr: { engine: { valves: { mitral: [5, 0.70] }, la: { v0: 14, ees: 0.2, lam: 0.06 }, lv: { ees: 1.6 }, stressed: 1600, sys: { r: 1.05 }, pul: { r: 0.22 } },
    mvT: 0.2, deep: 1, tissue: [10, 8, 9], tapseK: 1.72 },
  rvi: { engine: { rv: { ees: 0.15, v0: 110, vd: 60 }, ra: { ees: 0.12, v0: 24 }, stressed: 1700, pul: { r: 0.05 } },
    rvBig: 1, rvStill: 1, ivc: [2.3, 0.28], tissue: [8, 8, 8] },
  /* Filling and a regional wall. They do not retune the held stenosis and leak. */
  pnf: { engine: { la: { ees: 0.55 }, lv: { lam: 0.028 }, stressed: 1300 },
    laK: 1.08, tissue: [5, 7, 6], tapseK: 1.15 },
  rest: { engine: { lv: { lam: 0.056, p0: 0.35 }, la: { ees: 0.14 }, stressed: 2150 },
    laK: 1.18, deep: 1, ivc: [2.2, 0.40], tissue: [4, 4, 5], tapseK: 1.30 },
  rwma: { engine: { lv: { ees: 1.5, v0: 70 }, stressed: 1400 },
    still: 1, tissue: [9, 7, 8], tapseK: 1.15 },
  /* A stenotic mitral prosthesis. It does not retune the held native stenosis. */
  pms: { engine: { valves: { mitral: [1.6, 0] }, la: { v0: 40 }, stressed: 1600 },
    mvT: 1, mvOpen: 0.72, deep: 1, tissue: [8, 7, 8], tapseK: 1.15 },
};

/* ── the versions ─────────────────────────────────────────────────────────────────────────────────────
   Further patients with the same heart, for an unknown one to be asked again with other numbers: each a change on the recipe
   above, run by the same engine. Every one stays in its heart's grade, and what settles the heart is true of it
   (tests/verify-echoblind-pure.js asks each what it asks the recipe). Fitted by running them, not taken from patients. */
const VERSIONS = {
  normal: [{ engine: { lv: { ees: 2.8 }, stressed: 1180 } }, { engine: { lv: { ees: 2.3 }, stressed: 960 }, asc: 2.8, tS: 0.82, tP: 0.80 }],
  as: [{ engine: { valves: { aortic: [0.92, 0] } } }, { engine: { valves: { aortic: [0.76, 0] } } }],
  lflg: [{ engine: { valves: { aortic: [0.95, 0] }, lv: { ees: 0.7 } } }, { engine: { valves: { aortic: [0.98, 0] }, lv: { ees: 0.78 } } }],
  hcm: [{ engine: { lv: { ees: 5.0 } }, tS: 2.2, tP: 1.1 }, { engine: { stressed: 1450 }, tS: 1.8, tP: 1.0 }],
  amyloid: [{ engine: { stressed: 2000 }, tS: 1.5, tP: 1.45 }, { engine: { lv: { lam: 0.062 } }, tS: 1.75, tP: 1.68 }],
  hfpef: [{ engine: { lv: { lam: 0.050 } }, tS: 1.15, tP: 1.13 }, { engine: { lv: { ees: 3.6 }, stressed: 1720 }, tS: 1.3, tP: 1.26 }],
  hfref: [{ engine: { lv: { ees: 0.75 } } }, { engine: { lv: { ees: 0.5 }, stressed: 1650 } }],
  mr: [{ engine: { valves: { mitral: [5, 0.50] }, sys: { r: 0.74 } } }, { engine: { valves: { mitral: [5, 0.68] } }, tapseK: 1.2 }],
  fmr: [{ engine: { valves: { mitral: [5, 0.27] } } }, { engine: { valves: { mitral: [5, 0.36] }, lv: { ees: 0.85 } } }],
  ms: [{ engine: { valves: { mitral: [0.95, 0] }, la: { lam: 0.09 } } }, { engine: { valves: { mitral: [0.88, 0] }, la: { lam: 0.08 } } }],
  ar: [{ engine: { valves: { aortic: [4.0, 0.70] } } }, { engine: { valves: { aortic: [4.0, 0.78] } } }],
  tamponade: [{ engine: { peri: { fluid: 570 } } }, { engine: { peri: { fluid: 590 }, stressed: 2000 } }],
  constriction: [{ engine: { stressed: 2350 } }, { engine: { stressed: 2550 } }],
  'rv-strain': [{ engine: { rv: { ees: 0.38 } } }, { engine: { rv: { ees: 0.29 }, stressed: 2150 } }],
  tr: [{ engine: { stressed: 2050, pul: { r: 0.2, ca: 3 }, rv: { ees: 0.75 } } }, { engine: { stressed: 1500, pul: { r: 0.2 } }, ivc: [2.3, 0.58] }],
  ps: [{ engine: { valves: { pulmonic: [0.9, 0] } }, tapseK: 1.20 }, { engine: { valves: { pulmonic: [1.35, 0] } } }],
  pr: [{ engine: { valves: { pulmonic: [4.0, 0.30] } } }, { engine: { valves: { pulmonic: [4.0, 0.50] } } }],
};

/* ── the beat ─────────────────────────────────────────────────────────────────────────────────────────
   echobeats.js holds each channel as a string, one character for each of its 64 levels, between its lowest and highest.
   Read between samples by a cubic that also smooths the steps. */
const LEVELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const BREATH = 5;                                      // beats to a breath: 0.8 s and 4 s, the engine's own
const decoded = {}, liveBeats = {};
/* A version takes the place of its heart, recipe and beat together, so that all that reads the heart reads the version: the
   picture, its Doppler, its sounds, the calculator and the engine when a control is moved (src/core/echolive.js). */
const FIRST = Object.assign({}, CASES), worn = {};
const over = (a, b) => { const o = Object.assign({}, a); Object.keys(b || {}).forEach(k => { o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? over(a && a[k], b[k]) : b[k]; }); return o; };
const version = id => worn[id] || 0;
/* What f makes of the heart as it is at rest, whatever a control has made of it since: the beat a moved control installed is put
   aside, and put back. */
function atRest(id, f) {
  const live = liveBeats[id]; if (!live) return f();
  const rev = live.rev; useBeat(id, null);
  try { return f(); } finally { useBeat(id, live); live.rev = rev; }
}
function useVersion(id, k) {
  if (!id) { Object.keys(worn).forEach(x => useVersion(x, 0)); return; }
  const v = (VERSIONS[id] || [])[k - 1], n = v ? k : 0; if (n === version(id)) return;
  if (n) worn[id] = n; else delete worn[id];
  CASES[id] = v ? over(FIRST[id], v) : FIRST[id]; useBeat(id, null);
}
/* Each installed beat gets a new revision. A later solve can keep the same
   rate, rhythm and sample count while the channels change, and a picture that
   cached the previous beat has to see that it is no longer the same beat. */
let beatRev = 0;
function useBeat(id, packed) {
  beatRev += 1;
  if (!packed) { delete liveBeats[id]; delete decoded[id]; return; }
  packed.rev = beatRev;
  liveBeats[id] = packed;
  decoded[id] = packed;
}
function beat(id) {
  if (liveBeats[id]) return liveBeats[id];
  if (decoded[id]) return decoded[id];
  const D = root.EchoBeats, raw = D.data[id + (worn[id] ? '~' + worn[id] : '')], n = D.n * raw.beats, ch = {};
  D.channels.forEach((name, c) => {
    const a = new Float32Array(n), lo = raw.lo[c], hi = raw.hi[c];
    for (let i = 0; i < n; i++) a[i] = lo + (hi - lo) * LEVELS.indexOf(raw.s[c * n + i]) / 63;
    ch[name] = { a, lo, hi };
  });
  return (decoded[id] = { n, beats: raw.beats, beatSec: 0.8, hr: 75, rev: beatRev, ch });
}
function read(b, name, t) {
  const a = b.ch[name].a, n = b.n, x = (((t % b.beats) + b.beats) % b.beats) / b.beats * n, i = Math.floor(x), f = x - i, u = 1 - f;
  const A = a[(i - 1 + n) % n], B = a[i % n], C = a[(i + 1) % n], D = a[(i + 2) % n];
  return (u * u * u * A + (3 * f * f * f - 6 * f * f + 4) * B + (-3 * f * f * f + 3 * f * f + 3 * f + 1) * C + f * f * f * D) / 6;
}
const breath = t => 0.5 * (1 - Math.cos(TAU * t / BREATH));   // 0 at the end of breathing out, 1 at full inspiration

/* Lengths from volumes. The left ventricle is 4.9 cm across and 8.7 long at the normal 130 mL, and squeezes mostly
   across: its width goes as the volume to the 0.4 and its length to the 0.2, whose product is again the volume. */
const lvAcross = v => 4.9 * Math.pow(Math.max(12, v) / 130, 0.4), lvAlong = v => 8.7 * Math.pow(Math.max(12, v) / 130, 0.2);

function state(id, t, set) {
  const C = Object.assign({}, SHAPE, CASES[id] || CASES.normal, set), b = beat(CASES[id] ? id : 'normal');
  const at = name => read(b, name, t), top = name => b.ch[name].hi, f = ((t % 1) + 1) % 1, insp = breath(t);
  const v = at('vlv'), D = lvAcross(v), L = lvAlong(v), Dm = lvAcross(top('vlv')), Lm = lvAlong(top('vlv')), sq = 1 - D / Dm;
  const rv = Math.max(8, at('vrv')) / top('vrv'), systole = hump(f, 0.21, 0.33, 0.55, 0.70);
  const kick = 1 - 0.42 * hump(f, 0.80, 0.88, 0.95, 1.05);     // the valves drift half shut before the atrium kicks
  const dias = 1 - systole;
  /* utr below: the beat has the speed that the pressures either side of the tricuspid valve would drive, valve or none. What
     leaks back is what a shut one lets through. */
  const s = {
    D, L, pull: Lm - L, squeeze: sq,
    tS: C.tS * (1 + 1.25 * sq * C.thicken), tP: C.tP * (1 + 1.35 * sq * (1 - C.still)),
    lift: 0.75 * hump(f, 0.24, 0.52, 0.60, 0.82),              // the aortic root rides forward as the atrium fills
    /* The septum's place, toward the left ventricle above nought: it leans in as the patient breathes in and the right
       ventricle fills at the left's expense, and it is knocked to and fro as the two stop filling against a rigid sac. */
    sept: C.bounce * (0.55 * (insp - 0.35) * dias + 0.34 * hump(f, 0.70, 0.735, 0.75, 0.79) - 0.26 * hump(f, 0.78, 0.81, 0.83, 0.88)) + C.rvBig * 0.30 * hump(f, 0.40, 0.58, 0.72, 0.86),
    av: at('zav') * C.avOpen, mv: at('zmv') * C.mvOpen * kick, tv: at('ztv') * kick, pv: at('zpv'),
    ava: 4 * at('zav'), mva: 5 * at('zmv') * kick,               // cm² open, of a normal valve's four and five
    la: 3.7 * Math.pow(Math.max(18, at('vla')) / 106, 0.48) * C.laK, ra: 3.8 * Math.pow(Math.max(18, at('vra')) / 120, 0.5),
    rvD: 3.6 * Math.pow(top('vrv') / 150, 0.8) * Math.sqrt(rv), rvBow: (0.55 + 0.25 * C.rvBig) * rv + 0.05,
    tapse: (C.rvStill ? 0.55 : 1) * C.tapseK * 3.2 * (1 - rv), rvApexIn: C.rvStill * 0.38 * systole,
    insp, umv: at('umv'), uav: at('uav'), ulvot: C.sam ? Math.max(at('uav'), dagger(f)) : at('uav'), upv: at('upv'), utr: (C.rvBig || C.tr) ? at('utr') * smooth(1 - 2 * at('ztv')) : 0, utv: 0.45 * at('ztv') * hump(f, 0.68, 0.74, 0.80, 1.0),
    sam: C.sam * hump(f, 0.30, 0.44, 0.56, 0.64), rvIn: C.rvIn * hump(f, 0.68, 0.74, 0.82, 0.94), raIn: C.raIn * hump(f, 0.16, 0.24, 0.34, 0.48),
    avGap: C.avGap, flat: C.flat * mix(0.62, 0.95, systole),
    /* Each leak's own orifice, cm², so the shells closing in on it are the size PISA reads back (src/core/echoscan.js). */
    mero: ero(C, 'mitral'), aero: ero(C, 'aortic'), pero: ero(C, 'pulmonic'),
    ivcD: C.ivc[0], ivcC: C.ivc[1], hv: hepatic(C, f, insp), vein: C.prol || C.teth ? mix(0.45, -0.55, systole) : mix(0.42, 0.50, systole),
    asc: C.asc, avT: C.avT, bic: C.bic, mvT: C.mvT, dome: C.dome, prol: C.prol, teth: C.teth, bulge: C.bulge, eff: C.eff, peri: C.peri,
    spark: C.spark, ias: C.ias, smoke: C.smoke, spare: C.spare, still: C.still, rvBig: C.rvBig, low: C.low, deep: C.deep,
  };
  /* The outflow tract carries what goes through the valve, in a wider pipe: so its speed is the valve's by the ratio of the two. */
  { const open = narrowed(id).aortic || ((C.engine && C.engine.valves && C.engine.valves.aortic) || [4])[0]; s.ulv = Math.max(0, s.uav) * open * Math.max(0.3, at('zav')) / TRACT; }
  /* A narrowed valve opens to the area the engine was given, and is drawn to scale by it. */
  const valves = narrowed(id); if (valves.aortic) s.ava = valves.aortic * at('zav'); if (valves.mitral) s.mva = valves.mitral * at('zmv');
  return s;
}
/* Hepatic vein flow, toward the heart above nought: two waves forward, a little back with the atrium. Constriction sends
   the diastolic one back as the patient breathes out. */
function hepatic(C, f, insp) {
  const S = 0.50 * hump(f, 0.24, 0.36, 0.44, 0.62), D = 0.42 * hump(f, 0.68, 0.75, 0.80, 0.96), A = -0.16 * hump(f, 0.02, 0.08, 0.11, 0.19);
  return S * (1 - 0.35 * C.bounce) + D * (C.bounce ? mix(-1.05, 0.9, smooth(insp * 1.6 - 0.2)) : 1) + A;
}
const TRACT = Math.PI * 1.1 * 1.1;                           // cm²: an outflow tract 2.2 cm across, as echosigns.js measures it
/* The areas a recipe gives its narrowed valves, in cm²; 0 for a valve it leaves alone. */
function narrowed(id) {
  const v = ((CASES[id] || {}).engine || {}).valves || {};
  return { aortic: v.aortic && v.aortic[0] < 3 ? v.aortic[0] : 0, mitral: v.mitral && v.mitral[0] < 4 ? v.mitral[0] : 0 };
}

/* The regurgitant orifice a recipe gives a valve, cm²; 0 for one it leaves to its preset, which the colour draws as 0.45. */
function ero(C, valve) { const v = ((C.engine || {}).valves || {})[valve]; return v ? v[1] : 0; }

function blend(a, b, k) {
  if (k <= 0) return a; if (k >= 1) return b;
  const o = {}; for (const key in a) o[key] = mix(a[key], b[key], k); return o;
}

/* P at 0.07 of the beat, the QRS where the engine excites the ventricles, T as they relax. */
function ecg(f, low) {
  const g = (c, w, h) => h * Math.exp(-Math.pow((f - c) / w, 2)), q = 1 - 0.68 * (low || 0);
  return g(0.075, 0.027, 0.13) + (g(0.207, 0.008, -0.12) + g(0.225, 0.011, 1.05) + g(0.247, 0.010, -0.24)) * q + g(0.505, 0.055, 0.27 * (0.45 + 0.55 * q));
}

/* ── lines and outlines ───────────────────────────────────────────────────────────────────────────── */

/* A smooth line through the points, dense enough to be bent into the beam's own coordinates. */
function curve(P, closed, step) {
  const n = P.length, out = [], g = i => closed ? P[(i + n) % n] : P[clamp(i, 0, n - 1)], m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), k = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / (step || 0.25)));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t, q = h => 0.5 * (2 * b[h] + (c[h] - a[h]) * t + (2 * a[h] - 5 * b[h] + 4 * c[h] - d[h]) * t2 + (3 * b[h] - a[h] - 3 * c[h] + d[h]) * t3);
      out.push([q(0), q(1)]);
    }
  }
  if (!closed) out.push(P[n - 1]);
  return out;
}
/* A line given a thickness, w at its start and w2 at its end. */
function band(L, w, w2) {
  const n = L.length, a = [], b = [];
  for (let i = 0; i < n; i++) {
    const p = L[Math.max(0, i - 1)], q = L[Math.min(n - 1, i + 1)], dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 1;
    const h = mix(w, w2 === undefined ? w : w2, i / Math.max(1, n - 1)) / 2;
    a.push([L[i][0] - dy / d * h, L[i][1] + dx / d * h]); b.push([L[i][0] + dy / d * h, L[i][1] - dx / d * h]);
  }
  return a.concat(b.reverse());
}
function disc(x, y, r, ry, turn) {
  const o = [], c = Math.cos(turn || 0), s = Math.sin(turn || 0);
  for (let i = 0; i < 28; i++) { const a = i / 28 * TAU, u = Math.cos(a) * r, v = Math.sin(a) * (ry || r); o.push([x + u * c - v * s, y + u * s + v * c]); }
  return o;
}
/* An outline pushed out from its middle by w. */
function grow(P, w) {
  let sx = 0, sy = 0; P.forEach(q => { sx += q[0]; sy += q[1]; }); sx /= P.length; sy /= P.length;
  return P.map(q => { const dx = q[0] - sx, dy = q[1] - sy, d = Math.hypot(dx, dy) || 1; return [q[0] + dx / d * w, q[1] + dy / d * w]; });
}

/* A closed outline as a wall of width w, half of it to either side. */
const rim = (P, w) => band(P.concat([P[0]]), w);

/* A ventricle about an axis from its base (s = 0) to its apex (s = 1). l and r are the cavity's half-widths to the left
   and right of the axis as the picture shows it with the apex up; tl and tr the walls'. */
function profile(s) {
  return s < 0.36 ? 1 - 0.20 * Math.pow((0.36 - s) / 0.36, 1.8) : Math.pow(Math.max(0, 1 - Math.pow((s - 0.36) / 0.64, 2.35)), 0.52);
}
function ventricle(o) {
  const N = 26, ax = o.apex[0] - o.base[0], ay = o.apex[1] - o.base[1], L = Math.hypot(ax, ay), ux = ax / L, uy = ay / L;
  const pt = (s, h) => [o.base[0] + ux * s * L + uy * h, o.base[1] + uy * s * L - ux * h], inL = [], inR = [], outL = [], outR = [];
  for (let i = 0; i <= N; i++) {
    const s = 1 - Math.pow(1 - i / N, 1.7), p = o.profile(s), S = s * (1 + o.ta / L), q = Math.pow(profile(s), 0.92);
    inL.push(pt(s, o.l * p)); inR.push(pt(s, -o.r * p));
    outL.push(pt(S, (o.l + o.tl * o.thickAt(s)) * q)); outR.push(pt(S, -(o.r + o.tr) * q));
  }
  return { inL, inR, outL, outR, pt, endo: inL.concat(inR.slice().reverse()), epi: outL.concat(outR.slice().reverse()) };
}
/* One leaflet from its hinge to its tip, between where it lies shut and where it lies open. */
function leaflet(hinge, shut, open, m, belly) {
  const tip = lerp(shut, open, m), c = lerp(hinge, tip, 0.52); c[0] += belly[0] * m; c[1] += belly[1] * (1 - m);
  return { line: curve([hinge, c, tip], false, 0.12), tip };
}

/* ── PARASTERNAL LONG AXIS ── the probe over the right ventricle; the apex off to the left, the aorta and the left atrium
   to the right. Seen from the apex (apical), the same slice stands on end. */
function plax(p) {
  const S = [], put = (k, P, dx, dy) => S.push([k, P, dx || 0, dy || 0]), D = p.D, root = p.lift, eff = p.eff, tS = p.tS, tP = p.tP;
  const yc = 8.75, topIn = yc - D * 0.47 + p.sept, botIn = yc + D * 0.53, back = botIn + tP, septTop = topIn - tS;
  const baseX = 1.25 - p.pull, rvTop = p.apical ? septTop - 1.45 : 2.75, inv = p.rvIn;
  /* What lies round the heart: fat, and the sac, with fluid in it when there is some. */
  const sacT = rvTop - 0.18 - eff * 0.62, sacB = back + 0.10 + eff;
  put(K.FAT, curve([[-13, sacB + 0.1], [-7, sacB + 0.45], [-3, sacB + 0.62], [1.6, sacB + 0.62], [2.4, 13.4], [6.6, 13.6], [9.4, 12], [9.6, 8], [12, 5], [12, 1.8], [4, sacT - 0.55], [-3, sacT - 0.5], [-13, 3]], true, 0.4));
  put(eff > 0.12 ? K.FLUID : K.FAT, curve([[-12, sacT + 1.5], [-6, sacT + 0.25], [0, sacT], [4.2, sacT - 0.1], [7.8, sacT - 0.5], [11, 2.6], [11, 8], [7.9, 9.2], [6.4, 8.4], [2.2, 8.8], [1.9, sacB - 0.5 - eff * 0.4], [1.2, sacB], [-3, sacB + 0.02], [-7, sacB - 0.35], [-12, sacB - 1.55]], true, 0.35));
  /* The right ventricle, its free wall and its cavity down to the septum and the root. */
  const wall = curve([[-11, rvTop + 1.5], [-6, rvTop + 0.25 + inv * 0.4], [-2.4, rvTop + inv], [1.4, rvTop + inv * 0.5], [5, rvTop - 0.05], [9, rvTop - 0.3]], false, 0.3), under = wall.map(q => [q[0], q[1] + 0.42]);
  const tip = [-10.4, mix(topIn, botIn, 0.50)], far = [-10.4 - tS * 0.9, tip[1]];
  const septUp = curve([far, [-10.6 - tS * 0.4, mix(septTop, back, 0.30)], [-9.2, septTop + 1.05], [-7.8, septTop + 0.62], [-5.5, septTop + 0.18 - p.bulge * 0.10], [-3, septTop - p.bulge * 0.18], [-0.6, septTop + 0.02 - p.bulge * 0.12], [1.3, septTop + 0.22 - root * 0.5]], false, 0.3);
  const wide = p.asc - 3, rootTop = [[1.35, septTop + 0.26 - root * 0.5], [2.3, 5.05 - root], [3.4, 5.0 - root - wide * 0.1], [4.6, 4.95 - root - wide * 0.6], [6.4, 4.45 - root - wide * 0.75], [10, 3.2 - root - wide * 0.8]];
  put(K.MUSCLE, wall.concat(under.slice().reverse()), 0, rvTop - 2.7 + inv * 0.3);
  put(K.BLOOD, under.concat(curve(rootTop, false, 0.3).reverse(), septUp.slice().reverse()));
  /* The left ventricle: septum in front, posterior wall behind, the cavity between. */
  const septLow = curve([tip, [-10.1, mix(topIn, botIn, 0.38)], [-9.2, mix(topIn, botIn, 0.265)], [-7.6, mix(topIn, botIn, 0.155)], [-6, mix(topIn, botIn, 0.08)], [-3.6, topIn + 0.05 + p.bulge * 0.35], [-1.6, topIn + p.bulge * 0.62], [0.1, topIn + 0.02 + p.bulge * 0.55], [1.5, topIn + 0.18 - root * 0.45]], false, 0.25);
  const pwTop = curve([tip, [-10.1, mix(topIn, botIn, 0.62)], [-9.2, mix(topIn, botIn, 0.735)], [-7.6, mix(topIn, botIn, 0.85)], [-6, mix(topIn, botIn, 0.93)], [-3.4, botIn], [-1.2, botIn + 0.02], [baseX - 0.1, botIn + 0.12]], false, 0.25);
  const pwBot = curve([far, [-10.6 - tS * 0.4, mix(septTop, back, 0.70)], [-9.2, back - 1.05], [-7.8, back - 0.62], [-6, back - 0.25], [-3.4, back], [-1.2, back + 0.03], [baseX, back + 0.05], [baseX + 0.7, back - 0.15]], false, 0.25);
  const along = -p.pull * 0.4;
  put(K.MUSCLE, septUp.concat(septLow.slice().reverse()), along, (topIn - 6.3) * 0.6);
  put(K.MUSCLE, pwTop.concat(pwBot.slice().reverse()), along, (botIn - 11.3) * 0.7);
  put(K.BLOOD, septLow.concat([[baseX + 0.9, 8.2 - root * 0.6], [baseX, botIn - 0.1]], pwTop.slice().reverse()));
  /* The aortic root, and the left atrium behind it. an: where the front mitral leaflet hangs from the root. */
  const an = [baseX + 0.55, 8.35 - root * 0.75], la = p.la, laTop = 8.85 - root * 0.7, laB = laTop + la, out = (la - 3.6) * 0.4;
  const top = curve(rootTop, false, 0.25), low = curve([an, [2.7, 8.45 - root * 0.8], [3.7, 8.2 - root * 0.85], [4.7, 7.95 - root * 0.9 + wide * 0.35], [6.6, 7.35 - root * 0.9 + wide * 0.6], [10, 6.0 - root * 0.9 + wide * 0.7]], false, 0.25);
  const atrium = curve([[an[0] + 0.05, laTop + 0.05], [2.8, laTop + 0.06], [4.4, laTop - 0.1], [6.0, laTop - 0.1 + la * 0.06], [6.9 + out, laTop + la * 0.4], [6.2 + out, laTop + la * 0.84], [4.1, laB], [2.3, laB - 0.12], [baseX + 0.35, Math.min(laB - 0.5, back - 0.35)], [baseX + 0.05, 10.2]], true, 0.25);
  put(K.MUSCLE, curve([[1.2, 8.3 - root * 0.6], [4, laTop - 0.4], [6.6, laTop - 0.4], [7.6 + out, laTop + la * 0.4], [6.6 + out, laTop + la * 0.95], [4.1, laB + 0.32], [1.9, laB + 0.25], [baseX, back]], true, 0.3));
  put(K.SMOKE, atrium);
  put(K.BLOOD, top.concat(low.slice().reverse()));
  put(K.VALVE, band(top, 0.20), 0, -root); put(K.VALVE, band(low, 0.20), 0, -root);
  put(K.VALVE, band(curve([an, [an[0] - 0.05, an[1] + 0.45], [an[0] + 0.05, laTop + 0.3]], false, 0.2), 0.24), 0, -root);
  if (!p.apical) { const y = Math.max(14.35, laB + 1.5); put(K.VALVE, disc(2.7, y, 1.22)); put(K.BLOOD, disc(2.7, y, 1.02)); }   // the descending aorta
  put(K.PERI, band(curve([[-11, sacB - 1.45], [-7, sacB - 0.35], [-3, sacB + 0.04], [baseX + 0.1, sacB + 0.1]], false, 0.25), 0.16 + p.peri * 0.32));
  /* Two of the aortic cusps. Shut, each bellies back and they meet in the middle; open, they lie along the walls; stiff
     ones stay domed with a slit between them; and while the valve leaks there is a gap where they should meet. */
  const ho = [baseX + 0.38, topIn + 0.12 - root * 0.45], hn = [an[0] + 0.02, an[1] - 0.02], mid = lerp(ho, hn, 0.5), meet = [mid[0] + 1.02, mid[1] - 0.05], cw = 0.15 + p.avT * 0.24, o = p.av, leak = 0.23 * smooth(-p.uav - 0.3);
  const cusp = (h, w) => { const apart = leak / Math.hypot(h[0] - mid[0], h[1] - mid[1]), lead = lerp([meet[0] + (h[0] - mid[0]) * apart, meet[1] + (h[1] - mid[1]) * apart], w, o); return curve([h, lerp([mix(h[0], meet[0], 0.62) + 0.22, mix(h[1], meet[1], 0.36)], lerp(h, w, 0.5), o), lead, [lead[0] + 0.34 * (1 - o), lead[1]]], false, 0.12); };
  const ak = p.avT > 0.5 ? K.CALC : K.VALVE;
  put(ak, band(cusp(ho, [ho[0] + 1.45, ho[1] - 0.18]), cw * 0.9, cw * 1.2)); put(ak, band(cusp(hn, [hn[0] + 1.5, hn[1] - 0.12]), cw * 0.9, cw * 1.2));
  /* The mitral valve: both hinges, where the tips meet, and where each lies open. */
  const pn = [baseX - 0.05, botIn + 0.02], m = p.mv, mw = 0.13 + p.mvT * 0.17, coapt = [baseX - 0.62 - p.teth * 0.9, mix(an[1], pn[1], 0.62)];
  const aOpen = [baseX - 2.05, Math.max(topIn + 0.62, septLow[Math.round(septLow.length * 0.86)][1] + 0.5)], pOpen = [baseX - 1.05, botIn - 0.42];
  let aTip = lerp(coapt, aOpen, m), pTip = lerp([coapt[0] + 0.02, coapt[1] + 0.05], pOpen, m * (1 - p.dome * 0.85));
  let aMid = lerp([mix(an[0], coapt[0], 0.5) + 0.18, mix(an[1], coapt[1], 0.45)], [mix(an[0], aOpen[0], 0.55), mix(an[1], aOpen[1], 0.30) - 0.25], m);
  if (p.dome > 0) { const d = [baseX - 1.35, mix(coapt[1], aOpen[1], 0.30)]; aTip = lerp(aTip, lerp(coapt, d, m), p.dome); aMid = lerp(aMid, [mix(an[0], d[0], 0.62) - 0.35 * m, mix(an[1], d[1], 0.18) - 0.75 * m], p.dome * m); }
  if (p.sam > 0) { aTip = lerp(aTip, [baseX - 1.25, topIn + p.bulge * 0.62 + 0.16], p.sam); aMid = lerp(aMid, [baseX - 0.35, mix(an[1], coapt[1], 0.35)], p.sam); }
  if (p.prol > 0) { const s = p.prol * (1 - m); aMid = lerp(aMid, [an[0] + 0.85, mix(an[1], pn[1], 0.42)], s); aTip = lerp(aTip, [baseX + 0.35, mix(an[1], pn[1], 0.66)], s); pTip = lerp(pTip, [baseX - 0.42, mix(an[1], pn[1], 0.74)], s); }
  const pMid = lerp(pn, pTip, 0.5); pMid[0] -= 0.1;
  put(K.CHORD, band(curve([aTip, [aTip[0] - 1.1, mix(aTip[1], botIn - 0.9, 0.5)], [-3.3, botIn - 0.95]], false, 0.3), 0.06));
  put(K.CHORD, band(curve([pTip, [-2.2, botIn - 0.8], [-3.3, botIn - 0.75]], false, 0.3), 0.06));
  put(K.MUSCLE, curve([[-5.4, botIn + 0.1], [-4.5, botIn - 0.75], [-3.4, botIn - 1.05], [-2.9, botIn - 0.75], [-3.4, botIn + 0.1]], true, 0.25), 0, (botIn - 11.3) * 0.7);
  put(K.VALVE, band(curve([an, aMid, aTip], false, 0.12), mw * 0.9, mw)); put(K.VALVE, band(curve([pn, pMid, pTip], false, 0.12), mw));
  if (p.mvT > 0.3) { const mk = p.mvT > 0.6 ? K.CALC : K.VALVE; put(mk, disc(aTip[0], aTip[1], 0.10 + p.mvT * 0.16)); put(mk, disc(pTip[0], pTip[1], 0.10 + p.mvT * 0.15)); }
  /* The blood. */
  const flow = [], hole = lerp(aTip, pTip, 0.5), gap = Math.hypot(aTip[0] - pTip[0], aTip[1] - pTip[1]) / 2;
  if (p.umv > 0.1) flow.push({ line: [[5.4, laTop + la * 0.55], [2.6, 10.0], hole, [hole[0] - 2.2, hole[1] - 0.1], [hole[0] - 5.0, hole[1] - 0.4]], w: [la * 0.40, 1.55, Math.max(0.3, gap), 1.45, 1.1], v: p.umv, jet: smooth((p.umv - 1.6) / 0.6), at: 2 });
  /* Out through the aortic valve; and faster, and turbulent from the outflow tract on, where the leaflet crowds it. */
  const uo = p.ulvot;
  if (uo > 0.1) flow.push({ line: [[-3.6, 8.5], [-0.6, 7.6], [ho[0] + 0.15, mid[1]], [meet[0] + 0.1, meet[1]], [5.2, 6.35 - root], [9, 5.0 - root]], w: [1.4, 1.1, mix(0.95, 0.35, p.sam), mix(0.26, 0.95, o), 1.2, 1.3], v: uo, jet: smooth((uo - 2) / 0.8), at: p.sam > 0.1 ? 2 : 3 });
  /* Aortic regurgitation runs back into the ventricle in diastole, toward the apex on this view. */
  if (p.uav < -0.2) flow.push({ line: [meet, [meet[0] - 1.4, meet[1] + 1.1], [-3.2, 9.4], [-4.6, 10.2]], w: [0.22, 0.5, 0.85, 0.7], v: -p.uav, jet: 1, at: 0, shell: true, ero: p.aero });
  if (p.umv < -0.2) flow.push({ line: p.prol > 0.4 ? [hole, [2.4, 11.6], [4.2, 12.1], [6.0, laB - 0.6]] : p.sam > 0.05 ? [hole, [2.2, 11.2], [3.8, 11.9], [5.0, laB - 0.7]] : [hole, [2.6, 10.6], [4.4, 10.7], [6.1, 10.8]], w: [0.24, 0.55, 0.9, 0.7], v: -p.umv, jet: 1, at: 0, shell: true, ero: p.mero });
  if (p.sam > 0.15) flow.push({ line: [hole, [2.2, 11.2], [3.6, 11.9], [4.8, laB - 0.7]], w: [0.18, 0.45, 0.7, 0.5], v: 4.5 * p.sam, jet: 1, at: 0 });
  return { shapes: S, flow, depth: 16, chest: 2.3,
    labels: [['RV', -1.2, (rvTop + septTop) / 2 + 0.3], ['LV', -4.4, yc + 0.1], ['Ao', 5.2, 6.35 - root], ['LA', 4.3, laTop + la * 0.55]],
    marks: { av: [meet[0] - 0.1, meet[1], 1.35], septum: [-2.6, topIn - tS / 2 + p.bulge * 0.2, Math.max(0.9, tS * 0.75)], wall: [-2.4, botIn + tP / 2, Math.max(0.8, tP * 0.75)], aorta: [4.8, 6.3 - root, 1.8], mv: [hole[0] + 0.2, hole[1] - 0.3, 1.5], la: [4.3, laTop + la * 0.5, la * 0.55], sam: [baseX - 0.9, topIn + 0.7, 1.2], jet: [3.6, 11.8, 1.6], arjet: [-3.4, 9.6, 1.5], fluid: [-3, back + 0.1 + eff / 2, 1.0], outflow: [ho[0], mid[1], 1.2] },
    ghost: [septLow, pwTop, septUp, pwBot, atrium] };
}

/* ── APICAL ── the apex at the top. Four chambers, the left heart on the right; `five` tips the aortic root into view
   between the septum and the mitral valve; `two` turns past the right heart altogether. */
function apical(p, kind) {
  const S = [], put = (k, P, dx, dy) => S.push([k, P, dx || 0, dy || 0]), two = kind === 2, five = kind === 5, H = p.D / 2, L = p.L, hr = H * (five ? 1.06 : 0.98), D = 17 + Math.round(p.deep);
  const apex = [two ? 0.35 : 1.0, 2.55], tilt = two ? 0 : 0.09, base = [apex[0] + Math.sin(tilt) * L + 0.35, apex[1] + Math.cos(tilt) * L];
  const prof = s => profile(s) * (1 + p.spare * p.squeeze * 0.57 * (0.55 - s));    // spared: the base stays wide, the apex shuts
  const V = ventricle({ base, apex, l: H - p.sept, r: hr, tl: p.tS, tr: p.tP, ta: Math.min(1.0, p.tP * 0.85), profile: prof, thickAt: s => 1 + p.bulge * 0.75 * Math.exp(-Math.pow((s - 0.30) / 0.24, 2)) });
  const cx = V.pt(0, H + p.tS * 0.45 - p.sept), ow = five ? 1.95 : 0, moved = -p.pull * 0.5;   // the crux; the outflow tract's width
  /* The right ventricle lies along the septum, and its valve sits nearer the apex than the mitral does. */
  const R = p.rvD, reach = 0.74 + p.rvBig * 0.20, onSept = s => V.pt(s, (H - p.sept) * prof(s) + p.tS * 0.98);
  const tl = [cx[0] - R, cx[1] - 0.35 - p.tapse], tv = [cx[0] - 0.12, cx[1] - 0.55 - p.tapse * 0.1], ra0 = onSept(reach), bow = p.rvBow;
  const free = curve([tl, [mix(tl[0], ra0[0], 0.20) - bow * 0.95, mix(tl[1], ra0[1], 0.24)], [mix(tl[0], ra0[0], 0.46) - bow * 1.05 + p.rvIn * 1.3, mix(tl[1], ra0[1], 0.52)], [mix(tl[0], ra0[0], 0.78) - bow * 0.55 + p.rvApexIn, mix(tl[1], ra0[1], 0.82)], [ra0[0] - 0.12, ra0[1] + 0.1]], false, 0.25);
  const sl = []; for (let i = 0; i <= 14; i++) sl.push(onSept((1 - i / 14) * reach * 0.985));
  const cavity = free.concat(sl, [tv]), freeOut = free.map((q, i) => { const a = free[Math.max(0, i - 1)], b = free[Math.min(free.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] + (b[1] - a[1]) / d * 0.42, q[1] - (b[0] - a[0]) / d * 0.42]; });
  /* The atria. */
  const ml = V.pt(0, -hr * prof(0)), mc = lerp([cx[0] + ow, cx[1]], ml, 0.5), lw = Math.max(p.la * 0.98, (ml[0] - cx[0] - ow) * 0.90), ll = Math.max(p.la * 1.16, lw), rw = Math.max(p.ra, (cx[0] - tl[0]) * 0.78), rl = Math.max(p.ra * 1.04, rw * 0.9), rc = lerp(cx, tl, 0.52), inv = p.raIn * rw;
  const la = curve([[cx[0] + 0.30 + ow, cx[1] + 0.25], [Math.max(mc[0] - lw * 0.46, cx[0] + (five ? 2.25 : -9)), cx[1] + ll * 0.42], [Math.max(mc[0] - lw * 0.34, cx[0] + (five ? 2.3 : -9)), cx[1] + ll * 0.86], [mc[0] + lw * 0.06, cx[1] + ll], [mc[0] + lw * 0.45, cx[1] + ll * 0.82], [mc[0] + lw * 0.54, cx[1] + ll * 0.40], [ml[0] - 0.02, ml[1] + 0.2]], true, 0.25);
  const ra = curve([[cx[0] - 0.28, cx[1] + 0.25], [rc[0] + rw * 0.42, cx[1] + rl * 0.45], [rc[0] + rw * 0.30, cx[1] + rl * 0.86], [rc[0] - rw * 0.10, cx[1] + rl], [rc[0] - rw * 0.46 + inv * 0.30, cx[1] + rl * 0.80], [rc[0] - rw * 0.56 + inv * 0.62, cx[1] + rl * 0.42], [tl[0] + 0.05, tl[1] + 0.3]], true, 0.25);
  /* Round the heart: its outline, the sac, and what is in it. */
  const f3 = freeOut[Math.round(freeOut.length * 0.3)], f6 = freeOut[Math.round(freeOut.length * 0.62)];
  const outline = curve(two ? [[apex[0], apex[1] - 0.95], V.outR[14], V.outR[6], V.outR[0], [mc[0] + lw * 0.66, cx[1] + ll * 0.5], [mc[0] + lw * 0.2, cx[1] + ll + 0.5], [mc[0] - lw * 0.35, cx[1] + ll + 0.35], [mc[0] - lw * 0.66, cx[1] + ll * 0.5], V.outL[0], V.outL[6], V.outL[14]]
    : [[apex[0] - 0.3, apex[1] - 0.95], V.outR[14], V.outR[6], V.outR[0], [mc[0] + lw * 0.66, cx[1] + ll * 0.5], [mc[0] + lw * 0.2, cx[1] + ll + 0.5], [cx[0], cx[1] + Math.max(ll, rl) + 0.3], [rc[0] - rw * 0.2, cx[1] + rl + 0.45], [rc[0] - rw * 0.68, cx[1] + rl * 0.5], [tl[0] - 0.5, tl[1]], f3, f6, freeOut[freeOut.length - 1]], true, 0.35);
  const sac = grow(outline, 0.22 + p.eff);
  put(K.FAT, grow(sac, 0.55)); put(K.PERI, grow(sac, 0.16 + p.peri * 0.3)); put(K.FLUID, sac); if (p.eff < 0.15) put(K.FAT, grow(outline, 0.1));
  put(K.MUSCLE, rim(la, 0.52)); if (!two) { put(K.MUSCLE, rim(ra, 0.50)); put(K.MUSCLE, free.concat(freeOut.slice().reverse())); }
  put(K.MUSCLE, V.epi, 0, moved); if (!two) put(K.BLOOD, cavity); put(K.SMOKE, la); if (!two) put(K.BLOOD, ra); put(K.BLOOD, V.endo);
  /* A pulmonary vein, into the back of the left atrium. */
  const v0 = [mc[0] + lw * 0.24, cx[1] + ll * 0.90], v1 = [mc[0] + lw * 0.46, Math.min(cx[1] + ll * 0.90 + 0.55, D - 1.15)]; if (!five) put(K.BLOOD, band([v0, lerp(v0, v1, 0.5), v1], 0.62, 0.52));
  /* Blood runs on through an open valve; the leaflets are laid over it. */
  put(K.BLOOD, [[cx[0] + 0.3 + ow, cx[1] - 0.5], [ml[0] - 0.12, ml[1] - 0.5], [ml[0] - 0.15, ml[1] + 0.55], [cx[0] + 0.32 + ow, cx[1] + 0.55]]);
  if (!two) put(K.BLOOD, [[cx[0] - 0.28, cx[1] - 0.95], [tl[0] + 0.12, tl[1] - 0.45], [tl[0] + 0.15, tl[1] + 0.6], [cx[0] - 0.28, cx[1] + 0.45]]);
  const it = 0.18 + p.ias; if (!two) put(K.VALVE, band(curve([[cx[0], cx[1] - 0.15], [cx[0] + 0.02, cx[1] + 1.4], [cx[0] - 0.02, cx[1] + Math.min(ll, rl) * 0.96]], false, 0.25), it, it * 1.5));
  put(K.VALVE, disc(cx[0], cx[1] - 0.12, 0.26)); put(K.VALVE, disc(ml[0] + 0.12, ml[1], 0.24)); if (!two) put(K.VALVE, disc(tl[0] - 0.05, tl[1] + 0.05, 0.22));
  if (!two) put(K.MUSCLE, band(curve([onSept(0.42), lerp(onSept(0.42), free[Math.round(free.length * 0.62)], 0.55), free[Math.round(free.length * 0.66)]], false, 0.25), 0.24));   // the moderator band
  /* The valves. */
  const m = p.mv, h1 = [cx[0] + 0.16 + ow, cx[1] - 0.12], h2 = [ml[0] - 0.02, ml[1] - 0.02], co = [mix(h1[0], h2[0], 0.56), mix(h1[1], h2[1], 0.5) - 0.62 - p.teth * 0.8], mw = 0.12 + p.mvT * 0.17;
  const A = leaflet(h1, co, [mix(h1[0], h2[0], mix(0.20, 0.42, p.dome)), h1[1] - mix(2.15, 1.75, p.dome)], m, [-0.18 - p.dome * 0.35, 0.22]), P = leaflet(h2, [co[0] + 0.05, co[1]], [mix(h2[0], h1[0], mix(0.14, 0.38, p.dome)), h2[1] - mix(1.35, 1.5, p.dome)], m, [0.14 + p.dome * 0.2, 0.2]);
  const t1 = [cx[0] - 0.14, cx[1] - 0.5 - p.tapse * 0.12], t2 = [tl[0] + 0.05, tl[1]], tc = [mix(t1[0], t2[0], 0.45), mix(t1[1], t2[1], 0.5) - 0.42];
  const T1 = leaflet(t1, tc, [mix(t1[0], t2[0], 0.12), t1[1] - 1.35], p.tv, [0.05, 0.15]), T2 = leaflet(t2, [tc[0] - 0.05, tc[1]], [mix(t2[0], t1[0], 0.16), t2[1] - 1.9], p.tv, [-0.1, 0.15]);
  const pap = V.pt(0.60, -H * 0.62); put(K.MUSCLE, curve([V.pt(0.78, -H * 0.72), V.pt(0.66, -H * 0.42), V.pt(0.55, -H * 0.55), V.pt(0.55, -H * 0.99)], true, 0.25), 0, moved);
  [A, P].forEach(q => { put(K.CHORD, band(curve([q.tip, lerp(q.tip, pap, 0.5), pap], false, 0.3), 0.05)); });
  [A, P].forEach(q => { put(K.VALVE, band(q.line, mw, mw * (1 + p.mvT * 0.8))); }); if (!two) [T1, T2].forEach(q => { put(K.VALVE, band(q.line, 0.11)); });
  let av = null;
  if (five) {
    const a = [cx[0] + 0.05, cx[1] - 0.25], b = [cx[0] + ow + 0.02, cx[1] - 0.18], w = 0.13 + p.avT * 0.22, k = p.avT > 0.5 ? K.CALC : K.VALVE; av = [mix(a[0], b[0], 0.5), cx[1] + 0.85];
    const L1 = curve([a, [cx[0] - 0.16, cx[1] + 1.0], [cx[0], cx[1] + 2.2], [cx[0] + 0.15, cx[1] + 3.7]], false, 0.25), L2 = curve([b, [cx[0] + ow + 0.24, cx[1] + 1.0], [cx[0] + ow + 0.10, cx[1] + 2.2], [cx[0] + ow + 0.3, cx[1] + 3.6]], false, 0.25);
    put(K.BLOOD, L1.concat(L2.slice().reverse())); put(K.BLOOD, [[a[0] + 0.1, a[1] - 0.7], [b[0] - 0.1, b[1] - 0.7], [b[0] - 0.05, b[1] + 0.4], [a[0] + 0.05, a[1] + 0.4]]); put(K.VALVE, band(L1, 0.2)); put(K.VALVE, band(L2, 0.2));
    [[a, [cx[0] + 0.12, cx[1] + 1.25]], [b, [cx[0] + ow - 0.08, cx[1] + 1.25]]].forEach(z => { const part = p.avGap / 2 * (1 - p.av) * (z[0] === a ? -1 : 1), tip = lerp([av[0] + part, av[1]], z[1], p.av); put(k, band(curve([z[0], lerp([mix(z[0][0], av[0], 0.36), mix(z[0][1], av[1], 0.75)], lerp(z[0], z[1], 0.5), p.av), tip, [tip[0], tip[1] + 0.25 * (1 - p.av)]], false, 0.12), w)); });
  }
  /* The blood. */
  const flow = [], hole = lerp(A.tip, P.tip, 0.5), th = lerp(T1.tip, T2.tip, 0.5), gap = Math.abs(P.tip[0] - A.tip[0]) / 2;
  if (p.umv > 0.1) flow.push({ line: [[mc[0], cx[1] + ll * 0.80], [mc[0], cx[1] + 0.8], hole, V.pt(0.42, -0.1), V.pt(0.80, 0)], w: [lw * 0.46, 1.6, Math.max(0.28, gap), 1.5, 1.0], v: p.umv, jet: smooth((p.umv - 1.6) / 0.6), at: 2 });
  if (!two && p.utv > 0.08) flow.push({ line: [[rc[0], cx[1] + rl * 0.8], [rc[0], cx[1] + 0.5], th, [th[0] + 0.4, th[1] - 2.4]], w: [rw * 0.36, 1.2, 1.0, 0.7], v: p.utv, jet: 0, at: 2 });
  if (p.umv < -0.2) flow.push({ line: p.prol > 0.4 ? [hole, [ml[0] - 0.6, cx[1] + 1.2], [ml[0] + 0.1, cx[1] + 2.8], [mc[0] + lw * 0.2, cx[1] + ll * 0.86]] : [hole, [mc[0], cx[1] + 1.1], [mc[0] - 0.1, cx[1] + 2.6], [mc[0], cx[1] + ll * 0.88]], w: [0.22, 0.6, 1.0, 0.8], v: -p.umv, jet: 1, at: 0, shell: true, ero: p.mero });
  if (!two && p.utr > 0.5) flow.push({ line: [th, [rc[0] + 0.3, cx[1] + 0.9], [rc[0] + 0.3, cx[1] + rl * 0.72]], w: [0.16, 0.45, 0.6], v: p.utr, jet: 1, at: 0 });
  if (five && p.uav > 0.1) flow.push({ line: [V.pt(0.50, H * 0.30), [mix(cx[0], cx[0] + ow, 0.5), cx[1] - 1.0], [av[0], av[1] + 0.3], [av[0] + 0.1, cx[1] + 2.4], [av[0] + 0.25, cx[1] + 3.6]], w: [1.3, 1.05, mix(0.24, 0.9, p.av), 1.0, 1.1], v: p.uav, jet: smooth((p.uav - 2) / 0.8), at: 2 });
  if (five && p.uav < -0.2) flow.push({ line: [[av[0], av[1] + 0.2], V.pt(0.55, H * 0.45), V.pt(0.48, H * 0.15)], w: [0.22, 0.55, 0.8], v: -p.uav, jet: 1, at: 0, shell: true, ero: p.aero });
  if (!five && Math.abs(p.vein) > 0.05) flow.push(p.vein > 0 ? { line: [v1, v0, [v0[0] - 0.4, v0[1] - 1.0]], w: [0.24, 0.3, 0.42], v: p.vein, jet: 0, at: 1 } : { line: [[v0[0] - 0.3, v0[1] - 0.8], v0, v1], w: [0.40, 0.3, 0.24], v: -p.vein, jet: 0.15, at: 1 });
  const rvMid = [mix(tl[0], onSept(0.35)[0], 0.52), mix(tl[1], ra0[1], 0.38)], labels = [['LV'].concat(V.pt(0.45, 0)), ['LA', mc[0], cx[1] + ll * 0.58]];
  if (!two) labels.push(['RV'].concat(rvMid), ['RA', rc[0], cx[1] + rl * 0.58]); if (five) labels.push(['Ao', cx[0] + ow / 2 + 0.05, cx[1] + 2.4]);
  const thick = V.inL.map((q, i) => [q[0], q[1], i / (V.inL.length - 1)]).concat(V.inR.map((q, i) => [q[0], q[1], i / (V.inR.length - 1)]).reverse());
  return { shapes: S, flow, depth: D, chest: 1.5, labels, strain: thick,
    marks: { la: [mc[0], cx[1] + ll * 0.5, lw * 0.6], mv: [hole[0], hole[1] + 0.6, 1.4], rv: rvMid.concat(Math.max(1.4, R * 0.42)), rvfree: free[Math.round(free.length * 0.42)].concat(1.4), apex: [apex[0], apex[1] + 1.2, 1.7], septum: V.pt(0.42, H - p.sept + p.tS * 0.5).concat(1.3), ias: [cx[0], cx[1] + 1.6, 1.2], ra: [rc[0] - rw * 0.40, cx[1] + rl * 0.45, 1.4], vein: [v0[0] + 0.1, v0[1] + 0.3, 1.1], jet: [mc[0], cx[1] + 2.4, 1.7], annulus: [cx[0], cx[1] - 0.2, 0.9], tv: [th[0], cx[1] + 0.4, 1.2], av: av ? av.concat(1.3) : [0, 0, 0], lvot: av ? [av[0], av[1] - 1.5, 0.9] : [0, 0, 0] },
    ghost: two ? [V.endo, V.epi, la] : [V.endo, V.epi, cavity, la, ra] };
}

/* ── PARASTERNAL SHORT AXIS ── the left ventricle cut across, at the papillary muscles or at the mitral valve. Angles run
   clockwise from the right of the picture: 0 lateral, 90 behind, 270 in front. The right ventricle wraps the septum from
   145 to 305, and `flat` presses the septum to a chord: the D. */
const ring = (c, f, a0, a1, n) => { const o = []; for (let i = 0; i <= n; i++) { const a = mix(a0, a1, i / n), q = f(a); o.push([c[0] + Math.cos(a * DEG) * q, c[1] + Math.sin(a * DEG) * q]); } return o; };
function shortAxis(p, mitral) {
  const S = [], put = (k, P, dx, dy) => S.push([k, P, dx || 0, dy || 0]), R = p.D / 2 * (mitral ? 1.06 : 1), c = [1.0, 8.0 + p.eff * 0.1], face = 228, flat = p.flat;
  const toSept = a => Math.cos((a - face) * DEG);
  const inner = a => { const d = toSept(a); if (d <= 0.05 || flat <= 0) return R; const chord = R * mix(1, 0.42, flat) / d; return chord < R ? mix(R, chord, smooth((R - chord) / (0.25 * R)) * 0.6 + 0.4) : R; };
  const outer = a => inner(a) + mix(p.tP, p.tS, smooth((toSept(a) + 0.35) / 0.9)) * (1 + p.bulge * 0.10 * Math.max(0, Math.cos((a - 262) * DEG)));
  const W = p.rvD * (0.60 + p.rvBig * 0.12), rvW = a => outer(a) + Math.max(0.12, W * Math.pow(Math.max(0, Math.sin((a - 145) / 160 * Math.PI)), 0.75) - p.rvIn * 1.3 * Math.exp(-Math.pow((a - 235) / 26, 2)));
  const ext = a => (a >= 145 && a <= 305 ? Math.max(outer(a), rvW(a) + 0.42) : outer(a));
  if (p.eff > 0.12) { const e = a => ext(a) + p.eff * (0.85 + 0.25 * Math.sin(a * DEG)); put(K.PERI, ring(c, a => e(a) + 0.16, 0, 359, 90)); put(K.FLUID, ring(c, e, 0, 359, 90)); }
  else { put(K.FAT, ring(c, a => ext(a) + 0.35, 0, 359, 90)); put(K.PERI, band(ring(c, a => ext(a) + 0.12, 20, 160, 40), 0.13 + p.peri * 0.3)); }
  const rv = ring(c, rvW, 149, 301, 44).concat(ring(c, outer, 301, 149, 44)), epi = ring(c, outer, 0, 359, 72), endo = ring(c, inner, 0, 359, 72);
  put(K.MUSCLE, ring(c, ext, 0, 359, 90)); put(K.BLOOD, rv); put(K.MUSCLE, epi); put(K.BLOOD, endo);
  const on = (a, q) => [c[0] + Math.cos(a * DEG) * q, c[1] + Math.sin(a * DEG) * q], rvC = on(face, outer(face) + W * 0.45);
  const labels = [['LV', c[0], c[1]], ['RV', rvC[0], rvC[1]]], marks = { septum: on(face, inner(face) + p.tS / 2).concat(1.7), rv: rvC.concat(1.8), wall: on(60, inner(60) + p.tP / 2).concat(1.1) }, flow = [];
  if (!mitral) { [[38, 1], [142, 1.05]].forEach(z => { const q = on(z[0], inner(z[0]) - 0.42 * z[1]); put(K.MUSCLE, disc(q[0], q[1], 0.62 * z[1], 0.50 * z[1], z[0] * DEG)); }); return { shapes: S, flow, depth: 15, chest: 1.9, labels, marks, ghost: [endo, epi, rv] }; }
  /* The orifice: a wide smile when shut, a fish's mouth when open, drawn to scale. It is an ellipse of the area that is
     open, with the leaflets outside it. */
  const m = p.mv, mw = 0.15 + p.mvT * 0.22, w = mix(1.62, 1.05, p.dome) * R / 2.45, h = p.mva / (Math.PI * w), edge = h + mw / 2 * Math.min(1, m * 3), y0 = c[1] + 0.28, sag = 0.16 * (1 - Math.min(1, m * 2));
  const lip = d => curve([[c[0] - w - mw * 0.4, y0], [c[0] - w * 0.71, y0 + d * edge * 0.71 + sag], [c[0], y0 + d * edge + sag * 1.4], [c[0] + w * 0.71, y0 + d * edge * 0.71 + sag], [c[0] + w + mw * 0.4, y0]], false, 0.15);
  if (p.mvT > 0.3) { put(K.VALVE, band([[c[0] - inner(180) + 0.1, y0 - 0.1], [c[0] - w - 0.05, y0]], 0.3, 0.42)); put(K.VALVE, band([[c[0] + w + 0.05, y0], [c[0] + inner(0) - 0.1, y0 - 0.1]], 0.42, 0.3)); }
  put(K.VALVE, band(lip(-1), mw)); put(K.VALVE, band(lip(1), mw)); if (p.mvT > 0.6) { put(K.CALC, disc(c[0] - w - 0.2, y0, 0.24)); put(K.CALC, disc(c[0] + w + 0.2, y0, 0.24)); }
  if (p.umv > 0.1) flow.push({ line: [[c[0] - w * 0.8, y0], [c[0] + w * 0.8, y0]], w: [Math.max(0.12, h * 0.6), Math.max(0.12, h * 0.95), Math.max(0.12, h * 0.6)], v: p.umv, jet: smooth((p.umv - 1.6) / 0.6), at: 0, through: 1 });
  labels[0] = ['LV', c[0] - R * 0.55, c[1] - R * 0.62]; marks.mv = [c[0], y0, w + 0.55];
  return { shapes: S, flow, depth: 15, chest: 1.9, labels, marks, ghost: [endo, epi, rv], orifice: h > 0.02 ? disc(c[0], y0, w, h) : null };
}

/* ── SHORT AXIS AT THE AORTIC VALVE ── the valve in the middle; the right heart wraps over it from the tricuspid valve to
   the pulmonary artery, and the left atrium lies behind. */
function psaxAv(p) {
  const S = [], put = (k, P) => S.push([k, P, 0, 0]), c = [0.7, 7.0 - p.lift * 0.35], R = 1.62 + (p.asc - 3) * 0.12, la = p.la, ra = p.ra, laY = c[1] + R + la * 0.52, raC = [c[0] - 3.25, c[1] + 2.6];
  const left = curve([[c[0] - 0.9, c[1] + R * 0.92], [c[0] + 0.6, c[1] + R + 0.12], [c[0] + 1.75, c[1] + R * 0.95], [c[0] + Math.min(2.5, 0.95 + la * 0.36), laY - 0.15], [c[0] + 0.7 + la * 0.32, laY + la * 0.38], [c[0] + 0.4, laY + la * 0.50], [c[0] - 1.0, laY + la * 0.36], [c[0] - 1.45, laY - 0.3]], true, 0.25);
  const right = curve([[c[0] - R - 0.05, c[1] + 0.85], [c[0] - 1.35, c[1] + R + 0.3], [c[0] - 1.75, raC[1] + ra * 0.35], [raC[0], raC[1] + ra * 0.52], [raC[0] - ra * 0.46, raC[1] + 0.2], [raC[0] - ra * 0.42, c[1] + 0.95]], true, 0.25);
  const W = p.rvD * 0.62, top = c[1] - R - 0.35, rv = curve([[raC[0] - ra * 0.40, c[1] + 0.75], [c[0] - 4.1, c[1] - 1.2], [c[0] - 2.3, top - W * 0.62], [c[0], top - W * 0.95], [c[0] + 2.4, top - W * 0.58], [c[0] + 4.05, c[1] - 1.2]], false, 0.25)
    .concat(curve([[c[0] + 2.2, c[1] - 0.85], [c[0] + 1.25, c[1] - R * 0.82], [c[0], c[1] - R - 0.12], [c[0] - 1.25, c[1] - R * 0.86], [c[0] - R - 0.08, c[1] + 0.35]], false, 0.2));
  put(K.FAT, grow(rv, 0.85)); put(K.FAT, grow(right, 0.7)); put(K.FAT, grow(left, 0.75)); put(K.MUSCLE, grow(rv, 0.42)); put(K.MUSCLE, grow(right, 0.26)); put(K.MUSCLE, grow(left, 0.28));
  /* The pulmonary trunk, from its valve down the far side of the aorta, with a wall and a little fat between it and the left atrium. */
  const pa = [[c[0] + 3.12, c[1] - 1.05], [c[0] + 3.68, c[1] + 0.7], [c[0] + 3.55, c[1] + 2.2]], end = pa[2], trunk = curve(pa, false, 0.2);
  put(K.FAT, band(trunk, 2.7, 3.0)); put(K.FAT, disc(end[0], end[1], 1.5)); put(K.VALVE, band(trunk, 1.98, 2.12)); put(K.VALVE, disc(end[0], end[1], 1.06)); put(K.BLOOD, band(curve([[pa[0][0] - 0.1, pa[0][1] - 0.35]].concat(pa), false, 0.2), 1.68, 1.84)); put(K.BLOOD, disc(end[0], end[1], 0.92));
  put(K.BLOOD, rv); put(K.BLOOD, right); put(K.SMOKE, left);
  const q = p.pv, a = [c[0] + 2.2, c[1] - 0.85], b = [c[0] + 4.05, c[1] - 1.2], shut = [c[0] + 3.27, c[1] - 0.5];
  [[a, 0.24, 0.44], [b, 0.06, 0.10]].forEach(([h0, x1, x2]) => put(K.VALVE, band(curve([h0, lerp(lerp(h0, shut, 0.5), [h0[0] + x1, h0[1] + 0.75], q), lerp(shut, [h0[0] + x2, h0[1] + 1.3], q)], false, 0.15), 0.10)));
  const t = p.tv, tA = [c[0] - R - 0.1, c[1] + 0.6], tB = [raC[0] - ra * 0.38, c[1] + 0.9], tm = [mix(tA[0], tB[0], 0.45), c[1] + 0.95];
  put(K.VALVE, band(curve([tA, lerp(lerp(tA, tm, 0.5), [tA[0] - 0.35, tA[1] - 0.7], t), lerp(tm, [tA[0] - 0.55, tA[1] - 1.35], t)], false, 0.15), 0.10)); put(K.VALVE, band(curve([tB, lerp(lerp(tB, tm, 0.5), [tB[0] + 0.35, tB[1] - 0.8], t), lerp(tm, [tB[0] + 0.5, tB[1] - 1.5], t)], false, 0.15), 0.10));
  put(K.VALVE, disc(c[0], c[1], R + 0.17)); put(K.BLOOD, disc(c[0], c[1], R));
  /* The cusps, two or three. com: where they meet the wall, at the back and to either side in front. Each has drawn back
     from the middle far enough to leave the open area between them, its own thickness outside that; stiff cusps are
     joined for part of the way in. So the hole is to scale, as the mitral one is. */
  const on = (d, r) => [c[0] + Math.cos(d * DEG) * r, c[1] + Math.sin(d * DEG) * r], w = 0.11 + p.avT * 0.26, k = p.avT > 0.5 ? K.CALC : K.VALVE, com = p.bic > 0.5 ? [28, 212] : [90, 212, 328], n = com.length;
  const reach = R * (1 - p.avT * 0.30), open = p.av > 0.02 || p.avGap > 0, h = Math.min(R * 0.72, Math.max(p.ava, Math.PI * p.avGap * p.avGap / 4) / (n * reach * Math.sin(Math.PI / n))), hole = [];
  com.forEach((z, i) => {
    const y = com[(i + 1) % n] + (com[(i + 1) % n] <= z ? 360 : 0), m = (z + y) / 2, d = h + (open ? w / 2 : 0), p0 = on(z, reach), p1 = on(y, reach), hub = on(m, d), bow = Math.min(0.5, h * 0.35), bx = Math.cos(m * DEG) * bow, by = Math.sin(m * DEG) * bow, q0 = lerp(p0, hub, 0.5), q1 = lerp(hub, p1, 0.5);
    put(k, band(curve([on(z, R), p0, [q0[0] + bx, q0[1] + by], hub, [q1[0] + bx, q1[1] + by], p1, on(y, R)], false, 0.12), w)); hole.push(p0, on(m, h));
  });
  if (p.bic > 0.5) put(k, band([on(300, R), on(300, R * 0.5)], w * 0.9));                                  // the seam where two cusps never parted
  if (p.avT > 0.5) com.forEach(z => { const e = on(z, R * 0.84); put(k, disc(e[0], e[1], 0.19)); });
  const it = 0.16 + p.ias; put(K.VALVE, band(curve([[c[0] - 1.05, c[1] + R * 0.86], [c[0] - 1.55, c[1] + R + 1.1], [c[0] - 1.6, laY + la * 0.30]], false, 0.2), it, it * 1.4));
  const flow = [];
  if (p.upv > 0.1) flow.push({ line: [[c[0] + 0.6, c[1] - R - 1.0]].concat(pa), w: [0.9, 0.82, 0.86, 0.9], v: p.upv, jet: smooth((p.upv - 1.6) / 0.6), at: 1 });
  if (p.upv < -0.2) flow.push({ line: [pa[0] || [c[0] + 2.2, c[1] + 0.6], [c[0] - 1.6, c[1] - R - 0.4]], w: [0.28, 0.7], v: -p.upv, jet: 1, at: 0, shell: true, ero: p.pero });
  if (p.uav > 0.15) flow.push({ line: [[c[0] - 0.05, c[1]], [c[0] + 0.05, c[1]]], w: [Math.max(0.2, h * 0.9), Math.max(0.2, h * 0.9)], v: p.uav, jet: smooth((p.uav - 2) / 0.8), at: 0, through: -1 });
  return { shapes: S, flow, depth: 15, chest: 1.7, labels: [['Ao', c[0] - 0.02, c[1] - 0.85], ['LA', c[0] + 0.6, laY + 0.1], ['RA', raC[0] - 0.1, raC[1] + 0.1], ['RV', c[0] - 2.2, c[1] - R - 0.45], ['PA', c[0] + 3.6, c[1] + 1.4]],
    marks: { av: [c[0], c[1], R + 0.45], la: [c[0] + 0.6, laY, la * 0.55], ias: [c[0] - 1.5, c[1] + R + 0.9, 1.0], pa: [c[0] + 3.6, c[1] + 1.4, 1.3] }, ghost: [disc(c[0], c[1], R), left, right, rv], orifice: open ? hole : null };
}

/* ── SUBCOSTAL, along the vena cava ── the liver in front, the head to the right, so the vein opens there into the right
   atrium; a hepatic vein joins it just before. */
function ivc(p) {
  const S = [], put = (k, P) => S.push([k, P, 0, 0]), taken = p.ivcC * p.insp, d = p.ivcD * (1 - taken), y = 7.7, ra = p.ra;
  const mid = curve([[-9, y + 0.7], [-6, y + 0.35], [-3, y + 0.05], [-0.5, y - 0.05], [2.0, y + 0.1], [3.2, y + 0.25]], false, 0.3);
  const wide = x => d * (0.90 + 0.10 * Math.cos(x * 0.8)) * (1 - 0.16 * taken * Math.exp(-Math.pow((x + 0.4) / 2.2, 2))) * (x > 1.6 ? 1 + (x - 1.6) * 0.26 : 1);
  const tube = extra => { const a = [], b = []; mid.forEach(q => { const h = wide(q[0]) / 2 + extra; a.push([q[0], q[1] - h]); b.push([q[0], q[1] + h]); }); return a.concat(b.reverse()); };
  put(K.LIVER, curve([[-12, 1], [-2, 0.8], [4, 1.5], [7.5, 4.6], [6.2, 5.9], [3.0, y - 0.6], [2.6, y + 2.6], [0.4, y + 5.2], [-4, y + 6.6], [-13, y + 6]], true, 0.4));
  put(K.PERI, band(curve([[2.7, y + 2.5], [0.5, y + 5.2], [-4, y + 6.6]], false, 0.3), 0.18)); put(K.PERI, band(curve([[8.4, 3.2], [6.7, 5.1], [4.6, 6.0], [2.9, y - 0.9]], false, 0.25), 0.2));
  put(K.VALVE, disc(-4.6, 4.3, 0.55, 0.42)); put(K.BLOOD, disc(-4.6, 4.3, 0.36, 0.26)); put(K.BLOOD, band(curve([[-3.9, 2.6], [-2.4, 4.4], [-0.5, 6.0], [0.95, y - 0.35]], false, 0.25), 0.35 + p.ivcD * 0.08, 0.62 + p.ivcD * 0.14));
  const rc = [5.5, y + 0.6], right = curve([[3.1, y - 0.8], [4.4, y - 1.5], [6.2, y - 1.7], [rc[0] + ra * 0.62, y], [rc[0] + ra * 0.55, y + 1.9], [5.4, y + 1.0 + ra * 0.42], [3.7, y + 1.9], [3.05, y + 1.05]], true, 0.25);
  put(K.MUSCLE, grow(right, 0.28)); if (p.eff > 0.4) put(K.FLUID, band(curve([[3.6, y - 1.9], [5, y - 2.4], [6.8, y - 2.3]], false, 0.25), 0.8));
  put(K.VALVE, tube(0.12)); put(K.BLOOD, tube(0)); put(K.BLOOD, right); put(K.BLOOD, band([[0.55, y - 0.75], [1.1, y - 0.1]], 0.5 + p.ivcD * 0.1));
  const flow = [], line = [[-3.6, 3.0], [-1.6, 5.1], [0.9, y - 0.3], [3.8, y + 0.3], [5.4, y + 0.6]], w = [0.22, 0.28, 0.36, 0.55, 0.7];
  if (Math.abs(p.hv) > 0.06) flow.push(p.hv > 0 ? { line, w, v: p.hv, jet: 0, at: 2 } : { line: line.slice().reverse(), w: w.slice().reverse(), v: -p.hv, jet: 0, at: 2 });
  return { shapes: S, flow, depth: 15, chest: 1.1, labels: [['IVC', -3.6, y + 0.12], ['RA', 5.7, y + 0.9], ['Liver', -3.5, 5.5], ['HV', -1.15, 4.4]], marks: { ivc: [-1.4, y, 1.7], hv: [-1.0, 5.5, 1.3], ra: [5.6, y + 0.4, 1.9] }, ghost: [tube(0), right] };
}

/* A slice seen from somewhere else: turned clockwise by a degrees, scaled by k, and moved so that `from` lands at `to`. */
function turned(q, a, k, from, to, extra) {
  const c = Math.cos(a * DEG), s = Math.sin(a * DEG), kx = extra.squash || 1;
  const f = t => { const x = (t[0] - from[0]) * kx, y = t[1] - from[1]; return [to[0] + (x * c - y * s) * k, to[1] + (x * s + y * c) * k]; };
  const marks = {}; for (const m in q.marks) marks[m] = f(q.marks[m]).concat(q.marks[m][2] * k);
  return Object.assign({ shapes: q.shapes.map(z => [z[0], z[1].map(f), 0, 0]), flow: q.flow.map(z => Object.assign({}, z, { line: z.line.map(f), w: z.w.map(w => w * k) })), labels: q.labels.map(l => [l[0]].concat(f([l[1], l[2]]))), marks, ghost: q.ghost.map(g => g.map(f)) }, extra);
}
/* Three chambers are the long axis from the apex; the subcostal four are the apical four lying down, under the liver. */
function threeChamber(p) { return turned(plax(Object.assign({}, p, { apical: 1 })), 86, 0.98, [-10.4, 8.7], [0.55, 3.2], { depth: 17, chest: 1.4, squash: 0.80 }); }
function subcostal(p) {
  const t = turned(apical(p, 4), 72, 0.94, [1.0, 8.5], [1.2, 9.6], { depth: 18, chest: 1.2 });
  t.shapes.unshift([K.LIVER, curve([[-14, 1], [0, 0.6], [5, 1.4], [6.6, 3.2], [3.4, 4.9], [-1, 6.0], [-4.5, 9.4], [-9, 12], [-16, 10]], true, 0.4), 0, 0]);
  return t;
}

const DRAW = { plax, a3c: threeChamber, a4c: p => apical(p, 4), a5c: p => apical(p, 5), a2c: p => apical(p, 2), subcostal, ivc, 'psax-pm': p => shortAxis(p, false), 'psax-mv': p => shortAxis(p, true), 'psax-av': psaxAv };
const POSES = Object.keys(DRAW);
function pose(view, s) {
  const q = (DRAW[view] || plax)(s);
  q.spark = s.spark; q.smoke = s.smoke; q.spare = s.spare;
  return q;
}

root.EchoHeart = { TISSUE, CASES, VERSIONS, useVersion, version, atRest, SHAPE, BASE, LEVELS, BREATH, POSES, DAGGER, dagger, state, blend, pose, ecg, beat, useBeat, read, breath, narrowed, hump, smooth, mix, clamp, curve, lvAcross, lvAlong };
})(typeof window !== 'undefined' ? window : module.exports);
