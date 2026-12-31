/* ═════════════════════════════════════════════
   echoscan.js — the ultrasound machine of Echo Studio's live picture: outlines in, a B-mode and colour Doppler image out.

   IT SCANS, IT DOES NOT PAINT. A pose (src/core/echoheart.js) is outlines of tissue in centimetres. Here they are laid
   into an 86 degree sector with 160 × 288 samples, or 224 × 384 on HD films. Each sample answers as loudly
   as its tissue does, in decibels, with speckle on it. Only then is the fan drawn, one pixel at a time from the four
   samples round it. What makes ultrasound look like itself follows from that and is nowhere drawn: speckle that spreads
   into arcs with depth, a border that is bright where it faces the probe and drops out where it runs along the beam, a
   shadow behind calcium.

     scanner(w, h)              a machine with a w by h picture:
       .draw(pose, px, o)       the pose into px, a Uint32Array of w * h pixels (RGBA, as ImageData keeps them); returns
                                { px, ox, oy, depth }: pixels to a centimetre, and where the probe is
           o.colour             colour Doppler on it
           o.frame              which frame it is, a whole number: the grain and the drift of smoke are that frame's, so the
                                same moment of a beat is the same picture each time it is come back to
           o.still              no memory of the frame before (a paused picture, or the first)
           o.reveal             0 to 1: how much of the sector has been swept so far, from its left edge
       .tissueAt(x, y)          the tissue the last frame had there, in the pose's centimetres
       .flowAt(x, y)            the speed along the beam colour Doppler took there, m/s, toward the probe above nought
     ramp(v)                    the colour of a speed along the beam, [r, g, b]: red toward, blue away, past NYQUIST wrapped
     noise()                    the speckle, for a Doppler trace's grain
     HALF, NYQUIST, CB, CS       half the sector; the colour's limit; the colour samples across and down

   COLOUR IS SPEED ALONG THE BEAM, which is why flow across it is dark and why a jet past the limit turns to mosaic. A
   stream's speed is known at the valve and goes everywhere else by continuity, as the square of its width. Before a leak
   the blood closes in on it from every side, in shells of one speed: the first to wrap is the one PISA measures.

   Pure: no DOM and no clock; the speckle is from a fixed seed and moves with the frame's number. ES2015; Safari 13.4 is
   the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const K = root.EchoHeart ? root.EchoHeart.TISSUE : require('./echoheart.js').EchoHeart.TISSUE;
const { curve, mix, clamp, smooth } = root.EchoHeart || require('./echoheart.js').EchoHeart;

const HALF = 43 * Math.PI / 180, NYQUIST = 0.62;    // half the sector, m/s
const CB = 80, CS = 96;                                                 // colour is sampled more coarsely, as it is on a machine
const RANGE = 62;                                                       // decibels from black to white

/* How loudly each tissue answers, in dB below the loudest, and how coarse its speckle is. */
const LOUD = new Float32Array(16), GRAIN = new Float32Array(16), WET = new Uint8Array(16), FLOW = new Uint8Array(16);
[[K.VOID, -70, 0], [K.CHEST, -19, 0.55], [K.LUNG, -29, 1.2], [K.BLOOD, -58, 0.7], [K.MUSCLE, -23, 0.95], [K.VALVE, -5, 0.95], [K.PERI, -3, 0.95],
  [K.CALC, 1, 0.95], [K.FLUID, -62, 0.7], [K.LIVER, -24, 0.95], [K.SMOKE, -58, 0.8], [K.FAT, -20, 0.95], [K.CHORD, -31, 0.95]].forEach(t => { LOUD[t[0]] = t[1]; GRAIN[t[0]] = t[2]; });
[K.VOID, K.BLOOD, K.FLUID, K.SMOKE].forEach(k => { WET[k] = 1; });
[K.BLOOD, K.SMOKE].forEach(k => { FLOW[k] = 1; });     // colour is intracardiac blood; fluid and the far field stay grey

