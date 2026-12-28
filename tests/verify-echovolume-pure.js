#!/usr/bin/env node
/*
 * The patient of Echo Studio's simulator, without a browser: src/core/echobody.js, src/core/echovolume.js, what
 * src/core/echoscan.js makes of a slice of them, and the words src/ui/echosim.js gives to find a view.
 *
 *   node tests/verify-echovolume-pure.js
 *
 * What is measured, rather than assumed:
 *   - the solid is the heart the Reference tab draws: its cavity and its walls, measured across the solid, are the
 *     state's own, in every heart, full and empty; its septum stands between the ventricles; a narrowed aortic valve's
 *     opening, counted on a plane through its tips, is the area the engine was given;
 *   - the mitral valve is shut while the ventricle ejects and open while it fills;
 *   - each view to find can be had from the skin, between the ribs, and holds the chambers it is known by, on their own
 *     sides of the picture;
 *   - a rib leaves a shadow, lung a haze and no heart, a probe that is laid flat no picture; tamponade has fluid round it;
 *   - continuous wave reads a stenosis from the apex, and reads it low from the side;
 *   - the words lead there: from poses round each view, doing only what the cue says comes to that view;
 *   - a colour picture does not keep the colour of the one before it.
 * What it does not hold: that the solid is anatomy a sonographer would accept. Nobody clinical has reviewed it.
 */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');

let passed = 0, failed = 0;
const ok = (label, cond, detail = '') => { cond ? passed++ : failed++; console.log((cond ? '  PASS  ' : '  FAIL  ') + label + (detail ? '  → ' + detail : '')); };
const head = t => console.log('\n── ' + t + ' ──');

const ROOT = path.join(__dirname, '..'), ctx = {}; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['core/echo', 'core/echobeats', 'core/echoheart', 'core/echoscan', 'core/echobody', 'core/echovolume', 'ui/echosim']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', f + '.js'), 'utf8'), ctx, { filename: f });
const { Echo: E, EchoHeart: H, EchoScan: Scan, EchoBody: B, EchoVolume: V, EchoSimUI: U } = ctx, K = H.TISSUE, F = V.frame;
const skin = B.torso(fs.readFileSync(path.join(ROOT, 'assets', 'echo', 'torso.bin')));
const HEARTS = Object.keys(H.CASES), VIEWS = Object.keys(V.TARGETS), DEEP = id => id === 'plax' || id.startsWith('psax') ? 15 : 18;
const at = (v, q) => V.tissue(v, q[0], q[1], q[2]), add = B.vec.add, J = JSON.stringify, FULL = 0.2, EMPTY = 0.56;
const wet = k => k === K.BLOOD || k === K.SMOKE;

head('the skin');
{
  const tops = VIEWS.map(id => skin.z(V.TARGETS[id].x, V.TARGETS[id].y));
  ok('every view starts on the skin of the chest', tops.every(z => z > 7 && z < 16), tops.map(z => z.toFixed(1)).join(' '));
  let worst = 0; for (let i = 0; i < 200; i++) { const r = k => Math.sin(i * k) , p = { x: r(1.7) * 10, y: 47 + r(2.3) * 8, rotate: r(3.1) * 179, tilt: r(4.7) * 55, rock: r(5.9) * 50 }, a = B.aim(skin, p), q = B.hold(skin, p.x, p.y, a.beam, a.index); worst = Math.max(worst, ...['rotate', 'tilt', 'rock'].map(k => Math.abs(p[k] - q[k]))); }
  ok('a pose worked out from where a probe looks is the pose it was held in', worst < 1e-6, worst.toExponential(1));
  const head0 = B.aim(skin, { x: 3, y: 50, rotate: 0, tilt: 0, rock: 0 }), left = B.aim(skin, { x: 3, y: 50, rotate: 90, tilt: 0, rock: 0 });
  ok('the index mark points to the head at 0° and to the patient’s left at 90°', head0.index[1] > 0.9 && left.index[0] > 0.9, J([head0.index[1], left.index[0]]));
}

