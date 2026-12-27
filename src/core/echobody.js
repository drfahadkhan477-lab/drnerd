/* ═════════════════════════════════════════════
   echobody.js — the patient of Echo Studio's simulator: the skin a probe is put on, the ribs under it, and where a probe
   held some way on it looks.

   The skin is MakeHuman's base mesh (assets/echo/torso.bin, baked by tools/echo-torso.js), smoothed once as it is read.
   The ribs are drawn, not measured: bands across the front of the chest, the spaces between them the usual two
   centimetres, set so the third to fifth spaces fall where those windows are looked for.

     torso(bytes)            { pos, normal, index, z(x, y), out(x, y) }: the smoothed mesh for a picture of it, and the front
                             of the skin as a height and the direction out of it
     rib(x, y)               which rib is under the skin there (2 to 9; 1 the breastbone), or 0 for a space
     aim(skin, pose)         the probe's own axes: { at, beam, index, side }. beam is the middle of the fan, index the way its
                             mark points (the right of the picture), side out of the slice
         pose                { x, y, rotate, tilt, rock }: where on the front of the body, in cm; the index mark's bearing,
                             clockwise from the patient's head as someone facing them sees it; the slice leant over about
                             its own width; the beam leant along the slice. Degrees
     hold(skin, x, y, beam, index)   the pose at x, y that looks along beam with its mark toward index: aim(), backwards

   Centimetres: x to the patient's left, y to the head, z to the front. Pure: no DOM, no clock. ES2015; Safari 13.4 is
   the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const RAD = Math.PI / 180;
const add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const d = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / d, a[1] / d, a[2] / d]; };
const square = (a, n) => unit(add(a, n, -dot(a, n)));                   // a, with what of it lies along n taken out

/* One step of Catmull and Clark's: every face into four, every corner drawn toward its neighbours. An open edge keeps to
   its own line. */
function smooth(P, F) {
  const n = P.length / 3, m = F.length / 4, edges = new Map(), E = [], face = new Float32Array(m * 3);
  const link = (a, b, f) => { const key = a < b ? a * 65536 + b : b * 65536 + a; let e = edges.get(key); if (e === undefined) { e = E.length; edges.set(key, e); E.push({ a, b, f: [] }); } E[e].f.push(f); return e; };
  const quad = [];
  for (let f = 0; f < m; f++) {
    const c = [F[f * 4], F[f * 4 + 1], F[f * 4 + 2], F[f * 4 + 3]].filter((v, i, all) => all.indexOf(v) === i);
    for (let k = 0; k < 3; k++) face[f * 3 + k] = c.reduce((s, v) => s + P[v * 3 + k], 0) / c.length;
    quad.push({ c, e: c.map((v, i) => link(v, c[(i + 1) % c.length], f)) });
  }
  const out = new Float32Array((n + E.length + m) * 3), sum = new Float32Array(n * 3), mid = new Float32Array(n * 3), rim = new Float32Array(n * 3), cf = new Uint8Array(n), ce = new Uint8Array(n), cr = new Uint8Array(n);
  E.forEach((e, i) => { for (let k = 0; k < 3; k++) {
    const a = P[e.a * 3 + k], b = P[e.b * 3 + k], open = e.f.length < 2;
    out[(n + i) * 3 + k] = open ? (a + b) / 2 : (a + b + face[e.f[0] * 3 + k] + face[e.f[1] * 3 + k]) / 4;
    mid[e.a * 3 + k] += (a + b) / 2; mid[e.b * 3 + k] += (a + b) / 2;
    if (open) { rim[e.a * 3 + k] += b; rim[e.b * 3 + k] += a; }
  } ce[e.a]++; ce[e.b]++; if (e.f.length < 2) { cr[e.a]++; cr[e.b]++; } });
  quad.forEach((q, f) => q.c.forEach(v => { cf[v]++; for (let k = 0; k < 3; k++) sum[v * 3 + k] += face[f * 3 + k]; }));
  for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) {
    const p = P[v * 3 + k], q = cf[v] || 1;
    out[v * 3 + k] = cr[v] ? (cr[v] === 2 ? 0.75 * p + 0.125 * rim[v * 3 + k] : p) : (sum[v * 3 + k] / q + 2 * mid[v * 3 + k] / (ce[v] || 1) + (q - 3) * p) / q;
  }
  out.set(face, (n + E.length) * 3);
  const index = [];
  quad.forEach((q, f) => { const c = n + E.length + f, k = q.c.length; q.c.forEach((v, i) => { const a = n + q.e[i], b = n + q.e[(i + k - 1) % k]; index.push(v, a, c, v, c, b); }); });
  return { pos: out, index: Uint16Array.from(index) };
}

