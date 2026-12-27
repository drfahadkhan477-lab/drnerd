/* ═════════════════════════════════════════════
   echovolume.js — the chest of Echo Studio's simulator as a solid: what lies at any point of it at any moment of the beat,
   so that a slice can be taken from wherever the probe is held, and not only in the ten views echoheart.js draws.

   THE SAME HEART. How large each chamber is, how thick each wall, how far each valve is open and how fast blood goes through
   it are read from EchoHeart.state(), which reads the circulation engine's beat. Nothing here keeps a size of its own that a
   state has: the shapes below are hung on those numbers. So a heart picked in the Reference tab is the heart that is scanned.

   WHAT IS SIMPLER HERE than in the ten drawn views, and is said on the screen: a chamber is a smooth solid, a leaflet a
   curved sheet, and there are no chords and no coronary arteries. The heart does not move with the breath.

   HOW IT LIES. The left ventricle's axis points left, down and forward; the aorta leaves its base toward the breastbone, the
   right ventricle lies to its right and in front, the atria behind, the liver below. Places round the ventricle are the
   clock face of a short-axis view, in degrees anticlockwise from three o'clock: the side wall 0, the front 90, the septum
   180, the underside 270.

     slice(skin, probe, state, o)   the pose EchoScan's machine draws, for the probe's axes from EchoBody.aim():
                            { depth, chest, fill, along, labels, flow, shapes, marks, ... }. o: { depth }
     tissue(v, x, y, z)     what is at a point of a solid: a TISSUE of EchoHeart's
     solid(state)           the solid of a state, for tissue() and speed()
     speed(v, x, y, z, d)   blood's speed there toward a probe that looks along d, m/s
     beam(skin, probe, v, angle, depth)   the fastest flow each way along one line: { toward, away, tones }, for continuous wave
     TARGETS, target(skin, id)      the views to find: { id, x, y, aim, pose, beam, index, side }
     match(skin, probe, t)  how near a probe is to a view: { score, turn, lean, off, window }
     marks(state)           where each chamber and vessel is, for names on the picture and the heart seen through the skin

   Centimetres, in echobody.js's axes. Pure: no DOM, no clock, no randomness. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const H = root.EchoHeart || require('./echoheart.js').EchoHeart, B = root.EchoBody || require('./echobody.js').EchoBody;
const K = H.TISSUE, { add, dot, cross, unit, square } = B.vec, { mix, clamp, smooth } = H, TAU = Math.PI * 2, DEG = Math.PI / 180;

/* The heart's own axes: AX base to apex; UP out toward the parasternal window, where the aorta leaves; OVER across them. */
const BASE = [2.9, 45.85, 4.86], AX = unit([0.70, -0.50, 0.51]), UP = square([-1.4, 5.45, 7.9], AX), OVER = cross(AX, UP), ROOT = 138;
const round = deg => { const a = (deg - ROOT) * DEG; return add(add([0, 0, 0], UP, Math.cos(a)), OVER, Math.sin(a)); };
const place = (h, u, w) => add(add(add(BASE, AX, h), UP, u), OVER, w || 0);
const SEPT = round(187), TRI = round(206), TS = [dot(SEPT, UP), dot(SEPT, OVER)], TT = [dot(TRI, UP), dot(TRI, OVER)];
const RISE = unit([-0.62, 0.69, -0.38]);                              // the way the aorta leaves the ventricle
const MV = -0.95, AV = 2.1, TIP = 9;                              // where the mitral and aortic valves lie along UP

/* Tubes: a line of points, and a radius at each. */
const tube = (P, W) => ({ P, W, n: P.length - 1, S: P.slice(1).map((b, i) => { const a = P[i], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; return [a[0], a[1], a[2], d[0], d[1], d[2], d[0] * d[0] + d[1] * d[1] + d[2] * d[2]]; }) });
const hit = { r: 0, w: 0, at: 0 };
function near(T, x, y, z) {
  let best = 1e9;
  for (let i = 0; i < T.n; i++) {
    const s = T.S[i], X = x - s[0], Y = y - s[1], Z = z - s[2]; let k = (X * s[3] + Y * s[4] + Z * s[5]) / s[6]; k = k < 0 ? 0 : k > 1 ? 1 : k;
    const a = X - s[3] * k, b = Y - s[4] * k, c = Z - s[5] * k, r = Math.sqrt(a * a + b * b + c * c), w = T.W[i] + (T.W[i + 1] - T.W[i]) * k;
    if (r - w < best) { best = r - w; hit.r = r; hit.w = w; hit.at = i + k; }
  }
  return best;
}
const curveRound = s => s < 0.36 ? 1 - 0.20 * Math.pow((0.36 - s) / 0.36, 1.8) : Math.pow(Math.max(0, 1 - Math.pow((s - 0.36) / 0.64, 2.35)), 0.52);
const ROUND = new Float32Array(1025); for (let i = 0; i <= 1024; i++) ROUND[i] = curveRound(i / 1024);
const profile = s => s <= 0 ? ROUND[0] : s >= 1 ? 0 : ROUND[s * 1024 | 0];

