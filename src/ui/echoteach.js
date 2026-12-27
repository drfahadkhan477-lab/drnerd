/* ═════════════════════════════════════════════
   echoteach.js (ui) — the teaching tab: the snapshot and its explanation, offline.

   Markup only until the cath solve has finished; EchoCathUI.mount then asks
   paint() to write the explanation. Nothing is sent to Apex from this tab.

   ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function heartOf(s) { return root.EchoCathUI ? root.EchoCathUI.heartOf(s) : ((s && (s.pathCase || s.disease)) || 'normal'); }
function overOf(s) {
  return root.EchoUI ? root.EchoUI.physioOf(s) : { hr: 75, preload: 1, afterload: 1, contractility: 1, rhythm: 'sinus', seed: 1 };
}
function bodyHtml(state) {
  const s = state || {}, id = heartOf(s);
  const snap = root.EchoTeach.snapshot(id, overOf(s));
  const lines = root.EchoTeach.explain(snap);
  return '<h2>' + esc(snap.name) + '</h2>' +
    '<p>Read from the model on this device. Nothing here is a diagnosis, and nothing is sent to Apex from this tab.</p>' +
    '<ol class="echo-teach-lines">' + lines.map(function (line) { return '<li>' + esc(line) + '</li>'; }).join('') + '</ol>' +
    '<ul class="echo-teach-limits">' + snap.limits.map(function (line) { return '<li>' + esc(line) + '</li>'; }).join('') + '</ul>';
}
function html(state) {
  return '<div class="echo-teach"><div class="echo-teach-out">' + bodyHtml(state) + '</div></div>';
}
function paint(doc, state) {
  const out = doc.querySelector('.echo-teach-out');
  if (out) out.innerHTML = bodyHtml(state);
}
function mount() { /* EchoCathUI.mount solves, then paints this tab. */ }

root.EchoTeachUI = { html, paint, mount, bodyHtml };
})(typeof window !== 'undefined' ? window : this);
