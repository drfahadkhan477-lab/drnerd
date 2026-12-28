#!/usr/bin/env node
/*
 * The versions of each unknown heart (EchoHeart.VERSIONS, src/core/echoheart.js) and the regurgitant aortic heart, against the
 * engine and against what is known of the lesion.
 *
 *   node tests/verify-echoversions-pure.js
 *
 * Pure Node; the engine is run once for each version and each recipe they come from, on up to four threads. Held here:
 *   - the beat kept for each version is the one the engine gives for it now (tools/echo-bake.js writes them);
 *   - each is a patient the engine can keep alive: an output, an aortic pressure and an ejection fraction in the range its lesion
 *     is taught with, and valves that are not open together;
 *   - where a right ventricular pressure is asked for, the answer taught (4v² and the vena cava's band) is within 10 mmHg of the
 *     pressure the engine has in that ventricle, and the band is one its right atrium is in or within 3 mmHg of;
 *   - the aortic leak's half-time is clear of the 200 ms line by 30 ms, by the slope the screen draws and by where the speed
 *     itself has fallen to 0.707, so that no way of reading the trace gives another grade;
 *   - and a narrowed mitral valve's half-time gives an area within 15% of the engine's.
 * What it does not hold: that these are patients anyone has met. They are fitted (docs/REVIEW-2026-12-28-echo.md).
 */
'use strict';
const path = require('path');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const ROOT = path.join(__dirname, '..'), BAKE = path.join(ROOT, 'tools', 'echo-bake.js');

if (!isMainThread) {
  const { run, CHANNELS } = require(BAKE), { Circulation } = require('../src/core/circulation.js');
  for (const name of workerData) {
    const r = run(name), m = Circulation.measure(r.raw), ch = {}; CHANNELS.forEach(c => { ch[c] = Float64Array.from(r.ch[c]); });
    /* The left atrium's a wave, up to the R wave, and its v wave, from a tenth of a second after it, of one beat. */
    const raw = r.raw, per = Math.round(raw.beat / raw.dt), late = Math.round(0.1 / raw.dt); let R = 1, a = -Infinity, v = -Infinity;
    while (R < per && !(raw.eV[R - 1] <= 1e-3 && raw.eV[R] > 1e-3)) R++;
    for (let i = 0; i < per; i++) if (i < R) a = Math.max(a, raw.pla[i]); else if (i > R + late) v = Math.max(v, raw.pla[i]);
    parentPort.postMessage({ name, ch, m: { a, v, laMean: m.laMean, co: m.co, ef: m.ef, aoSys: m.aoSys, aoDia: m.aoDia, raMean: m.raMean, rvSys: m.rvSys, lvEdp: m.lvEdp, rf: m.rf } });
  }
} else main().catch(e => { console.error(e); process.exit(1); });

