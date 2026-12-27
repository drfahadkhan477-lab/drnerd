/* ═════════════════════════════════════════════
   echoview.js — Echo Studio's live picture on the screen: the scan, the ECG under it, the Doppler strip, and what is
   written on them.

   The heart is src/core/echoheart.js's, the scanning src/core/echoscan.js's, and which sign is where
   src/core/echosigns.js's. This is the clock and the canvas.

     create(env)            the view, made once and kept: a screen that is drawn again puts the same canvas back, so the
                            heart does not start over, and a new diagnosis grows out of the one before it
       .attach(host)        into host (.echo-screen), sized to it and kept so
       .detach()            out of the page, and still
       .show(o)             what is shown, any of: id, set (the diagnosis, and the shape changed on it), view, mode ('2d',
                            'colour' or 'doppler'), trace, sign ({ mark, say, strain } or null), at (a moment to stop on
                            when it is not playing), ghost (the normal outline), title, place (the two lines of its name)
       .play(on) .speed(n)  n: 1 is real time
       .seek(t)             in beats
       .stop(which)         still, at the 'full' (end-diastole: the R wave) or the 'empty' (end-systole: the smallest left
                            ventricle) moment of this beat
       .state()             { t, playing, speed, phase, beats, drawing, shown }, for the controls and the suite
     env                    { doc, win, reduced(), changed(state), moved(state) }: changed is called when it starts, stops, is
                            moved or changes speed; moved each time it draws, for the slider

   WHEN IT DRAWS. Thirty times a second while it plays, which is what an echo machine does, and less often on a device a
   frame takes long on, so it never has more than half the thread. Not at all while it is paused, off the screen, in a
   page that is hidden, or out of the document. With Reduce Motion on it starts paused, and nothing slides.

   THE MOVES, each for a change it explains: a new diagnosis in the same view grows from the last one (MORPH), so what
   grew thick or wide is seen to; a new view, and the first picture, is swept in from its left edge, as a scan is (SWEEP);
   and the picture makes room for the Doppler strip (SPLIT).

   A drag along the picture runs the beat back and forth while the finger is down; a tap stops and starts it. A drag up
   or down is the page's.

   Colours are written as rgb(): an ultrasound screen is black in every theme (DESIGN.md has the page's own).
   Held by tests/verify-echoview.js in a browser. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const W = 480, HT = 352, BEAT = 800, FRAME = 1000 / 30, MORPH = 620, SWEEP = 420, SPLIT = 320, R_WAVE = 0.225;
const INK = 'rgba(232,240,248,.94)', DIM = 'rgba(164,182,202,.92)', FAINT = 'rgba(148,168,190,.42)', LINE = 'rgb(94,234,212)', MARK = 'rgb(125,211,252)', NORMAL = 'rgba(253,230,138,.9)', GROUND = 'rgb(3,6,11)';
const SANS = '"DM Sans",system-ui,-apple-system,sans-serif', MONO = '"JetBrains Mono",ui-monospace,Menlo,monospace';
/* The views' names as a machine writes them, short enough to stand beside the fan. */
const SHORT = { plax: 'PLAX', 'psax-av': 'PSAX · aortic valve', 'psax-mv': 'PSAX · mitral valve', 'psax-pm': 'PSAX · papillary', a4c: 'Apical 4-chamber', a5c: 'Apical 5-chamber', a2c: 'Apical 2-chamber', a3c: 'Apical 3-chamber', subcostal: 'Subcostal', ivc: 'Subcostal · IVC' };
const ease = x => 1 - Math.pow(1 - x, 3), mod = (x, n) => ((x % n) + n) % n;

