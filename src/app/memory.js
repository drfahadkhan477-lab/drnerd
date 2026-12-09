/* ═════════════════════════════════════════════
   memory.js — the screen that shows what Apex has kept about the reader.

   Apex writes its memories silently as it teaches, so this screen is the only place the reader can see
   what was kept, and correct it. It was buildMemory() in app/systole.html (docs/ROADMAP.md, E1 step 3);
   it is here as a function of what it is given, so what the screen shows can be held without a page:

     screenHtml(all, kit)    the screen's markup, as a string

       all    what Apex has kept, in the order to show it: [{ id, kind, text, created }], which is
              Memory.all() in the page (src/core/memory.js). Read, never changed.
       kit    the page's helpers the markup uses: { e, icon }

   The parameters carry the names the page used, so the body below moved as it stood, less the one line
   that asked Memory for the list: the page's line does that now. tests/verify-memoryscreen-pure.js holds
   what follows, and the page's line.

   WHAT THE SCREEN SHOWS:

     1. Four groups, always in this order, whatever order the memories come in: "About you" (fact),
        "Where you keep going wrong" (gap), "How you like to be taught" (preference), "From past
        sessions" (session). These are Memory.KINDS; a group with nothing in it has no heading.
     2. Within a group, the memories in the order they were given. Each is its words, the day it was
        kept as the reader's own calendar says it, and a Delete button that carries the memory's id.
     3. The id is written into the button's data and nowhere else: the page's memForget action reads
        el.dataset.memoryId, so an id cannot be read as code.
     4. With nothing kept, one line says so. "Forget everything", "Back" and how to add a memory are
        there either way.

   The buttons carry no inline handler (docs/ROADMAP.md, E2): each names an action, memForget,
   memForgetAll or goHome, which the page's one delegated listener (src/core/actions.js) finds in its
   ACTIONS table and calls.

   THE WIRING (docs/ROADMAP.md, E1). What the first two do came here too, as the page wrote it, with the way
   in; the page keeps memForget(), memForgetAll() and goMemory() as one line each:
     forget(id, env)    asks, then deletes that memory and draws the page again
     forgetAll(env)     with nothing kept, does nothing; else asks, then clears Memory, draws the page again
                        and says so
     go(env)            the screen shown, drawn, and put at its top
   Both ask with confirm(), called here with its message written out, which tests/verify-ui-pure.js holds to
   this file. env is what they use of the page, each asked when it is used: env.store() the page's Memory,
   env.render() its render(), env.toast(m) its toast, env.show(s) the screen set to s, env.top() the page put
   back at its top.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function screenHtml(all, kit){
  const {e,icon}=kit;
  const KINDS=[['fact','About you'],['gap','Where you keep going wrong'],
               ['preference','How you like to be taught'],['session','From past sessions']];
  const groups=KINDS.map(([k,label])=>{
    const rows=all.filter(m=>m.kind===k);
    if(!rows.length) return '';
    return `<div class="section-label">${e(label)}</div>`+rows.map(m=>`
      <div class="ref-card">
        <div class="ref-top">
          <div class="ref-title" style="font-weight:500">${e(m.text)}</div>
          <div class="ref-acts">${kit.memoryPair&&kit.memoryPair(m)?`<button class="chip" type="button" data-memory-id="${e(m.id)}" data-action="memCompare" aria-expanded="false">Compare references</button>`:''}<button class="chip" data-memory-id="${e(m.id)}" data-action="memForget">Delete</button></div>
        </div>
        <div class="ref-src">kept ${e(new Date(m.created||0).toLocaleDateString())}</div>
      </div>`).join('');
  }).join('');
  return `<div class="home-wrap anim-fade">
    <header class="page-head"><span class="page-eyebrow">${icon('book','icon-sm')} What Apex remembers</span>
      <h1 class="page-title">Memory</h1>
      <p class="page-sub">What Apex has kept about you as it teaches. Delete anything wrong or out of date; it takes effect at once.</p></header>
    <div class="ref-new">
      <div class="ref-btns">
        <button class="btn" style="background:var(--card);border:1.5px solid var(--border);color:var(--muted)"
          data-action="memForgetAll">Forget everything</button>
        <button class="btn" style="background:var(--card);border:1.5px solid var(--border);color:var(--muted)"
          data-action="goHome">${icon('arrow-left','icon-sm')} Back</button>
      </div>
      <div class="ref-hint">To add one, just tell Apex — "remember that I sit boards in October".</div>
    </div>
    ${groups||'<div style="text-align:center;color:var(--muted);font-size:13px;padding:18px">Apex has not kept anything yet. It will as you study.</div>'}
  </div>`;
}

/* The wiring, as the page wrote it. Each delete asks with confirm() written here, message and all, so the scan in
   tests/verify-ui-pure.js finds these two dialogs where they are and holds them to its list. */
function forget(id,env){
  if(!confirm('Delete this memory? Apex will stop knowing it.'))return;
  env.store().remove(id); env.render();
}
function forgetAll(env){
  if(!env.store().count())return;
  if(!confirm('Forget everything Apex knows about you? This cannot be undone.'))return;
  env.store().clear(); env.render(); env.toast('Apex has forgotten everything.');
}
function go(env){ env.show('memory'); env.render(); env.top(); }

/* A memory set beside the notes that say the same, or not: app/systole.html's compareMemory(), as it stood (roadmap E1,
   part 7n), over MEMORY_ENV, which lends Memory, RefComparison, memoryPair, goRefs and e (by getter: the page declares e
   below the env). */
function compare(el,env){
  const memory=env.Memory.all().find(entry=>entry.id===el.dataset.memoryId);
  env.RefComparison.show(el,env.memoryPair(memory),env.goRefs,env.e);
}

root.MemoryScreen = { screenHtml, forget, forgetAll, go, compare };
})(typeof window !== 'undefined' ? window : this);
