#!/usr/bin/env node
/*
 * Echo Studio cath lab, Tier 1 registry and teaching snapshot.
 *
 *   node tests/verify-echo-cath-pure.js
 *
 * Pressures come from Circulation. Left atrial mean is not labelled a wedge
 * pressure. Owner-held recipes are read and not moved. Display gain is not
 * an input.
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
const finite = v => typeof v === 'number' && isFinite(v);

const ROOT = path.join(__dirname, '..');
const shim = {}; shim.window = shim; vm.createContext(shim);
for (const rel of ['core/echo', 'core/circulation', 'core/echobeats', 'core/echoheart', 'core/echosigns', 'core/echolive', 'core/echopath', 'core/echocath', 'core/echoteach', 'ui/echo', 'ui/echocath', 'ui/echoteach'])
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', rel + '.js'), 'utf8'), shim, { filename: rel });
const P = shim.EchoPath, C = shim.EchoCath, T = shim.EchoTeach, H = shim.EchoHeart, U = shim.EchoCathUI;

head('registry and held recipes');
ok('EchoPath, EchoCath and EchoTeach loaded', !!(P && C && T && U));
ok('every drawn Tier 1 heart is an EchoHeart case', P.TIER1.filter(d => d.drawn).every(d => H.CASES[d.id]));
ok('the later drawn hearts are in the registry and have an EchoHeart case',
   ['ar', 'hfref', 'lflg', 'plflg', 'fmr', 'amr', 'rvi', 'pnf', 'rest', 'rwma', 'pms'].every(id => P.byId(id) && P.byId(id).drawn === true && H.CASES[id]));
{
  const held = P.held();
  ok('the drawn aortic stenosis orifice is still 0.8 cm²', held.asAortic === 0.8, String(held.asAortic));
  ok('the drawn mitral stenosis orifice is still 1.0 cm²', held.msMitral === 1, String(held.msMitral));
  ok('the drawn mitral regurgitant orifice is the owner\'s 5 and 0.55 cm²', held.mrMitral[0] === 5 && held.mrMitral[1] === 0.55, held.mrMitral.join(' '));
}

head('catheter readings from the engine');
const normal = C.solve('normal');
const as = C.solve('as');
const ms = C.solve('ms');
const ar = C.solve('ar');
const hfref = C.solve('hfref');
const lflg = C.solve('lflg');
ok('a normal solve returns finite left-heart pressures',
   finite(normal.readings.lvSys) && finite(normal.readings.aoDia) && finite(normal.readings.laMean) && normal.beat.plv.length > 10,
   JSON.stringify([normal.readings.lvSys, normal.readings.aoDia, normal.beat.plv.length]));
ok('normal left ventricular peak pressure exceeds aortic diastolic pressure',
   normal.readings.lvSys > normal.readings.aoDia, normal.readings.lvSys + ' vs ' + normal.readings.aoDia);
ok('the drawn aortic stenosis peak LV–aortic gradient is at least 40 mmHg above the normal heart',
   as.readings.peakLvAo - normal.readings.peakLvAo >= 40,
   as.readings.peakLvAo.toFixed(1) + ' vs ' + normal.readings.peakLvAo.toFixed(1));
ok('mitral stenosis raises left atrial mean pressure above the normal heart',
   ms.readings.laMean > normal.readings.laMean + 8,
   ms.readings.laMean.toFixed(1) + ' vs ' + normal.readings.laMean.toFixed(1));
ok('aortic regurgitation lowers aortic diastolic pressure below the normal heart',
   ar.readings.aoDia < normal.readings.aoDia - 15,
   ar.readings.aoDia.toFixed(1) + ' vs ' + normal.readings.aoDia.toFixed(1));
ok('HFrEF ejection fraction is below the normal heart',
   hfref.readings.ef < normal.readings.ef - 0.2,
   hfref.readings.ef.toFixed(3) + ' vs ' + normal.readings.ef.toFixed(3));
ok('tricuspid regurgitation raises right atrial mean pressure above the normal heart',
   C.solve('tr').readings.raMean > normal.readings.raMean + 4,
   C.solve('tr').readings.raMean.toFixed(1) + ' vs ' + normal.readings.raMean.toFixed(1));
ok('pulmonic stenosis raises right ventricular peak pressure above the normal heart',
   C.solve('ps').readings.rvSys > normal.readings.rvSys + 8,
   C.solve('ps').readings.rvSys.toFixed(1) + ' vs ' + normal.readings.rvSys.toFixed(1));
ok('pulmonic stenosis raises the peak right ventricular to pulmonary gradient above the normal heart',
   C.solve('ps').readings.peakRvPa > normal.readings.peakRvPa + 12,
   C.solve('ps').readings.peakRvPa.toFixed(1) + ' vs ' + normal.readings.peakRvPa.toFixed(1));
ok('low-flow stenosis has a lower mean aortic gradient than the drawn severe stenosis, and a lower ejection fraction than normal',
   lflg.readings.meanAvGrad < as.readings.meanAvGrad - 15 && lflg.readings.ef < normal.readings.ef - 0.2,
   lflg.readings.meanAvGrad.toFixed(1) + ' vs AS ' + as.readings.meanAvGrad.toFixed(1) + ', EF ' + lflg.readings.ef.toFixed(3));
{
  const area = H.CASES.lflg.engine.valves.aortic[0], jet = H.beat('lflg').ch.uav.hi;
  ok('low-flow stenosis meets its own definition: an area of 1.0 cm² or less, under 4 m/s and 40 mmHg, with an ejection fraction under 50%',
     area <= 1 && jet < 4 && lflg.readings.meanAvGrad < 40 && lflg.readings.ef < 0.5 && P.CATH.lflg.engine.valves.aortic[0] === area,
     `${area} cm², ${jet.toFixed(2)} m/s, ${lflg.readings.meanAvGrad.toFixed(1)} mmHg, EF ${(lflg.readings.ef * 100).toFixed(0)}%`);
}
const plflg = C.solve('plflg'), fmr = C.solve('fmr'), mrCath = C.solve('mr');
ok('paradoxical low-flow stenosis keeps the ejection fraction near normal and the mean gradient below the drawn severe stenosis',
   plflg.readings.ef > normal.readings.ef - 0.08 && plflg.readings.meanAvGrad < as.readings.meanAvGrad - 15,
   'EF ' + plflg.readings.ef.toFixed(3) + ', gradient ' + plflg.readings.meanAvGrad.toFixed(1) + ' vs AS ' + as.readings.meanAvGrad.toFixed(1));
const amr = C.solve('amr'), mrNow = C.solve('mr'), rvi = C.solve('rvi'), strain = C.solve('rv-strain');
ok('acute mitral regurgitation raises left atrial mean pressure above the drawn chronic leak',
   amr.readings.laMean > mrNow.readings.laMean + 2,
   amr.readings.laMean.toFixed(1) + ' vs ' + mrNow.readings.laMean.toFixed(1));
ok('right ventricular infarction raises right atrial mean pressure above normal and keeps pulmonary systolic pressure below acute strain',
   rvi.readings.raMean > normal.readings.raMean + 1.5 && rvi.readings.paSys < strain.readings.paSys - 20,
   'RA ' + rvi.readings.raMean.toFixed(1) + ' vs ' + normal.readings.raMean.toFixed(1) + ', PA ' + rvi.readings.paSys.toFixed(1) + ' vs strain ' + strain.readings.paSys.toFixed(1));
const pnf = C.solve('pnf'), rest = C.solve('rest'), rwma = C.solve('rwma'), weak = C.solve('hfref');
ok('pseudonormal filling raises left ventricular end-diastolic pressure above the normal heart',
   pnf.readings.lvEdp > normal.readings.lvEdp + 4,
   pnf.readings.lvEdp.toFixed(1) + ' vs ' + normal.readings.lvEdp.toFixed(1));
{
  /* The two whose atrial kick is kept strong for its A wave: the table and the explanation both say what that does. */
  const LOWS = ['hfpef', 'pnf'].map(id => [C.solve(id), T.explain(T.snapshot(id)).join(' ')]), said = /left atrial mean read low/;
  ok('a heart whose left atrial mean reads low for its end-diastolic pressure says so, in the cath lab and in the explanation, and no other does',
     LOWS.every(([c, t]) => c.readings.lvEdp - c.readings.laMean > 10 && said.test(c.note) && said.test(t)) && ![mrCath, normal, rest].some(c => said.test(c.note)) && !said.test(T.explain(T.snapshot('mr')).join(' ')),
     LOWS.map(([c]) => c.id + ' ' + c.readings.laMean.toFixed(0) + ' for ' + c.readings.lvEdp.toFixed(0)).join(', '));
}
ok('restrictive filling raises left ventricular end-diastolic pressure above pseudonormal filling',
   rest.readings.lvEdp > pnf.readings.lvEdp + 4,
   rest.readings.lvEdp.toFixed(1) + ' vs ' + pnf.readings.lvEdp.toFixed(1));
