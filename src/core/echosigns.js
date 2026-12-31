/* ═════════════════════════════════════════════
   echosigns.js — how Echo Studio's live picture shows each sign the Reference tab describes, and what its Doppler traces
   trace.

     SIGNS[disease]       one entry for each line of Echo.DISEASES' `qualitative`, in its order:
                            { view, mark, say, at, mode, trace, set, strain }. SIGNS.normal is a tour of the normal heart,
                            which has no line there, so each of its entries carries its own, `text`
                              view    the view it is seen in, one the diagnosis names
                              mark    which of the pose's marks it is at (src/core/echoheart.js), or several
                              say     its label on the picture, a few words
                              at      the moment of the beat it is clearest, for a picture that is not moving
                              mode    'colour' or 'doppler' where it is blood that shows it
                              trace   the Doppler trace that shows it
                              set     the shape changed to show it: the same stenosis with two cusps for three
                              strain  the wall coloured by how much each part shortens
     TRACES               the Doppler traces: { kind, name, view, gate, valve, unit, v(id, s, t) }. kind is CW, PW or TDI;
                          gate the mark it is taken at; valve the one a CW runs through, by its name in the beat; v the
                          speed at time t with the heart in state s, toward the probe above nought, in unit
     diastoles(id)        when the aortic valve is shut, in beats, and where the atrium's kick falls in it
     clicks(id, trace, n)   when that valve opens and shuts in n beats of that heart: a CW hears each as a click
     traceOf(disease)     the one its Doppler button opens
     integral(id, trace)  the area under its jet over a beat, in cm
     read(id, trace, E, plain)   what a reader measures on it: [{ t, v, text }], and a line for under the picture. E is Echo
                          (src/core/echo.js), whose formulas and bands it uses: no cutoff is written here. plain leaves out what
                          would name the heart: the grade, and how a curve was made
     measure(id, E)       that heart measured, as the calculator's fields take it: what an echo for the diagnosis would
                          measure, and nothing else, or null for one with nothing to work out
     strainAt(s, spare)   how much the wall shortens at s, from the base (0) to the apex (1), in per cent

   The numbers a trace reads are this model's own, not a patient's and not a cutoff. tests/verify-echoheart-pure.js holds
   each to the bands and the prose of src/core/echo.js: the stenosis drawn as severe is graded severe by the same table
   that is on the screen.

   Pure: no DOM, no clock. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const H = root.EchoHeart || require('./echoheart.js').EchoHeart, { hump, smooth, mix } = H;

const SIGNS = {
  normal: [
    { view: 'plax', mark: 'mv', say: 'Wide open, then nudged again', at: 0.76, text: 'The mitral valve opens twice in a beat: wide as the ventricle fills, then again with the atrium’s kick' },
    { view: 'psax-av', mark: 'av', say: 'Three cusps, open to the walls', at: 0.42, text: 'Three thin aortic cusps open to the walls of the root and meet in its middle' },
    { view: 'psax-pm', mark: ['septum', 'wall'], say: 'Thickens evenly, all the way round', at: 0.58, text: 'In short axis the left ventricle is a ring that thickens evenly, with the right ventricle a crescent round it' },
    { view: 'a5c', mark: 'av', say: 'Leaving: away from the probe', at: 0.40, mode: 'colour', text: 'In colour, blood fills the ventricle toward the probe, red, and leaves it away from the probe, blue' },
    { view: 'a4c', mark: 'mv', say: 'E, then A', at: 0.76, mode: 'doppler', trace: 'inflow', text: 'Early filling, E, is taller than the atrium’s kick, A' },
    { view: 'ivc', mark: 'ivc', say: 'Narrows with a breath in', at: 2.5, text: 'The vena cava is slim, and narrows with each breath in' }],
  as: [
    { view: 'plax', mark: 'av', say: 'Bright cusps that barely part', at: 0.44 },
    { view: 'psax-av', mark: 'av', say: 'Two cusps, not three', at: 0.44, set: { bic: 1 } },
    { view: 'plax', mark: ['septum', 'wall'], say: 'Thick all the way round', at: 0.12 },
    { view: 'plax', mark: 'aorta', say: 'Wide above the valve', at: 0.44 }],
  mr: [
    { view: 'plax', mark: 'jet', say: 'The jet runs along the back wall', at: 0.42, mode: 'colour' },
    { view: 'a4c', mark: 'jet', say: 'A central jet: both leaflets held down', at: 0.42, mode: 'colour', set: { prol: 0, teth: 1 } },
    { view: 'a4c', mark: 'vein', say: 'Back into the pulmonary vein', at: 0.42, mode: 'colour' }],
  ms: [
    { view: 'plax', mark: 'mv', say: 'A hockey stick: the belly domes, the tip is held', at: 0.77 },
    { view: 'psax-mv', mark: 'mv', say: 'A fish’s mouth', at: 0.77 },
    { view: 'plax', mark: 'la', say: 'A big atrium, its blood swirling', at: 0.45 }],
  hcm: [
    { view: 'plax', mark: 'septum', say: 'The septum, far thicker than the back wall', at: 0.12 },
    { view: 'plax', mark: 'sam', say: 'The leaflet is drawn to the septum', at: 0.50, mode: 'colour' },
    { view: 'a3c', mark: 'outflow', say: 'Peaks late: a dagger', at: 0.53, mode: 'doppler', trace: 'outflow' }],
  amyloid: [
    { view: 'plax', mark: ['septum', 'wall'], say: 'Thick walls, and a small QRS below', at: 0.12 },
    { view: 'a4c', mark: 'apex', say: 'Only the apex still shortens', at: 0.50, strain: true },
    { view: 'a4c', mark: 'ias', say: 'Sparkling muscle, a thick atrial septum', at: 0.12 }],
  tamponade: [
    { view: 'a4c', mark: ['ra', 'rvfree'], say: 'The right atrium caves in, then the ventricle', at: 0.30 },
    { view: 'ivc', mark: 'ivc', say: 'Full, and barely moved by a breath', at: 0.50 },
    { view: 'a4c', mark: 'mv', say: 'The E wave shrinks as they breathe in', at: 0.76, mode: 'doppler', trace: 'inflow' }],
  constriction: [
    { view: 'a4c', mark: 'septum', say: 'The septum bounces, and leans with the breath', at: 0.74 },
    { view: 'a4c', mark: 'annulus', say: 'The annulus still moves briskly', at: 0.74, mode: 'doppler', trace: 'annulus' },
    { view: 'ivc', mark: 'hv', say: 'Breathing out sends it backward', at: 0.77, mode: 'doppler', trace: 'hepatic' }],
  'rv-strain': [
    { view: 'a4c', mark: 'rv', say: 'Wider than the left', at: 0.12 },
    { view: 'a4c', mark: 'rvfree', say: 'The free wall is still; the apex is not', at: 0.45 },
    { view: 'psax-pm', mark: 'septum', say: 'Pressed flat: a D', at: 0.50 }],
  hfpef: [
    { view: 'plax', mark: ['septum', 'wall'], say: 'A normal cavity in thicker walls', at: 0.12 },
    { view: 'a4c', mark: 'la', say: 'An enlarged left atrium', at: 0.45 }],
  ar: [
    { view: 'plax', mark: 'arjet', say: 'Back into the ventricle in diastole', at: 0.78, mode: 'colour' },
    { view: 'plax', mark: ['septum', 'wall'], say: 'A wide cavity', at: 0.12 },
    { view: 'plax', mark: 'av', say: 'The cusps stay apart', at: 0.78 }],
  hfref: [
    { view: 'a4c', mark: 'apex', say: 'A large cavity that empties poorly', at: 0.12 },
    { view: 'plax', mark: ['septum', 'wall'], say: 'The walls move little', at: 0.50 }],
  lflg: [
    { view: 'plax', mark: 'av', say: 'Cusps that open poorly', at: 0.44 },
    { view: 'a5c', mark: 'av', say: 'A weak ventricle behind the valve', at: 0.12 }],
  tr: [
    { view: 'a4c', mark: 'tv', say: 'Back into the right atrium', at: 0.42, mode: 'colour' },
    { view: 'a4c', mark: 'ra', say: 'The right atrium enlarges', at: 0.12 },
    { view: 'ivc', mark: 'ivc', say: 'The vena cava fills', at: 0.50 }],
  ps: [
    { view: 'psax-av', mark: 'pa', say: 'A faster jet into the pulmonary artery', at: 0.40, mode: 'colour' },
    { view: 'a4c', mark: 'rv', say: 'The right ventricle works harder', at: 0.12 }],
  pr: [
    { view: 'psax-av', mark: 'pa', say: 'Back into the right ventricle', at: 0.78, mode: 'colour' },
    { view: 'a4c', mark: 'rv', say: 'The right ventricle takes the leak', at: 0.78 }],
  plflg: [
    { view: 'plax', mark: ['septum', 'wall'], say: 'A small cavity that still empties', at: 0.50 },
    { view: 'psax-av', mark: 'av', say: 'Cusps that open poorly', at: 0.44 }],
  fmr: [
    { view: 'a4c', mark: 'apex', say: 'A large cavity that empties poorly', at: 0.12 },
    { view: 'a4c', mark: 'mv', say: 'A central jet into the atrium', at: 0.42, mode: 'colour' }],
  amr: [
    { view: 'a4c', mark: 'jet', say: 'Back into an atrium that is not large', at: 0.42, mode: 'colour' },
    { view: 'plax', mark: 'mv', say: 'The ventricle is not chronically wide', at: 0.22 }],
  rvi: [
    { view: 'a4c', mark: 'rv', say: 'The right ventricle moves poorly', at: 0.42 },
    { view: 'a4c', mark: 'tv', say: 'The pulmonary pressure is not the finding', at: 0.42 }],
  pnf: [
    { view: 'a4c', mark: 'mv', say: 'E, then A, like a normal inflow', at: 0.76, mode: 'doppler', trace: 'inflow' },
    { view: 'a4c', mark: 'annulus', say: 'The annulus is slow', at: 0.74, mode: 'doppler', trace: 'annulus' }],
  rest: [
    { view: 'a4c', mark: 'mv', say: 'Early filling, hardly an A wave', at: 0.76, mode: 'doppler', trace: 'inflow' },
    { view: 'a4c', mark: 'la', say: 'The atrium is large', at: 0.45 }],
  rwma: [
    { view: 'plax', mark: 'wall', say: 'The back wall thickens less', at: 0.50 },
    { view: 'a4c', mark: 'apex', say: 'The cavity still empties', at: 0.50 }],
  pms: [
    { view: 'plax', mark: 'mv', say: 'A bright ring, and no hockey stick', at: 0.77 },
    { view: 'a4c', mark: 'mv', say: 'Faster than normal, slower than native stenosis', at: 0.77, mode: 'doppler', trace: 'stenosis' }],
};

const DAGGER = H.DAGGER, dagger = H.dagger;
const part = t => ((t % 1) + 1) % 1;
const TRACES = {
  inflow: { kind: 'PW', name: 'Mitral inflow', view: 'a4c', gate: 'mv', unit: 'm/s', v: (id, s) => Math.max(0, s.umv) },
  stenosis: { kind: 'CW', name: 'Mitral inflow', view: 'a4c', gate: 'mv', valve: 'zmv', unit: 'm/s', v: (id, s) => Math.max(0, s.umv) },
  aortic: { kind: 'CW', name: 'Aortic valve', view: 'a5c', gate: 'av', valve: 'zav', unit: 'm/s', v: (id, s) => -s.uav },
  lvot: { kind: 'PW', name: 'LV outflow tract', view: 'a5c', gate: 'lvot', unit: 'm/s', v: (id, s) => -s.ulv },
  'aortic-leak': { kind: 'CW', name: 'Aortic regurgitation', view: 'a5c', gate: 'av', valve: 'zav', unit: 'm/s', v: (id, s) => -s.uav },
  leak: { kind: 'CW', name: 'Mitral regurgitation', view: 'a4c', gate: 'mv', valve: 'zmv', unit: 'm/s', v: (id, s) => s.umv },
  outflow: { kind: 'CW', name: 'LV outflow', view: 'a3c', gate: 'outflow', valve: 'zav', unit: 'm/s', v: (id, s) => -s.ulvot },
  tricuspid: { kind: 'CW', name: 'Tricuspid regurgitation', view: 'a4c', gate: 'tv', valve: 'ztv', unit: 'm/s', v: (id, s) => -s.utr },
  pulmonic: { kind: 'CW', name: 'Pulmonic valve', view: 'psax-av', gate: 'pa', valve: 'zpv', unit: 'm/s', v: (id, s) => -s.upv },
  'pulmonic-leak': { kind: 'CW', name: 'Pulmonary regurgitation', view: 'psax-av', gate: 'pa', valve: 'zpv', unit: 'm/s', v: (id, s) => -s.upv },
  annulus: { kind: 'TDI', name: 'Medial annulus', view: 'a4c', gate: 'annulus', unit: 'cm/s',
    v: (id, s, t) => { const f = part(t), k = Object.assign({}, H.SHAPE, H.CASES[id]).tissue; return k[2] * hump(f, 0.25, 0.31, 0.38, 0.62) - k[0] * hump(f, 0.685, 0.735, 0.745, 0.83) - (H.beat(id).rhythm === 'afib' ? 0 : k[1]) * hump(f, 0.02, 0.08, 0.095, 0.17) + 2.4 * hump(f, 0.205, 0.225, 0.23, 0.25); } },
  hepatic: { kind: 'PW', name: 'Hepatic vein', view: 'ivc', gate: 'hv', unit: 'm/s', v: (id, s) => -s.hv },
};
const OPENS = { normal: 'inflow', as: 'aortic', mr: 'leak', ms: 'stenosis', hcm: 'outflow', amyloid: 'inflow', tamponade: 'inflow', constriction: 'annulus', 'rv-strain': 'tricuspid', hfpef: 'annulus', ar: 'aortic-leak', hfref: 'inflow', lflg: 'aortic', tr: 'tricuspid', ps: 'pulmonic', pr: 'pulmonic-leak', plflg: 'aortic', fmr: 'leak', amr: 'leak', rvi: 'inflow', pnf: 'inflow', rest: 'inflow', rwma: 'inflow', pms: 'stenosis' };
const traceOf = id => OPENS[id] || OPENS.normal;

function clicks(id, name, n) {
  const valve = TRACES[name].valve, b = H.beat(id), open = i => H.read(b, valve, i / 256) > 0.05, out = [];
  if (valve) for (let i = 0; i < n * 256; i++) if (open(i) !== open(i + 1)) out.push((i + 0.5) / 256);
  return out;
}

/* WHEN IN THE BEAT. The aortic valve says when each diastole is, from its shutting to its next opening, and in sinus rhythm the
   atrium's kick begins on the whole beat. They were fixed fractions of the beat, true at 75 a minute and nowhere else: systole
   takes the same tenths of a second at every rate and so another share of the beat, and at 110 the windows missed early filling.
     diastoles(id)   [{ from, to, kick }] in beats, in order: kick is where the atrium's falls inside it; null in fibrillation,
                     and in sinus rhythm where it falls before the valve has shut, on filling that has not begun */
