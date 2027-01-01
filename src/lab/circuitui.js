/* ═════════════════════════════════════════════
   circuitui.js — the Circuit on the screen: its door, a station, the marking and the result (issue #974).

   The rules are src/lab/circuit.js's and the stations src/lab/stations.js's. This draws them inside the Practice Lab, whose
   drawings of a strip and a pressure it borrows, with Echo Studio's live picture (src/ui/echoview.js) for the hearts.

     create(lab) → { html(), paint(), act(name, button), input(el), key(event), change(el), leave(), tile(), state() }
       lab       what it uses of src/lab/ui.js: root(), esc, kept (the Lab's record), topbar(title, right), banner(), LIVE,
                 drawStrip, drawTracing, audio() an AudioContext or null, say(text), show() draws this screen again,
                 today(), examDate()
       leave()   the clock stopped, what was written kept, and the heart put away: another screen, or another app

   THE RING is the circuit itself: ten arcs, one a station, the one being sat draining as its two minutes go. At the end it
   opens into a rose, each petal as long as what that station earned. It is drawn once a station and only its arc and its
   numerals move, so a second passing builds nothing. A screen reader has the same in words: the station, and the last fifteen
   seconds.

   THE CLOCK is the time between ticks, not a count of them, and a gap of over two seconds (a sleeping iPad, another app) is
   not the reader's time and is not taken. It is kept every five seconds and whenever the page is hidden.

   Held by tests/verify-circuit-pure.js over a document of its own. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const C = root.Circuit, S = root.Stations;
const VIEWS = { plax: 'Parasternal long axis', 'psax-av': 'Short axis, aortic valve', 'psax-mv': 'Short axis, mitral valve', 'psax-pm': 'Short axis, mid ventricle', a4c: 'Apical four chamber', a5c: 'Apical five chamber', a2c: 'Apical two chamber', a3c: 'Apical three chamber', ivc: 'Inferior vena cava' };
const KIND = { echo: 'Projection', ecg: 'Rhythm strip', trc: 'Pressure tracing' };
const ASK = { echo: 'Say what you see, name it, and say what you would do next.', ecg: 'Read the strip, name it, and say what you would do next.', trc: 'Describe the waves, name it, and say what you would do next.' };
const clipName = k => VIEWS[k.view] + (k.mode === 'colour' ? ', colour' : k.mode === 'doppler' ? ', Doppler' : '');

/* One arc of ten, from just past i tenths of the way round to just short of the next. */
function arc(i, r, gap) {
  const a = (i / C.N * 360 + gap - 90) * Math.PI / 180, b = ((i + 1) / C.N * 360 - gap - 90) * Math.PI / 180, p = x => (100 + r * Math.cos(x)).toFixed(2) + ' ' + (100 + r * Math.sin(x)).toFixed(2);
  return `M${p(a)}A${r} ${r} 0 0 1 ${p(b)}`;
}
function ring(run) {
  const n = run.stations.length, sit = run.phase === 'sit';
  const arcs = run.stations.map((s, i) => `<path class="plab-arc${sit && i < run.i ? ' plab-past' : ''}" d="${arc(i, 88, 3)}"/>` +
    (sit && i === run.i ? `<path class="plab-arc plab-now" id="plab-now" pathLength="100" stroke-dasharray="${left(run)} 100" d="${arc(i, 88, 3)}"/>` : '')).join('');
  return `<svg class="plab-ring" viewBox="0 0 200 200" aria-hidden="true">${arcs}<text class="plab-clock" font-size="42" id="plab-clock" x="100" y="104">${C.clock(run.left)}</text><text class="plab-of" font-size="13" x="100" y="130">${run.i + 1} of ${n}</text></svg>`;
}
const left = run => (run.left / C.EACH * 100).toFixed(2);
/* A petal for each station, from the hub outward by its share of the points; the diagnosis named fills it. */
function rose(r, names) {
  const at = (i, d, half) => { const a = ((i + .5 + half) / C.N * 360 - 90) * Math.PI / 180; return (100 + d * Math.cos(a)).toFixed(2) + ' ' + (100 + d * Math.sin(a)).toFixed(2); };
  const petal = (i, f) => { const d = 26 + 64 * f; return `M${at(i, 24, 0)}C${at(i, 24 + (d - 24) * .45, -.44)} ${at(i, d * .96, -.36)} ${at(i, d, 0)}C${at(i, d * .96, .36)} ${at(i, 24 + (d - 24) * .45, .44)} ${at(i, 24, 0)}Z`; };
  return `<svg class="plab-rose" viewBox="0 0 200 200" role="img" aria-label="${names}"><circle class="plab-rim" cx="100" cy="100" r="90"/>` +
    r.stations.map((s, i) => `<path class="plab-petal${s.named ? ' plab-named' : ''}" style="--i:${i}" d="${petal(i, s.got / s.of)}"/>`).join('') + `<text class="plab-clock" font-size="42" x="100" y="107">${r.named}</text></svg>`;
}

