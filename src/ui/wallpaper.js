/* ═════════════════════════════════════════════
   wallpaper.js — a live wallpaper behind Home's cards (the owner's choice, December 2026).

     KINDS                        the choices: none, and three scenes
     sync(host, o)                draws the wallpaper o.kind on a canvas inside host (Home's #homePages), or takes it away.
                                  o.active: Home's own page is on screen; o.still: motion is paused or Reduce Motion is on,
                                  so one frame is drawn and nothing moves; o.dark: the theme is drawn dark.
     state()                      what is drawn now, for the suites: kind, running, frames drawn

   The three scenes are drawn here in a 2D canvas, from nothing borrowed: the dusk landscape (its sky follows the
   device's clock), aurora night and fireflies. Each is paced by the time that passed, not by frames, so iPadOS's 30 a
   second in Low Power Mode slows nothing; capped at 30 a second anyway; drawn at a fraction of the screen's pixels,
   because each is soft; and stopped whenever Home is not on screen or the page is hidden. While one is drawn the host
   carries .has-wall, under which Home's cards are solid and blur nothing (home.css): the owner's iPad once had every
   glass surface blurred again each frame by an aurora under it (verify-homepager).

   ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const KINDS = ['none', 'dusk', 'aurora', 'fireflies'];
const FPS = 30;
let cur = null;

function seeded(seed) { return () => (seed = seed * 16807 % 2147483647) / 2147483647; }
/* An offscreen canvas of w by h, drawn once by paint(g), for a scene to stamp each frame instead of drawing it again. */
function layer(w, h, paint) { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); const g = c.getContext('2d'); if (g) paint(g); return c; }

/* Three mountain ridges across the width, the same each time for a given size. */
function ridges(W, H, rnd) {
  return [.5, .62, .76].map((base, li) => {
    const pts = [], n = 60, amp = H * [.12, .1, .08][li], a = rnd() * 9, b = rnd() * 9;
    for (let i = 0; i <= n; i++) { const x = i / n;
      pts.push([x * W, H * base - amp * (Math.sin(x * 7 + a) * .5 + Math.sin(x * 17 + b) * .25 + Math.sin(x * 37 + a * 2) * .1 + .4)]); }
    return pts;
  });
}
function fillRidge(ctx, W, H, pts, colour) {
  ctx.beginPath(); ctx.moveTo(0, H); for (const p of pts) ctx.lineTo(p[0], p[1]); ctx.lineTo(W, H); ctx.closePath();
  ctx.fillStyle = colour; ctx.fill();
}
function starsFor(W, H, rnd) { return Array.from({length: Math.round(W * H / 2600)}, () => ({x: rnd() * W, y: rnd() * H * .5, a: .3 + rnd() * .7})); }

/* The sky's top and foot at an hour of the day (0-24), between set colours. */
const SKY = [[0, '#060A1A', '#141B3A'], [5, '#0E1430', '#3A2A55'], [6.5, '#5B6FA8', '#F4A27A'], [8, '#8EC5F2', '#DCEEFB'],
  [12, '#6FB4EE', '#D2EAFB'], [17, '#7FA8D8', '#F6D3A2'], [18.6, '#4C4A86', '#F08A5D'], [19.6, '#262A5C', '#9B4F72'],
  [21, '#0B1028', '#1E2148'], [24, '#060A1A', '#141B3A']];
function sky(h) {
  let i = 0; while (SKY[i + 1][0] <= h) i++;
  const A = SKY[i], B = SKY[i + 1], k = (h - A[0]) / (B[0] - A[0]);
  const mix = (p, q) => { const P = parseInt(p.slice(1), 16), Q = parseInt(q.slice(1), 16),
    c = sh => Math.round(((P >> sh) & 255) * (1 - k) + ((Q >> sh) & 255) * k); return 'rgb(' + c(16) + ',' + c(8) + ',' + c(0) + ')'; };
  return [mix(A[1], B[1]), mix(A[2], B[2])];
}