function diastoles(id) {
  const b = H.beat(id), N = b.beats * 256, shut = i => H.read(b, 'zav', (i % N) / 256) <= 0.05, out = [];
  for (let i = 0; i < N; i++) if (!shut(i + N - 1) && shut(i)) { let j = i; while (j < i + N && shut(j)) j++; const from = i / 256, to = j / 256, k = Math.ceil(from); if (j - i > 12) out.push({ from, to, kick: b.rhythm !== 'afib' && k > from && k < to ? k : null }); }
  return out;
}
/* WHOLE BEATS. In fibrillation no two beats are alike and none is the nominal length, so a sum over the nominal one starts in one
   beat and ends in another. Each whole beat of the window runs from one activation of the ventricle to the next, in samples; what
   is measured then is measured in each and averaged, the same beats for every quantity. cycles(id) gives [{ a, b }], and in sinus
   rhythm none, where the nominal beat is the beat. Under two of them nothing is averaged. */
const isFib = id => H.beat(id).rhythm === 'afib';
function cycles(id) {
  const b = H.beat(id), e = b.ch.eV; if (b.rhythm !== 'afib' || !e) return [];
  const on = []; for (let i = 1; i < e.a.length; i++) if (e.a[i - 1] <= 0.02 && e.a[i] > 0.02) on.push(i - 1);
  return on.slice(1).map((x, i) => ({ a: on[i], b: x }));
}
const mean = xs => xs.reduce((s, x) => s + x, 0) / xs.length;
/* Seconds that early filling has to itself, from its peak to the kick. Under APART the two run together; a slope needs SLOPE
   of it to lay a line along. */