function create(lab) {
  const esc = lab.esc, $ = sel => lab.root() ? lab.root().querySelector(sel) : null;
  let run = null, result = null, clip = 0, timer = 0, was = 0, since = 0, echo = null, loading = null, noEcho = false, waiting = false, seat = '';

  const record = () => lab.kept.get();
  const keep = () => { lab.kept.set(Object.assign({}, record(), { circuit: run })); since = 0; };
  const station = () => S.byId(run.stations[run.i].id);

  /* ── the hearts, which the split build keeps in a file of their own ── */
  function hearts() {
    if (root.EchoView) return Promise.resolve(true);
    if (!root.ECHO_SRC) return Promise.resolve(false);
    if (!loading) loading = new Promise(done => {
      const s = document.createElement('script'); s.src = root.ECHO_SRC;
      s.onload = () => done(!!root.EchoView); s.onerror = () => { s.remove(); loading = null; done(false); };
      document.head.appendChild(s);
    });
    return loading;
  }
  const still = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  function heart(host, s) {
    const t = S.byId(s.id), k = t.clips[clip] || t.clips[0];
    if (!echo) echo = root.EchoView.create({ doc: document, win: root, reduced: still });
    root.EchoHeart.useVersion(t.key, s.version);
    echo.attach(host);
    /* Nameless, and the chambers with it: what is read on the picture then carries no grade (plain). The marking names them. */
    echo.show({ id: t.key, set: null, view: k.view, mode: k.mode, trace: k.trace || undefined, sign: null, ghost: false, title: '', place: clipName(k), plain: run.phase === 'sit', hideLabels: run.phase === 'sit' });
    echo.play(!still());
  }
  function putAway() { if (!echo) return; echo.play(false); echo.detach(); if (root.EchoHeart) Object.keys(root.EchoHeart.VERSIONS || {}).forEach(id => root.EchoHeart.useVersion(id, 0)); }

  /* ── the bell: two strikes of a small one, made here ── */
  function bell(strikes) {
    if (record().quiet) return;
    const ac = lab.audio(); if (!ac) return;
    for (let k = 0; k < strikes; k++) [[1174.7, .16], [2793, .07], [4186, .03]].forEach(([hz, loud], j) => {
      const o = ac.createOscillator(), g = ac.createGain(), at = ac.currentTime + .02 + k * .34;
      o.frequency.value = hz; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + .005); g.gain.exponentialRampToValueAtTime(.0001, at + 1.3 - j * .3);
      o.connect(g); g.connect(ac.destination); o.start(at); o.stop(at + 1.4);
    });
  }

  /* ── the clock ── */
  const now = () => root.performance && root.performance.now ? root.performance.now() : Date.now();
  function wind() { if (timer) return; was = now(); timer = root.setInterval(beat, 250); }
  function stop() { if (timer) root.clearInterval(timer); timer = 0; }
  function beat() {
    const t = now(), gap = t - was; was = t;
    if (!run || run.phase !== 'sit' || !$('#plab-clock')) { stop(); return; }
    if (document.hidden || gap > 2000) return;
    const what = C.tick(run, gap);
    if (what === 'bell' || what === 'done') { moved(what); return; }
    face(what);
    since += gap; if (since > 5000) keep();
  }
  function face(what) {
    const c = $('#plab-clock'), a = $('#plab-now'), said = C.clock(run.left);
    if (c && c.textContent !== said) { c.textContent = said; if (a) a.setAttribute('stroke-dasharray', left(run) + ' 100'); }
    if (run.left <= C.SOON) { const r = $('.plab-ring'); if (r) r.classList.add('plab-soon'); }
    if (what === 'soon') lab.say('Fifteen seconds left.');
  }
  function moved(what) {
    clip = 0; keep(); bell(what === 'done' ? 2 : 1);
    lab.show(); focus('#plab-station');
    lab.say(what === 'done' ? 'The circuit is over. Mark your answers.' : 'Station ' + (run.i + 1) + ' of ' + run.stations.length + '.');
  }
  const focus = sel => { const el = $(sel); if (el) el.focus({ preventScroll: true }); };

  /* ── the door ── */
  const quietBtn = () => `<button class="plab-btn" type="button" data-act="c-quiet" aria-pressed="${!record().quiet}">${record().quiet ? 'Bell off' : 'Bell on'}</button>`;
  function door() {
    const open = record().circuit, past = record().circuits, last = past[past.length - 1];
    const word = open ? (open.phase === 'sit' ? `You stopped at station ${open.i + 1} of ${open.stations.length}, with ${C.clock(open.left)} left.` : 'Ten answers are waiting to be marked.') : 'Echo, ECG and pressure tracings, as the clinical exam sets them. Two minutes each, then a bell. Nothing to choose from, and no going back.';
    return lab.topbar('The Circuit') + lab.banner() + `<div class="plab-door"><div class="plab-dial">${ring({ phase: 'door', i: 0, left: C.EACH, stations: Array.from({ length: C.N }) }).replace(/<text[\s\S]*<\/text>/, '<text class="plab-clock" font-size="42" x="100" y="107">10</text>')}</div>` +
      `<div class="plab-door-words"><h2 class="plab-serif">${open ? 'Your circuit is open' : 'Ten stations. Twenty minutes.'}</h2><p>${word}</p>` +
      (noEcho ? '<p class="plab-small plab-muted" role="status">The hearts could not be loaded, so this circuit has strips and pressures only.</p>' : '') +
      `<div class="plab-row">` + (open ? `<button class="plab-btn plab-primary" type="button" data-act="c-resume">${open.phase === 'sit' ? 'Go on' : 'Mark them'}</button><button class="plab-btn" type="button" data-act="c-drop">Discard it</button>`
        : `<button class="plab-btn plab-primary" type="button" data-act="c-start"${waiting ? ' disabled' : ''}>${waiting ? 'Setting the stations…' : 'Start'}</button>`) + quietBtn() + '</div>' +
      (last && !open ? `<p class="plab-small plab-muted">Last time you named ${last.named} of ${last.ids.length}, and had ${last.got} of ${last.of} points.</p>` : '') +
      '<p class="plab-small plab-muted">Type your answer, or say it aloud and leave the box empty. You mark yourself at the end. Every picture is computed, and no clinician has reviewed the mark schemes yet.</p></div></div>';
  }

  /* ── a station ── */
  const picture = t => t.kind === 'echo'
    ? `<div class="plab-echo" id="plab-heart"></div>` + (t.clips.length > 1 ? `<div class="plab-clips" role="group" aria-label="Pictures of this heart">${t.clips.map((k, i) => `<button class="plab-clip" type="button" data-act="c-clip" data-clip="${i}" aria-pressed="${i === clip}">${esc(clipName(k))}</button>`).join('')}</div>` : '')
    : `<div class="plab-stage"><canvas class="plab-view" role="img" aria-label="${t.kind === 'ecg' ? 'An ECG strip' : 'A pressure tracing, two beats'}"></canvas></div>`;
  function sitting() {
    const t = station(), s = run.stations[run.i], end = run.i + 1 === run.stations.length;
    return lab.topbar('The Circuit', KIND[t.kind]) + lab.banner() + `<div class="plab-sit${seat === t.id ? '' : ' plab-in'}"><div class="plab-card plab-pic">${picture(t)}</div>` +
      `<div class="plab-card plab-say"><div class="plab-dial">${ring(run)}</div><h2 id="plab-station" tabindex="-1"><span class="plab-sr">Station ${run.i + 1} of ${run.stations.length}. </span>${esc(t.stem)}</h2>` +
      `<label class="plab-small plab-muted" for="plab-said">${ASK[t.kind]}</label><textarea id="plab-said" rows="5" autocomplete="off" placeholder="Type, or say it aloud">${esc(s.said)}</textarea>` +
      `<button class="plab-btn plab-primary" type="button" data-act="c-next">${end ? 'Finish' : 'Next station'}</button></div></div>${lab.LIVE}`;
  }

  /* ── the marking ── */
  function marking() {
    const t = station(), s = run.stations[run.i], n = run.stations.length, had = s.marks.filter(Boolean).length;
    const points = t.points.map((p, k) => `<li><label class="plab-point"><input type="checkbox" data-mark="${k}"${s.marks[k] ? ' checked' : ''}><span><span class="plab-role">${S.ROLES[p[0]]}</span>${esc(p[1])}</span></label></li>`).join('');
    return lab.topbar('Marking', `${run.i + 1} of ${n}`) + lab.banner() + `<div class="plab-sit"><div class="plab-card plab-pic">${picture(t)}</div><div class="plab-card plab-say">` +
      `<h2 id="plab-station" tabindex="-1" class="plab-serif">${esc(t.name)}</h2><p class="plab-small plab-muted">${esc(t.stem)}</p>` +
      `<div class="plab-answer"><span class="plab-role">Your answer</span>${s.said.trim() ? esc(s.said) : '<span class="plab-muted">Nothing written. Mark what you said aloud.</span>'}</div>` +
      `<ul class="plab-scheme" aria-label="Mark scheme: tick what you had">${points}</ul><p class="plab-small plab-muted" id="plab-had" aria-live="polite">${had} of ${t.points.length}</p>` +
      `<div class="plab-row">${run.i ? '<button class="plab-btn" type="button" data-act="c-back">Back</button>' : ''}<button class="plab-btn plab-primary" type="button" data-act="c-on">${run.i + 1 === n ? 'See how it went' : 'Next'}</button></div></div></div>${lab.LIVE}`;
  }

  /* ── how it went ── */
  function told() {
    const r = result, bars = C.ROLE.map(k => `<div class="plab-bar"><span>${S.ROLES[k]}</span><span class="plab-track"><i style="width:${Math.round(r.roles[k][0] / r.roles[k][1] * 100)}%"></i></span><b>${r.roles[k][0]} of ${r.roles[k][1]}</b></div>`).join('');
    const rows = r.stations.map(s => { const t = S.byId(s.id); return `<li><span class="${s.named ? '' : 'plab-missed'}">${esc(t.name)}</span><b>${s.got} of ${s.of}</b></li>`; }).join('');
    return lab.topbar('The Circuit') + lab.banner() + `<div class="plab-door"><div class="plab-dial">${rose(r, `You named ${r.named} of ${r.stations.length}`)}</div><div class="plab-door-words"><h2 id="plab-station" tabindex="-1" class="plab-serif">You named ${r.named} of ${r.stations.length}</h2>` +
      `<p>${esc(C.line(r).replace(/^You named \d+ of \d+, and had/, 'You had'))}</p>${bars}</div></div>` +
      `<div class="plab-card"><h2>Station by station</h2><ol class="plab-rows">${rows}</ol><p class="plab-small plab-muted">The strips and pressures you could not name are due in their drills tomorrow.</p>` +
      `<div class="plab-row"><button class="plab-btn plab-primary" type="button" data-act="c-door">Done</button></div></div>${lab.LIVE}`;
  }

  function html() { if (run && run.phase === 'sit') return sitting(); if (result) return told(); return run ? marking() : door() + lab.LIVE; }
  function paint() {
    if (!run) { putAway(); return; }
    const s = run.stations[run.i], t = station(), host = $('#plab-heart');
    if (t.kind === 'echo' && host) { if (root.EchoView) heart(host, s); else hearts().then(ok => { if (ok && run && $('#plab-heart') === host) heart(host, s); }); }
    else { putAway(); const c = $('canvas.plab-view'); if (c) { if (t.kind === 'ecg') lab.drawStrip(c, root.Strips.trace(t.key, 6)); else lab.drawTracing(c, root.Tracings.byId(t.key), false); } }
    seat = t.id;
    if (run.phase === 'sit') wind(); else stop();
  }

  function start() {
    waiting = true; lab.audio(); lab.show();
    hearts().then(ok => {
      waiting = false; noEcho = !ok;
      if (!lab.root()) return;
      const recent = record().circuits.reduce((a, h) => a.concat(h.ids), []), V = ok && root.EchoHeart ? root.EchoHeart.VERSIONS || {} : {};
      run = C.begin(C.deal({ rnd: Math.random, recent, echo: ok, versions: id => (V[id] || []).length }));
      result = null; clip = 0; seat = ''; keep(); bell(1); lab.show(); focus('#plab-said');
    });
  }
  function done() {
    const r = C.finish(run, lab.today()), marked = run; result = C.read(run);
    let rec = Object.assign({}, record(), { circuit: null, circuits: record().circuits.concat(r) });
    /* A strip or a pressure met here is met: its drill schedules it by whether it was named. */
    marked.stations.forEach((s, i) => { const t = S.byId(s.id); if (t.kind !== 'echo') rec = root.LabProgress.record(rec, { id: s.id, correct: result.stations[i].named, today: lab.today(), examDate: lab.examDate() }); });
    run = null; lab.kept.set(rec); lab.show(); focus('#plab-station');
  }

  function act(name, b) {
    if (name === 'c-start') start();
    else if (name === 'c-resume') { run = C.clean(record().circuit); result = null; clip = 0; seat = ''; lab.audio(); lab.show(); focus(run && run.phase === 'sit' ? '#plab-said' : '#plab-station'); }
    else if (name === 'c-drop') { if (root.confirm('Discard this circuit? What you wrote in it goes too.')) { run = null; keep(); lab.show(); } }
    else if (name === 'c-quiet') { lab.kept.set(Object.assign({}, record(), { quiet: !record().quiet })); lab.show(); focus('[data-act="c-quiet"]'); if (!record().quiet) bell(1); }
    else if (name === 'c-clip') { clip = +b.dataset.clip; Array.from(lab.root().querySelectorAll('[data-clip]')).forEach((x, i) => x.setAttribute('aria-pressed', String(i === clip))); heart($('#plab-heart'), run.stations[run.i]); }
    else if (name === 'c-next') moved(C.next(run));
    else if (name === 'c-back' || name === 'c-on') {
      if (name === 'c-on' && run.i + 1 === run.stations.length) { done(); return; }
      run.i += name === 'c-on' ? 1 : -1; clip = 0; keep(); lab.show(); focus('#plab-station');
    }
    else if (name === 'c-door') { result = null; run = null; lab.show(); }
  }
  function input(el) { if (el.id === 'plab-said' && run) { C.say(run, el.value); since = Math.max(since, 4500); } }
  function change(el) {
    if (!run || !el.dataset || el.dataset.mark == null) return;
    C.mark(run, run.i, +el.dataset.mark, el.checked); keep();
    const s = run.stations[run.i], n = $('#plab-had'); if (n) n.textContent = `${s.marks.filter(Boolean).length} of ${s.marks.length}`;
  }
  /* Ctrl or Cmd with Enter, from the answer box: on to the next station, as a form is sent. */
  function key(e) { if (run && run.phase === 'sit' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); act('c-next'); return true; } return false; }
  function leave() { stop(); if (run) { keep(); run = null; } result = null; putAway(); }
  function tile() {
    const open = record().circuit, past = record().circuits, last = past[past.length - 1];
    return `<button class="plab-tile plab-tile-wide" data-act="circuit"><h2>The Circuit</h2><span class="plab-muted">Ten stations, two minutes each, and a bell: echo, ECG and pressures, with nothing to choose from.</span><span class="plab-count">${open ? '<span class="plab-due">One is open</span>' : last ? `Last time: named ${last.named} of ${last.ids.length}` : 'Not sat yet'}</span></button>`;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && run) keep(); });
  root.addEventListener('pagehide', () => { if (run) keep(); });
  return { html, paint, act, input, change, key, leave, tile, beat, state: () => run ? { phase: run.phase, i: run.i, left: run.left, id: run.stations[run.i].id, clip } : { phase: result ? 'told' : 'door' } };
}

root.CircuitUI = { create, ring, rose };
})(typeof window !== 'undefined' ? window : this);
