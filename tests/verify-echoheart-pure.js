#!/usr/bin/env node
/*
 * The heart Echo Studio draws: src/core/echoheart.js, echobeats.js, echoscan.js and echosigns.js.
 *
 *   node tests/verify-echoheart-pure.js
 *
 * Pure Node. The picture is computed from the app's own circulation engine, and it stands beside a table of clinical
 * numbers on the same screen, so what is held here is that the two agree, and that the picture shows what its words say.
 *
 * What is measured, rather than assumed:
 *   - the baked beats are what the engine gives today for each recipe, to half of one level in sixty-four;
 *   - what a reader measures on the model's own Doppler traces, and the calculator on its own measurements, is graded by
 *     src/core/echo.js as the diagnosis says, and an area it works out is the area the engine was given;
 *   - the numbers the diagnoses' own lines name (above 25%, 8 cm/s or more, 50 mmHg or more, a dimensionless index under 0.25,
 *     TAPSE of 17 mm) are read out of those lines, not written here, and the model clears each;
 *   - HCM colour and Doppler read the same outflow speed, and the aortic stenosis Doppler, its gradient and the calculator
 *     share one displayed velocity;
 *   - the normal heart is normal by the normal ranges of the same file;
 *   - in every view of every diagnosis the outlines are numbers, the left ventricle empties in systole, and the mitral and
 *     aortic valves are not open together;
 *   - a narrowed valve's hole is drawn to scale: its area, measured on the outline, is the area it stands for;
 *   - each line of "What to look for" has one sign, in a view its diagnosis names, at a mark that is inside the picture;
 *   - on the scan itself: fluid lies thick round the heart in tamponade and in no other; calcium casts a shadow; a leak is past the
 *     Doppler limit inside the atrium and a normal heart has none; filling runs toward the probe and ejection away; a wall
 *     stands between the pulmonary artery and the left atrium; walls and valves are brighter than the cavities they bound;
 *     and four-chamber colour in early filling stays a margin inside the sector edge;
 *   - the same moment is the same picture each time, and one half swept is empty past the beam.
 * What it does not hold: that a cardiologist would take the picture for a patient's. That was judged by eye, on stills.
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

const ROOT = path.join(__dirname, '..');
const ctx = {}; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['echo', 'echobeats', 'echoheart', 'echoscan', 'echosigns']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'core', f + '.js'), 'utf8'), ctx, { filename: f });
const E = ctx.Echo, H = ctx.EchoHeart, S = ctx.EchoSigns, Scan = ctx.EchoScan, K = H.TISSUE;
const IDS = E.DISEASES.map(d => d.id), HEARTS = ['normal'].concat(IDS), TIMES = Array.from({ length: 20 }, (_, i) => i / 20);
const line = (id, word) => { const d = E.DISEASES.find(x => x.id === id), l = d.quantitative.concat(d.qualitative).find(t => t.includes(word)); return l || ''; };
const numberIn = (text, re) => { const m = text.match(re); return m ? parseFloat(m[1]) : NaN; };
const J = JSON.stringify;

head('the beats are the engine\'s');
{
  const { run, CHANNELS } = require(path.join(ROOT, 'tools', 'echo-bake.js'));
  const cases = Object.keys(H.CASES);
  ok('every diagnosis on the screen has a heart, and the normal one', HEARTS.every(id => H.CASES[id]) && cases.length === HEARTS.length, cases.join(' '));
  const off = []; let compared = 0;
  for (const id of cases) {
    const b = H.beat(id), now = run(id).ch;
    for (const c of CHANNELS) {
      const was = b.ch[c], is = now[c]; if (!was || !is || was.a.length !== is.length) { off.push(id + ' ' + c + ' missing'); continue; }
      const step = (Math.max(...is) - Math.min(...is)) / (H.LEVELS.length - 1);
      for (let i = 0; i < is.length; i++) { compared++; if (Math.abs(was.a[i] - is[i]) > step * 0.51 + 1e-4) { off.push(`${id} ${c}[${i}] ${was.a[i].toFixed(3)} for ${is[i].toFixed(3)}`); break; } }
    }
  }
  ok('and each is what the engine gives for its recipe now, to half of one level in sixty-four (node tools/echo-bake.js writes them again)', off.length === 0 && compared > 5000, off.slice(0, 4).join(' | ') || compared + ' samples');
}

head('what is measured on them agrees with the tables beside them');
{
  const read = (id, name) => S.read(id, name || S.traceOf(id), E), top = r => Math.max(...r.marks.map(m => Math.abs(m.v)));
  const recipe = (id, valve, i) => (H.CASES[id].engine.valves || {})[valve][i], m = id => S.measure(id, E);
  const as = read('as'), asM = m('as'), asArea = E.continuityArea(asM.lvotD, asM.lvotVti, asM.avVti);
  ok('aortic stenosis: its peak velocity and its area are both graded severe', E.grade('as-vmax', top(as)).grade === 'severe' && E.grade('as-ava', asArea).grade === 'severe', `${top(as).toFixed(2)} m/s, ${asArea.toFixed(2)} cm²`);
  ok('and the area by continuity is the area the engine was given', Math.abs(asArea - H.narrowed('as').aortic) < 0.08, `${asArea.toFixed(2)} for ${H.narrowed('as').aortic}`);
  const di = E.dimensionlessIndex(asM.lvotVti, asM.avVti), vtiRange = E.MEASUREMENTS.find(q => q.id === 'lvot-vti').normal;
  ok('and its dimensionless index is under the 0.25 its own line names, with an LVOT VTI inside the printed range', di < 0.25 && asM.lvotVti >= vtiRange[0] && asM.lvotVti <= vtiRange[1], `${di.toFixed(3)}; LVOT VTI ${asM.lvotVti} for ${vtiRange.join('–')}`);
  const asShown = +asM.avVmax, asGrad = Math.round(E.gradient(asShown));
  ok('and the Doppler peak, its gradient and the calculator all use that one-decimal velocity', as.marks[0].text === asShown.toFixed(1) + ' m/s' && as.note.includes('a gradient of ' + asGrad + ' mmHg'), `${as.marks[0].text}; ${as.note}; calculator ${asShown} m/s, ${asGrad} mmHg`);
  const mr = m('mr'), ero = E.pisaEro(mr.pisaR, mr.alias, mr.regVmax), given = recipe('mr', 'mitral', 1);
  ok('mitral regurgitation: the orifice by PISA is the one the engine leaks through, graded severe, and so is the volume', Math.abs(ero - given) < 0.03 && E.grade('mr-ero', ero).grade === 'severe' && E.grade('mr-rvol', E.regurgitantVolume(ero, mr.regVti)).grade === 'severe', `${ero.toFixed(2)} for ${given} cm², ${E.regurgitantVolume(ero, mr.regVti).toFixed(0)} mL`);
  const ms = read('ms'), msArea = E.mvaByPht(ms.ms);
  ok('mitral stenosis: the area by pressure half-time is the area the engine was given, and is graded severe or worse', Math.abs(msArea - H.narrowed('ms').mitral) < 0.1 && /severe/.test(E.grade('ms-mva', msArea).grade), `${ms.ms} ms, ${msArea.toFixed(2)} for ${H.narrowed('ms').mitral} cm²`);
  const obstructs = numberIn(line('hcm', 'mmHg'), /(\d+) mmHg/), hcm = read('hcm'), aortic = read('as');
  ok('hypertrophic cardiomyopathy: its gradient is past the one its own line calls significant, and peaks later in ejection than a fixed stenosis does', E.gradient(top(hcm)) >= obstructs && hcm.marks[0].t % 1 > aortic.marks[0].t % 1 + 0.05, `${E.gradient(top(hcm)).toFixed(0)} mmHg for ${obstructs}; peaks at ${(hcm.marks[0].t % 1).toFixed(2)} for ${(aortic.marks[0].t % 1).toFixed(2)}`);
  const peakAt = hcm.marks[0].t % 1, outflow = view => { const stream = H.pose(view, H.state('hcm', peakAt)).flow.find(f => !f.shell && f.at >= 2); return stream ? stream.v : 0; };
  const colourPeak = Math.min(outflow('plax'), outflow('a3c'));
  ok('and colour on the long axis and the three-chamber view reads that same outflow speed, not the engine\'s aortic jet', Math.abs(colourPeak - top(hcm)) < 0.05 && colourPeak > H.beat('hcm').ch.uav.hi + 1, `${colourPeak.toFixed(2)} vs Doppler ${top(hcm).toFixed(2)}, engine ${H.beat('hcm').ch.uav.hi.toFixed(2)}`);
  ok('and its caption says the late-peaking curve is drawn', /drawn/.test(hcm.note), hcm.note);
  const tapseMm = id => { let mx = 0; for (let t = 0; t < (H.CASES[id].beats || 1); t += 1 / 128) mx = Math.max(mx, H.state(id, t).tapse); return mx * 10; };
  const lowTapse = IDS.concat(['normal']).filter(id => id !== 'rv-strain' && id !== 'rvi' && tapseMm(id) < 17);
  ok('TAPSE stays at or above 17 mm except where the right ventricle itself is the weak chamber', lowTapse.length === 0 && tapseMm('rv-strain') < 17 && tapseMm('rvi') < 17, lowTapse.map(id => id + ' ' + tapseMm(id).toFixed(1)).join(', ') || `rv-strain ${tapseMm('rv-strain').toFixed(1)}, rvi ${tapseMm('rvi').toFixed(1)}`);
  const swing = id => { const v = read(id, 'inflow').marks.map(x => x.v); return (1 - Math.min(...v) / Math.max(...v)) * 100; };
  const tam = numberIn(line('tamponade', 'Mitral inflow variation'), /above (\d+)%/), con = numberIn(line('constriction', 'respiratory variation'), /above (\d+)%/);
  ok('tamponade and constriction: the mitral inflow varies with the breath by more than each one\'s own line asks', swing('tamponade') > tam && swing('constriction') > con, `${swing('tamponade').toFixed(0)}% for ${tam}, ${swing('constriction').toFixed(0)}% for ${con}`);
  const brisk = numberIn(line('constriction', 'Medial e'), /(\d+) cm\/s or more/), e = id => top(S.read(id, 'annulus', E));
  ok('the annulus is brisk in constriction, past its own line, and slow in amyloid and in HFpEF', e('constriction') >= brisk && e('amyloid') < brisk && e('hfpef') < brisk, `${e('constriction')} for ${brisk}; ${e('amyloid')}, ${e('hfpef')} cm/s`);
  const signs60 = numberIn(line('rv-strain', '60/60'), /gradient under (\d+) mmHg/), tr = E.gradient(top(read('rv-strain')));
  ok('acute right ventricular strain: a raised tricuspid gradient, still under the one its 60/60 line names', tr > 30 && tr < signs60, `${tr.toFixed(0)} mmHg for ${signs60}`);
  const range = id => { const x = E.MEASUREMENTS.find(q => q.id === id); return [Math.max(x.normal[0], (x.normalF || x.normal)[0]), Math.min(x.normal[1], (x.normalF || x.normal)[1])]; }, inside = (v, [a, b]) => v >= a && v <= b;
  const n = H.beat('normal').ch, ef = E.ejectionFraction(n.vlv.hi, n.vlv.lo), plax = H.pose('plax', H.state('normal', 0.2)), wave = S.read('normal', 'inflow', E).marks.map(x => x.v);
  ok('the normal heart is normal: ejection fraction, aortic velocity, E wave and vena cava inside the ranges of the table, for men and women both', inside(ef, range('lvef')) && inside(n.uav.hi, range('av-vmax')) && inside(wave[0], range('e-vel')) && inside(H.SHAPE.ivc[0], range('ivc-d')), `EF ${ef.toFixed(0)}%, ${n.uav.hi.toFixed(2)} m/s, E ${wave[0].toFixed(2)} m/s, IVC ${H.SHAPE.ivc[0]} cm`);
  ok('and its early filling is taller than its atrial kick, as its tour says', wave.length === 2 && wave[0] > wave[1] * 1.05 && wave[0] < wave[1] * 2, wave.map(v => v.toFixed(2)).join(' over '));
  ok('there is a pose to measure (precondition)', !!plax && plax.shapes.length > 5);
  const bands = IDS.filter(id => m(id)).map(id => [id, Object.values(m(id))]);
  ok('what a heart gives the calculator is numbers, and never a nought or less', bands.length === IDS.length && bands.every(([, v]) => v.length && v.every(x => typeof x === 'number' && isFinite(x) && x > 0)), bands.filter(([, v]) => !v.every(x => x > 0)).map(b => b[0]).join(' ') || bands.length + ' hearts');
}

head('every view of every heart');
const shoelace = P => Math.abs(P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const machine = Scan.scanner(480, 352), px = new Uint32Array(480 * 352);
{
  const hd = Scan.scanner(960, 704), image = new Uint32Array(hd.w * hd.h);
  const pose = H.pose('a4c', H.state('normal', 0.22));
  const g = hd.draw(pose, image, { still: true });
  ok('HD acquires more beams and samples at the same physical depth', hd.beams > machine.beams && hd.samples > machine.samples && g.depth === pose.depth);
  // A 16-bit index would wrap on the right of the HD sector. Compare its
  // central ray at three quarters of the beam range to the M-mode line.
  const u = Math.floor(hd.beams * 0.82), angle = (2 * u / (hd.beams - 1) - 1) * Scan.HALF;
  const ray = new Uint32Array(hd.samples);
  hd.line(pose, angle, {}, ray, 0, 1);
  let error = 0;
  for (let v = 10; v < ray.length - 1; v++) {
    const r = v / (ray.length - 1) * g.depth * g.px;
    const pixel = Math.floor(g.oy + r * Math.cos(angle)) * hd.w + Math.floor(g.ox + r * Math.sin(angle));
    error += Math.abs((image[pixel] & 255) - (ray[v] & 255));
  }
  ok('HD far-side grey values agree with a direct scan line', error / ray.length < 10, error / ray.length);
}
const scan = (id, view, t, o, set) => { const pose = H.pose(view, H.state(id, t, set)); const g = machine.draw(pose, px, Object.assign({ still: true }, o)); return { pose, g, at: (x, y) => machine.tissueAt(x, y), flow: (x, y) => machine.flowAt(x, y) }; };
{
  const views = id => id === 'normal' ? H.POSES : E.DISEASES.find(d => d.id === id).views.filter(v => H.POSES.includes(v));
  let bad = [], looked = 0;
  for (const id of HEARTS) for (const v of views(id)) for (const t of TIMES) { looked++; const p = H.pose(v, H.state(id, t)); if (!p.shapes.every(s => s[1].every(q => isFinite(q[0]) && isFinite(q[1]))) || !p.labels.length) bad.push([id, v, t].join(' ')); }
  ok('every outline is made of numbers and every view is labelled, at twenty moments of the beat', bad.length === 0 && looked > 700, bad.slice(0, 3).join(', ') || looked + ' poses');
  const drawable = E.VIEWS.filter(v => !H.POSES.includes(v.id)).map(v => v.id);
  ok('each view a diagnosis names can be drawn', IDS.every(id => E.DISEASES.find(d => d.id === id).views.every(v => H.POSES.includes(v))), 'not drawn, and named by none: ' + (drawable.join(' ') || 'none'));
  const size = id => ({ full: H.state(id, 0.22), empty: H.state(id, 0.60) });
  const cavity = (id, t) => { const s = scan(id, 'a4c', t); let n = 0; const m = s.pose.labels.find(l => l[0] === 'LV'); for (let x = m[1] - 3; x < m[1] + 3; x += 0.1) for (let y = 1; y < m[2] + 5; y += 0.1) { const k = s.at(x, y); if (k === K.BLOOD) n++; } return n; };
  const pumps = HEARTS.map(id => [id, cavity(id, 0.60) / cavity(id, 0.22)]);
  ok('the left ventricle is smaller at the end of systole than at the end of diastole in each, counted on the scan', pumps.every(([, r]) => r < 0.93), pumps.map(([id, r]) => id + ' ' + r.toFixed(2)).join(', '));
  const both = []; for (const id of HEARTS) for (const t of TIMES) { const s = H.state(id, t); if (s.mv > 0.15 && s.av > 0.15) both.push(id + ' ' + t); }
  ok('the mitral and the aortic valve are never open together, and each opens', both.length === 0 && HEARTS.every(id => TIMES.some(t => H.state(id, t).mv > 0.4) && TIMES.some(t => H.state(id, t).av > 0.2)), both.slice(0, 3).join(', '));
  void size;
  const a = H.state('normal', 0.4), b = H.state('hcm', 0.4), between = H.blend(a, b, 0.5), keys = Object.keys(a).filter(k => typeof a[k] === 'number');
  ok('a blend of two hearts is the one at nought, the other at one, and between them in the middle', keys.length > 20 && keys.every(k => H.blend(a, b, 0)[k] === a[k] && Math.abs(H.blend(a, b, 1)[k] - b[k]) < 1e-9 && Math.abs(between[k] - (a[k] + b[k]) / 2) < 1e-9), keys.length + ' numbers');
}

head('a narrowed valve is drawn to scale');
{
  for (const [id, view, valve, t] of [['as', 'psax-av', 'aortic', 0.44], ['ms', 'psax-mv', 'mitral', 0.77]]) {
    const st = H.state(id, t), P = H.pose(view, st), area = P.orifice ? shoelace(P.orifice) : 0, want = valve === 'aortic' ? st.ava : st.mva;
    ok(`${id}: the hole in ${view} has the area it stands for, and at its widest that is the valve's own`, Math.abs(area - want) < want * 0.12 && Math.max(...TIMES.map(x => H.state(id, x)[valve === 'aortic' ? 'ava' : 'mva'])) > H.narrowed(id)[valve] * 0.93, `${area.toFixed(2)} cm² for ${want.toFixed(2)}`);
  }
  const two = H.pose('psax-av', H.state('as', 0.44, { bic: 1 })), three = H.pose('psax-av', H.state('as', 0.44));
  ok('with two cusps for three the shape changes and the area does not', Math.abs(shoelace(two.orifice) - shoelace(three.orifice)) < 0.1 && J(two.orifice) !== J(three.orifice), `${shoelace(two.orifice).toFixed(2)} and ${shoelace(three.orifice).toFixed(2)} cm²`);
}

head('each line of "What to look for" is shown');
{
  const short = IDS.filter(id => (S.SIGNS[id] || []).length !== E.DISEASES.find(d => d.id === id).qualitative.length);
  ok('one sign to each line, and a line of its own to each of the normal heart\'s', short.length === 0 && S.SIGNS.normal.length > 3 && S.SIGNS.normal.every(s => s.text && s.text.length > 20), short.join(' ') || IDS.length + ' diagnoses');
  const wrong = [], far = [];
  for (const id of HEARTS) for (const [i, s] of S.SIGNS[id].entries()) {
    const tag = id + ' ' + i, views = id === 'normal' ? H.POSES : E.DISEASES.find(d => d.id === id).views, P = H.pose(s.view, H.state(id, s.at, s.set));
    if (!views.includes(s.view)) wrong.push(tag + ' in ' + s.view);
    for (const m of [].concat(s.mark)) { const q = P.marks[m]; if (!q) { wrong.push(tag + ' at ' + m); continue; } const th = Math.abs(Math.atan2(q[0], q[1])), r = Math.hypot(q[0], q[1]); if (th > Scan.HALF || r > P.depth) far.push(tag + ' ' + m); }
    if (s.mode === 'doppler' && !(S.TRACES[s.trace] && S.TRACES[s.trace].view === s.view && P.marks[S.TRACES[s.trace].gate])) wrong.push(tag + ' trace ' + s.trace);
    if (/\d/.test(s.say) || s.say.length > 56) wrong.push(tag + ' says "' + s.say + '"');
  }
  ok('in a view its diagnosis names, at a mark that view has, its Doppler in the same view, its label short and free of numbers', wrong.length === 0, wrong.slice(0, 4).join(', '));
  ok('and every mark is inside the picture', far.length === 0, far.slice(0, 4).join(', '));
  const traces = HEARTS.map(S.traceOf).filter(t => !S.TRACES[t] || !HEARTS.includes('normal'));
  ok('the trace each heart opens on is one there is, in a view that can be drawn', traces.length === 0 && HEARTS.every(id => H.POSES.includes(S.TRACES[S.traceOf(id)].view)));
}

head('what the Doppler hears');
{
  /* The valve each continuous wave runs through is said here, and not read from the table, so that a wrong one there is caught. */
  const THROUGH = { as: 'zav', mr: 'zmv', ms: 'zmv', hcm: 'zav', 'rv-strain': 'ztv', ar: 'zav', lflg: 'zav', tr: 'ztv', ps: 'zpv', pr: 'zpv', plflg: 'zav', fmr: 'zmv', amr: 'zmv', pms: 'zmv' }, LEAKS = { mr: -1, 'rv-strain': -1, ar: 1, tr: -1, pr: 1, fmr: -1, amr: -1 }, cw = HEARTS.filter(id => S.TRACES[S.traceOf(id)].kind === 'CW');
  const valve = (id, t) => H.read(H.beat(id), THROUGH[id], t), speed = (id, name, t) => S.TRACES[name].v(id, H.state(id, t), t), heard = id => S.clicks(id, S.traceOf(id), 3);
  const off = cw.filter(id => heard(id).length !== 6 || heard(id).some(t => (valve(id, t - 1 / 128) > 0.05) === (valve(id, t + 1 / 128) > 0.05)));
  ok('a continuous wave clicks as its own valve opens and as it shuts, twice a beat, and the other traces have no click', J(cw.slice().sort()) === J(Object.keys(THROUGH).sort()) && off.length === 0 && HEARTS.every(id => cw.includes(id) || heard(id).length === 0), off.join(' ') || cw.map(id => id + ' ' + heard(id).slice(0, 2).map(t => t.toFixed(2)).join(' ')).join(', '));
  /* A beat is 64 samples joined up, so this is asked a sample away from where the valve moves. */
  const stray = cw.map(id => { const leaks = LEAKS[id] || 0, not = t => leaks ? valve(id, t) > 0.5 : valve(id, t) < 0.02; let most = 0, out = 0; for (let i = 0; i < 512; i++) { const t = i / 512, v = speed(id, S.traceOf(id), t), is = leaks ? Math.max(0, leaks * v) : Math.abs(v); most = Math.max(most, is); if (not(t - 1 / 64) && not(t) && not(t + 1 / 64)) out = Math.max(out, is); } return [id, out / most]; });
  ok('a jet is blood through an open valve and a leak is blood through a shut one: the rest of the beat has neither', stray.length === 14 && stray.every(x => x[1] < 0.02), stray.map(x => x[0] + ' ' + (x[1] * 100).toFixed(0) + '%').join(', '));
  /* Which side of nought a trace is drawn on is which way its blood goes from the probe: the colour picture of the same view says
     that by its own route, a stream's direction against the beam. */
  const sides = []; let asked = 0;
  for (const id of cw) { const name = S.traceOf(id), T = S.TRACES[name]; let best = 0; for (let i = 0; i < 64; i++) if (Math.abs(speed(id, name, i / 64)) > Math.abs(speed(id, name, best))) best = i / 64;
    const s = scan(id, T.view, best, { colour: true }), pose = s.pose, g = pose.marks[T.gate]; let near = null;
    pose.flow.forEach(f => f.line.slice(1).forEach((q, i) => { const p = f.line[i], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], d = Math.hypot(m[0] - g[0], m[1] - g[1]); if (Math.abs(f.v) > 0.5 && (!near || d < near.d)) near = { d, along: -((q[0] - p[0]) * m[0] + (q[1] - p[1]) * m[1]) }; }));
    if (!near) { sides.push(id + ' has no stream'); continue; } asked++; if (Math.sign(near.along) !== Math.sign(speed(id, name, best))) sides.push(id + ' ' + name); }
  ok('a continuous wave is drawn on the side of nought its blood runs: toward the probe above, away below, as the colour picture has it', asked === cw.length && sides.length === 0, sides.join(', ') || asked + ' traces');
  const read = [], slopes = [];
  for (const id of HEARTS) for (const name of new Set([S.traceOf(id)].concat(S.SIGNS[id].map(s => s.trace).filter(Boolean)))) for (const m of S.read(id, name, E).marks) { const v = t => Math.abs(speed(id, name, t)); read.push(m.text); if (v(m.t) < v(m.t - 0.02) || v(m.t) < v(m.t + 0.02)) slopes.push(id + ' ' + m.text); }
  ok('every speed marked on a trace is the top of a wave, and not a place on a slope', read.length > 10 && slopes.length === 0, slopes.join(', ') || read.length + ' marks');
}

