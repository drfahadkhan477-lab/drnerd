/* ═════════════════════════════════════════════
   progressdata.js — what a saved progress record may hold, read before it is taken (docs/ROADMAP.md, E1).

   A backup restored, a record another window wrote, and every export go through these rules, which were
   seven names in app/systole.html. They read nothing of the page's, so they are here as functions of what
   they are given, held by tests/verify-progressdata-pure.js:

     ENTRY                       per statistics map (daily, chStats, practice, srs, hearts, resume): the fields that
                                 must be counts, the counts that must be there, and a rule over the entry
     record(v)                   v is a plain object: not null, not an array
     day(s)                      s is a real calendar day written 'YYYY-MM-DD' (FSRS's own reading of it)
     examDay(v)                  the same question for an exam date, read by the calendar
     entryOk(map, entry, key)    one entry of one map passes ENTRY's row for it
     usable(raw)                 a copy of raw with each failing entry left out of each map, the exam history
                                 kept to valid entries and the flags cleaned: what an export writes
     fromBackup(raw)             the state a restore takes: refused with an Error, before anything is stored,
                                 where any entry, count, string or list is not what the app writes
                                 (missedRight, the day each missed question was first right since its miss,
                                 is a map of real days; a day for a question no longer missed is left out)

   THE RULES, because each is a way a bad record outlives the restore that let it in:

     1. A whole file is refused for one bad entry. One null day once passed the import, was saved, and
        crashed Progress on every later launch.
     2. More correct than answered is a record the app never wrote, and is refused; so is a day that is not
        on the calendar, and a resume index past the end of its deck.
     3. An absent field is left to the reader's own default, as it always was.
     4. A backup made before flags existed does not empty the flags made since: an absent list says nothing,
        a list, even an empty one, replaces them.
     5. Validation, export and restore leave their inputs alone.

   It calls FSRS, MockExam and FlagSet, which the page loads before it, through `root` when it is asked, so a
   suite can load them beside it. The page keeps the old names (statRecord, statEntryOk, usableStats,
   progressFromBackup, validExamDate) as one line each.

   No DOM, clock or storage. The S9 writers update the daily record they are given. logAnswer() alone, moved from the
   page in E1 part 7l with bumpStreak(), logRated() and logStudyCompletion(), sets a timer: the backup reminder, told
   through env.toast.
   Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const record=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
/* A calendar day as the app writes one (FSRS.localDateToISO): a daily key, an srs due or last. One that does not
   read back as itself is a day the scheduler and Progress cannot place. */
const day=s=>{ if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d=root.FSRS.isoToLocalDate(s); return !!d&&root.FSRS.localDateToISO(d)===s; };

function reviewQueueOk(value){
  if(!record(value)) return false;
  const {due,done,pending}=value;
  return Number.isSafeInteger(due)&&Number.isSafeInteger(done)&&done>=0&&due>=done
    &&(pending===undefined||(Array.isArray(pending)&&pending.length===due-done
      &&pending.every(id=>typeof id==='string'&&id.length>0)&&new Set(pending).size===pending.length));
}
function reviewQueuesOk(queues){
  return queues==null||(record(queues)&&Object.entries(queues).every(([bank,queue])=>/^[a-z0-9][a-z0-9-]{0,39}$/.test(bank)&&reviewQueueOk(queue)));
}
/* Keep card IDs only while they can earn same-day credit. Older snapshots
   retain their original due and completed totals. */
function captureReviewQueue(daily,today,bank,getDue){
  const current=daily[today]||(daily[today]={a:0,c:0});
  if(!current.reviewQueues){
    for(const [date,data] of Object.entries(daily)){
      if(date>=today) continue;
      for(const queue of Object.values(data?.reviewQueues||{})) if(record(queue)) delete queue.pending;
    }
    current.reviewQueues={};
  }
  const queues=current.reviewQueues;
  if(Object.prototype.hasOwnProperty.call(queues,bank)) return {queue:queues[bank],created:false};
  const pending=getDue().map(q=>q.id);
  const queue=queues[bank]={due:pending.length,done:0,pending};
  return {queue,created:true};
}
function creditDueReview(queue,id){
  if(!Array.isArray(queue?.pending)) return;
  const index=queue.pending.indexOf(id);
  if(index<0) return;
  queue.pending.splice(index,1);
  queue.done++;
}

