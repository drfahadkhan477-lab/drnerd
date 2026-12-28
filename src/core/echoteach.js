/* ═════════════════════════════════════════════
   echoteach.js — an offline teaching snapshot of the heart on the screen.

   The snapshot is what the model just solved, not a diagnosis and not a
   patient's record. Apex may be handed the same object later; this file does
   not send it, and it never includes question-bank text.

     snapshot(id, over)    identity, readings if the catheter has solved, limits
     explain(snap)         deterministic teaching lines from those readings
     apexContext(snap)     the bounded object a tutor may read

   Pure: no DOM. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const EchoPath = root.EchoPath || (typeof require === 'function' ? require('./echopath.js').EchoPath : null);
const EchoCath = root.EchoCath || (typeof require === 'function' ? require('./echocath.js').EchoCath : null);
const EchoLive = root.EchoLive || (typeof require === 'function' ? require('./echolive.js').EchoLive : null);
const EchoHeart = root.EchoHeart || (typeof require === 'function' ? require('./echoheart.js').EchoHeart : null);

function round(v, p) {
  if (typeof v !== 'number' || !isFinite(v)) return null;
  const k = Math.pow(10, p == null ? 0 : p);
  return Math.round(v * k) / k;
}
function snapshot(id, over) {
  id = id || 'normal';
  const path = EchoPath.byId(id) || { id: id, name: id, drawn: EchoPath.drawn(id) };
  const cath = EchoCath.last(id, over);
  const live = EchoHeart.CASES[id] && EchoLive ? EchoLive.snapshot(id) : null;
  return {
    educational: true,
    id: path.id,
    name: path.name,
    drawn: !!path.drawn,
    baked: live ? live.baked : null,
    hr: cath ? cath.hr : (live ? live.hr : 75),
    rhythm: cath ? cath.rhythm : (live ? live.rhythm : 'sinus'),
    readings: cath ? cath.readings : null,
    limits: [
      'Educational simulation only. Not for clinical diagnosis.',
      'Pressures are the circulation model\'s, read after the catheter solve.',
      'Left atrial mean pressure is not a wedge pressure.',
      path.drawn ? 'The Reference picture of this heart is the baked or live Echo beat.' : 'This heart is solved for the catheter and is not yet drawn on the Reference tab.',
    ],
  };
}
function explain(snap) {
  const s = snap || {}, r = s.readings, lines = [];
  lines.push((s.name || 'This heart') + ' at ' + round(s.hr, 0) + '/min, ' + (s.rhythm === 'afib' ? 'atrial fibrillation' : 'sinus rhythm') + '.');
  if (!r) {
    lines.push('Open the cath lab so the model can solve the pressures this explanation reads.');
    return lines;
  }
  lines.push('Left ventricular peak pressure ' + round(r.lvSys, 0) + ' mmHg, end-diastolic pressure ' + round(r.lvEdp, 0) + ' mmHg.');
  lines.push('Aortic pressure ' + round(r.aoSys, 0) + '/' + round(r.aoDia, 0) + ' mmHg. Peak left ventricular to aortic gradient ' + round(r.peakLvAo, 0) + ' mmHg.');
  lines.push('Left atrial mean pressure ' + round(r.laMean, 0) + ' mmHg. Pulmonary venous mean pressure ' + round(r.pvMean, 0) + ' mmHg. Neither figure is a wedge pressure.');
  lines.push('Right atrial mean pressure ' + round(r.raMean, 0) + ' mmHg. Right ventricular peak pressure ' + round(r.rvSys, 0) + ' mmHg, pulmonary artery ' + round(r.paSys, 0) + '/' + round(r.paDia, 0) + ' mmHg. Peak right ventricular to pulmonary artery gradient ' + round(r.peakRvPa, 0) + ' mmHg.');
  lines.push('Ejection fraction ' + round(r.ef * 100, 0) + '%, forward cardiac output ' + round(r.co, 1) + ' L/min.');
  if (EchoCath && EchoCath.NOTES[s.id]) lines.push(EchoCath.NOTES[s.id]);
  if (s.id === 'hcm') lines.push('These pressures leave out the outflow obstruction: the engine has no outflow tract that narrows as it empties, so the late-peaking Doppler gradient is not in the catheter\'s.');
  if (!s.drawn) lines.push('The Reference tab does not yet draw this heart. Read the catheter, and do not infer a picture that is not there.');
  return lines;
}
function viva(snap) {
  const s = snap || {}, r = s.readings;
  if (!r) return null;
  if (s.id === 'as' || s.id === 'lflg' || s.id === 'plflg') return { ask: 'What is this heart\'s peak left ventricular to aortic gradient, in mmHg?', value: round(r.peakLvAo, 0), unit: 'mmHg', tol: 1 };
  if (s.id === 'ar') return { ask: 'What is this heart\'s aortic diastolic pressure, in mmHg?', value: round(r.aoDia, 0), unit: 'mmHg', tol: 1 };
  if (s.id === 'ms' || s.id === 'mr' || s.id === 'amr' || s.id === 'pms') return { ask: 'What is this heart\'s left atrial mean pressure, in mmHg?', value: round(r.laMean, 0), unit: 'mmHg', tol: 1 };
  if (s.id === 'hfref' || s.id === 'fmr' || s.id === 'rwma') return { ask: 'What is this heart\'s ejection fraction, in per cent?', value: round(r.ef * 100, 0), unit: '%', tol: 2 };
  if (s.id === 'hfpef' || s.id === 'hcm' || s.id === 'amyloid' || s.id === 'pnf' || s.id === 'rest') return { ask: 'What is this heart\'s left ventricular end-diastolic pressure, in mmHg?', value: round(r.lvEdp, 0), unit: 'mmHg', tol: 1 };
  if (s.id === 'tamponade' || s.id === 'constriction' || s.id === 'tr' || s.id === 'rvi') return { ask: 'What is this heart\'s right atrial mean pressure, in mmHg?', value: round(r.raMean, 0), unit: 'mmHg', tol: 1 };
  if (s.id === 'rv-strain') return { ask: 'What is this heart\'s pulmonary artery systolic pressure, in mmHg?', value: round(r.paSys, 0), unit: 'mmHg', tol: 1 };
  if (s.id === 'ps') return { ask: 'What is this heart\'s peak right ventricular to pulmonary artery gradient, in mmHg?', value: round(r.peakRvPa, 0), unit: 'mmHg', tol: 1 };
  if (s.id === 'pr') return { ask: 'What is this heart\'s pulmonary artery diastolic pressure, in mmHg?', value: round(r.paDia, 0), unit: 'mmHg', tol: 1 };
  return { ask: 'What is this heart\'s left ventricular peak pressure, in mmHg?', value: round(r.lvSys, 0), unit: 'mmHg', tol: 1 };
}
function mark(snap, answer) {
  const q = viva(snap), n = typeof answer === 'number' ? answer : parseFloat(answer);
  if (!q || !isFinite(n)) return { ok: false, q: q, said: 'Enter the number the model is asking for.' };
  const ok = Math.abs(n - q.value) <= q.tol;
  return { ok: ok, q: q, said: ok ? 'That matches the model.' : 'The model\'s reading is ' + q.value + ' ' + q.unit + '.' };
}
function apexContext(snap) {
  const s = snap || snapshot('normal');
  return {
    educational: true,
    source: 'systole-echo-teach',
    heart: s.id,
    name: s.name,
    drawn: s.drawn,
    hr: s.hr,
    rhythm: s.rhythm,
    readings: s.readings,
    limits: s.limits,
    explain: explain(s),
  };
}

root.EchoTeach = { snapshot, explain, viva, mark, apexContext };
})(typeof window !== 'undefined' ? window : module.exports);
