/* ═════════════════════════════════════════════
   echocontrols.js — Echo Studio's live picture joined to the page: the one picture, put back each time the screen is drawn,
   and what the buttons round it do.

   What the screen says is src/ui/echo.js's (EchoUI), and so is what a tap leads to: step() changes the page's ECHO and
   look() says what the picture then shows. The picture is src/ui/echoview.js's. This carries the one to the other.

     mount(doc, env)   called at the end of every draw of the page. On Echo, where the screen has a .echo-screen, the
                       picture is put in it, showing what ECHO asks for; on any other screen, or on the Calculator, it is
                       taken out of the page and stops. The first call adds the two listeners below to the document
     a tap on a [data-echo-do] button
       play, stop, speed    the picture's own clock
       measure, clear       ECHO's fields, so the screen is drawn again, from its top
       view, mode, sign, ghost   the picture changes where it is, and only what follows from it is written again: which
                            buttons are pressed, the line under the picture, and how the view is obtained. The rest of the
                            screen stays as it was, so the probe slides to its new place and nothing loses focus
     the slider        moves the picture, and stops it

   env is the page's: doc's window as win(), echo(), ui(), screen(), render(), toTop() and reducedMotion(), each asked when it
   is used. It is loaded with EchoUI (scripts/build-pwa.js), so what it adds to the page is not there until Echo is opened.
   tests/verify-echoview.js holds it in a browser. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

let live = null, page = null, trainer = null;
const frames = []; // The last two explicit captures, in memory only.
const at = sel => page.doc.querySelector('.echo-studio ' + sel), all = sel => Array.from(page.doc.querySelectorAll('.echo-studio ' + sel));

/* The clock's side: the play button, and where the slider stands. */
function changed(st) {
  if (trainer) trainer.tools();
  const s = page.env.echo(), b = at('.echo-play'), speed = String(st.speed);
  const status = at('.echo-status');
  if (status) {
    status.classList.toggle('is-playing', st.playing);
    status.querySelector('span').textContent = st.playing ? 'Playing' : 'Paused';
  }
  s.playing = st.playing; s.speed = st.speed;
  if (b && b.getAttribute('data-on') !== String(st.playing)) { b.setAttribute('data-on', String(st.playing)); b.innerHTML = page.env.ui().playHtml(st.playing, page.env.icon); }
  all('[data-echo-do="speed"]').forEach(x => x.setAttribute('aria-pressed', String(x.getAttribute('data-value') === speed)));
  const c = at('.echo-cine'); if (!c) return;
  if (st.playing) c.removeAttribute('aria-valuetext'); else c.setAttribute('aria-valuetext', st.phase + ', beat ' + (Math.floor(st.t % st.beats) + 1) + ' of ' + st.beats);
}
function moved(st) { if (trainer) trainer.read(st); const c = at('.echo-cine'); if (c) c.value = st.t % st.beats; }

/* What follows from the view, the mode or the sign that was chosen. */
function follow(source) {
  const ui = page.env.ui(), s = page.env.echo(), o = ui.look(s), on = { view: o.view, mode: o.mode, sign: String(s.sign) };
  all('[data-echo-do][aria-pressed]').forEach(b => {
    const what = b.getAttribute('data-echo-do'); if (what === 'speed') return;
    b.setAttribute('aria-pressed', String(what === 'ghost' ? o.ghost : b.getAttribute('data-value') === on[what]));
  });
  const view = at('.echo-wide-head select');
  if (view) selectWindow(view, o);
  const say = at('.echo-say'), words = ui.captionOf(s); if (say && say.textContent !== words) say.textContent = words;
  const sample = at('.echo-sample'); if (sample) { sample.hidden = o.mode !== 'doppler'; sample.querySelector('select').value = o.trace; }
  const card = at('.echo-view'), probe = at('.echo-probe');
  const landmarks = at('.echo-landmarks');
  if (landmarks && landmarks.dataset.view !== o.view) {
    landmarks.outerHTML = ui.landmarksHtml(o.view);
  }
  if (card) card.outerHTML = ui.viewCardHtml(o.view);
  if (probe) probe.setAttribute('style', ui.probeMove(o.view));
  live.show(o); if (trainer) trainer.preset(source); changed(live.state());                       // a sign has its own moment, and the slider says which that is
}

