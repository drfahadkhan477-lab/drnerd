/* ═════════════════════════════════════════════
   refs.js — the reference library: the notes the reader writes or imports, searched beside the bank and handed
   to Apex as context.

   It was buildRefs() and refPager() in app/systole.html (docs/ROADMAP.md, E1 step 3). They are here as
   functions of what they are given, so what the screen says can be held without a page:

     screenHtml(REF, kit)            the screen's markup, as a string
     pagerHtml(REF_PAGE, left)       the "Show N more" row under the notes, or nothing when none are left

       REF         the notes, each { id, title, tags, body, ts, source }. Read, never changed; only its
                   length is read here, the rest through the page's functions below
       kit         what the screen uses of the page, under the page's names:
                     refViewed()        the note being looked at on its own, if it is still there
                     refsNewestFirst()  the notes, newest first
                     refShown           how many the library shows, a page at a time
                     refEditing         the id of the note being edited, or null
                     refCard(r)         a note's card; the page's, because refMore() adds cards with it too
                     REF_PAGE           how many a page holds
                     icon               the page's helper

   The parameters carry the names the page uses for the same things, so the bodies below moved as they
   stood. tests/verify-refs-pure.js holds what follows, and the page's line that hands these over.

   WHAT THE SCREEN SAYS:

     1. The library: the form to write a note, how many notes are indexed, and the newest refShown of
        them, with a row that offers the next page and says how many are left.
     2. One note on its own, when one is being looked at: that note, the way back, no pager, and the
        form hidden unless that note is being edited.
     3. "Save changes" and Cancel while a note is edited; "Add note" otherwise.
     4. With no notes, a line that says how to add one.

   The buttons name actions, not inline handlers (docs/ROADMAP.md, E2): refSave, refCancel, refImportText,
   refExport, refMore, goHome and goRefs, which the page's ACTIONS table calls (src/core/actions.js), each by the
   page's function of that name, with no argument, as the handler called it. The cards are the page's refCard(),
   whose Edit and Delete name refEdit and refRemove, each with its note's id in data-ref-id.

   THE WIRING (docs/ROADMAP.md, E1). What those functions do came here too, as the page wrote it; the page keeps
   refMore(), mountRefPager(), refSave(), refEdit(), refCancel(), refRemove(), refExport() and goRefs() as one line
   each, and refImportText() and goHome() stay its own:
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

function pagerHtml(REF_PAGE,left){
  return left>0?`<div class="ref-pager" id="refPager"><button class="chip" type="button" data-action="refMore">Show ${Math.min(REF_PAGE,left)} more</button><span>${left} more in your library</span></div>`:'';
}

function screenHtml(REF, kit){
  const {refViewed,refsNewestFirst,refShown,refEditing,refCard,REF_PAGE,icon}=kit;
  /* The pager, under the name the body below calls it by. */
  const refPager=left=>pagerHtml(REF_PAGE,left);
  const viewed=refViewed();
  const sorted=viewed?[viewed]:refsNewestFirst();
  const drawn=viewed?sorted:sorted.slice(0,refShown);
  const rows=drawn.map(refCard).join('')+(viewed?'':refPager(sorted.length-drawn.length));
  return `<div class="home-wrap anim-fade">
    <div class="hero" style="padding:26px 22px">
      <div class="hero-badge">${icon('folder','icon-sm')} Your reference library</div>
      <div class="hero-title" style="font-size:28px">Reference Notes</div>
      <div class="hero-sub">Notes you write here are searched alongside the bank's commentary and handed to Apex as context — so the tutor teaches from your understanding, not just the question bank.</div>
    </div>
    <div class="ref-new"${viewed&&!refEditing?' hidden style="display:none"':''}>
      <input id="refT" placeholder="Title — e.g. Cardiac amyloidosis: red flags">
      <input id="refG" placeholder="Tags, comma separated — amyloid, restrictive, ATTR">
      <textarea id="refB" rows="6" placeholder="Write the concept in your own words. Summarising what you read is where the learning happens — and it gives the tutor your framing to build on."></textarea>
      <div class="ref-btns">
        <button class="btn btn-next" data-action="refSave">${refEditing?'Save changes':'Add note'}</button>
        ${refEditing?`<button class="btn" style="background:var(--card);border:1.5px solid var(--border);color:var(--muted)" data-action="refCancel">Cancel</button>`:''}
        <button class="btn" style="background:var(--card);border:1.5px solid var(--border);color:var(--muted)" data-action="refImportText">⤒ Import .md / .txt / .json</button>
        <button class="btn" style="background:var(--card);border:1.5px solid var(--border);color:var(--muted)" data-action="refExport">⤓ Export notes</button>
        <button class="btn" style="background:var(--card);border:1.5px solid var(--border);color:var(--muted)" data-action="goHome">${icon('arrow-left','icon-sm')} Back</button>
      </div>
      <div class="ref-hint">Markdown files split on <code>#</code> headings — one note per section. Nothing you write leaves this device except as context on your own API calls.</div>
    </div>
    <div class="section-label">${viewed?'Source note':`${REF.length} note${REF.length===1?'':'s'} indexed`}</div>
    ${viewed?`<div class="ref-btns"><button class="chip" data-action="goHome">Back to study</button><button class="chip" data-action="goRefs">Show all notes</button></div>`:''}
    ${rows||'<div style="text-align:center;color:var(--muted);font-size:13px;padding:18px">No notes yet. Add one above, or import a markdown file.</div>'}
  </div>`;
}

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
function go(id,env){ const st=env.state(); env.show('refs'); st.editing=null; st.viewing=typeof id==='string'?id:null; st.shown=env.page(); env.render(); env.top(); }

root.RefsScreen = { screenHtml, pagerHtml, more, mountPager, save, edit, cancel, remove, exportNotes, go };
})(typeof window !== 'undefined' ? window : this);