const APART = 0.07, SLOPE = 0.10;
const seconds = id => H.beat(id).beatSec || 0.8;
/* The highest point of |v| from a to b, in beats. */
function peak(id, name, a, b, way) {
  const T = TRACES[name]; let best = { t: a, v: 0 };
  for (let t = a; t <= b; t += 1 / 256) { const v = T.v(id, H.state(id, t), t); if ((!way || v * way > 0) && Math.abs(v) > Math.abs(best.v)) best = { t, v }; }
  return best;
}
const one = x => Math.abs(x).toFixed(1);
/* Which way a jet runs on each trace that is read for one, so that what the same valve does the rest of the beat is not taken for it. */
const WAY = { aortic: -1, lvot: -1, outflow: -1, leak: -1, tricuspid: -1, pulmonic: -1, 'aortic-leak': 1, 'pulmonic-leak': 1 };
/* The area under a trace over one beat, on the side its jet is: a velocity time integral, in cm. */
function integral(id, name) {
  const T = TRACES[name], b = H.beat(id), way = WAY[name], C = cycles(id); let x = 0;
  if (C.length > 1) return mean(C.map(c => { let s = 0; for (let i = c.a; i < c.b; i++) s += Math.max(0, way * T.v(id, H.state(id, i / 64), i / 64)); return s / 64 * (b.beatSec || 0.8) * 100; }));
  for (let i = 0; i < 128; i++) x += Math.max(0, way * T.v(id, H.state(id, i / 128), i / 128));
  return x / 128 * (b.beatSec || 0.8) * 100;
}
/* The straight line laid along a diastolic slope from its peak at t0 to `end`, the atrium's kick where there is one, and how long the gradient takes to
   halve along it, in ms to the nearest ten: the velocity has then fallen to 0.707 of where the line starts. The slope is in beats,
   so the beat's own length turns it into time. */
