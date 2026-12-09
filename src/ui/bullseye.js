/* ═════════════════════════════════════════════
   bullseye.js — mastery as a polar map, on the home screen's Mastery door.

   The cardiologist's bullseye, one segment per chapter, in the chapter's colour: the faint track is the
   chapter, the lighter fill how much of it has been seen, the solid fill how much is mastered (FSRS's own
   estimate of what would be recalled today, as the Brain page shows it). The centre is one chapter, the
   middle ring about two fifths of the rest, the outer ring the remainder.

   It is live: drawn each time Home is, the fills ease from what was last shown to what is true now, so an
   answer given elsewhere is seen landing when Home comes back; a light sweeps the rings while it is on screen.
   It is drawn at the screen's own pixel density. It draws only inside an animation frame, stops while the page
   is hidden or the canvas is out of view (tests/verify-frames.js), and with Reduce Motion it is drawn once, still.

     layout(n)                  the segments for n chapters: {ring, a0, a1, r0, r1}, radii as fractions of the
                                radius, angles in radians from twelve o'clock, clockwise
     mount(canvas, env)         draw it, and keep it drawn; returns {destroy}
       env.data()               [{name, m, seen, color}] for each chapter: m and seen in [0,1]
       env.reduced()            whether motion is to be kept still
       env.dark()               whether the theme is dark, for the track's strength
       env.root                 window (requestAnimationFrame, devicePixelRatio, IntersectionObserver, document)
     cssColor(v)                a chapter's colour, a token resolved to the theme's value (app/systole.html's cssColor)
     mountHome(env)             Home's bullseye on #homeBullseye, the last one destroyed first (the page's
                                mountBullseye, over HERO_ENV; roadmap E1, part 7t)

   tests/verify-bullseye-pure.js holds the layout and the drawing's rules.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const TAU = Math.PI * 2, FALLBACK = 'teal';   // the CSS keyword, for a colour the canvas cannot read
/* What was last shown, by chapter, so the next mount eases from it rather than from nothing. */
const shown = new Map();

function layout(n){
  n = Math.max(0, n | 0);
  if (!n) return [];
  const rings = [];
  rings.push({ ring: 0, count: 1, r0: 0, r1: 0.27 });
  const rest = n - 1;
  if (rest > 0) {
    const mid = rest >= 4 ? Math.round(rest * 0.4) : 0, out = rest - mid;
    if (mid) rings.push({ ring: 1, count: mid, r0: 0.31, r1: 0.62 });
    rings.push({ ring: mid ? 2 : 1, count: out, r0: mid ? 0.66 : 0.31, r1: 1 });
  }
  const segs = [];
  for (const R of rings) {
    for (let i = 0; i < R.count; i++) {
      const a0 = R.count === 1 ? 0 : (i / R.count) * TAU, a1 = R.count === 1 ? TAU : ((i + 1) / R.count) * TAU;
      segs.push({ ring: R.ring, a0, a1, r0: R.r0, r1: R.r1 });
    }
  }
  return segs;
}
const clamp01 = v => Math.min(1, Math.max(0, Number(v) || 0));
const ease = t => 1 - Math.pow(1 - t, 3);

/* One segment, from radius a to radius b, with a hair of space at its edges so the segments read apart. */
function wedge(ctx, cx, cy, R, s, a, b){
  const gap = s.a1 - s.a0 >= TAU - 1e-6 ? 0 : 0.035;
  const A0 = s.a0 + gap - Math.PI / 2, A1 = s.a1 - gap - Math.PI / 2;
  ctx.beginPath();
  if (s.r0 === 0 && gap === 0) { ctx.arc(cx, cy, Math.max(0, b * R), 0, TAU); return; }
  ctx.arc(cx, cy, Math.max(0, b * R), A0, A1);
  ctx.arc(cx, cy, Math.max(0, a * R), A1, A0, true);
  ctx.closePath();
}