ok('a regional wall-motion abnormality keeps the ejection fraction between the normal heart and the globally weak ventricle',
   rwma.readings.ef < normal.readings.ef - 0.08 && rwma.readings.ef > weak.readings.ef + 0.15,
   rwma.readings.ef.toFixed(3) + ' vs normal ' + normal.readings.ef.toFixed(3) + ' and weak ' + weak.readings.ef.toFixed(3));
const pms = C.solve('pms');
ok('prosthetic mitral stenosis raises the mean mitral gradient above normal and keeps it below the drawn native stenosis',
   pms.readings.meanMvGrad > normal.readings.meanMvGrad + 2 && pms.readings.meanMvGrad < ms.readings.meanMvGrad - 1,
   pms.readings.meanMvGrad.toFixed(1) + ' vs normal ' + normal.readings.meanMvGrad.toFixed(1) + ' and native ' + ms.readings.meanMvGrad.toFixed(1));
ok('functional mitral regurgitation lowers the ejection fraction below the drawn prolapse leak and raises left atrial mean pressure',
   fmr.readings.ef < mrCath.readings.ef - 0.2 && fmr.readings.laMean > mrCath.readings.laMean + 8,
   'EF ' + fmr.readings.ef.toFixed(3) + ' vs ' + mrCath.readings.ef.toFixed(3) + ', LA ' + fmr.readings.laMean.toFixed(1) + ' vs ' + mrCath.readings.laMean.toFixed(1));