async function main() {
  let passed = 0, failed = 0;
  const ok = (label, cond, detail = '') => { cond ? passed++ : failed++; console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : '')); };
  const { EchoHeart: H } = require('../src/core/echoheart.js'), { EchoBeats } = require('../src/core/echobeats.js');
  global.window = undefined;
  const vm = require('vm'), fs = require('fs'), ctx = {}; ctx.window = ctx; vm.createContext(ctx);
  for (const f of ['echo', 'echobeats', 'echoheart', 'echosigns', 'echoblind']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'core', f + '.js'), 'utf8'), ctx, { filename: f });
  const E = ctx.Echo, X = ctx.EchoHeart, G = ctx.EchoSigns, POOL = Object.keys(ctx.EchoBlind.POOL);
  const names = [].concat(...POOL.map(id => [id].concat((H.VERSIONS[id] || []).map((_, i) => id + '~' + (i + 1)))));

  const lanes = Math.max(1, Math.min(4, require('os').cpus().length)), got = {};
  await Promise.all(Array.from({ length: lanes }, (_, i) => new Promise((yes, no) => {
    const w = new Worker(__filename, { workerData: names.filter((_, k) => k % lanes === i) });
    w.on('message', r => { got[r.name] = r; }); w.on('error', no); w.on('exit', code => code ? no(new Error('a thread stopped with ' + code)) : yes());
  })));
  ok('the engine was run for every version of every heart that can be unknown, and each has two at least', names.every(n => got[n]) && POOL.every(id => (H.VERSIONS[id] || []).length >= 2) && Object.keys(H.VERSIONS).every(id => POOL.includes(id)), Object.keys(got).length + ' runs on ' + lanes + ' threads');
  ok('and the beats kept are those hearts and versions and no others', Object.keys(EchoBeats.data).filter(n => n.includes('~')).sort().join() === names.filter(n => n.includes('~')).sort().join());

  const each = f => { const bad = []; for (const n of names) { const [id, k] = n.split('~'); X.useVersion(id, Number(k) || 0); const said = f(n, id, got[n]); if (said) bad.push(n + ' ' + said); X.useVersion(id, 0); } return bad; };
  const range = (v, a, b) => v >= a && v <= b;

  let compared = 0;
  const off = each((n, id, r) => { const b = X.beat(id); for (const c of Object.keys(r.ch)) { const is = r.ch[c], was = b.ch[c].a, step = (Math.max(...is) - Math.min(...is)) / (X.LEVELS.length - 1); if (is.length !== was.length) return c + ' missing'; for (let i = 0; i < is.length; i++) { compared++; if (Math.abs(was[i] - is[i]) > step * 0.51 + 1e-4) return c + '[' + i + ']'; } } return ''; });
  ok('each beat kept is what the engine gives now, to half of one level in sixty-four', off.length === 0 && compared > 30000, off.slice(0, 4).join(', ') || compared + ' samples');

  /* The ejection fraction and pressures each lesion is taught with; an output of 2 L/min is a patient in tamponade. */
  const EF = { lflg: [0, 0.40], hfref: [0, 0.40], fmr: [0, 0.45], tamponade: [0.4, 0.8] }, AO = { tamponade: [50, 100], amyloid: [80, 130], fmr: [80, 130], hfref: [80, 130], lflg: [80, 130], ar: [130, 180] };
  const ill = each((n, id, { m }) => { const ef = EF[id] || [0.50, 0.80], ao = AO[id] || [85, 160];
    return !range(m.ef, ...ef) ? 'EF ' + m.ef.toFixed(2) : !range(m.aoSys, ...ao) ? 'aorta ' + m.aoSys.toFixed(0) : !range(m.co, id === 'tamponade' ? 1.7 : 3.3, 7.0) ? 'output ' + m.co.toFixed(1) : ''; });
  ok('each has the ejection fraction, the aortic pressure and the output its lesion is taught with', ill.length === 0, ill.join(', '));
  const both = each((n, id) => { for (let t = 0; t < 1; t += 0.05) { const s = X.state(id, t); if (s.mv > 0.15 && s.av > 0.15) return 'at ' + t.toFixed(2); } return ''; });
  ok('and never has its mitral and aortic valves open together', both.length === 0, both.join(', '));
  const low = each((n, id) => { if (id === 'rv-strain') return ''; let most = 0; for (let t = 0; t < X.beat(id).beats; t += 1 / 128) most = Math.max(most, X.state(id, t).tapse * 10); return most < 17 ? most.toFixed(1) + ' mm' : ''; });
  ok('TAPSE is 17 mm or more where the right ventricle is not the lesion', low.length === 0, low.join(', '));

  const told = [], sums = each((n, id, { m }) => { if (!(ctx.EchoBlind.GRADES[id] || {}).pressure) return ''; const j = G.measure(id, E), ra = E.raPressure(j.ivcD, j.ivcCollapse), sum = E.pasp(j.trVmax, ra), band = ra === 3 ? [0, 5] : ra === 8 ? [5, 10] : [10, 20];
    told.push(n + ' ' + sum.toFixed(0) + ' for ' + m.rvSys.toFixed(0)); return Math.abs(sum - m.rvSys) > 10 ? told[told.length - 1] : !range(m.raMean, band[0] - 3, band[1] + 3) ? 'right atrium ' + m.raMean.toFixed(1) + ' in the band of ' + ra : ''; });
  ok('the right ventricular pressure taught is within 10 mmHg of the one the engine has there, and the vena cava says the right atrium\'s', told.length === 6 && sums.length === 0, sums.join(', ') || told.join(', '));

  /* The second way of reading a half-time: from the trace itself, joined between its samples, with no line laid along it. */
  const direct = id => { const a = X.beat(id).ch.uav.a, n = a.length; let k = 0; a.forEach((v, i) => { if (v < a[k]) k = i; }); const half = a[k] * Math.SQRT1_2; for (let i = k + 1; i < k + n; i++) { const p = a[(i - 1) % n], q = a[i % n]; if (q >= half) return (i - 1 - k + (p - half) / (p - q)) * 800 / n; } return NaN; };
  const line = E.LESIONS.find(l => l.id === 'ar-pht').bands.find(b => b.grade === 'severe').upTo, times = [];
  const near = each((n, id, { m }) => { if (id !== 'ar') return ''; const slope = G.read(id, 'aortic-leak', E).ms, by = direct(id); times.push(slope + ' and ' + by.toFixed(0));
    return !(slope <= line - 30 && by <= line - 30) ? slope + ' and ' + by.toFixed(0) + ' ms' : !(m.rf >= 0.5 && m.aoDia <= 55 && m.lvEdp > 18) ? 'fraction ' + m.rf.toFixed(2) + ', diastolic ' + m.aoDia.toFixed(0) + ', end-diastolic ' + m.lvEdp.toFixed(0) : ''; });
  ok('the aortic leak\'s half-time is 30 ms and more under the line for severe, by its slope and by the trace itself, in a leak that is severe by its fraction', line === 200 && times.length === 3 && near.length === 0, near.join(', ') || times.join('; ') + ' ms');
  const waves = [], held = each((n, id, { m }) => { if (id !== 'mr') return ''; const said = 'mean ' + m.laMean.toFixed(0) + ' for ' + m.lvEdp.toFixed(0) + ', a ' + m.a.toFixed(0) + ', v ' + m.v.toFixed(0); waves.push(said); return m.v >= m.a + 5 && Math.abs(m.lvEdp - m.laMean) <= 5 ? '' : said; });
  ok('in the chronic mitral leak the left atrium\'s v wave stands 5 mmHg over its a wave, and its mean is within 5 of the ventricle\'s end-diastolic pressure', waves.length === 3 && held.length === 0, held.join('; ') || waves.join('; '));
  const areas = [], wide = each((n, id) => { if (id !== 'ms') return ''; const a = E.mvaByPht(G.read(id, 'stenosis', E).ms), is = X.narrowed(id).mitral; areas.push(a.toFixed(2) + ' for ' + is); return Math.abs(a - is) > is * 0.15 ? a.toFixed(2) + ' for ' + is : ''; });
  ok('the area by half-time is within 15% of the valve the engine has', areas.length === 3 && wide.length === 0, wide.join(', ') || areas.join(', '));

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
