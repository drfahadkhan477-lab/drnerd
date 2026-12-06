'use strict';
const {FSRS}=require('../src/core/fsrs.js');
const {key,valid,rate,scheduleOf}=require('../src/core/notereviews.js');
const fs=require('fs');
const path=require('path');
const {blankComments}=require('./_source.js');
let pass=0,fail=0;
function ok(label,value,detail=''){
  if(value) pass++; else fail++;
  console.log(`  ${value?'PASS':'FAIL'}  ${label}${detail?'  → '+detail:''}`);
}
const said=f=>{ try{ return JSON.stringify(f()); }catch(e){ return 'THREW '+e.message; } };
const today='2026-03-08';
const id=key('The limit is 5 mV.','5 mV');
const scheduled=rate({},id,3,today,FSRS);
ok('accepts older notes without a schedule',valid(undefined,FSRS));
ok('keeps a newly rated schedule valid through JSON round-trip',
  valid(JSON.parse(JSON.stringify(scheduled)),FSRS)&&scheduled[id].last===today&&scheduled[id].due>today);
ok('refuses an impossible review date',!valid({[id]:{...scheduled[id],due:'2026-04-31'}},FSRS));
ok('refuses a card key with no answer in its source',!valid({['["The first trial","4 mV"]']:scheduled[id]},FSRS));
ok('ignores repeat ratings before the local due day',rate(scheduled,id,3,today,FSRS)===null);
ok('a review on the due day advances history and leaves the earlier state alone',
  rate(scheduled,id,3,scheduled[id].due,FSRS)[id].reps===2&&scheduled[id].reps===1);
/* The schedule a note's recall cards are on (scheduleOf), which was the page's refRecallSchedule(). Days are stepped on
   the calendar and read back as the local day (AGENTS.md): 2026-03-07 to 2026-03-08 is the night New York's clocks
   spring forward, a day 23 hours long there. CI runs this file again under TZ=America/New_York. */
{
  const step=(iso,n)=>{ const d=FSRS.isoToLocalDate(iso); d.setDate(d.getDate()+n); return FSRS.localDateToISO(d); };
  const eve='2026-03-07', next=step(eve,1);
  const id2=key('The QT is long.','QT');
  const across={[id2]:{difficulty:5,stability:1,reps:1,lapses:0,ivl:1,last:eve,due:next}};
  const notes=[{id:'n1',recallSchedule:scheduled},{id:'n2'},{id:'n3',recallSchedule:{[id]:{...scheduled[id],due:'2026-04-31'}}},{id:'n4',recallSchedule:across},{id:'n5',recallSchedule:null}];
  ok('a note\'s valid schedule is the schedule itself',scheduleOf(notes,'n1',FSRS)===scheduled,said(()=>scheduleOf(notes,'n1',FSRS)===scheduled));
  ok('one due the calendar day after, across the night the clocks change, is valid and kept',
    next==='2026-03-08'&&scheduleOf(notes,'n4',FSRS)===across,`${next} ${said(()=>scheduleOf(notes,'n4',FSRS)===across)}`);
  const empties=['n2','n3','n5','gone',undefined].map(n=>said(()=>scheduleOf(notes,n,FSRS))).join(' ');
  ok('a note with none, one with an invalid schedule or null, and no such note are each an empty schedule',empties==='{} {} {} {} {}',empties);
  ok('the note is found by its id, never another\'s schedule',said(()=>scheduleOf([{id:'a'},{id:'b',recallSchedule:scheduled}],'a',FSRS))==='{}');
  ok('and an empty schedule is a fresh one each time, so a caller writing to it writes to nothing kept',
    scheduleOf(notes,'n2',FSRS)!==scheduleOf(notes,'n2',FSRS)&&notes[1].recallSchedule===undefined);

  const raw=fs.readFileSync(path.join(__dirname,'..','app','systole.html'),'utf8'), page=blankComments(raw), n=t=>page.split(t).length-1;
  const LINE="function refRecallSchedule(el){ return NoteReviews.scheduleOf(REF,el.closest('.ref-card').dataset.noteId,FSRS); }";
  const slot=page.indexOf('@@SLOT[src:src/core/notereviews.js]@@');
  ok('the page\'s refRecallSchedule() is one line handing over REF, the card\'s note id and FSRS, defined once, below the module\'s slot',
    n(LINE)===1&&n('function refRecallSchedule(')===1&&slot>=0&&page.indexOf(LINE)>slot,`${n(LINE)} of that line, ${n('function refRecallSchedule(')} in all`);
  ok('and the page keeps no copy of the rule',n('note.recallSchedule||{}')===0,`${n('note.recallSchedule||{}')} copies`);
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode=fail?1:0;
