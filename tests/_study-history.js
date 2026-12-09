'use strict';
/*
 * A study history for the synthetic bank, written by the app itself (docs/DESIGN-PLAN.md, F1).
 *
 *   const { seedHistory } = require('./_study-history');
 *   const summary = await page.evaluate(seedHistory, { days: 42, perDay: 22, seed: 7 });
 *
 * A fresh synthetic profile reads 0% everywhere, so Brain, Progress, the due chips and the plan are only ever reviewed
 * empty. This plays a learner's past weeks through the page's own code, so every record is one the app would have
 * written: each day is a calendar day (FSRS.addDays, never 24-hour steps), each rating moves its card through
 * FSRS.update on that day as rate() does, each answer is a ReviewLog row logged before the card moves (as logReview is),
 * and a first answer makes its card from FSRS.firstRating and counts in its practice record ({n, c, t}), as
 * seedFirstCard and answer do. Then the page saves and draws again.
 *
 * The learner: chapters of different strength (the first few strong, the last weak), mostly reviews of cards falling
 * due and some new questions each day, a day off now and then, a slow answer for a hard question. Deterministic: the
 * same seed is the same history on the same day, in either engine. It writes only the reader's own study state; no bank content.
 *
 * Runs in the page (page.evaluate). Returns what it wrote, for the caller to check before trusting a screenshot.
 */
function seedHistory(opts) {
  const o = Object.assign({ days: 42, perDay: 22, newPerDay: 4, seed: 7 }, opts || {});
  let s = o.seed >>> 0 || 7;
  const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ (s + 0x6D2B79F5)) >>> 0) / 4294967296;
  const today = FSRS.todayISO();
  const qs = POOL.filter(q => !q.bad);
  const chapters = [...new Set(qs.map(q => q.ch))];
  const skill = {};
  chapters.forEach((ch, i) => { skill[ch] = 0.9 - 0.42 * i / Math.max(1, chapters.length - 1); });
  // Fisher-Yates on the seeded draw: a sort with a random comparator is shuffled by each engine's own sort, so Chromium
  // and WebKit drew different learners from one seed.
  const fresh = qs.slice();
  for (let i = fresh.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [fresh[i], fresh[j]] = [fresh[j], fresh[i]]; }
  let answered = 0, newSeen = 0, rows = 0;
  for (let d = o.days; d >= 1; d--) {
    const day = FSRS.addDays(today, -d);
    if (rnd() < 0.14) continue;                                   // a day off
    const due = qs.filter(q => S.srs[q.id] && FSRS.isDue(S.srs[q.id], day, S.examDate));
    const todays = due.slice(0, Math.round(o.perDay * 0.7));
    // A few new questions a day, after the reviews: six weeks in, most of a bank is still to come.
    for (let n = 0; n < o.newPerDay && todays.length < o.perDay && fresh.length; n++) { todays.push(fresh.pop()); newSeen++; }
    const at0 = FSRS.isoToLocalDate(day); at0.setHours(19, 0, 0, 0);
    todays.forEach((q, i) => {
      const card = S.srs[q.id] || null;
      const p = Math.min(0.97, skill[q.ch] + (card ? 0.05 * Math.min(4, card.reps || 0) : 0));
      const ok = rnd() < p;
      /* A review is rated, as rate() rates it; a first answer makes its card from whether it was right, as seedFirstCard()
         does, and only that counts in the practice record (a due review moves the card and nothing else). */
      const grade = card ? (ok ? (rnd() < 0.25 ? 4 : 3) : (rnd() < 0.3 ? 2 : 1)) : FSRS.firstRating(ok, null);
      const ms = Math.round(18000 + rnd() * 50000 + (ok ? 0 : 20000));
      const row = ReviewLog.row(q, grade, ok, card ? 'review' : 'practice', { ms },
        { card, now: at0.getTime() + i * 75000, today: day, ms, cf: null });
      ReviewLog.append(LOG, row, LOG_CAP); rows++;
      S.srs[q.id] = FSRS.update(card, grade, day, q.id, S.examDate);
      if (!card) { const pr = S.practice[q.id] || (S.practice[q.id] = { n: 0, c: 0, t: 0 }); pr.n++; if (ok) pr.c++; pr.t = row.t; }
      answered++;
    });
  }
  saveJSON(LOG_KEY, LOG);
  save();
  render();
  const cards = Object.keys(S.srs).length;
  return { answered, newSeen, rows, cards, due: qs.filter(q => FSRS.isDue(S.srs[q.id], today, S.examDate)).length, today };
}

module.exports = { seedHistory };
