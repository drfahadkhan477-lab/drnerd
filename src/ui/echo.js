/* ═══════════════════════════════════════════════════════════════════════════
   echo.js (ui) — Echo Studio: a reference you can browse and a calculator
   you can drive, as tabs over the same data.

   STRINGS IN, STRINGS OUT. Every function here takes plain values and
   returns markup. Nothing reads the document, nothing writes it, nothing
   holds a timer. The patch that installs the screen does the wiring; this
   module does the thinking, which is what makes all of it testable in Node
   without a browser — and the numbers on this screen are clinical, so being
   able to test them without a build is the difference between a feature that
   is checked and one that is hoped over.

   IT RESTATES NO CLINICAL NUMBER. Every value, cutoff, unit and source comes
   from src/core/echo.js. A second copy of a cutoff living in the view layer
   is how two parts of an app come to disagree about what severe means, so
   there is no second copy: if a number appears on this screen and not in the
   core module, that is a bug in this file.

   ── THE FOUR TABS ────────────────────────────────────────────────────────

   REFERENCE   the live picture (src/ui/echoview.js) of the diagnosis picked,
               the normal heart until one is, and beside it the views that
               show it, what to look for, the numbers that grade it and how
               the view is obtained. A sign tapped is found on the picture.
   SIMULATOR   a patient and a probe held by the reader, and the slice it
               cuts (src/ui/echosim.js).
   CALCULATOR  enter what you measured and it derives the rest — continuity
               area, dimensionless index, PISA orifice, regurgitant volume,
               PASP, EF, mass — and grades each against the same tables the
               reference tab is showing, drawn as the scale the value is on.
   VISUAL      the normal heart in every view, stopped where it is full and
   GUIDE       where it is empty; a real echo; and how a study is read.

   ── WHAT THE PICTURE SHOWS IS A FUNCTION OF THE STATE ────────────────────

   step(state, what, value) is what a tap does to the page's ECHO, and
   look(state) what the picture then shows. Both are plain, so what a tap
   leads to is held in Node; src/ui/echocontrols.js only carries it out. A
   button names its step in data-echo-do, and its value in data-value.

   ── THE RULE THE CALCULATOR IS BUILT ON ──────────────────────────────────

   A row appears only when every input it needs is present. It never fills a
   gap with a default, never prints NaN, and never shows a grade for a number
   it had to guess at. Missing inputs are reported as missing, by name, which
   is more useful than a screen of blanks and much safer than a screen of
   confident wrong answers.
   ═══════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  var E = root.Echo, H = root.EchoHeart, G = root.EchoSigns, B = root.EchoBlind;

  var TABS = [
    { id: 'reference', label: 'Reference' },
    { id: 'sim', label: 'Simulator' },
    { id: 'calculator', label: 'Calculator' },
    { id: 'visual', label: 'Visual guide' },
    { id: 'cath', label: 'Cath lab' },
    { id: 'teach', label: 'Teach' },
  ];

  /* Markup is built from our own tables, but escaping is not optional just
     because today's inputs are trusted: the calculator echoes what was typed
     into the field, and a value that round-trips through innerHTML without
     escaping is the standard way this goes wrong later. */
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* A line of the core's own text, which writes cm2 for cm². */
  function txt(s) { return esc(s).replace(/\b(cm|m)2\b/g, '$1²'); }

  function num(v) { return typeof v === 'number' && isFinite(v); }

  /* A number for display: enough places to be useful, not so many as to
     imply a precision the measurement never had. */
  function fmt(v, places) {
    if (!num(v)) return '—';
    var p = typeof places === 'number' ? places : 2;
    return v.toFixed(p);
  }

  function byId(list, id) {
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; }
    return null;
  }

  /* ── tabs ───────────────────────────────────────────────────────────── */

  function tabId(requested) {
    for (var i = 0; i < TABS.length; i++) { if (TABS[i].id === requested) return TABS[i].id; }
    return TABS[0].id;
  }

  /* Line art inherits the active theme. Each view has a small schematic of its
     orientation so the chooser stays the same even in an unknown study. */
  var SYMBOLS = {
    reference: 'M3 5h18v13H3zM8 21h8M12 18v3M6 12h3l2-4 3 7 2-3h2',
    sim: 'M11 3l4 4-7 7-4-4zM5 12l-2 2 3 3 2-2M14 5c6-6 11 4 4 8s-3 9 2 7M9 19l2 2',
    calculator: 'M5 2.5h14v19H5zM8 6h8v3H8zM8 13h.1M12 13h.1M16 13h.1M8 17h.1M12 17h.1M16 17h.1',
    visual: 'M12 6C9 4 6 4 2 5v14c4-1 7-1 10 1 3-2 6-2 10-1V5c-4-1-7-1-10 1v14',
    pulse: 'M2 12h5l3-8 4 16 3-8h5',
    adjust: 'M3 6h5m4 0h9M3 18h11m4 0h3M3 12h12m4 0h2M8 4v4m7 2v4m-1 2v4',
    left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7',
    views: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    '2d': 'M12 3L2 16Q12 25 22 16ZM6 12q6 5 12 0',
    colour: 'M12 2C9 7 5 10 5 14a7 7 0 0 0 14 0c0-4-4-7-7-12ZM9 15q0 2 2 2',
    doppler: 'M2 17h20M4 12v3m3-8v8m3-12v12m3-6v6m3-3v3m3-1v1',
    motion: 'M3 5h18M3 19h18M3 10q3-6 6 0t6 0 6 0M3 14q3-6 6 0t6 0 6 0'
  };
  function symbol(id) {
    return '<svg class="echo-symbol" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + SYMBOLS[id] + '"/></svg>';
  }
  var WINDOWS = {
    plax: 'M13 21q9-5 17-1l5-1M10 26q9-5 20-1l11-2M14 29q13 6 20 0l-3-4M29 25l-5 2M34 28l6 1',
    'psax-av': 'M15 20q8-6 18 0M17 25a7 7 0 1 0 14 0 7 7 0 1 0-14 0M24 25v-6m0 6-6 3m6-3 6 3M10 27l5 2M33 26l5 2',
    'psax-mv': 'M12 24q0-9 15-10M15 24a9 9 0 1 0 18 0 9 9 0 1 0-18 0M18 24q6-6 12 0-6 6-12 0Z',
    'psax-pm': 'M12 24q0-9 15-10M15 24a9 9 0 1 0 18 0 9 9 0 1 0-18 0M17 28l4-2m10 2-4-2',
    a4c: 'M12 30q1-17 12-18 10 0 13 18M23 12v20M13 24l6 1m4 0-2-2m3 1 4-3m7 2-4 1',
    a5c: 'M12 30q1-17 12-18 10 0 13 18M22 12v9l-3 2m8-11v9l-3 4v7M13 24l5 1m9-4 3 2m5 0-3 2',
    a2c: 'M17 31q-4-16 8-20 10 5 5 20M16 24l6-2m9 2-5-3M12 24l2 5',
    a3c: 'M14 30q2-17 11-19 9 4 5 12l7 6M16 24l5-2m9 1-4-2m-1 3 4 8',
    subcostal: 'M14 18q11 7 21 0M11 23q13-4 26 0M10 27l28 2M18 22l1 9m10-9-1 9',
    ivc: 'M14 18q8 6 18-2M10 25q11 2 15-1l10-3M9 30l15-1q7-5 15-3M22 25l-2-5'
  };
  function windowIcon(id) {
    return '<svg class="echo-window" aria-hidden="true" viewBox="0 0 48 40" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round">' +
      '<path d="M24 3L3 29Q24 45 45 29Z" class="echo-sector"/><path class="echo-fan-line" d="M8 23Q24 35 40 23M16 13Q24 19 32 13"/>' +
      '<path class="echo-tissue" d="' + WINDOWS[id] + '"/><circle class="echo-notch" cx="31" cy="5" r="2.2"/></svg>';
  }

  function tabsHtml(active) {
    /* On Cath lab or Teach none of these is chosen, and the first keeps the row in reach of the Tab key. */
    var a = tabId(active), out = '', i, stop = TABS.slice(0, 4).some(function (t) { return t.id === a; }) ? a : TABS[0].id;
    /* The tablist stays the four browsing tabs. Cath lab and Teach open from
       the row under the panel, so the picture keys stay on the first screen. */
    for (i = 0; i < 4; i++) {
      var t = TABS[i], on = t.id === a;
      out += '<button class="echo-tab' + (on ? ' on' : '') + '" data-echo-tab="' + esc(t.id) + '"' +
        ' id="echo-tab-' + esc(t.id) + '" aria-controls="echo-panel" tabindex="' + (t.id === stop ? '0' : '-1') + '" role="tab" aria-selected="' + (on ? 'true' : 'false') + '">' + symbol(t.id) + esc(t.label) + '</button>';
    }
    return '<div class="echo-tabs" role="tablist" aria-label="Echo Studio">' + out + '</div>';
  }

  /* ── the live picture ──────────────────────────────────────────────────
     What a view is called on its button, beside the others; its full name is
     the table's, over how to obtain it. */
  var SHORT = { plax: 'Long axis', 'psax-av': 'Short axis: aortic valve', 'psax-mv': 'Short axis: mitral valve',
    'psax-pm': 'Short axis: papillary', a4c: 'Four chamber', a5c: 'Five chamber', a2c: 'Two chamber', a3c: 'Three chamber', subcostal: 'Subcostal', ivc: 'Vena cava' };
  var MODES = [['2d', '2D'], ['colour', 'Colour'], ['doppler', 'Doppler'], ['motion', 'M-mode']], SPEEDS = [[1, '1×', 'real time'], [0.5, '½×', 'half speed'], [0.25, '¼×', 'quarter speed']];

  var CINE_STEP = 0.02;                                 // of a beat; the last step is one short of the end, which is the beginning again

  /* An unknown heart is on the screen until it is named: scanned as any other, with nothing on the screen that names it. */
  function asking(s) { return !!(s.blind && !s.blind.done && s.tab !== 'visual'); }
  /* Named, and not yet graded: what is read on the screen still says no grade. */
  function grading(s) { return !!(s.blind && s.blind.done && B.GRADES[s.blind.id] && !s.blind.graded && s.tab !== 'visual'); }
  function heartOf(s) { return asking(s) ? s.blind.id : s.tab !== 'visual' && byId(E.DISEASES, s.disease) ? s.disease : 'normal'; }
  function nameOf(id) { var d = byId(E.DISEASES, id); return d ? d.name : 'Normal heart'; }
  /* The views on offer: the diagnosis's own, or every one that can be drawn. */
  function viewsOf(id, all10) {
    var d = all10 ? null : byId(E.DISEASES, id), all = d ? d.views : E.VIEWS.map(function (v) { return v.id; });
    return all.filter(function (v) { return H.POSES.indexOf(v) >= 0; });
  }
  /* What to look for in a heart, a line to each of its signs. */
  function linesOf(id) { var d = byId(E.DISEASES, id); return d ? d.qualitative : G.SIGNS.normal.map(function (g) { return g.text; }); }
  /* The visual guide has no list of signs, so it shows none, whatever is chosen on the reference tab. */
  function signOf(s) { var list = s.tab === 'visual' || asking(s) ? [] : G.SIGNS[heartOf(s)] || []; return typeof s.sign === 'number' && list[s.sign] ? list[s.sign] : null; }
  /* A sign's own trace, else the one asked for, else the one its diagnosis opens on; an unknown heart opens on what any study does. */
  function traceFor(s) { var g = signOf(s); return g && g.trace || (G.TRACES[s.trace] ? s.trace : asking(s) ? 'inflow' : G.traceOf(heartOf(s))); }
  /* What Doppler can be pointed at, in the order a study takes them. */
  var SAMPLES = ['inflow', 'annulus', 'stenosis', 'leak', 'lvot', 'aortic', 'aortic-leak', 'outflow', 'tricuspid', 'pulmonic', 'pulmonic-leak', 'hepatic'];
  var KINDS = { PW: 'pulsed', CW: 'continuous', TDI: 'tissue' };
  function samplesHtml(s) {
    var o = look(s);
    return '<label class="echo-sample"' + (o.mode === 'doppler' ? '' : ' hidden') + '><span>Sample</span><select data-echo-trace>' + SAMPLES.map(function (t) {
      return '<option value="' + t + '"' + (t === o.trace ? ' selected' : '') + '>' + esc(G.TRACES[t].name + ', ' + KINDS[G.TRACES[t].kind]) + '</option>'; }).join('') + '</select></label>';
  }

  /* What the picture shows in a state, as EchoView.show() takes it. */
  function look(s) {
    var id = heartOf(s), views = viewsOf(id, asking(s)), g = signOf(s), mode = byKey(MODES, s.mode) || '2d', view = views.indexOf(s.view) >= 0 ? s.view : views[0], o;
    if (mode === 'doppler') view = G.TRACES[traceFor(s)].view;
    o = { id: id, view: view, mode: mode, trace: traceFor(s), sign: g, set: g && g.set || null, ghost: !!s.ghost,
      title: asking(s) ? 'Unknown heart' : nameOf(id), plain: asking(s) || grading(s), place: byId(E.VIEWS, view).name,
      gain: typeof s.gain === 'number' && isFinite(s.gain) ? s.gain : 1, hr: s.hr || 75, beatMs: 60000 / (s.hr || 75) };
    if (g) o.at = g.at;
    return o;
  }
  function byKey(list, k) { for (var i = 0; i < list.length; i++) if (list[i][0] === k) return k; return null; }

  /* What a tap does. The view stays where it can, so that a new diagnosis
     changes the heart on the screen and not the way it is looked at. */
  function step(s, what, value) {
    var out = change(s, what, value);
    /* What was looked at while a heart is unknown, for the scan the answer is read beside. */
    if (asking(s) && s.tab !== 'sim') B.look(s.blind, look(s));     // the Simulator notes the views it holds itself
    /* The heart that is asked is the version it is asked in, until the question is left; every other heart is its own recipe. */
    if (H.useVersion) Object.keys(H.VERSIONS).forEach(function (id) { H.useVersion(id, s.blind && s.blind.id === id ? s.blind.version || 0 : 0); });
    return out;
  }
  function change(s, what, value) {
    var id, g;
    if (what === 'disease') {
      s.disease = byId(E.DISEASES, value) ? value : null; s.pathCase = null; s.sign = null; s.trace = null; s.blind = null; id = heartOf(s);
      if (viewsOf(id).indexOf(s.view) < 0) s.view = viewsOf(id)[0];
    } else if (what === 'view') {
      s.view = value; s.sign = null; if (s.mode === 'doppler' && G.TRACES[traceFor(s)].view !== value) s.mode = '2d';
    } else if (what === 'mode') {
      g = signOf(s); s.mode = byKey(MODES, value) || '2d'; if (g && (g.mode || '2d') !== s.mode && (g.mode || s.mode === 'doppler' || s.mode === 'motion')) s.sign = null;
      if (s.mode === 'doppler') s.view = G.TRACES[traceFor(s)].view;
    } else if (what === 'sign') {
      value = Number(value); if (s.sign === value) { s.sign = null; return s; }
      s.sign = value; g = signOf(s); if (g) { s.view = g.view; s.mode = g.mode || '2d'; }
    } else if (what === 'trace') {
      if (G.TRACES[value]) { s.sign = null; s.trace = value; s.mode = 'doppler'; s.view = G.TRACES[value].view; }
    } else if (what === 'blind') {
      /* value is where chance comes from, handed in so that a question can be asked again in a test. */
      s.asked = s.asked || []; var back = s.review || {};
      s.blind = B.start(s.asked, typeof value === 'function' ? value : Math.random, { due: back.due, was: function (id) { return (back.was || {})[id]; }, versions: function (id) { return (H.VERSIONS[id] || []).length; } }); s.asked.push(s.blind);
      s.disease = null; s.pathCase = null; s.sign = null; s.trace = null; s.ghost = false; s.tab = s.tab === 'sim' ? 'sim' : 'reference'; /* where it is asked: the Simulator, or else Reference, whichever tab lists it */ s.mode = '2d'; s.view = viewsOf('normal')[0]; step(s, 'physio-reset');
    } else if (what === 'grade') { if (s.blind && B.GRADES[s.blind.id] && gradesOf(s.blind.id).indexOf(value) >= 0) B.grade(s.blind, value);
    } else if (what === 'name') {
      if (asking(s) && B.answer(s.blind, value).done) { s.disease = byId(E.DISEASES, s.blind.id) ? s.blind.id : null; if (viewsOf(heartOf(s)).indexOf(s.view) < 0 && s.mode !== 'doppler') s.view = viewsOf(heartOf(s))[0]; }
    } else if (what === 'all') s.only = null;
    else if (what === 'ghost') s.ghost = !s.ghost;
    else if (what === 'measure') { s.fields = asked(G.measure(value, E)); s.from = value; s.how = G.measuredHow(value, E); s.tab = 'calculator'; }
    else if (what === 'clear') { s.fields = {}; s.from = null; s.how = null; }
    else if (what === 'gain') { s.gain = Math.max(0.5, Math.min(1.8, Number(value) || 1)); }
    else if (what === 'hr' || what === 'preload' || what === 'afterload' || what === 'contractility') {
      s[what] = Number(value);
    } else if (what === 'rhythm') { s.rhythm = value === 'afib' ? 'afib' : 'sinus'; }
    else if (what === 'physio-reset') { s.hr = 75; s.preload = 1; s.afterload = 1; s.contractility = 1; s.rhythm = 'sinus'; }
    return s;
  }
  function physioOf(s) {
    s = s || {};
    return { hr: s.hr || 75, preload: s.preload || 1, afterload: s.afterload || 1, contractility: s.contractility || 1, rhythm: s.rhythm === 'afib' ? 'afib' : 'sinus', seed: 1 };
  }

  /* The line under the picture: what is being read, or how to work it. */
  function captionOf(s) {
    var o = look(s);
    if (o.mode === 'doppler') return G.caption(o.id, o.trace, E, o.plain);
    if (o.mode === 'motion') return 'M-mode samples the drawing over time. Depth runs down the screen. Steer the line through a wall or leaflet. The cursor follows the ECG.';
    if (o.mode === 'colour') return 'Jet paths are drawn. Red is toward the probe, blue is away. Past ' + Math.round(root.EchoScan.NYQUIST * 100) + ' cm/s the colour wraps round, so a fast jet turns to mosaic.';
    return 'Teaching drawing with modelled volumes and illustrated wall and valve motion. Drag across it to move through the beat; tap it to stop or start.';
  }

  /* Where the probe goes for a view, on a chest seen from the front, and
     which way its index mark points: clockwise from the head. Read from the
     table's own words, so there is one account of how a view is obtained.
     It is drawn as its footprint, with the mark at one end and the slice it
     looks through along it. */
  function probeAt(viewId, mannequin) {
    var v = byId(E.VIEWS, viewId) || E.VIEWS[0], w = v.window, m = v.mark;
    var at = /^Suprasternal/.test(w) ? [60, 25] : /^Subxiphoid/.test(w) ? [60, 92] : /^Apex/.test(w) ? [80, 78] : [70, 53];
    if (mannequin) at = /^Subxiphoid/.test(w) ? [50, 74] : /^Apex/.test(w) ? [71, 52] : [57, 37];
    return { x: at[0], y: at[1], turn: /right shoulder/.test(m) ? -50 : /left shoulder/.test(m) ? 50 : /left side/.test(m) ? 90 : 0 };
  }
  /* The plane a probe must reach for this view. Rotation is relative to the
     window's starting plane. Tilt is a teaching stop, not an incidence angle. */
  function contact(view) {
    var p = probeAt(view, true), v = byId(E.VIEWS, view);
    p.site = /^Subxiphoid/.test(v.window) ? 'Subcostal' : /^Apex/.test(v.window) ? 'Apical' : 'Parasternal';
    p.angle = v.angle;
    p.tilt = view === 'psax-pm' ? -100 : view === 'psax-av' || view === 'a5c' ? 100 : 0;
    p.name = v.name;
    p.view = view;
    return p;
  }
  function trainerHtml(o, open) {
    var points = [];
    viewsOf(o.id, o.plain).forEach(function (v) {
      var p = contact(v);
      if (!points.some(function (q) { return q.site === p.site; })) points.push(p);
    });
    function dial(key, title, low, high) {
      return '<label>' + title + '<span></span><input type="range" data-scan="' + key +
        '" min="' + low + '" max="' + high + '" value="0"></label>';
    }
    return '<details class="echo-training"' + (open ? ' open' : '') + '><summary>' +
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">' +
      '<path d="M12 3 2 17Q12 25 22 17ZM8 9Q12 12 16 9M5 13Q12 18 19 13"/></svg>' +
      'Probe practice</summary>' +
      '<div class="echo-workbench"><div class="echo-subject">' +
      '<div class="echo-bed"><img draggable="false" src="' + esc((root.ECHO_MEDIA || {}).trainer) + '" alt="Training mannequin facing you, patient’s left on your right">' +
      '<svg viewBox="0 0 100 100" aria-hidden="true">' +
      '<defs><linearGradient id="echo-shell"><stop stop-color="var(--echo-grip)"/><stop offset=".35" stop-color="white"/><stop offset=".8" stop-color="var(--echo-rim)"/><stop offset="1" stop-color="var(--echo-grip)"/></linearGradient></defs>' +
      points.map(function (p) { return '<g transform="translate(' + p.x + ' ' + p.y + ')">' +
        '<circle r="6" fill="var(--echo-target)" stroke="white" stroke-width=".55" stroke-dasharray="2 1"/><path d="M-2 0H2M0-2V2" stroke="white" stroke-width=".6"/></g>'; }).join('') +
      '<path class="echo-cable" stroke="var(--echo-cable)" stroke-width="2" fill="none"/>' +
      '<g class="echo-device"><path d="M0 -12V-5" stroke="var(--echo-index)" stroke-width=".8"/>' +
      '<path fill="url(#echo-shell)" stroke="var(--echo-cable)" stroke-width=".45" d="M-4 -3Q0 -5 4 -3L4 3C4 6 2 6 2 11V15H-2V11C-2 6 -4 6 -4 3Z"/>' +
      '<path d="M-2 11H2M-2 12H2M-2 13H2M-2 14H2" stroke="var(--echo-grip)" stroke-width=".45"/>' +
      '<rect x="-4" y="-3" width="8" height="5" rx="1" fill="var(--echo-face)"/><circle cy="-3" r="1.4" fill="var(--echo-index)" stroke="white" stroke-width=".5"/></g></svg>' +
      '<span>R</span><span>L</span></div>' +
      '<div class="echo-sites" role="group" aria-label="Acoustic window">' + points.map(function (p) {
        return '<button class="echo-key" type="button" data-site="' + p.site + '">' + p.site + '</button>';
      }).join('') + '</div></div>' +
      '<div class="echo-instrument"><div class="echo-signal"><i aria-hidden="true"></i><span></span></div>' +
      '<div class="echo-contact" role="status"></div>' +
      '<div class="echo-dials">' + dial('rotation', 'Rotate', 0, 120) + dial('tilt', 'Tilt', -100, 100) +
      dial('gain', 'Gain', -18, 18) + dial('depth', 'Depth offset', -3, 6) + '</div>' +
      '<div class="echo-bar"><button type="button" class="echo-key echo-drill">Guided scan</button>' +
      '<button type="button" class="echo-key echo-reset">Reset probe</button></div></div></div>' +
      '<div class="echo-coach"><div role="status"></div><button type="button" class="echo-key" hidden>Next plane</button></div>' +
      '</details>';
  }
  function toolsHtml() {
    return '<div class="echo-tools" role="group" aria-label="Scan tools">' +
      '<button type="button" class="echo-key echo-ruler" aria-pressed="false">Calipers</button>' +
      '<button type="button" class="echo-key echo-labels" aria-pressed="true">Labels</button>' +
      '<button type="button" class="echo-key echo-store">Save frame</button>' +
      '<button type="button" class="echo-key echo-compare" aria-expanded="false" disabled>Review (0)</button></div>' +
      '<div class="echo-distance" role="status"></div>';
  }
  function probeMove(viewId) { var p = probeAt(viewId); return 'transform:translate(' + p.x + 'px,' + p.y + 'px) rotate(' + p.turn + 'deg)'; }
  function chestHtml(viewId) {
    return '<svg class="echo-chest" viewBox="0 0 120 120" aria-hidden="true"><path class="echo-body" d="M46 4c0 9-3 12-14 16C19 25 12 30 10 44l-3 72h18l3-58c1 16 3 34 3 58h58c0-24 2-42 3-58l3 58h18l-3-72c-2-14-9-19-22-24-11-4-14-7-14-16"/>' +
      '<path class="echo-ribs" d="M60 30v44M60 38c-8-3-18-3-25 1M60 38c8-3 18-3 25 1M60 48c-9-2-20-1-27 4M60 48c9-2 20-1 27 4M60 58c-9-1-19 1-26 7M60 58c9-1 19 1 26 7M60 68c-8 1-16 5-22 12M60 68c8 1 16 5 22 12"/>' +
      '<g class="echo-probe" style="' + probeMove(viewId) + '"><path class="echo-slice" d="M0-27v54"/><rect x="-5" y="-10" width="10" height="20" rx="4"/><circle cy="-15.5" r="2.8"/></g></svg>';
  }

  function viewCardHtml(viewId) {
    var v = byId(E.VIEWS, viewId);
    if (!v) return '';
    return '<div class="echo-view">' +
      '<b>' + esc(v.name) + '</b>' +
      '<dl>' +
      '<dt>Window</dt><dd>' + esc(v.window) + '</dd>' +
      '<dt>Position</dt><dd>' + esc(v.position) + '</dd>' +
      '<dt>Index mark</dt><dd>' + esc(v.mark) + '</dd>' +
      '<dt>Angle</dt><dd>' + esc(v.angle) + '°</dd>' +
      '<dt>For</dt><dd>' + esc(v.forWhat) + '</dd>' +
      '</dl></div>';
  }

  /* A button that stays pressed for as long as what it chose is shown. */
  function press(what, value, on, label, extra) {
    return '<button type="button" class="echo-key" data-echo-do="' + esc(what) + '" data-value="' + esc(value) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' + (extra || '') + '>' + label + '</button>';
  }
  function group(label, inner) { return '<span class="echo-seg" role="group" aria-label="' + esc(label) + '">' + inner + '</span>'; }
  function playHtml(on, ic) { return (ic ? ic(on ? 'pause' : 'play', 'icon-sm') : '') + '<span>' + (on ? 'Pause' : 'Play') + '</span>'; }
  function physSlider(id, label, value, min, max, step, unit) {
    return '<label class="echo-phys-field"><span>' + esc(label) + '</span>' +
      '<input type="range" data-echo-phys="' + esc(id) + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + esc(value) + '" aria-label="' + esc(label) + '">' +
      '<span class="echo-phys-val">' + esc(String(value)) + esc(unit) + '</span></label>';
  }

  /* The picture, what works it, and `notes`, which are read beside it: under
     it, with the picture held at the top, or in a second column. The canvas
     itself is put into .echo-screen once the screen is in the document. */
  function expandHtml(ic) {
    return '<button type="button" class="echo-key echo-expand" aria-haspopup="dialog" aria-label="Full screen" title="Full screen">' +
      (ic ? ic('expand', 'icon-sm') : '') + '<span>Full screen</span></button>';
  }

  // Observation prompts are the same for every case, including blind practice.
  var WATCH = {
    plax: 'Pause at end-diastole and end-systole. Compare the space between the septum and the posterior wall.',
    'psax-av': 'Follow the cusps from closure to opening. Watch the shape of the opening in the centre.',
    'psax-mv': 'Follow the edges of both mitral leaflets as they separate and meet.',
    'psax-pm': 'Use the papillary muscles to keep your bearings as you compare wall thickening around the ring.',
    a4c: 'Follow both atrioventricular valves, then compare how the two ventricles change size during contraction.',
    a5c: 'Trace the path from the left ventricle through the aortic valve. Switch to Colour to follow ejection.',
    a2c: 'Trace both walls from the mitral annulus to the apex. Compare their inward motion.',
    a3c: 'Watch the mitral and aortic valves in sequence. Which opens as the ventricle ejects?',
    subcostal: 'Start at the liver and follow the outline of the heart. Locate the right ventricle nearest the probe.',
    ivc: 'Follow the vena cava to the right atrium. Watch the vessel walls over several beats.'
  };
  function landmarksHtml(view) {
    var v = byId(E.VIEWS, view);
    return '<div class="echo-landmarks" data-view="' + esc(view) + '"><b>' + esc(v.name) + '</b><p>' + esc(v.sees.join(' · ')) +
      '</p><strong>Use this view for</strong><p>' + esc(v.forWhat) + '</p><p class="echo-watch">' + symbol('reference') + esc(WATCH[view]) + '</p></div>';
  }

  function liveHtml(state, ic, notes, guide) {
    var s = state || {}, o = look(s), liveBeat = H.beat(o.id), n = (liveBeat && liveBeat.rhythm === 'afib' ? liveBeat.beats : (H.CASES[o.id] || {}).beats) || 3;
    /* The question leads beside a picture given its room, and so does its answer; the sliders that would change the heart wait. */
    var lead = asking(s) ? askHtml(s) : verdictHtml(s);
    return '<div class="echo-live' + (s.training ? ' echo-acquiring' : '') + (lead ? ' echo-asked' : '') + '"><div class="echo-stage">' +
      '<div class="echo-monitor"><strong>' + esc(o.title) + '</strong><span class="echo-status">' + symbol('pulse') + '<span></span></span></div><div class="echo-screen"></div><div class="echo-console">' +
      '<div class="echo-bar"><button type="button" class="echo-key echo-play" data-echo-do="play">' + playHtml(s.playing !== false, ic) + '</button>' +
      '<input type="range" class="echo-cine" min="0" max="' + (n - CINE_STEP) + '" step="' + CINE_STEP + '" value="0" style="--beats:' + n + '" aria-label="Place in the heartbeat">' + expandHtml(ic) + '</div>' +
      '<div class="echo-bar">' + group('Picture', MODES.map(function (x) { return press('mode', x[0], o.mode === x[0], symbol(x[0]) + x[1]); }).join('')) +
      group('Speed', SPEEDS.map(function (x) { return press('speed', x[0], (s.speed || 1) === x[0], x[1], ' aria-label="' + x[1] + ' ' + x[2] + '"'); }).join('')) +
      group('Stop at', '<button type="button" class="echo-key" data-echo-do="stop" data-value="full">End-diastole</button><button type="button" class="echo-key" data-echo-do="stop" data-value="empty">End-systole</button>') +
      (o.id === 'normal' || o.plain ? '' : press('ghost', '', !!s.ghost, 'Normal outline')) + '</div>' +
      '<label class="echo-steer"' + (o.mode === 'motion' ? '' : ' hidden') + '>M-mode beam <input type="range" min="-35" max="35" value="0"><span>0°</span></label>' +
      samplesHtml(s) + toolsHtml() + '<p class="echo-say" aria-live="polite">' + esc(captionOf(s)) + '</p></div></div>' +
      '<div class="echo-sidebar">' +
      '<section class="echo-windows"><h2>' + symbol('views') + 'Scan views</h2><div class="echo-views" role="group" aria-label="View">' + viewsOf(o.id, o.plain).map(function (v) { return press('view', v, v === o.view, windowIcon(v) + '<span>' + esc(SHORT[v]) + '</span>'); }).join('') + '</div>' + landmarksHtml(o.view) + '</section>' +
      '<div class="echo-notes">' + lead + (guide ? '' : trainerHtml(o, s.training)) + (guide ? notes : '') +
      /* Until it is graded, too: the number is read off the picture, and a control would change it. */
      (asking(s) || grading(s) ? '' : '<details class="echo-adjust"' + (s.adjusting ? ' open' : '') + '><summary>' + symbol('adjust') + 'Heart rate, loading and gain</summary><div class="echo-phys" role="group" aria-label="Physiology and display">' +
      physSlider('hr', 'Heart rate', s.hr || 75, 50, 110, 1, ' /min') +
      physSlider('preload', 'Preload', s.preload || 1, 0.7, 1.4, 0.05, '×') +
      physSlider('afterload', 'Afterload', s.afterload || 1, 0.7, 1.6, 0.05, '×') +
      physSlider('contractility', 'Contractility', s.contractility || 1, 0.6, 1.6, 0.05, '×') +
      physSlider('gain', 'Display gain', s.gain || 1, 0.5, 1.6, 0.05, '×') +
      press('rhythm', (s.rhythm === 'afib' ? 'sinus' : 'afib'), s.rhythm === 'afib', s.rhythm === 'afib' ? 'Sinus rhythm' : 'Atrial fibrillation') +
      '<button type="button" class="echo-key" data-echo-do="physio-reset">Reset physiology</button></div></details>') +
      (guide ? trainerHtml(o, s.training) : notes || '') + '</div></div></div><div class="echo-gallery" hidden></div>';
  }
  function getHtml(viewId) {
    return '<h3>Getting this view</h3><div class="echo-get">' + chestHtml(viewId) + viewCardHtml(viewId) + '</div>';
  }

  /* ── reference tab ──────────────────────────────────────────────────── */

  /* s, where it is given, is the page's: how many hearts are due for review, and the chapter whose hearts alone are listed. */
  function diseaseListHtml(selectedId, unknown, s) {
    var due = s && s.review && s.review.due.length, only = s && s.only, known = !!byId(E.DISEASES, selectedId) || !!unknown, one = function (id, name, on) {
      return '<button type="button" class="echo-pick' + (on ? ' on' : '') + '" data-echo-disease="' + esc(id) + '"' + (on ? ' aria-current="true"' : '') + '>' + esc(name) + '</button>'; };
    return '<div class="echo-cases"><button type="button" class="echo-key echo-prev" aria-label="Previous diagnoses">' + symbol('left') + '</button><div class="echo-list" role="group" aria-label="Diagnosis">' +
      '<button type="button" class="echo-pick echo-unknown' + (unknown ? ' on' : '') + '" data-echo-do="blind"' + (unknown ? ' aria-current="true"' : '') + '>Unknown heart' + (due ? ' <span class="echo-due">' + due + ' due</span>' : '') + '</button>' +
      (only ? '<button type="button" class="echo-pick" data-echo-do="all">All hearts</button>' : one('', 'Normal heart', !known)) +
      E.DISEASES.filter(function (d) { return !only || only.indexOf(d.id) >= 0; }).map(function (d) { return one(d.id, d.name, d.id === selectedId); }).join('') + '</div><button type="button" class="echo-key echo-next" aria-label="More diagnoses">' + symbol('right') + '</button></div>';
  }

  /* A range as the table holds it. Where the source gives separate ranges
     for men and women, `normal` is the men's and `normalF` the women's, and
     both are shown: printing only one reads a normal woman's value as
     abnormal, which is what this screen did for four measurements. */
  function rangeHtml(m) {
    /* Both ends at the same precision. A number prints as JavaScript holds
       it, so the men's septal range read "0.6–1 cm" and LVIDs "2.5–4 cm":
       the table says 1.0 and 4.0, and a reference screen should too. */
    var places = function (v) { var t = String(v), i = t.indexOf('.'); return i < 0 ? 0 : t.length - i - 1; };
    var one = function (r) {
      var p = Math.max(places(r[0]), places(r[1]));
      return esc(r[0].toFixed(p)) + '–' + esc(r[1].toFixed(p)) + ' ' + esc(m.units);
    };
    if (m.normalText) return esc(m.normalText);
    if (!m.normalF) return one(m.normal);
    return one(m.normal) + ' <span class="echo-sex">men</span><br>' +
      one(m.normalF) + ' <span class="echo-sex">women</span>';
  }

  function measureRowHtml(measureId) {
    var m = byId(E.MEASUREMENTS, measureId);
    if (!m) return '';
    var view = byId(E.VIEWS, m.view);
    /* THE NOTE IS SHOWN NOW. Every measurement carried one — the teaching
       point, and for two of them the women's range — and nothing rendered
       it: fourteen notes of declared data that no screen read. */
    return '<tr>' +
      '<td>' + esc(m.name) + (m.note ? '<div class="echo-note">' + esc(m.note) + '</div>' : '') + '</td>' +
      '<td>' + rangeHtml(m) + '</td>' +
      '<td>' + esc(view ? view.name : m.view) + '</td>' +
      '<td class="echo-ref">' + esc(m.ref) + '</td>' +
      '</tr>';
  }

  /* What is read beside the picture: the heart's name, its signs, each a
     button that finds itself on the picture, the numbers that grade it, and
     how the view on the screen is obtained. */
  /* The question, while a heart is unknown; and once it is named, what settles it, and what the heart it was taken for shows. */
  function askHtml(s) {
    var q = s.blind, t = B.tally(s.asked);
    return '<div class="echo-blind"><h2 tabindex="-1">Unknown heart</h2>' + (q.due ? '<p class="echo-note">Due for review: you have named this one wrongly before.</p>' : '') + '<p>Scan it as you would a patient: every view, colour and each Doppler sample is open. Then name it.</p>' +
      '<h3>What is it?</h3><div class="echo-options">' + q.options.map(function (id) { return '<button type="button" class="echo-key" data-echo-do="name" data-value="' + esc(id) + '">' + esc(nameOf(id)) + '</button>'; }).join('') + '</div>' +
      (t.asked ? '<p class="echo-note">' + tallyText(t) + '</p>' : '') + '</div>';
  }
  /* A heart's name inside a sentence. */
  function inLine(id) { return id === 'normal' ? 'a normal heart' : nameOf(id).charAt(0).toLowerCase() + nameOf(id).slice(1); }
  function tallyText(t) { return 'Named right: ' + t.right + ' of ' + t.asked + ' since you opened the app.'; }
  function verdictHtml(s) {
    var v = B && s.tab !== 'visual' && B.verdict(s.blind); if (!v) return '';
    return '<div class="echo-verdict" data-right="' + v.right + '" role="status"><h2 tabindex="-1">' + (v.right ? 'Right: ' : 'Not quite. This is ') + esc(inLine(v.truth)) + '</h2>' +
      '<p><b>What settles it.</b> ' + esc(v.tell) + '</p>' +
      (v.right ? '' : '<p><b>' + esc(nameOf(v.chosen)) + ' would show:</b> ' + esc(v.instead) + '</p>') + (s.blind.back ? '<p class="echo-back">It comes back for review ' + esc(s.blind.back) + ', with other numbers.</p>' : '') + gradeHtml(s) + scanHtml(s) +
      '<div class="echo-bar"><button type="button" class="echo-key" data-echo-do="blind">Another unknown heart</button><span class="echo-note">' + tallyText(B.tally(s.asked)) + '</span></div></div>';
  }
  /* The number a reader takes off the trace, as the trace prints it, and the grade the table gives it: of the heart that was asked,
     which is the one at rest. A control moved since would make another heart of it, with another grade. */
  function readOf(id) { return H.atRest(id, function () { return readAtRest(id); }); }
  function readAtRest(id) {
    var g = B.GRADES[id];
    if (g.pressure) { var j = G.measure(id, E), ra = E.raPressure(j.ivcD, j.ivcCollapse), sum = Math.round(E.pasp(j.trVmax, ra)); return { value: sum, grade: { grade: String(sum) }, trace: g.trace, ra: ra, jet: j }; }
    if (g.pisa) { var m = G.measure(id, E), ero = E.pisaEro(m.pisaR, m.alias, m.regVmax); return { value: +ero.toFixed(2), grade: E.grade(g.lesion, ero), band: byId(E.LESIONS, g.lesion), trace: g.trace, pisa: m }; }
    if (g.half) { var ms = G.read(id, g.trace, E, true).ms; return { value: ms, grade: E.grade(g.lesion, ms), band: byId(E.LESIONS, g.lesion), trace: g.trace }; }
    var r = G.read(id, g.trace, E, true), value = g.trace === 'stenosis' ? +E.mvaByPht(r.ms).toFixed(1) : +Math.abs(r.marks[0].v).toFixed(1);
    return { value: value, grade: E.grade(g.lesion, value), band: byId(E.LESIONS, g.lesion), trace: g.trace };
  }
  /* What a pressure can be answered as: the gradient with nothing added, and with each right atrial pressure the calculator gives. */
  function pressuresOf(id) { var v = readOf(id).jet.trVmax; return [0, 3, 8, 15].map(function (ra) { return { ra: ra, sum: String(Math.round(E.pasp(v, ra))) }; }); }
  function gradesOf(id) { return B.GRADES[id].pressure ? pressuresOf(id).map(function (x) { return x.sum; }) : byId(E.LESIONS, B.GRADES[id].lesion).bands.map(function (b) { return b.grade; }).filter(function (x, i, a) { return a.indexOf(x) === i; }); }
  function pressureHtml(q, g) {
    var r = readOf(q.id), j = r.jet, grad = Math.round(E.gradient(j.trVmax)), wide = j.ivcD > 2.1, falls = j.ivcCollapse > 50;
    if (!q.graded) return '<div class="echo-grade-it"><h3 tabindex="-1">Now work out its pressure</h3><p>What is the right ventricle’s systolic pressure? Read the peak off the ' + esc(G.TRACES[g.trace].name.toLowerCase()) + ' Doppler. The vena cava is ' + j.ivcD.toFixed(1) + ' cm across and narrows by ' + j.ivcCollapse + '% with a sniff.</p>' +
      '<div class="echo-bar"><button type="button" class="echo-key" data-echo-do="trace" data-value="' + esc(g.trace) + '">Open that Doppler</button></div>' +
      '<div class="echo-options">' + gradesOf(q.id).map(function (x) { return '<button type="button" class="echo-key" data-echo-do="grade" data-value="' + x + '">' + x + ' mmHg</button>'; }).join('') + '</div></div>';
    var right = q.graded === r.grade.grade, took = pressuresOf(q.id).filter(function (x) { return x.sum === q.graded; })[0];
    return '<div class="echo-grade-it" data-right="' + right + '"><h3 tabindex="-1">' + (right ? 'Right: ' + r.value + ' mmHg' : 'Not ' + esc(q.graded) + ' but ' + r.value + ' mmHg') + '</h3>' +
      (right ? '' : '<p>' + (took.ra ? 'That takes the right atrial pressure as ' + took.ra + ' mmHg.' : 'That is the gradient alone: the right atrial pressure has to be added.') + '</p>') +
      '<p>A vena cava ' + (wide ? 'over' : 'no more than') + ' 2.1 cm that narrows by ' + (falls ? 'more than' : 'no more than') + ' 50% puts the right atrial pressure at <b>' + r.ra + ' mmHg</b>.</p>' +
      '<p class="echo-note">4 × ' + j.trVmax.toFixed(1) + '² + ' + r.ra + ' = ' + grad + ' + ' + r.ra + ' = ' + r.value + ' mmHg. With no narrowing on the way out, it is the pulmonary artery’s systolic pressure too.</p></div>';
  }
  function gradeHtml(s) {
    var q = s.blind, g = B.GRADES[q.id]; if (!g) return '';
    if (g.pressure) return pressureHtml(q, g);
    var r = readOf(q.id), L = r.band, units = txt(L.units), unique = gradesOf(q.id);
    var p = r.pisa, ask = p ? 'Work out its effective regurgitant orifice by PISA. The model supplies the radius from its preset orifice. The shell first aliases at ' + p.alias + ' cm/s, ' + p.pisaR.toFixed(2) + ' cm from the orifice, and the leak peaks at ' + (p.regVmax / 100).toFixed(2) + ' m/s.' : esc(L.lesion) + ' is graded by ' + esc(L.metric.toLowerCase()) + '. Read it off the ' + esc(G.TRACES[g.trace].name.toLowerCase()) + ' Doppler.';
    if (!q.graded) return '<div class="echo-grade-it"><h3 tabindex="-1">Now grade it</h3><p>' + ask + '</p>' +
      '<div class="echo-bar"><button type="button" class="echo-key" data-echo-do="trace" data-value="' + esc(g.trace) + '">Open that Doppler</button></div>' +
      '<div class="echo-options">' + unique.map(function (x) { return '<button type="button" class="echo-key" data-echo-do="grade" data-value="' + esc(x) + '">' + esc(x.charAt(0).toUpperCase() + x.slice(1)) + '</button>'; }).join('') + '</div></div>';
    var right = q.graded === r.grade.grade, area = g.area ? H.narrowed(q.id).aortic : 0, byArea = area ? E.grade(g.area, area) : null;
    return '<div class="echo-grade-it" data-right="' + right + '"><h3 tabindex="-1">' + (right ? 'Graded right' : 'Graded as ' + esc(q.graded)) + '</h3><p>' + esc(L.metric) + ' ' + esc(r.value.toFixed(p ? 2 : g.half ? 0 : 1)) + ' ' + units + ' is <b>' + esc(r.grade.grade) + '</b> (' + esc(r.grade.ref) + ').</p>' + (p ? '<p class="echo-note">2π × ' + p.pisaR.toFixed(2) + '² cm² × ' + p.alias + ' cm/s ÷ ' + p.regVmax + ' cm/s = ' + r.value.toFixed(2) + ' cm².</p>' : '') + scaleHtml(g.lesion, r.value) +
      (g.half ? '<p>The larger the leak, the sooner the two pressures meet. A stiff aorta or a stiff, full ventricle shortens it too, so it supports the grade and does not settle it alone.</p>' : '') +
      (byArea ? '<p>Its valve area is ' + esc(area.toFixed(1)) + ' cm², <b>' + esc(byArea.grade) + '</b> by area.' + (byArea.grade !== r.grade.grade ? ' The two disagree: a ventricle that drives too little flow keeps the velocity low across a valve that is narrow.' : '') + '</p>' : '') + '</div>';
  }
  /* Where the heart's findings show, against where the scan went. A sign drawn on another shape of the same heart (two
     cusps for three, a tethered leaflet) is a contrast, not this heart, and is left out. */
  var MODE_WORD = { '2d': '2D', colour: 'colour', doppler: 'Doppler' };
  function placesOf(id) {
    var lines = linesOf(id);
    return (G.SIGNS[id] || []).map(function (g, i) { return { i: i, line: lines[i], view: g.view, mode: g.mode || '2d', trace: g.trace || '' }; }).filter(function (p, i) { return !G.SIGNS[id][i].set && p.line; });
  }
  function scanHtml(s) {
    var c = B.scanned(s.blind, placesOf(s.blind.id)), shown = c.places.filter(function (p) { return p.seen; }).length;
    var where = function (p) { return byId(E.VIEWS, p.view).name + ', ' + (p.mode === 'doppler' ? G.TRACES[p.trace].name + ' Doppler' : MODE_WORD[p.mode]); };
    return '<h3>Your scan</h3><p class="echo-note">You opened ' + c.views + ' of ' + H.POSES.length + ' views, colour in ' + c.colour + ', and Doppler at ' + c.samples + ' of ' + SAMPLES.length + ' samples. ' +
      'Of the ' + c.places.length + ' places this heart shows itself, you looked at ' + shown + '.</p><ul class="echo-scan">' + c.places.map(function (p) {
        return '<li data-seen="' + p.seen + '"><span><b>' + esc(where(p)) + '.</b> ' + esc(p.line) + '</span>' + (p.seen ? '<span class="echo-seen">Seen</span>' :
          '<button type="button" class="echo-key" data-echo-do="sign" data-value="' + p.i + '" aria-pressed="false">Show me</button>') + '</li>'; }).join('') + '</ul>';
  }
  function notesHtml(state, ic) {
    if (state && asking(state)) return getHtml(look(state).view);
    var s = state || {}, id = heartOf(s), d = byId(E.DISEASES, id), draw = ic || function () { return ''; }, i;
    var out = '<h2>' + (d ? esc(d.name) : 'Normal heart') + '</h2>' + (d ? '' : '<p class="echo-empty">Every other heart here is a change from this one. Pick a diagnosis and watch what changes.</p>');
    out += '<h3>What to look for</h3><ul class="echo-qual">' + linesOf(id).map(function (line, n) {
      return '<li><button type="button" class="echo-sign" data-echo-do="sign" data-value="' + n + '" aria-pressed="' + (s.sign === n ? 'true' : 'false') + '">' +
        '<span>' + esc(line) + '</span><span class="echo-find">' + draw('target', 'icon-sm') + 'Find it</span></button></li>'; }).join('') + '</ul>';
    if (d) {
      out += '<h3>The numbers</h3><ul class="echo-quant">';
      for (i = 0; i < d.quantitative.length; i++) out += '<li>' + txt(d.quantitative[i]) + '</li>';
      out += '</ul>' + (grading(s) ? '' : '<button type="button" class="echo-key" data-echo-do="measure" data-value="' + esc(d.id) + '">' + draw('clipboard', 'icon-sm') + '<span>Measure this heart in the calculator</span></button>');
    }
    return out + getHtml(look(s).view);
  }

  /* Where each measurement is taken: the diagnosis's own, or with none
     picked every one there is, with its normal range. */
  function measuredHtml(diseaseId) {
    var d = byId(E.DISEASES, diseaseId), ids = d ? d.measures : E.MEASUREMENTS.map(function (m) { return m.id; });
    if (!ids.length) return '';
    return '<div class="echo-measured"><h3>' + (d ? 'Measured where' : 'Normal values, and where each is measured') + '</h3><table class="echo-measures"><thead><tr>' +
      '<th>Measurement</th><th>Reference / interpretation</th><th>View</th><th>Source</th></tr></thead><tbody>' + ids.map(measureRowHtml).join('') + '</tbody></table></div>';
  }

  function referenceHtml(state, ic) {
    var s = state || {};
    return '<div class="echo-ref-tab">' + diseaseListHtml(s.disease, asking(s), s) + liveHtml(s, ic, notesHtml(s, ic)) + measuredHtml(s.disease) + '</div>';
  }

  /* ── calculator ─────────────────────────────────────────────────────── */

  /* The fields, and what each one feeds. `needs` is what makes the rule
     below enforceable: a derived row names its inputs, so "only compute what
     the inputs allow" is a property of the table rather than of remembering
     to write an if. */
  var FIELDS = [
    { id: 'lvotD', label: 'LVOT diameter', units: 'cm', view: 'plax' },
    { id: 'lvotVti', label: 'LVOT VTI', units: 'cm', view: 'a5c' },
    { id: 'avVti', label: 'Aortic VTI', units: 'cm', view: 'a5c' },
    { id: 'avVmax', label: 'Aortic peak velocity', units: 'm/s', view: 'a5c' },
    { id: 'edv', label: 'LV end-diastolic volume', units: 'mL', view: 'a4c' },
    { id: 'esv', label: 'LV end-systolic volume', units: 'mL', view: 'a4c' },
    { id: 'trVmax', label: 'TR peak velocity', units: 'm/s', view: 'a4c' },
    { id: 'ivcD', label: 'IVC diameter', units: 'cm', view: 'ivc' },
    { id: 'ivcCollapse', label: 'IVC collapse', units: '%', view: 'ivc' },
    { id: 'pisaR', label: 'PISA radius', units: 'cm', view: 'a4c' },
    { id: 'alias', label: 'Aliasing velocity', units: 'cm/s', view: 'a4c' },
    { id: 'regVmax', label: 'Regurgitant peak velocity', units: 'm/s', view: 'a4c' },
    { id: 'regVti', label: 'Regurgitant VTI', units: 'cm', view: 'a4c' },
    { id: 'pht', label: 'Mitral pressure half-time', units: 'ms', view: 'a4c' },
    { id: 'hr', label: 'Heart rate', units: 'bpm', view: 'a4c' },
  ];

  /* Every peak velocity is asked in m/s, as a machine prints it and as the other two boxes here are. This one was asked in
     cm/s, the unit PISA's sum needs, and a 5 typed for a 5 m/s jet gave an orifice a hundred times too large. */
  function cms(v) { return num(v) ? v * 100 : v; }
  /* A heart's own measurements, in the units the boxes ask for. */
  function asked(m) { var f = Object.assign({}, m || {}); if (num(f.regVmax)) f.regVmax = f.regVmax / 100; return f; }
  /* As many places as the row asks for, and one or two more where fewer would put the number on the other side of its own
     grade: an area of 1.004 cm² read "1.00, moderate", and 1.00 is severe. */
  function placesFor(d, value) {
    if (!d.gradeBy || d.gradeFrom) return d.places;
    var g = E.grade(d.gradeBy, value), p = d.places;
    while (g && p < d.places + 3 && E.grade(d.gradeBy, +value.toFixed(p)).grade !== g.grade) p++;
    return p;
  }

  var DERIVED = [
    { id: 'sv', label: 'Stroke volume', units: 'mL', places: 1, needs: ['lvotD', 'lvotVti'],
      compute: function (f) { return E.strokeVolume(f.lvotD, f.lvotVti); } },
    { id: 'ava', label: 'Aortic valve area (continuity)', units: 'cm²', places: 2,
      needs: ['lvotD', 'lvotVti', 'avVti'], gradeBy: 'as-ava',
      compute: function (f) { return E.continuityArea(f.lvotD, f.lvotVti, f.avVti); } },
    { id: 'di', label: 'Dimensionless index', units: '', places: 2, needs: ['lvotVti', 'avVti'],
      compute: function (f) { return E.dimensionlessIndex(f.lvotVti, f.avVti); } },
    { id: 'avGrad', label: 'Aortic peak gradient', units: 'mmHg', places: 0,
      needs: ['avVmax'], gradeBy: 'as-vmax', gradeFrom: 'avVmax',
      compute: function (f) { return E.gradient(f.avVmax); } },
    { id: 'ef', label: 'Ejection fraction', units: '%', places: 0, needs: ['edv', 'esv'],
      compute: function (f) { return E.ejectionFraction(f.edv, f.esv); } },
    { id: 'co', label: 'Cardiac output', units: 'L/min', places: 1, needs: ['lvotD', 'lvotVti', 'hr'],
      compute: function (f) { return E.cardiacOutput(E.strokeVolume(f.lvotD, f.lvotVti), f.hr); } },
    { id: 'rap', label: 'RA pressure (estimated)', units: 'mmHg', places: 0, needs: ['ivcD', 'ivcCollapse'],
      compute: function (f) { return E.raPressure(f.ivcD, f.ivcCollapse); } },
    { id: 'pasp', label: 'PA systolic pressure', units: 'mmHg', places: 0,
      needs: ['trVmax', 'ivcD', 'ivcCollapse'],
      compute: function (f) { return E.pasp(f.trVmax, E.raPressure(f.ivcD, f.ivcCollapse)); } },
    { id: 'ero', label: 'Effective regurgitant orifice (PISA)', units: 'cm²', places: 2,
      needs: ['pisaR', 'alias', 'regVmax'], gradeBy: 'mr-ero',
      compute: function (f) { return E.pisaEro(f.pisaR, f.alias, cms(f.regVmax)); } },
    { id: 'rvol', label: 'Regurgitant volume', units: 'mL', places: 0,
      needs: ['pisaR', 'alias', 'regVmax', 'regVti'], gradeBy: 'mr-rvol',
      compute: function (f) { return E.regurgitantVolume(E.pisaEro(f.pisaR, f.alias, cms(f.regVmax)), f.regVti); } },
    { id: 'mva', label: 'Mitral valve area (half-time)', units: 'cm²', places: 2,
      needs: ['pht'], gradeBy: 'ms-mva',
      compute: function (f) { return E.mvaByPht(f.pht); } },
  ];

  /* What a lesion takes away from the arithmetic, for numbers that came from one of the model's hearts, and through every edit of
     them: a result that does not hold there is not given, and a band made for another lesion is not laid on it. */
  var EXCEPT = {
    ps: { not: ['pasp', 'ph'], why: 'The way out of the right ventricle is narrowed, so a tricuspid jet gives the ventricle’s pressure and not the pulmonary artery’s: neither that pressure nor the probability of pulmonary hypertension is worked out.' },
    fmr: { ungraded: ['ero', 'rvol'], why: 'This leak is secondary to the ventricle. The bands here are for primary mitral regurgitation, so the orifice and the volume are not graded.' },
    pms: { not: ['mva'], why: 'Dividing 220 by the half-time gives an area for a native valve only, so no area is worked out for this prosthesis. Read its mean gradient and half-time against the valve’s own type and size.' },
  };
  function excepted(from) { return Object.prototype.hasOwnProperty.call(EXCEPT, from) ? EXCEPT[from] : { not: [], ungraded: [] }; }

  /* THE RULE. A row is produced only when every input it names is a finite
     number. Anything else is reported as missing, by name. Nothing is
     defaulted and nothing is guessed, because a plausible wrong number on a
     study screen is worse than an obviously absent one. */
  function compute(fields, from) {
    var f = fields || {}, x = excepted(from), rows = [], missing = [], i, j;
    for (i = 0; i < DERIVED.length; i++) {
      var d = DERIVED[i], lack = [];
      if ((x.not || []).indexOf(d.id) >= 0) continue;
      for (j = 0; j < d.needs.length; j++) {
        if (!num(f[d.needs[j]])) lack.push(d.needs[j]);
      }
      if (lack.length) { missing.push({ id: d.id, label: d.label, needs: lack }); continue; }
      var value = d.compute(f);
      if (!num(value)) { missing.push({ id: d.id, label: d.label, needs: d.needs.slice() }); continue; }
      var row = { id: d.id, label: d.label, value: value, units: d.units, places: placesFor(d, value) };
      if (d.gradeBy && (x.ungraded || []).indexOf(d.id) < 0) {
        var g = E.grade(d.gradeBy, d.gradeFrom ? f[d.gradeFrom] : value);
        if (g) { row.grade = g.grade; row.ref = g.ref; row.lesion = g.lesion; }
      }
      rows.push(row);
    }
    return { rows: rows, missing: missing };
  }

  var GROUPS = [
    { title: 'Flow & aortic valve', ids: ['lvotD', 'lvotVti', 'avVti', 'avVmax', 'hr'] },
    { title: 'LV volumes', ids: ['edv', 'esv'] },
    { title: 'Right-heart pressure', ids: ['trVmax', 'ivcD', 'ivcCollapse'] },
    { title: 'Mitral valve', ids: ['pisaR', 'alias', 'regVmax', 'regVti', 'pht'] }
  ];

  function fieldsHtml(fields, ids) {
    var f = fields || {}, out = '', i;
    for (i = 0; i < FIELDS.length; i++) {
      var x = FIELDS[i];
      if (ids && ids.indexOf(x.id) < 0) continue;
      var v = num(f[x.id]) ? String(f[x.id]) : '';
      var view = byId(E.VIEWS, x.view);
      out += '<label class="echo-field">' +
        '<span class="echo-label">' + esc(x.label) + '</span>' +
        '<input type="number" inputmode="decimal" step="any" min="0" data-echo-field="' + esc(x.id) + '"' +
        ' value="' + esc(v) + '" aria-label="' + esc(x.label + ' in ' + x.units) + '">' +
        '<span class="echo-units">' + esc(x.units) + '</span>' +
        '<span class="echo-where">' + esc(view ? view.name : x.view) + '</span>' +
        '</label>';
    }
    return '<div class="echo-fields">' + out + '</div>';
  }

  /* The scale a graded value is on: the source's own bands, end to end, and
     a pin at the value. It runs from nought to a little past the last line
     the source draws, so a value off the end stands at the end. The pin
     slides there from where `was` stood, or from nought for a first value. */
  function scaleHtml(gradeBy, at, was) {
    var L = byId(E.LESIONS, gradeBy); if (!L) return '';
    var n = L.bands.length, top = L.bands[n - 2].upTo * 1.4, from = 0, here = E.grade(gradeBy, at);
    var place = function (v) { return (Math.max(0, Math.min(1, v / top)) * 100).toFixed(2) + '%'; };
    var bands = L.bands.map(function (b, i) {
      var to = b.upTo === Infinity ? top : b.upTo, w = (to - from) / top * 100, worse = L.dir === 'up' ? i / (n - 1) : 1 - i / (n - 1);
      from = to;
      return '<i style="width:' + w.toFixed(2) + '%;--worse:' + worse.toFixed(2) + '"' + (here && here.grade === b.grade ? ' class="here"' : '') + '>' + (i < n - 1 ? '<em>' + esc(b.upTo) + (L.units ? ' ' + esc(L.units) : '') + '</em>' : '') + '</i>';
    }).join('');
    return '<div class="echo-scale" aria-hidden="true"><div class="echo-bands">' + bands + '</div><div class="echo-track"><b class="echo-pin" style="--from:' + place(num(was) ? was : 0) + ';--to:' + place(at) + '"></b></div></div>';
  }
  /* A valve's opening, drawn to scale beside its area: 18 px to the
     centimetre, inside the outflow tract's when that was measured. */
  function holeHtml(area, tract) {
    var k = 18, r = Math.min(24, Math.sqrt(area / Math.PI) * k), R = num(tract) ? Math.min(25, tract / 2 * k) : 0;
    return '<svg class="echo-hole" viewBox="-26 -26 52 52" aria-hidden="true">' + (R ? '<circle class="echo-tract" r="' + R.toFixed(2) + '"/>' : '') + '<circle class="echo-opening" r="' + r.toFixed(2) + '"/></svg>';
  }
  var HOLES = { ava: 1, mva: 1, ero: 1 };

  /* What the tricuspid velocity says of pulmonary hypertension, with the other signs and without them, and what those are:
     nothing here knows whether they were seen, so both answers are given. */
  function phHtml(ph) {
    var cap = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };
    return '<li class="echo-res echo-ph" data-echo-res="ph"><span class="echo-name">Probability of pulmonary hypertension</span><span class="echo-value">' + esc(cap(ph.without)) + '</span>' +
      '<span class="echo-foot">' + (ph.with === ph.without ? 'With or without other signs' : '<b>' + esc(cap(ph.with)) + '</b> with other signs from two or more of the three categories') + ' <span class="echo-ref">by peak TR velocity · ' + esc(E.PH.ref) + '</span></span>' +
      '<details class="echo-signs"><summary>The other signs</summary><ul>' + E.PH.signs.map(function (c) { return '<li><b>' + c.id + ', ' + esc(c.of) + '.</b> ' + txt(cap(c.signs.join('; '))) + '.</li>'; }).join('') + '</ul></details></li>';
  }
  /* `was` is the fields before the last change, for where each pin comes from. */
  function resultsHtml(fields, was, from) {
    var f = fields || {}, x = excepted(from), r = compute(f, from), old = compute(was, from).rows, out = '', i;
    var invalid = FIELDS.filter(function (x) { return num(f[x.id]) && (f[x.id] < 0 || (x.id === 'ivcCollapse' && f[x.id] > 100)); });
    if (invalid.length) out += '<p class="echo-warning" role="status">Check measurements: ' +
      esc(invalid.map(function (x) { return x.label; }).join(', ')) + '. Use non-negative magnitudes; IVC collapse must be a percentage within its valid range.</p>';
    var ph = (x.not || []).indexOf('ph') >= 0 ? null : E.phProbability(f.trVmax);
    if (x.why && Object.keys(f).length) out += '<p class="echo-note echo-except">' + esc(x.why) + '</p>';
    if (!r.rows.length && !ph) {
      out += '<p class="echo-empty">Enter measurements and the derived values appear here.</p>';
    } else {
      out += '<ul class="echo-results">';
      for (i = 0; i < r.rows.length; i++) {
        var row = r.rows[i], d = byId(DERIVED, row.id), before = byId(old, row.id);
        out += '<li class="echo-res' + (HOLES[row.id] ? ' has-hole' : '') + '" data-echo-res="' + esc(row.id) + '">' + (HOLES[row.id] ? holeHtml(row.value, row.id === 'ava' ? f.lvotD : null) : '') +
          '<span class="echo-name">' + esc(row.label) + '</span>' +
          '<span class="echo-value">' + esc(fmt(row.value, row.places)) + (row.units ? ' ' + esc(row.units) : '') + '</span>' +
          (row.grade ? scaleHtml(d.gradeBy, d.gradeFrom ? f[d.gradeFrom] : row.value, before && (d.gradeFrom ? was[d.gradeFrom] : before.value)) +
            '<span class="echo-foot"><span class="echo-grade" data-grade="' + esc(row.grade) + '">' + esc(row.grade) + '</span> <span class="echo-ref">by this one measurement · ' + esc(row.ref || '') + '</span></span>' : '') + '</li>';
      }
      if (ph) out += phHtml(ph);
      out += '</ul>';
      if (r.rows.some(function (x) { return HOLES[x.id]; })) out += '<p class="echo-note">Openings are drawn to one scale' + (num(f.lvotD) && r.rows.some(function (x) { return x.id === 'ava'; }) ? '; the dashed ring is the outflow tract' : '') + '.</p>';
    }
    if (r.missing.length) {
      out += '<details class="echo-missing"><summary>' + esc(r.missing.length) +
        ' not yet computable</summary><ul>';
      for (i = 0; i < r.missing.length; i++) {
        var m = r.missing[i], names = [], j;
        for (j = 0; j < m.needs.length; j++) {
          var fd = byId(FIELDS, m.needs[j]);
          names.push(fd ? fd.label : m.needs[j]);
        }
        out += '<li>' + esc(m.label) + ' — needs ' + esc(names.join(', ')) + '</li>';
      }
      out += '</ul></details>';
    }
    return out;
  }

  function calculatorHtml(fields, from, how) {
    var d = byId(E.DISEASES, from), groups = GROUPS.map(function (g) {
      return '<fieldset class="echo-group"><legend>' + esc(g.title) + '</legend>' + fieldsHtml(fields, g.ids) + '</fieldset>';
    }).join('');
    return '<div class="echo-calc"><div class="echo-inputs"><p class="echo-note">' + (d ? 'These are the model heart’s measurements for ' + esc(d.name.toLowerCase()) + '. Change any of them and watch what follows. ' : 'Enter measured magnitudes in the displayed units. Blank means not measured. Results update as you type.') + '</p>' +
      (d ? (how || []).map(function (t) { return '<p class="echo-note echo-how">' + esc(t) + '</p>'; }).join('') : '') +
      '<button type="button" class="echo-key" data-echo-do="clear"' + (Object.keys(fields || {}).length ? '' : ' disabled') + '>Clear all fields</button>' + groups + '</div>' +
      '<div class="echo-answers"><h2>What follows</h2><div class="echo-out" aria-live="polite" aria-atomic="true">' + resultsHtml(fields, null, from) + '</div>' +
      '<aside class="echo-cautions"><strong>Interpret together</strong><p>Valve bands describe one measurement, not an integrated severity diagnosis. Check flow, acquisition quality and discordant measurements.</p><p>PASP assumes no RV outflow or pulmonary valve obstruction. IVC-based RA pressure assumes spontaneous breathing. PISA assumes hemispheric convergence; its displayed bands are for primary MR. Pressure half-time can be unreliable after valvuloplasty or with significant AR.</p></aside></div></div>';
  }

  // Source links are navigation, not remote app resources. Keep literal
  // anchors here so the CSP audit can distinguish them from fetch/image URLs.
  var SOURCE_ANCHORS = {
    'diastolic': '<a href="https://www.asecho.org/guideline/left-ventricular-diastolic-function-by-echo/" target="_blank" rel="noopener noreferrer">',
    'right-heart': '<a href="https://www.asecho.org/guideline/right-heart-in-adults-pulmonary-hypertension/" target="_blank" rel="noopener noreferrer">',
    'ph': '<a href="https://doi.org/10.1093/eurheartj/ehac237" target="_blank" rel="noopener noreferrer">',
    'reporting': '<a href="https://www.asecho.org/guideline/guidelines-for-the-standardization-of-adult-echocardiography-reporting/" target="_blank" rel="noopener noreferrer">',
    'artifacts': '<a href="https://www.asecho.org/news/ase-publishes-guideline-document-dedicated-to-cardiac-ultrasound-artifacts/" target="_blank" rel="noopener noreferrer">'
  };

  function visualHtml(state, ic) {
    var media = root.ECHO_MEDIA || {}, view = look(state).view;
    return '<div class="echo-visual">' + liveHtml(state, ic, '<section class="echo-point"><h2>From filling to contraction</h2>' +
      '<p>Ventricles fill during diastole and eject during systole. Stop at end-diastole and at end-systole, and compare the size of the chambers before measuring volumes.</p></section>' + getHtml(view), true) +
      '<section class="echo-visual-card"><h2>Recognise the view</h2><div class="echo-image-grid">' +
      '<figure><img class="echo-teaching-image" src="' + esc(media.fourChamber || '') + '" alt="Real four-chamber echocardiogram with the apex pointing down and the left heart on the right of the image" loading="lazy" width="636" height="434">' + press('view', 'a4c', view === 'a4c', 'Show four chambers beating') + '<figcaption><strong>Real echo · four chambers</strong><p>Notice the dark cavities and brighter tissue borders. This example displays the apex down; orientation varies between acquisitions.</p><a href="https://commons.wikimedia.org/wiki/File:Echocardiogram_4chambers.jpg" target="_blank" rel="noopener noreferrer">Kjetil Lenes · public domain · original image</a></figcaption></figure>' +
      '<figure><img class="echo-teaching-image" src="' + esc(media.plax || '') + '" alt="Anatomical illustration of a parasternal long-axis section showing the left ventricle, mitral valve, left atrium and aortic root" loading="lazy" width="960" height="640">' + press('view', 'plax', view === 'plax', 'Show the long axis beating') + '<figcaption><strong>Anatomy illustration · long axis</strong><p>Trace the LV cavity to the mitral valve and atrium, then identify the outflow tract and aortic root.</p><a href="https://commons.wikimedia.org/wiki/File:Heart_lpla_echo_view.jpg" target="_blank" rel="noopener noreferrer">Patrick J. Lynch &amp; C. Carl Jaffe · source (resized by Wikimedia)</a> · <a href="https://creativecommons.org/licenses/by/2.5/" target="_blank" rel="noopener noreferrer">CC BY 2.5</a></figcaption></figure></div></section>' +
      '<section class="echo-visual-card"><h2>From a clinical question to an integrated answer</h2><ol class="echo-flow">' +
      '<li><strong>Start with the question</strong><span>Define what the study needs to explain; note rhythm and relevant context.</span></li>' +
      '<li><strong>Is image quality adequate?</strong><div class="echo-flow-branches"><p><b>No / uncertain</b> Optimise the window and settings. Check another view; record limitations if uncertainty remains.</p><p><b>Yes</b> Acquire the relevant views and Doppler envelopes. Avoid foreshortening and off-axis measurements.</p></div></li>' +
      '<li><strong>Measure consistently</strong><span>Use the correct phase, method and units. Compare chamber size, function, valve morphology and haemodynamics.</span></li>' +
      '<li><strong>Do the findings agree?</strong><div class="echo-flow-branches"><p><b>No</b> Recheck acquisition, loading conditions and measurement assumptions. Use the relevant guideline pathway.</p><p><b>Yes</b> Integrate the findings with the clinical picture and available prior studies.</p></div></li>' +
      '<li><strong>Explain the conclusion</strong><span>State the findings, limitations and unresolved questions. One measurement does not establish the whole diagnosis.</span></li></ol><p class="echo-note">Study workflow, not a diagnostic algorithm. See Current guidance for the complete society documents.</p></section></div>';
  }

  /* ── the screen ─────────────────────────────────────────────────────── */

  /* The catheter and the teaching name the heart they are of, so an unknown one is not taken there, and nor is the normal heart in
     its place. */
  function unnamedHtml(s) {
    return '<div class="echo-unnamed"><h2>' + (s.tab === 'teach' ? 'Teach' : 'Cath lab') + '</h2><p>An unknown heart is still waiting for its name. Its pressures would give it away, so finish it first, or leave it by choosing a diagnosis.</p>' +
      '<button type="button" class="echo-key" data-echo-tab="reference">Back to the unknown heart</button></div>';
  }

  /* icon(name, cls) is the page's, handed in so the heading matches every other inner screen's (roadmap D1): the Home
     button, then the eyebrow, the serif title and one line. Without it (a page that has none), the same heading
     without the two icons. */
  function screenHtml(state, icon) {
    var s = Object.assign({}, state);
    var draw = typeof icon === 'function' ? icon : null;
    var ic = function (n, c) { var h = draw ? draw(n, c) : ''; return h ? h + ' ' : ''; };
    var active = s.tab = tabId(s.tab);
    var body = (active === 'cath' || active === 'teach') && asking(s) ? unnamedHtml(s) : active === 'calculator' ? calculatorHtml(s.fields, s.from, s.how) : active === 'visual' ? visualHtml(s, draw) : active === 'sim' ? root.EchoSimUI.html(s, draw) : active === 'cath' ? (root.EchoCathUI ? root.EchoCathUI.html(s) : '<p class="echo-empty">Cath lab is loading.</p>') : active === 'teach' ? (root.EchoTeachUI ? root.EchoTeachUI.html(s) : '<p class="echo-empty">Teaching notes are loading.</p>') : referenceHtml(s, draw);
    return '<section class="echo-studio">' +
      (s.question ? '<button class="btn sb-back" type="button" data-action="echoBack">' + ic('arrow-left', 'icon-sm') + 'Back to the question</button>' :
        '<button class="btn sb-back" type="button" data-action="goLabs">' + ic('arrow-left', 'icon-sm') + 'Labs</button>') +
      '<header class="page-head"><h1 class="page-title">Echo Studio</h1>' +
      '<p class="page-sub">Acquire, measure, interpret: explore views, connect findings and practise the arithmetic.</p></header>' +
      '<p class="echo-edu" role="note">Educational Simulation Only — Not for Clinical Diagnosis</p>' +
      tabsHtml(active) +
      '<div class="echo-panel" id="echo-panel" role="tabpanel" aria-labelledby="echo-tab-' + esc(active) + '">' + body + '</div>' +
      '<div class="echo-more">' +
      '<button type="button" class="echo-key' + (active === 'cath' ? ' on' : '') + '" id="echo-tab-cath" data-echo-tab="cath" aria-pressed="' + (active === 'cath' ? 'true' : 'false') + '">Cath lab</button>' +
      '<button type="button" class="echo-key' + (active === 'teach' ? ' on' : '') + '" id="echo-tab-teach" data-echo-tab="teach" aria-pressed="' + (active === 'teach' ? 'true' : 'false') + '">Teach</button>' +
      '<button type="button" class="echo-key" data-echo-listen aria-pressed="false">Listen</button>' +
      '</div>' +
      '<details class="echo-guidance"><summary>Current guidance &amp; study scope</summary><p>Teaching reference, not a diagnostic report. Valve bands retain their named guideline editions; diastolic teaching reflects the ASE update. Sources open online; this summary works offline.</p>' +
      E.GUIDANCE.map(function (g) { return '<article>' + SOURCE_ANCHORS[g.link] + esc(g.title) + '</a><p>' + esc(g.note) + '</p></article>'; }).join('') + '</details>' +
      '</section>';
  }

  root.EchoUI = {
    FIELDS: FIELDS, DERIVED: DERIVED,
    esc: esc, txt: txt, fmt: fmt, tabId: tabId, tabsHtml: tabsHtml,
    asking: asking, grading: grading, readOf: readOf, heartOf: heartOf, placesOf: placesOf, askHtml: askHtml, verdictHtml: verdictHtml, SAMPLES: SAMPLES, look: look, step: step, physioOf: physioOf, viewsOf: viewsOf, captionOf: captionOf, probeAt: probeAt, contact: contact, probeMove: probeMove, playHtml: playHtml,
    symbol: symbol, windowIcon: windowIcon, landmarksHtml: landmarksHtml,
    expandHtml: expandHtml, liveHtml: liveHtml, viewCardHtml: viewCardHtml, scaleHtml: scaleHtml, holeHtml: holeHtml,
    diseaseListHtml: diseaseListHtml, notesHtml: notesHtml, measuredHtml: measuredHtml, measureRowHtml: measureRowHtml,
    referenceHtml: referenceHtml, visualHtml: visualHtml, compute: compute, fieldsHtml: fieldsHtml,
    resultsHtml: resultsHtml, calculatorHtml: calculatorHtml, screenHtml: screenHtml,
  };

})(typeof window !== 'undefined' ? window : this);