function solid(p) {
  const v = { p, L: p.L, pull: p.pull, R: p.D / 2, tip: p.L + p.pull };
  v.wide = v.R + Math.max(p.tS, p.tP); v.end = v.tip + 0.85;
  const rise = p.lift * 0.35, hinge = p.pull * 0.9;
  /* The aorta: root, sinuses, arch, and down behind the heart. */
  const ao = place(hinge - 0.35, AV), asc = p.asc / 2 - 1.5; v.root = ao;
  v.aorta = tube([ao, add(ao, RISE, 1.5), [-0.4, 51.6 + rise * 0.4, 5.9], [-0.9, 55.3, 4.8], [0.6, 58.0, 2.0], [2.9, 57.0, -1.6], [3.0, 52, -3.0], [2.4, 28, -3.4]],
    [1.12, 1.62, 1.42 + asc, 1.42 + asc, 1.25, 1.15, 1.05, 0.95]);
  v.up = RISE;
  v.tract = tube([place(p.pull + 1.5, 0.95), place(p.pull + 0.7, 1.65), ao], [0.85, 0.95 - 0.22 * p.bulge, 1.05]);
  /* The right heart. */
  v.sep = v.R * profile(0.12) + p.tS; v.hT = 0.45 + p.tapse * 0.62; v.cT = v.sep + 1.5;
  v.rw = p.rvD - 1.3 * p.rvIn; v.rTip = v.tip * mix(0.86, 1.02, p.rvBig);
  v.pvAt = [3.7, 50.2, 7.9];
  v.outlet = tube([add(add(BASE, TRI, v.cT - 0.2), AX, v.hT + 1.1), place(v.hT + 1.0, 4.0, 1.6), [3.0, 48.6, 9.9], v.pvAt], [1.3, 1.35 * Math.sqrt(p.rvD / 3.6), 1.25, 1.12]);
  v.lung = tube([v.pvAt, [2.9, 52.2, 4.6], [2.5, 52.7, 2.9]], [1.12, 1.22, 1.15]);
  v.right = tube([[2.5, 52.6, 3.0], [-3.6, 52.0, 2.0]], [0.95, 0.8]); v.left = tube([[2.5, 52.7, 3.0], [6.4, 53.4, 0.2]], [0.95, 0.75]);
  const ra = p.ra; v.raR = [ra * 0.62, ra * 0.57]; v.raAt = add(add(add(BASE, TRI, v.cT + 0.15), AX, v.hT - v.raR[0] - 0.05), [0, 0, 0], 0);
  const half = p.ivcD / 2 * (1 - p.ivcC * p.insp * 0.9);
  v.cava = tube([add(v.raAt, [0.1, -0.7, -0.7], 1), [-1.9, 41.8, 5.0], [-2.3, 30, 2.0]], [half * 0.95, half, half]);
  v.upper = tube([add(v.raAt, [-0.2, 0.9, -0.2], 1), add(v.raAt, [-1.0, 9, -1.2], 1)], [0.85, 0.8]);
  /* The left atrium, and two of the veins into it. */
  v.laR = [p.la * 0.64, p.la * 0.50, p.la * 0.62]; v.laAt = place(p.pull * 0.6 - v.laR[0] + 0.12, -1.45, 0.1);
  v.veins = [tube([add(v.laAt, OVER, -v.laR[2] * 0.6), add(add(v.laAt, OVER, -v.laR[2] - 2.6), AX, -1.3)], [0.55, 0.5]), tube([add(add(v.laAt, AX, -v.laR[0] * 0.5), OVER, v.laR[2] * 0.5), add(add(v.laAt, AX, -v.laR[0] - 2.2), OVER, v.laR[2] + 0.6)], [0.55, 0.5])];
  /* The leaflets are one curtain round the ring, longer in front. From the middle of where it closes, each way out is a bent
     line: the hinge on the ring, a belly, and a tip on the opening, which is a slit when shut. front and back are for the two
     ends of the slit's short way: [how far out the tip is, how deep, how deep the belly is, how far the belly leans out]. */
  const m = p.mv, to = (a, b, k) => a.map((x, i) => mix(x, b[i], k)), low = p.teth * 0.8;
  let front = to([0.05, 0.62 + low, 0.42 + low * 0.7, 0], to([1.12, 2.35, 1.15, 0.12], [0.45, 2.0, 1.1, 0.45], p.dome), m), back = to([0.05, 0.62 + low, 0.42 + low * 0.7, 0], to([0.92, 1.45, 0.8, 0.05], [0.35, 1.5, 0.8, 0.35], p.dome), m);
  if (p.prol) { const k = p.prol * (1 - m); front = to(front, [0.05, -0.10, -0.85, 0], k); back = to(back, [0.15, 0.10, -0.40, 0], k); }
  if (p.sam) front = to(front, [2.5, 1.65, 0.95, -0.1], p.sam);
  v.mitral = { k: p.mvT > 0.6 ? K.CALC : K.VALVE, t: 0.075 + p.mvT * 0.09, c: MV - 0.35, off: 0.35, a: 1.45, b: 1.70, h: p.pull, slit: mix(1.05, mix(1.15, 0.6, p.dome), m), front, back };
  const q = p.tv; v.tri = { k: K.VALVE, t: 0.07, c: -0.1, off: 0.1, a: 1.45, b: 1.5, h: v.hT, slit: mix(1.0, 1.1, q), front: to([0.05, 0.55, 0.4, 0], [1.15, 1.9, 0.95, 0.1], q), back: to([0.05, 0.55, 0.4, 0], [1.0, 1.6, 0.85, 0.05], q) };
  v.cusp = { r: 1.18, tip: Math.sqrt(Math.max(0, p.ava) / Math.PI), t: 0.06 + 0.16 * p.avT, k: p.avT > 0.5 ? K.CALC : K.VALVE, h: 1.0, n: p.bic > 0.5 ? 2 : 3 };
  v.cusp.tip = clamp(v.cusp.tip, p.uav < -0.3 ? 0.24 : 0, 1.1);                 // a leaking valve does not meet in the middle
  v.pvTip = 1.02 * Math.sqrt(clamp(p.pv, 0, 1)); v.flow = streams(v);
  return v;
}

