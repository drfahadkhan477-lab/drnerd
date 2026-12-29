/* Local compatibility evidence, not authentication. Keep the original samples
   across revisions so a chain of small edits cannot replace the entire bank.
   Never use the file-derived name, or the item ids alone, as proof. */
(function(root){
'use strict';
const KEY='systole.bankProfiles';
/* log.base was left out until December 2026, so one bank's offline review log was read by another bank's snapshot. A copy
   whose snapshot is still under the shared name finds none, and the page asks about it, as it does of any it cannot fold. */
const scoped=/^accsap12\.(v2|ink|notes|chat|log(?:\.base)?|mock|mocklast|dailyq|restorePending|store\.fellback(?:\.(?:whole|base))?)$/;
const clean=s=>String(s==null?'':s).trim().replace(/\s+/g,' ');
function fingerprint(q){
  const text=JSON.stringify([clean(q.s),(q.o||[]).map(o=>clean(typeof o==='string'?o:o.t)),q.ci]);
  let a=2166136261,b=5381;
  for(let i=0;i<text.length;i++){
    a=Math.imul(a^text.charCodeAt(i),16777619);
    b=Math.imul(b,33)^text.charCodeAt(i);
  }
  return (a>>>0).toString(36)+'-'+(b>>>0).toString(36);
}
function make(bank,questions){
  const sorted=questions.slice().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const samples=[],n=Math.min(32,sorted.length);
  for(let i=0;i<n;i++){
    const q=sorted[Math.floor(i*sorted.length/n)];
    samples.push([q.id,fingerprint(q)]);
  }
  return {id:bank&&bank.id||'',count:sorted.length,samples};
}
function compare(a,b){
  if(!a||!b||!Array.isArray(a.samples)||!a.samples.length||!Array.isArray(b.samples))return 'unknown';
  const same=a.samples.filter((x,i)=>Array.isArray(x)&&b.samples[i]&&x[0]===b.samples[i][0]&&x[1]===b.samples[i][1]).length;
  if(a.count!==b.count||a.samples.length!==b.samples.length)return 'mismatch';
  return same===a.samples.length||(a.id&&a.id===b.id&&same>=a.samples.length*0.9)?'match':'mismatch';
}
/* WHAT A BACKUP CARRIES, AND WHEN IT MAY BE RESTORED. A profile keeps the seal
   it was made with (its anchor); a later revision opens it when it matches that
   anchor. Matching is not transitive: two revisions that each change three
   different samples of 32 both match the anchor (29/32) yet not each other
   (26/32), and they share one set of records. So a backup carries the
   revision it was made at (bankSeal, as before) and, from a verified profile,
   its anchor (bankAnchor); an adopted or temporary profile's seal is no
   evidence and is not exported. restorable() accepts a backup when its own
   revision is one hop (the 90% rule, unchanged) from this session's revision
   or from this profile's anchor: revisions A and B of one profile each match
   the anchor, so each one's backup restores into the other. A backup whose
   revision does not match the anchor it carries is refused. No two weak
   matches are chained: a revision two hops from ours, by way of some other
   anchor, is refused, and the anchor a backup carries is never itself taken
   as a match for ours.
   → 'match' | 'mismatch' | 'unknown' (no seal to judge, as a legacy backup). */
const verified=p=>p&&!p.adopted&&!p.temporary&&p.seal&&Array.isArray(p.seal.samples)&&p.seal.samples.length?p.seal:null;
function evidence(session){
  if(!session)return {};
  const out={bankSeal:session.seal},anchor=verified(session.profile);
  if(anchor)out.bankAnchor=anchor;
  return out;
}
function restorable(d,session){
  if(!session||!d)return 'unknown';
  const anchor=verified(session.profile),seal=d.bankSeal;
  if(d.bankAnchor&&compare(seal,d.bankAnchor)!=='match')return 'mismatch';
  const verdicts=[compare(seal,session.seal),compare(seal,anchor)];
  if(verdicts.includes('match'))return 'match';
  return verdicts.includes('mismatch')?'mismatch':'unknown';
}
function read(){
  const data=JSON.parse(root.localStorage.getItem(KEY)||'{"profiles":[]}');
  if(!Array.isArray(data.profiles)||data.profiles.some(p=>!p||typeof p.scope!=='string'||!p.seal))
    throw new Error('Unreadable bank profiles');
  return data;
}
function legacy(){
  return ['v2','ink','notes','chat','log','mock','mocklast','dailyq','restorePending']
    .some(k=>root.localStorage.getItem('accsap12.'+k)!=null);
}
function plan(seal){
  const before=root.localStorage.getItem(KEY);
  const data=read(),list=data.profiles;
  const active=list.find(p=>p.scope===data.active);
  let p=active&&compare(active.seal,seal)==='match'?active:list.find(x=>compare(x.seal,seal)==='match');
  if(p&&p!==active&&!root.confirm('Return to the saved study records for this bank? Your current records will stay separate.'))return null;
  if(!p){
    const unknown=!list.length&&legacy();
    let scope='',adopted=false;
    const orphan=list.find(x=>x.legacy);
    if(orphan&&root.confirm('Adopt the unverified legacy records set aside on this device? Only do this for the original bank.')){
      scope=orphan.scope;
      adopted=true;
      list.splice(list.indexOf(orphan),1);
    }else if(list.length||unknown){
      const warning=unknown?'Saved records have no bank identity.':'The saved records belong to a different bank.';
      if(root.confirm(warning+' Start fresh and keep previous records separate?')){
        scope='bank.'+Array.from(root.crypto.getRandomValues(new Uint32Array(4))).join('-')+'.';
        if(unknown)list.push({scope:'',seal:{},legacy:true});
      }else{
        if(!root.confirm('Only if you know this is the same bank, adopt the previous progress, notes and chats? This is unverified. Cancel to stop.'))return null;
        scope=active?active.scope:'';
        adopted=true;
        if(active)list.splice(list.indexOf(active),1);
      }
    }
    p={scope,seal,adopted};
    list.push(p);
  }
  data.active=p.scope;
  return {data,p,before};
}
function commit(choice){
  const raw=JSON.stringify(choice.data);
  const current=root.localStorage.getItem(KEY);
  if(current===raw)return;
  if(current!==choice.before)throw new Error('Bank selection changed in another window. Reload to retry.');
  root.localStorage.setItem(KEY,raw);
}
function start(bank,questions){
  const seal=make(bank,questions);
  let choice;
  try{
    choice=plan(seal);
    if(choice)commit(choice);
  }catch(_){
    // A denied storage API must not bind an unrelated persistent database.
    choice={p:{scope:'temporary.',temporary:true}};
  }
  if(!choice){
    root.document.body.textContent='Opening cancelled. Your records are unchanged. Reopen the original bank or reload to choose again.';
    throw new Error('Bank selection cancelled');
  }
  const p=choice.p;
  const key=k=>scoped.test(k)?p.scope+k:k;
  function device(k){
    if(p.temporary&&scoped.test(k))throw new Error('Bank storage unavailable');
    return root.localStorage;
  }
  const storage={
    getItem:k=>device(k).getItem(key(k)),
    setItem:(k,v)=>device(k).setItem(key(k),v),
    removeItem:k=>device(k).removeItem(key(k))
  };
  return {seal,profile:p,key,storage};
}
root.BankSeal={make,compare,start,plan,commit,evidence,restorable};
})(typeof window!=='undefined'?window:this);