head('the solid is the heart the Reference tab draws');
{
  /* From the axis outward at a level s, toward a place on the clock: how far to the end of the cavity, and of the wall. */
  const reach = (v, deg, s) => { const d = F.round(deg), o = F.place(v.pull + v.L * s, 0); let i = 0, w = 0, r = 0; for (; r < 9; r += 0.01) { const k = at(v, add(o, d, r)); if (!i && k !== K.BLOOD) i = r; if (i && k !== K.MUSCLE) { w = r; break; } } return [i, w - i]; };
  const off = [], walls = [];
  for (const id of HEARTS) for (const t of [FULL, EMPTY]) {
    const p = H.state(id, t), v = V.solid(p), side = reach(v, -40, 0.36), sept = reach(v, 187, 0.36), across = side[0] + sept[0] + p.sept + 0.30 * p.flat * p.D / 2;
    if (Math.abs(across - p.D) > 0.15) off.push(id + ' ' + t + ' ' + across.toFixed(2) + ' for ' + p.D.toFixed(2)); if (Math.abs(sept[1] - p.tS) > 0.25 || Math.abs(side[1] - p.tP) > 0.25) walls.push(id + ' ' + t + ' ' + J([sept[1], p.tS, side[1], p.tP]));
  }
  ok('across the cavity it is the width the state has, in every heart, full and empty', off.length === 0, off.slice(0, 3).join(' | ') || HEARTS.length + ' hearts');
  ok('and the septum and the side wall are as thick as the state’s', walls.length === 0, walls.slice(0, 3).join(' | '));
  const p = H.state('normal', FULL), v = V.solid(p), P = []; for (let r = 0; r < 8; r += 0.02) P.push(at(v, add(F.place(v.pull + v.L * 0.4, 0), F.SEPT, r)));
  const runs = P.filter((k, i) => k !== P[i - 1]).slice(0, 4);
  ok('out from the left ventricle toward the right there is blood, wall, blood, wall', J(runs) === J([K.BLOOD, K.MUSCLE, K.BLOOD, K.MUSCLE]), J(runs));
}
{
  const area = id => { let best = 0; for (let t = 0.3; t < 0.6; t += 0.02) best = Math.max(best, H.state(id, t).ava); const t = [...Array(30)].map((_, i) => 0.3 + i * 0.01).find(x => H.state(id, x).ava >= best * 0.99), v = V.solid(H.state(id, t)), d = v.up, a = B.vec.square(F.UP, d), b = B.vec.cross(d, a), tip = add(v.root, d, 0.99); let n = 0;
    const free = (x, y) => Math.hypot(x, y) < 1.12 && at(v, add(add(tip, a, x), b, y)) === K.BLOOD; for (let x = -1.2; x < 1.2; x += 0.02) for (let y = -1.2; y < 1.2; y += 0.02) if (free(x, y) && (Math.hypot(x, y) < v.cusp.tip)) n++; return [n * 0.0004, best, v.cusp]; };
  const [as, given, cusp] = area('as'), [normal] = area('normal');
  ok('a stenosed aortic valve opens to its own area and a normal one to more', as > given * 0.5 && as <= given * 1.05 && normal > 2 * as, J([as, given, normal].map(x => +x.toFixed(2))));
  ok('and its cusps are calcium', cusp.k === K.CALC && V.solid(H.state('normal', 0.4)).cusp.k === K.VALVE);
}
{
  /* Down the middle of the mitral ring, from the atrium to the ventricle: is a leaflet in the way? */
  const crossed = (id, t) => { const p = H.state(id, t), v = V.solid(p); let n = 0; for (let h = -1.2; h < 3.2; h += 0.02) { const k = at(v, F.place(p.pull + h, -1.3)); if (k === K.VALVE || k === K.CALC) n++; } return n; };
  const shut = HEARTS.filter(id => id !== 'hcm').map(id => crossed(id, 0.42)), open = HEARTS.map(id => { const t = [0.68, 0.72, 0.76, 0.80].reduce((a, b) => H.state(id, b).mv > H.state(id, a).mv ? b : a); return crossed(id, t); });
  ok('the mitral valve is across its ring while the ventricle ejects, in every heart', shut.every(n => n > 0), J(shut)); ok('and out of the way while it fills', open.every(n => n === 0), J(open));
}