ok('every drawn heart has a left atrial mean pressure above nought',
   ['normal'].concat(P.TIER1.filter(d => d.drawn).map(d => d.id)).every(id => C.solve(id).readings.laMean > 0),
   ['normal'].concat(P.TIER1.filter(d => d.drawn).map(d => d.id)).filter(id => !(C.solve(id).readings.laMean > 0)).map(id => id + ' ' + C.solve(id).readings.laMean.toFixed(1)).join(', ') || 'all above nought');
{
  /* The picture and the catheter are of one heart: its E/e′, its vena cava, and what each lesion does to the pressures. */
  const ids = P.TIER1.filter(d => d.drawn).map(d => d.id), r = id => C.solve(id).readings, shape = id => Object.assign({}, H.SHAPE, H.CASES[id]);
  const inflow = id => shim.EchoSigns.read(id, 'inflow', shim.Echo).marks, ratio = id => { const e = inflow(id)[0]; return e ? Math.abs(e.v) * 100 / shape(id).tissue[0] : NaN; };
  const calm = ids.filter(id => r(id).laMean <= 8), high = calm.filter(id => !(ratio(id) < 14));
  ok('no heart whose left atrial mean is 8 mmHg or less has an E/e′ of 14 or more', calm.length >= 6 && calm.includes('as') && high.length === 0, (high.length ? high : calm).map(id => id + ' ' + ratio(id).toFixed(1)).join(', '));
  ok('the paradoxical low-flow stenosis has both raised, an E/e′ of 14 or more and a left atrial mean of 15 or more, and has its A wave', ratio('plflg') >= 14 && r('plflg').laMean >= 15 && inflow('plflg').length === 2, ratio('plflg').toFixed(0) + ' and ' + r('plflg').laMean.toFixed(0));
  /* The pressure the rule gives for a vena cava, and the right atrial means it may stand for here. */
  const BAND = { 3: [-3, 8.9], 8: [4, 14], 15: [9, 25] }, off = ids.filter(id => { const b = BAND[shim.Echo.raPressure(shape(id).ivc[0], shape(id).ivc[1] * 100)]; return !b || r(id).raMean < b[0] || r(id).raMean > b[1]; });
  ok('each vena cava is drawn for the right atrial pressure the catheter reads', off.length === 0, off.map(id => id + ' ' + shape(id).ivc.join('/') + ' for ' + r(id).raMean.toFixed(0)).join(', ') || ids.length + ' hearts');
  const a = r('amr'), esv = a.sv / a.ef - a.sv;
  ok('the acute mitral leak floods an atrium that has not stretched, from a ventricle that is not emptied', a.laMean >= 25 && a.laV >= 40 && a.ef >= 0.65 && a.ef <= 0.76 && esv >= 40, 'mean ' + a.laMean.toFixed(0) + ', v ' + a.laV.toFixed(0) + ', EF ' + (a.ef * 100).toFixed(0) + ', end-systolic ' + esv.toFixed(0) + ' mL');
  const t = C.solve('tamponade'), says = /tachycardia/;
  /* One breath of five beats, which the cath lab's kept window is. */
  const m = shim.Circulation.measure(shim.Circulation.simulate(P.recipe('tamponade'), { seconds: 40, dt: 0.0005, keep: 4, every: 4 }));
  ok('tamponade has a systolic pressure of 70, a paradoxical pulse over 10 mmHg, and says why its rate is not fast', Math.round(m.aoSys) >= 70 && m.pulsus > 10 && says.test(t.note) && shim.Echo.DISEASES.find(d => d.id === 'tamponade').quantitative.some(q => says.test(q)) && !says.test(C.solve('normal').note), m.aoSys.toFixed(0) + '/' + m.aoDia.toFixed(0) + ', pulsus ' + m.pulsus.toFixed(1));
}
ok('no reading is keyed as a wedge pressure',
   !('pcwp' in normal.readings) && !('wedge' in normal.readings));