function slopeOf(id, name, t0, end) {
  const T = TRACES[name]; let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let f = t0 + 0.02; f < end; f += 1 / 128) { const v = T.v(id, H.state(id, f), f), x = f - t0; n++; sx += x; sy += v; sxx += x * x; sxy += x * v; }
  const per = (n * sxy - sx * sy) / (n * sxx - sx * sx), top = (sy - per * sx) / n;
  return { slope: { t: t0, v: top, per }, ms: Math.round(top * (1 - Math.SQRT1_2) / -per * seconds(id) * 100) * 10 };
}
/* Keep the source with the trace. In a blind study even the source can give the answer away. */
function caption(id, name, E, plain) {
  const note = read(id, name, E, plain).note;
  if (plain || (name === 'outflow' && H.CASES[id].sam)) return note;
  return note + (name === 'annulus' || name === 'hepatic' ? ' Drawn teaching waveform.' : ' Velocity from the circulation model.');
}
function read(id, name, E, plain) {
  const T = TRACES[name], out = [];
  if (name === 'inflow' || name === 'stenosis') {
    /* In fibrillation the beats differ, and the longest diastole is the one a slope is read in. */
    const all = diastoles(id), fib = H.beat(id).rhythm === 'afib', d = fib ? all.reduce((x, y) => y.to - y.from > x.to - x.from ? y : x, all[0]) : all[0]; if (!d) return { marks: [], note: 'No filling to read in this beat.' };
    /* The kick falls on early filling, or before it: one wave, and neither is read apart from the other. */
    const e = peak(id, name, d.from, d.kick || d.to), merged = !fib && (d.kick === null || (d.kick - e.t) * seconds(id) < APART);
    const a = d.kick ? peak(id, name, d.kick, d.to) : { t: 0, v: 0 }, kick = !merged && d.kick !== null && Math.abs(a.v) > 0.12 && a.t > d.kick;   // a flow that only falls through the window has its most at the start of it, and no A wave
    const FUSED = 'E/A fusion. E and A run together at this rate, so the ratio is unreadable. The model’s fixed PR interval can cause early fusion.';
    if (merged) { const top = peak(id, name, d.from, d.to); out.push({ t: top.t, v: top.v, text: one(top.v) }); }
    else out.push({ t: e.t, v: e.v, text: 'E ' + one(e.v) }); if (kick) out.push({ t: a.t, v: a.v, text: 'A ' + one(a.v) });
    if (name === 'stenosis') {                                   // the slope before the atrium's kick, carried on to where the gradient has halved
      if (merged) return { marks: out, note: FUSED + ' Pressure half-time is also unreadable.' };
      if (d.kick && (d.kick - e.t) * seconds(id) < SLOPE) return { marks: out, note: 'The atrium kicks too soon at this rate for the half-time to be read.' };
      const s = slopeOf(id, name, e.t, d.kick || d.to - 0.04), ms = s.ms, area = E.mvaByPht(ms);
      if (!(ms > 0) || area == null) return { marks: out, note: 'Pressure half-time could not be read from this beat.' };
      return { marks: out, slope: s.slope, ms, note: 'The gradient halves in ' + ms + ' ms' + (id === 'pms' ? '. No area is worked out from it: that formula is for a native valve.' : ': ' + area.toFixed(1) + ' cm² by pressure half-time.') };
    }
    if ((H.CASES[id] || {}).beats) {
      if (fib) return { marks: out, note: 'In fibrillation E changes with the length of each beat, so its change with the breath cannot be read.' };
      const tops = all.map(q => peak(id, name, q.from, merged || !q.kick ? q.to : q.kick)), hi = tops.reduce((x, y) => y.v > x.v ? y : x), lo = tops.reduce((x, y) => y.v < x.v ? y : x);
      return { marks: [{ t: hi.t, v: hi.v, text: one(hi.v) }, { t: lo.t, v: lo.v, text: one(lo.v) }], note: (merged ? FUSED + ' ' : '') + 'The ' + (merged ? 'filling' : 'E') + ' wave falls ' + Math.round((1 - lo.v / hi.v) * 100) + '% from its tallest beat to its smallest.' };
    }
    if (merged) return { marks: out, note: FUSED };
    return { marks: out, note: fib ? 'No A wave: the atria are fibrillating.' : kick ? 'E over A is ' + (e.v / a.v).toFixed(1) + '.' : 'All of it early: hardly an A wave.' };
  }
  if (name === 'annulus') {
    const e = peak(id, name, 0.66, 0.90);
    return { marks: [{ t: e.t, v: e.v, text: 'e′ ' + Math.round(Math.abs(e.v)) }], note: 'Medial e′ is ' + Math.round(Math.abs(e.v)) + ' cm/s.' };
  }
  if (name === 'hepatic') {
    const back = peak(id, name, 0.68, 0.96);
    return { marks: back.v > 0 ? [{ t: back.t, v: back.v, text: 'back' }] : [], note: back.v > 0 ? 'In diastole the flow turns back while the patient breathes out.' : 'Forward in systole and in diastole.' };
  }
  /* Any other jet is on its own side of nought only while its valve makes it, so its highest point is looked for over the whole
     beat, or all of them in fibrillation. */
  const whole = H.beat(id).rhythm === 'afib' ? H.beat(id).beats : 1;
  if (name === 'pulmonic-leak') {
    const leak = peak(id, name, 0, whole, WAY[name]), shownLeak = +Math.abs(leak.v).toFixed(1);
    if (shownLeak < 0.3) return { marks: [], note: 'No jet to measure here.' };
    return { marks: [{ t: leak.t, v: leak.v, text: shownLeak.toFixed(1) + ' m/s' }], note: 'Diastolic pulmonary regurgitant velocity ' + shownLeak.toFixed(1) + ' m/s. This teaching trace is the engine\'s leak, not a graded patient study.' };
  }
  if (name === 'aortic-leak') {
    const leak = peak(id, name, 0, whole, WAY[name]), shownLeak = +Math.abs(leak.v).toFixed(1);
    if (shownLeak < 0.3) return { marks: [], note: 'No jet to measure here.' };
    const d = diastoles(id).find(q => leak.t >= q.from - 0.05 && leak.t < q.to) || { kick: null, to: leak.t }, end = d.kick && (d.kick - leak.t) * seconds(id) >= SLOPE ? d.kick : d.to - 0.04;
    const s = slopeOf(id, name, leak.t, end), said = 'Diastolic regurgitant velocity ' + shownLeak.toFixed(1) + ' m/s';
    if (!(s.ms > 0)) return { marks: [{ t: leak.t, v: leak.v, text: shownLeak.toFixed(1) + ' m/s' }], note: said + '. Pressure half-time could not be read from this beat.' };
    return { marks: [{ t: leak.t, v: leak.v, text: shownLeak.toFixed(1) + ' m/s' }], slope: s.slope, ms: s.ms, note: said + ', and its gradient halves in ' + s.ms + ' ms.' };
  }
  const p = peak(id, name, 0, whole, WAY[name]), shown = +Math.abs(p.v).toFixed(1), grad = Math.round(E.gradient(shown)), g = name === 'aortic' ? E.grade('as-vmax', shown) : null;
  if (shown < 0.3) return { marks: [], note: 'No jet to measure here.' };
  const area = name === 'lvot' || name === 'aortic' ? ' Its integral is ' + integral(id, name).toFixed(0) + ' cm' + (cycles(id).length > 1 ? ', the mean of ' + cycles(id).length + ' whole beats.' : '.') : '';
  if (name === 'lvot') return { marks: [{ t: p.t, v: p.v, text: shown.toFixed(1) + ' m/s' }], note: 'Peak ' + shown.toFixed(1) + ' m/s.' + area + ' With the width of the tract and the integral through the valve, this gives the area of the valve.' };
  const drawn = name === 'outflow' && H.CASES[id].sam ? ' This late-peaking curve is drawn: the engine has no outflow tract that narrows as it empties.' : '';
  return { marks: [{ t: p.t, v: p.v, text: shown.toFixed(1) + ' m/s' }], note: 'Peak ' + shown.toFixed(1) + ' m/s, a gradient of ' + grad + ' mmHg' + (g && id !== 'normal' && !plain ? ': ' + g.grade + ' by peak velocity.' : '.') + area + (plain ? '' : drawn) };
}

