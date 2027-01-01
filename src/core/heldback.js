/* ═════════════════════════════════════════════
   heldback.js — questions kept unseen until the last month before the exam (issue #973).

   Every session draws on the whole bank, so once it has all been met nothing in it is new, and nothing in it can say how
   a new question would go. Some questions never answered are set aside once, spread over the chapters, left out of
   everything that deals, and sat together near the end.

   The record, saved with the rest of the progress as S.held:  { ids, on, opened }
     ids      the questions set aside, in no order that means anything
     on       the day they were
     opened   the day they were first sat; from then on they are questions like any other, and the record stays, to say
              how they went

     clean(raw)                       the record if it is one this app writes, else null
     valid(raw)                       whether a backup may hold it: absent, or one clean() takes whole
     holding(rec)                     whether any are out of the deal now
     watch(S, pool, bank, stale)      S.held kept by an accessor: whenever it changes, however it does (a button, a restore, a
                                      reset, another window's record), pool, the page's POOL, is made the bank without the
                                      questions held, in place and in the bank's order, and stale() drops the search's index
     choose({ pool, seen, avoid, rnd }) which to set aside: up to SIZE of those never answered and a third of them at most,
                                      each chapter's share as its share of the bank, never over half of what is new in it;
                                      [] when that is fewer than LEAST
     state(rec, examDate, today)      'off', 'held', 'ready' (the exam is DAYS or fewer away) or 'opened'
     opensOn(examDate)                the day they are due to be sat, or null with no date
     trim(resume, ids)                the decks put down part-way without them, each at the same question
     regrow(resume, ids, chapterOf)   the decks with them again, at the end of what is still to come
     set(env), sit(env), letIn(env)   the card's three buttons. env: S() the page's state, bank() every question,
                                      seen(id), byId(), today(), rnd(), save(), render(), toast(text), start(ids) a
                                      timed block of these questions

   ONE LIST, NOT A FILTER AT EVERY DOOR. The plan, the review's new questions, the day's question, a chapter, the mock, the
   topic runs, the look-alikes, the search and Apex all read POOL. A rule that each of them had to remember would be
   forgotten by the next one written, so the questions are taken out of the list itself. What the bank holds (TOTAL_Q, the
   chapters) was counted before. A question met another way (an old link in a note) stays in the record, and is not sat as new.

   Pure but for the three that act through env. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const SIZE = 60, LEAST = 20, DAYS = 30;
const isDay = s => typeof s === 'string' && !!root.FSRS.isoToLocalDate(s) && root.FSRS.localDateToISO(root.FSRS.isoToLocalDate(s)) === s;
const isRecord = v => !!v && typeof v === 'object' && !Array.isArray(v);

function clean(raw) {
  if (!isRecord(raw) || !Array.isArray(raw.ids) || !isDay(raw.on)) return null;
  if (raw.opened != null && !isDay(raw.opened)) return null;
  const ids = raw.ids.filter((id, i) => typeof id === 'string' && id && raw.ids.indexOf(id) === i);
  return ids.length ? { ids, on: raw.on, opened: raw.opened || null } : null;
}
function valid(raw) { if (raw == null) return true; const c = clean(raw); return !!c && c.ids.length === raw.ids.length; }
function holding(rec) { return !!rec && !rec.opened && rec.ids.length > 0; }
function watch(S, pool, bank, stale) {
  let rec = S.held || null, applied = '';
  const sync = () => {
    const now = holding(rec) ? rec.ids.join('|') : '';
    if (now === applied) return;
    const out = new Set(now ? rec.ids : []), deal = bank.filter(q => !q.bad && !out.has(q.id));
    pool.length = 0; deal.forEach(q => pool.push(q));
    applied = now; stale();
  };
  Object.defineProperty(S, 'held', { enumerable: true, configurable: true, get: () => rec, set: v => { rec = v || null; sync(); } });
  sync();
}

function shuffled(list, rnd) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.min(i, Math.floor(rnd() * (i + 1))), t = a[i]; a[i] = a[j]; a[j] = t; }
  return a;
}
function choose(o) {
  const rnd = o.rnd || Math.random, avoid = o.avoid || new Set(), by = Object.create(null);
  let all = 0, fresh = 0;
  o.pool.forEach(q => {
    if (!q || q.bad) return;
    const c = by[q.ch] || (by[q.ch] = { ch: q.ch, total: 0, fresh: [], take: 0 });
    c.total++; all++;
    if (!o.seen(q.id)) { fresh++; if (!avoid.has(q.id)) c.fresh.push(q.id); }
  });
  const want = Math.min(SIZE, Math.floor(fresh / 3)), chs = Object.keys(by).map(k => by[k]);
  if (want < LEAST) return [];
  /* One at a time, to the chapter furthest below its share: the whole shares and their remainders come out the same way, and
     a chapter with nothing left to give passes its turn on. */
  let left = want;
  while (left > 0) {
    let best = null;
    chs.forEach(c => {
      if (c.take >= Math.floor(c.fresh.length / 2)) return;
      const need = want * c.total / all - c.take;
      if (!best || need > best.need) best = { c, need };
    });
    if (!best) break;
    best.c.take++; left--;
  }
  const ids = chs.reduce((a, c) => a.concat(shuffled(c.fresh, rnd).slice(0, c.take)), []);
  return ids.length < LEAST ? [] : shuffled(ids, rnd);
}