ok('the solve says left atrial mean is not a wedge pressure',
   /Neither is a wedge pressure/.test(normal.note) && /Left atrial mean/.test(normal.note));

{
  /* The three numbers of the severe line, each read from the line itself and held to the heart drawn beside it. */
  const said = shim.Echo.DISEASES.find(d => d.id === 'mr').quantitative.find(q => /^Severe primary/.test(q)), n = re => parseFloat((said.match(re) || [])[1]);
  const leak = shim.Circulation.measure(shim.Circulation.simulate(P.recipe('mr'), { seconds: 40, dt: 0.0005, keep: 1.6, every: 4 })), line = [n(/orifice ([\d.]+)/), n(/volume (\d+)/), n(/fraction (\d+)/)];
  ok('the drawn mitral regurgitation is severe by every number of its own line: orifice, regurgitant volume and regurgitant fraction',
     line.every(finite) && P.held().mrMitral[1] >= line[0] && leak.backM >= line[1] && leak.rf * 100 >= line[2], `${P.held().mrMitral[1]} cm², ${leak.backM.toFixed(0)} mL, ${(leak.rf * 100).toFixed(0)}% against ${line.join(', ')}`);
}

head('the engine arrives late');
{
  /* The split build runs Echo Studio's file first and loads Circulation when the cath lab is opened. */
  const late = {}; late.window = late; vm.createContext(late); const load = rel => vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', rel + '.js'), 'utf8'), late, { filename: rel });
  ['core/echo', 'core/echobeats', 'core/echoheart', 'core/echolive', 'core/echopath', 'core/echocath'].forEach(load);
  let before = ''; try { late.EchoCath.solve('normal'); } catch (e) { before = e.message; }
  load('core/circulation'); let after = null, said = ''; try { after = late.EchoCath.solve('normal').readings.lvEdp; } catch (e) { said = e.message; }
  ok('a cath lab loaded before the engine says so, and solves once the engine is there', /not loaded/.test(before) && finite(after), said || `${before}; then ${after}`);
}

