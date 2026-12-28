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
for (const rel of ['core/echo', 'core/circulation', 'core/echobeats', 'core/echoheart', 'core/echolive'])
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
  for (const rel of ['core/echo', 'core/echobeats', 'core/echoheart', 'core/echolive'])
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

head('a half-time at another rate');
{
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/core/echosigns.js'), 'utf8'), shim, { filename: 'core/echosigns' });
  const G = shim.EchoSigns, valve = H.narrowed('ms').mitral, area = hr => { L.apply('ms', { hr }); const r = G.read('ms', 'stenosis', E), b = H.beat('ms'); return { a: E.mvaByPht(r.ms), ms: r.ms, beat: b.beatSec }; };
  /* The slope is measured in beats. Taken as beats of 0.8 s whatever the rate, this 1.0 cm² valve read as 1.67 at 55 a minute and
     0.63 at 90. In its own seconds it reads 1.22 and 0.76: what is left is the line, laid along a longer or shorter diastole. */
  const at = [55, 75, 90].map(area); L.clear('ms');
  ok('the half-time is in the beat\'s own seconds, so the mitral area stays within a quarter of the valve\'s when the rate is changed', at[0].beat > 1.05 && at[2].beat < 0.7 && at.every(x => Math.abs(x.a - valve) < 0.25 * valve), at.map(x => x.ms + ' ms, ' + x.a.toFixed(2) + ' cm²').join('; '));
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