// A Doppler sample can require a window outside this diagnosis’s usual views.
function selectWindow(select, look) {
  if (!Array.from(select.options).some(option => option.value === look.view)) {
    const option = page.doc.createElement('option');
    option.value = look.view;
    option.textContent = look.place;
    select.appendChild(option);
  }
  select.value = look.view;
}

/* Use the existing canvas and controls so a paused beat, calipers and probe position
   survive expansion. A fixed dialog also works on iPads before showModal(). */
let expanded = null;
function expand(button) {
  if (expanded) return;
  const { doc, env } = page;
  const stage = button.closest('.echo-stage, .sim-machine');
  const sim = stage.classList.contains('sim-machine');
  const dialog = doc.createElement('dialog');
  dialog.className = 'echo-wide';
  dialog.setAttribute('aria-label', 'Echo Studio · simulated scan');
  dialog.setAttribute('aria-modal', 'true');
  const header = doc.createElement('div');
  header.className = 'echo-wide-head';
  const title = doc.createElement('strong');
  title.textContent = sim ? 'Echo Studio' : env.ui().look(env.echo()).title;
  header.appendChild(title);
  if (!sim) {
    const views = doc.createElement('select');
    views.setAttribute('aria-label', 'Scan view');
    all('.echo-views [data-echo-do="view"]').forEach(key => {
      const option = doc.createElement('option');
      option.value = key.getAttribute('data-value');
      option.textContent = key.textContent;
      views.appendChild(option);
    });
    selectWindow(views, env.ui().look(env.echo()));
    views.addEventListener('change', () => {
      env.ui().step(env.echo(), 'view', views.value);
      follow('view');
    });
    header.appendChild(views);
  }
  function action(label, handler) {
    const key = doc.createElement('button');
    key.type = 'button';
    key.className = 'echo-key';
    key.textContent = label;
    key.addEventListener('click', handler);
    header.appendChild(key);
    return key;
  }
  const tools = action('Hide controls', () => {
    const bare = dialog.classList.toggle('echo-bare');
    tools.textContent = bare ? 'Show controls' : 'Hide controls';
    tools.setAttribute('aria-label', tools.textContent);
  });
  const exit = action('Exit', close);
  exit.setAttribute('aria-label', 'Exit full screen');
  function close() {
    if (dialog.open && dialog.close) dialog.close();
    dialog.replaceWith(stage);
    expanded = null;
    button.focus({ preventScroll: true });
  }
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab' && !dialog.showModal) {
      const keys = Array.from(dialog.querySelectorAll('button, select, input')).filter(el => !el.disabled && el.offsetWidth);
      const first = keys[0], last = keys[keys.length - 1];
      if (event.target === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
  });
  stage.replaceWith(dialog);
  dialog.append(header, stage);
  expanded = dialog;
  if (dialog.showModal) dialog.showModal();
  else { dialog.setAttribute('role', 'dialog'); dialog.setAttribute('open', ''); }
  exit.focus({ preventScroll: true });
}

