/* ═════════════════════════════════════════════
   echovolume.js — the heart of Echo Studio's probe trainer: a beating heart in three dimensions, inside a chest, and the
   slice of it that lies under the probe.

   The views of src/core/echoheart.js are ten drawings. A probe held anywhere else has no drawing, so the trainer cuts this
   heart instead: every sample of every beam is a point in the chest, and is asked what tissue it is in. Slide, turn or tilt
   the probe and the picture is what lies in that plane; between two standard views it is the oblique cut a learner gets.

   THE SAME HEART. Its sizes, wall thicknesses, valve openings and speeds are state()'s in echoheart.js, so its beat is the
   circulation engine's and each diagnosis changes it as it changes the drawings. The shapes are simplified teaching ones:
   no coronary arteries, appendages or chordae, and one body build. They have had no clinical review.

     WINDOWS                   'Parasternal', 'Apical', 'Subcostal': where each is on the mannequin, in per cent of its picture
     skin(x, y)                the point of the skin there, in cm of the chest's own axes: to the patient's left, head, front
     project(p)                the place on the mannequin's picture over a point of the chest, [x, y]
     probe(site, x, y, turn, tilt)   the probe held there: { at, beam, right, normal }, unit vectors in those axes. turn is
                               the table's angle in degrees, tilt the trainer's -100 to 100
     pose(heart, probe)        what src/core/echoscan.js scans: { fill, speed, tissue, labels, marks, depth, chest, angle }
                                 fill(kind, first, last, n)   the tissue of each sample of those beams
                                 speed(x, y)    { v, rough }: blood's speed along the beam there, m/s, toward it above nought
                                 angle(mark)    how far the beam to that mark is off the blood through it, in degrees
     outline(heart)            the heart seen through the chest, for the mannequin: [name, points] of each chamber
     fan(probe, depth)         the sector seen on the mannequin, as points

   Heart axes, in cm: s from the septum to the lateral wall, q to the anterior wall, w from the mitral ring to the apex.
   Pure: no DOM, no clock. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const H = root.EchoHeart || require('./echoheart.js').EchoHeart, K = H.TISSUE, { mix, clamp, smooth } = H;
const DEG = Math.PI / 180, HALF = 43 * DEG;                 // half the sector, as echoscan.js draws it

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const less = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const across = (a, n) => unit(add(a, n, -dot(a, n)));       // the part of a that is square to n

/* ── the chest ── the mannequin's picture is 100 by 100; its middle is the breastbone. */
const WINDOWS = { Parasternal: [57, 37], Apical: [71, 52], Subcostal: [50, 74] };
const CMX = 0.60, CMY = 0.46, DEEP = 12, WIDE = 23, WAIST = 52, BELOW = 0.30;   // cm to one per cent; less of it up the belly, which slopes away from the picture
const skin = (x, y) => { const X = (x - 50) * CMX, Y = y < WAIST ? (37 - y) * CMY : (37 - WAIST) * CMY - (y - WAIST) * BELOW; return [X, Y, DEEP * Math.sqrt(Math.max(0.05, 1 - X * X / (WIDE * WIDE)))]; };
const project = p => { const low = (37 - WAIST) * CMY; return [50 + p[0] / CMX, p[1] > low ? 37 - p[1] / CMY : WAIST - (p[1] - low) / BELOW]; };

/* ── where the heart lies ── worked out from the windows: the apex under the apical one, the long axis square to a beam from
   the parasternal one, 7.8 cm under it. */
const PARA = skin.apply(null, WINDOWS.Parasternal), APEX = skin.apply(null, WINDOWS.Apical), SUB = skin.apply(null, WINDOWS.Subcostal);
const UNDER = 7.8, TO_RING = 10.8;                            // cm: the parasternal window to the axis; the apical one to the mitral ring
const U = (() => { const d = less(APEX, PARA), n = Math.hypot(d[0], d[1], d[2]), e = unit(d), back = across([0, 0, -1], e), k = UNDER / n; return unit(add([e[0] * Math.sqrt(1 - k * k), e[1] * Math.sqrt(1 - k * k), e[2] * Math.sqrt(1 - k * k)], back, -k)); })();
const RING = add(APEX, U, -TO_RING);
const FOOT = dot(less(PARA, RING), U), FRONT = unit(less(PARA, add(RING, U, FOOT)));   // from the axis toward the parasternal window
/* The long-axis plane is the apical three-chamber's, 120 degrees round from the four-chamber's. */
const SIDE = cross(FRONT, U), TURN = 120 * DEG;
const Sx = add([FRONT[0] * Math.cos(TURN), FRONT[1] * Math.cos(TURN), FRONT[2] * Math.cos(TURN)], SIDE, Math.sin(TURN)), Qx = cross(U, Sx);
const toHeart = p => { const d = less(p, RING); return [dot(d, Sx), dot(d, Qx), dot(d, U)]; };
const toChest = h => add(add(add(RING, Sx, h[0]), Qx, h[1]), U, h[2]);
const turnOf = v => [dot(v, Sx), dot(v, Qx), dot(v, U)];

