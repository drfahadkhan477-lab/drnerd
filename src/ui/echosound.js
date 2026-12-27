/* ═════════════════════════════════════════════
   echosound.js (ui) — Listen plays the sounds EchoSound renders for the heart
   on the screen. Leaving Echo stops them. Circulation is not loaded.

   ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

let ctx = null, node = null, page = null;

function heartOf(s) {
  s = s || {};
  if (s.tab === 'cath' || s.tab === 'teach') return s.pathCase || s.disease || 'normal';
  return s.disease || 'normal';
}
function stop() {
  if (node) { try { node.stop(); } catch (_) {} node = null; }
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
  return true;
}
function tap(e) {
  const b = e.target && e.target.closest ? e.target.closest('[data-echo-listen]') : null;
  if (!b || !page) return;
  const on = b.getAttribute('aria-pressed') === 'true';
  if (on) { stop(); b.setAttribute('aria-pressed', 'false'); b.textContent = 'Listen'; return; }
  if (play(heartOf(page.env.echo()))) { b.setAttribute('aria-pressed', 'true'); b.textContent = 'Stop sounds'; }
}
function mount(doc, env) {
  if (!page) { page = { doc: doc, env: env }; doc.addEventListener('click', tap); }
  page.doc = doc; page.env = env;
  if (env.screen() !== 'echo') stop();
}

root.EchoSoundUI = { mount, play, stop, heartOf };
})(typeof window !== 'undefined' ? window : this);
