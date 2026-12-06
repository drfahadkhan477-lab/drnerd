/* Schedules belong to the reference note. Backups already store the note as
   one record along with its text, so each schedule can travel with its source. */
(function(root){
'use strict';

const maxCards=200;
function key(source,answer){
  return source.length<=500&&answer.length<=120?JSON.stringify([source,answer]):null;
}
function validCard(card,fsrs){
  return !!card&&typeof card==='object'&&!Array.isArray(card)&&
    Number.isFinite(card.difficulty)&&card.difficulty>=1&&card.difficulty<=10&&
    Number.isFinite(card.stability)&&card.stability>0&&
    ['reps','lapses','ivl'].every(field=>Number.isSafeInteger(card[field])&&card[field]>=0)&&
    ['last','due'].every(field=>{
      const date=fsrs.isoToLocalDate(card[field]);
      return !!date&&fsrs.localDateToISO(date)===card[field];
    })&&card.due>=card.last;
}
function valid(schedule,fsrs){
  if(schedule===undefined) return true;
  if(!schedule||typeof schedule!=='object'||Array.isArray(schedule)) return false;
  const entries=Object.entries(schedule);
  return entries.length<=maxCards&&entries.every(([id,card])=>{
    let fields;
    try{ fields=JSON.parse(id); }catch(_){ return false; }
    return Array.isArray(fields)&&fields.length===2&&fields.every(v=>typeof v==='string'&&v.length>0)&&
      fields[0].includes(fields[1])&&id===key(fields[0],fields[1])&&validCard(card,fsrs);
  });
}
function rate(schedule,id,grade,today,fsrs){
  if(!id||(grade!==1&&grade!==3)) return null;
  const before=schedule||{};
  const current=Object.prototype.hasOwnProperty.call(before,id)?before[id]:null;
  if((current&&!fsrs.isDue(current,today))||(!current&&Object.keys(before).length>=maxCards)) return null;
  return {...before,[id]:fsrs.update(current,grade,today,id)};
}
const api={key,valid,rate};
if(typeof module!=='undefined'&&module.exports) module.exports=api; else root.NoteReviews=api;
})(typeof window!=='undefined'?window:this);
