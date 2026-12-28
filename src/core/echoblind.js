/* ═════════════════════════════════════════════
   echoblind.js — the unknown heart: one of Echo Studio's hearts to be scanned and named, with its name held back.

     POOL[id]              a heart that can be asked: { with, tell }
                             with   the four it is told apart from: what a reader would weigh against it
                             tell   what settles it, in the words of what the picture shows
     start(before, rnd, o)   a new question, { id, version, due, options, done, picked }: a heart not among the last asked, and
                           five names in an order of their own. rnd is a source of numbers from 0 to 1 (Math.random). o.due is
                           the hearts whose review is due (src/core/echostudy.js), the first of which is asked before any
                           other; o.versions(id) how many versions a heart has beside its recipe, and o.was(id) the one it was
                           last asked in, which is not the one it is asked in now
     answer(q, id)         the question answered: its first answer stands
     tally(list)           { right, asked } of the questions answered
     verdict(q)            { right, truth, tell, chosen, instead }: instead is the tell of the heart it was taken for
     look(q, o)            the picture o ({ view, mode, trace }) noted as seen while the question is open
     GRADES[id]            for a heart graded by one number the Doppler shows: { lesion, trace } of src/core/echo.js's bands and
                           src/core/echosigns.js's traces, and area: a valve area band to set beside it; or pressure: true, for
                           the right ventricle's pressure worked out in mmHg; or
                           half: true, for a leak graded by its pressure half-time
     grade(q, g)           the grade it was read as: the first stands
     scanned(q, places)    each place a finding shows ({ view, mode, trace }), with seen: whether the picture was there;
                           and how many views, colour views and Doppler samples were opened

   A heart is in the pool only where the model draws it apart from each of the four beside it; the others are left to the
   Reference tab. tests/verify-echoblind-pure.js holds each tell to the heart it is of.

   Pure: no DOM, no clock, no randomness of its own. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const POOL = {
  normal: { with: ['hfpef', 'amyloid', 'hfref', 'mr'], tell: 'Thin walls that thicken evenly, aortic cusps that open to the walls of the root, an E wave taller than the A with a brisk annulus, and no turbulent jet in colour.' },
  as: { with: ['lflg', 'hcm', 'ar', 'normal'], tell: 'Bright, thick cusps that barely part, thick walls, and a very fast jet through the valve from a ventricle that still empties well.' },
  lflg: { with: ['as', 'hfref', 'hcm', 'normal'], tell: 'Cusps that barely part but only a moderate jet through them: the large ventricle behind is too weak to drive a fast one.' },
  hcm: { with: ['as', 'amyloid', 'hfpef', 'normal'], tell: 'A septum far thicker than the back wall, a mitral leaflet drawn to it in systole, and an outflow trace that peaks late, under a normal aortic valve.' },
  amyloid: { with: ['hcm', 'hfpef', 'constriction', 'normal'], tell: 'Walls thick all the way round and sparkling, with a small QRS, a slow annulus, and only the apex still squeezing.' },
  hfpef: { with: ['amyloid', 'hfref', 'constriction', 'normal'], tell: 'A cavity of normal size that empties well inside thickened walls, a large left atrium and a slow annulus, with a QRS of full height.' },
  hfref: { with: ['fmr', 'lflg', 'hfpef', 'normal'], tell: 'A large cavity whose walls hardly move, with no narrowed valve and no strong leak to go with it.' },
  mr: { with: ['fmr', 'hfref', 'ar', 'ms'], tell: 'A front leaflet that falls back into the atrium and a jet that runs along the back wall, from a large ventricle that empties well.' },
  fmr: { with: ['mr', 'hfref', 'lflg', 'ar'], tell: 'A central mitral jet between leaflets held down by a large, weak ventricle: the valve leaks because of the ventricle.' },
  ms: { with: ['mr', 'ar', 'hfpef', 'normal'], tell: 'A front leaflet domed like a hockey stick, a fish-mouth opening in short axis, fast mitral inflow that falls away slowly, and a large left atrium.' },
  ar: { with: ['mr', 'fmr', 'as', 'hfref'], tell: 'A jet back into the ventricle all through diastole, from cusps that do not meet, and a large cavity that empties well.' },
  tamponade: { with: ['constriction', 'rv-strain', 'hfpef', 'normal'], tell: 'Fluid all round the heart, a right atrium and then a right ventricle that cave in, a full vena cava, and an E wave that shrinks with a breath in.' },
  constriction: { with: ['tamponade', 'amyloid', 'hfpef', 'rv-strain'], tell: 'A thick, bright sac with no fluid in it, a septum that bounces and leans with the breath, a full vena cava, and an annulus that is still brisk.' },
  'rv-strain': { with: ['tr', 'ps', 'constriction', 'tamponade'], tell: 'A wide right ventricle whose free wall is still, a septum pressed flat into a D, and a tricuspid gradient under 60 mmHg: a right ventricle strained suddenly cannot raise a high pressure.' },
  tr: { with: ['rv-strain', 'ps', 'pr', 'constriction'], tell: 'A jet back into the right atrium in systole, with a round left ventricle: the right side is loaded by volume, and the septum is not pressed flat.' },
  ps: { with: ['pr', 'tr', 'rv-strain', 'as'], tell: 'A fast, turbulent jet out into the pulmonary artery in systole, in short axis, beside an aortic valve that opens fully.' },
  pr: { with: ['ps', 'ar', 'tr', 'rv-strain'], tell: 'A jet back from the pulmonary artery into the right ventricle in diastole, in short axis, with an aortic valve that shuts.' },
};
const IDS = Object.keys(POOL);

const pick = (list, rnd) => list[Math.min(list.length - 1, Math.floor(rnd() * list.length))];
function shuffled(list, rnd) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.min(i, Math.floor(rnd() * (i + 1))), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

/* The hearts that are graded by a number read off one Doppler trace. Low-flow stenosis is graded by its velocity on purpose:
   it reads mild or moderate there, and its valve area beside it is severe. A leak is graded by its orifice, worked out by PISA. */
