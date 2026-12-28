/* ═════════════════════════════════════════════
   echocath.js (ui) — the cath-lab panel: markup, then the traces once Circulation is there.

   Strings out of html(). mount() loads the engine only when the cath lab or the
   teaching tab is on the screen, solves EchoCath, and draws the kept beat.
   Reference at rest does not come through here, so a first Echo visit still
   leaves Circulation unloaded.

   ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

let page = null, busy = '';

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function num(v, p) {
  return typeof v === 'number' && isFinite(v) ? v.toFixed(p == null ? 0 : p) : '—';
}
function heartOf(s) {
  s = s || {};
  return s.pathCase || s.disease || 'normal';
}
/* An unknown heart still being asked is not named here, nor is another shown for it. */
function unnamed(s) { return !!(root.EchoUI && root.EchoUI.asking && root.EchoUI.asking(s)); }
function overOf(s) {
  return root.EchoUI ? root.EchoUI.physioOf(s) : { hr: 75, preload: 1, afterload: 1, contractility: 1, rhythm: 'sinus', seed: 1 };
}
function picksHtml(s) {
  const on = heartOf(s), list = root.EchoPath.TIER1;
  return '<div class="echo-list" role="list">' + list.map(function (d) {
    const drawn = d.drawn ? '' : ' echo-pick-cath';
    return '<button type="button" class="echo-pick' + (d.id === on ? ' on' : '') + drawn + '" data-echo-path="' + esc(d.id) + '" aria-pressed="' + (d.id === on ? 'true' : 'false') + '">' + esc(d.name) + (d.drawn ? '' : ' · catheter') + '</button>';
  }).join('') + '</div>';
}
function row(label, value, unit) {
  return '<tr><th scope="row">' + esc(label) + '</th><td>' + esc(value) + (unit ? ' ' + esc(unit) : '') + '</td></tr>';
}
function readingsHtml(cath) {
  if (!cath) return '<p class="echo-empty" data-echo-cath-status>Solving the circulation…</p>';
  const r = cath.readings;
  return '<table class="echo-cath-read"><caption>Catheter readings from the model</caption><tbody>' +
    row('Heart rate', num(r.hr, 0), '/min') +
    row('LV peak / EDP', num(r.lvSys) + ' / ' + num(r.lvEdp), 'mmHg') +
    row('Aorta', num(r.aoSys) + ' / ' + num(r.aoDia), 'mmHg') +
    row('Peak LV–aortic gradient', num(r.peakLvAo), 'mmHg') +
    row('Left atrial mean', num(r.laMean), 'mmHg') +
    row('Pulmonary venous mean', num(r.pvMean), 'mmHg') +
    row('RA mean', num(r.raMean), 'mmHg') +
    row('RV peak / EDP', num(r.rvSys) + ' / ' + num(r.rvEdp), 'mmHg') +
    row('Pulmonary artery', num(r.paSys) + ' / ' + num(r.paDia), 'mmHg') +
    row('Peak RV–PA gradient', num(r.peakRvPa), 'mmHg') +
    row('Ejection fraction', num(r.ef * 100), '%') +
    row('Cardiac output', num(r.co, 1), 'L/min') +
    '</tbody></table><p class="echo-note">' + esc(cath.note) + '</p>';
}
function html(state) {
  const s = state || {}, path = root.EchoPath.byId(heartOf(s));
  const cath = root.EchoCath && root.Circulation ? root.EchoCath.last(heartOf(s), overOf(s)) : null;
  return '<div class="echo-cath">' +
    '<h2>Cath lab</h2>' +
    '<p>Pressures and the left-ventricular loop of the heart chosen here, solved from the same circulation engine. Educational simulation only.</p>' +
    picksHtml(s) +
    (path && !path.drawn ? '<p class="echo-note">This heart is solved for the catheter. The Reference tab does not yet draw it.</p>' : '') +
    '<div class="echo-cath-plots">' +
    '<canvas class="echo-cath-trace" width="640" height="220" role="img" aria-label="Left heart pressures through one beat"></canvas>' +
    '<canvas class="echo-cath-pv" width="280" height="220" role="img" aria-label="Left ventricular pressure-volume loop"></canvas>' +
    '</div>' +
    '<div class="echo-cath-out">' + readingsHtml(cath) + '</div></div>';
}
function ink(name) {
  try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  catch (_) { return ''; }
}
function drawTrace(canvas, cath) {
  if (!canvas || !cath) return;
  const ctx = canvas.getContext('2d'), b = cath.beat, w = canvas.width, h = canvas.height;
  const series = [
    [b.plv, ink('--red-ink')],
    [b.pao, ink('--teal-ink')],
    [b.pla, ink('--amber-ink')],
  ];
  let lo = Infinity, hi = -Infinity;
  series.forEach(s => s[0].forEach(v => { if (v < lo) lo = v; if (v > hi) hi = v; }));
  if (!(hi > lo)) { lo = 0; hi = 1; }
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = ink('--card');
  if (ctx.fillStyle) ctx.fillRect(0, 0, w, h);
  series.forEach(pair => {
    ctx.beginPath();
    pair[0].forEach((v, i) => {
      const x = pair[0].length < 2 ? 0 : i * (w - 8) / (pair[0].length - 1) + 4;
      const y = h - 8 - (v - lo) / (hi - lo) * (h - 16);
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.strokeStyle = pair[1];
    ctx.lineWidth = 2;
    ctx.stroke();
  });
}
function drawPv(canvas, cath) {
  if (!canvas || !cath) return;
  const ctx = canvas.getContext('2d'), v = cath.beat.vlv, p = cath.beat.plv, w = canvas.width, h = canvas.height;
  let vlo = Infinity, vhi = -Infinity, plo = Infinity, phi = -Infinity;
  for (let i = 0; i < v.length; i++) {
    if (v[i] < vlo) vlo = v[i]; if (v[i] > vhi) vhi = v[i];
    if (p[i] < plo) plo = p[i]; if (p[i] > phi) phi = p[i];
  }
  if (!(vhi > vlo)) { vlo = 0; vhi = 1; }
  if (!(phi > plo)) { plo = 0; phi = 1; }
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = ink('--card');
  if (ctx.fillStyle) ctx.fillRect(0, 0, w, h);
  ctx.beginPath();
  for (let i = 0; i < v.length; i++) {
    const x = 8 + (v[i] - vlo) / (vhi - vlo) * (w - 16);
    const y = h - 8 - (p[i] - plo) / (phi - plo) * (h - 16);
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  }
  if (!cath.beat.fib) ctx.closePath();                 // no beat in fibrillation ends where it began
  ctx.strokeStyle = ink('--teal-ink');
  ctx.lineWidth = 2;
  ctx.stroke();
}
function paint(doc, cath) {
  drawTrace(doc.querySelector('.echo-cath-trace'), cath);
  drawPv(doc.querySelector('.echo-cath-pv'), cath);
  const out = doc.querySelector('.echo-cath-out');
  if (out) out.innerHTML = readingsHtml(cath);
}
function readyCirc(env) {
  if (root.Circulation) return Promise.resolve();
  const load = env.loadCirculation && env.loadCirculation();
  return load && typeof load.then === 'function' ? load : Promise.resolve();
}
function ensure(doc, env) {
  const s = env.echo(), tab = s.tab;
  if (tab !== 'cath' && tab !== 'teach' || unnamed(s)) return;
  const id = heartOf(s), over = overOf(s), key = root.EchoCath ? root.EchoCath.keyOf(id, over) : id;
  if (busy === key) return;
  busy = key;
  readyCirc(env).then(function () {
    busy = '';
    if (env.screen() !== 'echo') return;
    const now = env.echo();
    if (now.tab !== 'cath' && now.tab !== 'teach' || unnamed(now)) return;
    try {
      const cath = root.EchoCath.solve(heartOf(now), overOf(now));
      if (now.tab === 'cath') paint(doc, cath);
      if (now.tab === 'teach' && root.EchoTeachUI) root.EchoTeachUI.paint(doc, now);
    } catch (err) {
      const out = doc.querySelector('.echo-cath-out, .echo-teach-out');
      if (out) out.innerHTML = '<p class="echo-empty">The circulation could not be solved.</p>';
    }
  });
}
function tap(e) {
  const b = e.target && e.target.closest ? e.target.closest('[data-echo-path]') : null;
  if (!b || !page) return;
  const echo = page.env.echo();
  echo.pathCase = b.getAttribute('data-echo-path');
  if (root.EchoPath.drawn(echo.pathCase)) echo.disease = echo.pathCase === 'normal' ? null : echo.pathCase;
  page.env.render();
}
function mount(doc, env) {
  if (!page) { page = { doc: doc, env: env }; doc.addEventListener('click', tap); }
  page.doc = doc; page.env = env;
  if (env.screen() !== 'echo') return;
  const s = env.echo();
  if (s.tab === 'cath' || s.tab === 'teach') ensure(doc, env);
}

root.EchoCathUI = { html, mount, heartOf, readingsHtml };
})(typeof window !== 'undefined' ? window : this);