const X0 = -20, Y0 = 26, STEP = 0.4, GX = 101, GY = 111;               // the front of the skin, as a grid of heights
function torso(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (d.getUint32(0, true) !== 0x31544345) throw new Error('not an echo torso');
  const n = d.getUint32(4, true), m = d.getUint32(8, true), lo = [0, 1, 2].map(k => d.getFloat32(12 + k * 4, true)), hi = [0, 1, 2].map(k => d.getFloat32(24 + k * 4, true));
  const P = new Float32Array(n * 3), F = new Uint16Array(m * 4);
  for (let i = 0; i < n * 3; i++) P[i] = lo[i % 3] + (hi[i % 3] - lo[i % 3]) * d.getUint16(36 + i * 2, true) / 65535;
  for (let i = 0; i < m * 4; i++) F[i] = d.getUint16(36 + n * 6 + i * 2, true);
  const { pos, index } = smooth(P, F), normal = new Float32Array(pos.length), grid = new Float32Array(GX * GY).fill(-99);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]], v = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]], w = cross(u, v);
    [a, b, c].forEach(q => { normal[q] += w[0]; normal[q + 1] += w[1]; normal[q + 2] += w[2]; });
    if (w[2] <= 0) continue;                                              // it faces the back
    const at = (q, k) => k ? (pos[q + 1] - Y0) / STEP : (pos[q] - X0) / STEP, xs = [at(a, 0), at(b, 0), at(c, 0)], ys = [at(a, 1), at(b, 1), at(c, 1)];
    for (let y = Math.max(0, Math.ceil(Math.min.apply(null, ys))); y <= Math.min(GY - 1, Math.max.apply(null, ys)); y++) for (let x = Math.max(0, Math.ceil(Math.min.apply(null, xs))); x <= Math.min(GX - 1, Math.max.apply(null, xs)); x++) {
      const D = (xs[1] - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (ys[1] - ys[0]), s = ((x - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (y - ys[0])) / D, t = ((xs[1] - xs[0]) * (y - ys[0]) - (x - xs[0]) * (ys[1] - ys[0])) / D;
      if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
      grid[y * GX + x] = Math.max(grid[y * GX + x], pos[a + 2] + s * u[2] + t * v[2]);
    }
  }
  for (let i = 0; i < normal.length; i += 3) { const w = unit([normal[i], normal[i + 1], normal[i + 2]]); normal[i] = w[0]; normal[i + 1] = w[1]; normal[i + 2] = w[2]; }
  const z = (x, y) => {
    const u = Math.max(0, Math.min(GX - 1.001, (x - X0) / STEP)), v = Math.max(0, Math.min(GY - 1.001, (y - Y0) / STEP)), i = u | 0, j = v | 0, s = u - i, t = v - j, q = j * GX + i;
    return (grid[q] * (1 - s) + grid[q + 1] * s) * (1 - t) + (grid[q + GX] * (1 - s) + grid[q + GX + 1] * s) * t;
  };
  /* Over a probe's own width, so a probe does not rock on every hollow. */
  const out = (x, y) => unit([(z(x - 1.4, y) - z(x + 1.4, y)) / 2.8, (z(x, y - 1.4) - z(x, y + 1.4)) / 2.8, 1]);
  return { pos, normal, index, z, out };
}

/* Each rib by its height at the breastbone, how far it falls to its lowest, and how far out that is. */
const RIBS = [[2, 56.2, 0.4, 5], [3, 52.6, 0.7, 6], [4, 49.0, 1.7, 8], [5, 45.6, 3.2, 9], [6, 43.2, 5.4, 9.5], [7, 41.4, 7.4, 10], [8, 40.2, 9.8, 10.5], [9, 39.4, 12.4, 11]];
const HALF = 0.62;
function ribY(r, x) { const u = Math.max(0, Math.abs(x) - 1.6) / r[3]; return r[1] - r[2] * (u < 1 ? u * (2 - u) : 1 - 0.55 * (u - 1) * (u - 1)); }
function rib(x, y) {
  if (Math.abs(x) < 1.7 && y > 41.5 && y < 60.2) return 1;
  if (Math.abs(x) < 1.5) return 0;
  for (let i = 0; i < RIBS.length; i++) if (Math.abs(y - ribY(RIBS[i], x)) < HALF) return RIBS[i][0];
  return 0;
}

function frame(skin, x, y) {
  const out = skin.out(x, y), n = [-out[0], -out[1], -out[2]], up = square([0, 1, 0], n), left = unit(cross(n, up));
  return { n, up, left: left[0] < 0 ? [-left[0], -left[1], -left[2]] : left };
}
function aim(skin, p) {
  const f = frame(skin, p.x, p.y), r = p.rotate * RAD, t = p.tilt * RAD, k = p.rock * RAD;
  const mark = add(add([0, 0, 0], f.up, Math.cos(r)), f.left, Math.sin(r)), over = cross(f.n, mark);
  const n1 = add(add([0, 0, 0], f.n, Math.cos(t)), over, Math.sin(t)), side = add(add([0, 0, 0], over, Math.cos(t)), f.n, -Math.sin(t));
  return { at: [p.x, p.y, skin.z(p.x, p.y)], beam: add(add([0, 0, 0], n1, Math.cos(k)), mark, Math.sin(k)), index: add(add([0, 0, 0], mark, Math.cos(k)), n1, -Math.sin(k)), side };
}
function hold(skin, x, y, beam, index) {
  const f = frame(skin, x, y), b = unit(beam), i = square(index, b), side = cross(b, i), t = Math.asin(Math.max(-1, Math.min(1, -dot(side, f.n))));
  const over = square(side, f.n), mark = cross(over, f.n), n1 = add(add([0, 0, 0], f.n, Math.cos(t)), over, Math.sin(t));
  return { x, y, rotate: Math.atan2(dot(mark, f.left), dot(mark, f.up)) / RAD, tilt: t / RAD, rock: Math.atan2(dot(b, mark), dot(b, n1)) / RAD };
}

root.EchoBody = { torso, rib, ribY, RIBS, aim, hold, vec: { add, dot, cross, unit, square } };
})(typeof window !== 'undefined' ? window : module.exports);