function tap(e) {
  const expandButton = e.target.closest && e.target.closest('.echo-expand');
  if (expandButton) return expand(expandButton);
  const b = e.target && e.target.closest ? e.target.closest('[data-echo-do]') : null; if (!b) return;
  const what = b.getAttribute('data-echo-do'), value = b.getAttribute('data-value'), env = page.env;
  if (what === 'measure' || what === 'clear') {
    env.ui().step(env.echo(), what, value); env.render(); env.toTop();
    const tab = at('[data-echo-tab="calculator"]'); if (tab) tab.focus(); return;
  }
  /* A sign is drawn on Reference's picture: asked for from the Simulator's verdict, it is shown there. */
  if ((what === 'sign' || what === 'trace') && env.echo().tab === 'sim') {
    env.echo().tab = 'reference'; env.ui().step(env.echo(), what, value); env.render(); env.toTop(); const tab = at('[data-echo-tab="reference"]'); if (tab) tab.focus(); return;
  }
  if (!live) return;
  if (what === 'play') return live.play(!live.state().playing);
  if (what === 'stop') return live.stop(value);
  if (what === 'speed') return live.speed(Number(value));
  if (what === 'blind' || what === 'name' || what === 'grade') {
    env.ui().step(env.echo(), what, what === 'blind' ? Math.random : value);
    /* A heart named wrongly is put on the study schedule, and one that is on it moves (src/core/echostudy.js): the page
       keeps the card, and says when the heart is back. */
    const q = env.echo().blind; if (what === 'name' && q && q.done && q.back === undefined) q.back = env.heartNamed ? env.heartNamed(q) : '';
    applyPhysio().then(() => { if (env.screen() !== 'echo') return; env.render(); const head = at(what === 'blind' ? '.echo-blind h2' : what === 'grade' ? '.echo-grade-it h3' : '.echo-verdict h2'); if (!head) return;
      head.focus({ preventScroll: true });
      /* In the Simulator the question waits under the machine, which is what is worked on: it is not scrolled to. */
      if (what === 'blind' && env.echo().tab === 'sim') return;
      /* Beside the picture it is in sight already; under it, on a phone, it is brought out from behind it. */
      const r = head.getBoundingClientRect(), p = (at('.echo-screen') || at('.sim-screen')).getBoundingClientRect(), below = r.left < p.right && r.right > p.left;
      if (r.bottom > env.win().innerHeight - 90 || r.top < 70 || (below && r.top < p.bottom)) head.scrollIntoView({ block: 'center' }); });
    return;
  }
  env.ui().step(env.echo(), what, value);
  if (what === 'rhythm' || what === 'physio-reset' || what === 'disease' || what === 'all') {
    applyPhysio().then(() => env.render());
    return;
  }
  follow(what);
}
function slide(e) {
  const c = e.target;
  if (live && c && c.classList && c.classList.contains('echo-cine')) { live.play(false); live.seek(Number(c.value)); return; }
  if (c && c.getAttribute && c.getAttribute('data-echo-phys') === 'gain') {
    page.env.ui().step(page.env.echo(), 'gain', c.value); follow('gain');
  }
}
function physChange(e) {
  const c = e.target; if (!c || !c.getAttribute) return;
  if (c.hasAttribute('data-echo-trace')) { page.env.ui().step(page.env.echo(), 'trace', c.value); follow('trace'); return; }
  const what = c.getAttribute('data-echo-phys'); if (!what || what === 'gain') return;
  page.env.ui().step(page.env.echo(), what, c.value);
  applyPhysio().then(() => {
    if (page.env.screen() !== 'echo') return;
    page.env.render();
    const again = page.doc.querySelector('[data-echo-phys="' + what + '"]');
    if (again && again.focus) again.focus();
  });
}
function readyCirc() {
  if (root.Circulation) return Promise.resolve();
  const load = page.env.loadCirculation && page.env.loadCirculation();
  return load && typeof load.then === 'function' ? load : Promise.resolve();
}
function applyPhysio() {
  const ui = page.env.ui(), s = page.env.echo(), id = ui.look(s).id, over = ui.physioOf(s);
  /* Named hearts stay on the baked beats. Circulation is loaded only when a control has left rest. */
  if (root.EchoLive && !root.EchoLive.changed(over)) { if (root.EchoLive.snapshot(id).baked === false) root.EchoLive.clear(id); told(); return Promise.resolve(); }
  return readyCirc().then(() => {
    if (!root.EchoLive) return;
    try { root.EchoLive.apply(id, over); } catch (_) { /* named hearts stay baked if the engine cannot run */ }
    told();
  });
}
/* Whoever else shows or plays this heart's beat: the sound of the one before stops, and the Simulator draws the new one. */
function told() {
  if (root.EchoSoundUI && root.EchoSoundUI.sync) root.EchoSoundUI.sync();
  const sim = root.EchoSimUI && root.EchoSimUI.view(); if (sim && sim.refresh) sim.refresh();
}

