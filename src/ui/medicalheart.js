(function (root) {
'use strict';

let view = null;
const STEAM_MS = 820;

/* The single file carries the model, the viewer and its library as base64
   (scripts/medical-asset.js); the split build sets HERO_MEDICAL_ASSET to files.
   The names here only identify the asset; urls() gives what to load. */
if (root.HERO_MEDICAL_INLINE && !root.HERO_MEDICAL_ASSET)
  root.HERO_MEDICAL_ASSET = {model: 'inline:medical-heart.glb', viewer: 'inline:medical-viewer.js', inline: root.HERO_MEDICAL_INLINE};

function bytes(b64) {
  const text = atob(b64), out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}

// Made once, on first use, and kept: the config outlives any one view of it. The viewer and its library are modules,
// which only a URL can bring in; the model is handed over as bytes.
function urls(config) {
  const inline = config.inline;
  if (!inline) return config;
  if (!config.urls) {
    const blob = (parts, type) => URL.createObjectURL(new Blob(parts, {type}));
    const three = blob([bytes(inline.three)], 'text/javascript');
    const viewer = new TextDecoder().decode(bytes(inline.viewer)).replace("'./three-gltf.js'", JSON.stringify(three));
    /* The model goes to the viewer as its bytes, not a URL: fetching a blob: URL from the file:// page is what WebKit
       refuses "due to access control checks" when a reload catches it in flight (CI, verify-resume in WebKit). */
    config.urls = {model: bytes(inline.glb), viewer: blob([viewer], 'text/javascript')};
  }
  return config.urls;
}

/* Paint one translucent cloud in the theme's steam ink (--steam-ink, app/css/tokens.css), a core and two lighter lobes of
   the same ink: grey on a light card, where white steam vanished and the old grey core read as a smudge, and pale on a
   dark one. Each beat reuses it; a theme with another ink paints it again (sync). */
function steamSprite(canvas) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 64;
  const ctx = sprite.getContext('2d');
  if (!ctx) return null;
  const rgb = (getComputedStyle(canvas).color.match(/[\d.]+/g) || ['200', '200', '200']).slice(0, 3).join(',');
  for (const [x, y, radius, alpha] of [[31, 34, 28, .9], [26, 26, 20, .7], [40, 35, 16, .55]]) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `rgba(${rgb},${alpha})`);
    gradient.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }
  return sprite;
}

/* The theme's light for the model (app/css/tokens.css, the stage tokens; docs/DESIGN-PLAN.md, C2), read where the
   model is, and the steam's ink with it: one string, so a change is one comparison. */
function lightsOf(v) {
  const style = getComputedStyle(v.model), read = name => style.getPropertyValue(name).trim();
  const lights = {key: read('--brass-key'), rim: read('--brass-rim'), fill: read('--brass-fill'), exposure: read('--brass-exposure')};
  return {lights, sig: [lights.key, lights.rim, lights.fill, lights.exposure, getComputedStyle(v.canvas).color].join('|')};
}

function clearMotion(v) {
  v.lastPulse = -Infinity;
  v.previous = 0;
  v.rhythm = undefined;
  v.smoke.length = 0;
  v.pump = 0;
  v.model.style.removeProperty('--heart-pump');
  if (v.ink) v.ctx.clearRect(0, 0, v.canvas.width, v.canvas.height);
  v.ink = false;
}

function sample(kind, time, voltage) {
  const v = view;
  if (!v?.moving) return;
  if (v.rhythm !== kind || time < v.lastPulse) clearMotion(v);
  v.rhythm = kind;
  const amplitude = Math.abs(voltage);
  if (kind !== 'asystole' && kind !== 'vfib' && v.previous < .62 && amplitude >= .62 && time - v.lastPulse >= 170) {
    v.lastPulse = time;
    // A short jet at systole breaks into three wisps over the outlet.
    for (let i = 0; i < 3; i++) v.smoke.push({birth: time + 35 + i * 38, lane: i - 1});
  }
  v.previous = amplitude;
}

function draw(time) {
  const v = view;
  if (!v?.moving) return;
  const phase = (time - v.lastPulse - 32) / 190;
  const pump = phase > 0 && phase < 1 ? Math.round(100 * Math.sin(Math.PI * phase)) / 100 : 0;
  if (pump !== v.pump) {
    v.model.style.setProperty('--heart-pump', String(pump));
    v.pump = pump;
  }
  if (!v.ctx || !v.sprite || !v.vent) return;
  const {canvas, ctx, vent, smoke} = v;
  while (smoke.length && time - smoke[0].birth >= STEAM_MS) smoke.shift();
  if (!smoke.length && !v.ink) return;
  const w = canvas.width, h = canvas.height, unit = Math.min(w, h);
  ctx.clearRect(0, 0, w, h);
  v.ink = smoke.length > 0;
  for (const {birth, lane} of smoke) {
    const age = (time - birth) / STEAM_MS;
    if (age < 0) continue;
    const size = unit * (.036 + .18 * age);
    const x = w * vent.x + unit * age * (.08 + lane * .045 + .025 * Math.sin(age * 6));
    const y = h * vent.y - unit * .22 * age;
    ctx.globalAlpha = .72 * (1 - age) * Math.min(1, age * 18);
    ctx.drawImage(v.sprite, x - size / 2, y - size / 2, size, size);
  }
  ctx.globalAlpha = 1;
}

function syncMotion(v) {
  const moving = v.ready && v.active && v.inView && !v.paused;
  if (v.moving && !moving) clearMotion(v);
  v.moving = moving;
}

function release(v) {
  v.observer?.disconnect();
  v.controller.abort();
  v.dispose?.();
  clearMotion(v);
}

