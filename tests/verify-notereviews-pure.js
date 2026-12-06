'use strict';
const {FSRS}=require('../src/core/fsrs.js');
const {key,valid,rate}=require('../src/core/notereviews.js');
let pass=0,fail=0;
function ok(label,value){
  if(value) pass++; else fail++;
  console.log(`  ${value?'PASS':'FAIL'}  ${label}`);
}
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
console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode=fail?1:0;