head('the views');
{
  const SHOWS = { plax: ['LV', 'LA', 'RVOT'], 'psax-av': ['RA', 'LA'], 'psax-mv': ['RV'], 'psax-pm': ['LV', 'RV'], a4c: ['LV', 'RV', 'LA', 'RA'], a5c: ['LV', 'RV'], a2c: ['LV', 'LA'], a3c: ['LV', 'LA'], subcostal: ['LV', 'RV', 'LA'], ivc: ['IVC', 'RA'] };
  const bad = [], hidden = [], sides = {}, area = {};
  for (const id of VIEWS) {
    const t = V.target(skin, id), a = B.aim(skin, t.pose), pose = V.slice(skin, a, H.state('normal', 0.1), { depth: DEEP(id) }), has = pose.labels.map(l => l[0]);
    const lack = SHOWS[id].filter(n => !has.includes(n)); if (lack.length) bad.push(id + ' lacks ' + lack); sides[id] = Object.fromEntries(pose.labels.map(l => [l[0], l]));
    for (const h of HEARTS) for (const when of [FULL, EMPTY]) { const q = V.slice(skin, a, H.state(h, when), { depth: DEEP(id) }), out = q.labels.filter(l => l[0] !== 'Liver' && !wet(at(q.solid, add(add(a.at, a.index, l[1]), a.beam, l[2])))); if (out.length) hidden.push(id + ' ' + h + ' ' + out.map(l => l[0])); }
    const middle = [-0.35, -0.2, 0, 0.2, 0.35].filter(k => V.stopped(skin, a, V.ray(a, k), k)).length; area[id] = middle;
  }
  ok('each view holds the chambers it is known by', bad.length === 0, bad.join(' | ')); ok('and a name on the picture stands in blood, in every heart, full and empty', hidden.length === 0, hidden.join(' | '));
  ok('and its middle comes between the ribs', Object.values(area).every(n => n === 0), J(area));
  const s = sides.a4c, p = sides.plax; ok('four chambers: the right heart on the left of the picture, the atria beyond the ventricles', s.RV[1] < s.LV[1] && s.RA[1] < s.LA[1] && s.LA[2] > s.LV[2] && s.RA[2] > s.RV[2], J([s.RV, s.LV, s.RA, s.LA]));
  ok('the long axis: the ventricle to the left, the atrium to the right and the outflow of the right ventricle nearest', p.LV[1] < p.LA[1] && p.RVOT[2] < p.LV[2] && p.RVOT[2] < p.LA[2], J([p.LV, p.LA, p.RVOT]));
  ok('the subcostal view: the apex to the right, the right ventricle nearer', sides.subcostal.LV[1] > sides.subcostal.LA[1] && sides.subcostal.RV && sides.subcostal.RV[2] < sides.subcostal.LV[2]);
}

