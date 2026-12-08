/* ═════════════════════════════════════════════
   shared.js — one record, several windows: what this window takes when another writes, and what it draws then
   (docs/ROADMAP.md, E1, part 7f; docs/ARCHITECTURE.md, "What is left (E1 part 7)").

   These were app/systole.html's refDrafted(), fieldFocused(), drawShared(), showShared(), takeShared(), onProgressStorage()
   and catchUpShared(), moved as they stood; the page keeps each name as one line, and the three listeners (storage,
   pageshow, visibilitychange) that call them. Held by tests/verify-shared-pure.js.

     refDrafted()        whether a note is half written in the library's fields (#refT, #refG, #refB)
     fieldFocused()      whether a field inside #app has the focus
     draw(env)           draws what was taken where it shows: the flag of the question on screen in place; the screens that
                         show the progress record or the notes drawn again, unless a field has the focus or a note is being
                         written; the stale marks cleared
     show(what,env)      marks what was taken as stale, and draws it now unless the window is hidden
     take(k,text,env)    takes a record another window wrote (KEY, the progress record; REF_KEY, the notes) through the page's
                         adoptProgress or adoptRefs, marking it seen only once taken; text already seen is not taken again
     onStorage(e,env)    a storage event for one of the two keys, in this window's localStorage: what is there now is taken
     catchUp(env)        both keys read again and taken, for a window that was suspended and missed the events

     env                 SHARED_ENV: S, sharedStale, SEEN and refEditing by getter; KEY and REF_KEY; and an arrow into each
                         page name called (adoptProgress, adoptRefs, render, paintFlag and the seven above), so a suite that
                         replaces one inside the page is still the one reached.

   Reads document and localStorage as the page did. Writes no storage. ES2015; Safari 13.4 is the floor (README).
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function refDrafted(){ return ['refT','refG','refB'].some(id=>{ const el=document.getElementById(id); return !!el&&el.value.trim()!==''; }); }
function fieldFocused(){ const a=document.activeElement, app=document.getElementById('app'); return !!a&&!!app&&app.contains(a)&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); }
function draw(env){
  const s=env.S.screen, p=env.sharedStale.progress, r=env.sharedStale.refs;
  env.sharedStale.progress=env.sharedStale.refs=false;
  if(p&&s==='quiz'){ const q=env.S.questions[env.S.qIdx]; if(q) env.paintFlag(env.S.flagged.has(q.id)); }   // the question stays as it is; its flag follows, painted in place
  if(env.fieldFocused()) return;
  if((p&&(s==='home'||s==='stats'||s==='study'||s==='search'||s==='annotations'))||(r&&(s==='home'||(s==='refs'&&!env.refEditing&&!env.refDrafted())))) env.render();
}
function show(what,env){
  env.sharedStale[what]=true;
  if(document.visibilityState!=='hidden') env.drawShared();
}
function take(k,text,env){
  if(typeof text!=='string'||text===env.SEEN[k]) return;
  if(k===env.KEY){ if(env.adoptProgress(text)){ env.SEEN[k]=text; env.showShared('progress'); } }
  else if(k===env.REF_KEY){ if(env.adoptRefs(text)){ env.SEEN[k]=text; env.showShared('refs'); } }
}
function onStorage(e,env){
  if(e.storageArea!==localStorage||(e.key!==env.KEY&&e.key!==env.REF_KEY)) return;
  /* A queued event can describe a record older than this window's own save or catch-up. Read what is there now. */
  let text; try{ text=localStorage.getItem(e.key); }catch(_){ return; }
  env.takeShared(e.key,text);
}
function catchUp(env){
  for(const k of [env.KEY,env.REF_KEY]){ let text=null; try{ text=localStorage.getItem(k); }catch(_){ return; } env.takeShared(k,text); }
}

root.Shared = { refDrafted, fieldFocused, draw, show, take, onStorage, catchUp };
})(typeof window !== 'undefined' ? window : this);