const SCENES = {
  /* Mountains and drifting mist under a sky that follows the clock, with stars at night. The theme does not change it. */
  dusk: {
    scale: .5,
    init(s) { const r = seeded(9); s.ridges = ridges(s.W, s.H, r); s.stars = starsFor(s.W, s.H, r); },
    draw(s, t) {
      const W = s.W, H = s.H, ctx = s.ctx, now = new Date(), h = now.getHours() + now.getMinutes() / 60;
      const c = sky(h), g = ctx.createLinearGradient(0, 0, 0, H * .7); g.addColorStop(0, c[0]); g.addColorStop(1, c[1]);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const night = h < 5.5 || h > 20.5 ? 1 : h < 6.5 ? 6.5 - h : h > 19.5 ? h - 19.5 : 0;
      if (night > 0) { ctx.fillStyle = '#FFFFFF';
        for (const st of s.stars) { ctx.globalAlpha = st.a * night * (.7 + .3 * Math.sin(t * 2 + st.x)); ctx.fillRect(st.x, st.y, 1.2, 1.2); }
        ctx.globalAlpha = 1; }
      const day = (h - 6) / 13, up = day > 0 && day < 1, f = up ? day : ((h + 24 - 19) % 24) / 11;
      const bx = W * (.1 + .8 * f), by = H * .62 - Math.sin(Math.PI * f) * H * .45;
      ctx.fillStyle = up ? 'rgba(255,236,190,.95)' : 'rgba(235,240,255,.9)'; ctx.beginPath(); ctx.arc(bx, by, W * (up ? .03 : .02), 0, 7); ctx.fill();
      const dim = 1 - .7 * night;
      s.ridges.forEach((pts, li) => {
        const sh = [[92, 110, 150], [60, 74, 110], [30, 38, 62]][li].map(v => Math.round(v * dim));
        fillRidge(ctx, W, H, pts, 'rgb(' + sh.join(',') + ')');
        if (li < 2) { const mx = ((t * W / (60 + li * 30)) % (W * 1.6)) - W * .3, my = pts[30][1] + H * .04, mg = ctx.createRadialGradient(mx, my, 0, mx, my, W * .35);
          mg.addColorStop(0, 'rgba(255,255,255,' + (.18 * dim + .05) + ')'); mg.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = mg; ctx.fillRect(0, 0, W, H); }
      });
    }
  },
  /* Green and violet curtains over the mountains under the stars; in a light theme, the arctic twilight before them.
     The sky and the mountains are drawn once per size, each curtain's colour fall once, as a strip that every slice of
     the curtain stretches, and the curtains at a third of the scene's size: at four times slower a CPU, a gradient made
     for each slice each frame took the page from 28 frames a second to 18, 19 of its frames over 50 ms (December 2026). */
  aurora: {
    scale: .5,
    init(s) {
      const r = seeded(17), W = s.W, H = s.H, dark = s.dark;
      s.stars = starsFor(W, H, r);
      s.sky = layer(W, H, g => { const gr = g.createLinearGradient(0, 0, 0, H * .75);
        gr.addColorStop(0, dark ? '#030716' : '#5B6FA8'); gr.addColorStop(1, dark ? '#0E1A33' : '#C9B8D8'); g.fillStyle = gr; g.fillRect(0, 0, W, H); });
      const shades = dark ? ['#16213A', '#0E1628', '#070C18'] : ['#7D86AE', '#5E668E', '#3F4566'];
      const rid = ridges(W, H, r);
      s.hills = layer(W, H, g => rid.forEach((pts, li) => fillRidge(g, W, H, pts, shades[li])));
      s.cw = Math.max(16, Math.round(W / 3)); s.ch = Math.max(16, Math.round(H / 3)); s.cur = layer(s.cw, s.ch, () => {});
      s.strips = [['52,211,153', '167,139,250'], ['45,212,191', '244,114,182']].map(([c1, c2]) => layer(1, 128, g => {
        const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(' + c2 + ',0)'); gr.addColorStop(.35, 'rgba(' + c2 + ',.625)'); gr.addColorStop(1, 'rgba(' + c1 + ',1)');
        g.fillStyle = gr; g.fillRect(0, 0, 1, 128); }));
    },
    draw(s, t) {
      const W = s.W, H = s.H, ctx = s.ctx, dark = s.dark;
      ctx.drawImage(s.sky, 0, 0);
      ctx.fillStyle = '#FFFFFF';
      for (const st of s.stars) { ctx.globalAlpha = st.a * (dark ? .9 : .35) * (.7 + .3 * Math.sin(t * 2 + st.x)); ctx.fillRect(st.x, st.y, 1.2, 1.2); }
      /* The curtains, soft by nature, are drawn at a third of the scene's size and laid over it once, added to the sky. */
      const cw = s.cw, ch = s.ch, c = s.cur.getContext('2d'), step = Math.max(2, Math.round(cw / 90));
      c.clearRect(0, 0, cw, ch); c.globalCompositeOperation = 'lighter';
      s.strips.forEach((strip, k) => {
        for (let x = 0; x < cw; x += step) { const u = x / cw, y0 = ch * (.16 + k * .07) + Math.sin(u * 6 + t * .25 + k) * ch * .06 + Math.sin(u * 15 - t * .18) * ch * .025;
          c.globalAlpha = Math.min(1, (dark ? .26 : .16) * (.6 + .4 * Math.sin(u * 23 + t * .9)));
          c.drawImage(strip, x, y0, step, ch * (.22 + .1 * Math.sin(u * 11 + t * .5 + k * 2))); }
      });
      c.globalAlpha = 1;
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(s.cur, 0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(s.hills, 0, 0);
    }
  },
  /* A meadow at night with fireflies wandering and blinking over the grass; in a light theme, the same at dusk. The sky
     and the grass are drawn once per size and one glow is drawn once, which every firefly stamps: a gradient for each
     lit firefly, and every blade of grass stroked again, each frame, took the page from 28 frames a second to 15 at four
     times slower a CPU, 23 of its frames over 50 ms (December 2026). */
  fireflies: {
    scale: .75,
    init(s) {
      const r = seeded(13), W = s.W, H = s.H, dark = s.dark;
      s.flies = Array.from({length: Math.round(W * H / 4500)}, () => ({x: r() * W, y: H * (.35 + r() * .6), a: r() * 6.3, sp: W * (.01 + r() * .02), ph: r() * 9, per: 2.5 + r() * 3}));
      s.meadow = layer(W, H, g => {
        const gr = g.createLinearGradient(0, 0, 0, H);
        gr.addColorStop(0, dark ? '#04070F' : '#5C6B8F'); gr.addColorStop(.7, dark ? '#0B1A1A' : '#C9A27E'); gr.addColorStop(1, dark ? '#0E2214' : '#6E7A52');
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
        g.strokeStyle = dark ? '#06130A' : '#3F4A2C'; g.lineWidth = Math.max(1, W / 500); g.beginPath();
        for (let i = 0; i < W / 3; i++) { const x = i * 3 + r() * 3, h = H * (.06 + r() * .12), lean = (r() - .5) * H * .05;
          g.moveTo(x, H); g.quadraticCurveTo(x + lean * .3, H - h * .6, x + lean, H - h); }
        g.stroke();
      });
      s.rr = Math.max(4, Math.round(W * .018));
      s.glow = layer(s.rr * 2, s.rr * 2, g => { const gr = g.createRadialGradient(s.rr, s.rr, 0, s.rr, s.rr, s.rr);
        gr.addColorStop(0, 'rgba(236,252,140,1)'); gr.addColorStop(1, 'rgba(190,242,100,0)'); g.fillStyle = gr; g.fillRect(0, 0, s.rr * 2, s.rr * 2); });
    },
    draw(s, t, dt) {
      const W = s.W, H = s.H, ctx = s.ctx, k = s.dark ? .9 : .7;
      ctx.drawImage(s.meadow, 0, 0);
      for (const f of s.flies) {
        f.a += Math.sin(t * .7 + f.ph) * .8 * dt; f.x += Math.cos(f.a) * f.sp * dt; f.y += Math.sin(f.a) * f.sp * dt * .6;
        if (f.x < 0) f.x = W; if (f.x > W) f.x = 0; if (f.y < H * .3) f.y = H * .3; if (f.y > H * .98) f.y = H * .98;
        const ph = ((t + f.ph) % f.per) / f.per, on = ph < .4 ? Math.sin(ph / .4 * Math.PI) : 0; if (on <= .01) continue;
        ctx.globalAlpha = on * k; ctx.drawImage(s.glow, f.x - s.rr, f.y - s.rr);
      }
      ctx.globalAlpha = 1;
    }
  },
};

function stop(v) { if (v.raf) cancelAnimationFrame(v.raf); v.raf = 0; v.running = false; }
function frame(v, dt) { if (!v.W || !v.H) return; SCENES[v.kind].draw(v, (root.performance ? performance.now() : Date.now()) / 1000, dt); v.frames++; }
function size(v) {
  const r = v.host.getBoundingClientRect(), k = SCENES[v.kind].scale;
  const W = Math.max(1, Math.round(r.width * k)), H = Math.max(1, Math.round(r.height * k));
  if (W === v.W && H === v.H && v.ready) return;
  v.canvas.width = v.W = W; v.canvas.height = v.H = H; SCENES[v.kind].init(v); v.ready = true;
  if (v.active) frame(v, 0);
}
function loop(v) {
  let last = 0;
  const step = now => {
    if (cur !== v || !v.running) return;
    v.raf = requestAnimationFrame(step);
    if (document.hidden || now - last < 1000 / FPS - 2) return;
    const dt = last ? Math.min(.1, (now - last) / 1000) : 0; last = now; frame(v, dt);
  };
  v.running = true; v.raf = requestAnimationFrame(step);
}
function release() {
  if (!cur) return;
  stop(cur); cur.ro?.disconnect(); cur.canvas.remove(); cur.host.classList.remove('has-wall'); delete cur.host.dataset.wall; cur = null;
}

function sync(host, o) {
  const kind = o && KINDS.indexOf(o.kind) > 0 ? o.kind : 'none';
  if (!host || kind === 'none') { release(); return; }
  if (cur && (cur.host !== host || cur.kind !== kind || cur.dark !== !!o.dark || !cur.canvas.isConnected)) release();
  if (!cur) {
    const canvas = document.createElement('canvas');
    canvas.className = 'home-wall'; canvas.setAttribute('aria-hidden', 'true');
    host.insertBefore(canvas, host.firstChild); host.classList.add('has-wall'); host.dataset.wall = kind;
    cur = {host, canvas, ctx: canvas.getContext('2d'), kind, dark: !!o.dark, frames: 0, running: false, ready: false, W: 0, H: 0};
    const v = cur;
    if (root.ResizeObserver) { v.ro = new ResizeObserver(() => { if (cur === v) size(v); }); v.ro.observe(host); }
  }
  const v = cur;
  v.active = !!o.active;
  size(v);
  if (v.active && !o.still) { if (!v.running) loop(v); }
  else { const was = v.running; stop(v); if (v.active && (was || !v.frames)) frame(v, 0); }
}

function state() { return cur ? {kind: cur.kind, running: cur.running, frames: cur.frames, dark: cur.dark} : {kind: 'none', running: false, frames: 0}; }

root.Wallpaper = { KINDS, sync, state };
})(typeof window !== 'undefined' ? window : this);