function opensOn(examDate) { return isDay(examDate) ? root.FSRS.addDays(examDate, -DAYS) : null; }
function state(rec, examDate, today) {
  if (!rec) return 'off';
  if (rec.opened) return 'opened';
  const on = opensOn(examDate);
  return on && root.FSRS.daysBetween(on, today) >= 0 ? 'ready' : 'held';
}

const isAnswered = a => !!a && a.selected != null;
/* A deck keeps its answers by place, so a question taken out moves the places after it. */
function trim(resume, ids) {
  const out = new Set(ids);
  Object.keys(resume || {}).forEach(k => {
    const rec = resume[k]; if (!rec || !Array.isArray(rec.ids)) return;
    const keep = [], answers = {}; let at = 0;
    rec.ids.forEach((id, j) => {
      const a = (rec.answers || {})[j];
      if (out.has(id) && j !== rec.i && !isAnswered(a)) return;
      if (j === rec.i) at = keep.length;
      if (a) answers[keep.length] = a;
      keep.push(id);
    });
    if (keep.length !== rec.ids.length) resume[k] = Object.assign({}, rec, { ids: keep, answers, i: at });
  });
  return resume;
}
/* They go in before the first miss dealt again, since a deck is its questions and then its retries (src/core/resume.js).
   One already among its retries has no place for them, and is dealt afresh when it is next opened. */
function regrow(resume, ids, chapterOf) {
  Object.keys(resume || {}).forEach(k => {
    const rec = resume[k]; if (!rec || !Array.isArray(rec.ids) || k.indexOf('all|') !== 0) return;
    const ch = k.slice(4), add = ids.filter(id => rec.ids.indexOf(id) < 0 && chapterOf(id) != null && (ch === '*' || chapterOf(id) === ch));
    let cut = rec.ids.findIndex((id, j) => rec.ids.indexOf(id) < j); if (cut < 0) cut = rec.ids.length;
    if (!add.length || rec.i >= cut) return;
    const answers = {};
    Object.keys(rec.answers || {}).forEach(j => { answers[+j < cut ? +j : +j + add.length] = rec.answers[j]; });
    resume[k] = Object.assign({}, rec, { ids: rec.ids.slice(0, cut).concat(add, rec.ids.slice(cut)), answers });
  });
  return resume;
}

/* What is on a screen, or in an open block, has been met. */
function met(S) {
  const a = new Set((S.mock && S.mock.ids) || []);
  Object.keys(S.resume || {}).forEach(k => { const r = S.resume[k]; if (r && Array.isArray(r.ids) && r.ids[r.i]) a.add(r.ids[r.i]); });
  return a;
}
const chapters = env => id => { const q = env.byId()[id]; return q ? q.ch : null; };
function set(env) {
  const S = env.S(); if (S.held) return;
  const ids = choose({ pool: env.bank(), seen: id => env.seen(id), avoid: met(S), rnd: env.rnd });
  if (!ids.length) { env.toast('There are too few new questions left to set any aside.'); return; }
  S.held = { ids, on: env.today(), opened: null };
  trim(S.resume, ids);
  env.save(); env.render(); env.toast(`${ids.length} questions set aside. You won’t meet them before then.`);
}
function sit(env) {
  const S = env.S(); if (!holding(S.held)) return;
  if (S.mock) { env.toast('You have a mock block open. Hand it in or discard it first.'); return; }
  const ids = S.held.ids.filter(id => env.byId()[id] && !env.byId()[id].bad && !env.seen(id));
  if (!ids.length) { env.toast('You have met all of these already.'); return; }
  if (state(S.held, S.examDate, env.today()) !== 'ready' && !confirm('Sit them now? They can only be new to you once.')) return;
  S.held = Object.assign({}, S.held, { opened: env.today() });
  regrow(S.resume, S.held.ids, chapters(env));
  env.save(); env.start(ids);
}
function letIn(env) {
  const S = env.S(); if (!holding(S.held)) return;
  if (!confirm('Put these questions back with the others? A new set can be chosen from what you have not met by then.')) return;
  regrow(S.resume, S.held.ids, chapters(env));
  S.held = null;
  env.save(); env.render();
}

root.HeldBack = { SIZE, LEAST, DAYS, clean, valid, holding, watch, choose, state, opensOn, trim, regrow, set, sit, letIn };
})(typeof window !== 'undefined' ? window : this);