/* What one entry of each statistics map must hold. The import refuses a file
   with an entry that fails (fromBackup), and an export leaves such an entry
   out (usable), from this one table so the two cannot drift. The Progress
   screen and the scheduler read entries field by field (d.a in buildStats,
   S.srs[id].due in forecast7). A field is checked where the app reads it;
   one that is absent is left to the reader's own default. Per map: the
   fields that must be counts, the counts that must be there, and a rule over
   the whole entry.

   A correct answer is only ever counted as one of the answers (logAnswer,
   selectOpt), so more correct than answered is a record the app never
   wrote. Written as not-greater, not at-most: undefined<=n is false as
   well, which would refuse a missing count there and leave the need lists
   with nothing to prove. */
const ENTRY={
  daily:   [['a','c','r'],['a','c'],(v,key)=>!(v.c>v.a)&&day(key)&&reviewQueuesOk(v.reviewQueues)&&(v.sessions==null||(Number.isSafeInteger(v.sessions)&&v.sessions>=0))],
  chStats: [['correct','total'],['correct','total'],v=>!(v.correct>v.total)],  // selectOpt does st.total++, st.correct++
  practice:[['n','c','t'],['n','c'],v=>!(v.c>v.n)],                          // and pr.n++, pr.c++: a missing count is NaN
  srs:     [['reps','lapses','ivl','stability','difficulty'],['due'],v=>day(v.due)&&(v.last==null||day(v.last))],
  hearts:  [['reps','lapses','ivl','stability','difficulty','v'],['due'],v=>day(v.due)&&(v.last==null||day(v.last))],   // src/core/echostudy.js
  resume:  [['i','correct','total','ts'],[],v=>(v.ids==null||(Array.isArray(v.ids)&&v.ids.every(x=>typeof x==='string')))
    &&(v.i==null||(Number.isInteger(v.i)&&!(v.ids&&v.i>=v.ids.length)))&&(v.answers==null||record(v.answers))]};

function entryOk(k,v,key){
  const [fields,need,rule]=ENTRY[k], count=x=>x==null||(Number.isFinite(x)&&x>=0);
  return record(v)&&fields.every(f=>count(v[f]))&&need.every(f=>v[f]!=null)&&rule(v,key);
}
function usable(raw){
  if(!record(raw)) return raw;
  const out=Object.assign({},raw);
  for(const k in ENTRY) if(record(out[k]))
    out[k]=Object.fromEntries(Object.entries(out[k]).filter(([key,v])=>entryOk(k,v,key)));
  /* new Set() of anything but a list stops the launch, and the app with it. */
  if('missed' in out) out.missed=Array.isArray(out.missed)?out.missed.filter(id=>typeof id==='string'):[];
  if('exams' in out) out.exams=Array.isArray(out.exams)?out.exams.filter(root.MockExam.validEntry):[];
  if('flagged' in out) out.flagged=root.FlagSet.clean(out.flagged);
  if('held' in out) out.held=root.HeldBack.clean(out.held);
  return out;
}
/* An exam date: a real day on the calendar, written 'YYYY-MM-DD'. */
function examDay(v){
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y,m,d]=v.split('-').map(Number), t=new Date(y,m-1,d);
  return t.getFullYear()===y&&t.getMonth()===m-1&&t.getDate()===d;
}
/* A day noted for a question no longer missed (an older copy of the app took it off the list) is dropped, not refused:
   that copy carries the map through without reading it. */