head('gain is not a catheter input');
{
  C.clear();
  const a = C.solve('normal', { hr: 75, preload: 1, afterload: 1, contractility: 1, rhythm: 'sinus', seed: 1 });
  const b = C.solve('normal', { hr: 75, preload: 1, afterload: 1, contractility: 1, rhythm: 'sinus', seed: 1, gain: 1.8 });
  ok('the same physiology with a different display gain returns the same peak LV pressure',
     a.readings.lvSys === b.readings.lvSys && a.key === b.key, a.key + ' / ' + b.key);
}

head('teaching snapshot');
{
  C.solve('as');
  C.solve('ar');
  const snap = T.snapshot('as');
  const lines = T.explain(snap);
  const ctx = T.apexContext(snap);
  ok('the snapshot is educational and names the drawn stenosis', snap.educational === true && snap.id === 'as' && snap.drawn === true);
  ok('the explanation reads the solved peak gradient', lines.some(l => /Peak left ventricular to aortic gradient/.test(l)));
  ok('the explanation refuses to call left atrial mean a wedge pressure', lines.some(l => /Neither figure is a wedge pressure/.test(l)));
  ok('the explanation names right atrial mean pressure', lines.some(l => /Right atrial mean pressure/.test(l)));
  ok('Apex context stays educational and carries no question-bank fields',
     ctx.educational === true && ctx.source === 'systole-echo-teach' && ctx.stem === undefined && ctx.question === undefined && ctx.bank === undefined);
  C.solve('hcm');
  ok('the hypertrophic heart says its catheter pressures leave out the outflow obstruction, and the stenosis does not',
     T.explain(T.snapshot('hcm')).some(l => /leave out the outflow obstruction/.test(l)) && !lines.some(l => /outflow obstruction/.test(l)));
  const drawnAr = T.snapshot('ar');
  ok('aortic regurgitation is drawn, and its snapshot says so',
     drawnAr.drawn === true && !T.explain(drawnAr).some(l => /does not yet draw/.test(l)));
  const q = T.viva(snap);
  ok('the stenosis viva asks for the peak gradient the snapshot holds',
     q && /peak left ventricular to aortic gradient/.test(q.ask) && q.value === Math.round(snap.readings.peakLvAo), q && String(q.value));
  ok('the model accepts its own reading and refuses a distant one',
     T.mark(snap, q.value).ok === true && T.mark(snap, q.value + 20).ok === false);
  C.solve('tr'); C.solve('ps'); C.solve('pr'); C.solve('rv-strain'); C.solve('hfpef');
  const trQ = T.viva(T.snapshot('tr')), psQ = T.viva(T.snapshot('ps')), prQ = T.viva(T.snapshot('pr'));
  const strainQ = T.viva(T.snapshot('rv-strain')), hfpefQ = T.viva(T.snapshot('hfpef'));
  ok('the tricuspid regurgitation viva asks for right atrial mean pressure',
     trQ && /right atrial mean/.test(trQ.ask) && trQ.value === Math.round(C.last('tr').readings.raMean), trQ && String(trQ.value));
  ok('the pulmonic stenosis viva asks for the peak right ventricular to pulmonary gradient',
     psQ && /peak right ventricular to pulmonary/.test(psQ.ask) && psQ.value === Math.round(C.last('ps').readings.peakRvPa), psQ && String(psQ.value));
  ok('the pulmonary regurgitation viva asks for pulmonary artery diastolic pressure',
     prQ && /pulmonary artery diastolic/.test(prQ.ask) && prQ.value === Math.round(C.last('pr').readings.paDia), prQ && String(prQ.value));
  ok('the right ventricular strain viva asks for pulmonary artery systolic pressure',
     strainQ && /pulmonary artery systolic/.test(strainQ.ask) && strainQ.value === Math.round(C.last('rv-strain').readings.paSys), strainQ && String(strainQ.value));
  ok('the preserved-EF heart failure viva asks for left ventricular end-diastolic pressure',
     hfpefQ && /end-diastolic pressure/.test(hfpefQ.ask) && hfpefQ.value === Math.round(C.last('hfpef').readings.lvEdp), hfpefQ && String(hfpefQ.value));
  ok('the viva is absent until the catheter has solved', (C.clear(), T.viva(T.snapshot('hfpef')) === null));
}

