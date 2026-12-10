/* ═════════════════════════════════════════════
   dailyq.js — the question of the day on the home screen.

   One question from the bank, the same one all day, answered on the card itself: the options, then which was
   right and which was chosen, how many candidates chose each where the bank says, and the ways on: the whole
   question with its commentary, and Apex. Another gives a different question for the rest of the day. The card
   carries no figure, so a question whose stem or options need one is never chosen.

     eligible(POOL)               the questions the card can carry (a short stem, short options, no figure), by id
     pick(list, day)              the day's question: the same for every reload of that day, a different one most days
     another(list, id, rand)      a different question from the list, rand() a number in [0,1)
     clean(raw)                   a stored record made safe to read, or a fresh one
     answer(rec, q, idx, day)     the record once option idx of q is chosen on day: kept for the day, and the streak
     streakNow(rec, day)          the streak as it stands on day: unbroken through yesterday or today, else 0
     prevDay(day)                 the calendar day before a 'YYYY-MM-DD' day, by the calendar (AGENTS.md)
     current(rec, list, day)      the question the card shows on day: the one chosen for the day if it is still in
                                  the list, else the day's pick
     html(q, rec, day, kit)       the card's markup; kit {e, icon, hasPeers}

   The record, under accsap12.dailyq: {day, id, picked, last, streak}. day and id are the day's question, picked the
   option chosen or null; last is the day a daily question was last answered and streak how many days in a row up
   to it. A question answered here is not logged and not scheduled: the card is a taste, and Open question puts it
   in a deck, where the answer counts. tests/verify-dailyq-pure.js holds what follows.

   The buttons name actions (docs/ROADMAP.md, E2): dailyAnswer with the option in data-opt, dailyAnother,
   dailyOpen and dailyAsk.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const MAX_STEM_CHARS = 240;
const MAX_STEM_WORDS = 40;
/* And short options: five of 72 characters, two lines each at the card's narrowest, fit its room at 1024x768 with the
   stem it allows (December 2026: the synthetic bank's stress options, 95 to 110 characters, ran 285px past it). */
const MAX_OPTION_CHARS = 72;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function eligible(POOL){
  return (POOL||[]).filter(q=>q&&!q.bad&&!q.img&&!q.imgopt&&typeof q.s==='string'&&q.s.trim()
    &&q.s.trim().replace(/\s+/g,' ').length<=MAX_STEM_CHARS&&q.s.trim().split(/\s+/).length<=MAX_STEM_WORDS
    &&Array.isArray(q.o)&&q.o.length>=2&&q.o.every(o=>o&&String(o.t||'').trim().replace(/\s+/g,' ').length<=MAX_OPTION_CHARS)&&Number.isInteger(q.ci)&&q.ci>=0&&q.ci<q.o.length)
    .sort((a,b)=>String(a.id)<String(b.id)?-1:String(a.id)>String(b.id)?1:0);
}
/* A day's number: its digits through a string hash, so neighbouring days land far apart in the list. */
function dayHash(day){ let h=2166136261; for(let i=0;i<day.length;i++){ h^=day.charCodeAt(i); h=Math.imul(h,16777619)>>>0; } return h; }
function pick(list, day){ return list.length&&DAY.test(day)?list[dayHash(day)%list.length]:null; }
function another(list, id, rand){
  const rest=list.filter(q=>q.id!==id);
  if(!rest.length) return list[0]||null;
  const r=Math.min(Math.max(Number(rand())||0,0),0.999999);
  return rest[Math.floor(r*rest.length)];
}
/* The day before, by the calendar: a local day is not always twenty-four hours, so the date is stepped, not the
   milliseconds, and written back by its own fields. */
function prevDay(day){
  const [y,m,d]=day.split('-').map(Number), t=new Date(y,m-1,d);
  t.setDate(t.getDate()-1);
  return t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');
}
function clean(raw){
  const r=raw||{};                                  // each field is checked for its own type below
  const n=v=>Number.isInteger(v)&&v>=0?v:null;
  return {day:typeof r.day==='string'&&DAY.test(r.day)?r.day:null,
    id:typeof r.id==='string'&&r.id?r.id:null,
    picked:n(r.picked),
    last:typeof r.last==='string'&&DAY.test(r.last)?r.last:null,
    streak:n(r.streak)||0,
    ...(typeof r.graceDay==='string'&&DAY.test(r.graceDay)?{graceDay:r.graceDay}:{})};
}
function weekStart(day){
  let monday=day;
  const weekday=new Date(day+'T12:00:00Z').getUTCDay();
  for(let i=0;i<(weekday+6)%7;i++)monday=prevDay(monday);
  return monday;
}
function canBridge(rec, missed){
  return rec.last===prevDay(missed)&&(!rec.graceDay||weekStart(rec.graceDay)!==weekStart(missed));
}
function streakNow(rec, day){
  const yesterday=prevDay(day);
  return rec.last===day||rec.last===yesterday||canBridge(rec,yesterday)?rec.streak:0;
}
function answer(rec, q, idx, day){
  if(!q||!Number.isInteger(idx)||idx<0||idx>=q.o.length) return rec;
  if(rec.day===day&&rec.id===q.id&&rec.picked!=null) return rec;     // answered already: the first choice stands
  const counted=rec.last===day;                                       // a second question on one day is not a second day
  const yesterday=prevDay(day), bridged=!counted&&canBridge(rec,yesterday);
  const streak=counted?rec.streak:(rec.last===yesterday||bridged?rec.streak+1:1);
  const graceDay=bridged?yesterday:rec.graceDay;
  return {day,id:q.id,picked:idx,last:day,streak,...(graceDay?{graceDay}:{})};
}
function current(rec, list, day){
  if(rec.day===day&&rec.id){ const q=list.find(x=>x.id===rec.id); if(q) return q; }
  return pick(list, day);
}

