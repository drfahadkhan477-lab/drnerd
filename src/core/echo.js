/* ═══════════════════════════════════════════════════════════════════════════
   echo.js — the echocardiogram as data: views, measurements, and the
   arithmetic that turns one into the other.

   No DOM, no timers, no rendering. Everything here is a table or a function,
   so the whole module can be unit-tested without a browser — which matters
   more here than elsewhere, because the numbers are clinical and a silently
   wrong one is worse than a missing feature.

   ── WHAT IS IN HERE ──────────────────────────────────────────────────────

   VIEWS         the standard transthoracic views: window, patient position,
                 probe index mark, transducer angle, and what each is FOR.
   MEASUREMENTS  what is measured, in which view, in what units, with the
                 normal range and the reference that defines it.
   FORMULAS      the arithmetic — continuity, Simpson, PISA, Bernoulli — as
                 functions that take numbers and return numbers.
   LESIONS       severity grading, as ordered bands rather than prose, so a
                 value can be graded and the grading can be checked.
   DISEASES      what to look for and where, qualitative and quantitative.

   ── WHERE THE NUMBERS COME FROM ──────────────────────────────────────────

   Valve severity follows the 2020 ACC/AHA Valvular Heart Disease guideline
   and the ASE recommendations for native valve regurgitation (2017);
   chamber quantification follows the ASE/EACVI 2015 update; diastolic
   teaching follows the ASE 2025 update. Older valve and chamber
   references retain their explicitly named editions. Each band carries the
   reference that defines it in `ref`, because a cutoff without a source is a
   number somebody will eventually change on a hunch.

   These are teaching references for a board-review app. They are not a
   substitute for the guideline documents, and the module says so rather than
   implying an authority it does not have.

   ── WHERE SOURCES DISAGREE, THIS FOLLOWS ACC/AHA — AND WHY ─────────────

   The bank this app is built on is ACCSAP, the ACC's own self-assessment
   programme, and US boards examine on ACC/AHA. So where a society writes a
   cutoff differently, the ACC/AHA line is the one used, and the band says so.

   Aortic valve area: ACC/AHA 2020 writes severe as AVA ≤1.0 cm²; ESC 2021
   and ASE/EACVI write < 1.0. At exactly 1.0 they disagree. This follows
   ACC/AHA, so 1.0 is severe here.

   Mitral valve area: the older ASE grading calls 1.0-1.5 cm² moderate and
   ≤1.0 severe. ACC/AHA 2020 stages ≤1.5 cm² as severe (stage C/D). The
   label "very severe MS, MVA ≤1.0 cm²" is from the 2014 ACC/AHA staging;
   the 2020 documents checked keep < 1.0 as its own tier — annual imaging,
   against every 1-2 years for 1.0-1.5 — without, in them, that label. So
   the band is kept and its source says 2014, which is where it comes from.
   Anything quoting one of these numbers without naming the source is
   ambiguous by construction.

   Wiring: everything is exported on root.Echo. The UI layer reads the tables
   and calls the formulas; it does not restate a single number of its own.
   ═══════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  /* ── views ──────────────────────────────────────────────────────────────
     `angle` is the transducer rotation in degrees as it is conventionally
     taught for a phased-array probe, and `mark` is where the index mark
     points. Both are included because the pair is what actually gets a
     trainee from "I know the name of the view" to "I can obtain it". */
  var VIEWS = [
    { id: 'plax', name: 'Parasternal long axis', window: 'Left parasternal, 3rd-4th intercostal space',
      position: 'Left lateral decubitus', mark: "Patient's right shoulder", angle: 0,
      sees: ['LV', 'LA', 'aortic valve', 'mitral valve', 'LVOT', 'proximal aorta', 'RV outflow', 'pericardium'],
      forWhat: 'LV dimensions, LVOT diameter, aortic root, mitral and aortic anatomy, pericardial effusion' },

    { id: 'psax-av', name: 'Parasternal short axis — aortic valve', window: 'Left parasternal',
      position: 'Left lateral decubitus', mark: "Patient's left shoulder", angle: 90,
      sees: ['aortic valve cusps', 'RA', 'RV', 'tricuspid valve', 'pulmonic valve', 'interatrial septum'],
      forWhat: 'Cusp number and morphology, bicuspid valve, TR and PR interrogation' },

    { id: 'psax-mv', name: 'Parasternal short axis — mitral valve', window: 'Left parasternal',
      position: 'Left lateral decubitus', mark: "Patient's left shoulder", angle: 90,
      sees: ['mitral leaflets', 'LV', 'RV'],
      forWhat: 'Mitral orifice planimetry, fish-mouth appearance in rheumatic stenosis' },

    { id: 'psax-pm', name: 'Parasternal short axis — papillary muscle', window: 'Left parasternal',
      position: 'Left lateral decubitus', mark: "Patient's left shoulder", angle: 90,
      sees: ['LV mid cavity', 'papillary muscles', 'RV', 'interventricular septum'],
      forWhat: 'Regional wall motion in all three coronary territories, septal motion, LV geometry' },

    { id: 'a4c', name: 'Apical four chamber', window: 'Apex, at the point of maximal impulse',
      position: 'Left lateral decubitus', mark: "Patient's left side", angle: 0,
      sees: ['all four chambers', 'mitral valve', 'tricuspid valve', 'interatrial septum', 'interventricular septum'],
      forWhat: 'Biplane volumes and EF, E and A waves, tissue Doppler, TR jet, RV size and TAPSE' },

    { id: 'a5c', name: 'Apical five chamber', window: 'Apex, angled anteriorly from four chamber',
      position: 'Left lateral decubitus', mark: "Patient's left side", angle: 0,
      sees: ['four chambers', 'LVOT', 'aortic valve'],
      forWhat: 'LVOT velocity by pulsed Doppler and aortic velocity by continuous wave' },

    { id: 'a2c', name: 'Apical two chamber', window: 'Apex, rotated from four chamber',
      position: 'Left lateral decubitus', mark: "Patient's left shoulder", angle: 60,
      sees: ['LV', 'LA', 'mitral valve', 'LA appendage'],
      forWhat: 'The second plane of the biplane volume, inferior and anterior wall motion' },

    { id: 'a3c', name: 'Apical three chamber', window: 'Apex, rotated further from two chamber',
      position: 'Left lateral decubitus', mark: "Patient's right shoulder", angle: 120,
      sees: ['LV', 'LA', 'LVOT', 'aortic valve', 'mitral valve'],
      forWhat: 'An alternative LVOT and aortic Doppler window, inferolateral and anteroseptal walls' },

    { id: 'subcostal', name: 'Subcostal four chamber', window: 'Subxiphoid',
      position: 'Supine, knees flexed', mark: "Patient's left side", angle: 0,
      sees: ['all four chambers', 'interatrial septum', 'pericardium'],
      forWhat: 'The rescue window when parasternal fails, pericardial effusion, atrial septal defect' },

    { id: 'ivc', name: 'Subcostal IVC', window: 'Subxiphoid, rotated to long axis of the IVC',
      position: 'Supine', mark: "Patient's head", angle: 90,
      sees: ['inferior vena cava', 'hepatic vein', 'RA junction'],
      forWhat: 'Right atrial pressure estimation from calibre and inspiratory collapse' },

  ];

  /* ── measurements ───────────────────────────────────────────────────────
     `view` names the view each is obtained in, and every one of those ids
     must exist in VIEWS above — checked, not assumed, by the suite. */
  var MEASUREMENTS = [
    { id: 'lvidd', name: 'LV internal diameter, diastole', view: 'plax', units: 'cm',
      normal: [4.2, 5.8], normalF: [3.8, 5.2], note: 'Above the upper limit is LV dilatation', ref: 'ASE 2015' },
    { id: 'lvids', name: 'LV internal diameter, systole', view: 'plax', units: 'cm',
      normal: [2.5, 4.0], normalF: [2.2, 3.5], note: 'Used for fractional shortening', ref: 'ASE 2015' },
    { id: 'ivsd', name: 'Interventricular septum, diastole', view: 'plax', units: 'cm',
      normal: [0.6, 1.0], normalF: [0.6, 0.9], note: 'Above the upper limit is hypertrophy', ref: 'ASE 2015' },
    { id: 'lvot-d', name: 'LVOT diameter', view: 'plax', units: 'cm',
      normal: [1.8, 2.2], note: 'Squared in the continuity equation, so a 10% error becomes 21%', ref: 'ASE 2017' },
    { id: 'lvot-vti', name: 'LVOT velocity time integral', view: 'a5c', units: 'cm',
      normal: [18, 22], note: 'Pulsed wave, sample 5 mm proximal to the valve', ref: 'ASE 2017' },
    { id: 'av-vmax', name: 'Aortic peak velocity', view: 'a5c', units: 'm/s',
      normal: [1.0, 1.7], note: 'Continuous wave, interrogate from multiple windows', ref: 'ACC/AHA 2020' },
    { id: 'lvef', name: 'LV ejection fraction', view: 'a4c', units: '%',
      normal: [52, 72], normalF: [54, 74], note: 'Biplane Simpson', ref: 'ASE 2015' },
    { id: 'lavi', name: 'LA volume index', view: 'a4c', units: 'mL/m2',
      normal: [16, 34], note: 'Above 34 is a marker of chronically raised filling pressure', ref: 'ASE 2015' },
    { id: 'e-vel', name: 'Mitral E velocity', view: 'a4c', units: 'm/s',
      normal: [0.6, 1.3], note: 'Pulsed wave at the leaflet tips. A common adult range, not a universal cutoff; interpret with age and loading.', ref: 'ASE 2025' },
    { id: 'e-prime', name: "Mitral annular e'", view: 'a4c', units: 'cm/s',
      normalText: 'Age and sampling site dependent', note: "ASE 2025 Figure 2: reduced relaxation at septal e’ ≤6, lateral ≤7 or average ≤6.5 cm/s; interpret with age and other findings.", ref: 'ASE 2025, Figure 2' },
    { id: 'e-over-e', name: "E/e' ratio, average", view: 'a4c', units: 'ratio',
      normalText: 'Interpret within the filling-pressure algorithm', note: 'ASE 2025 Figure 3 uses average E/e’ ≥14 as one input; this is not a standalone diagnosis.', ref: 'ASE 2025, Figure 3' },
    { id: 'tr-vmax', name: 'Tricuspid regurgitant peak velocity', view: 'a4c', units: 'm/s',
      normalText: 'Interpret with right-heart findings', note: 'A complete TR envelope supports pressure estimation; absent or poor-quality TR does not exclude pulmonary hypertension.', ref: 'ASE right heart 2025' },
    { id: 'tapse', name: 'Tricuspid annular plane systolic excursion', view: 'a4c', units: 'mm',
      normal: [17, 30], note: 'Below 17 mm indicates RV systolic dysfunction', ref: 'ASE 2015' },
    { id: 'ivc-d', name: 'IVC diameter', view: 'ivc', units: 'cm',
      normal: [0.9, 2.1], note: 'With collapse, estimates right atrial pressure', ref: 'ASE 2015' },
  ];

  /* ── formulas ───────────────────────────────────────────────────────────
     Each returns a number, or null when an input makes the answer
     meaningless. Returning null rather than NaN is deliberate: NaN
     propagates silently through arithmetic and prints as "NaN" on screen,
     whereas null fails a comparison immediately and is easy to test for. */

  function num(v) { return typeof v === 'number' && isFinite(v); }

  /* Simplified Bernoulli. Valid where the proximal velocity is negligible;
     above roughly 1.5 m/s proximally the full equation is needed and this
     overestimates, which is why `gradientFull` exists beside it. */
  function gradient(v) { return num(v) && v >= 0 ? 4 * v * v : null; }

  function gradientFull(v, vProximal) {
    if (!num(v) || !num(vProximal) || v < 0 || vProximal < 0) return null;
    /* A distal velocity below the proximal one is not a stenosis gradient. */
    if (v < vProximal) return null;
    return 4 * (v * v - vProximal * vProximal);
  }

  /* Mean gradient is the time-average of instantaneous 4v² over the flow
     period, never 4 times the square of the mean velocity. */
  function meanGradient(velocities) {
    if (!velocities || typeof velocities.length !== 'number' || !velocities.length) return null;
    var sum = 0, i, g;
    for (i = 0; i < velocities.length; i++) {
      g = gradient(velocities[i]);
      if (g === null) return null;
      sum += g;
    }
    return sum / velocities.length;
  }

  /* Doppler shift: fD = 2 f0 v cosθ / c. Speed of sound defaults to 1540 m/s.
     θ is the angle between the beam and the flow, in degrees, 0 along the beam. */
  var SOUND = 1540;
  function dopplerShift(f0Hz, velocityMs, thetaDeg, soundMs) {
    var c = soundMs == null ? SOUND : soundMs, th;
    if (!num(f0Hz) || !num(velocityMs) || !num(thetaDeg) || !num(c) || f0Hz <= 0 || c <= 0) return null;
    if (thetaDeg < 0 || thetaDeg > 90) return null;
    th = thetaDeg * Math.PI / 180;
    return 2 * f0Hz * velocityMs * Math.cos(th) / c;
  }

  function nyquistHz(prfHz) {
    if (!num(prfHz) || prfHz <= 0) return null;
    return prfHz / 2;
  }

  /* PW Nyquist velocity from PRF/2, transmitted frequency, sound speed and angle.
     Near-perpendicular insonation is refused rather than divided by a vanishing cosine. */
  function nyquistVelocity(prfHz, f0Hz, thetaDeg, soundMs) {
    var fd = nyquistHz(prfHz), c = soundMs == null ? SOUND : soundMs, cs;
    if (fd === null || !num(f0Hz) || !num(thetaDeg) || !num(c) || f0Hz <= 0 || c <= 0) return null;
    if (thetaDeg < 0 || thetaDeg > 90) return null;
    cs = Math.cos(thetaDeg * Math.PI / 180);
    if (Math.abs(cs) < 0.05) return null;
    return fd * c / (2 * f0Hz * cs);
  }

  /* PW aliasing is frequency wrapping into (−vNyq, vNyq], not a comparison of
     velocity with PRF. CW does not use this wrap. */
  function aliasWrap(velocityMs, nyquistMs) {
    var span, x;
    if (!num(velocityMs) || !num(nyquistMs) || nyquistMs <= 0) return null;
    span = 2 * nyquistMs;
    x = ((velocityMs + nyquistMs) % span + span) % span - nyquistMs;
    return x;
  }

  /* Circular cross-section from a diameter. The LVOT is mildly elliptical,
     so this systematically under-reads area, which is the main reason
     continuity-derived valve areas run smaller than planimetered ones. */
  function csa(diameter) {
    if (!num(diameter) || diameter <= 0) return null;
    return Math.PI * (diameter / 2) * (diameter / 2);
  }

  function strokeVolume(lvotDiameter, lvotVti) {
    var area = csa(lvotDiameter);
    if (area === null || !num(lvotVti) || lvotVti <= 0) return null;
    return area * lvotVti;
  }

  /* Continuity: what passes through the outflow tract must pass through the
     valve. Area falls out of the ratio of the two velocity integrals. */
  function continuityArea(lvotDiameter, lvotVti, avVti) {
    var sv = strokeVolume(lvotDiameter, lvotVti);
    if (sv === null || !num(avVti) || avVti <= 0) return null;
    return sv / avVti;
  }

  /* Dimensionless index — the same ratio without the diameter, and therefore
     without the squared error the diameter carries. Useful exactly when the
     LVOT cannot be measured confidently. */
  function dimensionlessIndex(lvotVti, avVti) {
    if (!num(lvotVti) || !num(avVti) || lvotVti <= 0 || avVti <= 0) return null;
    return lvotVti / avVti;
  }

  function cardiacOutput(sv, hr) {
    if (!num(sv) || !num(hr) || sv <= 0 || hr <= 0) return null;
    return sv * hr / 1000;
  }

  /* Body surface area, Mosteller. Used to index volumes and valve areas. */
  function bsa(heightCm, weightKg) {
    if (!num(heightCm) || !num(weightKg) || heightCm <= 0 || weightKg <= 0) return null;
    return Math.sqrt(heightCm * weightKg / 3600);
  }

  function ejectionFraction(edv, esv) {
    if (!num(edv) || !num(esv) || edv <= 0 || esv < 0 || esv > edv) return null;
    return (edv - esv) / edv * 100;
  }

  function fractionalShortening(lvidd, lvids) {
    if (!num(lvidd) || !num(lvids) || lvidd <= 0 || lvids < 0 || lvids > lvidd) return null;
    return (lvidd - lvids) / lvidd * 100;
  }

  /* Mitral area from pressure half-time. The 220 is empirical, and the
     method fails after valvuloplasty and in significant aortic
     regurgitation, where the half-time reflects compliance rather than
     orifice. It was fitted to native valves, so it gives no area for a
     prosthesis. Said here because the formula is often applied where it does
     not hold. */
  function mvaByPht(pht) {
    if (!num(pht) || pht <= 0) return null;
    return 220 / pht;
  }

  /* PISA. Radius in cm, aliasing velocity and peak regurgitant velocity in
     cm/s, giving an effective orifice in cm². Assumes a hemispheric
     convergence zone, which a constrained or eccentric jet violates. */
  function pisaEro(radius, aliasVelocity, peakRegurgVelocity) {
    if (!num(radius) || !num(aliasVelocity) || !num(peakRegurgVelocity)) return null;
    if (radius <= 0 || aliasVelocity <= 0 || peakRegurgVelocity <= 0) return null;
    return 2 * Math.PI * radius * radius * aliasVelocity / peakRegurgVelocity;
  }

  function regurgitantVolume(ero, regurgVti) {
    if (!num(ero) || !num(regurgVti) || ero < 0 || regurgVti <= 0) return null;
    return ero * regurgVti;
  }

  function regurgitantFraction(regVolume, totalStrokeVolume) {
    if (!num(regVolume) || !num(totalStrokeVolume) || totalStrokeVolume <= 0) return null;
    return regVolume / totalStrokeVolume * 100;
  }

  /* Pulmonary artery systolic pressure. Equal to RV systolic pressure only
     when there is no pulmonic stenosis or RVOT obstruction. */
  function pasp(trVmax, raPressure) {
    var g = gradient(trVmax);
    if (g === null || !num(raPressure) || raPressure < 0) return null;
    return g + raPressure;
  }

  /* How probable pulmonary hypertension is on an echo: 2022 ESC/ERS Guidelines, Figure 5 and Table 10 (Eur Heart J
     2022;43:3645, doi 10.1093/eurheartj/ehac237), read in the document. The peak tricuspid velocity gives one of three
     bands, 2.8 or less, 2.9 to 3.4, and over 3.4 m/s, which are to one decimal, so the velocity is read to one. Other
     signs move the first two up a step, and only where they come from at least two of Table 10's three categories. The
     third is high with or without them. A probability to act on with the rest, and not a diagnosis. */
  var PH = {
    ref: 'ESC/ERS 2022, Figure 5',
    categories: 2,
    signs: [
      { id: 'A', of: 'the ventricles', signs: ['right over left ventricular basal diameter or area above 1.0', 'a flattened septum, eccentricity index above 1.1', 'TAPSE over systolic pulmonary pressure under 0.55 mm/mmHg'] },
      { id: 'B', of: 'the pulmonary artery', signs: ['outflow acceleration time under 105 ms, or a mid-systolic notch', 'early diastolic pulmonary regurgitation above 2.2 m/s', 'the artery wider than the aortic root, or over 25 mm'] },
      { id: 'C', of: 'the vena cava and right atrium', signs: ['a vena cava over 21 mm that narrows less than 50% with a sniff, or 20% at rest', 'a right atrium over 18 cm2 at end-systole'] } ]
  };
  /* { without, with }: the probability with fewer than two categories of other signs, and with two or more. */
  function phProbability(trVmax) {
    if (!num(trVmax) || trVmax < 0) return null;
    var v = Math.round(trVmax * 10) / 10;
    return v <= 2.8 ? { without: 'low', with: 'intermediate' } : v <= 3.4 ? { without: 'intermediate', with: 'high' } : { without: 'high', with: 'high' };
  }

  /* Right atrial pressure from the IVC, as the three-band estimate the ASE
     recommends rather than a continuous function it does not support. */
  function raPressure(ivcDiameterCm, collapsePercent) {
    if (!num(ivcDiameterCm) || !num(collapsePercent) || ivcDiameterCm <= 0 ||
        collapsePercent < 0 || collapsePercent > 100) return null;
    var small = ivcDiameterCm <= 2.1;
    var collapses = collapsePercent > 50;
    if (small && collapses) return 3;
    if (!small && !collapses) return 15;
    return 8;
  }

  /* LV mass, Devereux, from linear dimensions in cm, returning grams. */
  function lvMass(lvidd, pwtd, swtd) {
    if (!num(lvidd) || !num(pwtd) || !num(swtd)) return null;
    if (lvidd <= 0 || pwtd < 0 || swtd < 0) return null;
    var sum = lvidd + pwtd + swtd;
    return 0.8 * (1.04 * (sum * sum * sum - lvidd * lvidd * lvidd)) + 0.6;
  }

  function indexed(value, bodySurfaceArea) {
    if (!num(value) || !num(bodySurfaceArea) || bodySurfaceArea <= 0) return null;
    return value / bodySurfaceArea;
  }

  /* ── severity bands ─────────────────────────────────────────────────────
     Ordered, so every finite value falls in exactly one band. `dir` says
     which way severity runs: 'up' means a larger number is worse (a
     velocity), 'down' means smaller is worse (a valve area).

     A band's upper edge is OPEN unless it carries `le: true`, and `le` is
     set exactly where the cited source writes <=. That is the whole reason
     it exists. Guidelines write the two directions differently — "severe
     AS: Vmax >= 4" puts 4.0 in the band ABOVE the line, "severe AS: AVA <=
     1.0" puts 1.0 in the band BELOW it — and one rule for both got every
     "smaller is worse" threshold one grade too mild: a 1.0 cm2 aortic valve
     read as moderate, a 1.5 cm2 mitral valve as progressive. It is per band
     rather than per `dir` because the sources are not uniform even within a
     direction: ASE writes severe AR as PHT < 200 but moderate as 200-500, so
     200 is moderate and 500 is too.

     The suite holds both halves: totality and ordering over a sweep, and
     every cited threshold fed in exactly with the grade its source gives. */
  var LESIONS = [
    { id: 'as-vmax', lesion: 'Aortic stenosis', metric: 'Peak velocity', units: 'm/s', dir: 'up',
      ref: 'ACC/AHA 2020',
      /* Mild starts at 2.0, which is ACC/AHA 2020's line (Stage B, Vmax
         2.0-2.9). It read 2.6 — ASE/EACVI's sclerosis cutoff — under a `ref`
         naming ACC/AHA, so a 2.3 m/s jet graded as no stenosis on a screen
         whose source calls it mild. */
      bands: [ { upTo: 2.0, grade: 'none or sclerosis' }, { upTo: 3.0, grade: 'mild' },
               { upTo: 4.0, grade: 'moderate' }, { upTo: 5.0, grade: 'severe' },
               { upTo: Infinity, grade: 'very severe' } ] },

    { id: 'as-mean', lesion: 'Aortic stenosis', metric: 'Mean gradient', units: 'mmHg', dir: 'up',
      ref: 'ACC/AHA 2020',
      /* Mean gradient alone does not diagnose stenosis: below 20 mmHg the band is none or mild, as peak velocity
         below 2.0 m/s is none or sclerosis. ACC/AHA 2020 mild AS is mean < 20 with the velocity criteria. */
      bands: [ { upTo: 20, grade: 'none or mild' }, { upTo: 40, grade: 'moderate' },
               { upTo: 60, grade: 'severe' }, { upTo: Infinity, grade: 'very severe' } ] },

    { id: 'as-ava', lesion: 'Aortic stenosis', metric: 'Valve area', units: 'cm2', dir: 'down',
      ref: 'ACC/AHA 2020',
      /* NO "VERY SEVERE" BAND, and there used to be one: AVA < 0.6. ACC/AHA
         2020 has no such category. Its staging reads "AVA typically is ≤1.0
         cm2 (or AVAi 0.6 cm2/m2)" for SEVERE, and "Very severe AS is an
         aortic Vmax ≥5 m/s or mean ΔP ≥60 mm Hg" — by velocity and gradient
         only, which as-vmax and as-mean already carry. The 0.6 was the
         INDEXED area, cm2/m2, relabelled as an absolute area and promoted a
         grade. A number without a source, on a board-review screen. */
      bands: [ { upTo: 1.0, le: true, grade: 'severe' },
               { upTo: 1.5, le: true, grade: 'moderate' }, { upTo: Infinity, grade: 'mild' } ] },

    { id: 'ms-mva', lesion: 'Mitral stenosis', metric: 'Valve area', units: 'cm2', dir: 'down',
      /* Severe ≤1.5 is ACC/AHA 2020. The very-severe label at ≤1.0 is the
         2014 staging's; see the header note for what 2020 keeps of it. */
      ref: 'ACC/AHA 2020; very severe, ACC/AHA 2014',
      bands: [ { upTo: 1.0, le: true, grade: 'very severe' }, { upTo: 1.5, le: true, grade: 'severe' },
               { upTo: Infinity, grade: 'progressive' } ] },

    { id: 'mr-ero', lesion: 'Mitral regurgitation', metric: 'Effective regurgitant orifice', units: 'cm2', dir: 'up',
      ref: 'ASE 2017, primary MR',
      bands: [ { upTo: 0.20, grade: 'mild' }, { upTo: 0.40, grade: 'moderate' },
               { upTo: Infinity, grade: 'severe' } ] },

    { id: 'mr-rvol', lesion: 'Mitral regurgitation', metric: 'Regurgitant volume', units: 'mL', dir: 'up',
      ref: 'ASE 2017, primary MR',
      bands: [ { upTo: 30, grade: 'mild' }, { upTo: 60, grade: 'moderate' },
               { upTo: Infinity, grade: 'severe' } ] },

    { id: 'ar-ero', lesion: 'Aortic regurgitation', metric: 'Effective regurgitant orifice', units: 'cm2', dir: 'up',
      ref: 'ASE 2017',
      bands: [ { upTo: 0.10, grade: 'mild' }, { upTo: 0.30, grade: 'moderate' },
               { upTo: Infinity, grade: 'severe' } ] },

    { id: 'ar-pht', lesion: 'Aortic regurgitation', metric: 'Pressure half-time', units: 'ms', dir: 'down',
      ref: 'ASE 2017',
      bands: [ { upTo: 200, grade: 'severe' }, { upTo: 500, le: true, grade: 'moderate' },
               { upTo: Infinity, grade: 'mild' } ] },

    { id: 'tr-vc', lesion: 'Tricuspid regurgitation', metric: 'Vena contracta', units: 'mm', dir: 'up',
      ref: 'ASE 2017',
      bands: [ { upTo: 3, grade: 'mild' }, { upTo: 7, grade: 'moderate' },
               { upTo: Infinity, grade: 'severe' } ] },
  ];

  /* Grade a value against a lesion's bands. Returns null for an unknown id
     or a value that is not a finite number — never a default band, because
     a grading that silently answers "mild" when it was handed nothing is
     the kind of check that passes while measuring nothing. */
  function grade(lesionId, value) {
    if (!num(value)) return null;
    var i, L = null;
    for (i = 0; i < LESIONS.length; i++) { if (LESIONS[i].id === lesionId) { L = LESIONS[i]; break; } }
    if (!L) return null;
    for (i = 0; i < L.bands.length; i++) {
      var b = L.bands[i];
      if (b.le ? value <= b.upTo : value < b.upTo) {
        return { grade: L.bands[i].grade, lesion: L.lesion, metric: L.metric, units: L.units, ref: L.ref };
      }
    }
    return { grade: L.bands[L.bands.length - 1].grade, lesion: L.lesion, metric: L.metric, units: L.units, ref: L.ref };
  }

  /* ── diseases ───────────────────────────────────────────────────────────
     `views` and `measures` reference ids above. Both are checked. */
  var DISEASES = [
    { id: 'as', name: 'Aortic stenosis',
      views: ['plax', 'psax-av', 'a5c', 'a3c'],
      measures: ['lvot-d', 'lvot-vti', 'av-vmax', 'lvef'],
      qualitative: [
        'Calcified, restricted cusps with reduced separation in long axis',
        'Cusp number counted in short axis — bicuspid valves stenose two decades earlier',
        'Concentric LV hypertrophy from chronic pressure overload',
        'Post-stenotic dilatation of the ascending aorta' ],
      quantitative: [
        'Severe: peak velocity 4.0 m/s or more, mean gradient 40 mmHg or more, valve area 1.0 cm2 or less (0.6 cm2/m2 or less indexed)',
        'Very severe: peak velocity 5.0 m/s or more, or mean gradient 60 mmHg or more',
        'Dimensionless index under 0.25 supports severity when the LVOT cannot be measured',
        'Low-flow low-gradient disease needs dobutamine stress to separate true from pseudo-severe' ] },

    { id: 'mr', name: 'Mitral regurgitation',
      views: ['plax', 'psax-mv', 'a4c', 'a2c', 'a3c'],
      measures: ['lvidd', 'lvef', 'lavi'],
      qualitative: [
        'Jet direction names the mechanism: posteriorly directed in anterior leaflet prolapse and the reverse',
        'A central jet in a tethered valve indicates secondary rather than primary disease',
        'Systolic flow reversal in the pulmonary veins is a specific sign of severe regurgitation' ],
      quantitative: [
        'Severe primary: effective orifice 0.40 cm2 or more, regurgitant volume 60 mL or more, fraction 50% or more',
        'Surgery once ejection fraction falls to 60% or below or end-systolic dimension reaches 40 mm',
        'Vena contracta 7 mm or more supports severe disease' ] },

    { id: 'ms', name: 'Mitral stenosis',
      views: ['plax', 'psax-mv', 'a4c'],
      measures: ['lavi', 'tr-vmax'],
      qualitative: [
        'Diastolic doming of the anterior leaflet, the hockey-stick deformity',
        'Fish-mouth orifice on short axis planimetry',
        'Left atrial enlargement with spontaneous echo contrast' ],
      quantitative: [
        'Severe by ACC/AHA 2020 staging: valve area 1.5 cm2 or less; 1.0 cm2 or less is very severe in the 2014 staging',
        'Pressure half-time gives area as 220 divided by the half-time',
        'Mean gradient rises with heart rate and is supportive rather than defining' ] },

    { id: 'hcm', name: 'Hypertrophic cardiomyopathy',
      views: ['plax', 'psax-pm', 'a3c', 'a4c'],
      measures: ['ivsd'],
      qualitative: [
        'Asymmetric septal hypertrophy with wall thickness 15 mm or more unexplained by loading',
        'Systolic anterior motion of the mitral valve with a posteriorly directed regurgitant jet',
        'Late-peaking dagger-shaped outflow signal, unlike the symmetric envelope of aortic stenosis' ],
      quantitative: [
        'Obstruction is a peak outflow gradient of 30 mmHg or more, at rest or provoked; 50 mmHg or more is the line for considering septal reduction when symptoms persist',
        'About a third obstruct at rest and another third only on provocation, so a low resting gradient calls for Valsalva, then exercise',
        'Maximal wall thickness 30 mm or more is a sudden death risk marker in its own right' ] },

    { id: 'amyloid', name: 'Cardiac amyloidosis',
      views: ['plax', 'a4c'],
      measures: ['ivsd', 'lavi', 'e-over-e'],
      qualitative: [
        'Increased wall thickness with discordantly low QRS voltage',
        'Apical sparing on longitudinal strain — the cherry-on-top pattern',
        'Granular sparkling myocardium, thickened valves and interatrial septum, small effusion' ],
      quantitative: [
        'Wall thickness of 12 mm or more with low voltage should prompt a monoclonal protein screen first, then bone scintigraphy once AL is excluded',
        'Restrictive filling with a reduced e′ and E/e′ read with the other ASE 2025 filling-pressure findings, despite a preserved ejection fraction' ] },

    { id: 'tamponade', name: 'Cardiac tamponade',
      views: ['subcostal', 'a4c', 'ivc', 'plax'],
      measures: ['ivc-d'],
      qualitative: [
        'Circumferential effusion with right atrial systolic and right ventricular diastolic collapse',
        'Plethoric inferior vena cava with less than 50% inspiratory collapse',
        'Exaggerated respiratory variation in mitral and tricuspid inflow, the echocardiographic pulsus' ],
      quantitative: [
        'Mitral inflow variation above 30% and tricuspid above 60% support tamponade physiology',
        'Tamponade is a clinical diagnosis and drainage should not await these numbers',
        'About three in four patients with tamponade have a tachycardia; this heart is held at 75 a minute, like the others here, so that they can be compared' ] },

    { id: 'constriction', name: 'Constrictive pericarditis',
      views: ['a4c', 'ivc', 'subcostal'],
      measures: ['e-prime', 'ivc-d'],
      qualitative: [
        'Respirophasic septal shift, the septal bounce',
        'Annulus paradoxus: preserved or exaggerated medial e\' despite a restrictive filling pattern',
        'Hepatic vein expiratory diastolic flow reversal' ],
      quantitative: [
        'Medial e\' 8 cm/s or more distinguishes constriction from restriction',
        'Mitral inflow respiratory variation above 25%' ] },

    { id: 'rv-strain', name: 'Acute right ventricular strain',
      views: ['a4c', 'psax-pm', 'ivc'],
      measures: ['tapse', 'tr-vmax', 'ivc-d'],
      qualitative: [
        'Dilated hypokinetic right ventricle with a basal diameter exceeding the left',
        'McConnell sign: free wall akinesis with preserved apical contraction',
        'Septal flattening giving the D-shaped left ventricle in short axis' ],
      quantitative: [
        'TAPSE below 17 mm indicates right ventricular systolic dysfunction',
        'A 60/60 sign — acceleration time under 60 ms with a TR gradient under 60 mmHg — suggests acute disease' ] },

    { id: 'hfpef', name: 'Heart failure with preserved ejection fraction',
      views: ['a4c', 'plax'],
      measures: ['e-over-e', 'e-prime', 'lavi', 'tr-vmax'],
      qualitative: [
        'Normal cavity size with increased relative wall thickness',
        'Left atrial enlargement in the absence of atrial fibrillation or valve disease' ],
      quantitative: [
        'ASE 2025 replaces the 2016 four-variable vote. Assess relaxation, filling pressure and the clinical syndrome separately.',
        'Combine e’, E/e’ and TR velocity or PASP; discordant findings need supplemental measurements such as LA reservoir strain, pulmonary venous flow or LA volume.',
        'Use the guideline’s separate pathways for atrial fibrillation, significant mitral disease, constriction and other special populations. Persistent symptoms may require exercise assessment; preserved EF alone does not diagnose HFpEF.' ] },

    { id: 'ar', name: 'Aortic regurgitation',
      views: ['plax', 'a5c', 'a3c'],
      measures: ['lvidd', 'lvef'],
      qualitative: [
        'A diastolic jet from the aortic valve back into the left ventricle',
        'A dilated left ventricle from chronic volume overload',
        'The aortic cusps do not meet through diastole' ],
      quantitative: [
        'Severe: pressure half-time under 200 ms, vena contracta over 6 mm, effective orifice 0.30 cm2 or more, regurgitant volume 60 mL or more, and holodiastolic flow reversal in the abdominal aorta',
        'Surgery for symptoms, or without them once ejection fraction is 55% or less or end-systolic dimension is over 50 mm (25 mm/m2 indexed), by ACC/AHA 2020. ESC 2021 puts its main line at 50%',
        'A short half-time can also come from a stiff ventricle or a high filling pressure, as it does here, so it is not read alone',
        'This heart still ejects well: it has not begun to fail' ] },

    { id: 'hfref', name: 'Heart failure with reduced ejection fraction',
      views: ['plax', 'a4c'],
      measures: ['lvef', 'lvidd'],
      qualitative: [
        'A dilated left ventricle that empties poorly',
        'Wall motion reduced through the beat, not only at one segment' ],
      quantitative: [
        'A reduced ejection fraction is the finding this heart is drawn to show',
        'Chamber size and filling pressure are read with the clinical picture, not from the fraction alone' ] },

    { id: 'tr', name: 'Tricuspid regurgitation',
      views: ['a4c', 'psax-av', 'ivc'],
      measures: ['tr-vmax', 'tapse', 'ivc-d'],
      qualitative: [
        'A systolic jet from the tricuspid valve back into the right atrium',
        'The right atrium enlarges as the leak continues',
        'The vena cava fills when the leak is more than mild' ],
      quantitative: [
        'Severe: vena contracta over 7 mm, effective orifice 0.40 cm2 or more, regurgitant volume 45 mL or more, and systolic reversal in the hepatic veins',
        'Most is secondary, from an annulus stretched by the right ventricle or atrium. A lead, endocarditis, rheumatic disease and carcinoid are the primary causes to look for',
        'In torrential regurgitation the jet is slow and early-peaking, and the pulmonary pressure read from it is too low' ] },

    { id: 'ps', name: 'Pulmonic stenosis',
      views: ['psax-av', 'a4c'],
      measures: ['tapse', 'ivc-d'],
      qualitative: [
        'A narrowed pulmonic valve with a faster jet into the pulmonary artery',
        'The right ventricle works against that valve' ],
      quantitative: [
        'Mild under 3 m/s (36 mmHg at its peak), moderate 3 to 4 m/s, severe over 4 m/s (64 mmHg)',
        'A doming valve with severe stenosis, or with symptoms at moderate or worse, is treated by balloon valvuloplasty. A dysplastic valve, as in Noonan syndrome, does less well with a balloon',
        'The right ventricular pressure read from the tricuspid jet is not the pulmonary pressure here: take the valve’s gradient off it' ] },

    { id: 'pr', name: 'Pulmonary regurgitation',
      views: ['psax-av', 'a4c'],
      measures: ['tapse', 'ivc-d'],
      qualitative: [
        'A diastolic jet from the pulmonary artery back into the right ventricle',
        'The right ventricle sees that extra diastolic volume' ],
      quantitative: [
        'Severe: pressure half-time under 100 ms, a jet at least half as wide as the annulus, and diastolic reversal in the branch pulmonary arteries',
        'The jet can be brief and quiet when the leak is free, because the two pressures meet early. Do not grade it by colour alone',
        'The usual patient had tetralogy of Fallot repaired. Valve replacement turns on symptoms and on the right ventricle, measured by cardiac MRI' ] },

    { id: 'lflg', name: 'Low-flow low-gradient aortic stenosis',
      views: ['plax', 'psax-av', 'a5c'],
      measures: ['lvot-d', 'lvot-vti', 'av-vmax', 'lvef'],
      qualitative: [
        'Thickened aortic cusps that open poorly',
        'A weak, dilated left ventricle rather than the thick walls of high-gradient stenosis' ],
      quantitative: [
        'A low gradient with a reduced ejection fraction does not by itself separate true from pseudo-severe stenosis',
        'Dobutamine stress is the pathway that distinction needs; this model does not run that infusion' ] },

    { id: 'plflg', name: 'Paradoxical low-flow low-gradient aortic stenosis',
      views: ['plax', 'psax-av', 'a5c'],
      measures: ['lvot-d', 'lvot-vti', 'av-vmax', 'lvef'],
      qualitative: [
        'A small thick-walled ventricle that still empties',
        'Aortic cusps that open poorly, with a low stroke volume behind them' ],
      quantitative: [
        'Preserved ejection fraction with a low gradient does not by itself grade the valve',
        'This model was given a small stroke volume and a narrowed valve; it does not compute an indexed stroke volume',
        'Separating true from pseudo-severe stenosis needs the rest of the study; this model does not run a dobutamine infusion' ] },

    { id: 'fmr', name: 'Functional mitral regurgitation',
      views: ['a4c', 'plax', 'a2c'],
      measures: ['lvef', 'lvidd'],
      qualitative: [
        'A dilated left ventricle that empties poorly',
        'Leaflets held toward the ventricle, with a central jet back into the atrium' ],
      quantitative: [
        'Severe: effective orifice 0.40 cm2 or more, or regurgitant volume 60 mL or more (ACC/AHA 2020). ESC 2021 accepts 0.30 cm2 as likely severe, because the orifice is a crescent and PISA reads it low',
        'Treat the ventricle first: full heart failure therapy, and resynchronisation where the QRS calls for it, then measure again',
        'Edge-to-edge repair was tested in COAPT with an ejection fraction of 20 to 50%, an end-systolic dimension of 70 mm or less and a pulmonary systolic pressure of 70 mmHg or less, in patients still symptomatic on that therapy' ] },

    { id: 'amr', name: 'Acute severe mitral regurgitation',
      views: ['a4c', 'plax', 'a2c'],
      measures: ['lvef', 'lavi'],
      qualitative: [
        'A large systolic leak into an atrium that has not enlarged the way a chronic leak does',
        'The left ventricle is not the chronically dilated chamber of the drawn prolapse leak' ],
      quantitative: [
        'The jet’s Doppler envelope is dense, triangular and early-peaking, because the unstretched atrium fills with pressure: a tall v wave, and a murmur that can be short or soft',
        'Causes: a ruptured papillary muscle in the days after an infarct, a ruptured chord, endocarditis. The posteromedial muscle goes more often, since one artery supplies it',
        'It is a surgical emergency. An arterial vasodilator or a balloon pump buys time where the pressure allows; a small colour jet does not exclude it' ] },

    { id: 'rvi', name: 'Right ventricular infarction',
      views: ['a4c', 'ivc', 'subcostal'],
      measures: ['tapse', 'ivc-d'],
      qualitative: [
        'A dilated right ventricle whose free wall moves poorly',
        'The pulmonary artery pressure is not raised the way acute pressure overload raises it' ],
      quantitative: [
        'ST elevation of 1 mm or more in V4R, in an inferior infarct, makes the diagnosis. Look for it in every one',
        'Low pressure, raised neck veins and clear lungs. At catheter, a right atrial mean of 10 mmHg or more, over 0.8 of the wedge',
        'Reperfuse early. Avoid nitrates. Give fluid in small boluses, and stop if the pressure does not rise: a distended right ventricle crowds the left',
        'Its tricuspid valve does not shut fully in systole, which is a fault of this model and not a sign: do not read its valve motion' ] },

    { id: 'pnf', name: 'Pseudonormal filling',
      views: ['a4c', 'plax'],
      measures: ['e-vel', 'e-prime', 'lavi'],
      qualitative: [
        'Mitral inflow whose E and A look like a normal heart',
        'A slow mitral annulus, unlike the normal heart with the same inflow' ],
      quantitative: [
        'E/A between 0.8 and 2 looks normal. A slow annulus (septal e′ under 7 cm/s, lateral under 10) says that it is not, and Valsalva brings out the slow relaxation beneath',
        'Raised filling pressure is then read from an average E/e′ over 14, a tricuspid velocity over 2.8 m/s and a left atrium over 34 mL/m2. These are the ASE 2016 lines; ASE 2025 reads them in a new order',
        'Left ventricular end-diastolic pressure is higher here than in the normal heart' ] },

    { id: 'rest', name: 'Restrictive filling',
      views: ['a4c', 'plax'],
      measures: ['e-vel', 'e-prime', 'lavi'],
      qualitative: [
        'Early filling with hardly an atrial kick after it',
        'An enlarged left atrium, without the thick walls of the drawn amyloid heart' ],
      quantitative: [
        'E/A of 2 or more marks restrictive filling, with a short deceleration time (classically under 160 ms) and a slow annulus',
        'In a diseased heart it means a high atrial pressure and a poor outlook. In a healthy young adult E/A can pass 2 with a brisk annulus, and that is normal',
        'With a medial e′ of 8 cm/s or more, think of constriction instead',
        'Left ventricular end-diastolic pressure is higher here than in pseudonormal filling' ] },

    { id: 'rwma', name: 'Regional wall-motion abnormality',
      views: ['plax', 'a4c'],
      measures: ['lvef'],
      qualitative: [
        'The back wall thickens less than the septum',
        'The cavity still empties, unlike the globally weak drawn ventricle' ],
      quantitative: [
        'Judge thickening, not movement alone: a scar is pulled along by its neighbours, and a paced or bundle-branch-block septum moves oddly but thickens',
        'It needs two neighbouring segments in one artery’s territory. This wall, the inferolateral, belongs to the circumflex or the right coronary artery',
        'A thin, bright wall is an old scar. An abnormality that crosses territories suggests myocarditis or Takotsubo' ] },

    { id: 'pms', name: 'Prosthetic mitral stenosis',
      views: ['plax', 'psax-mv', 'a4c'],
      measures: ['lavi', 'tr-vmax'],
      qualitative: [
        'A bright mitral ring whose leaflets do not dome the way native stenosis does',
        'A faster diastolic jet across that ring, slower than the drawn native stenosis' ],
      quantitative: [
        'Significant stenosis: peak velocity 2.5 m/s or more, mean gradient over 10 mmHg, or pressure half-time over 200 ms; normal is under 1.9 m/s, 5 mmHg or less and under 130 ms (ASE 2009)',
        'A high gradient with a short half-time points to flow or to regurgitation, not obstruction. Always write down the heart rate',
        'No area is worked out from its pressure half-time: 220 divided by the half-time holds for a native valve only',
        'A mechanical valve that obstructs suddenly is thrombosed until shown otherwise: transoesophageal echo, and the INR' ] },
  ];

  // Original teaching summaries; source documents remain on their publishers’ sites.
  var GUIDANCE = [
    { title: 'Diastolic function · ASE 2025',
      link: 'diastolic',
      note: 'Updated assessment of relaxation and filling pressure, including LA strain and special-population pathways. Read the complete algorithm before applying it.' },
    { title: 'Right heart · ASE 2025',
      link: 'right-heart',
      note: 'Integrate RV size, function and pulmonary-pressure findings. A pressure estimate or TAPSE alone is not a complete right-heart assessment.' },
    { title: 'Pulmonary hypertension · ESC/ERS 2022',
      link: 'ph',
      note: 'The echocardiographic probability on the Calculator is Figure 5 of this guideline, with the other signs of its Table 10. It decides who is looked at further; right heart catheterisation makes the diagnosis.' },
    { title: 'Structured reporting · ASE 2025',
      link: 'reporting',
      note: 'Record image quality, acquisition method and units; explain limitations and compare with prior studies when available.' },
    { title: 'Ultrasound artifacts · ASE',
      link: 'artifacts',
      note: 'Check unexpected findings in another view and adjust acquisition settings before accepting an apparent abnormality.' }
  ];

  root.Echo = {
    GUIDANCE: GUIDANCE,
    VIEWS: VIEWS, MEASUREMENTS: MEASUREMENTS, LESIONS: LESIONS, DISEASES: DISEASES,
    gradient: gradient, gradientFull: gradientFull, meanGradient: meanGradient, csa: csa, strokeVolume: strokeVolume,
    continuityArea: continuityArea, dimensionlessIndex: dimensionlessIndex,
    cardiacOutput: cardiacOutput, bsa: bsa, ejectionFraction: ejectionFraction,
    fractionalShortening: fractionalShortening, mvaByPht: mvaByPht, pisaEro: pisaEro,
    regurgitantVolume: regurgitantVolume, regurgitantFraction: regurgitantFraction,
    pasp: pasp, raPressure: raPressure, phProbability: phProbability, PH: PH, lvMass: lvMass, indexed: indexed, grade: grade,
    dopplerShift: dopplerShift, nyquistHz: nyquistHz, nyquistVelocity: nyquistVelocity,
    aliasWrap: aliasWrap, SOUND: SOUND,
  };

})(typeof window !== 'undefined' ? window : this);
