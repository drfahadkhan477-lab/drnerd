(function (root) {
'use strict';

let view = null;
const STEAM_MS = 820;
/* The live heart (docs/DESIGN-PLAN.md, H4): Settings' Motion, "Beating, live 3D". Off unless chosen; the iPad's battery
   readings (E5) decide whether it should ever be more. While it is on and the heart moves, the model is drawn at most 30
   times a second, with the needle at the ventricle's pressure and the gear a tooth further on each R wave; a frame whose
   pose has not changed is not drawn. */
const LIVE_MS = 1000 / 30 - 2, TOOTH = 2 * Math.PI / 20;
let live = false;
try { live = root.localStorage?.getItem('systole.heartLive') === '1'; } catch (_) {}
function setLive(on) {
  live = !!on;
  try { if (live) localStorage.setItem('systole.heartLive', '1'); else localStorage.removeItem('systole.heartLive'); } catch (_) {}
}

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

// A name in the asset is from the page. import() reads one from the script's own folder, which in the split build is vendor/.
function fromPage(name) { return new URL(name, document.baseURI).href; }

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
  const gauge = {face: read('--gauge-face'), ink: read('--gauge-ink'), needle: read('--gauge-needle')};
  return {lights, gauge, sig: [lights.key, lights.rim, lights.fill, lights.exposure, getComputedStyle(v.canvas).color, gauge.face, gauge.ink, gauge.needle].join('|')};
}

function clearMotion(v) {
  v.lastPulse = -Infinity;
  v.previous = 0;
  v.rhythm = undefined;
  v.smoke.length = 0;
  v.pump = 0;
  v.volume = undefined;
  v.ejected = 0;
  v.model.style.removeProperty('--heart-pump');
  if (v.ink) v.ctx.clearRect(0, 0, v.canvas.width, v.canvas.height);
  if (v.dialInk) v.gctx.clearRect(0, 0, v.gauge.width, v.gauge.height);
  v.dialInk = false;
  v.ink = false;
  // The monitor's clock can start again with a new rhythm: the live frame's last time belongs to the old one.
  v.liveAt = -Infinity;
}

/* Live turned off: the model is drawn once more at rest, the needle at 0 mmHg and the gear where it stopped, from draw(),
   so in an animation frame and on screen. Paused, hidden or scrolled away, a live heart is simply left as it was. */
function rest(v) {
  if (!v.liveDrawn) return;
  v.liveDrawn = false;
  v.dispose?.frame?.({needle: needle(0), gear: v.gear});
  v.pose = null;
}

/* The heart on the cardiac cycle (docs/DESIGN-PLAN.md, B1 and B2). The hero's trace gives the R waves; Physio
   (src/core/physio.js) gives the left ventricle's volume over one cycle, whose mitral closure, just after the R wave, is at
   t = 0.1, and whose systole ends with isovolumetric relaxation at t = 0.485. Systole keeps most of its length as the rate
   rises (308 ms at 75 a minute) and filling takes what is left, so a short R-R fills less and the next beat ejects less:
   its stroke is scaled by the square root of the filling time over its 492 ms at 75 a minute, at least 0.3 of it (a stand-in
   for Physio.starling). Returns the cycle's t, that factor, the share of the stroke ejected (the pump: 0 at end-diastole,
   1 at end-systole for a full beat), and the volume in the ventricle. Pure: P is Physio. */
const R_AT = .1, SYS_END = .485, NOM_SYS = 308, NOM_FILL = 492, PUFF_ML = 9;
function cycle(sinceR, rr, P) {
  rr = rr > 0 ? rr : 800;
  let sys = NOM_SYS * Math.pow(Math.min(1, rr / 800), .4);
  if (sys > rr * .8) sys = rr * .8;
  const fill = rr - sys, f = Math.sqrt(Math.max(.09, Math.min(1, fill / NOM_FILL)));
  const t = (sinceR < sys ? R_AT + (SYS_END - R_AT) * sinceR / sys
    : SYS_END + (1 + R_AT - SYS_END) * Math.min(1, (sinceR - sys) / fill)) % 1;
  const share = (P.EDV - P.lvVolume(t)) / (P.EDV - P.ESV);
  /* The gauge reads the ventricle's pressure; a weaker beat peaks lower (the same stand-in, 0.6 + 0.4 of the factor). */
  return {t, f, pump: f * share, volume: P.EDV - f * share * (P.EDV - P.ESV), pressure: P.lvPressure(t) * (.6 + .4 * f)};
}

/* The gauge's needle, in degrees from twelve o'clock: 0 mmHg at -120, 150 mmHg at +120, held to the dial's ends. */
function needle(mmHg) { return -120 + 240 * Math.max(0, Math.min(150, mmHg || 0)) / 150; }

/* The dial, drawn over the painted one on a canvas of its own (docs/DESIGN-PLAN.md, B3): a clean face, a tick every 25 mmHg,
   and the needle at the ventricle's pressure. The viewer gives the dial's centre and its right and up radii as shares of the
   canvas; the beat's scale about the apex moves them as it moves the model. Under 12px across it is left as painted. */
function drawDial(v, ctx, w, h, mmHg, pump) {
  const d = v.dial, base = Number.isFinite(v.vent?.base) ? v.vent.base : .92;
  if (!d) return false;
  const sx = 1 - .035 * pump, sy = 1 - .1 * pump;
  const cx = w * (.5 + (d.x - .5) * sx), cy = h * (base + (d.y - base) * sy);
  const R = [w * d.rx * sx, h * d.ry * sy], U = [w * d.ux * sx, h * d.uy * sy];
  if (2 * Math.hypot(R[0], R[1]) * (v.model.clientWidth / w || 0) < 12) return false;
  const at = (deg, r) => { const a = deg * Math.PI / 180, s = Math.sin(a) * r, c = Math.cos(a) * r; return [cx + s * R[0] + c * U[0], cy + s * R[1] + c * U[1]]; };
  ctx.save();
  ctx.setTransform(R[0], R[1], U[0], U[1], cx, cy);
  ctx.beginPath(); ctx.arc(0, 0, .86, 0, 2 * Math.PI); ctx.restore();
  const g = v.look?.gauge || {};
  ctx.fillStyle = g.face || 'white'; ctx.fill();
  ctx.strokeStyle = g.ink || 'black'; ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1, .05 * Math.hypot(R[0], R[1]));
  for (let p = 0; p <= 150; p += 25) { const [x1, y1] = at(needle(p), .62), [x2, y2] = at(needle(p), .78); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
  v.needleDeg = needle(mmHg);
  const [nx, ny] = at(v.needleDeg, .7);
  ctx.strokeStyle = g.needle || 'red'; ctx.lineWidth = Math.max(1.2, .09 * Math.hypot(R[0], R[1]));
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(nx, ny); ctx.stroke();
  return true;
}

/* Which rhythms the engine runs on (docs/DESIGN-PLAN.md, B4). Every rhythm with an organised ventricular beat ejects:
   its R waves start the cycle, and its rate sets how full each beat is (a fast VT or torsades is a weak one). Three
   eject nothing: VF and asystole, which have no R wave to start one, and PEA, which has its R waves and no pulse. In
   all three the heart is still, no steam leaves, and the gauge rests near zero (in VF it quivers there). */
const NO_OUTPUT = {vfib: 1, asystole: 1, pea: 1};
function ejects(kind) { return !Object.prototype.hasOwnProperty.call(NO_OUTPUT, kind); }

function sample(kind, time, voltage) {
  const v = view;
  if (!v?.moving) return;
  if (v.rhythm !== kind || time < v.lastPulse) clearMotion(v);
  v.rhythm = kind;
  const amplitude = Math.abs(voltage);
  if (kind !== 'asystole' && kind !== 'vfib' && v.previous < .62 && amplitude >= .62 && time - v.lastPulse >= 170) {
    // The R-R that ends here is the filling the beat now starting had.
    const rr = time - v.lastPulse;
    if (rr > 170 && rr < 2500) v.rr = rr;
    v.lastPulse = time;
    v.gearBase = (v.gearBase || 0) - TOOTH;
  }
  v.previous = amplitude;
}

function draw(time) {
  const v = view;
  if (!v?.moving) return;
  const P = root.Physio, beating = !!P && ejects(v.rhythm) && time - v.lastPulse < 2500;
  let pump = 0;
  /* With no beat the needle rests near zero, and in VF it quivers there: a ventricle that fibrillates makes no pressure. */
  v.mmHg = v.rhythm === 'vfib' ? 6 + 3 * Math.sin(time / 41) + 2 * Math.sin(time / 13) : 2;
  if (beating) {
    const c = cycle(time - v.lastPulse, v.rr, P);
    pump = Math.round(100 * c.pump) / 100;
    v.mmHg = c.pressure;
    /* The steam is the stroke volume: a puff for every 9 mL the ventricle loses, so a full beat sends out about eight, a
       weak one fewer, and a rhythm that ejects nothing sends none. It leaves from the outlet where it is now, as the base
       descends. */
    const out = v.volume === undefined ? 0 : Math.max(0, v.volume - c.volume);
    v.volume = c.volume;
    v.ejected += out;
    while (v.ejected >= PUFF_ML && v.vent) {
      v.ejected -= PUFF_ML;
      const base = Number.isFinite(v.vent.base) ? v.vent.base : .95;
      v.smoke.push({birth: time, lane: (v.smoke.length % 3) - 1, y: base + (v.vent.y - base) * (1 - .1 * c.pump)});
    }
  } else v.volume = undefined;
  if (pump !== v.pump) {
    v.model.style.setProperty('--heart-pump', String(pump));
    v.pump = pump;
  }
  /* The gauge has a canvas of its own, over the steam: it is drawn every frame the heart moves, the steam only while a
     puff is in the air. */
  const live3d = live && !!v.dispose?.frame && !!v.parts?.includes('Needle');
  if (live3d) liveFrame(v, time);
  else if (v.liveDrawn) rest(v);
  if (v.gctx && v.dial && (!live3d || v.dialInk)) {
    const g = v.gauge;
    v.gctx.clearRect(0, 0, g.width, g.height);
    v.dialInk = live3d ? false : drawDial(v, v.gctx, g.width, g.height, v.mmHg, v.pump);
  }
  if (!v.ctx || !v.sprite || !v.vent) return;
  const {canvas, ctx, vent, smoke} = v;
  while (smoke.length && time - smoke[0].birth >= STEAM_MS) smoke.shift();
  if (!smoke.length && !v.ink) return;
  const w = canvas.width, h = canvas.height, unit = Math.min(w, h);
  ctx.clearRect(0, 0, w, h);
  v.ink = smoke.length > 0;
  for (const {birth, lane, y: from} of smoke) {
    const age = (time - birth) / STEAM_MS;
    if (age < 0) continue;
    const size = unit * (.03 + .16 * age);
    const x = w * vent.x + unit * age * (.08 + lane * .045 + .025 * Math.sin(age * 6));
    const y = h * from - unit * .22 * age;
    ctx.globalAlpha = .6 * (1 - age) * Math.min(1, age * 18);
    ctx.drawImage(v.sprite, x - size / 2, y - size / 2, size, size);
  }
  ctx.globalAlpha = 1;
}

/* One live frame, at most every LIVE_MS. The gear is the conduction system: it turns a tooth through each R-R, so it runs in
   PEA too, quivers in VF and stands in asystole. */
/* Whether a live frame is due: one at most every LIVE_MS, so every second frame at 60 Hz and every fourth at 120 Hz. */
function liveDue(lastAt, time) { return !(time - lastAt < LIVE_MS); }
function liveFrame(v, time) {
  if (!liveDue(v.liveAt ?? -Infinity, time)) return;
  const conducting = v.rhythm !== 'asystole' && v.rhythm !== 'vfib' && time - v.lastPulse < 2500;
  v.gear = (v.gearBase || 0) + (conducting ? -TOOTH * (Math.min(1, (time - v.lastPulse) / (v.rr || 800)) - 1)
    : v.rhythm === 'vfib' ? .03 * Math.sin(time / 37) : 0);
  const deg = needle(v.mmHg), last = v.pose;
  if (last && Math.abs(last.deg - deg) < .2 && Math.abs(last.gear - v.gear) < .002) return;
  v.liveAt = time;
  v.pose = {deg, gear: v.gear};
  v.liveDrawn = true;
  v.dispose.frame({needle: deg, gear: v.gear});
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
  v.dial = vent.dial || null;
  v.model.style.setProperty('--vent-x', (100 * vent.x) + '%');
  v.model.style.setProperty('--vent-y', (100 * vent.y) + '%');
  if (Number.isFinite(vent.base)) v.panel?.style.setProperty('--heart-base', (100 * vent.base).toFixed(1) + '%');
  placeGlow(v);
  const w = v.model.clientWidth, h = v.model.clientHeight;
  if (!w || !h) return;
  const scale = Math.min(devicePixelRatio || 1, 1.5, 480 / Math.max(w, h));
  const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
  if (v.canvas.width !== width || v.canvas.height !== height) {
    v.canvas.width = v.gauge.width = width;
    v.canvas.height = v.gauge.height = height;
    v.ink = v.dialInk = false;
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
  Promise.resolve().then(() => urls(v.config)).then(source => import(fromPage(source.viewer)).then(viewer => viewer.mount(v.model, source.model, {
    reflectionSize: 128, signal: v.controller.signal, onVent: vent => fitSteam(v, vent), onError: failed, lights: (v.look = lightsOf(v)).lights
  }))).then(dispose => {
    if (view !== v || v.failed) { dispose(); return; }
    v.dispose = dispose;
    v.parts = dispose.parts ? dispose.parts().names : [];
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
    const gauge = document.createElement('canvas');
    gauge.className = 'hero-medical-gauge';
    gauge.setAttribute('aria-hidden', 'true');
    const v = view = {config, model, canvas, ctx: canvas.getContext('2d'), gauge, gctx: gauge.getContext('2d'), refresh,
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
      panel.querySelector('.hero-medical-view').replaceChildren(v.model, v.canvas, v.gauge);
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

/* ── Inspect the engine (docs/DESIGN-PLAN.md, B5) ──
   A full screen of the mechanical heart, opened from the hero's menu so a tap on the hero still pauses it. Drag to turn,
   pinch or scroll to zoom, the arrows and + and − from the keyboard; it draws only when one of them moves it, never per
   frame. Each part the metaphor stands for is a hotspot that says what it is in the physiology and opens the Lab that
   shows it. The viewer is a second one, its own WebGL context, given back when the inspector closes. */
const PARTS = [
  ['gauge', 'The gauge', 'Left ventricular pressure. The needle climbs to about 120 mmHg as the ventricle ejects and falls under 10 as it fills, the curve the Wiggers diagram draws beside the volume, the ECG and the valves.', 'Open the Wiggers cycle', 'wiggers'],
  ['exhaust', 'The exhaust', 'Stroke volume. Each puff is about 9 mL ejected, some 70 mL a beat; the stroke volume times the rate is the cardiac output, about 5 L a minute. In VF, asystole and PEA nothing is ejected, and the exhaust is still.', 'Open the pressure–volume loop', 'pv'],
  ['gears', 'The gears', 'The conduction system. The sinus node sets the pace, the AV node holds each beat back a moment, and the bundle branches carry it to both ventricles at once.', 'Open the Rhythm Lab', 'lab'],
  ['vessels', 'The pipes', 'The great vessels. The aorta carries the left ventricle’s output to the body and the pulmonary trunk the right’s to the lungs; the venae cavae and the pulmonary veins bring it back.', 'Open Echo Studio', 'echo'],
];
let inspector = null;
function inspect(env) {
  const config = root.HERO_MEDICAL_ASSET;
  if (!config || inspector) return null;
  const e = env.e, box = document.createElement('dialog');
  box.id = 'inspectEngine';
  box.className = 'inspect';
  box.setAttribute('aria-label', 'Inspect the engine');
  box.innerHTML = `<canvas class="inspect-model" role="img" aria-label="The mechanical heart; drag to turn it"></canvas>
    <div class="inspect-spots">${PARTS.map(([k, name]) => `<button type="button" class="inspect-spot" data-spot="${k}" aria-label="${e(name)}" aria-expanded="false" aria-controls="inspectCard" hidden></button>`).join('')}</div>
    <p class="inspect-hint">Drag to turn, pinch to zoom, tap a part</p>
    <section class="inspect-card" id="inspectCard" hidden><h2 class="inspect-h"></h2><p class="inspect-p"></p>
      <button type="button" class="inspect-go">${env.icon('arrow-right', 'icon-sm')}<span></span></button></section>
    <button type="button" class="inspect-x" aria-label="Close">${env.icon('x')}</button>`;
  document.body.appendChild(box);
  const canvas = box.querySelector('canvas'), card = box.querySelector('.inspect-card'), controller = new AbortController();
  const at = {yaw: 0, pitch: 0, zoom: 1}, fingers = new Map();
  const st = inspector = {box, at, draws: 0, ready: false, failed: false, parts: null, open: null, dispose: null, raf: 0};
  function place(parts) {
    if (!parts) return;
    st.parts = parts;
    for (const b of box.querySelectorAll('.inspect-spot')) {
      const p = parts[b.dataset.spot];
      b.hidden = !p.front;
      b.style.left = (p.x * 100) + '%';
      b.style.top = (p.y * 100) + '%';
    }
  }
  // One draw for every movement a frame gathers.
  function queue() {
    if (st.raf || !st.dispose) return;
    st.raf = requestAnimationFrame(() => { st.raf = 0; if (!st.dispose) return; st.draws++; place(st.dispose.orbit(at)); });
  }
  function show(k) {
    const part = PARTS.find(p => p[0] === k);
    st.open = part ? k : null;
    for (const b of box.querySelectorAll('.inspect-spot')) b.setAttribute('aria-expanded', String(b.dataset.spot === st.open));
    card.hidden = !part;
    if (!part) return;
    card.querySelector('.inspect-h').textContent = part[1];
    card.querySelector('.inspect-p').textContent = part[2];
    card.querySelector('.inspect-go span').textContent = part[3];
    card.querySelector('.inspect-go').dataset.go = part[4];
  }
  function close() {
    if (inspector !== st) return;
    inspector = null;
    controller.abort();
    if (st.raf) cancelAnimationFrame(st.raf);
    st.dispose?.();
    st.dispose = null;
    if (typeof box.close === 'function' && box.open) box.close();
    box.remove();
    env.closed?.();
  }
  st.close = close;
  canvas.addEventListener('pointerdown', ev => {
    fingers.set(ev.pointerId, {x: ev.clientX, y: ev.clientY});
    try { canvas.setPointerCapture(ev.pointerId); } catch (_) {}
  });
  canvas.addEventListener('pointermove', ev => {
    const was = fingers.get(ev.pointerId);
    if (!was) return;
    const now = {x: ev.clientX, y: ev.clientY};
    if (fingers.size === 1) {
      at.yaw += (now.x - was.x) * .01;
      at.pitch = Math.max(-.6, Math.min(.6, at.pitch + (now.y - was.y) * .006));
    }
    const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const before = fingers.size === 2 ? gap() : 0;
    fingers.set(ev.pointerId, now);
    if (before > 0) at.zoom = Math.max(1, Math.min(2.5, at.zoom * gap() / before));
    queue();
  });
  const lift = ev => fingers.delete(ev.pointerId);
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener('wheel', ev => {
    ev.preventDefault();
    at.zoom = Math.max(1, Math.min(2.5, at.zoom * Math.exp(-ev.deltaY * .002)));
    queue();
  }, {passive: false});
  box.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
    if (ev.target.closest && ev.target.closest('button') && (ev.key === 'Enter' || ev.key === ' ')) return;
    const turn = {ArrowLeft: [-.25, 0], ArrowRight: [.25, 0], ArrowUp: [0, -.15], ArrowDown: [0, .15]}[ev.key];
    if (turn) { at.yaw += turn[0]; at.pitch = Math.max(-.6, Math.min(.6, at.pitch + turn[1])); }
    else if (ev.key === '+' || ev.key === '=') at.zoom = Math.min(2.5, at.zoom * 1.2);
    else if (ev.key === '-' || ev.key === '−') at.zoom = Math.max(1, at.zoom / 1.2);
    else return;
    ev.preventDefault();
    queue();
  });
  box.addEventListener('cancel', ev => { ev.preventDefault(); close(); });
  box.addEventListener('click', ev => {
    const spot = ev.target.closest('.inspect-spot'), go = ev.target.closest('.inspect-go');
    if (ev.target.closest('.inspect-x')) close();
    else if (spot) show(st.open === spot.dataset.spot ? null : spot.dataset.spot);
    else if (go) { const target = go.dataset.go; close(); env.go(target); }
  });
  if (typeof box.showModal === 'function') box.showModal(); else box.setAttribute('open', '');
  box.querySelector('.inspect-x').focus();
  Promise.resolve().then(() => urls(config)).then(source => import(fromPage(source.viewer)).then(viewer => viewer.mount(canvas, config.inline ? bytes(config.inline.inspect) : source.inspect, {
    signal: controller.signal, onVent: () => queue(), onError: () => { st.failed = true; },
    lights: lightsOf({model: canvas, canvas}).lights,
    // The gauge's needle where the hero's last stood (H3: the needle is a part of the model now).
    needle: Number.isFinite(view?.needleDeg) ? view.needleDeg : needle(0)
  }))).then(dispose => {
    if (inspector !== st) { dispose(); return; }
    st.dispose = dispose;
    st.ready = true;
    box.classList.add('is-ready');
    st.draws++;
    place(dispose.orbit(at));
  }).catch(() => { if (inspector === st) { st.failed = true; box.classList.add('is-failed'); } });
  return st;
}

root.MedicalHeart = { sync, sample, draw, urls, cycle, needle, ejects, inspect, setLive, live: () => live, liveDue, failed: panel => !!view?.failed && view.panel === panel,
  /* The inspector's state, for its suite: open, drawn, how many draws, where the parts stand, the one whose card is open,
     and the model's own parts and the draw calls of its last frame. */
  inspected: () => inspector ? {ready: inspector.ready, failed: inspector.failed, draws: inspector.draws, at: Object.assign({}, inspector.at),
    parts: inspector.parts, open: inspector.open, model: inspector.dispose?.parts ? inspector.dispose.parts() : null} : null,
  silhouette: () => view?.ready ? silhouette(view) : null,
  // The hero model's parts and the draw calls one of its frames takes (medical-viewer.mjs, dispose.parts).
  model: () => view?.ready && view.dispose?.parts ? view.dispose.parts() : null,
  // What the gauge last drew: whether it drew, and the needle's angle (verify-homepager).
  gauge: () => view?.ready ? {drawn: !!view.dialInk, deg: view.needleDeg} : null };
})(typeof window === 'undefined' ? this : window);