/* The vena cava, up through the liver to the right atrium. */
const CAVA = [[2.0, -3.2, 3.1], [1.7, -6.2, 2.7], [1.2, -17, 2.0]].map(toHeart), VEIN = [1.65, -7.0, 2.65];

/* ── how the probe is held ── each window's own starting beam, and the picture's right, for the first of its planes. */
const round = (a, b, k) => add([a[0] * Math.cos(k), a[1] * Math.cos(k), a[2] * Math.cos(k)], b, Math.sin(k));   // from a toward b by k, both square
function probe(site, x, y, turn, tilt) {
  const home = site === 'Apical' ? APEX : site === 'Subcostal' ? SUB : PARA, at = skin(x, y), k = clamp(tilt, -100, 100) / 100; let beam, right;
  if (site === 'Parasternal') {
    beam = unit(less(toChest([0, 0, 1.2]), home)); const long = across([-U[0], -U[1], -U[2]], beam), short = cross(long, beam), a = turn * DEG;
    right = round(long, short[0] < 0 ? [-short[0], -short[1], -short[2]] : short, a);
  } else if (site === 'Apical') {
    const a = turn * DEG, c = 1 - smooth(turn / 60);       // the four-chamber plane passes behind the aorta; the other two through the long axis
    beam = unit(less(toChest([-1.0 * c, -1.0 * c, 0]), home)); const four = across(Sx, beam), up = across(Qx, beam); right = across(round(four, up, a), beam);
  } else {
    const a = clamp(turn / 90, 0, 1), s = smooth(a), look = unit(less(toChest([-1.6, -0.2, 0.8]), home)), vein = unit(less(VEIN, home));
    beam = unit(add([look[0] * (1 - s), look[1] * (1 - s), look[2] * (1 - s)], vein, s));
    right = across(round(across(toDir([2.2, 0.2, 2.6]), beam), across([0, 1, 0], beam), a * 90 * DEG), beam);
  }
  let normal = cross(right, beam);
  /* Tilt swings the plane about the picture's own width: for a short axis along the heart, from the apex toward the front. */
  const toward = site === 'Parasternal' ? [-U[0], -U[1], -U[2]] : site === 'Apical' ? Qx : [0, 0, 1];
  const side = dot(normal, toward) < 0 ? -1 : 1, by = (site === 'Parasternal' ? 23 : 14) * DEG * k * side;
  beam = round(beam, normal, by); normal = cross(right, beam);
  return { site, at, beam, right, normal };
}
function toDir(h) { return add(add([Sx[0] * h[0], Sx[1] * h[0], Sx[2] * h[0]], Qx, h[1]), U, h[2]); }

/* ── the parts ── */
/* How far outside an ellipsoid a point is, near enough for a wall's thickness. */
function shell(s, q, w, e) {
  const a = (s - e[0]) / e[3], b = (q - e[1]) / e[4], c = (w - e[2]) / e[5], k = Math.sqrt(a * a + b * b + c * c); if (k > 2.6) return 9; if (k < 1e-6) return -Math.min(e[3], e[4], e[5]);
  const g = Math.sqrt(a * a / (e[3] * e[3]) + b * b / (e[4] * e[4]) + c * c / (e[5] * e[5])); return k * (k - 1) / g;
}
/* The nearest place on a tube: { d, i, r }, how far its middle is, how far along it (whole points and parts), its half-width. */
const near = { d: 0, i: 0, r: 0 };
function tube(s, q, w, T) {
  let best = 1e9, bi = 0;
  for (let i = 0; i < T.length - 1; i++) {
    const a = T[i], b = T[i + 1], x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], k = clamp(((s - a[0]) * x + (q - a[1]) * y + (w - a[2]) * z) / (x * x + y * y + z * z), 0, 1);
    const p = s - a[0] - x * k, m = q - a[1] - y * k, n = w - a[2] - z * k, d = p * p + m * m + n * n; if (d < best) { best = d; bi = i + k; }
  }
  const i = Math.min(T.length - 2, bi | 0); near.d = Math.sqrt(best); near.i = bi; near.r = mix(T[i][3], T[i + 1][3], bi - i); return near;
}
const seg = (x, z, ax, az, bx, bz) => { const ex = bx - ax, ez = bz - az, k = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1), 0, 1); return size(x - ax - ex * k, z - az - ez * k); };
const shape = s => s < 0.36 ? 1 - 0.20 * Math.pow(Math.max(0, 0.36 - s) / 0.36, 1.8) : Math.sqrt(Math.max(0, 1 - Math.pow((s - 0.36) / 0.64, 2.35)));