head('what stops a beam');
const machine = Scan.scanner(240, 180), px = new Uint32Array(240 * 180);
const draw = (pose, o, id, t, depth, m, out) => (m || machine).draw(V.slice(skin, B.aim(skin, pose), H.state(id || 'normal', t || 0.1), { depth: depth || 16 }), out || px, Object.assign({ still: true }, o));
{
  const level = o => { let s = 0; for (let i = 0; i < o.length; i++) s += o[i] & 255; return s / o.length; };
  const tissueOf = (pose, id) => { draw(pose, {}, id); const n = {}; for (let x = -9; x <= 9; x += 0.4) for (let y = 3; y < 15; y += 0.4) { const k = machine.tissueAt(x, y); if (k >= 0) n[k] = (n[k] || 0) + 1; } return n; };
  const y5 = B.ribY(B.RIBS[3], 6), over = tissueOf({ x: 6, y: y5 + 1.25 * skin.out(6, y5)[1], rotate: 90, tilt: 0, rock: 0 }); ok('over a rib the middle of the picture is shadow', (over[K.VOID] || 0) > 0.6 * Object.values(over).reduce((a, b) => a + b, 0), J(over));
  const lung = tissueOf({ x: -4.5, y: 43, rotate: 90, tilt: 0, rock: 20 }); ok('through the right lung there is haze, and nothing of the heart that lies behind it', lung[K.LUNG] > 100 && !lung[K.BLOOD] && !lung[K.SMOKE], J(lung));
  draw(V.target(skin, 'plax').pose, {}); const good = level(px); draw(Object.assign({}, V.target(skin, 'plax').pose, { tilt: 60, rock: 40 }), {}); const flat = level(px); ok('a probe laid flat on the skin makes no picture', flat < good * 0.35, J([good, flat].map(x => +x.toFixed(1))));
  const plax = V.target(skin, 'plax').pose, wetness = HEARTS.map(id => [id, tissueOf(plax, id)[K.FLUID] || 0]); const most = wetness.reduce((a, b) => b[1] > a[1] ? b : a);
  ok('fluid lies round the heart in tamponade, and none round a normal one', most[0] === 'tamponade' && most[1] > 40 && wetness.find(w => w[0] === 'normal')[1] === 0, J(wetness.filter(w => w[1])));
}
{
  const pose = V.target(skin, 'a4c').pose, clean = new Uint32Array(px.length), after = new Uint32Array(px.length); draw(pose, { colour: true }, 'normal', 0.42, 16, Scan.scanner(240, 180), clean);
  const m = Scan.scanner(240, 180); draw(pose, { colour: true }, 'mr', 0.72, 16, m, after); draw(pose, { colour: true }, 'normal', 0.42, 16, m, after); let n = 0; for (let i = 0; i < px.length; i++) if (after[i] !== clean[i]) n++;
  ok('a colour picture keeps none of the colour of the one before it', n === 0, n + ' pixels differ');
}

head('colour');
{
  /* How much of the picture is a leak running the wrong way, past the limit of the colour, in cm²: at its fastest moment, from the fan itself. */
  const leak = (id, view, ch) => { let when = 0; for (let i = 0; i < 48; i++) { const u = H.state(id, i / 48)[ch]; if (ch === 'utr' ? u > H.state(id, when)[ch] : u < H.state(id, when)[ch]) when = i / 48; }
    const a = B.aim(skin, V.target(skin, view).pose), pose = V.slice(skin, a, H.state(id, when), { depth: 18 }); let n = 0;
    for (let x = -10; x <= 10; x += 0.1) for (let y = 2; y < 18; y += 0.1) { const r = Math.hypot(x, y), g = Math.atan2(x, y); if (r > 18 || Math.abs(g) > Scan.HALF) continue; if (!wet(at(pose.solid, add(add(a.at, a.index, x), a.beam, y)))) continue; const f = pose.along(g, r); if (Math.abs(f.s) > Scan.NYQUIST && f.soft > 0.2 && f.rough > 0.5) n++; } return +(n / 100).toFixed(2); };
  const seen = [['mr', 'a4c', 'umv'], ['mr', 'plax', 'umv'], ['mr', 'a2c', 'umv'], ['fmr', 'a4c', 'umv'], ['ar', 'plax', 'uav'], ['ar', 'a5c', 'uav'], ['ar', 'a3c', 'uav'], ['tr', 'a4c', 'utr']].map(q => [q[0] + ' ' + q[1], leak(...q), leak('normal', q[1], q[2])]);
  ok('a leaking valve has its jet in each view that is used to look for it, and a normal heart has none', seen.every(q => q[1] > 0.8 && q[2] === 0), J(seen));
}

