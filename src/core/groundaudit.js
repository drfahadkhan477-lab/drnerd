/* Deterministic warnings for review. A matching fragment is evidence to inspect,
   and free text without a warning still needs a reviewer. */
(function(root){
'use strict';

const UNIT='mmHg|cmH₂O|cmH2O|mV|msec|ms|bpm|mg/dL|mg/kg|mmol/L|mEq/L|L/min|mL|mg|mcg|µg|kg|%|days?|hours?|minutes?|cycles?';
const QUANTITY=new RegExp('(?:^|[^\\w])((?:[≤≥<>]=?\\s*)?-?\\d+(?:\\.\\d+)?\\s*(?:'+UNIT+'))(?![\\w/])','g');
const STOP=new Set('about after also and are before can could does for from had has have into may must only should than that the their these this those was were when where which will with would'.split(' '));
const NEGATIVE=/\b(no|not|never|without|neither|cannot)\b|n['’]t\b/i;

function quantities(value){
  const normalized=String(value||'').normalize('NFC').replace(/>=/g,'≥').replace(/<=/g,'≤').replace(/[−–]/g,'-');
  return [...new Set(Array.from(normalized.matchAll(QUANTITY),m=>m[1].replace(/\s/g,'')))];
}
function terms(value){
  return new Set((String(value||'').toLowerCase().match(/[a-z]{3,}/g)||[]).filter(w=>!STOP.has(w)&&!NEGATIVE.test(w)));
}
function clauses(value){
  return String(value||'').split(/(?:[!?;]|\.(?=\s|$)|\n)+/).map(x=>x.trim()).filter(Boolean);
}
function sharesTerms(left,right){
  const a=terms(left), b=terms(right);
  return a.size>=3&&[...a].filter(t=>b.has(t)).length>=Math.max(3,Math.ceil(a.size*.75));
}
function inspect(answer,references){
  const evidence=references.flatMap(clauses);
  if(!evidence.length) return {measured:false,quantityWarnings:[],polarityWarnings:0};
  const known=new Set(evidence.flatMap(quantities));
  const quantityWarnings=quantities(answer).filter(q=>!known.has(q));
  const polarityWarnings=clauses(answer).filter(clause=>{
    const related=evidence.filter(source=>sharesTerms(clause,source));
    return related.length>0&&related.every(source=>NEGATIVE.test(source)!==NEGATIVE.test(clause));
  }).length;
  return {measured:true,quantityWarnings,polarityWarnings};
}
const api={inspect,quantities,sharesTerms,clauses};
if(typeof module!=='undefined'&&module.exports) module.exports=api;
else root.GroundAudit=api;
})(typeof window!=='undefined'?window:this);
