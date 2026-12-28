/* ═════════════════════════════════════════════
   progress.js — the progress record: what S starts as, how it is read, written and taken from another window
   (docs/ARCHITECTURE.md, "The state itself (E1 part 6)"; roadmap E1).

   These were the page's own: the initializer of S, load(), save(), saveJSON() and adoptProgress(), with the
   record's key, its schema version, the fields it knows and the note for a record from a newer copy. They are here
   as functions of what they are handed, held by tests/verify-progress-pure.js:

     KEY, SCHEMA_VERSION, SCHEMA_KEYS, NEWER_NOTE   the record's name, shape and the note shown for a newer one
     state(boot)              S as a launch builds it from the record load() read
     load(env)                the record read at launch: the strangers kept, the version noted, a newer one said
     save(S, env)             the whole record written at once, unless the page is restoring or about to reload
     write(k, v, env)         any store written (saveJSON): said when it fails, seen only when it lands; the Apex
                              settings without the keys kept for this session (src/core/aikeys.js)
     adopt(S, text, env)      another window's record taken, by the rules a restore follows

   THE PAGE KEEPS ITS NAMES AND ITS STATE. S is still the page's `const S`, the same object every ENV's
   state:()=>S hands out; save, load, saveJSON and adoptProgress are one line each there. FOREIGN,
   loadedSchemaVersion, newerNoted and reloadingForRestore stay page variables, lent through PROGRESS_ENV by
   getter and setter, and SEEN stays the page's (it holds the notes record too). So this file keeps no state of
   its own, and its suite holds it on a stub storage.

   THE RULES, because each is a way a fellow's progress has been, or could be, lost:

     1. save() writes nothing while the page is restoring a backup, restoring the mirror, or about to reload into restored progress (#600):
        env.halted() is that guard, and it is save's first statement, before anything is built.
     2. save() is one synchronous setItem of the whole record, made before it returns. A write that waited could
        be lost with a page the iPad kills.
     3. Fields a newer copy wrote are carried through every save, and the version written is the greater of this
        build's and the one read while there are any (an older build must not eat a newer one's data).
     4. A record from another window is taken only as a restore would take it (ProgressData.fromBackup), and S is
        not touched when it is refused.
     5. Every name of the page is reached through env when it is called, never kept: the page swaps some of them
        (verify-windows swaps toast, verify-backup swaps adoptProgress) and they must reach the swap.

   It calls ProgressData, WeakList, MockExam and FlagSet, which the page loads before it, through `root` when it
   is asked, as progressdata.js does. No DOM. Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const KEY='accsap12.v2';

/* Shape of the object under KEY; the fields this build writes; and the fields
   a NEWER build wrote that this one must carry through untouched rather than
   drop. Two copies at different versions (an iPad and a laptop) is the normal
   case, and an older build that saved only the fields it knew would delete a
   newer one's silently and for good. Refusing to load is not the answer either:
   that shows an empty progress screen. So save() carries the strangers through.
   SCHEMA_VERSION is the blob's shape, bumped when a stored field is added,
   removed or changes meaning; it is not a card's `sv` (src/core/fsrs.js), which
   names the scheduler that wrote a schedule. SCHEMA_KEYS is a fixed list, not
   derived, because "everything else" means nothing without a fixed "everything
   this build knows". */
const SCHEMA_VERSION=1;
const SCHEMA_KEYS=['schemaVersion','chStats','missed','theme','homeLayout',
  'sessionCorrect','sessionTotal','srs','reviewStreak','lastReviewDay','daily',
  'practice','sinceBackup','lastBackup','resume','focusMode','examDate','exams','flagged','missedRight','hearts'];
const NEWER_NOTE='This copy of Systole is older than the data saved on this device. Nothing has been lost — update this copy to see everything.';

