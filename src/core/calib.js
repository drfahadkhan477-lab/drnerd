/* ═══════════════════════════════════════════════════════════════════════════
   calib.js — what the review log says beyond right-or-wrong.

   Three readings over the same rows logReview() already writes:

     · CALIBRATION — accuracy inside each confidence band. The number worth
       having is not "how accurate are you" but "how often were you certain
       and wrong", because that is the gap you cannot feel from the inside.
     · SPEED — median time for correct against incorrect answers. A signal,
       never a score: fast-and-right is mastery, slow-and-right is retrieval
       that is still fragile, and both are worth knowing. Not a leaderboard.
     · ERROR MIX — the distribution of miss reasons, so "you are not short of
       knowledge, you are misreading stems" can be seen rather than guessed.

   And two that make calibration something to practise (docs/ROADMAP.md, S5): the questions answered
   Certain and wrong and not since answered right, and a Brier score a week.

   And the time a row records (ms), which SPEED reads: answerMs(shownAt, now), the milliseconds since the
   question was shown, or null when it was never marked shown, when the clock has moved backwards, or past
   ANSWER_MS_CEILING. It was app/systole.html's answerMs() (docs/ROADMAP.md, E1); the page hands it the
   moment it marked and the clock's.

   EVERY READING DEGRADES HONESTLY. Rows written before these fields existed
   carry nulls, and so do answers where the learner skipped the prompt — which
   is the common path by design. A band with too few samples reports that it
   has too few samples. Drawing a confident percentage over four answers would
   be worse than drawing nothing, because it would be believed.

   Pure arithmetic over an array. No DOM, so it is testable in bare Node —
   which is what lets CI check it without the licensed export.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (root) {
'use strict';

/* Below this a band says so instead of quoting a percentage. Twelve is not a
   statistical threshold, it is a readability one: enough that one lucky guess
   does not move the number by eight points. */
const MIN_SAMPLES = 12;

/* p is the chance of being right that each band is taken to state, which is what the Brier score below
   compares each answer with. The fellow is never asked for a number, so these are this file's reading of
   the four words, not theirs: Certain is 0.95 rather than 1, so that one Certain-and-wrong answer costs
   0.9025 and not the whole of the scale. Change them here and nowhere else. */
const BANDS = [
  { id: 0, label: 'Guess',       p: 0.25 },
  { id: 1, label: 'Unsure',      p: 0.5 },
  { id: 2, label: 'Fairly sure', p: 0.75 },
  { id: 3, label: 'Certain',     p: 0.95 },
];

const REASONS = [
  { id: 'gap',     label: "Didn't know it" },
  { id: 'misread', label: 'Misread the stem' },
  { id: 'mixed',   label: 'Confused two things' },
  { id: 'slip',    label: 'Knew it, picked wrong' },
  { id: 'guess',   label: 'Guessed' },
];

const answered = log => (log || []).filter(r => r && (r.m === 'practice' || r.m === 'review-answer'));
/* A miss in a mock block is a miss to understand like any other, and the review that follows it offers the reasons, so
   its reason counts in the error mix. Its confidence was never asked and its time is not a practice answer's (a block's
   question can be left and come back to), so calibration and speed still leave exam answers out. */
const missed = log => (log || []).filter(r => r && (r.m === 'practice' || r.m === 'review-answer' || r.m === 'exam') && !r.ok);

function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/* Accuracy per confidence band, plus the one headline figure. */
function calibration(log) {
  const rows = answered(log).filter(r => r.cf != null);
  const bands = BANDS.map(b => {
    const inBand = rows.filter(r => r.cf === b.id);
    const correct = inBand.filter(r => r.ok).length;
    return {
      ...b,
      n: inBand.length,
      accuracy: inBand.length >= MIN_SAMPLES ? correct / inBand.length : null,
      sparse: inBand.length < MIN_SAMPLES,
    };
  });
  const certain = bands[3];
  return {
    bands,
    rated: rows.length,
    /* The number this whole feature exists to produce. Null, not zero, when
       there is not enough to say — zero would read as "never wrong". */
    certainButWrong: certain.accuracy == null ? null : 1 - certain.accuracy,
    enough: rows.length >= MIN_SAMPLES,
  };
}

/* Long enough for a hard vignette with a figure, short enough that a walk
   away from the iPad is not recorded as thinking. What is recorded, not what is
   quoted: Apex quotes up to half an hour (apexsignals.js, MAX_ANSWER_MS). */
const ANSWER_MS_CEILING = 5 * 60 * 1000;
function answerMs(shownAt, now) {
  if (!shownAt) return null;
  const d = now - shownAt;
  return (d >= 0 && d <= ANSWER_MS_CEILING) ? d : null;
}

/* Median time correct vs incorrect. Rows with a null ms — skipped, or written
   before the field existed, or answered after a walk away — are absent, not
   zero. A zero would drag the median toward instant. */