/* Practice is local to one case. A preset can demonstrate a plane, but it
   does not complete a manual acquisition. Pressures stay in the cath lab. */
function practice(panel, env) {
  const find = sel => panel.querySelector(sel), ui = env.ui(), s = env.echo();
  const deck = panel.closest('.echo-live'), bed = find('.echo-bed'), probe = find('.echo-device');
  const cable = find('.echo-cable'), status = find('.echo-contact'), signal = find('.echo-signal span');
  const coach = find('.echo-coach div');
  const drill = find('.echo-drill'), next = find('.echo-coach button');
  const sites = Array.from(panel.querySelectorAll('[data-site]'));
  const knobs = {};
  panel.querySelectorAll('[data-scan]').forEach(k => { knobs[k.dataset.scan] = k; });
  const planes = ui.viewsOf(ui.look(s).id, ui.look(s).plain).map(ui.contact);
  const label = (node, value) => { if (node && node.textContent !== value) node.textContent = value; };
  let pointer = null, plane, x, y, lost, lesson = [], goal = 0;

  function place(turn) {
    const a = turn * Math.PI / 180;
    probe.setAttribute('transform', 'translate(' + x + ' ' + y + ') rotate(' + turn + ')');
    cable.setAttribute('d', 'M' + (x - 14 * Math.sin(a)) + ' ' + (y + 14 * Math.cos(a)) + ' C' +
      (x - 26 * Math.sin(a)) + ' ' + (y + 26 * Math.cos(a)) + ' 20 95 -5 80');
  }
  function dial(key, value) {
    const k = knobs[key];
    label(k.previousElementSibling, value);
    k.setAttribute('aria-valuetext', value);
  }
  function tune() {
    const scanGain = Number(knobs.gain.value), depth = Number(knobs.depth.value);
    dial('gain', (scanGain > 0 ? '+' : '') + scanGain + ' dB');
    dial('depth', (depth > 0 ? '+' : '') + depth + ' cm');
    live.show({ scanGain, depth });
  }
  function tiltName(p, n) {
    if (!n) return 'Neutral';
    const direction = p.site === 'Apical' ? (n > 0 ? 'Anterior' : 'Posterior') : (n > 0 ? 'Base' : 'Apex');
    return Math.abs(n) === 100 ? direction : direction + ' ' + Math.abs(n) + '%';
  }
  function guide(aligned) {
    const target = lesson[goal];
    next.hidden = !target;
    label(drill, target ? 'End guide' : 'Guided scan');
    if (!target) {
      label(coach, lost ? 'Move the probe onto a ring or select a window.' :
        'Drag to a ring. Rotate the blue marker and tilt to find a plane. The view keys below centre the probe.');
      return;
    }
    const rotation = +knobs.rotation.value, tilt = +knobs.tilt.value;
    const ready = aligned && plane.view === target.view;
    next.disabled = !ready;
    label(next, goal + 1 === lesson.length ? 'Finish' : 'Next plane');
    const cue = ready ? 'Acquired. Look for ' + root.Echo.VIEWS.find(v => v.id === target.view).sees.slice(0, 3).join(', ') + '.' :
      lost || target.site !== plane.site ? 'Move to the ' + target.site.toLowerCase() + ' window.' :
      Math.hypot(x - plane.x, y - plane.y) > 2 ? 'Centre the probe on the ring.' :
      Math.abs(rotation - target.angle) > 5 ? 'Rotate to ' + target.angle + '°.' :
      Math.abs(tilt - target.tilt) > 10 ? 'Tilt to ' + tiltName(target, target.tilt).toLowerCase() + '.' : 'Fine-tune the marker and tilt.';
    label(coach, (goal + 1) + ' / ' + lesson.length + ' · ' + target.name + ' — ' + cue);
  }
  function orient() {
    const rotation = +knobs.rotation.value, tilt = +knobs.tilt.value;
    const error = p => Math.hypot((p.angle - rotation) / 35, (p.tilt - tilt) / 60);
    if (!lost) {
      const best = planes.reduce((a, b) => b.site === plane.site && error(b) < error(a) ? b : a, plane);
      if (best.view !== plane.view) { plane = best; ui.step(s, 'view', best.view); follow('probe'); }
    }
    const offset = Math.hypot(x - plane.x, y - plane.y);
    const miss = Math.min(1, Math.max(0, (offset - 2) / 7)) * (x < plane.x ? -1 : 1);
    const oblique = Math.min(1, Math.max(0, error(plane) - 0.2));
    const loss = Math.max(Math.abs(miss), oblique);
    const aligned = !lost && offset <= 2 && Math.abs(rotation - plane.angle) <= 5 && Math.abs(tilt - plane.tilt) <= 10;
    place(plane.site === 'Parasternal' ? rotation - 45 : 90 - rotation);
    dial('rotation', rotation + '°'); dial('tilt', tiltName(plane, tilt));
    sites.forEach(b => b.setAttribute('aria-pressed', String(!lost && b.dataset.site === plane.site)));
    const level = lost ? 0 : aligned ? 3 : loss < 0.55 ? 2 : 1;
    panel.dataset.signal = String(level);
    label(signal, ['No window', 'Weak signal', 'Partial signal', 'Aligned'][level]);
    label(status, lost ? 'Find a window' : plane.name);
    live.show({ lost, miss, oblique });
    guide(aligned);
    tools();
  }
  function select(p, px, py) {
    plane = p; x = px; y = py; lost = false;
    const here = planes.filter(q => q.site === p.site);
    knobs.rotation.max = String(Math.max(0, ...here.map(q => q.angle)));
    knobs.rotation.disabled = here.every(q => q.angle === here[0].angle);
    knobs.rotation.value = p.angle;
    knobs.tilt.min = String(Math.min(0, ...here.map(q => q.tilt)));
    knobs.tilt.max = String(Math.max(0, ...here.map(q => q.tilt)));
    knobs.tilt.disabled = here.every(q => q.tilt === here[0].tilt);
    knobs.tilt.value = p.tilt;
    orient();
  }
  function centre() {
    const p = ui.contact(ui.look(s).view);
    select(p, p.x, p.y);
  }
  function preset(source) {
    if (source === 'probe') return;
    if (source === 'ghost' || source === 'gain' || (source === 'mode' && plane && plane.view === ui.look(s).view)) { tools(); return; }
    lesson = []; centre();
  }
  function reset() {
    lesson = []; pointer = null;
    knobs.gain.value = knobs.depth.value = '0';
    if (beam && beam.value !== '0') { beam.value = '0'; steerBeam(); }
    centre(); tune();
  }
  function locate(px, py) {
    x = px; y = py;
    const hit = planes.find(p => Math.hypot(x - p.x, y - p.y) <= 9);
    lost = !hit;
    if (hit && hit.site !== plane.site) { ui.step(s, 'view', hit.view); follow('probe'); select(hit, x, y); }
    else orient();
  }
  function move(e) {
    if (pointer !== e.pointerId) return;
    const box = bed.getBoundingClientRect(), pct = v => Math.max(0, Math.min(100, 100 * v / box.width));
    locate(pct(e.clientX - box.left), pct(e.clientY - box.top));
  }
  bed.addEventListener('pointerdown', e => {
    if (pointer !== null || e.button) return;
    pointer = e.pointerId;
    try { bed.setPointerCapture(pointer); } catch (_) { /* already released */ }
    move(e);
  });
  bed.addEventListener('pointermove', move);
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => bed.addEventListener(type, e => {
    if (e.pointerId === pointer) pointer = null;
  }));
  sites.forEach(b => b.addEventListener('click', () => {
    const p = planes.find(q => q.site === b.dataset.site);
    locate(p.x, p.y);
  }));
  knobs.gain.addEventListener('input', tune);
  knobs.depth.addEventListener('input', tune);
  knobs.rotation.addEventListener('input', orient);
  knobs.tilt.addEventListener('input', orient);
  drill.addEventListener('click', () => {
    if (lesson.length) { lesson = []; guide(false); return; }
    const i = planes.findIndex(p => p.view === plane.view);
    lesson = planes.slice(i + 1).concat(planes.slice(0, i + 1)); goal = 0;
    orient();
  });
  next.addEventListener('click', () => {
    if (!lesson.length || next.disabled) return;
    if (++goal < lesson.length) { orient(); return; }
    label(coach, 'Sequence complete. You acquired all ' + lesson.length + ' planes in this case.');
    lesson = []; next.hidden = true; label(drill, 'Guided scan'); drill.focus();
  });
  find('.echo-reset').addEventListener('click', reset);
  panel.addEventListener('toggle', () => {
    if (!panel.isConnected) return;
    s.training = panel.open;
    deck.classList.toggle('echo-acquiring', panel.open);
    if (!panel.open) { reset(); live.show({ hideLabels: false, lost: false, miss: 0, oblique: 0, depth: 0, scanGain: 0 }); closeReview(); }
    else {
      reset();
      read(live.state()); tools();
      const screen = at('.echo-screen');
      if (deck.getBoundingClientRect().left < panel.getBoundingClientRect().left - 10) reveal(deck);
      else reveal(panel, env.win().getComputedStyle(screen).position === 'sticky' ? screen.offsetHeight + 8 : 0);
    }
  });
  function read() { if (panel.open) tools(); }

  const steer = at('.echo-steer'), beam = steer && steer.querySelector('input');
  function steerBeam() {
    if (!beam) return;
    const a = Number(beam.value);
    steer.querySelector('span').textContent = a + '°';
    beam.setAttribute('aria-valuetext', a + ' degrees');
    live.show({ beam: a });
  }
  if (beam) beam.addEventListener('input', steerBeam);
  const ruler = at('.echo-ruler'), labels = at('.echo-labels'), save = at('.echo-store');
  const note = at('.echo-distance'), review = at('.echo-compare'), gallery = at('.echo-gallery');
  function tools() {
    if (!ruler || !live) return;
    const st = live.state(), o = st.shown;
    const weak = o.lost || o.oblique > 0.5 || Math.abs(o.miss) > 0.5;
    save.disabled = weak;
    if (steer) steer.hidden = o.mode !== 'motion';
    ruler.disabled = weak || o.mode === 'doppler' || o.mode === 'motion';
    ruler.setAttribute('aria-pressed', String(st.measuring));
    labels.setAttribute('aria-pressed', String(!o.hideLabels));
    labels.disabled = st.measuring;
    label(review, 'Review (' + frames.length + ')');
    review.disabled = !frames.length;
    label(note, weak ? 'Centre the probe.' :
      st.measuring ? st.distance ? st.distance + ' · Drag either crosshair to adjust.' :
        st.points ? 'Place the second point inside the sector.' : 'Tap two points inside the sector. Use Enter and arrow keys.' :
      ruler.disabled ? 'Choose 2D or Colour to measure distance.' : '');
  }
  function reveal(el, inset) {
    const port = page.doc.getElementById('app'), nav = page.doc.getElementById('navbar');
    const scroll = port && port.scrollHeight > port.clientHeight && env.win().getComputedStyle(port).overflowY === 'auto' ? port : env.win();
    const top = Math.max(scroll === port ? port.getBoundingClientRect().top : 0, nav ? nav.getBoundingClientRect().bottom : 0);
    scroll.scrollBy(0, el.getBoundingClientRect().top - top - 10 - (inset || 0));
  }
  function closeReview() {
    if (!gallery) return;
    gallery.hidden = true; gallery.textContent = ''; review.setAttribute('aria-expanded', 'false');
  }
  function openReview() {
    review.setAttribute('aria-expanded', 'true');
    gallery.innerHTML = '<div class="echo-bar"><h3>Frame review</h3><button class="echo-key" type="button">Back to scan</button></div>' +
      '<p class="echo-note">The two most recent frames stay in memory until you reload. Save a PNG to keep a copy.</p>' +
      '<div class="echo-pair">' + frames.map((f, i) => '<figure><img alt="' + ui.esc(f.title + ', ' + f.info) + '" src="' + f.url +
        '"><figcaption><strong>' + ui.esc(f.title) + '</strong><div class="echo-bar"><a class="echo-key" download="simulation-' + ui.esc(f.view) +
        '-' + (i + 1) + '.png" href="' + f.url + '">Save PNG</a><button type="button" class="echo-key">Remove</button></div></figcaption></figure>').join('') + '</div>';
    gallery.hidden = false;
    const back = () => { closeReview(); save.focus({ preventScroll: true }); reveal(deck); };
    const first = gallery.querySelector('button');
    first.addEventListener('click', back);
    gallery.querySelectorAll('figure button').forEach((b, i) => b.addEventListener('click', () => {
      frames.splice(i, 1); tools();
      if (frames.length) openReview(); else back();
    }));
    first.focus({ preventScroll: true }); reveal(gallery);
  }
  ruler.addEventListener('click', () => live.calipers(!live.state().measuring));
  labels.addEventListener('click', () => { live.show({ hideLabels: !live.state().shown.hideLabels }); tools(); });
  save.addEventListener('click', () => {
    const frame = live.snapshot(); if (!frame) return;
    frames.push(frame);
    const replaced = frames.length > 2;
    if (replaced) frames.shift();
    closeReview(); tools();
    label(note, replaced ? 'Saved. Review now holds the latest two frames.' : 'Saved to frame review.');
  });
  review.addEventListener('click', () => { if (gallery.hidden) openReview(); else closeReview(); });
  if (panel.open) reset();
  return { preset, read, tools };
}

