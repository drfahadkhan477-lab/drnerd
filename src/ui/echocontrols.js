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

let live = null, page = null;
const at = sel => page.doc.querySelector('.echo-studio ' + sel), all = sel => Array.from(page.doc.querySelectorAll('.echo-studio ' + sel));

/* The clock's side: the play button, and where the slider stands. */
function changed(st) {
  const s = page.env.echo(), b = at('.echo-play'), speed = String(st.speed);
  s.playing = st.playing; s.speed = st.speed;
  if (b && b.getAttribute('data-on') !== String(st.playing)) { b.setAttribute('data-on', String(st.playing)); b.innerHTML = page.env.ui().playHtml(st.playing, page.env.icon); }
  all('[data-echo-do="speed"]').forEach(x => x.setAttribute('aria-pressed', String(x.getAttribute('data-value') === speed)));
  const c = at('.echo-cine'); if (!c) return;
  if (st.playing) c.removeAttribute('aria-valuetext'); else c.setAttribute('aria-valuetext', st.phase + ', beat ' + (Math.floor(st.t % st.beats) + 1) + ' of ' + st.beats);
}
function moved(st) { const c = at('.echo-cine'); if (c) c.value = st.t % st.beats; }

/* What follows from the view, the mode or the sign that was chosen. */
function follow() {
  const ui = page.env.ui(), s = page.env.echo(), o = ui.look(s), on = { view: o.view, mode: o.mode, sign: String(s.sign) };
  all('[data-echo-do][aria-pressed]').forEach(b => {
    const what = b.getAttribute('data-echo-do'); if (what === 'speed') return;
    b.setAttribute('aria-pressed', String(what === 'ghost' ? o.ghost : b.getAttribute('data-value') === on[what]));
  });
  const say = at('.echo-say'), words = ui.captionOf(s); if (say && say.textContent !== words) say.textContent = words;
  const card = at('.echo-view'), probe = at('.echo-probe');
  if (card) card.outerHTML = ui.viewCardHtml(o.view);
  if (probe) probe.setAttribute('style', ui.probeMove(o.view));
  live.show(o); changed(live.state());                       // a sign has its own moment, and the slider says which that is
}

function tap(e) {
  const b = e.target && e.target.closest ? e.target.closest('[data-echo-do]') : null; if (!b) return;
  const what = b.getAttribute('data-echo-do'), value = b.getAttribute('data-value'), env = page.env;
  if (what === 'measure' || what === 'clear') {
    env.ui().step(env.echo(), what, value); env.render(); env.toTop();
    const tab = at('[data-echo-tab="calculator"]'); if (tab) tab.focus(); return;
  }
  if (!live) return;
  if (what === 'play') return live.play(!live.state().playing);
  if (what === 'stop') return live.stop(value);
  if (what === 'speed') return live.speed(Number(value));
  env.ui().step(env.echo(), what, value);
  if (what === 'rhythm' || what === 'physio-reset' || what === 'disease') {
    applyPhysio().then(() => env.render());
    return;
  }
  follow();
}
function slide(e) {
  const c = e.target;
  if (live && c && c.classList && c.classList.contains('echo-cine')) { live.play(false); live.seek(Number(c.value)); return; }
  if (c && c.getAttribute && c.getAttribute('data-echo-phys') === 'gain') {
    page.env.ui().step(page.env.echo(), 'gain', c.value); follow();
  }
}
function physChange(e) {
  const c = e.target; if (!c || !c.getAttribute) return;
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
  if (root.EchoLive && !root.EchoLive.changed(over)) { root.EchoLive.clear(id); return Promise.resolve(); }
  return readyCirc().then(() => {
    if (!root.EchoLive) return;
    try { root.EchoLive.apply(id, over); } catch (_) { /* named hearts stay baked if the engine cannot run */ }
  });
}

function mount(doc, env) {
  const host = env.screen() === 'echo' ? doc.querySelector('.echo-studio .echo-screen') : null;
  if (!host) { if (live) live.detach(); }
  if (!page && env.screen() === 'echo') { page = { doc, env }; doc.addEventListener('click', tap); doc.addEventListener('input', slide); doc.addEventListener('change', physChange); }
  if (!host) return;
  if (!live) live = root.EchoView.create({ doc, win: env.win(), reduced: () => env.reducedMotion(), changed, moved });
  live.show(env.ui().look(env.echo())); live.attach(host); changed(live.state()); moved(live.state());
  applyPhysio().then(() => { if (!live || !host) return; live.show(env.ui().look(env.echo())); changed(live.state()); });
  /* On a phone the diagnoses are one row that slides: the one that is chosen is brought into it. */
  const list = at('.echo-list'), on = at('.echo-pick.on'); if (list && on && list.scrollWidth > list.clientWidth) list.scrollLeft = on.offsetLeft - (list.clientWidth - on.offsetWidth) / 2;
}

root.EchoControls = { mount, view: () => live };
root.SystoleEchoStudio = {
  getState() { const liveView = live && live.state(); return { echo: page && page.env.echo(), view: liveView, physio: page && page.env.ui() ? page.env.ui().physioOf(page.env.echo()) : null, snapshot: root.EchoLive ? root.EchoLive.snapshot(page && page.env.ui() ? page.env.ui().look(page.env.echo()).id : 'normal') : null, teach: root.EchoTeach ? root.EchoTeach.apexContext(root.EchoTeach.snapshot(page && page.env.echo() ? (page.env.echo().pathCase || page.env.echo().disease || 'normal') : 'normal', page && page.env.ui() ? page.env.ui().physioOf(page.env.echo()) : null)) : null }; },
  setParam(name, value) { if (!page) return { ok: false }; page.env.ui().step(page.env.echo(), name, value); return applyPhysio().then(() => { page.env.render(); return { ok: true }; }); },
};
})(typeof window !== 'undefined' ? window : module.exports);