const PROFILE = Float32Array.from({ length: 513 }, (_, i) => shape(i / 512)), APEXED = PROFILE.map(x => Math.pow(x, 0.92));
const profile = k => { const x = clamp(k, 0, 1) * 512, i = Math.min(511, x | 0); return PROFILE[i] + (PROFILE[i + 1] - PROFILE[i]) * (x - i); };
const outer = k => { const x = clamp(k, 0, 1) * 512, i = Math.min(511, x | 0); return APEXED[i] + (APEXED[i + 1] - APEXED[i]) * (x - i); };
const size = (a, b) => Math.sqrt(a * a + b * b);
const MV = [0.45, -0.60], EM = [-0.62, 0.785];              // the mitral ring's middle; from its back leaflet's hinge to its front one's

function build(p) {
  const r = p.D / 2, L = p.L, epi = r + p.tS, half = Math.max(1.5, p.la / 2), hr = Math.max(1.6, p.ra / 2), asc = p.asc / 2, up = p.lift * 0.3, w = Math.max(1.5, p.rvD * 0.74);
  const rvC = [-(epi + w * 0.30), 1.2, L * (0.27 + 0.07 * p.rvBig), w, 3.3 + 0.5 * p.rvBig, L * (0.50 + 0.10 * p.rvBig)];
  const tvW = -(epi + w * 0.30), atr = 0.26;
  const B = { p, r, L, epi, apexT: Math.min(1, p.tP * 0.85), rv: rvC,
    la: [0.55, -1.0, -half * 1.10, half * 1.10, half * 1.02, half * 1.24], ra: [-1.72 - hr * 1.0, -0.9, -hr * 1.05 - 0.2, hr * 1.12, hr * 1.12, hr * 1.18], atr,
    /* Out through the aortic valve, which is at point 1, to the ascending aorta. */
    root: [[-0.75, 0.95, 1.5, 1.05], [-0.95, 1.35 + up, -0.25, 1.12], [-1.10, 1.75 + up, -1.5, Math.max(1.6, asc)], [-1.35, 2.5 + up, -3.0, asc], [-1.6, 4.2 + up, -5.0, asc], [-1.7, 6.6, -6.6, asc]],
    /* The outflow of the right ventricle, over the front of the aorta to the pulmonary valve at point 2, and the trunk behind it. */
    pa: [[-3.6, 3.6, 2.0, 1.5], [-2.0, 4.55 + up, -0.4, 1.35], [0.3, 4.55 + up, -1.5, 1.08], [2.35, 2.9, -2.2, 1.15], [2.9, 0.9, -3.6, 1.15]],
    tv: [tvW + 0.15, -0.35], tr: Math.min(1.9, w * 0.72),
    ivc: CAVA.map((c, i) => [c[0], c[1], c[2], p.ivcD * (1 - p.ivcC * p.insp) / 2 + (i ? 0 : 0.25)]),
    gap: Math.max(0, p.mva) * 4 / (Math.PI * 2.8), hole: Math.max(p.avGap / 2, Math.sqrt(Math.max(0, p.ava) / Math.PI)) };
  B.near = { root: ball(B.root, 1.1), pa: ball(B.pa, 1.1), ivc: ball(B.ivc, 1.1), all: ball([[0, 0, L * 0.5, L * 0.5 + 3], [B.la[0], B.la[1], B.la[2], hr + half + 2], B.rv.slice(0, 3).concat(B.rv[5]), [B.root[4][0], B.root[4][1], B.root[4][2], 2]], p.eff + 1.5) }; return B;
}
/* A ball round a tube and what lines it, so that a place far from it is not measured against it: [s, q, w, radius squared]. */
function ball(T, more) { const c = [0, 1, 2].map(k => (Math.min.apply(null, T.map(t => t[k])) + Math.max.apply(null, T.map(t => t[k]))) / 2), R = Math.max.apply(null, T.map(t => Math.hypot(t[0] - c[0], t[1] - c[1], t[2] - c[2]) + t[3])) + more; return [c[0], c[1], c[2], R * R]; }
const inBall = (s, q, w, b) => { const x = s - b[0], y = q - b[1], z = w - b[2]; return x * x + y * y + z * z < b[3]; };