function html(q, rec, day, kit){
  const {e,icon,hasPeers}=kit;
  if(!q) return `<section class="dq-card" id="dailyQ" aria-label="Question of the day">
    <p class="dq-stem">No short questions in this bank.</p>
    <div class="dq-actions"><button type="button" class="dq-open" data-action="goStudy">Browse chapters ${icon('arrow-right','icon-sm')}</button></div>
  </section>`;
  const answered=rec.day===day&&rec.id===q.id&&rec.picked!=null, picked=answered?rec.picked:null;
  const right=answered&&picked===q.ci, peers=answered&&hasPeers(q);
  const streak=streakNow(rec, day);
  const opts=q.o.map((o,i)=>{
    let cls='dq-opt';
    if(answered){ if(i===q.ci) cls+=' ok'; else if(i===picked) cls+=' no'; }
    const pct=peers?`<span class="dq-pct">${o.p}%</span>`:'';
    return `<button class="${cls}" type="button" data-action="dailyAnswer" data-opt="${i}"${answered?' disabled':''}
      aria-pressed="${i===picked}"><span class="dq-l">${e(o.l)}</span><span class="dq-t">${e(o.t)}</span>${pct}</button>`;
  }).join('');
  const verdict=answered?`<div class="dq-verdict ${right?'ok':'no'}" role="status">${icon(right?'check-circle':'x-circle','icon-sm')}
      <span>${right?'Correct':'Not this time · the answer is '+e(q.o[q.ci].l)}${peers?` · ${q.o[q.ci].p}% of candidates chose it`:''}</span></div>`:'';
  /* No heading rows (the owner's choice, December 2026): the stem first, the card named for a screen reader by its label,
     and Another and the streak beside the card's Open button. */
  return `<section class="dq-card" id="dailyQ" aria-label="Question of the day">
    <div class="dq-body">
      <p class="dq-stem">${e(q.s)}</p>
      ${verdict}
      <div class="dq-opts" role="group" aria-label="Options">${opts}</div>
    </div>
    <div class="dq-actions">
      <button class="dq-open" type="button" data-action="dailyOpen">${answered?'Read the explanation':'Open question'} ${icon('arrow-right','icon-sm')}</button>
      ${streak?`<span class="dq-streak" title="Days answered in this streak, with one missed day allowed each calendar week">${icon('zap','icon-sm')} ${streak}<span class="sr-only">-day streak</span></span>`:''}
      <button class="dq-another" type="button" data-action="dailyAnother" title="Another question" aria-label="Another question">${icon('rotate-ccw','icon-sm')}</button>
    </div>
  </section>`;
}

/* ── the card's handlers (roadmap E1, part 7u): app/systole.html's dailyPaint(), dailyAnswer(), dailyAnother(), duoShow()
   and dailyOpen(), moved as they stood, calling answer() and another() above without the DailyQ. prefix. The page keeps
   each name as one line over DAILYQ_ENV: dailyRec and duoView by getter and setter (the record is the page's, and
   HERO_ENV reads duoView too), DAILYQ_KEY by getter, and an arrow into each page name called. These read the document
   as the page did. ── */
/* Repainted in place, as the pearl is: drawing Home again would restart the heart and the trace behind it. */
function paint(env){
  const el=document.getElementById('dailyQ'); if(!el) return;
  el.outerHTML=env.dailyHtml();
}
function choose(idx,env){
  const q=env.dailyNow(), day=env.todayISO(); if(!q) return;
  const next=answer(env.dailyRec,q,idx,day); if(next===env.dailyRec) return;
  env.dailyRec=next; env.saveJSON(env.DAILYQ_KEY,env.dailyRec); env.dailyPaint();     // the verdict is role="status", so it is heard
}
function swap(env){
  const q=env.dailyNow(), next=another(env.dailyList(),q&&q.id,Math.random); if(!next) return;
  env.dailyRec=Object.assign({},env.dailyRec,{day:env.todayISO(),id:next.id,picked:null}); env.saveJSON(env.DAILYQ_KEY,env.dailyRec); env.dailyPaint();
}
function show(v,env){
  env.duoView=v==='q'?'q':'p';
  const d=document.getElementById('homeDuo'); if(!d) return;
  d.dataset.view=env.duoView;
  d.querySelectorAll('.duo-tab').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===env.duoView)));
}
function open(env){ const q=env.dailyNow(); if(q) env.jumpTo(q.id); }

root.DailyQ = { eligible, pick, another, prevDay, clean, answer, streakNow, current, html, paint, choose, swap, show, open };

})(typeof window !== 'undefined' ? window : this);
