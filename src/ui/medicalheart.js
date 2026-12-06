(function (root) {
'use strict';

let view = null;
let enabled = false;
let paused = false;
let lastPulse = -Infinity;
let previous = 0;
let rhythm;
let smoke = [];

function clear() {
  lastPulse = -Infinity;
  previous = 0;
  rhythm = undefined;
  smoke = [];
  if (!view) return;
  view.model.style.removeProperty('--heart-pump');
  view.canvas.getContext('2d')?.clearRect(0, 0, view.canvas.width, view.canvas.height);
}

function sample(kind, time, voltage) {
  if (!enabled || paused || !view?.ready) return;
  if (rhythm !== kind || time < lastPulse) clear();
  rhythm = kind;
  const amplitude = Math.abs(voltage);
  // Use the actual samples driving the ECG, so premature beats and pauses carry through.
  if (kind !== 'asystole' && kind !== 'vfib' && previous < .62 && amplitude >= .62 && time - lastPulse >= 170) {
    lastPulse = time;
    for (let i = 0; i < 3; i++) smoke.push({ birth: time + i * 35, offset: (i - 1) * .047 });
  }
  previous = amplitude;
}

function draw(time) {
  if (!enabled || paused || !view?.ready) return;
  const elapsed = time - lastPulse;
  const phase = (elapsed - 32) / 175;
  const pump = phase >= 0 && phase <= 1 ? Math.sin(Math.PI * phase) : 0;
  view.model.style.setProperty('--heart-pump', pump.toFixed(3));
  const {canvas} = view, ctx = canvas.getContext('2d');
  if (!ctx) return;
  const width = canvas.width, height = canvas.height;
  ctx.clearRect(0, 0, width, height);
  smoke = smoke.filter(puff => time - puff.birth < 780);
  for (const puff of smoke) {
    const age = (time - puff.birth) / 780;
    if (age < 0) continue;
    const x = width * (.57 + puff.offset + age * (.16 + puff.offset));
    const y = height * (.17 - age * .15);
    const radius = Math.min(width, height) * (.026 + age * .105);
    const mist = ctx.createRadialGradient(x, y, 0, x, y, radius);
    mist.addColorStop(0, 'rgba(226,238,244,' + (.53 * (1 - age)).toFixed(3) + ')');
    mist.addColorStop(1, 'rgba(226,238,244,0)');
    ctx.fillStyle = mist;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
}

function sync(panel, config, active, stop, refresh) {
  if (view?.panel !== panel) { clear(); view?.dispose?.(); view = null; }
  if (active && panel && config && !view) {
    const model = document.createElement('canvas');
    const canvas = document.createElement('canvas');
    model.className = 'hero-medical-model';
    model.setAttribute('role', 'img');
    model.setAttribute('aria-label', 'Mechanical model of a heart');
    canvas.width = 420;
    canvas.height = 420;
    canvas.setAttribute('aria-hidden', 'true');
    const current = view = {panel, model, canvas, ready: false};
    panel.querySelector('.hero-medical-view').replaceChildren(model, canvas);
    import(config.viewer).then(viewer => viewer.mount(model, config.model)).then(dispose => {
      if (view !== current) { dispose(); return; }
      current.dispose = dispose;
      current.ready = true;
      refresh();
    }).catch(() => { if (view === current) refresh(); });
  }
  if (!panel) return false;
  const ready = active && !!view?.ready;
  if (!ready || stop) { if (enabled && !paused) clear(); }
  enabled = ready;
  paused = stop;
  panel.hidden = !active;
  panel.classList.toggle('is-ready', ready);
  panel.closest('.hero-live').classList.toggle('has-medical-heart', ready);
  return ready;
}

root.MedicalHeart = { sync, sample, draw };
})(typeof window === 'undefined' ? this : window);