head('on the scan');
{
  /* How deep the fluid is, in centimetres, along twenty-four lines out from the middle of the heart: the least of them, and
     the usual one. Every heart has a film of it. */
  const ring = id => { const s = scan(id, 'a4c', 0.3), c = s.pose.labels.find(l => l[0] === 'LV'); const deep = []; for (let a = 0; a < 24; a++) { let n = 0; for (let r = 1; r < 9; r += 0.05) { const x = c[1] - 1.5 + Math.cos(a / 24 * 2 * Math.PI) * r, y = c[2] + 2 + Math.sin(a / 24 * 2 * Math.PI) * r; if (s.at(x, y) === K.FLUID) n++; } deep.push(n * 0.05); } return deep.sort((p, q) => p - q)[12]; };
  const wet = HEARTS.map(id => [id, ring(id)]), depthOf = id => wet.find(w => w[0] === id)[1];
  ok('tamponade: fluid a centimetre and more deep round the heart, a little in amyloid, and in the others no more than the film a normal heart has', depthOf('tamponade') > 1 && depthOf('amyloid') < depthOf('tamponade') / 2 && wet.filter(w => w[0] !== 'tamponade' && w[0] !== 'amyloid').every(w => w[1] < 0.3), wet.map(w => w[0] + ' ' + w[1].toFixed(2)).join(', ') + ' cm');
  const grey = (x0, x1, y0, y1, g) => { let n = 0, sum = 0; for (let y = y0; y < y1; y += 0.05) for (let x = x0; x < x1; x += 0.05) { const v = px[Math.round(g.oy + y * g.px) * 480 + Math.round(g.ox + x * g.px)] & 255; n++; sum += v; } return sum / n; };
  const behind = id => { const s = scan(id, 'psax-av', 0.1), m = s.pose.marks.av; return grey(m[0] - 0.5, m[0] + 0.5, 13.2, 14.2, s.g); };
  const lit = behind('normal'), dark = behind('as');
  ok('calcium casts a shadow: what lies behind a calcified valve is dark, and behind a normal one it is not', dark < lit * 0.5 && lit > 20, `${dark.toFixed(0)} for ${lit.toFixed(0)}`);
  const jet = (id, view, t) => { const s = scan(id, view, t, { colour: true }), la = s.pose.labels.find(l => l[0] === 'LA'); let v = 0; for (let x = la[1] - 2.2; x < la[1] + 2.2; x += 0.15) for (let y = la[2] - 1.5; y < la[2] + 1.5; y += 0.15) v = Math.max(v, -s.flow(x, y)); return v; };
  /* The shells closing in on a leak are its own orifice's. Each colour sample in the shell holds the speed the PISA
     formula gives at its own middle: the flow through the orifice over a hemisphere 2πd² there, along the beam; ten samples or
     more, as the smallest shell, functional regurgitation's, has fourteen in four chamber. The median of
     what is stored over what that formula gives is 1 for the heart's orifice, and is not for another. */
  const LEAKS = [['mr', 'umv', 'mitral', ['a4c', 'plax']], ['fmr', 'umv', 'mitral', ['a4c', 'plax']], ['amr', 'umv', 'mitral', ['a4c', 'plax']],
    ['ar', 'uav', 'aortic', ['a5c', 'plax']], ['pr', 'upv', 'pulmonic', ['psax-av']]];
  const shells = LEAKS.map(([id, ch, valve, views]) => {
    const b = H.beat(id), a = b.ch[ch].a; let k = 0; for (let i = 1; i < a.length; i++) if (a[i] < a[k]) k = i; const t = k / a.length * b.beats, ero = H.CASES[id].engine.valves[valve][1];
    return [id].concat(views.map(view => {
      const q = scan(id, view, t, { colour: true }), f = q.pose.flow.find(x => x.shell), o = f.line[0], D = q.pose.depth, r = [];
      for (let i = 0; i < Scan.CB; i++) for (let j = 0; j < Scan.CS; j++) {
        const th = ((i + 0.5) / Scan.CB * 2 - 1) * Scan.HALF, rr = (j + 0.5) / Scan.CS * D, x = Math.sin(th) * rr, y = Math.cos(th) * rr, ax = o[0] - x, ay = o[1] - y, d = Math.hypot(ax, ay);
        if (d < 0.35 || d > 1.3 || ax * (f.line[1][0] - o[0]) + ay * (f.line[1][1] - o[1]) <= 0) continue;
        const want = -(ax * Math.sin(th) + ay * Math.cos(th)) / d * Math.min(2.4, f.v * ero / (2 * Math.PI * d * d)), got = q.flow(x, y);
        if (Math.abs(want) > 0.2 && got) r.push(got / want);
      }
      r.sort((p, s) => p - s); return [r.length, r[r.length >> 1]];
    }));
  });
  ok('the shells closing in on each leak, mitral, aortic and pulmonary, are drawn from that heart\'s own orifice, in the views it is read in, so a radius measured on them is its PISA', shells.every(s => s.slice(1).every(([n, m]) => n >= 10 && m > 0.93 && m < 1.07)), J(shells.map(s => [s[0]].concat(s.slice(1).map(([n, m]) => n + ' at ' + (m || 0).toFixed(2))))));
  const leaks = jet('mr', 'a4c', 0.42), none = jet('normal', 'a4c', 0.42);
  ok('mitral regurgitation: in systole a jet runs back into the atrium, far past the limit of the colour, and in a normal heart nothing runs that way', leaks > 2 * Scan.NYQUIST && none < 0.05, `${leaks.toFixed(2)} and ${none.toFixed(2)} m/s, the limit ${Scan.NYQUIST}`);
  ok('aortic regurgitation stores a diastolic velocity back into the ventricle, and the normal heart does not', H.beat('ar').ch.uav.lo < -2 && H.beat('normal').ch.uav.lo > -0.2, H.beat('ar').ch.uav.lo.toFixed(2) + ' vs ' + H.beat('normal').ch.uav.lo.toFixed(2));
  /* The lines across the valve, from the aorta to the ventricle, that meet no leaflet. */
  const clear = (id, t) => { const q = scan(id, 'plax', t); let n = 0; for (let y = 6.9; y <= 7.8; y += 0.04) { let shut = false, wet = 0; for (let x = 0.8; x <= 3.4; x += 0.04) { const k = q.at(x, y); if (k === K.VALVE || k === K.CALC) shut = true; else if (k === K.BLOOD) wet++; } if (!shut && wet > 50) n++; } return n; }, gapAt = [0.05, 0.9].map(t => [clear('normal', t), clear('ar', t)]);
  ok('while the aortic valve leaks there is a gap between its cusps, and a valve that holds is shut from wall to wall', gapAt.every(g => g[0] === 0 && g[1] > 0), J(gapAt));
  ok('pulmonary regurgitation stores a diastolic velocity back into the right ventricle, and the normal heart does not', H.beat('pr').ch.upv.lo < -1 && H.beat('normal').ch.upv.lo > -0.2, H.beat('pr').ch.upv.lo.toFixed(2) + ' vs ' + H.beat('normal').ch.upv.lo.toFixed(2));
  /* Toward the probe is above the baseline. From the apex and from the parasternal short axis, blood leaves the heart away
     from it, so a leak back through either valve comes toward it. */
  const reach = (id, name) => { const v = Array.from({ length: 128 }, (_, i) => S.TRACES[name].v(id, H.state(id, i / 128), i / 128)); return [Math.min(...v), Math.max(...v)]; };
  const arLeak = reach('ar', 'aortic-leak'), prLeak = reach('pr', 'pulmonic-leak'), psJet = reach('ps', 'pulmonic');
  ok('on the Doppler, the aortic and pulmonary leaks run toward the probe and the forward flow through each valve away from it',
     arLeak[1] > 4 && arLeak[0] < -1 && prLeak[1] > 1.5 && prLeak[0] < -0.5 && psJet[0] < -2 && psJet[1] < 0.2,
     [['ar', arLeak], ['pr', prLeak], ['ps', psJet]].map(([k, r]) => k + ' ' + r.map(x => x.toFixed(1)).join(' to ')).join(', '));
  ok('pulmonic stenosis raises the pulmonary jet above the normal heart', H.beat('ps').ch.upv.hi > H.beat('normal').ch.upv.hi + 0.4, H.beat('ps').ch.upv.hi.toFixed(2) + ' vs ' + H.beat('normal').ch.upv.hi.toFixed(2));
  const efOf = id => E.ejectionFraction(H.beat(id).ch.vlv.hi, H.beat(id).ch.vlv.lo);
  const peakOf = id => Math.max(...S.read(id, S.traceOf(id), E).marks.map(mark => Math.abs(mark.v)));
  const asPeak = peakOf('as'), plflgPeak = peakOf('plflg');
  ok('paradoxical low-flow stenosis keeps a preserved ejection fraction, a smaller cavity and a lower peak velocity than the drawn severe stenosis',
     efOf('plflg') >= 50 && efOf('plflg') > efOf('lflg') + 20 && H.beat('plflg').ch.vlv.hi < H.beat('normal').ch.vlv.hi && plflgPeak < asPeak - 0.5,
     `EF ${efOf('plflg').toFixed(0)} vs low-flow ${efOf('lflg').toFixed(0)}, EDV ${H.beat('plflg').ch.vlv.hi.toFixed(0)}, ${plflgPeak.toFixed(1)} vs AS ${asPeak.toFixed(1)} m/s`);
  ok('acute mitral regurgitation leaks into a smaller atrium than the drawn chronic leak',
     H.beat('amr').ch.vla.hi < H.beat('mr').ch.vla.hi * 0.6 && H.beat('amr').ch.umv.lo < -0.5,
     `LA ${H.beat('amr').ch.vla.hi.toFixed(0)} vs chronic ${H.beat('mr').ch.vla.hi.toFixed(0)} mL`);
  ok('right ventricular infarction enlarges the right ventricle and does not raise the pulmonary jet the way acute strain does',
     H.beat('rvi').ch.vrv.hi > H.beat('normal').ch.vrv.hi + 40 && H.beat('rvi').ch.upv.hi < H.beat('rv-strain').ch.upv.hi,
     `RV ${H.beat('rvi').ch.vrv.hi.toFixed(0)} vs normal ${H.beat('normal').ch.vrv.hi.toFixed(0)}, jet ${H.beat('rvi').ch.upv.hi.toFixed(2)} vs strain ${H.beat('rv-strain').ch.upv.hi.toFixed(2)}`);
  const ea = id => { const w = S.read(id, 'inflow', E).marks.map(x => x.v); return w.length === 2 ? w[0] / w[1] : Infinity; };
  const ePrime = id => Math.round(Math.abs(S.read(id, 'annulus', E).marks[0].v));
  ok('pseudonormal filling keeps an E over A like the normal heart, a slower annulus, and a larger atrium',
     Math.abs(ea('pnf') - ea('normal')) < 0.4 && ePrime('pnf') < 8 && ePrime('normal') >= 8 && H.beat('pnf').ch.vla.hi > H.beat('normal').ch.vla.hi + 5,
     `E/A ${ea('pnf').toFixed(2)} vs normal ${ea('normal').toFixed(2)}, e′ ${ePrime('pnf')} vs ${ePrime('normal')}, LA ${H.beat('pnf').ch.vla.hi.toFixed(0)} vs ${H.beat('normal').ch.vla.hi.toFixed(0)}`);
  ok('restrictive filling has hardly an atrial kick, a larger atrium than pseudonormal filling, and walls thinner than the drawn amyloid heart',
     S.read('rest', 'inflow', E).marks.length === 1 && H.beat('rest').ch.vla.hi > H.beat('pnf').ch.vla.hi + 20 && H.state('rest', 0.22).tS < H.state('amyloid', 0.22).tS - 0.3,
     `A ${S.read('rest', 'inflow', E).marks.length === 1 ? 'absent' : 'present'}, LA ${H.beat('rest').ch.vla.hi.toFixed(0)} vs ${H.beat('pnf').ch.vla.hi.toFixed(0)}, septum ${H.state('rest', 0.22).tS.toFixed(2)} vs amyloid ${H.state('amyloid', 0.22).tS.toFixed(2)}`);
  const wallGain = id => H.state(id, 0.50).tP - H.state(id, 0.22).tP, septGain = id => H.state(id, 0.50).tS - H.state(id, 0.22).tS;
  ok('a regional wall-motion abnormality thickens the back wall less than the septum, and empties more than the globally weak ventricle',
     wallGain('rwma') < 0.05 && septGain('rwma') > 0.15 && wallGain('normal') > 0.2 && efOf('rwma') > efOf('hfref') + 15,
     `wall ${wallGain('rwma').toFixed(2)}, septum ${septGain('rwma').toFixed(2)}, EF ${efOf('rwma').toFixed(0)} vs weak ${efOf('hfref').toFixed(0)}`);
  const pms = S.read('pms', 'stenosis', E), pmsArea = E.mvaByPht(pms.ms), msPeak = Math.max(...S.read('ms', 'stenosis', E).marks.map(x => x.v)), pmsPeak = Math.max(...pms.marks.map(x => x.v));
  ok('prosthetic mitral stenosis opens wider than the held native stenosis, does not dome, and its jet is slower than that native heart',
     Math.abs(pmsArea - H.narrowed('pms').mitral) < 0.25 && pmsArea > H.narrowed('ms').mitral + 0.3 && H.state('pms', 0.77).dome === 0 && H.state('ms', 0.77).dome > 0.5 && pmsPeak < msPeak - 0.2 && pmsPeak > 1.3,
     `${pms.ms} ms, ${pmsArea.toFixed(2)} cm², ${pmsPeak.toFixed(2)} vs native ${msPeak.toFixed(2)} m/s`);
  ok('functional mitral regurgitation empties less than the drawn prolapse leak, and its leaflets are held down rather than prolapsing',
     efOf('fmr') < efOf('mr') - 20 && H.state('fmr', 0.42).teth > 0.5 && H.state('mr', 0.42).prol > 0.5 && H.beat('fmr').ch.umv.lo < -0.5,
     `EF ${efOf('fmr').toFixed(0)} vs MR ${efOf('mr').toFixed(0)}, leak ${H.beat('fmr').ch.umv.lo.toFixed(2)}`);
  ok('tricuspid regurgitation draws a systolic jet the normal heart does not', H.state('tr', 0.42).utr > 1 && H.state('normal', 0.42).utr === 0, H.state('tr', 0.42).utr.toFixed(2));
  const along = (id, view, t, name) => { const s = scan(id, view, t, { colour: true }), m = s.pose.marks[name]; let v = 0; for (let d = -1.2; d <= 1.2; d += 0.1) { const f = s.flow(m[0], m[1] + d); if (Math.abs(f) > Math.abs(v)) v = f; } return v; };
  const fill = along('normal', 'a4c', 0.76, 'mv'), eject = along('normal', 'a5c', 0.40, 'av');
  ok('filling runs toward the probe and ejection away from it, seen from the apex', fill > 0.3 && eject < -0.3, `${fill.toFixed(2)} and ${eject.toFixed(2)} m/s`);
  const [red, , blue] = Scan.ramp(0.3), [r2, , b2] = Scan.ramp(-0.3);
  ok('toward is red and away is blue, as the colour bar says', red > blue + 80 && b2 > r2 + 80, `${Math.round(red)}/${Math.round(blue)} and ${Math.round(r2)}/${Math.round(b2)}`);
  const walls = HEARTS.map(id => { const s = scan(id, 'psax-av', 0.3), pa = s.pose.labels.find(l => l[0] === 'PA'), la = s.pose.labels.find(l => l[0] === 'LA'); let n = 0; for (let k = 0; k <= 1; k += 0.005) { const t = s.at(pa[1] + (la[1] - pa[1]) * k, pa[2] + (la[2] - pa[2]) * k); if (t !== K.BLOOD && t !== K.SMOKE) n++; } return [id, n]; });
  ok('a wall stands between the pulmonary artery and the left atrium in every heart', walls.every(w => w[1] > 5), walls.map(w => w.join(' ')).join(', '));
  const meanOf = (view, t, tissue) => { const s = scan('normal', view, t), g = s.g; let n = 0, sum = 0;
    for (let y = 0; y < 352; y += 2) for (let x = 0; x < 480; x += 2) { const X = (x + 0.5 - g.ox) / g.px, Y = (y + 0.5 - g.oy) / g.px; if (s.at(X, Y) !== tissue) continue; n++; sum += px[y * 480 + x] & 255; }
    return n ? sum / n : 0; };
  const wallLit = meanOf('plax', 0.22, K.MUSCLE), valveLit = meanOf('plax', 0.40, K.VALVE), cavityLit = meanOf('plax', 0.22, K.BLOOD);
  const borderLit = (() => { const s = scan('normal', 'plax', 0.22), g = s.g; let n = 0, sum = 0;
    for (let y = 1; y < 351; y++) for (let x = 1; x < 479; x++) { const X = (x + 0.5 - g.ox) / g.px, Y = (y + 0.5 - g.oy) / g.px; if (s.at(X, Y) !== K.MUSCLE) continue;
      if (![[0.08, 0], [-0.08, 0], [0, 0.08], [0, -0.08]].some(([dx, dy]) => s.at(X + dx, Y + dy) === K.BLOOD)) continue; n++; sum += px[y * 480 + x] & 255; }
    return n ? sum / n : 0; })();
  ok('a chamber wall and a valve are brighter than the cavity beside them, so the picture reads as walls and leaflets', wallLit > cavityLit + 40 && valveLit > wallLit + 20 && cavityLit < 20 && borderLit > 100, `wall ${wallLit.toFixed(0)}, border ${borderLit.toFixed(0)}, valve ${valveLit.toFixed(0)}, cavity ${cavityLit.toFixed(0)}`);
  const rim = (t => { const s = scan('normal', 'a4c', t, { colour: true }), g = s.g, D = s.pose.depth; let n = 0, far = 0, maxR = 0;
    for (let y = 0; y < 352; y++) for (let x = 0; x < 480; x++) { const v = px[y * 480 + x] >>> 0, r = v & 255, gg = (v >>> 8) & 255, b = (v >>> 16) & 255; if (!(r > gg + 25 && r > b + 25) && !(b > r + 25 && b > gg + 15)) continue;
      const X = (x + 0.5 - g.ox) / g.px, Y = (y + 0.5 - g.oy) / g.px, d = Math.hypot(X, Y); n++; if (d > maxR) maxR = d; if (d > D - 0.5) far++; }
    return { n, far, maxR, D }; })(0.76);
  ok('four-chamber colour in early filling stays a margin inside the sector edge', rim.n > 200 && rim.far === 0 && rim.maxR < rim.D - 1.2, `${rim.n} colour pixels, farthest ${rim.maxR.toFixed(2)} of ${rim.D}, ${rim.far} on the rim`);
  scan('normal', 'plax', 0.5); const one = Buffer.from(px.buffer.slice(0)); scan('hcm', 'a4c', 0.3); scan('normal', 'plax', 0.5);
  ok('the same moment is the same picture, whatever was scanned between, and another frame has its own grain', one.equals(Buffer.from(px.buffer)) && (scan('normal', 'plax', 0.5, { frame: 7 }), !one.equals(Buffer.from(px.buffer))));
  const half = scan('normal', 'plax', 0.5, { reveal: 0.5 }), left = grey(-4, -1.5, 5, 9, half.g), right = grey(1.5, 4, 5, 9, half.g); scan('normal', 'plax', 0.5); const whole = grey(1.5, 4, 5, 9, half.g);
  ok('swept half way, the picture is there to the left of the beam and not to its right', left > 15 && right < 2 && whole > 15, `${left.toFixed(0)}, ${right.toFixed(0)}; swept whole ${whole.toFixed(0)}`);
}

head('a leak through the shut cusps');
{
  const gap = id => { const q = H.pose('psax-av', H.state(id, 0.78)); return q.orifice ? q.orifice.length : 0; };
  ok('the shut aortic cusps of a leaking valve leave a hole in short axis, and a competent valve\'s do not', gap('ar') > 0 && gap('normal') === 0 && gap('as') === 0, [gap('ar'), gap('normal'), gap('as')].join(' '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
