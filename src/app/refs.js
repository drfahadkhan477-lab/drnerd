/* ═════════════════════════════════════════════
   refs.js — the reference library: the notes the reader writes or imports, searched beside the bank and handed
   to Apex as context.

   It was buildRefs() and refPager() in app/systole.html (docs/ROADMAP.md, E1 step 3). They are here as
   functions of what they are given, so what the screen says can be held without a page:

     its markup            src/app/refsview.js, which the split build loads by itself (Lazy.pages): screenHtml(), cardHtml() and
                           pagerHtml(), put on RefsScreen when it is here
     everything else       this file, in the first download, so a note is kept whether or not the markup has come

   WHAT THE LIBRARY READS (roadmap E1, the readers), handed the notes; the page keeps refsNewestFirst() and refViewed()
   as one line each, handing over REF and refViewing:
     newestFirst(notes)    a copy of the notes, newest first by ts; the notes themselves are not reordered
     viewed(notes, id)     the note with that id, if it is still there; no id, or an id with no note, is null tests/verify-refs-pure.js holds what follows, and the page's line that hands these over.

   THE WIRING (docs/ROADMAP.md, E1). What those functions do came here too, as the page wrote it; the page keeps
   refMore(), mountRefPager(), refSave(), refEdit(), refCancel(), refRemove(), refExport() and goRefs() as one line
   each, and refImportText(), goLabs() and goHome() stay its own:
     more(doc, env)          the next page of cards added before the pager (#refPager) in place, so what is typed in
                             the form above survives; the pager says what is left, and goes, with its watch, at the end
     mountPager(doc, env)    the pager watched, where the browser can say when it comes within 900 px of view, in the
                             app's own scroller if it scrolls; the next page added as it does
     save(doc, env)          the form (#refT, #refG, #refB) saved: a body is needed; the note edited is updated if it
                             is still there, else what was typed is kept as a new note; then the library
     edit(doc, id, env)      that note's form opened and filled, and the page put at its top
     cancel(env)             the form closed
     remove(id, env)         asks, then deletes that note, closing its form if it was open
     exportNotes(doc, env)   every note, as JSON, downloaded
     go(id, env)             the way in: that note on its own if an id is given, else the library from its first page
   Delete asks with confirm(), called here with its message written out, which tests/verify-ui-pure.js holds to
   this file. env is what they use of the page, each asked when it is used: state() is REFS_STATE, through which the
   page's refEditing, refViewing, refShown and refPageWatch are read and written as editing, viewing, shown and watch;
   notes() is REF; page() is REF_PAGE; card, newest and viewed are refCard(), refsNewestFirst() and refViewed(); add,
   update and del are refAdd(), refUpdate() and refDelete(); more() is the page's refMore(); observer() the browser's
   IntersectionObserver, if any, and style(el) its computed style; screen() and show(s) read and set the screen;
   render(), top() and toast(m) are the page's.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

/* The wiring, as the page wrote it, over the page's state as REFS_STATE lends it. */
function more(doc,env){
  const st=env.state();
  const pager=doc.getElementById('refPager');
  if(!pager||env.screen()!=='refs'||env.viewed()) return;
  const PAGE=env.page(), all=env.newest(), next=all.slice(st.shown,st.shown+PAGE);
  if(next.length) pager.insertAdjacentHTML('beforebegin',next.map(r=>env.card(r)).join(''));
  st.shown+=next.length;
  const left=all.length-Math.min(st.shown,all.length);
  if(left<=0){ pager.remove(); if(st.watch){ st.watch.disconnect(); st.watch=null; } return; }
  pager.querySelector('button').textContent='Show '+Math.min(PAGE,left)+' more';
  pager.querySelector('span').textContent=left+' more in your library';
  /* An observer speaks when the row crosses the line, not while it stays across it: asked again, it says where the row is now. */
  if(st.watch){ st.watch.unobserve(pager); st.watch.observe(pager); }
}
function mountPager(doc,env){
  const st=env.state();
  if(st.watch){ st.watch.disconnect(); st.watch=null; }
  const pager=doc.getElementById('refPager');
  const Observer=env.observer();
  if(!pager||!Observer) return;
  const app=doc.getElementById('app');
  const scroller=/auto|scroll/.test(env.style(app).overflowY)?app:null;
  st.watch=new Observer(es=>{ if(es.some(x=>x.isIntersecting)) env.more(); },{root:scroller,rootMargin:'0px 0px 900px 0px'});
  st.watch.observe(pager);
}
function save(doc,env){
  const st=env.state();
  const t=doc.getElementById('refT').value.trim();
  const g=doc.getElementById('refG').value.trim();
  const b=doc.getElementById('refB').value.trim();
  if(!b){ env.toast('Write something in the note body first.'); return; }
  /* The note being edited may be gone: the other window of the app deleted it while this one had it open. What was typed is then kept as a
     note of its own, not dropped under a "Saved". */
  if(st.editing&&env.notes().some(r=>r.id===st.editing)) env.update(st.editing,{title:t,tags:g,body:b});
  else env.add(t,b,g);
  st.editing=null;
  st.viewing=null;
  env.render(); env.toast('Saved — this note is now searchable.');
}
function edit(doc,id,env){
  const r=env.notes().find(x=>x.id===id); if(!r)return;
  env.state().editing=id; env.render();
  doc.getElementById('refT').value=r.title||'';
  doc.getElementById('refG').value=r.tags||'';
  doc.getElementById('refB').value=r.body||'';
  env.top();
}
function cancel(env){ env.state().editing=null; env.render(); }
function remove(id,env){
  if(!confirm('Delete this reference note?'))return;
  const st=env.state();
  env.del(id); if(st.editing===id)st.editing=null; env.render();
}
function exportNotes(doc,env){
  const blob=new Blob([JSON.stringify(env.notes(),null,1)],{type:'application/json'});
  const a=doc.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='accsap12-reference-notes.json'; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
/* The way in waits for the markup, so the library is never shown empty; here already, it opens at once. */
function go(id,env){
  if(!root.RefsScreen.screenHtml) return env.view().then(there=>{ if(there) go(id,env); else env.toast('Notes did not load. They are safe on this device. Try again.'); });
  const st=env.state(); env.show('refs'); st.editing=null; st.viewing=typeof id==='string'?id:null; st.shown=env.page(); env.render(); env.top();
}

function newestFirst(notes){ return notes.slice().sort((a,b)=>b.ts-a.ts); }
function viewed(notes,id){ return (id&&notes.find(r=>r.id===id))||null; }

/* ── THE NOTES WRITTEN (roadmap E1, part 7n) ─────────────────────────────────────────────────────────────────────
   app/systole.html's refAdd(), refUpdate(), refDelete(), adoptRefs() and rateNoteRecall(), each body as it stood, the page's
   names reached through env (REF_STORE_ENV): REF by getter and setter, REF_KEY, reloadingForRestore, Store, RefStore,
   NoteRecall, NoteReviews, FSRS and RefAssets (or undefined) by getter, and saveJSON, invalidateIndex, md, todayISO and
   showShared as arrows into the page's names. Date and Math are the browser's. A save is on the device when it returns,
   and what it answers says so (src/core/refstore.js). */
let noteSeq=0;
function addNote(title,body,tags,source,env){
  /* Date.now() alone collides when a whole chapter is imported in one tick —
     every note in the file would land on the same id and the last would win.
     Four random characters did not settle it: Math.random() can print fewer
     than four after its "0.", and two draws can match. A count of the notes
     this page has made keeps one tick's ids apart; the random part keeps two
     devices' apart. */
  noteSeq=(noteSeq+1)%1679616;
  const r={id:'r'+Date.now().toString(36)+noteSeq.toString(36).padStart(4,'0')+Math.random().toString(36).slice(2,6).padEnd(4,'0'),
           title:title||'',body:body||'',tags:tags||'',source:source||'',ts:Date.now()};
  env.REF.push(r); env.saveJSON(env.REF_KEY,env.REF); env.invalidateIndex(); return r;
}
function updateNote(id,patch,env){
  const r=env.REF.find(x=>x.id===id); if(!r)return;
  if(r.recallSchedule&&typeof patch.body==='string'&&patch.body!==r.body){
    const remaining=new Set(env.NoteRecall.keys(env.md(patch.body)));
    r.recallSchedule=Object.fromEntries(Object.entries(r.recallSchedule).filter(([key])=>remaining.has(key)));
  }
  Object.assign(r,patch); env.saveJSON(env.REF_KEY,env.REF); env.invalidateIndex();
}
function deleteNote(id,env){
  env.REF=env.REF.filter(x=>x.id!==id); env.saveJSON(env.REF_KEY,env.REF); env.invalidateIndex();
  /* Import is content-addressed, deletion is not, so without this an imported
     chapter that gets deleted would leave its figures in the store for ever.
     authoritative: REF was just rebuilt from the live array, so an empty list
     here means every note really is gone — including the last one, whose
     figure would otherwise never be reclaimed.
     Only while the list is known to be all there is. Before the notes' database has answered, or with none, REF lacks what
     it holds, and every figure those notes cite would look unused. */
  try{ if(typeof env.RefAssets!=='undefined'&&env.RefStore.whole()) env.RefAssets.sweep(env.REF.map(r=>r.body),{authoritative:true}); }catch(_){}
}
/* The notes changed under the page: their store has heard from its database, or has taken what another window wrote. */
function adopt(env){
  env.REF=env.RefStore.get(); env.invalidateIndex(); env.showShared('refs');
}
/* A note's recall rated: the new due day, or null (a restore under way, the note or its key gone, or the save failed,
   which puts the old schedule back). Notes another window saved since are taken first. */
function rateRecall(el,key,grade,env){
  if(env.reloadingForRestore||env.Store.isRestoring()) return null;
  const id=el.closest('.ref-card').dataset.noteId;
  env.RefStore.catchUp();
  const note=env.REF.find(r=>r.id===id);
  if(!note||!env.NoteRecall.keys(env.md(note.body)).includes(key)) return null;
  const previous=env.NoteReviews.valid(note.recallSchedule,env.FSRS)?note.recallSchedule:{};
  const updated=env.NoteReviews.rate(previous,key,grade,env.todayISO(),env.FSRS);
  if(!updated) return null;
  const old=note.recallSchedule;
  note.recallSchedule=updated;
  if(env.saveJSON(env.REF_KEY,env.REF)) return updated[key].due;
  if(old===undefined) delete note.recallSchedule; else note.recallSchedule=old;
  return null;
}

root.RefsScreen = { more, mountPager, save, edit, cancel, remove, exportNotes, go, newestFirst, viewed,
  addNote, updateNote, deleteNote, adopt, rateRecall };
})(typeof window !== 'undefined' ? window : this);