/* The speckle: the size of a sum of two random waves, smoothed over about a beam's width across and a pulse's length
   along, in dB about its mean. */
const NX = 256, NY = 512;
let speckle = null;
function noise() {
  if (speckle) return speckle;
  let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const g = () => { const u = Math.max(1e-6, rnd()); return Math.sqrt(-2 * Math.log(u)) * Math.cos(Math.PI * 2 * rnd()); };
  const wave = () => {
    const a = new Float32Array(NX * NY), t = new Float32Array(NX * NY), o = new Float32Array(NX * NY), W = [0.12, 0.23, 0.30, 0.23, 0.12];
    for (let i = 0; i < a.length; i++) a[i] = g();
    for (let x = 0; x < NX; x++) for (let y = 0; y < NY; y++) { let s = 0; for (let k = -2; k <= 2; k++) s += W[k + 2] * a[((x + k + NX) % NX) * NY + y]; t[x * NY + y] = s; }
    for (let x = 0; x < NX; x++) for (let y = 0; y < NY; y++) o[x * NY + y] = 0.25 * t[x * NY + (y + NY - 1) % NY] + 0.5 * t[x * NY + y] + 0.25 * t[x * NY + (y + 1) % NY];
    return o;
  };
  const a = wave(), b = wave(), out = new Float32Array(NX * NY); let m = 0;
  for (let i = 0; i < out.length; i++) { out[i] = Math.sqrt(a[i] * a[i] + b[i] * b[i]); m += out[i]; }
  m /= out.length; for (let i = 0; i < out.length; i++) out[i] = Math.max(-22, 20 * Math.log10(out[i] / m));
  return (speckle = out);
}

/* The greys: a gentle S, a little cool. */
const GREY = new Uint32Array(256);
for (let i = 0; i < 256; i++) { const x = i / 255, g = x * x * (1.62 - 0.62 * x); GREY[i] = (255 << 24 | Math.round(g * 250) << 16 | Math.round(g * 243) << 8 | Math.round(g * 236)) >>> 0; }
function ramp(v) {
  const x = ((v / NYQUIST + 1) % 2 + 2) % 2 - 1, m = Math.min(1, Math.abs(x) * 1.05);
  return x > 0 ? [mix(120, 255, m), mix(8, 218, m * m), mix(12, 64, m)] : [mix(6, 96, m * m), mix(22, 226, m * m), mix(128, 255, m)];
}