function speed(log) {
  const rows = answered(log).filter(r => typeof r.ms === 'number');
  const right = rows.filter(r => r.ok).map(r => r.ms);
  const wrong = rows.filter(r => !r.ok).map(r => r.ms);
  return {
    n: rows.length,
    correctMs: median(right),
    wrongMs: median(wrong),
    enough: rows.length >= MIN_SAMPLES,
    /* Right, but slower than the typical wrong answer: the concept is there
       and the retrieval is not yet. Worth surfacing precisely because the
       score alone calls it mastery. */
    fragile: (right.length >= MIN_SAMPLES && wrong.length >= MIN_SAMPLES &&
              median(right) > median(wrong)),
  };
}

function reasons(log) {
  const rows = missed(log);
  const tagged = rows.filter(r => r.why);
  const counts = REASONS.map(x => ({
    ...x,
    n: tagged.filter(r => r.why === x.id).length,
  }));
  const total = tagged.length;
  return {
    counts: counts.map(c => ({ ...c, share: total ? c.n / total : null })),
    tagged: total,
    /* Of the tagged, how many carry a reason the app suggested from the answer and the reader has not chosen
       (src/core/weaklist.js): counted with the rest, and said apart wherever the mix is read out. */
    suggested: tagged.filter(r => r.wa === 1).length,
    misses: rows.length,
    enough: total >= MIN_SAMPLES,
    top: total >= MIN_SAMPLES
      ? counts.slice().sort((a, b) => b.n - a.n)[0]
      : null,
  };
}

/* THE CERTAIN-AND-WRONG QUEUE (docs/ROADMAP.md, S5). A question joins it when it is answered wrong with
   "Certain", and leaves it the next time it is answered right, however sure. A wrong answer at a lower band
   leaves it where it is: the belief that was wrong has not been shown to be put right. Mock-block answers
   count as answers here (their right is a right), though a block never asks how sure, so a block never adds
   one. The log is read in the order it was written, which is the order the answers were given. The newest
   Certain-and-wrong comes first. */
function certainWrong(log) {
  const open = new Map();
  (log || []).forEach((r, i) => {
    if (!r || typeof r.q !== 'string' || !(r.m === 'practice' || r.m === 'review-answer' || r.m === 'exam')) return;
    if (r.ok) open.delete(r.q);
    else if (r.cf === 3 && r.m !== 'exam') { open.delete(r.q); open.set(r.q, i); }
  });
  return [...open.keys()].reverse();
}

/* The Monday that starts a moment's week, as YYYY-MM-DD on the reader's own calendar. It steps by setDate,
   never by a day's milliseconds, because a local day is not always twenty-four hours (AGENTS.md). */
function weekOf(t) {
  const d = new Date(t);
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const p2 = n => (n < 10 ? '0' : '') + n;
  return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
}

/* A BRIER SCORE A WEEK, over the answers rated with a band: the mean of (p - right)², where p is the band's
   stated chance and right is 1 or 0. Lower is better; 0 is a fellow who was certain of every right answer
   and said Guess of every wrong one, which these bands cannot quite reach. A week with fewer than
   MIN_SAMPLES rated answers is listed with a null score, not left out, so a gap reads as a gap. The trend
   has something to say (enough) once two weeks each have MIN_SAMPLES; before that it says nothing. The last
   `weeks` weeks that had any rated answer are kept, oldest first. */
function brierTrend(log, weeks) {
  const keep = weeks > 0 ? weeks : 8;
  const by = new Map();
  answered(log).forEach(r => {
    if (!Number.isInteger(r.cf) || !BANDS[r.cf] || typeof r.t !== 'number' || !isFinite(r.t)) return;
    const w = weekOf(r.t), d = BANDS[r.cf].p - (r.ok ? 1 : 0);
    const b = by.get(w) || { week: w, n: 0, sum: 0 };
    b.n++; b.sum += d * d;
    by.set(w, b);
  });
  const all = [...by.values()].sort((a, b) => (a.week < b.week ? -1 : a.week > b.week ? 1 : 0)).slice(-keep)
    .map(b => ({ week: b.week, n: b.n, brier: b.n >= MIN_SAMPLES ? b.sum / b.n : null }));
  return { weeks: all, enough: all.filter(w => w.brier != null).length >= 2 };
}

/* The questions behind certainWrong(log), found in the bank by id; one the bank no longer has, or has quarantined (bad),
   is left out. It was the page's certainWrongQs(), one line now handing over LOG and QBYID. */
function certainWrongQs(log, byId) { return certainWrong(log).map(id => byId[id]).filter(q => q && !q.bad); }

root.Calib = { calibration, speed, reasons, certainWrong, certainWrongQs, brierTrend, weekOf, median, answerMs, BANDS, REASONS, MIN_SAMPLES, ANSWER_MS_CEILING };

})(typeof window !== 'undefined' ? window : this);