function create(env) {
  const doc = env.doc, win = env.win, H = root.EchoHeart, S = root.EchoSigns, Scan = root.EchoScan;
  const canvas = doc.createElement('canvas'), ctx = canvas.getContext('2d'), film = doc.createElement('canvas'), fctx = film.getContext('2d');
  film.width = W; film.height = HT; canvas.className = 'echo-canvas'; canvas.setAttribute('role', 'img');
  const image = fctx.createImageData(W, HT), px = new Uint32Array(image.data.buffer), machine = Scan.scanner(W, HT);
  const now = { id: 'normal', set: null, view: 'plax', mode: '2d', trace: 'inflow', sign: null, ghost: false, title: '', place: '', gain: 1, hr: 75, beatMs: 800 };
  let t = 0.12, playing = !env.reduced(), speed = 1, host = null, seen = true, raf = 0, last = 0, drew = 0, cost = 0, dirty = true, held = false;
  let before = null, heart = null, morph = 1, sweep = 1, split = 0, strip = null, box = { w: 0, h: 0, dpr: 1 }, spoken = '';

  /* ── what the strip holds ── the whole of it, drawn once: a beat repeats, so a moving gap is all that changes. */
  const span = () => { const b = H.beat(H.CASES[now.id] ? now.id : 'normal'); if (b && b.rhythm === 'afib') return b.beats; return (H.CASES[now.id] && H.CASES[now.id].beats) || 3; };
  function scale(name) {
    const T = S.TRACES[name]; let lo = 0, hi = 0;
    for (let i = 0; i < span() * 48; i++) { const x = i / 48, v = T.v(now.id, H.state(now.id, x), x); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const step = [0.1, 0.2, 0.5, 1, 2, 5, 10].find(s => (hi - lo) * 1.12 / s <= 6) || 10, up = Math.max(step, Math.ceil(hi * 1.12 / step) * step), down = Math.min(-step, Math.floor(lo * 1.12 / step) * step);
    return { up, down, step };
  }
  function stripOf(w, h) {
    const beat = H.beat(H.CASES[now.id] ? now.id : 'normal');
    const key = [now.id, now.trace, w, h, beat && beat.hr, beat && beat.rhythm, beat && beat.beatSec, beat && beat.ch.vlv.hi].join(); if (strip && strip.key === key) return strip;
    const c = doc.createElement('canvas'), g = c.getContext('2d'), T = S.TRACES[now.trace], R = scale(now.trace), n = span(), N = Scan.noise(), clicks = S.clicks(now.id, now.trace, n);
    const cw = c.width = Math.max(1, Math.round(Math.min(720, w * 1.4))), ch = c.height = Math.max(1, Math.round(h * 1.4)), im = g.createImageData(cw, ch), out = new Uint32Array(im.data.buffer), y0 = R.up / (R.up - R.down) * ch, k = ch / (R.up - R.down);
    for (let x = 0; x < cw; x++) {
      const at = x / cw * n, v = T.v(now.id, H.state(now.id, at), at), a = Math.abs(v), dir = v < 0 ? 1 : -1;
      const click = Math.max(0, 1 - clicks.reduce((d, c) => Math.min(d, Math.abs(at - c)), 1) / 0.006);     // the valve's own, as it opens and as it shuts
      for (let y = 0; y < ch; y++) {
        const s = (y + 0.5 - y0) * dir / k, r = a > 0.02 * (R.up - R.down) ? s / a : -1; let e = 0;
        if (r > 0 && r < 1.05) {
          if (T.kind === 'CW') e = 0.34 + 0.52 * Math.pow(r, 3) + 0.16 * (1 - r);           // every speed on the way to the jet's
          else { const thin = T.kind === 'TDI' ? 0.30 : 0.24; e = r > 1 - thin ? 0.92 - 0.35 * (1 - r) / thin : 0.05 + 0.10 * r; }   // one place's: a bright edge, a clear window
          if (r > 0.97) e *= (1.05 - r) / 0.08;
        }
        if (click && Math.abs(y - y0) < ch * 0.13) e = Math.max(e, click * 0.7 * (1 - Math.abs(y - y0) / (ch * 0.13)));
        if (Math.abs(y - y0) < ch * 0.012) e *= 0.2;                                           // the wall filter, either side of nought
        const grain = N[(x * 0.9 & 255) * 512 + (y * 1.3 + (x >> 8) * 77 & 511)], q = Math.max(0, Math.min(1, e * (1 + grain * 0.055) + (e ? 0 : 0.018 + grain * 0.0016))), b = Math.round(255 * q);
        out[y * cw + x] = (255 << 24 | Math.min(255, b + 8) << 16 | Math.min(255, b + 2) << 8 | b) >>> 0;
      }
    }
    g.putImageData(im, 0, 0);
    return (strip = { key, c, R, T, n, say: S.read(now.id, now.trace, root.Echo) });
  }

  /* ── where things go ── */
  function layout() {
    const w = box.w, h = box.h, small = w < 460, pad = small ? 8 : 14, ecg = small ? 34 : 46, dop = Math.round((h - ecg) * 0.44), k = ease(split);
    const room = h - ecg - pad - dop * k, fh = Math.min(room, (w - pad * 2 - 34) * HT / W), fw = fh * W / HT;
    return { w, h, small, pad, film: { x: (w - fw) / 2, y: pad * 0.6, w: fw, h: fh }, ecg: { x: pad, y: h - ecg, w: w - pad * 2 - (split > 0 ? 34 * k : 0), h: ecg - 6 }, dop: { x: pad, y: h - ecg - dop + 4, w: w - pad * 2 - 34, h: dop - 10 } };
  }
  const put = (text, x, y, font, colour, align) => { ctx.font = font; ctx.textAlign = align || 'left'; ctx.fillStyle = colour; ctx.fillText(text, x, y); };

  function write(L, G, pose) {
    const f = L.film, z = f.w / W, X = x => f.x + (G.ox + x * G.px) * z, Y = y => f.y + (G.oy + y * G.px) * z, cm = G.px * z, tiny = L.small ? 11 : 12;
    /* The depth, down the right edge of the fan, and the index mark at its top. */
    ctx.lineWidth = 1; ctx.strokeStyle = FAINT; ctx.beginPath();
    for (let d = 1; d <= G.depth; d++) { const s = Math.sin(Scan.HALF), c = Math.cos(Scan.HALF), len = d % 5 ? 3 : 7; ctx.moveTo(X(s * d) + 3, Y(c * d)); ctx.lineTo(X(s * d) + 3 + len, Y(c * d)); }
    ctx.stroke();
    for (let d = 5; d <= G.depth; d += 5) put(String(d), X(Math.sin(Scan.HALF) * d) + 14, Y(Math.cos(Scan.HALF) * d) + 4, '500 11px ' + MONO, DIM);
    ctx.fillStyle = LINE; ctx.beginPath(); ctx.arc(X(0) + 13, Y(0) + 5, 3.2, 0, 7); ctx.fill();
    put(SHORT[now.view], L.pad + 2, L.pad + 12, '600 ' + (L.small ? 12 : 14) + 'px ' + SANS, INK); put(phase(), L.pad + 2, L.pad + (L.small ? 27 : 30), '500 ' + tiny + 'px ' + SANS, LINE);
    const what = now.mode === 'doppler' ? { CW: 'Continuous wave', PW: 'Pulsed wave', TDI: 'Tissue Doppler' }[S.TRACES[now.trace].kind] : now.mode === 'colour' ? 'Colour Doppler' : '2D';
    put(what, L.w - L.pad - 2, L.pad + 12, '600 ' + tiny + 'px ' + SANS, INK, 'right'); put(Math.round(now.hr || 75) + ' bpm · model', L.w - L.pad - 2, L.pad + (L.small ? 27 : 30), '500 11px ' + MONO, DIM, 'right');
    if (now.mode === 'colour') { const x = L.w - L.pad - 12, y = L.pad + 44, h = Math.min(110, f.h * 0.3); for (let i = 0; i < h; i++) { const c = Scan.ramp((1 - 2 * (i + 0.5) / h) * Scan.NYQUIST * 0.999); ctx.fillStyle = 'rgb(' + c.map(Math.round).join() + ')'; ctx.fillRect(x, y + i, 9, 1.5); } put('toward', x - 5, y + 8, '500 10px ' + SANS, DIM, 'right'); put('away', x - 5, y + h, '500 10px ' + SANS, DIM, 'right'); put(Math.round(Scan.NYQUIST * 100) + ' cm/s', x + 9, y + h + 14, '500 10px ' + MONO, DIM, 'right'); }
    if (sweep < 1) return;
    /* The normal heart's outline at the same moment. */
    if (now.ghost && now.id !== 'normal') {
      ctx.save(); ctx.strokeStyle = NORMAL; ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]); clip(L, G);
      H.pose(now.view, H.state('normal', t)).ghost.forEach(P => { ctx.beginPath(); P.forEach((q, i) => i ? ctx.lineTo(X(q[0]), Y(q[1])) : ctx.moveTo(X(q[0]), Y(q[1]))); ctx.stroke(); });
      ctx.restore(); put('- - normal', L.pad + 2, L.pad + (L.small ? 42 : 48), '500 11px ' + MONO, NORMAL);
    }
    if (now.sign && now.sign.strain && pose.strain) {      // the wall, by how much each part of it shortens
      ctx.save(); clip(L, G); ctx.lineCap = 'round'; ctx.lineWidth = Math.max(4, cm * 0.42);
      for (let i = 1; i < pose.strain.length; i++) { const a = pose.strain[i - 1], b = pose.strain[i], v = S.strainAt((a[2] + b[2]) / 2, pose.spare) / 20; ctx.strokeStyle = 'rgba(' + Math.round(255 - 50 * v) + ',' + Math.round(214 - 190 * v) + ',' + Math.round(220 - 180 * v) + ',.88)'; ctx.beginPath(); ctx.moveTo(X(a[0]), Y(a[1])); ctx.lineTo(X(b[0]), Y(b[1])); ctx.stroke(); }
      ctx.restore();
    }
    const quiet = now.sign ? 0.62 : 1; ctx.save(); ctx.globalAlpha = quiet; ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 4;
    pose.labels.forEach(l => { const x = X(l[1]), y = Y(l[2]); if (x > f.x + 8 && x < f.x + f.w - 8) put(l[0], x, y + 4, '600 ' + (L.small ? 11 : 13) + 'px ' + SANS, INK, 'center'); }); ctx.restore();
    if (now.mode === 'doppler') {                          // the line the Doppler looks along, and where on it
      const g = pose.marks[S.TRACES[now.trace].gate]; if (g) { const a = Math.atan2(g[0], g[1]), r = Math.hypot(g[0], g[1]); ctx.save(); ctx.strokeStyle = MARK; ctx.lineWidth = 1.2; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(X(0), Y(0.4)); ctx.lineTo(X(Math.sin(a) * G.depth * 0.98), Y(Math.cos(a) * G.depth * 0.98)); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 2; const nx = Math.cos(a) * 8, ny = -Math.sin(a) * 8; [-0.28, 0.28].forEach(d => { const x = X(Math.sin(a) * (r + d)), y = Y(Math.cos(a) * (r + d)); ctx.beginPath(); ctx.moveTo(x - nx, y - ny); ctx.lineTo(x + nx, y + ny); ctx.stroke(); }); ctx.restore(); }
    }
    if (now.sign && now.mode !== 'doppler') point(L, pose, X, Y, cm);
  }
  function clip(L, G) { const f = L.film, z = f.w / W, x = f.x + G.ox * z, y = f.y + G.oy * z; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, G.depth * G.px * z, Math.PI / 2 - Scan.HALF, Math.PI / 2 + Scan.HALF); ctx.closePath(); ctx.clip(); }

  /* A ring round each place the sign is, and its few words beside the first. The words stand where they cover least: not
     another ring, a chamber's name or a leak. That is worked out when the sign is chosen, not each frame, so they do not
     jump about as the heart moves. */
  let stand = null;
  function point(L, pose, X, Y, cm) {
    const marks = [].concat(now.sign.mark).map(m => pose.marks[m]).filter(Boolean).map(m => ({ x: X(m[0]), y: Y(m[1]), r: Math.max(14, m[2] * cm) })); if (!marks.length) return;
    const beat = playing ? 0.5 + 0.5 * Math.sin(last / 260) : 1, size = L.small ? 12 : 14, m = marks[0], key = [now.sign.say, now.view, L.w].join(); ctx.save(); ctx.strokeStyle = MARK;
    marks.forEach(q => { ctx.lineWidth = 2; ctx.globalAlpha = 0.95; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 7); ctx.stroke(); ctx.lineWidth = 5; ctx.globalAlpha = 0.22 * beat; ctx.beginPath(); ctx.arc(q.x, q.y, q.r + 4, 0, 7); ctx.stroke(); });
    ctx.globalAlpha = 1; ctx.font = '600 ' + size + 'px ' + SANS;
    if (!stand || stand.key !== key) {
      const spots = pose.labels.map(l => [X(l[1]), Y(l[2])]).concat(pose.flow.filter(f => f.shell).map(f => [X(f.line[0][0]), Y(f.line[0][1])])), wrap = wide => {
        const lines = ['']; now.sign.say.split(' ').forEach(word => { const n = lines[lines.length - 1], next = n ? n + ' ' + word : word; if (n && ctx.measureText(next).width > wide) lines.push(word); else lines[lines.length - 1] = next; });
        return { lines, w: Math.max.apply(null, lines.map(l => ctx.measureText(l).width)) + 20, h: lines.length * (size + 4) + 10 }; };
      let best = null;
      [wrap(L.small ? 150 : 230), wrap(L.small ? 100 : 130)].forEach((b, tight) => [-1, 1].forEach(sx => [-1, 1].forEach(sy => {
        const x0 = sx > 0 ? m.x + m.r * 0.7 + 14 : m.x - m.r * 0.7 - 14 - b.w, y0 = sy > 0 ? m.y + m.r * 0.7 + 8 : m.y - m.r * 0.7 - 8 - b.h, x = Math.max(L.pad, Math.min(L.w - L.pad - b.w, x0)), y = Math.max(L.pad + 34, Math.min(L.film.y + L.film.h - b.h, y0));
        let bad = tight * 6 + (Math.abs(x - x0) + Math.abs(y - y0)) * 0.6 + (sy > 0 ? 2 : 0);
        marks.forEach(q => { const dx = Math.max(x - q.x, 0, q.x - x - b.w), dy = Math.max(y - q.y, 0, q.y - y - b.h), d = Math.hypot(dx, dy); if (d < q.r) bad += (q.r - d) * 3; });
        if (y < L.pad + 54 && (x < L.w * 0.34 || x + b.w > L.w * 0.66)) bad += 60;                 // the corners have words of their own
        spots.forEach(q => { if (q[0] > x - 26 && q[0] < x + b.w + 26 && q[1] > y - 16 && q[1] < y + b.h + 16) bad += 40; });
        if (!best || bad < best.bad) best = { bad, key, b, dx: x - m.x, dy: y - m.y, sx, sy };
      })));
      stand = best;
    }
    const b = stand.b, bx = Math.max(L.pad, Math.min(L.w - L.pad - b.w, m.x + stand.dx)), by = m.y + stand.dy;
    ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(m.x + stand.sx * 0.7 * m.r, m.y + stand.sy * 0.7 * m.r); ctx.lineTo(stand.sx > 0 ? bx + 12 : bx + b.w - 12, stand.sy > 0 ? by : by + b.h); ctx.stroke();
    ctx.fillStyle = 'rgba(8,20,34,.92)'; panel(bx, by, b.w, b.h, 8); ctx.fill(); ctx.strokeStyle = 'rgba(125,211,252,.55)'; ctx.lineWidth = 1; ctx.stroke();
    b.lines.forEach((l, i) => put(l, bx + 10, by + size + 3 + i * (size + 4), '600 ' + size + 'px ' + SANS, INK)); ctx.restore();
  }
  function panel(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  /* The ECG, and the Doppler over it on the same clock. Both are swept: a gap runs ahead of now. */
  let lead = null;
  function traces(L) {
    const n = span(), e = L.ecg, low = heart.low, x = e.x + mod(t, n) / n * e.w, mid = e.y + e.h * 0.70, gain = e.h * 0.58;
    const beat = H.beat(H.CASES[now.id] ? now.id : 'normal');
    const liveLead = !!(beat && beat.ch.eV);
    const leadAt = f => liveLead ? 0.12 * H.read(beat, 'eA', f) + 1.05 * H.read(beat, 'eV', f) : H.ecg(mod(f, 1), low);
    const key = [e.x, e.y, e.w, e.h, n, low, liveLead ? beat.hr : 75, liveLead ? beat.rhythm : 'sinus', liveLead ? beat.ch.eV.hi : 0].join();
    if (!lead || lead.key !== key) {                       // each beat sampled at the same moments, or their peaks would differ
      const path = new win.Path2D(); for (let i = 0, N = n * 160; i <= N; i++) path.lineTo(e.x + i / N * e.w, mid - leadAt(i / 160) * gain); lead = { key, path };
    }
    ctx.save(); ctx.strokeStyle = LINE; ctx.lineWidth = 1.7; ctx.lineJoin = 'round'; ctx.stroke(lead.path); ctx.fillStyle = GROUND; ctx.fillRect(x + 2, e.y - 4, 12, e.h + 10); ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x, mid - leadAt(t) * gain, 3.4, 0, 7); ctx.fill();
    if (split > 0.02) {
      const d = L.dop, k = ease(split), s = stripOf(Math.round(d.w), Math.round(d.h)), R = s.R, Y = v => d.y + (R.up - v) / (R.up - R.down) * d.h, X = at => d.x + mod(at, n) / n * d.w; ctx.globalAlpha = k;
      ctx.drawImage(s.c, d.x, d.y, d.w, d.h); ctx.strokeStyle = FAINT; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(d.x, Y(0)); ctx.lineTo(d.x + d.w, Y(0)); ctx.stroke();
      const every = Math.max(1, Math.ceil(16 / (R.step / (R.up - R.down) * d.h))); for (let i = Math.round(R.down / R.step); i <= Math.round(R.up / R.step); i++) { if (i % every) continue; const v = i * R.step, y = Y(v); ctx.strokeStyle = FAINT; ctx.beginPath(); ctx.moveTo(d.x + d.w, y); ctx.lineTo(d.x + d.w + 4, y); ctx.stroke(); if (y > d.y + 4 && y < d.y + d.h - 1) put(R.step < 1 ? v.toFixed(1) : String(v), d.x + d.w + 7, y + 4, '500 10px ' + MONO, DIM); }
      put(s.T.unit, d.x + d.w + 30, d.y + 6, '500 10px ' + SANS, DIM, 'right');
      if (s.say.slope) { const b = s.say.slope, len = 0.42; ctx.strokeStyle = MARK; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(X(b.t), Y(b.v)); ctx.lineTo(X(b.t) + len / n * d.w, Y(b.v + b.per * len)); ctx.stroke(); }
      ctx.fillStyle = GROUND; ctx.fillRect(X(t) + 1, d.y, Math.max(0, Math.min(10, d.x + d.w - X(t) - 1)), d.h); ctx.strokeStyle = 'rgba(232,240,248,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(t), d.y); ctx.lineTo(X(t), d.y + d.h); ctx.stroke();
      ctx.font = '600 12px ' + SANS; ctx.fillStyle = 'rgba(3,6,11,.72)'; ctx.fillRect(d.x + 2, d.y + 3, ctx.measureText(s.T.name).width + 9, 17); put(s.T.name, d.x + 6, d.y + 15, '600 12px ' + SANS, INK);
      s.say.marks.forEach(m => { const mx = X(m.t), my = Y(m.v), up = m.v >= 0; ctx.strokeStyle = MARK; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(mx - 5, my); ctx.lineTo(mx + 5, my); ctx.moveTo(mx, my - 5); ctx.lineTo(mx, my + 5); ctx.stroke(); put(m.text, Math.min(d.x + d.w - 26, mx + 8), Math.max(d.y + 12, Math.min(d.y + d.h - 3, up ? my - 5 : my + 14)), '600 12px ' + MONO, INK); });
    }
    ctx.restore();
  }
  function phase() {
    const b = H.beat(H.CASES[now.id] ? now.id : 'normal'), f = mod(t, 1);
    if (H.read(b, 'zav', t) > 0.06) return 'Ejection'; if (H.read(b, 'zmv', t) > 0.06) return f < 0.24 ? 'Atrial kick' : f < 0.84 && f > 0.6 ? 'Rapid filling' : 'Filling';
    return f < 0.45 ? 'Contraction' : 'Relaxation';
  }

  function draw() {
    if (!box.w) return; const from = win.performance.now(), L = layout(), own = H.state(now.id, t, now.set);
    heart = morph < 1 && before ? H.blend(before, own, ease(morph)) : own;
    const pose = H.pose(now.view, heart), beatMs = now.beatMs || BEAT, G = machine.draw(pose, px, { frame: Math.round(t * beatMs / FRAME), colour: now.mode === 'colour', still: !playing || held, reveal: sweep < 1 ? ease(sweep) : 1, gain: now.gain || 1 });
    fctx.putImageData(image, 0, 0); ctx.setTransform(box.dpr, 0, 0, box.dpr, 0, 0); ctx.fillStyle = GROUND; ctx.fillRect(0, 0, L.w, L.h);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(film, L.film.x, L.film.y, L.film.w, L.film.h);
    /* The sector's own edge, so the fan ends on a line and not in a fade. */
    { const z = L.film.w / W, x = L.film.x + G.ox * z, y = L.film.y + G.oy * z, r = G.depth * G.px * z; ctx.save(); ctx.strokeStyle = 'rgba(176,196,214,.62)'; ctx.lineWidth = 1.35; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, Math.PI / 2 - Scan.HALF, Math.PI / 2 + Scan.HALF); ctx.closePath(); ctx.stroke(); ctx.restore(); }
    if (sweep < 1) { const a = (ease(sweep) * 2 - 1) * Scan.HALF, z = L.film.w / W, x = L.film.x + G.ox * z, y = L.film.y + G.oy * z, r = G.depth * G.px * z; ctx.strokeStyle = 'rgba(125,211,252,.75)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(a) * r, y + Math.cos(a) * r); ctx.stroke(); }
    write(L, G, pose); traces(L); dirty = false; if (env.moved) env.moved(state()); cost = cost * 0.8 + (win.performance.now() - from) * 0.2;
  }
  /* What the picture is, for a reader who does not see it. Said when what it shows is changed, and not at every frame: a trace
     is read from end to end for it. */
  function name() {
    const say = [now.place, now.title, now.mode === 'doppler' ? S.TRACES[now.trace].name + ', ' + S.read(now.id, now.trace, root.Echo).note : now.sign ? now.sign.say : ''].filter(Boolean).join('. ');
    if (say !== spoken) { spoken = say; canvas.setAttribute('aria-label', 'Simulated echocardiogram. ' + say); }
  }

  /* ── the clock ── */
  const busy = () => morph < 1 || sweep < 1 || split !== (now.mode === 'doppler' ? 1 : 0);
  const wake = () => { if (!raf && host && seen && (dirty || busy() || (playing && !held))) raf = win.requestAnimationFrame(tick); };
  function tick(ts) {
    raf = 0; if (!host || !doc.documentElement.contains(canvas)) { host = null; return; }
    if (ts < last) last = drew = 0;                         // a clock set back, as a test's is, is a clock started again
    const dt = Math.min(100, last ? ts - last : FRAME);
    if (ts - drew < Math.max(FRAME, cost * 2) - 4 && !dirty) { raf = win.requestAnimationFrame(tick); return; }
    last = ts; drew = ts;
    if (playing && !held) t = mod(t + dt / (now.beatMs || BEAT) * speed, 60);
    morph = Math.min(1, morph + dt / MORPH); sweep = Math.min(1, sweep + dt / SWEEP);
    const to = now.mode === 'doppler' ? 1 : 0; split = split < to ? Math.min(to, split + dt / SPLIT) : Math.max(to, split - dt / SPLIT);
    if (morph === 1) before = null;
    draw(); wake();
  }
  function idle() { last = 0; }                             // the clock does not count the time it was stopped for
  const tell = () => { if (env.changed) env.changed(state()); };
  const state = () => ({ t, playing, speed, phase: phase(), beats: span(), drawing: !!raf, shown: Object.assign({}, now) });
  /* The R wave, and the moment the left ventricle is smallest, in the beat it is in: a heart the breath changes is five beats
     long, each its own. */
  function stop(which) {
    const b = H.beat(H.CASES[now.id] ? now.id : 'normal'), a = b.ch.vlv.a, N = b.n / b.beats, from = Math.floor(t) % b.beats * N; let i = from;
    for (let k = from + 1; k < from + N; k++) if (a[k] < a[i]) i = k;
    if (playing) { playing = false; idle(); } seek(Math.floor(t) + (which === 'empty' ? (i - from) / N : R_WAVE));
  }

  function show(o) {
    const was = Object.assign({}, now), still = env.reduced(); Object.assign(now, o);
    const other = was.id !== now.id || JSON.stringify(was.set || null) !== JSON.stringify(now.set || null);
    if (was.view !== now.view && host) { sweep = still ? 1 : 0; morph = 1; before = null; }
    else if (other && heart && host) { before = heart; morph = still ? 1 : 0; }
    if (still || !host) split = now.mode === 'doppler' ? 1 : 0;
    /* A sign's own moment, when it is the sign just chosen. After that the place in the beat is the reader's: the outline, the
       colour, or the screen drawn again leaves the picture where they stopped it. */
    if (o.at !== undefined && was.sign !== now.sign && !playing) t = o.at;
    name(); dirty = true; wake();
  }
  function play(on) { if (playing === !!on) return; playing = !!on; idle(); dirty = true; wake(); tell(); }
  function seek(x) { t = mod(x, 60); dirty = true; wake(); tell(); }

  /* ── its size, and whether it can be seen ── */
  function measure() {
    if (!host) return; const w = host.clientWidth, h = host.clientHeight, dpr = Math.min(win.devicePixelRatio || 1, 2); if (!w || !h) return;
    if (w === box.w && h === box.h && dpr === box.dpr) return;
    box = { w, h, dpr }; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); dirty = true;
    if (!raf) draw();                                       // now, not a frame later: a resized canvas is an empty one
  }
  const sizes = win.ResizeObserver ? new win.ResizeObserver(measure) : null;
  const sight = win.IntersectionObserver ? new win.IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; if (seen) { idle(); dirty = true; wake(); } else if (raf) { win.cancelAnimationFrame(raf); raf = 0; } }) : null;
  if (!sizes) win.addEventListener('resize', measure);
  const onVis = () => { if (doc.hidden) { if (raf) { win.cancelAnimationFrame(raf); raf = 0; } } else if (host && seen) { idle(); dirty = true; wake(); } };
  doc.addEventListener('visibilitychange', onVis);
  function attach(el) {
    if (host === el && el.contains(canvas)) { dirty = true; wake(); return; }
    if (sizes) sizes.disconnect(); if (sight) sight.disconnect();
    if (!host) { if (env.reduced()) playing = false; else sweep = 0; }     // the first picture, and the first after another screen: swept in, or still where that was asked for since
    drop(); host = el; seen = true; el.appendChild(canvas); idle(); measure(); if (sizes) sizes.observe(el); if (sight) sight.observe(canvas); dirty = true; wake();
  }
  function detach() { drop(); if (raf) win.cancelAnimationFrame(raf); raf = 0; if (sizes) sizes.disconnect(); if (sight) sight.disconnect(); host = null; if (canvas.parentNode) canvas.parentNode.removeChild(canvas); }

  /* ── the finger ── */
  let grip = null;
  const drop = () => { grip = null; held = false; };        // a canvas that is moved loses its finger, and is never told that it lifted
  canvas.addEventListener('pointerdown', e => { if (e.button) return; grip = { id: e.pointerId, x: e.clientX, y: e.clientY, t, moved: false }; });
  canvas.addEventListener('pointermove', e => {
    if (!grip || e.pointerId !== grip.id) return; const dx = e.clientX - grip.x, dy = e.clientY - grip.y;
    if (!held) { if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return; if (Math.abs(dy) >= Math.abs(dx)) { grip = null; return; } held = true; grip.moved = true; grip.x = e.clientX; try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* a pointer already gone */ } return; }
    seek(grip.t + dx / Math.max(1, box.w) * span());
  });
  const let_go = e => { if (!grip || e.pointerId !== grip.id) return; const tapped = !grip.moved && e.type === 'pointerup'; grip = null; if (held) { held = false; idle(); dirty = true; wake(); } else if (tapped) play(!playing); };
  canvas.addEventListener('pointerup', let_go); canvas.addEventListener('pointercancel', let_go);

  return { canvas, attach, detach, show, play, seek, stop, state, speed(n) { speed = n; tell(); } };
}

root.EchoView = { create, MORPH, SWEEP, SPLIT };
})(typeof window !== 'undefined' ? window : module.exports);