let caseObserver;
function mount(doc, env) {
  if (caseObserver) caseObserver.disconnect();
  const cases = doc.querySelector('.echo-cases');
  if (cases) {
    const row = cases.querySelector('.echo-list');
    const prev = cases.querySelector('.echo-prev'), next = cases.querySelector('.echo-next');
    function update() {
      prev.disabled = row.scrollLeft <= 1;
      next.disabled = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1;
    }
    function move(direction) {
      row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: env.reducedMotion() ? 'auto' : 'smooth' });
    }
    prev.onclick = () => move(-1);
    next.onclick = () => move(1);
    row.onscroll = update;
    if (env.win().ResizeObserver) {
      caseObserver = new (env.win().ResizeObserver)(update);
      caseObserver.observe(row);
    }
    env.win().requestAnimationFrame(update);
  }
  if (expanded && !expanded.isConnected) expanded = null;
  if (root.EchoSimUI) root.EchoSimUI.mount(doc, env);
  const host = env.screen() === 'echo' ? doc.querySelector('.echo-studio .echo-screen') : null;
  if (!host) { trainer = null; if (live) live.detach(); }
  if (!page && env.screen() === 'echo') { page = { doc, env }; doc.addEventListener('click', tap); doc.addEventListener('input', slide); doc.addEventListener('change', physChange); }
  /* The Simulator scans the same heart at the same rate, load and rhythm, whichever tab they were set on. */
  if (!host) { if (env.screen() === 'echo' && env.echo().tab === 'sim') applyPhysio(); return; }
  if (!live) live = root.EchoView.create({ doc, win: env.win(), reduced: () => env.reducedMotion(), changed, moved });
  trainer = null;
  live.show(Object.assign(env.ui().look(env.echo()), { hideLabels: false, beam: 0, lost: false, miss: 0, oblique: 0 }));
  const adjust = at('.echo-adjust');
  if (adjust) adjust.addEventListener('toggle', () => { if (adjust.isConnected) env.echo().adjusting = adjust.open; });
  const panel = at('.echo-training');
  if (panel) trainer = practice(panel, env);
  live.attach(host); changed(live.state()); moved(live.state());
  applyPhysio().then(() => { if (!live || !host) return; live.show(env.ui().look(env.echo())); changed(live.state()); });
  /* On a phone the diagnoses are one row that slides: the one that is chosen is brought into it. */
  const list = at('.echo-list'), on = at('.echo-pick.on'); if (list && on && list.scrollWidth > list.clientWidth) list.scrollLeft = on.offsetLeft - (list.clientWidth - on.offsetWidth) / 2;
}

