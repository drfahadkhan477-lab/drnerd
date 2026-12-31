#!/usr/bin/env node
/*
 * Echo Studio first-slice kernel: formula validity, Doppler wrapping, the
 * stepwise circulation driver, and hybrid baked/live Echo beats.
 *
 *   node tests/verify-echo-kernel-pure.js
 *
 * Named hearts stay the baked beats. A change of physiology is solved again
 * from Circulation. Display gain is not a physiological input.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => {
  cond ? passed++ : failed++;
  console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : ''));
};
const head = t => console.log('\n── ' + t + ' ──');
const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= (tol == null ? 1e-9 : tol);

const ROOT = path.join(__dirname, '..');
const shim = {}; shim.window = shim; vm.createContext(shim);
for (const rel of ['core/echo', 'core/circulation', 'core/echobeats', 'core/echoheart', 'core/echosigns', 'core/echolive'])
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', rel + '.js'), 'utf8'), shim, { filename: rel });
const E = shim.Echo, C = shim.Circulation, H = shim.EchoHeart, L = shim.EchoLive;

head('mandatory clinical fixtures');
ok('Echo, Circulation, EchoHeart and EchoLive loaded', !!(E && C && H && L));
ok('4 m/s is a peak gradient of 64 mmHg', near(E.gradient(4), 64), String(E.gradient(4)));
ok('proximal 1 m/s and distal 4 m/s give an expanded gradient of 60 mmHg', near(E.gradientFull(4, 1), 60), String(E.gradientFull(4, 1)));
ok('LVOT 2 cm, LVOT VTI 20 cm and AV VTI 80 cm give an AVA of about 0.785 cm²', near(E.continuityArea(2, 20, 80), 0.7853981633974483, 1e-9), String(E.continuityArea(2, 20, 80)));
ok('EDV 120 mL and ESV 50 mL give an EF of about 58.3%', near(E.ejectionFraction(120, 50), 100 * 70 / 120, 1e-9), String(E.ejectionFraction(120, 50)));
ok('HR 75/min and forward SV 70 mL give a CO of 5.25 L/min', near(E.cardiacOutput(70, 75), 5.25), String(E.cardiacOutput(70, 75)));

head('formula validity');
ok('a reversed full Bernoulli pair returns null, not a negative gradient', E.gradientFull(1, 4) === null, String(E.gradientFull(1, 4)));
ok('a negative velocity is refused by the full equation', E.gradientFull(-4, 1) === null);
ok('mean gradient of 4 m/s throughout is 64 mmHg', near(E.meanGradient([4, 4, 4]), 64));
ok('mean gradient is not 4 times the square of mean velocity', !near(E.meanGradient([1, 4]), 4 * Math.pow(2.5, 2), 1e-6) && near(E.meanGradient([1, 4]), (4 + 64) / 2));
ok('an empty mean-gradient series returns null', E.meanGradient([]) === null);
ok('NaN in a mean-gradient series returns null', E.meanGradient([4, NaN]) === null);
ok('zero denominators stay null', E.ejectionFraction(0, 0) === null && E.cardiacOutput(70, 0) === null && E.continuityArea(2, 20, 0) === null);
ok('Infinity is refused', E.gradient(Infinity) === null && E.gradientFull(Infinity, 1) === null);

head('Doppler equation and PW Nyquist');
{
  const f0 = 2.5e6, c = 1540;
  ok('Nyquist frequency is PRF/2', near(E.nyquistHz(4000), 2000));
  const vNyq = E.nyquistVelocity(4000, f0, 0, c);
  ok('0° Nyquist velocity is PRF c / (4 f0)', near(vNyq, 4000 * c / (4 * f0), 1e-9), String(vNyq));
  ok('the Doppler shift at that velocity is the Nyquist frequency', near(E.dopplerShift(f0, vNyq, 0, c), 2000, 1e-6), String(E.dopplerShift(f0, vNyq, 0, c)));
  ok('near-perpendicular insonation is refused', E.nyquistVelocity(4000, f0, 90, c) === null);
  ok('an angle past 90° is refused', E.dopplerShift(f0, 1, 120, c) === null);
  const wrapped = E.aliasWrap(vNyq + 0.2, vNyq);
  ok('PW aliasing wraps past Nyquist rather than clipping', wrapped !== null && wrapped < 0, String(wrapped));
  ok('CW is not asked to wrap: a velocity inside Nyquist is unchanged', near(E.aliasWrap(0.5 * vNyq, vNyq), 0.5 * vNyq));
}

head('circulation driver and hybrid Echo beats');
{
  const a = C.live('normal'), b = C.live('normal');
  a.warmup(2); b.warmup(2);
  const sa = a.snapshot(), sb = b.snapshot();
  ok('the same seedless sinus driver is deterministic', near(sa.v.lv, sb.v.lv, 1e-9) && near(sa.p.lv, sb.p.lv, 1e-9), JSON.stringify([sa.v.lv, sb.v.lv]));
  a.set({ hr: 90 });
  a.warmup(1);
  ok('raising the rate changes the driver clock without rewriting NORMAL', C.NORMAL.hr === 75 && a.params().hr === 90);

  const bakedEdv = H.beat('normal').ch.vlv.hi;
  ok('a named heart starts on the baked beat', L.snapshot('normal').baked === true && !H.beat('normal').rhythm);
  const live = L.apply('normal', { hr: 75, preload: 1.3, afterload: 1, contractility: 1, rhythm: 'sinus' });
  const liveBeat = H.beat('normal');
  ok('raising preload installs a live beat', live.baked === false && liveBeat.ch.vlv.a.length > 0);
  ok('the live preload beat is not the baked end-diastolic volume', Math.abs(liveBeat.ch.vlv.hi - bakedEdv) > 1, liveBeat.ch.vlv.hi + ' vs ' + bakedEdv);
  L.clear('normal');
  ok('clearing restores the baked beat', near(H.beat('normal').ch.vlv.hi, bakedEdv, 1e-6) && L.snapshot('normal').baked === true);

  const af1 = C.simulate({ rhythm: 'afib', seed: 7, hr: 90, resp: { depth: 0 } }, { seconds: 8, keep: 4, every: 8 });
  const af2 = C.simulate({ rhythm: 'afib', seed: 7, hr: 90, resp: { depth: 0 } }, { seconds: 8, keep: 4, every: 8 });
  const af3 = C.simulate({ rhythm: 'afib', seed: 8, hr: 90, resp: { depth: 0 } }, { seconds: 8, keep: 4, every: 8 });
  ok('seeded AF is deterministic', near(af1.v.lv[10], af2.v.lv[10], 1e-12));
  ok('a different AF seed changes the run', Math.abs(af1.v.lv[40] - af3.v.lv[40]) > 1e-6, af1.v.lv[40] + ' vs ' + af3.v.lv[40]);
  ok('AF leaves no organised atrial activation', af1.eA.every(x => x === 0));
  const sinus = C.simulate('normal', { seconds: 4, keep: 1.6, every: 8 });
  ok('sinus still has atrial activation', sinus.eA.some(x => x > 0.2));

  let fast = null, fastErr = '';
  try { fast = L.solve('normal', { hr: 96, preload: 1, afterload: 1, contractility: 1, rhythm: 'sinus' }); } catch (e) { fastErr = e.message; }
  ok('96 a minute still packs 64 samples on the beat clock', !!(fast && fast.n === 64 && fast.ch.vlv.a.length === 64), fastErr || String(fast && fast.n));
  const afLive = L.solve('normal', { hr: 90, preload: 1, afterload: 1, contractility: 1, rhythm: 'afib', seed: 7 });
  ok('a live AF beat carries ventricular activation and no atrial activation',
     afLive.ch.eV.hi > 0.2 && afLive.ch.eA.a.every(x => x === 0), afLive.ch.eV.hi.toFixed(2));
}
{
  const late = {}; late.window = late; vm.createContext(late);
  for (const rel of ['core/echo', 'core/echobeats', 'core/echoheart', 'core/echosigns', 'core/echolive'])
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', rel + '.js'), 'utf8'), late, { filename: rel });
  let before = '';
  try { late.EchoLive.solve('normal', { hr: 90 }); } catch (e) { before = e.message; }
  ok('EchoLive loaded before Circulation refuses to solve', /Circulation is not loaded/.test(before), before || 'solved');
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/core/circulation.js'), 'utf8'), late, { filename: 'circulation' });
  let after = null;
  try { after = late.EchoLive.solve('normal', { hr: 90, preload: 1, afterload: 1, contractility: 1, rhythm: 'sinus' }); } catch (e) { after = e.message; }
  ok('the same module solves once Circulation is on the page', after && after.n === 64, String(after && after.n || after));
}

head('gain is not physiology');
ok('EchoLive has no gain field', L.defaults().gain === undefined && L.REST.gain === undefined);

head('read at another rate');
{
  /* The engine as modules, not in the context above, where it runs four times slower: this solves some twenty hearts, each once. */
  const core = f => require(path.join(ROOT, 'src', 'core', f + '.js')), heartModule = core('echoheart'); heartModule.EchoBeats = core('echobeats').EchoBeats;
  const H = heartModule.EchoHeart, L = core('echolive').EchoLive, solved = {};
  const G = core('echosigns').EchoSigns, valve = H.narrowed('ms').mitral, under = (id, over, f) => { const k = id + JSON.stringify(over); H.useBeat(id, solved[k] || (solved[k] = L.solve(id, over))); const r = f(); H.useBeat(id, null); return r; };
  const area = hr => under('ms', { hr }, () => E.mvaByPht(G.read('ms', 'stenosis', E).ms) || 0);
  /* Read at fixed tenths of the beat, and in beats of 0.8 s, this 1.0 cm² valve was 1.67 at 55 a minute and could not be read at 105. */
  const at = [50, 60, 75].map(area), fib = under('ms', { rhythm: 'afib' }, () => E.mvaByPht(G.read('ms', 'stenosis', E).ms) || 0);
  ok('the mitral area by half-time is the valve\'s, to a tenth, at a slow rate and in fibrillation as at rest', at.concat(fib).every(a => Math.abs(a - valve) < 0.1 * valve), at.concat(fib).map(a => a.toFixed(2)).join(', ') + ' for ' + valve);
  const line = E.LESIONS.find(l => l.id === 'ar-pht').bands[0].upTo, leak = [50, 60, 85, 95].map(hr => under('ar', { hr }, () => G.read('ar', 'aortic-leak', E).ms));
  ok('and the severe aortic leak\'s half-time is a severe leak\'s at every rate it is read at', leak.every(ms => ms > 100 && ms < line), leak.join(', ') + ' ms');
  const fast = under('normal', { hr: 110 }, () => ['inflow', 'stenosis'].map(t => G.read('normal', t, E))), rest = G.diastoles('normal');
  ok('where the atrium kicks before early filling is over, the two are said to run together, and no ratio or half-time is given', rest.length === 1 && rest[0].kick === 1 && rest[0].from > 0.5 && rest[0].to > 1.1 && fast.every(r => /^E\/A fusion.*run together.*fixed PR/.test(r.note) && r.marks.length === 1 && !r.ms), fast.map(r => r.note).join(' | '));
  const loose = ['constriction', 'normal'].map(id => under(id, { rhythm: 'afib' }, () => G.read(id, 'inflow', E)));
  ok('in fibrillation no A wave is read, and no swing with the breath, which the length of each beat would hide', /change with the breath cannot be read/.test(loose[0].note) && /No A wave/.test(loose[1].note) && loose.every(x => x.marks.length === 1), loose.map(x => x.note).join(' | '));
  /* Every number a reader may be shown, in the hearts whose reading spans a breath and the ones graded, at the ends of the controls. */
  const odd = []; let read = 0;
  for (const id of ['tamponade', 'constriction', 'ms', 'normal']) for (const over of [{ hr: 50 }, { hr: 110 }, { rhythm: 'afib' }]) under(id, over, () => { for (const t of Object.keys(G.TRACES)) { read++; const r = G.read(id, t, E); if (/NaN|undefined|Infinity/.test(r.note + JSON.stringify(r.marks)) || r.ms !== undefined && !(r.ms >= 50)) odd.push(id + ' ' + JSON.stringify(over) + ' ' + t + ': ' + r.note); } });
  ok('no control makes a reading that is not a number, or a half-time no valve has', read === 144 && odd.length === 0, odd.slice(0, 3).join('; ') || read + ' readings');
  const was = G.read('as', 'aortic', E).note, moved = under('as', { contractility: 0.6 }, () => { const live = H.beat('as'), now = G.read('as', 'aortic', E).note, r = H.atRest('as', () => G.read('as', 'aortic', E).note); return { now, r, kept: H.beat('as') === live && G.read('as', 'aortic', E).note === now }; });
  ok('a heart is read at rest while a control is moved, and is the moved one again afterwards', moved.now !== was && moved.r === was && moved.kept, [was, moved.now].join(' | '));
}

