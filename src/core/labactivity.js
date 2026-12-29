/* ═════════════════════════════════════════════
   labactivity.js — what was last done in the Labs, for the foot of the Labs page (design review, December 2026).

     recent(S, today, storage) → the three latest, from the page's state and the device's storage, storage() asked for here
                                 because a private window can refuse it; it writes nothing
     list({ lab, mocks, hearts, today, n }) → up to n of [{ go, what, did, day, when }], newest day first

       lab      the Practice Lab's own record as it is stored (src/lab/progress.js, systole-lab-v1): text, or null. It is
                read here and not through LabProgress, which the split build loads only when that Lab is opened
       mocks    the mock blocks handed in, oldest first ({ ts, n, correct, ch }, src/core/mockexam.js)
       hearts   Echo Studio's hearts by id, each { last } (src/core/echostudy.js)
       today    the reader's day, 'YYYY-MM-DD'
       go       the action that goes there; what, did and when the words: "Practice Lab", "9 of 12 right", "yesterday"

   WHAT IT SAYS, each from a record the app already keeps; nothing is stored for it:
     1. The Practice Lab: a line for each day it was used, how many were right of how many asked.
     2. A mock block: a line each, how many right of how many, and its chapter when it had one.
     3. Echo Studio: one line, for the day a heart was last asked, how many had that day as their last. An earlier day is
        not said: a heart asked again since is no longer counted there. Only hearts once named wrongly are on record.
     4. The Rhythm Lab has no line. It is a thing to look at, and keeps no record of being looked at.
     5. A day after today, from a device whose clock was wrong, is left out, as is anything not whole.

   list is pure: no DOM, no clock, no storage. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';
const FSRS = root.FSRS || (typeof require === 'function' ? require('./fsrs.js').FSRS : null);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function when(day, today) {
  const n = FSRS.daysBetween(day, today), d = FSRS.isoToLocalDate(day);
  if (n < 7) return n === 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago';
  return d.getDate() + ' ' + MONTHS[d.getMonth()] + (day.slice(0, 4) === today.slice(0, 4) ? '' : ' ' + d.getFullYear());
}
const whole = (c, n) => Number.isInteger(n) && Number.isInteger(c) && n > 0 && c >= 0 && c <= n;

function list(o) {
  const out = [], add = (go, what, did, day) => { if (FSRS.isoToLocalDate(day) && day <= o.today) out.push({ go, what, did, day, when: when(day, o.today) }); };
  (o.mocks || []).slice(-o.n).reverse().forEach(m => {
    if (m && m.ts > 0 && whole(m.correct, m.n)) add('goSessions', 'Mock block', m.correct + ' of ' + m.n + ' right' + (m.ch ? ' · ' + m.ch : ''), FSRS.localDateToISO(new Date(m.ts)));
  });
  let days = {};
  try { days = (JSON.parse(o.lab || '{}') || {}).days || {}; } catch (_) { /* not ours, or cut short: nothing to say */ }
  Object.keys(days).forEach(d => { const x = days[d]; if (x && whole(x.c, x.n)) add('goPractice', 'Practice Lab', x.c + ' of ' + x.n + ' right', d); });
  const last = Object.keys(o.hearts || {}).map(id => o.hearts[id] && o.hearts[id].last).filter(d => FSRS.isoToLocalDate(d) && d <= o.today).sort();
  if (last.length) { const d = last[last.length - 1], n = last.filter(x => x === d).length; add('goEcho', 'Echo Studio', n + ' heart' + (n === 1 ? '' : 's') + ' reviewed', d); }
  /* Newest day first; within a day, in the order written above. A sort keeps equal rows in order only from Safari 14 on. */
  return out.map((r, i) => [r, i]).sort((a, b) => (a[0].day < b[0].day ? 1 : a[0].day > b[0].day ? -1 : a[1] - b[1])).slice(0, o.n).map(x => x[0]);
}

function recent(S, today, storage) {
  let lab = null;
  try { lab = storage().getItem('systole-lab-v1'); } catch (_) { /* refused: the other labs still have their lines */ }
  return list({ lab, mocks: S.mocks, hearts: S.hearts, today, n: 3 });
}

root.LabActivity = { list, recent };
})(typeof window !== 'undefined' ? window : this);