function state(boot){
  return {screen:'home',chapter:null,questions:[],qIdx:0,selected:null,answered:false,answers:{},
  /* {key: {ids,i,answers,correct,total,ts}} — one record per practice deck.
     See resumeKey() for what a key is and why due/missed have none. */
  resume:boot.resume||{}, resumed:false,
  sessionCorrect:boot.sessionCorrect||0,sessionTotal:boot.sessionTotal||0,
  quizCorrect:0,quizTotal:0,
  chStats:boot.chStats||{},missed:new Set(boot.missed||[]),
  /* {id: 'YYYY-MM-DD'}: the day a question still on the missed list was first right since its miss (src/core/weaklist.js). */
  missedRight:root.WeakList.cleanRight(boot.missedRight,boot.missed),
  /* Echo Studio's hearts named wrongly, a card to each (src/core/echostudy.js). */
  hearts:boot.hearts||{},
  srs:boot.srs||{},reviewStreak:boot.reviewStreak||0,lastReviewDay:boot.lastReviewDay||null,
  daily:boot.daily||{},practice:boot.practice||{},
  sinceBackup:boot.sinceBackup||0,lastBackup:boot.lastBackup||null,
  mode:'all',zoomed:-1,theme:boot.theme||'auto',homeLayout:boot.homeLayout||'signal',
  focusMode:!!boot.focusMode,
  examDate:root.ProgressData.examDay(boot.examDate)?boot.examDate:null,
  /* What is kept of each finished mock block, newest last (src/core/mockexam.js). */
  mocks:root.MockExam.cleanHistory(boot.exams),
  /* Question ids flagged to come back to, oldest flag first (src/core/flagset.js). Reset leaves them: they are
     the fellow's own marks, as the ink and the sticky notes are, not a score. */
  flagged:new Set(root.FlagSet.clean(boot.flagged))};
}

function save(S,env){if(env.halted())return;try{const text=JSON.stringify(Object.assign({},env.foreign,{
  schemaVersion:Object.keys(env.foreign).length?Math.max(SCHEMA_VERSION,env.version):SCHEMA_VERSION,
  chStats:S.chStats,missed:[...S.missed],missedRight:S.missedRight,theme:S.theme,homeLayout:S.homeLayout,
  sessionCorrect:S.sessionCorrect,sessionTotal:S.sessionTotal,
  srs:S.srs,hearts:S.hearts||{},reviewStreak:S.reviewStreak,lastReviewDay:S.lastReviewDay,daily:S.daily,
  practice:S.practice,sinceBackup:S.sinceBackup,lastBackup:S.lastBackup,
  resume:S.resume,focusMode:!!S.focusMode,examDate:S.examDate||null,exams:S.mocks,flagged:[...S.flagged]}));
  env.storage().setItem(KEY,text); env.seen()[KEY]=text;return true;}
  /* This holds the statistics and all 639 FSRS cards. It had a bare catch, so
     the one store whose loss you would most want to hear about was the only
     one that died without a word. */
  catch(_){ env.warn(); return false; }}

function load(env){try{
  const text=env.storage().getItem(KEY); env.seen()[KEY]=text;
  const raw=JSON.parse(text)||{};
  /* No schemaVersion means a store written before this step — every store in
     the wild today, and its shape is exactly version 1. Left unstamped until
     the next save rather than backfilled. */
  env.foreign={}; for(const k in raw) if(SCHEMA_KEYS.indexOf(k)===-1) env.foreign[k]=raw[k];
  env.version=Number.isFinite(+raw.schemaVersion)?Math.max(SCHEMA_VERSION,+raw.schemaVersion):SCHEMA_VERSION;
  /* Deferred past the splash, which is still up at boot. */
  if(+raw.schemaVersion>SCHEMA_VERSION)
    env.later(()=>env.toast(NEWER_NOTE),4200);
  /* Restore and another window both refuse an entry a restore would refuse.
     Launch used to copy the stored maps straight into S, so one bad card
     could sit in the scheduler. Drop those entries here; the strangers and
     the version above are still read from the record as it was stored. */
  return root.ProgressData.usable(raw);
}catch(_){env.foreign={};env.version=SCHEMA_VERSION;return{};}}