head('whole beats, and only what the scan can measure');
{
  const G = shim.EchoSigns, afib = (id, hr, f) => { L.apply(id, { hr, rhythm: 'afib' }); const r = f(); L.clear(id); return r; };
  /* Summed over the nominal beat, the 0.80 cm² valve was 1.07 at 75 a minute and 1.24 at 110: moderate, by its timing alone. */
  const got = [], off = [];
  for (const [id, given] of [['as', H.narrowed('as').aortic], ['lflg', H.narrowed('lflg').aortic], ['plflg', H.narrowed('plflg').aortic]]) for (const hr of [50, 75, 110]) afib(id, hr, () => {
    const m = G.measure(id, E), a = E.continuityArea(m.lvotD, m.lvotVti, m.avVti), n = G.cycles(id).length, said = Number((/integral is (\d+) cm/.exec(G.read(id, 'aortic', E).note) || [])[1]);
    got.push(id + ' ' + hr + ' ' + a.toFixed(2)); if (n < 2 || Math.abs(a - given) > 0.04 * given || Math.abs(said - m.avVti) > 1) off.push(id + ' ' + hr + ' ' + a.toFixed(2) + ' for ' + given + ', reads ' + said + ' for ' + m.avVti + ', ' + n + ' beats');
  });
  ok('in fibrillation the area of each narrowed valve is the one it was given, from the same whole beats, and the trace reads the integral the calculator is sent', off.length === 0 && got.length === 9, off.join('; ') || got.join(', '));
  const few = afib('as', 75, () => { const b = H.beat('as'), e = b.ch.eV; b.ch.eV = { a: new Float32Array(e.a.length), lo: 0, hi: 0 }; const m = G.measure('as', E), how = G.measuredHow('as', E); b.ch.eV = e; return { m, how }; });
  ok('with no whole beat to average, no volume or integral is given, and the reason is', Object.keys(few.m).length === 0 && /Too few whole beats/.test(few.how.join()), JSON.stringify(few));
  const late = (id, t) => G.TRACES.annulus.v(id, H.state(id, t), t);
  ok('the tissue trace has no atrial wave in fibrillation, and has one in sinus rhythm', late('as', 0.09) < -3 && afib('as', 75, () => Math.abs(late('as', 0.09)) < 0.5));
  let sent = 0; const unseen = [], unsaid = [];
  for (const id of Object.keys(H.CASES)) for (let k = 0; k <= (H.VERSIONS[id] || []).length; k++) { H.useVersion(id, k); const m = G.measure(id, E) || {}, seen = G.read(id, 'tricuspid', E).marks.length > 0; if (m.trVmax !== undefined) { sent++; if (!seen) unseen.push(id + '~' + k); } else if (id === 'ps' && !/No tricuspid jet/.test(G.measuredHow(id, E).join())) unsaid.push(id); H.useVersion(id, 0); }
  ok('no tricuspid velocity is sent to the calculator from a heart whose trace shows no jet, and it says so', sent === 6 && unseen.length === 0 && unsaid.length === 0, unseen.join(', ') || sent + ' sent');
  let n = 0; const real = C.simulate; C.simulate = function () { n++; return real.apply(this, arguments); };
  L.apply('as', { preload: 0.87 }); const first = H.beat('as'); L.apply('as', { preload: 0.87 }); const same = H.beat('as') === first, live = L.snapshot('as').baked === false; L.clear('as'); const rest = L.snapshot('as').baked === true; C.simulate = real;
  ok('the same setting asked for twice is solved once and is the same beat, and a live beat at 75 a minute says it is live', n === 1 && same && live && rest, n + ' solves');
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