function scanner(w, h) {
  // Sample tissue more finely on HD films. Keep the same sector, depth and
  // Doppler grid, and the lighter beam budget for small canvases.
  const hd = w >= 960 && h >= 704, NB = hd ? 224 : 160, NS = hd ? 384 : 288;
  const depthScale = 288 / NS;
  const beamOf = th => (th / HALF + 1) / 2 * (NB - 1);
  const kind = new Uint8Array(NB * NS), part = new Uint8Array(NB * NS), val = new Float32Array(NB * NS), seen = new Float32Array(NB * NS);
  const cr = new Float32Array(CB * CS), cg = new Float32Array(CB * CS), cb = new Float32Array(CB * CS), ca = new Float32Array(CB * CS), cv = new Float32Array(CB * CS);
  const du = new Int16Array(256), dv = new Int16Array(256), loud = new Float32Array(16), depthGain = new Float32Array(NS), sideGain = new Float32Array(NB);
  const pu = new Float32Array(2048), pv = new Float32Array(2048), hit = new Float32Array(64), N = noise();
  let geom = null, lut = null, frame = 0;

  /* Where the sector lies in the picture, and for each pixel in it the four samples round it. */
  function fit(depth) {
    if (geom && geom.depth === depth) return false;
    const px = Math.min(h / (depth + 0.12), w / (2 * depth * Math.sin(HALF) + 0.05)), ox = w / 2, oy = 0.06 * px;
    // The sector fits in a circular wedge. Allow a pixel around its boundary.
    // Allocate once per size, including the nearest tissue sample used by colour.
    if (!lut) {
      const radius = h + 2;
      const capacity = Math.min(w * h, Math.ceil(HALF * radius * radius + 4 * radius));
      lut = {
        at: new Uint32Array(capacity), ix: new (hd ? Uint32Array : Uint16Array)(capacity), tissue: new Int32Array(capacity),
        ax: new Float32Array(capacity), ay: new Float32Array(capacity), cx: new Uint16Array(capacity),
        bx: new Float32Array(capacity), by: new Float32Array(capacity)
      };
    }
    const { at, ix, ax, ay, cx, bx, by, tissue } = lut;
    let count = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = (x + 0.5 - ox) / px, Y = (y + 0.5 - oy) / px, r = Math.sqrt(X * X + Y * Y), th = Math.atan2(X, Y);
      if (r >= depth || r < 0.2 || Math.abs(th) >= HALF) continue;
      const u = beamOf(th), v = r / depth * (NS - 1), i = Math.min(NB - 2, u | 0), j = Math.min(NS - 2, v | 0), a = clamp(u / (NB - 1) * CB - 0.5, 0, CB - 1.001), b = clamp(v / (NS - 1) * CS - 0.5, 0, CS - 1.001);
      at[count] = y * w + x;
      ix[count] = i * NS + j;
      ax[count] = u - i;
      ay[count] = v - j;
      cx[count] = (a | 0) * CS + (b | 0);
      bx[count] = a - (a | 0);
      by[count] = b - (b | 0);
      tissue[count] = r < depth - 0.55 ? Math.round(u) * NS + Math.round(v) : -1;
      count++;
    }
    lut.count = count;
    for (let v = 0; v < NS; v++) { const r = v / NS * depth; depthGain[v] = (r < 1 ? (1 - r) * 10 : 0) - Math.max(0, r - 9) * 0.55; }
    for (let u = 0; u < NB; u++) { const e = Math.min(u, NB - 1 - u); sideGain[u] = e < 9 ? (e - 9) * 1.1 : 0; }
    geom = { depth, px, ox, oy }; seen.fill(0); return true;
  }

  /* One outline of one tissue, filled along each beam it crosses. */
  function lay(P, k, id, depth, first, last) {
    const n = Math.min(P.length, 2048); let lo = 1e9, hi = -1e9;
    for (let i = 0; i < n; i++) { const x = P[i][0], y = P[i][1], u = beamOf(Math.atan2(x, Math.max(1e-4, y))); pu[i] = u; pv[i] = Math.sqrt(x * x + y * y) / depth * (NS - 1); if (u < lo) lo = u; if (u > hi) hi = u; }
    for (let u = Math.max(first, Math.ceil(lo)), end = Math.min(last, Math.floor(hi)); u <= end; u++) {
      let c = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) if ((pu[i] > u) !== (pu[j] > u) && c < 64) hit[c++] = pv[i] + (u - pu[i]) / (pu[j] - pu[i]) * (pv[j] - pv[i]);
      for (let i = 1; i < c; i++) { const x = hit[i]; let j = i - 1; for (; j >= 0 && hit[j] > x; j--) hit[j + 1] = hit[j]; hit[j + 1] = x; }
      for (let i = 0; i + 1 < c; i += 2) { const s = Math.max(0, Math.round(hit[i])), e = Math.min(NS - 1, Math.round(hit[i + 1])); if (e >= s) { kind.fill(k, u * NS + s, u * NS + e + 1); part.fill(id, u * NS + s, u * NS + e + 1); } }
    }
  }

  /* Does the border at sample q face the probe? As much as the beams two to either side cross it at about the same depth. */
  function facing(u, q) {
    if (u < 2 || u > NB - 3) return 0;
    const a = q - 2 * NS, b = q + 2 * NS;
    return ((WET[kind[a - 6]] ? 1 : 0) + (WET[kind[a + 6]] ? 0 : 1) + (WET[kind[b - 6]] ? 1 : 0) + (WET[kind[b + 6]] ? 0 : 1)) / 4;
  }

  /* A missed window shades one side of the fan. An oblique plane loses echoes
     with depth. Both are teaching effects and do not change the flow model.
     scanGain is the probe's receiver gain in decibels; display gain stays a
     multiplier on the finished grey. */
  function echoes(pose, D, opt, first, last) {
    const scanGain = opt.scanGain || 0, miss = opt.miss || 0, oblique = opt.oblique || 0;
    const spark = pose.spark || 0, smoke = pose.smoke || 0, fx = frame * 37 & 255, fy = frame * 91 & 511;
    loud.set(LOUD); loud[K.MUSCLE] = mix(-23, -14.5, spark); loud[K.SMOKE] = mix(-58, -41, smoke); loud[K.FAT] -= pose.faint || 0;
    const rough = mix(0.95, 1.3, spark), la = pose.labels.find(l => l[0] === 'LA') || [0, 0, 9], su = beamOf(Math.atan2(la[1], la[2])), sv = Math.hypot(la[1], la[2]) / D * NS;
    const c = Math.cos(frame * 0.022) * 0.42, z = Math.sin(frame * 0.022) * 0.42;       // stagnant blood turns slowly about the atrium's middle
    for (let u = first; u <= last; u++) {
      const across = u / (NB - 1), edge = miss < 0 ? across : 1 - across;
      const shadow = Math.abs(miss) * (10 + 45 * smooth((Math.abs(miss) - edge) * 3));
      let shade = 0, was = 0, was2 = 0; const col = u * NS, wet = (u * 3 + fx & 255) * NY;
      for (let v = 0; v < NS; v++) {
        const q = col + v, k = kind[q], is = WET[k]; let e = loud[k];
        if (is) {
          e += N[wet + (v * 2 + fy & 511)] * 0.7;
          if (k === K.SMOKE && smoke > 0) { const a = u - su, b = (v - sv) * 0.55; e += 1.5 * smoke * N[((a * c - b * z + 90 | 0) & 255) * NY + ((a * z + b * c + 200 | 0) & 511)]; }
        } else {
          const id = part[q];
          e += N[(u + 40 + du[id] & 255) * NY + (v + 60 - dv[id] & 511)] * (k === K.MUSCLE ? rough : GRAIN[k]);
          if (k === K.CHEST) {
            const distance = v * depthScale;
            e += 5 * Math.sin(distance * 0.46) + 3 * Math.sin(distance * 0.19 + u * 0.02);
          } else if (k === K.LUNG) e -= v / NS * D * 0.55;
          if (v > 6 && v < NS - 6 && (was || was2)) e += (was ? 21 : 16.5) * facing(u, q) + (k === K.VALVE ? 6.5 * facing(u, q) : 0);
          if (k === K.CALC && shade < 20) shade += 1.7 * depthScale;
        }
        was2 = was; was = is;
        const x = 1 + (e + scanGain - shade - shadow - oblique * (16 + 23 * v / NS) + depthGain[v] + sideGain[u]) / RANGE;
        val[q] = x < 0 ? 0 : x > 1 ? 1 : x;
      }
    }
  }

  /* One stream of blood into the colour samples. */
  function stream(f, D) {
    const L = curve(f.line, false, 0.5), n = L.length, last = f.w.length - 1, width = i => { const x = i / (n - 1) * last, k = Math.min(last - 1, x | 0); return mix(f.w[k], f.w[k + 1], x - k); };
    const valve = f.at / last * (n - 1), narrow = f.w[f.at], W = [], V = [];
    for (let i = 0; i < n; i++) { const x = width(i), past = Math.max(0, i - valve) / (n - 1); W.push(x); V.push(f.v * mix(Math.min(1, Math.pow(narrow / x, 2)), i > valve ? 1 - 0.45 * past : Math.min(1, Math.pow(narrow / x, 2)), f.jet)); }
    let ulo = 1e9, uhi = -1e9, vlo = 1e9, vhi = -1e9; const reach = f.shell ? 1.6 : 0;
    for (let i = 0; i < n; i++) { const r = Math.hypot(L[i][0], L[i][1]), x = Math.max(W[i], i ? 0 : reach) + 0.1, th = Math.atan2(L[i][0], L[i][1]), d = Math.asin(Math.min(1, x / Math.max(x + 0.01, r))); ulo = Math.min(ulo, th - d); uhi = Math.max(uhi, th + d); vlo = Math.min(vlo, r - x); vhi = Math.max(vhi, r + x); }
    const o = L[0], tx0 = L[1][0] - o[0], ty0 = L[1][1] - o[1], t0 = Math.hypot(tx0, ty0) || 1, ero = f.shell ? f.ero || 0.45 : 0;   // a leak whose recipe gives no orifice of its own is drawn as 0.45 cm²
    for (let i = Math.max(0, Math.floor((ulo / HALF + 1) / 2 * CB - 0.5)), iEnd = Math.min(CB - 1, Math.ceil((uhi / HALF + 1) / 2 * CB)); i <= iEnd; i++) {
      const th = ((i + 0.5) / CB * 2 - 1) * HALF, sx = Math.sin(th), sy = Math.cos(th), beam = Math.min(NB - 1, Math.round((i + 0.5) / CB * (NB - 1))) * NS;
      for (let j = Math.max(0, Math.floor(vlo / D * CS - 0.5)), jEnd = Math.min(CS - 1, Math.ceil(vhi / D * CS)); j <= jEnd; j++) {
        if (!FLOW[kind[beam + Math.min(NS - 1, Math.round((j + 0.5) / CS * (NS - 1)))]]) continue;
        const r = (j + 0.5) / CS * D, x = sx * r, y = sy * r; let best = 1e9, bi = 0, bk = 0;
        for (let q = 0; q < n - 1; q++) { const ex = L[q + 1][0] - L[q][0], ey = L[q + 1][1] - L[q][1], k = clamp(((x - L[q][0]) * ex + (y - L[q][1]) * ey) / (ex * ex + ey * ey || 1), 0, 1), d = Math.hypot(x - L[q][0] - ex * k, y - L[q][1] - ey * k) / mix(W[q], W[q + 1], k); if (d < best) { best = d; bi = q; bk = k; } }
        let s = 0, soft = 0, rough = 0;
        if (best < 1) {
          const ex = L[bi + 1][0] - L[bi][0], ey = L[bi + 1][1] - L[bi][1], d = Math.hypot(ex, ey) || 1, along = f.through ? 0.42 * f.through : -(ex * sx + ey * sy) / d;
          s = along * mix(V[bi], V[bi + 1], bk) * (1 - best * best * 0.75); soft = (1 - Math.pow(best, 4)) * (valve > 0 ? smooth((bi + bk) / (n - 1) / 0.16) : 1) * smooth((1 - (bi + bk) / (n - 1)) / 0.14); rough = bi + bk > valve - 0.5 ? f.jet : 0;
        }
        if (ero) {                                       // the blood closing in on a leak, on the side it comes from
          const ax = o[0] - x, ay = o[1] - y, d = Math.hypot(ax, ay);
          if (d < 1.55 && d > 0.05 && ax * tx0 + ay * ty0 > -0.12 * d * t0) { const p = f.v * ero / (2 * Math.PI * d * d); s = -(ax * sx + ay * sy) / d * Math.min(2.4, p); soft = smooth((1.55 - d) / 0.4); rough = 0; }
        }
        if (!soft) continue;
        const cell = i * CS + j;
        if (rough > 0.05) s += rough * N[((i * 7 + (frame >> 1) * 5) & 255) * NY + ((j * 5 + (frame >> 1) * 13) & 511)] / 7;
        const a = soft * smooth((Math.abs(s) - 0.05) / 0.10); if (a <= ca[cell]) continue;
        const c = ramp(s); cr[cell] = c[0] * a; cg[cell] = Math.min(255, c[1] + rough * 34) * a; cb[cell] = c[2] * a; ca[cell] = a; cv[cell] = s;
      }
    }
  }

  /* The speeds in a slice of a solid, which has no line of its own for a stream to be drawn along. */
  function field(pose, D) {
    for (let i = 0; i < CB; i++) {
      const th = ((i + 0.5) / CB * 2 - 1) * HALF, beam = Math.min(NB - 1, Math.round((i + 0.5) / CB * (NB - 1))) * NS;
      for (let j = 0; j < CS; j++) {
        if (!FLOW[kind[beam + Math.min(NS - 1, Math.round((j + 0.5) / CS * (NS - 1)))]]) continue;
        const f = pose.along(th, (j + 0.5) / CS * D); if (f.soft < 0.02) continue;
        const s = f.s + (f.rough > 0.05 ? f.rough * N[((i * 7 + (frame >> 1) * 5) & 255) * NY + ((j * 5 + (frame >> 1) * 13) & 511)] / 7 : 0), a = f.soft * smooth((Math.abs(s) - 0.05) / 0.10); if (a <= 0) continue;
        const cell = i * CS + j, c = ramp(s); cr[cell] = c[0] * a; cg[cell] = Math.min(255, c[1] + f.rough * 34) * a; cb[cell] = c[2] * a; ca[cell] = a; cv[cell] = s;
      }
    }
  }

  /* M-mode takes one beam at successive instants, with the same receiver as 2D. */
  function sample(pose, opt, first, last) {
    const D = pose.depth, chest = Math.round(pose.chest / D * NS);
    frame = opt.frame || 0;
    kind.fill(K.LUNG, first * NS, (last + 1) * NS);
    part.fill(0, first * NS, (last + 1) * NS);
    for (let u = first; u <= last; u++) kind.fill(K.CHEST, u * NS, u * NS + chest);
    /* A slice of a solid says what is at each sample itself (src/core/echovolume.js); a drawn view is outlines. */
    if (pose.fill) pose.fill(kind, part, { NB, NS, HALF, du, dv, first, last });
    pose.shapes.forEach((s, i) => {
      const id = Math.min(255, i + 1);
      lay(s[1], s[0], id, D, first, last);
      du[id] = Math.round(s[2] / 8 / HALF * NB / 2);
      dv[id] = Math.round(s[3] / D * NS);
    });
    echoes(pose, D, opt, first, last);
  }
  function line(pose, angle, opt, pixels, column, stride) {
    fit(pose.depth);
    const u = clamp(Math.round(beamOf(angle)), 3, NB - 4);
    sample(pose, opt || {}, u - 3, u + 3);
    const gain = opt && opt.gain > 0 ? opt.gain : 1;
    for (let v = 0; v < NS; v++) {
      const q = u * NS + v, g = (val[q - NS] + 2 * val[q] + val[q + NS]) / 4;
      pixels[column + stride * v] = GREY[Math.max(0, Math.min(255, g * gain * 255 | 0))];
    }
  }

  function draw(pose, out, o) {
    const D = pose.depth, opt = o || {}, keep = opt.still ? 0 : 0.34, swept = opt.reveal === undefined ? NB : Math.round(opt.reveal * NB), gain = opt.gain > 0 ? opt.gain : 1; if (fit(D)) out.fill(0);   // a new sector leaves none of the last one at its edge
    sample(pose, opt, 0, NB - 1);
    /* The beam has a width, so neighbours share; and the eye of the machine lingers on the frame before. */
    for (let u = 0; u < NB; u++) { const c = u * NS, l = (u ? u - 1 : 0) * NS, r = (u < NB - 1 ? u + 1 : u) * NS; if (u >= swept) { seen.fill(0, c, c + NS); continue; } for (let v = 0; v < NS; v++) seen[c + v] = seen[c + v] * keep + (val[l + v] * 0.25 + val[c + v] * 0.5 + val[r + v] * 0.25) * (1 - keep); }
    const flows = opt.colour && swept >= NB ? pose.flow : []; ca.fill(0); cv.fill(0); cr.fill(0); cg.fill(0); cb.fill(0); flows.forEach(f => stream(f, D)); const solid = !!(opt.colour && swept >= NB && pose.along); if (solid) field(pose, D);
    const { at, ix, ax, ay, cx, bx, by, tissue } = lut, n = lut.count, tint = solid || flows.length > 0;
    const colourGain = 1 - Math.max(Math.abs(opt.miss || 0), opt.oblique || 0);
    for (let p = 0; p < n; p++) {
      const q = ix[p], x = ax[p], y = ay[p], g0 = seen[q], g1 = seen[q + NS], a = g0 + (seen[q + 1] - g0) * y, g = a + (g1 + (seen[q + NS + 1] - g1) * y - a) * x;
      if (tint) {
        const c = cx[p], sum = ca[c] + ca[c + 1] + ca[c + CS] + ca[c + CS + 1];
        /* Colour stays in the blood, and a margin inside the sector, so a stream that reaches the far wall does not paint the rim. */
        if (sum > 0.02 && tissue[p] >= 0 && FLOW[kind[tissue[p]]] && g < 0.66) {
          const X = bx[p], Y = by[p], w0 = (1 - X) * (1 - Y), w1 = (1 - X) * Y, w2 = X * (1 - Y), w3 = X * Y;
          const A = colourGain * (ca[c] * w0 + ca[c + 1] * w1 + ca[c + CS] * w2 + ca[c + CS + 1] * w3) * (g > 0.5 ? (0.66 - g) / 0.16 : 1), G = g * g * (1.62 - 0.62 * g) * 243 * (1 - A), k = A / Math.max(1e-3, ca[c] * w0 + ca[c + 1] * w1 + ca[c + CS] * w2 + ca[c + CS + 1] * w3);
          out[at[p]] = (255 << 24 | (cb[c] * w0 + cb[c + 1] * w1 + cb[c + CS] * w2 + cb[c + CS + 1] * w3) * k + G << 16 | (cg[c] * w0 + cg[c + 1] * w1 + cg[c + CS] * w2 + cg[c + CS + 1] * w3) * k + G << 8 | (cr[c] * w0 + cr[c + 1] * w1 + cr[c + CS] * w2 + cr[c + CS + 1] * w3) * k + G) >>> 0;
          continue;
        }
      }
      out[at[p]] = GREY[Math.max(0, Math.min(255, (g * gain) * 255 | 0))];
    }
    return geom;
  }
  const near = (x, y) => { const u = beamOf(Math.atan2(x, y)), v = Math.hypot(x, y) / geom.depth; return u < 0 || u > NB - 1 || v >= 1 ? null : [u / (NB - 1), v]; };
  return { draw, line, beams: NB, samples: NS, w, h,
    tissueAt(x, y) { const p = near(x, y); return p ? kind[Math.round(p[0] * (NB - 1)) * NS + Math.round(p[1] * (NS - 1))] : -1; },
    flowAt(x, y) { const p = near(x, y); return p ? cv[Math.min(CB - 1, p[0] * CB | 0) * CS + Math.min(CS - 1, p[1] * CS | 0)] : 0; } };
}

root.EchoScan = { scanner, ramp, noise, HALF, NYQUIST, NX, NY, RANGE, CB, CS };
})(typeof window !== 'undefined' ? window : module.exports);