const GRADES = {
  as: { lesion: 'as-vmax', trace: 'aortic', area: 'as-ava' },
  lflg: { lesion: 'as-vmax', trace: 'aortic', area: 'as-ava' },
  ms: { lesion: 'ms-mva', trace: 'stenosis' },
  /* By PISA, from the three numbers a study takes: the shell's radius, its aliasing velocity and the leak's peak. Primary
     regurgitation only: the bands are the primary leak's, as the calculator says, so the functional leak is not asked.
     A heart graded here is one the pool asks (POOL). */
  mr: { lesion: 'mr-ero', trace: 'leak', pisa: true },
  /* By how soon the two pressures meet. Every version of it is well under the 200 ms line, by the slope and by reading where
     the speed has fallen to 0.707 of its peak (tests/verify-echoversions-pure.js), so the two ways of reading it agree. */
  ar: { lesion: 'ar-pht', trace: 'aortic-leak', half: true },
  /* Not a grade but a pressure: the right ventricle's in systole, from the tricuspid jet and the vena cava. */
  'rv-strain': { trace: 'tricuspid', pressure: true },
  tr: { trace: 'tricuspid', pressure: true },
};
function grade(q, g) { if (q && q.done && GRADES[q.id] && !q.graded && typeof g === 'string' && g) q.graded = g; return q; }

const RECENT = 6;                                      // a heart named a moment ago is not asked again
function start(before, rnd, o) {
  const asked = (before || []).map(q => typeof q === 'string' ? { id: q } : q), last = asked.slice(-RECENT).map(q => q.id), due = ((o && o.due) || []).filter(x => POOL[x]);
  const id = due.length ? due[0] : pick(IDS.filter(x => last.indexOf(x) < 0), rnd), seen = asked.filter(q => q.id === id).pop();
  const was = seen ? seen.version || 0 : o && o.was ? o.was(id) : undefined, all = Array.from({ length: 1 + (o && o.versions ? o.versions(id) : 0) }, (_, i) => i), other = all.filter(k => k !== was);
  return { id, version: all.length > 1 ? pick(other, rnd) : 0, due: due.length > 0, options: shuffled([id].concat(POOL[id].with), rnd), done: false, picked: null, seen: [] };
}
function answer(q, id) { if (q && !q.done && q.options.indexOf(id) >= 0) { q.picked = id; q.done = true; } return q; }
function verdict(q) {
  if (!q || !q.done) return null; const right = q.picked === q.id;
  return { right, truth: q.id, tell: POOL[q.id].tell, chosen: q.picked, instead: right ? '' : POOL[q.picked].tell };
}
/* A picture as it is noted: its view, its mode, and the Doppler sample only where Doppler is on. */
const key = o => [o.view, o.mode || '2d', o.mode === 'doppler' ? o.trace : ''].join('|');
function look(q, o) { if (q && !q.done && o) { const k = key(o), seen = q.seen || (q.seen = []); if (seen.indexOf(k) < 0) seen.push(k); } return q; }
/* A finding in 2D is seen under colour too, which draws the same picture beneath it; one in colour or Doppler only in its own. */
function scanned(q, places) {
  const seen = (q && q.seen || []).map(k => k.split('|')), was = p => seen.some(s => s[0] === p.view && (p.mode === 'doppler' ? s[1] === 'doppler' && s[2] === p.trace : p.mode === 'colour' ? s[1] === 'colour' : s[1] === '2d' || s[1] === 'colour'));
  const count = f => new Set(seen.filter(f).map(s => s[1] === 'doppler' ? s[2] : s[0])).size;
  return { places: (places || []).map(p => Object.assign({}, p, { seen: was(p) })), views: count(s => s[1] !== 'doppler'), colour: count(s => s[1] === 'colour'), samples: count(s => s[1] === 'doppler') };
}
function tally(list) { const a = (list || []).filter(q => q.done); return { right: a.filter(q => q.picked === q.id).length, asked: a.length }; }

root.EchoBlind = { POOL, GRADES, start, answer, verdict, tally, look, scanned, grade };
})(typeof window !== 'undefined' ? window : module.exports);