/* Is a point in the curtain of a mitral or a tricuspid valve? u is out toward its front leaflet, w across. */
function leaflet(V, u, w, h) {
  h -= V.h; if (h < -1.1 || h > 2.7) return false;
  const X = u - V.c, r = Math.sqrt(X * X + w * w); if (r > 2.7) return false;
  const cs = r > 1e-6 ? X / r : 1, sn = r > 1e-6 ? w / r : 0, f = 0.5 + 0.5 * cs, F = V.front, K2 = V.back, tx = K2[0] + (F[0] - K2[0]) * f, dip = K2[1] + (F[1] - K2[1]) * f, sag = K2[2] + (F[2] - K2[2]) * f, out = K2[3] + (F[3] - K2[3]) * f;
  const A = cs * cs / (V.a * V.a) + sn * sn / (V.b * V.b), Q = cs * V.off / (V.a * V.a), ring = (Q + Math.sqrt(Math.max(0, Q * Q - A * (V.off * V.off / (V.a * V.a) - 1)))) / A;
  const tip = 1 / Math.sqrt(cs * cs / (tx * tx) + sn * sn / (V.slit * V.slit)), mid = (tip + ring) / 2 + out, t2 = V.t * V.t;
  return seg(r, h, ring, 0, mid, sag) < t2 || seg(r, h, mid, sag, tip, dip) < t2;
}
function seg(x, y, ax, ay, bx, by) { const ex = bx - ax, ey = by - ay, X = x - ax, Y = y - ay; let k = (X * ex + Y * ey) / (ex * ex + ey * ey + 1e-9); k = k < 0 ? 0 : k > 1 ? 1 : k; const p = X - ex * k, q = Y - ey * k; return p * p + q * q; }
/* Three cusps in a tube: a funnel from the ring to the opening, and where they meet when they are shut. */
function cusps(C, t, r, x, y, tip) {
  if (t < -0.1 || t > C.h + 0.12 || r > C.r + 0.1) return false;
  const k = smooth(t / C.h), wall = mix(C.r, tip + C.t, k);          // the opening is what is left inside them
  if (t < C.h && Math.abs(r - wall) < C.t * (1 + 0.5 * (1 - k))) return true;
  if (tip < 0.42 && t > C.h * 0.45 && r < C.r) {
    for (let i = 0; i < C.n; i++) { const a = i / C.n * TAU + 0.5, along = x * Math.cos(a) + y * Math.sin(a), off = Math.abs(x * Math.sin(a) - y * Math.cos(a)); if (along > tip * 0.8 - 0.02 && off < C.t + 0.01) return true; }
  }
  return false;
}
const AR = (() => { const d = RISE, a = square(UP, d); return [d, a, cross(d, a)]; })();
const PR = (() => { const d = unit([-0.8, 2.0, -3.3]), a = square([1, 0, 0], d); return [d, a, cross(d, a)]; })();