/* The same heart on the calculator. Its stroke volume is known, so the outflow tract's integral is what continuity needs
   it to be, and the areas the calculator works out can be held to the ones the engine was given. */
const LVOT = 2.2;                                        // cm: at 2.0 the continuity area of this stenosis cannot give a dimensionless index under 0.25, and the LVOT VTI sits above 22 cm
function measure(id, E) {
  const c = H.CASES[id]; if (!c || id === 'normal') return null;
  const b = H.beat(id), dt = (b.beatSec || 0.8) / 64, sum = f => { let x = 0; for (let i = 0; i < 64; i++) x += f(i) * dt; return x; }, top = n => b.ch[n].hi, to = (x, p) => +x.toFixed(p);
  /* Only what this heart's own trace shows: the engine has a pressure across the tricuspid valve whether or not it leaks. */
  const jet = read(id, 'tricuspid', E).marks.length ? { trVmax: to(top('utr'), 1) } : {};
  if (isFib(id)) return inFib(id, E, jet);
  const ero = c.engine.valves && c.engine.valves.mitral && c.engine.valves.mitral[1] || 0, back = -b.ch.umv.lo, lost = ero ? ero * 100 * sum(i => Math.max(0, -b.ch.umv.a[i])) : 0;
  const volumes = { edv: Math.round(top('vlv')), esv: Math.round(b.ch.vlv.lo) }, vein = { ivcD: c.ivc ? c.ivc[0] : H.SHAPE.ivc[0], ivcCollapse: Math.round((c.ivc ? c.ivc[1] : H.SHAPE.ivc[1]) * 100) };
  const tract = { lvotD: LVOT, lvotVti: to((top('vlv') - b.ch.vlv.lo - lost) / E.csa(LVOT), 1) }, tr = jet;
  if (id === 'as' || id === 'lflg' || id === 'plflg') return Object.assign(tract, { avVti: to(100 * sum(i => Math.max(0, b.ch.uav.a[i])), 0), avVmax: to(top('uav'), 1), hr: b.hr || 75 }, volumes);
  if (id === 'mr' || id === 'fmr' || id === 'amr') return Object.assign({ pisaR: to(Math.sqrt(ero * back * 100 / (2 * Math.PI * 62)), 2), alias: 62, regVmax: Math.round(back * 100), regVti: Math.round(lost / ero) }, volumes);
  if (id === 'ms' || id === 'pms') return Object.assign({ pht: read(id, 'stenosis', E).ms }, tr, vein);
  if (id === 'rv-strain' || id === 'tr' || id === 'ps' || id === 'pr' || id === 'rvi') return Object.assign(tr, vein, volumes);
  if (id === 'tamponade' || id === 'constriction') return Object.assign({}, vein);
  return Object.assign(id === 'hfpef' || id === 'amyloid' ? Object.assign({}, tr, vein) : {}, volumes);
}

