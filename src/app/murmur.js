/* ═════════════════════════════════════════════
   murmur.js — the sound a question is about, offered beside its answer (issue #977).

   The Practice Lab computes twelve sounds from the valves' own events (src/lab/heartsounds.js). An answered question whose
   topic is one of them offers to play it, so the murmur is heard where it was asked about.

     SOUNDS              the Lab's sounds, and the topic tags that mean each. This table is the whole of the matching
     forQuestion(q)      the sound to offer, or null: { id, name }
     linkHtml(q, e, icon)   the offer, or nothing
     listen(btn, env)    the tap: the sound played once through, its line said under it; tapped again, stopped

   THE MATCH reads the question's topic tags (`topics`, docs/CONTENT-SCHEMA.md) and nothing else: never the stem, the options
   or the commentary, and never its chapter, for a chapter is not a murmur. A tag must be written out below to match. What
   sounds unlike the Lab's own is left out on purpose: acute, functional and ischemic mitral regurgitation, low-flow aortic
   stenosis, a prosthesis, and hypertrophic cardiomyopathy not said to obstruct.

   THE SOUND is asked for by the tap and never plays by itself. The audio is opened inside the tap, as iPadOS wants, before the
   Lab's file has come (env.load). It ends by itself, and stops when its button leaves the page. No page can read an iPad's
   silent switch, so the line under it says to look there.

   env (MURMUR_ENV): load() the Lab's file and the circulation engine, true once HeartSounds is here; sounds() HeartSounds;
   audio() a new AudioContext, or null where the browser has none.
   ES2015; Safari 13.4 is the floor (README). Held by tests/verify-murmur-pure.js.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const SOUNDS = {
  as: ['Aortic stenosis', 'severe aortic stenosis', 'valvular aortic stenosis', 'calcific aortic stenosis', 'bicuspid aortic stenosis'],
  ar: ['Aortic regurgitation', 'aortic insufficiency', 'chronic aortic regurgitation', 'severe aortic regurgitation'],
  mr: ['Mitral regurgitation', 'primary mitral regurgitation', 'degenerative mitral regurgitation', 'chronic mitral regurgitation'],
  mvp: ['Mitral valve prolapse', 'mvp'],
  ms: ['Mitral stenosis', 'rheumatic mitral stenosis', 'severe mitral stenosis'],
  hocm: ['Hypertrophic obstructive cardiomyopathy', 'obstructive hypertrophic cardiomyopathy', 'hocm', 'left ventricular outflow tract obstruction', 'lvot obstruction'],
  vsd: ['Ventricular septal defect', 'vsd'],
  pda: ['Patent ductus arteriosus', 'pda'],
  wide: ['Atrial septal defect', 'secundum atrial septal defect', 'asd'],
};
const plain = t => String(t == null ? '' : t).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const MEANS = Object.create(null);
Object.keys(SOUNDS).forEach(id => SOUNDS[id].forEach(t => { MEANS[plain(t)] = id; }));

function forQuestion(q) {
  const t = q && q.topics, tags = Array.isArray(t) ? t : typeof t === 'string' ? t.split(/[,;|]/) : [];
  const id = tags.map(x => MEANS[plain(x)]).filter(Boolean)[0];
  return id ? { id, name: SOUNDS[id][0] } : null;
}
function linkHtml(q, e, icon) {
  const s = forQuestion(q); if (!s) return '';
  return `<div class="exp-sound"><button class="btn exp-heart" type="button" data-action="hearMurmur" data-sound="${s.id}" aria-pressed="false">${icon('stethoscope', 'icon-sm')}<span>${s.id === 'wide' ? 'Hear its split second sound' : 'Hear its murmur'}<i>${e(s.name)}</i></span></button><p class="exp-sound-say" role="status"></p></div>`;
}

let ac = null, now = null;
function stop() {
  if (!now) return;
  const was = now; now = null; clearInterval(was.watch);
  try { if (was.src) { was.src.onended = null; was.src.stop(); } } catch (_) { /* it had ended */ }
  was.btn.setAttribute('aria-pressed', 'false');
}
function listen(btn, env) {
  const same = now && now.btn === btn; stop(); if (same) return Promise.resolve(false);
  const say = t => { const p = btn.parentElement && btn.parentElement.querySelector('.exp-sound-say'); if (p) p.textContent = t; };
  ac = ac || env.audio();
  if (!ac) { say('This browser cannot play sound.'); return Promise.resolve(false); }
  if (ac.state === 'suspended') { const r = ac.resume(); if (r && r.catch) r.catch(() => {}); }
  const mine = now = { btn, src: null, watch: setInterval(() => { if (btn.isConnected === false) stop(); }, 200) };
  btn.setAttribute('aria-pressed', 'true');
  return env.load().then(there => {
    if (now !== mine) return false;
    if (!there) { stop(); say('The sound did not load. Try again.'); return false; }
    const HS = env.sounds(), id = btn.dataset.sound, r = HS.render(id, { beats: 8, bpm: 66, seed: 1 });
    const buf = ac.createBuffer(1, r.samples.length, r.rate); buf.copyToChannel(r.samples, 0);
    mine.src = ac.createBufferSource(); mine.src.buffer = buf; mine.src.connect(ac.destination);
    mine.src.onended = () => { if (now === mine) stop(); };
    mine.src.start();
    say(HS.lesionById(id).blurb + ' Computed, not recorded. Hear nothing? Check the silent switch and the volume; headphones help.');
    return true;
  });
}

root.Murmur = { SOUNDS, forQuestion, linkHtml, listen, stop };
})(typeof window !== 'undefined' ? window : module.exports);