let part = 0;                                                     // which wall was found, so its speckle moves with it
function tissue(v, x, y, z) {
  const p = v.p, X = x - BASE[0], Y = y - BASE[1], Z = z - BASE[2]; part = 0;
  const h = X * AX[0] + Y * AX[1] + Z * AX[2], u = X * UP[0] + Y * UP[1] + Z * UP[2], w = X * OVER[0] + Y * OVER[1] + Z * OVER[2];
  const far = Math.sqrt(u * u + w * w); let d = 1e9;              // d: how far outside the heart's own outline
  if (h > -14 && h < v.end + 4 && far < 12) {
    /* The aorta first: it runs between everything else. */
    const da = near(v.aorta, x, y, z);
    if (da < 0.16 && hit.at < 1.99) {
      const a = x - v.root[0], b = y - v.root[1], c = z - v.root[2], t = a * AR[0][0] + b * AR[0][1] + c * AR[0][2];
      if (t > -0.12) { part = 5; if (cusps(v.cusp, t, hit.r, a * AR[1][0] + b * AR[1][1] + c * AR[1][2], a * AR[2][0] + b * AR[2][1] + c * AR[2][2], v.cusp.tip)) return v.cusp.k; return da < 0 ? K.BLOOD : K.VALVE; }
    } else if (da < 0.16) { part = 5; return da < 0 ? K.BLOOD : K.VALVE; }
    /* The left ventricle. */
    const s = (h - v.pull) / v.L, side = far > 1e-6 ? (u * TS[0] + w * TS[1]) / far : 0, septal = smooth((side + 0.15) / 0.6);
    const lean = septal * (p.sept + 0.30 * p.flat * v.R * Math.max(0, side)) * smooth((1 - s) * 3);
    if (leaflet(v.mitral, u, w, h)) { part = 6; return v.mitral.k; }
    const inR = v.R * profile(s) - lean, wall = mix(p.tP, p.tS, septal), S = (h - v.pull) / (v.L + 0.85), outR = s > 1 ? v.wide * profile(S) : (v.R + wall) * Math.max(profile(S), 0.02) - lean;
    const bulge = p.bulge * 0.55 * Math.exp(-Math.pow((s - 0.10) / 0.12, 2)) * smooth((u / (far + 0.01) - 0.2) * 2);
    if (s >= 0 && s < 1 && far < inR - bulge) {
      if (s > 0.33 && s < 0.72) {                                 // the two papillary muscles
        const grip = (0.44 + 0.24 * p.squeeze) * Math.sqrt(Math.sin((s - 0.33) / 0.39 * Math.PI)), c = inR - 0.42;
        if (Math.hypot(u - PA[0] * c, w - PA[1] * c) < grip || Math.hypot(u - PB[0] * c, w - PB[1] * c) < grip) { part = 2; return K.MUSCLE; }
      }
      return K.BLOOD;
    }
    if (near(v.tract, x, y, z) < 0) return K.BLOOD;
    if (s >= 0 && h < v.end && far < outR) { part = side > 0.2 ? 1 : 2; return K.MUSCLE; }
    d = h > v.tip ? Math.hypot(far, h - v.tip) - 0.85 : s >= -0.05 ? far - outR : 1e9;
    /* The way through the mitral ring, and the atrium behind it. */
    const mu = (u - MV) / 1.45, mw = w / 1.68, ring = Math.sqrt(mu * mu + mw * mw);
    if (h > v.pull - 0.75 && h < v.pull + 0.05 && ring < 1) return K.SMOKE;
    const lx = x - v.laAt[0], ly = y - v.laAt[1], lz = z - v.laAt[2], la = Math.sqrt(sq((lx * AX[0] + ly * AX[1] + lz * AX[2]) / v.laR[0]) + sq((lx * UP[0] + ly * UP[1] + lz * UP[2]) / v.laR[1]) + sq((lx * OVER[0] + ly * OVER[1] + lz * OVER[2]) / v.laR[2]));
    /* The right atrium and its valve. */
    const tu = u * TT[0] + w * TT[1] - v.cT, tw = w * TT[0] - u * TT[1];
    if (leaflet(v.tri, tu, tw, h)) { part = 7; return K.VALVE; }
    const rx = x - v.raAt[0], ry = y - v.raAt[1], rz = z - v.raAt[2], rh = rx * AX[0] + ry * AX[1] + rz * AX[2], cave = p.raIn * 0.5 * smooth(tu / 1.5), ra = Math.sqrt(sq(rh / v.raR[0]) + (rx * rx + ry * ry + rz * rz - rh * rh) / sq(v.raR[1] - cave));
    const sheet = 0.05 + p.ias * 0.13;
    if (la < 1 && ra < 1) return Math.abs(la - ra) < sheet ? K.MUSCLE : la < ra ? K.SMOKE : K.BLOOD;
    if (la < 1) return K.SMOKE; if (ra < 1) return K.BLOOD;
    if (h > v.hT - 0.6 && h < v.hT + 0.1 && Math.hypot(tu, tw) < 1.4) return K.BLOOD;
    if (near(v.cava, x, y, z) < 0 || near(v.upper, x, y, z) < 0 || near(v.veins[0], x, y, z) < 0 || near(v.veins[1], x, y, z) < 0) return K.BLOOD;
    /* The right ventricle, wrapped round the septum, and its outlet. */
    const rs = (h - v.hT) / (v.rTip - v.hT); let dr = 1e9;
    if (rs > -0.12 && rs < 1.06) {
      const g = Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, rs), 2.2)), 0.7), wide = v.rw * g * (0.86 + 0.14 * Math.min(1, Math.max(0, rs) * 5)), long = v.wide * 0.98 * Math.max(0.15, g) + 0.55;
      const ru = u * TS[0] + w * TS[1], rv = w * TS[0] - u * TS[1], half = wide / 2 + 1.1, seat = (v.R + p.tS) * Math.max(profile(S), 0.02) - lean + wide - half;
      const e = Math.sqrt(sq((ru - seat) / half) + sq(rv / long));
      if (e < 1 && rs >= 0) return K.BLOOD; dr = (e - 1) * Math.min(half, long);
      if (dr <= -0.2 || rs < -0.1) dr = Math.max(dr, 0.4);
    }
    const dol = near(v.outlet, x, y, z), dl = Math.min(near(v.lung, x, y, z), near(v.right, x, y, z), near(v.left, x, y, z));
    { const a = x - v.pvAt[0], b = y - v.pvAt[1], c = z - v.pvAt[2], t = a * PR[0][0] + b * PR[0][1] + c * PR[0][2] + 0.4; if (t > -0.1 && t < 1.1) { const m = a * PR[1][0] + b * PR[1][1] + c * PR[1][2], n = a * PR[2][0] + b * PR[2][1] + c * PR[2][2]; if (cusps(PULMONIC, t, Math.hypot(m, n), m, n, v.pvTip)) { part = 5; return K.VALVE; } } }
    if (dol < 0 || dl < 0) return K.BLOOD; if (dr < 0.36) { part = 3; return K.MUSCLE; } if (dl < 0.14) { part = 5; return K.VALVE; } if (dol < 0.36) { part = 3; return K.MUSCLE; }
    if (la < 1 + 0.22 / v.laR[1] || ra < 1 + 0.2 / v.raR[1] || (la < 1.3 && ra < 1.35)) return K.MUSCLE;
    if (h > v.pull - 0.7 && h < v.pull + 0.4 && far < v.wide) return K.FAT;       // the groove between the atria and the ventricles
    d = Math.min(d, dr - 0.36, dol - 0.36, (ra - 1) * v.raR[1] - 0.2);
    if (d < p.eff) return K.FLUID;
    if (d < p.eff + 0.10 + 0.24 * p.peri) return p.eff > 0.12 || p.peri > 0.3 || part === 0 && side < 0.1 ? K.PERI : K.FAT;
    d = Math.min(d - p.eff, (la - 1) * v.laR[1], dl, da) - 0.7;
  }
  /* What lies round the heart. */
  const floor = 40.3 - p.eff + clamp(-x * 0.5, -0.4, 2.4);
  if (y < floor) { if (near(v.cava, x, y, z) < 0) return K.BLOOD; if (near(v.aorta, x, y, z) < 0.16) return near(v.aorta, x, y, z) < 0 ? K.BLOOD : K.VALVE; return x < 6.5 && z > -6 ? y > floor - 0.14 ? K.PERI : K.LIVER : K.LUNG; }
  const tongue = x > 5.4 && y > 43.4 + (x - 5.4) * 0.2 || x < -2.9 || y > 54.5 && Math.abs(x) > 2.6;       // lung in front of the heart, but for the notch
  return d < 0.5 || (z > 7 && !tongue && d < 5) || (y > 50 && Math.abs(x) < 2.6 && z > -2) ? K.FAT : K.LUNG;
}
const sq = x => x * x, PULMONIC = { r: 1.05, t: 0.055, h: 0.9, n: 3 };
const clock = deg => { const a = round(deg); return [dot(a, UP), dot(a, OVER)]; }, PA = clock(5), PB = clock(258);

