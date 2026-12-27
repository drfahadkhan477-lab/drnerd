#!/usr/bin/env node
/*
 * The heart under the trainer's probe: src/core/echovolume.js, and its slice through src/core/echoscan.js.
 *
 *   node tests/verify-echovolume-pure.js
 *
 * Pure Node. The trainer has no drawing for a probe held between two views, so what is held here is that the one heart in the
 * chest gives each standard view its own chambers, on the sides a machine puts them, that it is the size and the heart the
 * engine's beat says, and that blood and Doppler angle follow from where the probe is.
 *
 * What it does not hold: that a cardiologist would take a slice for a patient's. That was judged by eye, on stills.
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

const ctx = {}; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['echobeats', 'echoheart', 'echoscan', 'echovolume']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', f + '.js'), 'utf8'), ctx, { filename: f });
const H = ctx.EchoHeart, V = ctx.EchoVolume, Scan = ctx.EchoScan, K = H.TISSUE, HALF = 43 * Math.PI / 180;

/* The table's planes, as the trainer holds the probe for them: window, turn, tilt. */
const PLANES = { plax: ['Parasternal', 0, 0], 'psax-av': ['Parasternal', 90, 100], 'psax-mv': ['Parasternal', 90, 0], 'psax-pm': ['Parasternal', 90, -100], a4c: ['Apical', 0, 0], a5c: ['Apical', 0, 100], a2c: ['Apical', 60, 0], a3c: ['Apical', 120, 0], subcostal: ['Subcostal', 0, 0], ivc: ['Subcostal', 90, 0] };
const hold = (site, turn, tilt, dx, dy) => V.probe(site, V.WINDOWS[site][0] + (dx || 0), V.WINDOWS[site][1] + (dy || 0), turn, tilt);
const cut = (id, view, t) => V.pose(H.state(id, t), hold(...PLANES[view]));
/* Every chamber the fan crosses: how much of it, in cm², and its middle. */
function chambers(q) {
  const out = {}, step = 0.2;
  for (let y = 1.4; y < q.depth; y += step) for (let x = -y; x <= y; x += step) { if (Math.abs(Math.atan2(x, y)) > HALF || Math.hypot(x, y) > q.depth) continue; const n = q.named(x, y); if (!n) continue; const c = out[n] || (out[n] = { area: 0, x: 0, y: 0 }); c.area += step * step; c.x += x * step * step; c.y += y * step * step; }
  for (const n in out) { out[n].x /= out[n].area; out[n].y /= out[n].area; } return out;
}
const has = (c, n) => !!c[n] && c[n].area > 1;

head('each standard view from the one heart');
{
  const WANT = { plax: ['LV LA Ao RV', 'RA IVC'], 'psax-av': ['Ao LA RA RV PA', 'LV'], 'psax-mv': ['LV RV', 'Ao'], 'psax-pm': ['LV RV', 'LA RA Ao'], a4c: ['LV RV LA RA', 'Ao PA'], a5c: ['LV RV Ao', ''], a2c: ['LV LA', 'RV RA'], a3c: ['LV LA Ao', 'RA'], subcostal: ['LV RV RA LA', ''], ivc: ['IVC RA', 'LV'] };
  const seen = {}, wrong = [];
  for (const v in WANT) { const c = seen[v] = chambers(cut('normal', v, 0.12)), [yes, no] = WANT[v].map(s => s.split(' ').filter(Boolean)); yes.forEach(n => { if (!has(c, n)) wrong.push(v + ' lacks ' + n); }); no.forEach(n => { if (has(c, n)) wrong.push(v + ' shows ' + n); }); }
  ok('ten planes cut the chambers each view is known by, and not the ones it is known without', wrong.length === 0, wrong.join(', '));
  const s = seen;
  ok('on the sides a machine puts them: left heart on the right from the apex, the aorta to the right in long axis, right atrium left and pulmonary artery right in short axis',
    s.a4c.LV.x > s.a4c.RV.x + 2 && s.a4c.LA.x > s.a4c.RA.x + 2 && s.a4c.LA.y > s.a4c.LV.y + 3 && s.plax.Ao.x > s.plax.LV.x + 3 && s.plax.RV.y < s.plax.LV.y - 2 && s.plax.LA.y > s.plax.Ao.y + 1 && s['psax-av'].RA.x < s['psax-av'].Ao.x - 2 && s['psax-av'].PA.x > s['psax-av'].Ao.x + 1.5 && s['psax-pm'].RV.x < s['psax-pm'].LV.x - 1.5 && s.ivc.RA.x > s.ivc.IVC.x + 2);
}