function draw(ctx, w, h, segs, vals, sweep, dark){
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 2;
  segs.forEach((s, i) => {
    const v = vals[i] || { m: 0, seen: 0, color: FALLBACK };
    const span = s.r1 - s.r0, base = s.r0 === 0 ? 0 : s.r0;
    /* A colour the canvas cannot read leaves fillStyle as it was (the last segment's, or the sweep's gradient), so
       the fallback is set first and the chapter's colour over it. */
    ctx.fillStyle = FALLBACK; ctx.fillStyle = v.color;
    ctx.globalAlpha = dark ? 0.3 : 0.2; wedge(ctx, cx, cy, R, s, s.r0, s.r1); ctx.fill();
    ctx.globalAlpha = dark ? 0.55 : 0.45; ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = Math.max(1, R / 60); ctx.stroke();
    if (v.seen > 0) { ctx.globalAlpha = 0.38; wedge(ctx, cx, cy, R, s, s.r0, base + span * v.seen); ctx.fill(); }
    if (v.m > 0) { ctx.globalAlpha = 1; wedge(ctx, cx, cy, R, s, s.r0, base + span * v.m); ctx.fill(); }
  });
  if (sweep != null) {
    /* The light: a thin band of brightness running round the rings, fading behind it. */
    const a = sweep * TAU - Math.PI / 2;
    const g = ctx.createConicGradient ? ctx.createConicGradient(a - 0.9, cx, cy) : null;
    if (g) {
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.14, dark ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.55)');
      g.addColorStop(0.15, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function mount(canvas, env){
  const win = env.root, segs = () => layout(env.data().length);
  let raf = 0, start = 0, visible = true, dead = false, io = null;
  let from = [], to = [];
  const ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) return { destroy(){} };

  function size(){
    const r = canvas.getBoundingClientRect(), dpr = Math.min(win.devicePixelRatio || 1, 3);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return { w, h };
  }
  function targets(){
    const d = env.data();
    to = d.map(c => ({ name: c.name, m: clamp01(c.m), seen: Math.max(clamp01(c.seen), clamp01(c.m)), color: c.color }));
    from = to.map(c => shown.get(c.name) || { m: 0, seen: 0 });
  }
  const DUR = 1200, PERIOD = 7000;
  function frame(now){
    raf = 0;
    if (dead || !visible || win.document.hidden) return;
    if (!start) start = now;
    const k = ease(Math.min(1, (now - start) / DUR));
    const vals = to.map((t, i) => ({ color: t.color, m: from[i].m + (t.m - from[i].m) * k, seen: from[i].seen + (t.seen - from[i].seen) * k }));
    const { w, h } = size();
    draw(ctx, w, h, segs(), vals, ((now - start) % PERIOD) / PERIOD, env.dark());
    if (k >= 1) to.forEach(t => shown.set(t.name, { m: t.m, seen: t.seen }));
    raf = win.requestAnimationFrame(frame);
  }
  function still(){
    const { w, h } = size();
    draw(ctx, w, h, segs(), to, null, env.dark());
    to.forEach(t => shown.set(t.name, { m: t.m, seen: t.seen }));
  }
  function go(){
    if (dead || raf) return;
    if (env.reduced()) { win.requestAnimationFrame(() => { if (!dead) still(); }); return; }
    raf = win.requestAnimationFrame(frame);
  }
  function stop(){ if (raf) { win.cancelAnimationFrame(raf); raf = 0; } }
  const onVis = () => { if (win.document.hidden) stop(); else if (visible) go(); };

  targets();
  win.document.addEventListener('visibilitychange', onVis);
  if (typeof win.IntersectionObserver === 'function') {
    io = new win.IntersectionObserver(es => {
      for (const e of es) visible = e.isIntersecting;
      if (visible) go(); else stop();
    });
    io.observe(canvas);
  }
  go();
  return {
    destroy(){
      dead = true; stop();
      win.document.removeEventListener('visibilitychange', onVis);
      if (io) { io.disconnect(); io = null; }
    }
  };
}

/* ── the Mastery door's bullseye on Home (roadmap E1, part 7t): app/systole.html's cssColor() and mountBullseye(),
   moved as they stood, with the bullseye drawn (homeBull), which only these read. The page keeps each name as one
   line; mountBullseye's over HERO_ENV: CHAPTERS, POOL, S and CH_COLORS by getter, and masteryFor, cssColor and
   themeIsDark as arrows into the page's names. These read the document and the window as the page did. ── */
let homeBull=null;
/* A chapter's colour is a token (var(--chapter-…)), which a canvas cannot read: it is resolved to the theme's value. */
function cssColor(v){
  const tok=name=>getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const m=/^var\((--[\w-]+)\)$/.exec(String(v||'').trim());
  return (m?tok(m[1]):String(v||'').trim())||tok('--teal')||'teal';
}
function mountHome(env){
  if(homeBull){ homeBull.destroy(); homeBull=null; }
  const cv=document.getElementById('homeBullseye'); if(!cv) return;
  homeBull=mount(cv,{root:window,
    data:()=>env.CHAPTERS.filter(ch=>env.POOL.some(q=>q.ch===ch)).map(ch=>{
      const qs=env.POOL.filter(q=>q.ch===ch), seen=qs.filter(q=>env.S.srs[q.id]).length;
      return {name:ch,m:env.masteryFor(ch),seen:qs.length?seen/qs.length:0,color:env.cssColor(env.CH_COLORS[ch])};
    }),
    reduced:()=>!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    dark:()=>typeof env.themeIsDark==='function'&&env.themeIsDark()});
}

root.Bullseye = { layout, mount, draw, wedge, cssColor, mountHome, FALLBACK, _shown: shown };

})(typeof window !== 'undefined' ? window : this);
