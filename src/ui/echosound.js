/* ═════════════════════════════════════════════
   echosound.js (ui) — Listen plays the sounds EchoSound renders for the heart
   on the screen. Leaving Echo, hiding the page, or changing the heart stops
   them and suspends the audio context. Circulation is not loaded.

   ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

let ctx = null, node = null, page = null, heard = null, beat = null;

function heartOf(s) {
  s = s || {};
  if (root.EchoUI && root.EchoUI.asking && root.EchoUI.asking(s)) return root.EchoUI.heartOf(s);
  if (s.tab === 'cath' || s.tab === 'teach') return s.pathCase || s.disease || 'normal';
  return s.disease || 'normal';
}
function stop() {
  if (node) { try { node.stop(); } catch (_) {} node = null; }
  heard = beat = null;
}
function park() {
  /* WebKit can still be suspended, or mid-resume, when the page hides.
     Ask for suspend unless the context is already closed. */
  if (!ctx || !ctx.suspend || ctx.state === 'closed') return;
  try { ctx.suspend(); } catch (_) {}
}
function hush() {
  stop();
  park();
  if (!page) return;
  const b = page.doc.querySelector('[data-echo-listen]');
  if (!b) return;
  b.setAttribute('aria-pressed', 'false');
  b.textContent = 'Listen';
}
function play(id) {
  const AC = root.AudioContext || root.webkitAudioContext;
  if (!AC || !root.EchoSound) return false;
  stop();
  if (!ctx) ctx = new AC();
  const rendered = root.EchoSound.render(id || 'normal');
  const buf = ctx.createBuffer(1, rendered.samples.length, rendered.rate);
  buf.getChannelData(0).set(rendered.samples);
  node = ctx.createBufferSource();
  node.buffer = buf;
  node.loop = true;
  node.connect(ctx.destination);
  if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
  node.start();
  heard = id || 'normal'; beat = beatOf(heard);
  return true;
}
const beatOf = id => root.EchoHeart ? root.EchoHeart.beat(id) : null;
/* The sound is of one beat of one heart. When either is another now, by a redraw or by a control, it stops; when neither is, the
   button a redraw wrote again says what is still playing. */
function sync() {
  if (!node || !page) return;
  if (heard !== heartOf(page.env.echo()) || beat !== beatOf(heard)) { hush(); return; }
  const b = page.doc.querySelector('[data-echo-listen]');
  if (b) { b.setAttribute('aria-pressed', 'true'); b.textContent = 'Stop sounds'; }
}
function onHide() { if (page && page.doc.hidden) hush(); }
function tap(e) {
  const b = e.target && e.target.closest ? e.target.closest('[data-echo-listen]') : null;
  if (!b || !page) return;
  const on = b.getAttribute('aria-pressed') === 'true';
  if (on) { hush(); return; }
  if (play(heartOf(page.env.echo()))) { b.setAttribute('aria-pressed', 'true'); b.textContent = 'Stop sounds'; }
}
function mount(doc, env) {
  if (!page) {
    page = { doc: doc, env: env };
    doc.addEventListener('click', tap);
    doc.addEventListener('visibilitychange', onHide);
    if (doc.defaultView) doc.defaultView.addEventListener('pagehide', hush);
  }
  page.doc = doc; page.env = env;
  if (env.screen() !== 'echo') { hush(); return; }
  /* A redraw writes Listen again. The loop has to stop with the heart it
     was rendered for, or the new picture keeps the old murmur. */
  sync();
}

root.EchoSoundUI = { mount, sync, play, stop, heartOf, playing: function () { return !!node; } };
})(typeof window !== 'undefined' ? window : this);