head('the size and the state of the beat');
{
  /* Across the ventricle through its middle, in short axis: the cavity's own width, by stepping out from it. */
  const wide = (id, t) => { const q = cut(id, 'psax-pm', t), c = chambers(q).LV; let a = 0; for (const s of [-1, 1]) { let d = 0; while (d < 6 && q.named(c.x + s * d, c.y - 0.8) === 'LV') d += 0.05; a += d; } return a; };
  const full = wide('normal', 0.21), empty = wide('normal', 0.60), D = H.state('normal', 0.21).D;
  ok('the ventricle is as wide as the engine\'s volume makes it, and narrower when it has emptied', full > D * 0.85 && full < D * 1.05 && empty < full * 0.85, `${full.toFixed(1)} of ${D.toFixed(1)} cm, then ${empty.toFixed(1)}`);
  const count = (q, k) => { let n = 0; for (let y = 1.4; y < q.depth; y += 0.15) for (let x = -y; x <= y; x += 0.15) if (Math.abs(Math.atan2(x, y)) < HALF && Math.hypot(x, y) < q.depth && q.tissue(x, y) === k) n++; return n * 0.15 * 0.15; };
  ok('fluid lies round the heart in tamponade and round no other', count(cut('tamponade', 'a4c', 0.12), K.FLUID) > 20 && count(cut('normal', 'a4c', 0.12), K.FLUID) === 0);
  ok('the wall of a hypertrophic ventricle fills more of its short axis', count(cut('hcm', 'psax-pm', 0.12), K.MUSCLE) > 1.3 * count(cut('normal', 'psax-pm', 0.12), K.MUSCLE));
  /* Across it at its base, from the septum to its free wall: its own width, whatever the left one does beside it. */
  const span = id => { const q = cut(id, 'a4c', 0.21); let most = 0; for (let y = 6; y < 11; y += 0.2) { let n = 0; for (let x = -9; x < 2; x += 0.05) if (q.named(x, y) === 'RV') n++; most = Math.max(most, n * 0.05); } return most; };
  const strain = span('rv-strain'), well = span('normal'), rv = id => H.state(id, 0.21).rvD;
  ok('the right ventricle is as much wider under strain, seen from the apex, as the engine\'s volume makes it', strain / well > 1 + 0.6 * (rv('rv-strain') / rv('normal') - 1) && rv('rv-strain') > rv('normal') * 1.1, `${strain.toFixed(1)} against ${well.toFixed(1)} cm; the engine's ${rv('rv-strain').toFixed(1)} and ${rv('normal').toFixed(1)}`);
}

head('the blood, and the angle it is heard at');
{
  const px = new Uint32Array(480 * 352), machine = Scan.scanner(480, 352);
  const most = (id, view, t, mark) => { const q = cut(id, view, t); machine.draw(q, px, { colour: true, still: true }); const m = q.marks[mark]; let v = 0; for (let x = -1; x <= 1; x += 0.2) for (let y = -1.2; y <= 1.2; y += 0.2) { const f = machine.flowAt(m[0] + x, m[1] + y); if (Math.abs(f) > Math.abs(v)) v = f; } return v; };
  const fill = most('normal', 'a4c', 0.76, 'mv'), eject = most('normal', 'a5c', 0.40, 'av'), leak = most('mr', 'a4c', 0.42, 'mv');
  ok('from the apex, filling comes toward the probe and ejection and a mitral leak go away from it', fill > 0.3 && eject < -0.3 && leak < -0.5, [fill, eject, leak].map(v => v.toFixed(2)).join(', '));
  const atrium = (() => { const q = cut('normal', 'a4c', 0.76), m = q.labels.find(l => l[0] === 'LA'); return Math.abs(q.speed(m[1], m[2]).v); })();
  ok('normal filling is slow in the atrium and quick at the leaflets', atrium > 0.05 && atrium < fill * 0.7, `${atrium.toFixed(2)} then ${fill.toFixed(2)} m/s`);
  const five = cut('as', 'a5c', 0.4), long = cut('as', 'plax', 0.4);
  ok('the aortic valve is in line with the beam from the apex, and nearly across it from the parasternal window', five.angle('av') < 20 && long.angle('av') > 55, `${five.angle('av').toFixed(0)}° and ${long.angle('av').toFixed(0)}°`);
}

head('a probe held anywhere');
{
  const at = (dx, turn) => V.pose(H.state('normal', 0.12), hold('Apical', turn, 0, dx, 0)), px = () => new Uint32Array(480 * 352), machine = Scan.scanner(480, 352);
  const shot = q => { const p = px(); machine.draw(q, p, { still: true }); return p; }, differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs((a[i] & 255) - (b[i] & 255)) > 24) n++; return n / a.length; };
  const home = shot(at(0, 0)), slid = shot(at(4, 0)), turned = shot(at(0, 30)), two = shot(at(0, 60)), again = shot(at(0, 0));
  ok('a slide and a turn each change the slice, half way to the next view is neither of the two, and the same place is the same picture', differ(home, slid) > 0.03 && differ(home, turned) > 0.03 && differ(turned, two) > 0.03 && differ(home, again) === 0, [differ(home, slid), differ(home, turned), differ(turned, two)].map(x => x.toFixed(3)).join(' '));
  let bad = 0; for (const site in V.WINDOWS) for (const turn of [-30, 0, 45, 90, 150]) for (const tilt of [-100, 0, 100]) { const p = hold(site, turn, tilt), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; if ([dot(p.beam, p.beam) - 1, dot(p.right, p.right) - 1, dot(p.beam, p.right), dot(p.beam, p.normal)].some(x => !(Math.abs(x) < 1e-9))) bad++; }
  ok('however it is turned and tilted, the plane is square and to scale', bad === 0, bad + ' of 45');
  const inside = V.outline(H.state('normal', 0.12)), all = [].concat(...inside.map(c => c[1]));
  ok('the heart drawn on the mannequin is on its left chest, and every chamber is there', inside.length === 6 && all.every(p => p[0] > 40 && p[0] < 80 && p[1] > 15 && p[1] < 65), JSON.stringify([Math.min(...all.map(p => p[0])), Math.max(...all.map(p => p[0])), Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[1]))].map(Math.round)));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