function write(k,v,env){
  /* The Apex settings go out with every key not remembered taken off and kept for this session (src/core/aikeys.js, roadmap
     T05). Without AiKeys in the page, nothing is written rather than a key written in full. NEITHER STORE LOSES A WORKING
     KEY TO A REFUSED WRITE (#748's review, both directions): the session store first takes the keys to keep for the
     session without dropping what it held (stageSession), and if it refuses, nothing is written, so the device still
     has a key that Remember unticked was moving; then the device copy; and only once that has landed is the session
     copy pruned (keepSession), so a Remember the device refuses leaves the session's key. A refusal anywhere makes the
     write false, so Settings and Connect do not call a key kept or removed that is not. */
  let ai=null;
  if(k==='accsap12.ai'&&v&&typeof v==='object'){
    if(!root.AiKeys){ env.warn(); return false; }
    if(!root.AiKeys.stageSession(v,root.AiKeys.session())){ env.warn(); return false; }
    ai=v; v=root.AiKeys.forStorage(v);
  }
  let saved;
  try{ saved=env.store().set(k,v); }catch(_){ saved=false; }
  const kept=!(saved&&ai)||root.AiKeys.keepSession(ai,root.AiKeys.session());
  if(!saved) env.warn();
  /* Only the bytes this save wrote are seen. Another window may have replaced them before a read-back. */
  else{
    if(k in env.seen()){ try{ env.seen()[k]=JSON.stringify(v); }catch(_){} }
    if(k==='accsap12.v2'&&v&&typeof v==='object')
      env.version=Number.isFinite(+v.schemaVersion)?Math.max(SCHEMA_VERSION,+v.schemaVersion):SCHEMA_VERSION;
  }
  return saved&&kept;
}

function adopt(S,text,env){
  let raw; try{ raw=JSON.parse(text); }catch(_){ return false; }
  if(!root.ProgressData.record(raw)) return false;
  let p; try{ p=root.ProgressData.fromBackup(raw); }catch(_){ return false; }               // what a restore would refuse is not taken
  if(+raw.schemaVersion>SCHEMA_VERSION&&!env.noted){ env.noted=true; env.toast(NEWER_NOTE); }   // as load() says it of a record read at launch
  delete p.resumed;                                                               // whether this window has resumed a deck is its own
  delete p.focusMode;                                                             // and so is its focus mode: the chrome of this window is not set by another
  const themeWas=S.theme;
  Object.assign(S,p);
  env.foreign={}; for(const k in raw) if(SCHEMA_KEYS.indexOf(k)===-1) env.foreign[k]=raw[k];
  env.version=Number.isFinite(+raw.schemaVersion)?Math.max(SCHEMA_VERSION,+raw.schemaVersion):SCHEMA_VERSION;
  if(S.theme!==themeWas){ env.applyTheme(); try{ env.themeRenderers(); }catch(_){} }
  return true;
}

/* readSeen(k, d, env) and warn(env) were the page's loadSeen() and warnStorage() (E1, part 7c's next, 7e): a whole record
   another window may write, read at launch with its text kept in env.seen(); and the one toast that storage has failed,
   said once, with env.warned the page's storageWarned (browser suites reset it from inside the page). */
function readSeen(k,d,env){
  let text=null; try{ text=env.storage().getItem(k); }catch(_){}
  env.seen()[k]=text;
  let v; try{ v=text==null?undefined:JSON.parse(text); }catch(_){}
  return v==null?d:v;
}

function warn(env){
  if(env.warned)return; env.warned=true;
  env.toast('Device storage is full or unavailable — use Export to save your annotations.');
}

root.Progress = { KEY, SCHEMA_VERSION, SCHEMA_KEYS, NEWER_NOTE, state, load, save, write, adopt, readSeen, warn };

})(typeof window !== 'undefined' ? window : this);