head('fibrillation, and a valve not to be read');
{
  const c = C.solve('as', { hr: 75, rhythm: 'afib' }), b = c.beat, n = b.vlv.length - 1, s = C.solve('as').beat;
  /* The last nominal beat began and ended 32 mL and 100 mmHg apart, and a straight line closed it. */
  ok('the loop drawn in fibrillation is one whole beat, from contraction to contraction, left open, and the note says so', b.fib && b.whole && Math.abs(b.plv[0] - b.plv[n]) < 10 && /mean of the beats kept/.test(c.note) && !s.fib && !/fibrillation/.test(C.solve('as').note), Math.abs(b.vlv[0] - b.vlv[n]).toFixed(0) + ' mL and ' + Math.abs(b.plv[0] - b.plv[n]).toFixed(0) + ' mmHg apart');
  ok('the infarcted right ventricle says its tricuspid valve is not to be read, on both tabs', /does not shut fully/.test(C.solve('rvi').note) && shim.Echo.DISEASES.find(d => d.id === 'rvi').quantitative.some(q => /does not shut fully/.test(q)));
}

head('cath markup');
{
  C.solve('as');
  const html = U.html({ tab: 'cath', disease: 'as' });
  ok('the cath panel names the lab and draws both canvases', /Cath lab/.test(html) && /echo-cath-trace/.test(html) && /echo-cath-pv/.test(html));
  ok('the readings table labels left atrial mean and does not label a row PCWP',
     /Left atrial mean/.test(html) && !/>PCWP</.test(html) && !/PCWP/.test(html.replace(/wedge pressure/g, '')));
  ok('the readings table names the peak right ventricular to pulmonary gradient',
     /Peak RV–PA gradient/.test(html));
  ok('aortic regurgitation is offered on the catheter list', /data-echo-path="ar"/.test(html));
}

head('the order the installed app loads them in');
{
  /* scripts/build-pwa.js puts these in a file of their own, which may run before the engine's. */
  const late = {}; late.window = late; vm.createContext(late); const run = rel => vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', rel + '.js'), 'utf8'), late, { filename: rel });
  ['core/echo', 'core/echobeats', 'core/echoheart', 'core/echolive', 'core/echopath', 'core/echocath', 'core/echoteach'].forEach(run); run('core/circulation');
  let said = ''; try { said = late.EchoCath.solve('as') ? 'solved' : 'nothing'; } catch (e) { said = e.message; }
  let picked = ''; try { picked = late.EchoPath.recipe('as') ? 'solved' : 'nothing'; } catch (e) { picked = e.message; }
  ok('with the circulation engine loaded after them, Cath lab and the hearts it reads still solve', said === 'solved' && picked === 'solved', said + ', ' + picked);
}

{
  /* An unknown heart may be a version of its own (EchoHeart.VERSIONS): what was solved for one is not the other's. */
  const own = C.solve('ar').readings.aoDia, H0 = H; H0.useVersion('ar', 2); const other = C.solve('ar').readings.aoDia, held = C.last('ar'); H0.useVersion('ar', 0); const back = C.solve('ar').readings.aoDia;
  ok('a version of a heart is solved for itself, and the heart\'s own pressures are its own again afterwards', Math.abs(other - own) > 0.5 && back === own && !!held && held.readings.aoDia === other, [own, other, back].map(x => x.toFixed(1)).join(' '));
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