/* ── the blood ── each stream a tube with a speed at its neck; elsewhere it goes as the square of the width. */
function streams(v) {
  const p = v.p, out = [], go = (P, W, neck, speed, jet) => { const T = tube(P, W); T.V = W.map((w, i) => speed * mix(Math.min(1, sq(W[neck] / w)), i > neck ? 1 - 0.4 * (i - neck) / (W.length - 1 - neck) : Math.min(1, sq(W[neck] / w)), jet)); T.jet = jet; T.U = P.slice(1).map((b, i) => unit(add(b, P[i], -1))); out.push(T); };
  const rough = s => smooth((Math.abs(s) - 1.6) / 0.6), hole = place(p.pull + 0.8, MV + 0.1), la = v.laAt, ao = v.root;
  if (p.umv > 0.08) go([add(la, AX, -1), place(p.pull - 0.6, MV), place(p.pull + 1.5, MV + 0.1 + 0.2 * p.dome), place(p.pull + 4.2, -0.4), place(p.pull + 6.6, 0)], [1.5, 1.4, clamp(Math.sqrt(p.mva / Math.PI), 0.42, 1.15), 1.2, 1.0], 2, p.umv, rough(p.umv));
  if (p.umv < -0.3) { const back = p.prol ? -0.5 : 0; go([place(p.pull + 2, MV + 0.4), hole, add(add(la, AX, 0.8), UP, back), add(add(la, AX, -v.laR[0] * 0.8), UP, back)], [1.1, 0.34, 0.75, 1.15], 1, -p.umv, 1); }
  const out1 = Math.max(p.uav, p.ulvot);
  if (out1 > 0.08) { const slim = clamp(Math.sqrt(p.ava / Math.PI), 0.36, 1.05), low = p.ulvot > p.uav + 0.2;
    go([place(p.pull + 5, 0), place(p.pull + 1.9, 1.15), add(ao, v.up, 0.5), add(ao, v.up, 2.4), v.aorta.P[2], v.aorta.P[3], v.aorta.P[4], v.aorta.P[5], v.aorta.P[6]], [1.5, low ? 0.42 : 0.95, low ? 0.8 : slim, slim < 0.8 ? 0.85 : 1.15, 1.2, 1.2, 1.1, 1.0, 0.9], low ? 1 : 2, out1, rough(out1)); }
  if (p.uav < -0.3) go([add(ao, v.up, 1.5), add(ao, v.up, 0.4), place(p.pull + 1.8, 0.9), place(p.pull + 4.4, 0.1)], [1.0, 0.30, 0.6, 1.0], 1, -p.uav, 1);
  const tc = h => add(add(BASE, TRI, v.cT), AX, h);
  if (p.utv > 0.06) go([v.raAt, tc(v.hT), tc(v.hT + 1.8), tc(v.hT + 4)], [1.3, 1.3, 1.1, 0.9], 2, p.utv, 0);
  if (p.utr > 0.3) go([tc(v.hT + 1.6), tc(v.hT + 0.5), add(v.raAt, AX, 0.4), add(v.raAt, AX, -v.raR[0] * 0.8)], [0.9, 0.26, 0.6, 1.0], 1, p.utr, 1);
  if (p.upv > 0.08) go([v.outlet.P[1], v.outlet.P[2], v.pvAt, v.lung.P[1], v.lung.P[2]], [1.2, 1.1, clamp(0.95 * Math.sqrt(p.pv), 0.4, 0.95), 1.05, 1.0], 2, p.upv, rough(p.upv));
  if (p.upv < -0.3) go([v.lung.P[1], v.pvAt, v.outlet.P[2], v.outlet.P[1]], [1.0, 0.28, 0.6, 0.9], 1, -p.upv, 1);
  if (Math.abs(p.hv) > 0.04) go([v.cava.P[2], v.cava.P[1], v.cava.P[0]], [v.cava.W[2] * 0.9, v.cava.W[1] * 0.9, v.cava.W[0] * 0.9], 1, p.hv, 0);
  return out;
}
const fast = { s: 0, soft: 0, rough: 0 };
function speed(v, x, y, z, d) {
  fast.s = fast.soft = fast.rough = 0; let most = 0;
  for (let i = 0; i < v.flow.length; i++) {
    const T = v.flow[i]; near(T, x, y, z); const k = hit.r / hit.w; if (k >= 1) continue;
    const j = Math.min(T.n - 1, hit.at | 0), f = hit.at - j, U = T.U[j], s = -(U[0] * d[0] + U[1] * d[1] + U[2] * d[2]) * mix(T.V[j], T.V[j + 1], f) * (1 - 0.75 * k * k);
    if (Math.abs(s) < most) continue; most = Math.abs(s);
    fast.s = s; fast.soft = (1 - Math.pow(k, 4)) * smooth(hit.at / 0.8) * smooth((T.n - hit.at) / 0.9); fast.rough = hit.at > 0.8 ? T.jet : 0;
  }
  return fast.s;
}