function studioReady() { return !!(page && live && page.env.screen() === 'echo'); }
/* A picture is on the screen to be told what to show. */
function viewing() { return studioReady() && !!page.doc.querySelector('.echo-studio .echo-screen'); }
const NEEDS_PICTURE = ['view', 'mode', 'trace', 'sign', 'ghost'];
function applyStep(what, value) {
  if (!studioReady()) return Promise.resolve({ ok: false });
  if (NEEDS_PICTURE.indexOf(what) >= 0 && !viewing()) return Promise.resolve({ ok: false, why: 'no picture is on the screen' });
  /* The Visual guide always draws the normal heart and the Calculator draws none, so a chosen disease is shown on Reference. */
  if (what === 'disease' && ['visual', 'calculator'].indexOf(page.env.echo().tab) >= 0) page.env.echo().tab = 'reference';
  page.env.ui().step(page.env.echo(), what, value);
  return applyPhysio().then(() => { page.env.render(); return { ok: true }; });
}

root.EchoControls = { mount, view: () => live };
root.SystoleEchoStudio = {
  getState() { const liveView = live && live.state(); return { echo: page && page.env.echo(), view: liveView, physio: page && page.env.ui() ? page.env.ui().physioOf(page.env.echo()) : null, snapshot: root.EchoLive ? root.EchoLive.snapshot(page && page.env.ui() ? page.env.ui().look(page.env.echo()).id : 'normal') : null, teach: root.EchoTeach ? root.EchoTeach.apexContext(root.EchoTeach.snapshot(page && page.env.echo() ? (page.env.echo().pathCase || page.env.echo().disease || 'normal') : 'normal', page && page.env.ui() ? page.env.ui().physioOf(page.env.echo()) : null)) : null }; },
  setParam(name, value) { return applyStep(name, value); },
  selectDisease(id) {
    if (!studioReady()) return Promise.resolve({ ok: false });
    const known = !id || id === 'normal' || (root.Echo && root.Echo.DISEASES.some(d => d.id === id));
    if (!known) return Promise.resolve({ ok: false });
    return applyStep('disease', id === 'normal' ? null : id);
  },
  selectView(view) {
    if (!viewing()) return Promise.resolve({ ok: false, why: 'no picture is on the screen' });
    const id = page.env.ui().look(page.env.echo()).id;
    const allowed = page.env.ui().look({ disease: id === 'normal' ? null : id, view, tab: 'reference' }).view === view;
    if (!allowed) return Promise.resolve({ ok: false });
    return applyStep('view', view);
  },
  setMode(mode) {
    if (!studioReady() || ['2d', 'colour', 'doppler', 'motion'].indexOf(mode) < 0) return Promise.resolve({ ok: false });
    return applyStep('mode', mode);
  },
  play(on) { if (!viewing()) return { ok: false, why: 'no picture is on the screen' }; live.play(!!on); return { ok: true }; },
};
})(typeof window !== 'undefined' ? window : module.exports);