head('continuous wave');
{
  const peak = (id, view, way) => { const a = B.aim(skin, V.target(skin, view).pose); let m = 0; for (let i = 0; i < 40; i++) for (const c of [-10, -5, 0, 5, 10]) m = Math.max(m, V.beam(skin, a, V.solid(H.state(id, i / 40)), c * Math.PI / 180, 18)[way]); return m; };
  const given = Math.max(...Array.from({ length: 40 }, (_, i) => H.state('as', i / 40).uav)), apex = peak('as', 'a5c', 'away'), side = Math.max(peak('as', 'plax', 'away'), peak('as', 'plax', 'toward')), normal = peak('normal', 'a5c', 'away');
  ok('from the apex a stenosis reads within a tenth of its own speed', apex > given * 0.9 && apex <= given * 1.001, J([apex, given].map(x => +x.toFixed(2))));
  ok('from the side of the breastbone it reads low', side < given * 0.75, side.toFixed(2)); ok('and a normal valve is under 2 m/s', normal > 0.7 && normal < 2, normal.toFixed(2));
}

head('finding a view');
{
  const T = VIEWS.map(id => [id, V.target(skin, id)]), own = T.map(([, t]) => V.match(skin, B.aim(skin, t.pose), t).score), other = V.match(skin, B.aim(skin, V.target(skin, 'a4c').pose), V.target(skin, 'plax')).score, twin = V.match(skin, B.aim(skin, V.target(skin, 'a2c').pose), V.target(skin, 'a4c')).score;
  ok('each view is itself, all of it, and not another', own.every(s => s === 100) && other < 10 && twin < U.HOLD, J([own, other, twin]));
  ok('every view that can be found is one the Reference tab draws, by the same name', J(VIEWS.slice().sort()) === J(H.POSES.slice().sort()) && VIEWS.every(v => U.NAMES[v] && E.VIEWS.some(x => x.id === v)));
  /* Do only what the words say. A direction is taken at its word: whichever way of leaning goes there. */
  const SAYS = { 'the head': [0, 1], 'the feet': [0, -1], 'the patient’s left': [1, 0], 'the patient’s right': [-1, 0] }, lost = []; let tried = 0, steps = 0;
  for (const [id, t] of T) for (const s of [[40, 0, 0], [-60, 12, 0], [0, 22, -15], [25, -18, 18], [150, 0, 0]]) {
    const pose = Object.assign({}, t.pose, { x: t.x + 5, rotate: t.pose.rotate + s[0], tilt: Math.max(-45, Math.min(45, t.pose.tilt + s[1])), rock: Math.max(-45, Math.min(45, t.pose.rock + s[2])) }); let c = null, i = 0; tried++;
    for (; i < 25; i++) {
      c = U.cue(skin, B.aim(skin, pose), pose, t); if (c.done) break; let m;
      if (/ring/.test(c.text)) { pose.x += (t.x - pose.x) * 0.9; pose.y += (t.y - pose.y) * 0.9; }
      else if ((m = /(anti)?clockwise about (\d+)/.exec(c.text))) pose.rotate += (m[1] ? -1 : 1) * m[2];
      else if ((m = /^(Tilt|Rock) the beam toward (.+), about (\d+)/.exec(c.text))) { const k = m[1].toLowerCase(), w = SAYS[m[2]], go = by => { const b = B.aim(skin, Object.assign({}, pose, { [k]: pose[k] + by })).beam; return b[0] * w[0] + b[1] * w[1]; }; pose[k] += (go(8) > go(-8) ? 1 : -1) * m[3]; }
      else if (/rib/.test(c.text)) { pose.x += (t.x - pose.x) * 0.9; pose.y += (t.y - pose.y) * 0.9; } else break;
    }
    steps += i; if (!c.done) lost.push(id + ' ' + J(s) + ' ' + c.score + ' ' + c.text);
  }
  ok('doing only what the cue says comes to the view, from every start', lost.length === 0 && tried === VIEWS.length * 5, lost.slice(0, 4).join(' | ') || (steps / tried).toFixed(1) + ' steps on average');
}