/* ── the slice ── */
const CHEST = 1.7, RIB = 0.75, STEEP = 0.62;                       // skin and muscle, how deep a rib lies, and how flat a probe may lie before it lifts off
const ray = (a, angle) => { const s = Math.sin(angle), c = Math.cos(angle); return [a.beam[0] * c + a.index[0] * s, a.beam[1] * c + a.index[1] * s, a.beam[2] * c + a.index[2] * s]; };
/* What stops a beam before it reaches the heart: 1 a rib, 2 no contact with the skin, 0 nothing. */
function stopped(skin, a, d, angle) {
  const out = skin.out(a.at[0], a.at[1]), face = -dot(a.beam, out); if (face < STEEP - 0.12 * Math.cos(angle * 2)) return 2;
  const x = a.at[0] + d[0] * 1.25, y = a.at[1] + d[1] * 1.25; return B.rib(x, y) ? 1 : 0;
}
const MARKS = v => [['LV', place(v.pull + v.L * 0.5, -0.1)], ['LV', place(v.pull + v.L * 0.3, 0)], ['LV', place(v.pull + v.L * 0.7, 0)], ['RV', add(add(BASE, SEPT, v.sep + v.rw * 0.45), AX, v.rTip * 0.42)], ['RV', add(add(BASE, SEPT, v.sep + v.rw * 0.45), AX, v.rTip * 0.62)], ['RV', add(add(BASE, SEPT, v.sep + v.rw * 0.45), AX, v.rTip * 0.24)], ['RV', add(add(BASE, round(165), v.sep + v.rw * 0.4), AX, v.rTip * 0.4)], ['RV', add(add(BASE, round(215), v.sep + v.rw * 0.4), AX, v.rTip * 0.3)], ['LA', v.laAt], ['RA', v.raAt], ['Ao', v.aorta.P[2]], ['Ao', v.aorta.P[4]], ['PA', v.lung.P[1]], ['RVOT', v.outlet.P[2]], ['IVC', v.cava.P[1]], ['Liver', [-1.5, 35.5, 7]], ['Desc Ao', [3.0, 48.5, -3.1]]];

