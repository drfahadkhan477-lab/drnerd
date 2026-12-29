/* ═════════════════════════════════════════════
   figcalipers.js — time calipers over a figure opened full size (design review, December 2026): two upright lines, the time
   between them, and the rate it would be from R to R.

     scale(gap, boxes)     milliseconds for the whole width of the picture, from lines set on that many large boxes
     read(gap, scale)      what the lines measure: { ms, rate }, or null before a scale is set. ms to the nearest 10, a
                           quarter of a small box, which is as fine as an eye reads a tracing; rate, a minute, only for
                           200 ms to 3 s, where it could be one
     say(r)                that in words
     mount(ps)             the calipers for the open PhotoSwipe viewer: { toggle(), on() }

   WHAT IT KEEPS TO:

     1. The scale is the reader's own. A picture says nothing of its scale, so nothing is measured until the lines are set
        on one large box or five and that is said. A large box is taken as 200 ms, which is so at 25 mm/s, and the panel
        says 25 mm/s wherever it says a time.
     2. A line is a place on the picture, a fraction of its width, not of the screen: zoomed or turned, it stays on its wave
        and the scale holds.
     3. Each figure of a set has its own lines and scale, kept while the viewer is open and no longer.
     4. A line is dragged from anywhere near it, by as much as the finger moves, so the finger need not cover it. The bar
        between the lines moves both, to march an interval along a strip.
     5. While they are on, a drag is theirs and not the viewer's: zoom with + and − . Escape on a line puts them away,
        and does not close the figure.

   What is read of the viewer: currIndex, currSlide.content.element (the picture), element and on(). Safari 13.4 is the
   floor (README). Held by tests/verify-figcalipers-pure.js; tests/verify-figzoom.js uses them on the real viewer.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';
const BOX = 200, NEAR = 24;

const scale = (gap, boxes) => (gap > 0 ? boxes * BOX / gap : 0);
function read(gap, ms) {
  if (!ms || !(gap > 0)) return null;
  const t = gap * ms;
  return { ms: Math.round(t / 10) * 10, rate: t >= 200 && t <= 3000 ? Math.round(60000 / t) : null };
}
const say = r => r.ms + ' ms' + (r.rate ? ' · ' + r.rate + ' a minute if R to R' : '');
const hold = v => Math.max(0, Math.min(1, v));

function mount(ps) {
  const sets = {};
  let layer = null, lines, bar, out, ways, again, drag = null, raf = 0, still = 0, was = '';
  const picture = () => { const s = ps.currSlide, el = s && s.content && s.content.element; return el && el.tagName === 'IMG' ? el : null; };
  const set = () => sets[ps.currIndex];
  const gap = m => Math.abs(m.b - m.a);

  function place() {                                     // in the part of the picture that is on screen
    const img = picture(), r = img.getBoundingClientRect(), w = document.documentElement.clientWidth;
    if (!r.width) return;                                // a picture still being decoded is not laid out: follow() asks again
    const l = Math.max(0, r.left), wide = Math.min(w, r.right) - l, at = f => hold((l + wide * f - r.left) / r.width);
    const old = set(), seen = v => { const x = r.left + v * r.width; return x >= 0 && x <= w; };
    if (old && seen(old.a) && seen(old.b)) return;
    sets[ps.currIndex] = { a: at(.4), b: at(.6), scale: old ? old.scale : 0 };
  }
  function paint() {
    const img = picture(), m = set();
    if (!layer || !img || !m) return;
    const r = img.getBoundingClientRect(), box = layer.getBoundingClientRect(), foot = out.parentNode.getBoundingClientRect().top;
    const top = Math.max(r.top, box.top) - box.top, end = Math.min(r.bottom, foot - 8) - box.top, tall = Math.max(0, end - top);
    const x = v => r.left - box.left + v * r.width, got = read(gap(m), m.scale);
    [m.a, m.b].forEach((v, i) => {
      const el = lines[i];
      el.style.left = x(v) + 'px'; el.style.top = top + 'px'; el.style.height = tall + 'px';
      el.setAttribute('aria-valuenow', String(Math.round(v * 100)));
      el.setAttribute('aria-valuetext', got ? say(got) : Math.round(v * 100) + '% across the figure');
    });
    bar.style.left = x(Math.min(m.a, m.b)) + 'px'; bar.style.width = gap(m) * r.width + 'px'; bar.style.top = top + tall * .85 + 'px';   // low, where a trace's baseline seldom is
    out.textContent = got ? say(got) + ' · at 25 mm/s' : 'Set the lines on the edges of one large box, or of five, then say which.';
    ways.forEach(b => { b.hidden = !!m.scale; }); again.hidden = !m.scale;
    was = [r.left, r.top, r.width, r.height].join();
  }
  /* The viewer glides to a new zoom; the lines follow until the picture has been still a few frames,
     and wait for one not laid out yet. */
  function follow() {
    raf = 0;
    if (!layer) return;
    const img = picture(); if (img && !set()) place();
    const r = img && img.getBoundingClientRect(), now = r ? [r.left, r.top, r.width, r.height].join() : '';
    if (now !== was) { still = 0; paint(); was = now; } else still++;
    if (still < 20 || (r && !r.width)) raf = requestAnimationFrame(follow);
  }
  function kick() { if (!layer) return; still = 0; if (!raf) raf = requestAnimationFrame(follow); }

  function shift(which, by) {
    const m = set();
    if (which === 2) { const lo = Math.min(m.a, m.b), hi = Math.max(m.a, m.b), d = Math.max(-lo, Math.min(1 - hi, by)); m.a += d; m.b += d; }
    else { const k = which ? 'b' : 'a'; m[k] = hold(m[k] + by); }
    paint();
  }
  function down(ev) {
    if (ev.button || drag || !set() || (ev.target.closest && ev.target.closest('.figv-read'))) return;
    const r = picture().getBoundingClientRect(), m = set(), a = r.left + m.a * r.width, b = r.left + m.b * r.width, x = ev.clientX;
    const mid = bar.getBoundingClientRect(), y = mid.top + mid.height / 2, inside = Math.min(x - Math.min(a, b), Math.max(a, b) - x);
    const which = Math.abs(ev.clientY - y) <= NEAR && inside > Math.min(NEAR, Math.abs(b - a) / 3) ? 2 : Math.abs(x - b) < Math.abs(x - a) ? 1 : 0;
    drag = { id: ev.pointerId, x, which, w: r.width };
    try { layer.setPointerCapture(ev.pointerId); } catch (_) { /* the pointer has already gone */ }
    ev.preventDefault();
  }
  function move(ev) { if (!drag || ev.pointerId !== drag.id) return; const d = (ev.clientX - drag.x) / drag.w; drag.x = ev.clientX; shift(drag.which, d); }
  function up(ev) { if (drag && ev.pointerId === drag.id) drag = null; }
  function key(ev) {
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); toggle(); return; }
    const i = lines.indexOf(ev.target), dir = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[ev.key];
    if (i < 0 || !dir || !set()) return;
    ev.preventDefault(); ev.stopPropagation();           // the viewer's arrows turn to the next figure
    shift(i, dir * (ev.shiftKey ? 10 : 1) / picture().getBoundingClientRect().width);
  }
  const button = () => ps.element.querySelector('.pswp__button--figv-cal');
  function off() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0; drag = null;
    if (layer) layer.remove();
    layer = null;
    ps.element.classList.remove('figv-measuring');
    const b = button(); if (b) b.setAttribute('aria-pressed', 'false');
  }
  function toggle() {
    if (layer) { off(); const b = button(); if (b) b.focus({ preventScroll: true }); return; }
    if (!picture()) return;                              // a figure that would not load
    layer = document.createElement('div');
    layer.className = 'figv-cal';
    layer.innerHTML = '<div class="figv-line" tabindex="0" role="slider" aria-label="First line" aria-valuemin="0" aria-valuemax="100"></div>'
      + '<div class="figv-line" tabindex="0" role="slider" aria-label="Second line" aria-valuemin="0" aria-valuemax="100"></div><div class="figv-bar" aria-hidden="true"></div>'
      + '<div class="figv-read" role="group" aria-label="Calipers"><p class="figv-ms"></p>'
      + '<button type="button" data-boxes="1">1 large box</button><button type="button" data-boxes="5">5 large boxes</button><button type="button" data-boxes="0">Set the scale again</button></div>';
    ps.element.appendChild(layer);
    ps.element.classList.add('figv-measuring');
    lines = Array.from(layer.querySelectorAll('.figv-line')); bar = layer.querySelector('.figv-bar'); out = layer.querySelector('.figv-ms');
    const all = Array.from(layer.querySelectorAll('button')); ways = all.slice(0, 2); again = all[2];
    all.forEach(b => b.addEventListener('click', () => { const m = set(), n = Number(b.dataset.boxes); if (!m) return; m.scale = n ? scale(gap(m), n) : 0; paint(); (n ? again : ways[0]).focus({ preventScroll: true }); }));
    layer.addEventListener('pointerdown', down); layer.addEventListener('pointermove', move);
    layer.addEventListener('pointerup', up); layer.addEventListener('pointercancel', up); layer.addEventListener('keydown', key);
    const b = button(); if (b) b.setAttribute('aria-pressed', 'true');
    place(); paint(); kick(); lines[0].focus({ preventScroll: true });
  }
  ps.on('change', () => { if (!layer) return; drag = null; if (picture()) { place(); paint(); kick(); } else off(); });
  ['zoomPanUpdate', 'beforeZoomTo', 'resize'].forEach(k => ps.on(k, kick));
  ps.on('destroy', off);
  return { toggle, on: () => !!layer };
}

root.FigCalipers = { BOX, scale, read, say, mount };
})(typeof window !== 'undefined' ? window : this);