/* The same in fibrillation, each quantity the mean of the same whole beats. With fewer than two, none that needs a beat is given. */
function inFib(id, E, jet) {
  const c = H.CASES[id], b = H.beat(id), C = cycles(id), dt = b.beatSec / 64, to = (x, p) => +x.toFixed(p), vein = { ivcD: c.ivc ? c.ivc[0] : H.SHAPE.ivc[0], ivcCollapse: Math.round((c.ivc ? c.ivc[1] : H.SHAPE.ivc[1]) * 100) };
  const over = f => mean(C.map(f)), part = (n, q) => Array.from(b.ch[n].a.slice(q.a, q.b)), sum = (n, q, way) => part(n, q).reduce((s, v) => s + Math.max(0, way * v), 0) * dt, enough = C.length > 1;
  /* Fullest as the ventricle starts to contract, and not later in the beat, when it may be fuller for the next one. */
  const full = q => Math.max(...Array.from(b.ch.vlv.a.slice(q.a, q.a + Math.max(2, Math.round(0.06 / dt))))), empty = q => Math.min(...part('vlv', q));
  const ero = c.engine.valves && c.engine.valves.mitral && c.engine.valves.mitral[1] || 0, volumes = enough ? { edv: Math.round(over(full)), esv: Math.round(over(empty)) } : {};
  if (id === 'as' || id === 'lflg' || id === 'plflg') return enough ? Object.assign({ lvotD: LVOT, lvotVti: to(over(q => full(q) - empty(q)) / E.csa(LVOT), 1), avVti: to(100 * over(q => sum('uav', q, 1)), 0), avVmax: to(over(q => Math.max(...part('uav', q))), 1), hr: b.hr || 75 }, volumes) : {};
  if (id === 'mr' || id === 'fmr' || id === 'amr') { if (!enough) return {}; const back = over(q => -Math.min(...part('umv', q))); return Object.assign({ pisaR: to(Math.sqrt(ero * back * 100 / (2 * Math.PI * 62)), 2), alias: 62, regVmax: Math.round(back * 100), regVti: Math.round(100 * over(q => sum('umv', q, -1))) }, volumes); }
  if (id === 'ms' || id === 'pms') { const ms = read(id, 'stenosis', E).ms; return Object.assign(ms ? { pht: ms } : {}, jet, vein); }
  if (id === 'rv-strain' || id === 'tr' || id === 'ps' || id === 'pr' || id === 'rvi') return Object.assign({}, jet, vein, volumes);
  if (id === 'tamponade' || id === 'constriction') return vein;
  return Object.assign(id === 'hfpef' || id === 'amyloid' ? Object.assign({}, jet, vein) : {}, volumes);
}
/* What the calculator is told of the heart its numbers came from: the measurements it has none of, and the beats they are of. */
function measuredHow(id, E) {
  const m = measure(id, E), out = []; if (!m) return out;
  if (m.lvotD !== undefined) out.push('The model assumes an LVOT diameter of ' + m.lvotD + ' cm to keep the reference severe stenosis example’s LVOT VTI in range and its dimensionless index low. The model derives LVOT VTI from stroke volume and this assumed area.');
  if (m.pisaR !== undefined) out.push('The model calculates the PISA radius from the preset leak area and flow speeds. Recovering that area tests the calculation, not an independent measurement of the colour image.');
  if (['ms', 'pms', 'rv-strain', 'tr', 'ps', 'pr', 'rvi', 'hfpef', 'amyloid'].indexOf(id) >= 0 && m.trVmax === undefined) out.push('No tricuspid jet can be measured in this heart, so its velocity is blank. That does not exclude pulmonary hypertension.');
  if (isFib(id)) { const n = cycles(id).length; out.push(n > 1 ? 'In fibrillation the volumes and integrals are the mean of the same ' + n + ' whole beats.' : 'Too few whole beats were kept in this rhythm to measure volumes or integrals.'); }
  return out;
}

/* A normal wall shortens by about a fifth from end to end. Spared, only the apex does. */
const strainAt = (s, spare) => mix(20, 5 + 15 * smooth((s - 0.35) / 0.5), spare);

root.EchoSigns = { SIGNS, TRACES, diastoles, integral, traceOf, clicks, cycles, read, caption, measure, measuredHow, strainAt, dagger, DAGGER };
})(typeof window !== 'undefined' ? window : module.exports);