head('a view that does not fit');
{
  const at = (id, depth) => { const t = V.target(skin, id), pose = Object.assign({}, t.pose, { depth }); return U.cue(skin, B.aim(skin, pose), pose, t); }, near = at('a4c', 6), deep = at('a4c', 16);
  ok('the right probe at 6 cm keeps its score, is told which chambers are cut off and how deep to go, and has not found the view', near.score === 100 && !near.done && /too shallow for .*left atrium/.test(near.text) && deep.score === 100 && deep.done, near.text);
  const stuck = VIEWS.filter(id => { let c = at(id, 6), m = /about (\d+) cm/.exec(c.text); return c.done || !m || !at(id, Number(m[1])).done; });
  ok('no view is found at 6 cm, and each is at the depth the cue asks for', stuck.length === 0, stuck.map(id => id + ' ' + at(id, 6).text).join(' | '));
}

head('how a view was reached');
{
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'core', 'echoacquire.js'), 'utf8'), ctx, { filename: 'core/echoacquire' });
  const A = ctx.EchoAcquire, at = (x, rotate) => ({ x, y: 50, rotate: rotate || 0, tilt: 0, rock: 0 });
  /* A probe taken through poses, one each `every` ms, and held at the last from `from` on; then left where it is. */
  const go = (poses, every, extra) => { const run = A.begin('plax'); let now = 1000; poses.forEach((p, i) => { A.step(run, p, i === poses.length - 1 && i > 0, now); if (extra && i === 0) extra(run); now += every; }); for (let i = 0; i < 40 && !run.done; i++) { A.step(run, poses[poses.length - 1], true, now); now += 33; } return run; };
  const line = n => Array.from({ length: n + 1 }, (_, i) => at(10 * i / n)), straight = go(line(10), 300), slow = go(line(10), 6000), round = go([at(0), at(5), at(-10), at(10)], 1000);
  ok('straight there and inside par is 100; the same way taken slowly loses half for time only; a way three times as long and more loses for it', straight.done.score === 100 && slow.done.score > 50 && slow.done.score < 70 && round.done.times === 4 && round.done.score === 63, [straight, slow, round].map(r => r.done.score).join(' '));
  ok('the time runs from the first movement to the moment it was held, not to when that was known', straight.done.ms === 2700 && straight.done.way === 10 && straight.done.short === 10, JSON.stringify(straight.done));
  const pause = A.begin('plax'); A.step(pause, at(0), false, 0); A.step(pause, at(0), false, 60000); A.step(pause, at(10), true, 60100); A.step(pause, at(10), true, 61000);
  ok('thinking before the probe is moved costs nothing', pause.done.ms === 1 && pause.done.score === 100, JSON.stringify(pause.done));
  const through = A.begin('plax'); A.step(through, at(0), false, 0); A.step(through, at(10), true, 500); A.step(through, at(10), true, 700); A.step(through, at(20), false, 800); A.step(through, at(20), false, 5000);
  ok('a view passed through and not held still is not reached', through.done === null && through.since === 0);
  const turned = A.begin('plax'); A.step(turned, at(0, 175), false, 0); A.step(turned, at(0, -175), true, 100); A.step(turned, at(0, -175), true, 900);
  ok('a turn past half a circle is the short way round', Math.abs(turned.done.way - 10 / A.TURN) < 1e-9, String(turned.done.way));
  const shown = go(line(4), 100, A.help), on = A.begin('plax'); A.step(on, at(0), true, 0);
  ok('one that was carried there, or was there already, has no score, and says why', shown.done.helped === true && shown.done.score === undefined && on.done.on === true && /not scored/.test(A.say(shown)) && /already/.test(A.say(on)) && A.say(A.begin('plax')) === '' && /^Reached in 3 s, by the shortest way: 100 of 100\.$/.test(A.say(straight)) && /4\.0 times/.test(A.say(round)), A.say(round));
  const N = ctx.EchoSimUI.next, all = Object.keys(ctx.EchoSimUI.NAMES), best = Object.fromEntries(all.map(v => [v, 50]));
  ok('the next view is the next not yet reached, round the end, and the next of all once each has been', N({ goal: all[0], best: { [all[1]]: 80 } }) === all[2] && N({ goal: all[all.length - 1], best: {} }) === all[0] && N({ goal: all[0], best }) === all[1] && N({ goal: null, best: {} }) === all[0], N({ goal: all[0], best: { [all[1]]: 80 } }));
}

console.log('\n' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