/* A valve of two leaflets on a round ring, in its own cross-section: x from the back hinge to the front one, c along the line
   where they meet, z into the ventricle. Its opening is an ellipse `gap` wide, so the hole has the area the engine gave it. */
function leaflets(x, c, z, R, gap, open, wide, o) {
  if (z > 3 || z < -1.3 || Math.abs(c) >= R) return 9;
  const span = Math.sqrt(1 - c * c / (R * R)), ring = R * span, part = gap / 2 * Math.sqrt(Math.max(0, 1 - c * c / (1.4 * 1.4))), mid = o.meet * span;
  const deep = mix(o.shut, o.open, open) * (0.45 + 0.55 * span), front = mid + part + o.sam * (R * 0.55 - mid), back = mid - part;
  const belly = o.belly * span, fz = deep * 0.55 + o.dome * open * 0.5, d1 = Math.min(seg(x, z, ring, 0, mix(ring, front, 0.5) + 0.12 * open, fz + belly), seg(x, z, mix(ring, front, 0.5) + 0.12 * open, fz + belly, front, deep));
  const dz = deep * (1 - 0.35 * open), d2 = Math.min(seg(x, z, -ring, 0, mix(-ring, back, 0.5) - 0.08 * open, dz * 0.55 + belly), seg(x, z, mix(-ring, back, 0.5) - 0.08 * open, dz * 0.55 + belly, back, dz));
  return Math.min(d1, d2) - wide;
}