function rightFor(right,missed){
  const on=new Set(Array.isArray(missed)?missed:[]), out={};
  if(record(right)) for(const id of Object.keys(right)) if(on.has(id)&&day(right[id])) out[id]=right[id];
  return out;
}
function fromBackup(raw){
  for(const k in ENTRY) if(raw[k]!=null&&!record(raw[k])) throw new Error('Invalid statistics.');
  /* Every entry too, before anything is stored: see ENTRY. */
  for(const k in ENTRY) for(const [key,v] of Object.entries(raw[k]||{})) if(!entryOk(k,v,key)) throw new Error('Invalid statistics.');
  for(const k of ['sessionCorrect','sessionTotal','reviewStreak','sinceBackup','lastBackup'])
    if(raw[k]!=null&&(!Number.isFinite(raw[k])||raw[k]<0)) throw new Error('Invalid statistics.');
  for(const k of ['theme','homeLayout','lastReviewDay','examDate']) if(raw[k]!=null&&typeof raw[k]!=='string') throw new Error('Invalid statistics.');
  if(raw.missed!=null&&(!Array.isArray(raw.missed)||raw.missed.some(x=>typeof x!=='string'))) throw new Error('Invalid missed list.');
  /* The day each question still missed was first right since its miss (src/core/weaklist.js): a map of real days. */
  if(raw.missedRight!=null&&(!record(raw.missedRight)||Object.values(raw.missedRight).some(d=>!day(d)))) throw new Error('Invalid missed list.');
  if(raw.exams!=null&&(!Array.isArray(raw.exams)||raw.exams.some(x=>!root.MockExam.validEntry(x)))) throw new Error('Invalid exam history.');
  if(!root.FlagSet.valid(raw.flagged)) throw new Error('Invalid flagged list.');
  if(!root.HeldBack.valid(raw.held)) throw new Error('Invalid held list.');
  return {resume:raw.resume||{},resumed:false,sessionCorrect:raw.sessionCorrect||0,sessionTotal:raw.sessionTotal||0,
    chStats:raw.chStats||{},missed:new Set(raw.missed||[]),missedRight:rightFor(raw.missedRight,raw.missed),srs:raw.srs||{},reviewStreak:raw.reviewStreak||0,
    lastReviewDay:raw.lastReviewDay||null,daily:raw.daily||{},practice:raw.practice||{},
    sinceBackup:raw.sinceBackup||0,lastBackup:raw.lastBackup||null,theme:raw.theme||'auto',homeLayout:raw.homeLayout||'signal',
    focusMode:!!raw.focusMode,examDate:examDay(raw.examDate)?raw.examDate:null,
    mocks:root.MockExam.cleanHistory(raw.exams),
    /* As the flags below: a backup made before hearts were scheduled leaves this device's where they are. */
    ...(raw.hearts!=null?{hearts:raw.hearts}:{}),
    /* A backup that says nothing of questions kept for the end leaves this device's kept. */
    ...('held' in raw?{held:root.HeldBack.clean(raw.held)}:{}),
    /* Absent says nothing: a backup made before flags must not empty the flags made since. A list, even an empty one, replaces them. */
    ...(raw.flagged!=null?{flagged:new Set(root.FlagSet.clean(raw.flagged))}:{})};
}

/* Moved from the page in E1, part 7l, each as it stood (undoing the renames gives back the shell's text exactly), handed
   PROGRESS_LOG_ENV: the streak of review days, and the day's record of answers (with the reminder to back up every 150),
   of ratings and of sessions finished. They write the page's S, which env lends. */
function bumpStreak(env){
  const t=env.todayISO();
  if(env.S().lastReviewDay!==t){
    env.S().reviewStreak = (env.S().lastReviewDay===env.addDays(t,-1)) ? env.S().reviewStreak+1 : 1;
    env.S().lastReviewDay=t;
  }
}

const BACKUP_DAYS=14;
function logAnswer(ok,env){
  const d=env.todayISO();
  const day=env.S().daily[d]||(env.S().daily[d]={a:0,c:0,r:0});
  day.a++; if(ok) day.c++;
  env.S().sinceBackup=(env.S().sinceBackup||0)+1;
  if(env.S().sinceBackup>0 && env.S().sinceBackup%150===0)
    setTimeout(()=>env.toast('150 answers since your last backup — Progress → Export everything.'),900);
  /* By the calendar too: 150 answers can take a slow month. Said once a day, at the day's first answer. */
  else if(day.a===1){
    const first=Object.keys(env.S().daily).sort()[0], last=env.S().lastBackup, since=last||first<d?root.FSRS.daysBetween(last?root.FSRS.localDateToISO(new Date(last)):first,d):0;
    if(since>=BACKUP_DAYS) setTimeout(()=>env.toast(last?`Your last backup was ${since} days ago — Progress → Export everything.`
      :`${since} days of study and no backup yet — Progress → Export everything.`),900);
  }
}

function logRated(env){
  const d=env.todayISO(), day=env.S().daily[d]||(env.S().daily[d]={a:0,c:0,r:0});
  // Older progress records may omit the rating count.
  day.r=(day.r||0)+1;
}

function logStudyCompletion(env){
  const d=env.todayISO(), day=env.S().daily[d]||(env.S().daily[d]={a:0,c:0});
  day.sessions=(day.sessions||0)+1;
}

root.ProgressData = { ENTRY, record, day, examDay, entryOk, usable, fromBackup, reviewQueuesOk, captureReviewQueue, creditDueReview, bumpStreak, logAnswer, logRated, logStudyCompletion };

})(typeof window !== 'undefined' ? window : this);