/* The heart as drawn, in page pixels: the model's projected box (medical-viewer.mjs) over the model canvas. */
function silhouette(v) {
  const box = v && v.box;
  if (!box || !v.model.isConnected) return null;
  const r = v.model.getBoundingClientRect();
  return {left: r.left + box.left * r.width, top: r.top + box.top * r.height,
    right: r.left + box.right * r.width, bottom: r.top + box.bottom * r.height};
}

/* The hero's glow sits behind the heart, wherever the layout puts it, rather than in the card's corner
   (docs/DESIGN-PLAN.md, A3): its centre, as a share of the hero, goes to --heart-cx and --heart-cy (home.css). */
function placeGlow(v) {
  const hero = v.panel?.closest('.hero-live'), s = silhouette(v);
  if (!hero || !s) return;
  const h = hero.getBoundingClientRect();
  if (!h.width || !h.height) return;
  hero.style.setProperty('--heart-cx', (100 * ((s.left + s.right) / 2 - h.left) / h.width).toFixed(1) + '%');
  hero.style.setProperty('--heart-cy', (100 * ((s.top + s.bottom) / 2 - h.top) / h.height).toFixed(1) + '%');
}

function fitSteam(v, vent) {
  v.vent = vent;
  v.box = vent.box || null;
  v.model.style.setProperty('--vent-x', (100 * vent.x) + '%');
  v.model.style.setProperty('--vent-y', (100 * vent.y) + '%');
  if (Number.isFinite(vent.base)) v.panel?.style.setProperty('--heart-base', (100 * vent.base).toFixed(1) + '%');
  placeGlow(v);
  const w = v.model.clientWidth, h = v.model.clientHeight;
  if (!w || !h) return;
  const scale = Math.min(devicePixelRatio || 1, 1.5, 480 / Math.max(w, h));
  const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
  if (v.canvas.width !== width || v.canvas.height !== height) {
    v.canvas.width = width;
    v.canvas.height = height;
    v.ink = false;
  }
}

function load(v) {
  if (v.loading || !v.active || !v.inView || v.failed || v.ready) return;
  v.loading = true;
  function failed() {
    if (view !== v || v.controller.signal.aborted || v.failed) return;
    v.failed = true;
    v.ready = false;
    syncMotion(v);
    v.dispose?.();
    v.dispose = null;
    v.refresh();
  }
  Promise.resolve().then(() => urls(v.config)).then(source => import(source.viewer).then(viewer => viewer.mount(v.model, source.model, {
    signal: v.controller.signal, onVent: vent => fitSteam(v, vent), onError: failed, lights: (v.look = lightsOf(v)).lights
  }))).then(dispose => {
    if (view !== v || v.failed) { dispose(); return; }
    v.dispose = dispose;
    v.ready = true;
    v.refresh();
  }).catch(failed);
}

/* The view is built once and then only moved, as the anatomical heart is (src/ui/heroheart.js). With no panel on the
   screen (Home is not drawn) it is kept, still: building it again at every return to Home parsed the model, lit the
   studio and compiled the shaders each time, with the page waiting for each draw on a device without a graphics
   processor, and asked for a WebGL context each time, which WebKit does not hand back. A new asset, or a failed view,
   is let go. */
function sync(panel, config, active, stop, refresh) {
  if (view && (!config || view.config.model !== config.model || view.config.viewer !== config.viewer ||
      (view.failed && (view.panel !== panel || !active)))) {
    const old = view;
    view = null;
    release(old);
  }
  if (!panel) {
    if (view) {
      view.active = false;
      syncMotion(view);
    }
    return false;
  }
  panel.hidden = !active;
  if (active && config && !view) {
    const model = document.createElement('canvas');
    const canvas = document.createElement('canvas');
    model.className = 'hero-medical-model';
    model.setAttribute('role', 'img');
    model.setAttribute('aria-label', 'Steampunk heart with a pressure gauge and gears');
    canvas.setAttribute('aria-hidden', 'true');
    const v = view = {config, model, canvas, ctx: canvas.getContext('2d'), refresh,
      controller: new AbortController(), smoke: [], inView: !root.IntersectionObserver};
    clearMotion(v);
    if (root.IntersectionObserver) v.observer = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1];
      if (view !== v || entry.target !== v.panel) return;
      v.inView = entry.isIntersecting;
      syncMotion(v);
      load(v);
    });
  }
  if (view) {
    const v = view;
    if (v.panel !== panel) {
      v.observer?.disconnect();
      v.panel = panel;
      panel.querySelector('.hero-medical-view').replaceChildren(v.model, v.canvas);
      v.sprite = steamSprite(v.canvas);
      v.inView = !v.observer;
      v.observer?.observe(panel);
    }
    v.refresh = refresh;
    v.active = active;
    v.paused = stop;
    syncMotion(v);
    load(v);
    // A render draws a new hero around the same heart: it takes the glow's place again.
    if (v.ready) placeGlow(v);
    /* A theme change renders Home again: if its light or steam ink differs, the heart is lit again (one draw) and the
       cloud painted again. Nothing is drawn when nothing changed. */
    if (v.ready && v.dispose?.relight) {
      const look = lightsOf(v);
      if (!v.look || look.sig !== v.look.sig) {
        v.dispose.relight(look.lights);
        v.sprite = steamSprite(v.canvas);
        v.look = look;
      }
    }
  }
  const ready = active && !!view?.ready;
  panel.classList.toggle('is-ready', ready);
  panel.closest('.hero-live').classList.toggle('has-medical-heart', ready);
  return ready;
}

root.MedicalHeart = { sync, sample, draw, urls, failed: panel => !!view?.failed && view.panel === panel,
  silhouette: () => view?.ready ? silhouette(view) : null };
})(typeof window === 'undefined' ? this : window);