function slice(skin, a, state, o) {
  const v = solid(state), depth = o && o.depth || 16, at = a.at, still = solidRest(state);
  const labels = []; MARKS(v).forEach(m => { const r = add(m[1], at, -1), off = dot(r, a.side), x = dot(r, a.index), y = dot(r, a.beam); if (Math.abs(off) < (m[0] === 'LV' || m[0] === 'RV' ? 1.6 : 1.1) && y > 1 && Math.hypot(x, y) < depth - 0.6 && Math.abs(Math.atan2(x, y)) < 0.68 && !labels.some(l => l[0] === m[0]) && (m[0] === 'Liver' || WET[tissue(v, m[1][0] - a.side[0] * off, m[1][1] - a.side[1] * off, m[1][2] - a.side[2] * off)])) labels.push([m[0], x, y]); });
  const shift = (dir, by) => [dot(dir, a.index) * by, dot(dir, a.beam) * by], moves = [[0, 0], shift(SEPT, v.R - still), shift(SEPT, still - v.R), shift(SEPT, v.rw - 3), [0, 0], shift(AX, state.lift * -0.6), shift(AX, state.pull), shift(AX, v.hT)];
  /* The grain belongs to the body, so it slides as the probe is slid, and is new grain in a new slice. */
  const lean = dot(at, a.side) * 3; moves.forEach(m => { m[0] += lean - dot(at, a.index); m[1] += lean - dot(at, a.beam); });
  return {
    depth, chest: CHEST, shapes: [], flow: [], labels, marks: {}, faint: 9, spark: state.spark, smoke: state.smoke, solid: v,
    fill(kind, ids, g) {                                           // g: { NB, NS, HALF, du, dv, first, last }
      const step = depth / g.NS; let clear = 0;
      moves.forEach((m, i) => { g.du[i] = Math.round(m[0] / 8 / g.HALF * g.NB / 2); g.dv[i] = Math.round(m[1] / depth * g.NS); });
      for (let u = g.first; u <= g.last; u++) {
        const angle = (u / (g.NB - 1) * 2 - 1) * g.HALF, d = ray(a, angle), col = u * g.NS, stop = stopped(skin, a, d, angle), wall = Math.round(CHEST / step), bone = Math.round(RIB / step);
        ids.fill(0, col, col + g.NS);
        if (stop === 2) { kind.fill(K.VOID, col, col + g.NS); continue; }
        if (stop === 1) { kind.fill(K.CHEST, col, col + bone); kind.fill(K.CALC, col + bone, col + bone + 5); kind.fill(K.VOID, col + bone + 5, col + g.NS); continue; }
        clear++; kind.fill(K.CHEST, col, col + wall);
        /* Every other sample is asked about, and the one between only where the two either side differ. */
        for (let i = wall, was = -1; i < g.NS; i += 2) {
          const r = i * step, k = tissue(v, at[0] + d[0] * r, at[1] + d[1] * r, at[2] + d[2] * r), id = part;
          if (i > wall) { const q = r - step; if (k === was) { kind[col + i - 1] = k; ids[col + i - 1] = id; } else { kind[col + i - 1] = tissue(v, at[0] + d[0] * q, at[1] + d[1] * q, at[2] + d[2] * q); ids[col + i - 1] = part; } }
          if (k === K.LUNG) { kind.fill(K.LUNG, col + i, col + g.NS); break; }      // air sends it all back
          kind[col + i] = k; ids[col + i] = id; was = k; if (i + 1 < g.NS) { kind[col + i + 1] = k; ids[col + i + 1] = id; }
        }
      }
      return clear;
    },
    along(angle, r) { const d = ray(a, angle); speed(v, at[0] + d[0] * r, at[1] + d[1] * r, at[2] + d[2] * r, d); return fast; },
  };
}
const solidRest = state => (state.D / Math.max(0.4, 1 - state.squeeze)) / 2;