/* What is at a place in the heart's axes, or -1 for outside it. `where` is left saying which chamber it was. */
let where = '';
function part(B, s, q, w0) {
  const p = B.p, w = w0 - p.pull; where = ''; const cava = inBall(s, q, w0, B.near.ivc); if (!cava && !inBall(s, q, w, B.near.all)) return -1;
  /* The left heart's two valves and the root, which lie across the others. */
  if (w < 2.6 && inBall(s, q, w, B.near.root)) {
    const t = tube(s, q, w, B.root), d = t.d, i = t.i, R = t.r;
    if (i > 0.02 && d < R + 0.17) {
      if (i > 0.9 && i < 2.2 && d < R) {
        const z = (i - 1) * 1.35, o = Math.min(R * 0.9, B.hole), wide = smooth(o / 0.5), tip = mix(0.42, 1.05, wide), th = 0.07 + p.avT * 0.13, sag = mix(-0.12, 0.05, wide), line = Math.min(seg(d, z, R, 0, (R + o) / 2, tip * 0.45 + sag), seg(d, z, (R + o) / 2, tip * 0.45 + sag, o, tip));
        if (line < th) return p.avT > 0.5 ? K.CALC : K.VALVE;
        if (o < 0.12 && z > 0.36 && z < 1.15) { const a = Math.atan2(q - (1.6 + p.lift * 0.3), s + 1.05), n = p.bic > 0.5 ? 2 : 3, u = Math.abs(((a * n / (2 * Math.PI)) % 1 + 1.5) % 1 - 0.5) * 2 * Math.PI / n * d; if (u < 0.07 + p.avT * 0.08) return p.avT > 0.5 ? K.CALC : K.VALVE; }
      }
      if (d < R) { where = i > 1 ? 'Ao' : 'LV'; return K.BLOOD; }
      if (i > 0.95) return K.VALVE;
    }
  }
  const dx = s - MV[0], dy = q - MV[1], x = dx * EM[0] + dy * EM[1], c = dx * EM[1] - dy * EM[0];
  if (w > -1.4 && w < 3 && dx * dx + dy * dy < 4) {
    const open = clamp(p.mv, 0, 1), o = { meet: -0.25, shut: 0.75 + p.teth * 0.9 - p.prol * 1.25, open: mix(2.0, 1.55, p.dome), belly: -p.prol * 0.45 * (1 - open), dome: p.dome, sam: p.sam };
    if (leaflets(x, c, w, 1.62, B.gap, open, 0.10 + p.mvT * 0.08, o) < 0) return p.mvT > 0.6 ? K.CALC : K.VALVE;
  }
  const rho = size(s, q), sept = rho > 1e-6 ? -s / rho : 0, front = rho > 1e-6 ? q / rho : 0;
  if (w > -0.35 && w < B.L + B.apexT && rho < B.epi + 1.4) {
    const k = clamp(w / B.L, 0, 1), f = profile(k) * (1 + p.spare * p.squeeze * 0.57 * (0.55 - k)); let ri = B.r * f;
    if (sept > 0) { ri -= p.sept * sept * f; if (p.flat > 0) { const chord = B.r * f * mix(1, 0.42, p.flat) / Math.max(0.05, sept); if (chord < ri) ri = mix(ri, chord, 0.85); } }
    if (w >= 0 && w < B.L && rho < ri) {
      where = 'LV';
      const ca = size(s - ri * 0.62, q - ri * 0.30), cb = size(s + ri * 0.10, q + ri * 0.70);
      if (k > 0.42 && k < 0.74 && Math.min(ca, cb) < 0.52 * Math.min(1, (k - 0.38) / 0.1)) return K.MUSCLE;
      return K.BLOOD;
    }
    /* Across the ring, the blood of an open valve. */
    if (w < 0.05 && size(dx, dy) < 1.55) { where = 'LA'; return K.SMOKE; }
    const kk = clamp(w / (B.L + B.apexT), 0, 1), wall = mix(p.tP, p.tS, smooth((sept + 0.35) / 0.9)) * (1 + p.bulge * 0.35 * Math.exp(-Math.pow((k - 0.30) / 0.22, 2)) * Math.max(0, sept * 0.8 + front * 0.4));
    if (rho < (w < B.L ? ri : 0) + wall && rho < (B.epi + 0.8) * outer(kk) + 0.05) { if (w > 0 || size(dx, dy) > 1.55) return K.MUSCLE; }
  }
  /* The right heart. */
  if (inBall(s, q, w, B.near.pa)) { const t = tube(s, q, w, B.pa), d = t.d, i = t.i;
    if (d < t.r) {
      const z = (i - 2) * 1.5, o = t.r * 0.9 * clamp(p.pv, 0, 1);
      if (z > -0.05 && z < 1.2 && seg(d, z, t.r, 0, o, 0.8) < 0.07) return K.VALVE;
      where = i > 2 ? 'PA' : 'RV'; return K.BLOOD;
    }
    if (i > 1.6 && d < t.r + 0.16) return K.VALVE; if (i <= 1.6 && i > 0.02 && d < t.r + 0.35 && q > 0) return K.MUSCLE; }
  const tx = s - B.tv[0], ty = q - B.tv[1], fall = p.tapse * 0.45, tz = w - fall + 0.35;
  if (tz > -0.6 && tz < 2.2 && size(tx, ty) < B.tr + 0.1) {
    if (leaflets(-tx, ty, tz, B.tr, 2.1 * clamp(p.tv, 0, 1), clamp(p.tv, 0, 1), 0.09, TRIC) < 0) return K.VALVE;
  }
  const cave = p.rvIn * 1.0, rv = shell(s - (s < B.rv[0] ? cave * smooth((B.rv[0] - s) / 1.5) : 0), q, w, B.rv);
  if (tz > 0 && rv < 0) { where = 'RV'; const band = size(w - B.L * 0.50, q + 0.2 + (s - B.rv[0]) * 0.2); return band < 0.17 ? K.MUSCLE : K.BLOOD; }
  if (tz <= 0 && tz > -0.8 && size(tx, ty) < B.tr) { where = 'RA'; return K.BLOOD; }
  if (tz > -0.45 && rv < 0.42) return K.MUSCLE;
  /* The atria, and the septum between them. */
  const la = shell(s, q, w, B.la), wide = 0.09 + p.ias / 2, off = s + 1.72, ra = shell(s - (s < B.ra[0] ? p.raIn * 1.3 * smooth((B.ra[0] - s) / 1.2) : 0), q, w, B.ra);
  if (Math.abs(off) < wide && (la < 0.35 || ra < 0.2)) return K.VALVE;
  if (la < 0 && off > 0) { where = 'LA'; return K.SMOKE; }
  if (ra < 0 && off < 0) { where = 'RA'; return K.BLOOD; }
  if (cava) { const t = tube(s, q, w0, B.ivc); if (t.d < t.r) { where = 'IVC'; return K.BLOOD; } if (t.d < t.r + 0.13) return K.VALVE; }
  if (la < B.atr || ra < B.atr) return K.MUSCLE;
  /* The sac round it all. */
  const lv = Math.max(rho - (B.epi) * outer(w / (B.L + B.apexT)), w - B.L - B.apexT, -w - 0.5), out = Math.min(lv, w > -0.8 ? rv - 0.42 : 9, la - B.atr + p.eff * 0.7, ra - B.atr, inBall(s, q, w, B.near.root) ? tube(s, q, w, B.root).d - near.r - 0.2 : 9, inBall(s, q, w, B.near.pa) ? tube(s, q, w, B.pa).d - near.r - 0.3 : 9);
  const eff = Math.max(0.10, p.eff);
  if (out < eff) return p.eff > 0.12 ? K.FLUID : K.FAT; if (out < eff + 0.15 + p.peri * 0.32) return K.PERI; if (out < eff + 0.75) return K.FAT;
  return -1;
}
const TRIC = { meet: 0.15, shut: 0.5, open: 1.7, belly: 0, dome: 0, sam: 0 };

