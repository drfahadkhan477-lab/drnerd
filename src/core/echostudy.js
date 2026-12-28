/* ═════════════════════════════════════════════
   echostudy.js — what study keeps of Echo Studio's hearts: when one named wrongly comes back, and which heart a question is
   about. It is in the page itself, because Home and a question ask it before Echo Studio's own code is loaded.

     HEARTS                          the hearts an unknown one can be: EchoBlind.POOL's
     due(cards, today, examDate)     those whose review is due, the longest due first
     named(cards, q, today, examDate)   the card a heart has once the question q ({ id, picked, version }) is answered, or null
                                     where the answer changes nothing
     count(cards, today, examDate)   how many are due
     forQuestion(q)                  the heart or hearts to offer beside an answered question: { hearts, names, chapter }, or null
     nameOf(id)                      a heart's name, as a button says it

   THE SCHEDULE is the questions' own (src/core/fsrs.js), a card to a heart, kept in the study record as `hearts`:
     1. only a heart named wrongly gets a card. One named rightly at first sight is not work to bring back;
     2. from then on it is a review like any other: due, named rightly is Good, wrongly is Again. Named rightly before it is
        due, it does not move, so practice cannot push a review away;
     3. the first answer of a day is the one that counts, as a question's is;
     4. v is the version it was last asked in, so the next is another (src/core/echoheart.js, VERSIONS).

   THE LINK reads a question's topic tags (`topics`, docs/CONTENT-SCHEMA.md) and, where it has none, its chapter. It never
   reads the stem, the options or the commentary: a word in a stem says what was mentioned, not what was asked. A tag names a
   heart only where the two are the same thing, written out below; a chapter names several, and is offered as the chapter's.

   Pure: no DOM, no clock, no storage; nothing given is changed. ES2015; Safari 13.4 is the floor (README).
   tests/verify-echostudy-pure.js holds it.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const FSRS = root.FSRS || (typeof require === 'function' && require('./fsrs.js').FSRS);
const own = (o, k) => !!o && Object.prototype.hasOwnProperty.call(o, k);

const HEARTS = ['normal', 'as', 'lflg', 'hcm', 'amyloid', 'hfpef', 'hfref', 'mr', 'fmr', 'ms', 'ar', 'tamponade', 'constriction', 'rv-strain', 'tr', 'ps', 'pr'];

function due(cards, today, examDate) {
  const exam = FSRS.examWindow(today, examDate);
  return HEARTS.filter(id => own(cards, id) && FSRS.isDue(cards[id], today, exam)).sort((a, b) => cards[a].due < cards[b].due ? -1 : cards[a].due > cards[b].due ? 1 : 0);
}
const count = (cards, today, examDate) => due(cards, today, examDate).length;
function named(cards, q, today, examDate) {
  if (!q || HEARTS.indexOf(q.id) < 0 || !q.picked) return null;
  const card = own(cards, q.id) ? cards[q.id] : null, right = q.picked === q.id;
  if (!card ? right : card.last === today || (right && !FSRS.isDue(card, today, FSRS.examWindow(today, examDate)))) return null;
  return Object.assign(FSRS.update(card, right ? 3 : 1, today, 'heart:' + q.id, examDate), { v: q.version || 0 });
}

/* Each heart Echo Studio draws: its name, and the tags that mean it, in lower case with no punctuation. */
const TOPICS = {
  as: ['Aortic stenosis', 'severe aortic stenosis', 'valvular aortic stenosis', 'calcific aortic stenosis', 'bicuspid aortic stenosis'],
  lflg: ['Low-flow low-gradient aortic stenosis', 'low flow aortic stenosis', 'low gradient aortic stenosis', 'classical low flow low gradient aortic stenosis'],
  plflg: ['Paradoxical low-flow low-gradient aortic stenosis', 'paradoxical low flow aortic stenosis'],
  ar: ['Aortic regurgitation', 'aortic insufficiency', 'chronic aortic regurgitation', 'severe aortic regurgitation'],
  mr: ['Mitral regurgitation', 'primary mitral regurgitation', 'degenerative mitral regurgitation', 'mitral valve prolapse', 'flail mitral leaflet'],
  fmr: ['Functional mitral regurgitation', 'secondary mitral regurgitation', 'ischemic mitral regurgitation'],
  amr: ['Acute severe mitral regurgitation', 'acute mitral regurgitation', 'papillary muscle rupture'],
  ms: ['Mitral stenosis', 'rheumatic mitral stenosis', 'severe mitral stenosis'],
  pms: ['Prosthetic mitral stenosis', 'prosthetic mitral valve stenosis'],
  tr: ['Tricuspid regurgitation', 'severe tricuspid regurgitation'],
  ps: ['Pulmonic stenosis', 'pulmonary stenosis', 'pulmonary valve stenosis'],
  pr: ['Pulmonary regurgitation', 'pulmonic regurgitation', 'pulmonary insufficiency'],
  hcm: ['Hypertrophic cardiomyopathy', 'hypertrophic obstructive cardiomyopathy', 'hcm', 'hocm'],
  amyloid: ['Cardiac amyloidosis', 'amyloidosis', 'transthyretin amyloidosis', 'attr amyloidosis', 'attr cardiomyopathy', 'al amyloidosis', 'amyloid cardiomyopathy'],
  hfpef: ['Heart failure with preserved ejection fraction', 'hfpef'],
  hfref: ['Heart failure with reduced ejection fraction', 'hfref', 'dilated cardiomyopathy'],
  tamponade: ['Cardiac tamponade', 'tamponade', 'pericardial tamponade'],
  constriction: ['Constrictive pericarditis', 'pericardial constriction', 'constriction'],
  'rv-strain': ['Acute right ventricular strain', 'pulmonary embolism', 'acute pulmonary embolism', 'right ventricular strain', 'acute cor pulmonale'],
  rvi: ['Right ventricular infarction', 'right ventricular infarct', 'rv infarction'],
};
/* A chapter by what its name says it is of, for a bank may name it its own way; and the hearts in it. */
const CHAPTERS = [
  [/\bpericardi/, ['tamponade', 'constriction']],
  [/\bvalv/, ['as', 'lflg', 'plflg', 'ar', 'mr', 'fmr', 'amr', 'ms', 'pms', 'tr', 'ps', 'pr']],
  [/\bcardiomyopath|\bheart failure\b/, ['hcm', 'amyloid', 'hfref', 'hfpef', 'fmr']],
  [/\bpulmonary (circulation|hypertension|vascular|embol)/, ['rv-strain', 'tr', 'pr']],
];
const plain = t => String(t == null ? '' : t).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const MEANS = Object.create(null);
Object.keys(TOPICS).forEach(id => TOPICS[id].forEach(t => { MEANS[plain(t)] = id; }));
const nameOf = id => id === 'normal' ? 'Normal heart' : TOPICS[id] ? TOPICS[id][0] : '';

function forQuestion(q) {
  if (!q) return null;
  const tags = Array.isArray(q.topics) ? q.topics : typeof q.topics === 'string' ? q.topics.split(/[,;|]/) : [];
  const hearts = tags.map(t => MEANS[plain(t)]).filter((id, i, a) => id && a.indexOf(id) === i).slice(0, 2);
  if (hearts.length) return { hearts, names: hearts.map(nameOf), chapter: '' };
  /* Tagged, and with no heart among its tags: the question says it is about something else. */
  if (tags.some(t => plain(t))) return null;
  const ch = plain(q.ch), of = CHAPTERS.filter(c => c[0].test(ch))[0];
  return of ? { hearts: of[1].slice(), names: of[1].map(nameOf), chapter: String(q.ch) } : null;
}

root.EchoStudy = { HEARTS, TOPICS, due, count, named, forQuestion, nameOf };

})(typeof window !== 'undefined' ? window : module.exports);