/* Continuous wave: every speed along one line, and the fastest each way. */
const WET = { [K.BLOOD]: 1, [K.SMOKE]: 1 };
function beam(skin, a, v, angle, depth) {
  const d = ray(a, angle), o = { toward: 0, away: 0 }; if (stopped(skin, a, d, angle)) return o;
  for (let r = CHEST; r < depth; r += 0.12) {
    let air = 0;
    for (let i = -1; i <= 1; i++) {                                // a beam is some millimetres thick, and wider the deeper it goes
      const f = i * 0.022 * r, x = a.at[0] + d[0] * r + a.side[0] * f, y = a.at[1] + d[1] * r + a.side[1] * f, z = a.at[2] + d[2] * r + a.side[2] * f, k = tissue(v, x, y, z);
      if (k === K.LUNG) { if (!i) air = 1; continue; }
      if (!WET[k] && k !== K.VALVE && k !== K.CALC) continue; const s = speed(v, x, y, z, d); if (fast.soft < 0.3) continue;
      if (s > o.toward) o.toward = s; else if (-s > o.away) o.away = -s;
    }
    if (air) break;
  }
  return o;
}

/* ── the views to find ── */
const level = (s, u) => place(0.3 + s * 8.4, u || 0), LAT = round(30), ACROSS = add(place(0, MV), add(BASE, TRI, 4.1), -1);      // from the middle of the tricuspid ring to the middle of the mitral
const TARGETS = {
  plax: { x: 2.6, y: 50.5, aim: place(1.3, 0.2), index: [-AX[0], -AX[1], -AX[2]] },
  'psax-av': { x: 2.6, y: 50.6, aim: add(add(BASE, UP, AV), AR[0], 0.6), flat: 1 },
  'psax-mv': { x: 2.8, y: 50.3, aim: level(0.13), flat: 1 },
  'psax-pm': { x: 3.2, y: 46.6, aim: level(0.50), flat: 1 },
  a4c: { x: 11.1, y: 40.0, aim: place(0, MV), index: ACROSS },
  a5c: { x: 11.1, y: 40.0, aim: place(0.1, 1.8), index: LAT },
  a2c: { x: 11.1, y: 40.0, aim: place(0, MV), index: round(90) },
  a3c: { x: 11.1, y: 40.0, aim: place(1.2, 0.2), index: UP },
  subcostal: { x: 0.4, y: 38.4, aim: place(2.2, 0.4, 0.8), index: [0.93, -0.05, 0.36] },
  ivc: { x: -0.7, y: 38.3, aim: [-1.9, 42.0, 5.0], index: [0, 1, 0] },
};
function target(skin, id) {
  const t = TARGETS[id]; if (!t) return null;
  const at = [t.x, t.y, skin.z(t.x, t.y)], beam = unit(add(t.aim, at, -1));
  let index = t.flat ? cross(AX, beam) : t.index; if (t.flat && dot(index, LAT) < 0) index = [-index[0], -index[1], -index[2]];
  const pose = B.hold(skin, t.x, t.y, beam, index), a = B.aim(skin, pose);
  return { id, x: t.x, y: t.y, aim: t.aim, pose, beam: a.beam, index: a.index, side: a.side };
}
const windowOf = (x, y) => y < 40.4 && Math.abs(x) < 4.5 ? 'subcostal' : x > 7.5 && y < 45 ? 'apical' : x > 0.8 && x < 7 && y > 44 && y < 54.5 ? 'parasternal' : '';
/* Near is judged by the slice, not by the place: the same plane through the same part of the heart is the same view. */
function match(skin, a, t) {
  const angle = (p, q) => Math.acos(clamp(dot(p, q), -1, 1)) / DEG, turn = angle(a.side, t.side), r = add(t.aim, a.at, -1), off = Math.abs(dot(r, a.side)), lean = Math.abs(Math.atan2(dot(r, a.index), dot(r, a.beam))) / DEG;
  const from = Math.hypot(a.at[0] - t.x, a.at[1] - t.y), here = windowOf(a.at[0], a.at[1]) === windowOf(t.x, t.y);
  const lost = [-0.3, 0, 0.3].filter(k => stopped(skin, a, ray(a, k), k)).length;
  const score = Math.round(100 * Math.exp(-sq(turn / 26) - sq(off / 1.7) - sq(Math.max(0, lean - 6) / 28) - sq(Math.max(0, from - 0.8) / 4)) * (1 - lost * 0.22) * (here ? 1 : 0.3));
  return { score, turn, lean, off, from, window: here, lost };
}

root.EchoVolume = { solid, tissue, speed, slice, beam, TARGETS, target, match, windowOf, marks: s => MARKS(solid(s)), stopped, ray, frame: { BASE, AX, UP, OVER, SEPT, TRI, place, round, profile }, part: () => part };
})(typeof window !== 'undefined' ? window : module.exports);