/* What is round the heart, in the chest's axes: the wall of it, the liver under the diaphragm, and lung. */
function outside(X, Y, Z, depth) {
  if (depth < 1.5) return K.CHEST;
  const under = -7.6 - 0.03 * (X - 1) * (X - 1) - 0.10 * Math.max(0, 6 - Z);
  if (Y < under && X < 10) return Y > under - 0.22 ? K.PERI : K.LIVER;
  if (Y < under + 2.6 && X > -4 && X < 12 || Y < -2.5 && X > -3 && X < 4) return K.FAT;      // where the sac rests on the diaphragm
  return K.LUNG;
}

/* ── the blood ── a stream is a line with a half-width at each of its points, fast where it is narrow, as echoscan.js has it. */
function streams(B) {
  const p = B.p, out = [], hole = [MV[0] - EM[0] * 0.25, MV[1] - EM[1] * 0.25, 1.2 + p.pull], g = B.gap / 2, la = B.la, mid = [B.la[0], B.la[1], B.la[2]], put = (line, w, v, jet, at, leak) => out.push({ line, w, v, jet, at, leak });
  const deep = k => [0, 0, B.L * k + p.pull];
  if (p.umv > 0.1) put([mid, [MV[0], MV[1], p.pull - 0.3], hole, deep(0.48), deep(0.82)], [la[3] * 1.05, 1.6, Math.max(0.32, g), 1.75, 1.45], p.umv, smooth((p.umv - 1.6) / 0.6), 2);
  if (p.umv < -0.2) { const far = p.prol > 0.4 ? [[MV[0] - EM[0] * 1.3, MV[1] - EM[1] * 1.3, -1.2], [MV[0] - EM[0] * 1.5, MV[1] - EM[1] * 1.5, la[2] * 1.4]] : [[MV[0], MV[1], -1.3], [la[0], la[1], la[2] * 1.45]]; put([hole, far[0], far[1]], [0.24, 0.6, 0.95], -p.umv, 1, 0, 1); }
  const uo = p.ulvot, T = B.root, on = (t, f) => [t[0], t[1], t[2] + (f || 0)];
  if (uo > 0.1) put([deep(0.55), on(T[0], p.pull), on(T[1], p.pull), on(T[2], p.pull * 0.6), T[3], T[4]], [1.3, mix(1.0, 0.45, p.sam), Math.max(0.3, Math.min(1.05, B.hole)), 1.15, 1.2, 1.2], uo, smooth((uo - 2) / 0.8), p.sam > 0.1 ? 1 : 2);
  if (p.uav < -0.2) put([on(T[1], p.pull), on(T[0], p.pull + 0.5), deep(0.5)], [0.26, 0.6, 1.0], -p.uav, 1, 0, 1);
  const tv = [B.tv[0], B.tv[1], 0.5], ra = [B.ra[0], B.ra[1], B.ra[2]];
  if (p.utv > 0.08) put([ra, [B.tv[0], B.tv[1], -0.4], tv, [B.rv[0], 0.3, B.L * 0.5]], [1.3, 1.2, 1.0, 0.9], p.utv, 0, 2);
  if (p.utr > 0.5) put([tv, [B.tv[0] + 0.2, B.tv[1], -1.2], ra], [0.2, 0.5, 0.7], p.utr, 1, 0, 1);
  const P = B.pa; if (p.upv > 0.1) put(P.map(t => [t[0], t[1], t[2]]), [1.2, 1.1, 0.95, 1.0, 1.0], p.upv, smooth((p.upv - 1.6) / 0.6), 2);
  if (p.upv < -0.2) put([P[2], P[1], P[0]], [0.28, 0.6, 0.8], -p.upv, 1, 0, 1);
  if (Math.abs(p.hv) > 0.06) { const a = B.ivc.map(t => [t[0], t[1], t[2]]), w = [0.75, 0.7, 0.7]; if (p.hv > 0) a.reverse(); put(a, w, Math.abs(p.hv), 0, 1); }
  out.forEach(f => { const n = f.w[f.at], last = f.line.length - 1; f.speed = f.w.map((x, i) => f.v * mix(Math.min(1, n * n / (x * x)), i > f.at ? 1 - 0.45 * (i - f.at) / last : Math.min(1, n * n / (x * x)), f.jet)); });
  return out;
}

const NAMES = [['LV', B => [0, 0, B.L * 0.45 + B.p.pull]], ['LA', B => [B.la[0], B.la[1], B.la[2]]], ['RV', B => [B.rv[0] - 0.4, B.rv[1], B.rv[2]]], ['RV', () => [-3.0, 4.2, 1.2]], ['RA', B => [B.ra[0], B.ra[1], B.ra[2]]],
  ['Ao', B => B.root[3]], ['Ao', B => B.root[2]], ['PA', B => B.pa[3]], ['IVC', () => toHeart(VEIN)]];

function pose(heart, P) {
  const B = build(heart), O = turnOf(less(P.at, RING)), b = turnOf(P.beam), r = turnOf(P.right), n = turnOf(P.normal), depth = P.site === 'Subcostal' ? 19 : P.site === 'Apical' ? 17 + Math.round(heart.deep) : 14;
  const at = (x, y) => [O[0] + r[0] * x + b[0] * y, O[1] + r[1] * x + b[1] * y, O[2] + r[2] * x + b[2] * y];
  const flat = h => { const d = [h[0] - O[0], h[1] - O[1], h[2] - O[2]]; return [dot(d, r), dot(d, b), dot(d, n)]; };
  function tissue(x, y) {
    const far = Math.sqrt(x * x + y * y); if (far > 1.2) { const k = part(B, O[0] + r[0] * x + b[0] * y, O[1] + r[1] * x + b[1] * y, O[2] + r[2] * x + b[2] * y); if (k >= 0) return k; }
    where = ''; return outside(P.at[0] + P.right[0] * x + P.beam[0] * y, P.at[1] + P.right[1] * x + P.beam[1] * y, P.at[2] + P.right[2] * x + P.beam[2] * y, far);
  }
  let flow = null; const run = () => flow || (flow = streams(B));
  const out = { v: 0, rough: 0 };
  function speed(x, y) {
    const h = at(x, y), d = Math.hypot(x, y) || 1, bx = (r[0] * x + b[0] * y) / d, by = (r[1] * x + b[1] * y) / d, bz = (r[2] * x + b[2] * y) / d; out.v = 0; out.rough = 0;
    for (const f of run()) {
      const l = f.line;
      for (let i = 0; i < l.length - 1; i++) {
        const a = l[i], c = l[i + 1], ex = c[0] - a[0], ey = c[1] - a[1], ez = c[2] - a[2], len = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1, k = clamp(((h[0] - a[0]) * ex + (h[1] - a[1]) * ey + (h[2] - a[2]) * ez) / (len * len), 0, 1);
        const m = Math.hypot(h[0] - a[0] - ex * k, h[1] - a[1] - ey * k, h[2] - a[2] - ez * k) / mix(f.w[i], f.w[i + 1], k); if (m >= 1) continue;
        const v = -(ex * bx + ey * by + ez * bz) / len * mix(f.speed[i], f.speed[i + 1], k) * (1 - m * m * 0.75); if (Math.abs(v) > Math.abs(out.v)) { out.v = v; out.rough = i + k > f.at - 0.5 ? f.jet : 0; }
      }
      if (f.leak) {                                         // the blood closing in on a leak, on the side it comes from
        const a = l[0], ax = a[0] - h[0], ay = a[1] - h[1], az = a[2] - h[2], m = Math.hypot(ax, ay, az), way = ax * (l[1][0] - a[0]) + ay * (l[1][1] - a[1]) + az * (l[1][2] - a[2]);
        if (m > 0.05 && m < 1.4 && way > 0) { const v = -(ax * bx + ay * by + az * bz) / m * Math.min(2.4, f.v * 0.45 / (2 * Math.PI * m * m)); if (Math.abs(v) > Math.abs(out.v)) { out.v = v; out.rough = 0; } }
      }
    }
    return out;
  }
  /* Every second sample along a beam is asked, and its neighbour takes its answer: 1 mm at the deepest. Past lung there is only lung. */
  function fill(kind, first, last, ns, nb, D) {
    for (let u = first; u <= last; u++) {
      const th = (u / (nb - 1) * 2 - 1) * HALF, sx = Math.sin(th), sy = Math.cos(th), col = u * ns; let air = 0;
      for (let v = 0; v < ns; v += 2) {
        const y = (v + 0.5) / (ns - 1) * D, k = air > 3 ? K.LUNG : tissue(sx * y, sy * y); air = k === K.LUNG ? air + 1 : 0;
        kind[col + v] = k; if (v + 1 < ns) kind[col + v + 1] = k;
      }
    }
  }
  /* A chamber is named where the plane passes nearest its middle, if it is in that chamber there. */
  const labels = []; NAMES.forEach(([name, f]) => { if (labels.some(l => l[0] === name)) return; const c = flat(f(B)); if (c[1] < 1 || Math.abs(c[2]) > 2.6 || Math.abs(Math.atan2(c[0], c[1])) > HALF) return; tissue(c[0], c[1]); if (where === name) labels.push([name, c[0], c[1]]); });
  const spot = { mv: [MV[0], MV[1], 1.0 + heart.pull], av: [B.root[1][0], B.root[1][1], B.root[1][2]], outflow: [B.root[0][0], B.root[0][1], 0.9], lvot: [B.root[0][0], B.root[0][1], 0.9], tv: [B.tv[0], B.tv[1], 0.3], annulus: [-1.35, -0.9, 0.1 + heart.pull], pa: B.pa[2], hv: CAVA[1] }, marks = {}, off = {};
  for (const m in spot) { const c = flat(spot[m]); marks[m] = [c[0], c[1], 1.2]; off[m] = Math.abs(c[2]); }
  const WAY = { mv: [MV[0] * -1, MV[1] * -1, 4], av: less(B.root[2], B.root[0]), outflow: less(B.root[1], [0, 0, 4]), lvot: less(B.root[2], B.root[0]), tv: [0.3, 0.3, 3], annulus: [0, 0, 1], pa: less(B.pa[3], B.pa[1]), hv: less(B.ivc[1], B.ivc[2]) };
  function angle(m) { const g = marks[m]; if (!g) return 0; const d = Math.hypot(g[0], g[1]) || 1, e = unit(WAY[m]), c = [0, 1, 2].reduce((t, i) => t + (r[i] * g[0] + b[i] * g[1]) / d * e[i], 0); return Math.acos(Math.min(1, Math.abs(c))) / DEG; }
  return { fill, speed, tissue, angle, off, labels, marks, shapes: [], flow: [], ghost: [], depth, chest: 1.5, spark: heart.spark, smoke: heart.smoke, spare: heart.spare,
    named: (x, y) => { tissue(x, y); return where; } };
}

/* ── on the mannequin ── */
function hull(P) {
  const s = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = L => { const o = []; for (const p of L) { while (o.length > 1 && (o[o.length - 1][0] - o[o.length - 2][0]) * (p[1] - o[o.length - 2][1]) - (o[o.length - 1][1] - o[o.length - 2][1]) * (p[0] - o[o.length - 2][0]) <= 0) o.pop(); o.push(p); } o.pop(); return o; };
  return half(s).concat(half(s.slice().reverse()));
}
function outline(heart) {
  const B = build(heart), out = [], ball = (e, o) => { const P = []; for (let i = 0; i < 9; i++) for (let j = 0; j < 14; j++) { const a = i / 8 * Math.PI, c = j / 14 * 2 * Math.PI; P.push(project(toChest([e[0] + Math.sin(a) * Math.cos(c) * (e[3] + o), e[1] + Math.sin(a) * Math.sin(c) * (e[4] + o), e[2] + Math.cos(a) * (e[5] + o)]))); } return hull(P); };
  const pipe = T => hull([].concat(...T.map(t => [0, 1, 2, 3, 4, 5, 6, 7].map(j => project(add(toChest(t), j < 4 ? [1, 0, 0] : [0, 1, 0], (j % 2 ? 1 : -1) * t[3])))))); 
  out.push(['RA', ball(B.ra, B.atr)], ['Ao', pipe(B.root.slice(2))], ['PA', pipe(B.pa.slice(1, 4))], ['LA', ball(B.la, B.atr)], ['RV', ball(B.rv, 0.42)]);
  const P = []; for (let i = 0; i <= 12; i++) for (let j = 0; j < 14; j++) { const k = i / 12, a = j / 14 * 2 * Math.PI, R = B.epi * outer(k); P.push(project(toChest([Math.cos(a) * R, Math.sin(a) * R, k * (B.L + B.apexT) + heart.pull]))); }
  out.push(['LV', hull(P)]); return out;
}
function fan(P, depth) { const out = [project(P.at)]; for (let i = 0; i <= 10; i++) { const a = (i / 5 - 1) * HALF; out.push(project(add(add(P.at, P.right, Math.sin(a) * depth), P.beam, Math.cos(a) * depth))); } return out; }

root.EchoVolume = { WINDOWS, skin, project, probe, pose, outline, fan, toChest };
})(typeof window !== 'undefined' ? window : module.exports);
