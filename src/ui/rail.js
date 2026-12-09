/* ═════════════════════════════════════════════
   rail.js — the pen's tool rail and the sticky notes on a question (docs/ROADMAP.md, E1).

   These were app/systole.html's buildRail(), railAction(), selectTool(), buildSticky(), addSticky() and paletteFor(); the page keeps
   each name as one line, handing in RAIL_ENV, so no caller, handler or suite changed (verify-readsize redraws the rail
   through the page's buildRail):

     buildRail(env)               the rail: put away, one pencil button (marked when the question has ink), redrawn only
                                  when that button would change; out, minimise, Auto, pen, highlighter, eraser, the
                                  tool's colours, the three sizes, a sticky note, undo and clear, and a badge once the
                                  Pencil has been seen. A colour picks the tool's colour and takes the pen up; a size is
                                  kept for the next launch.
     railAction(a, env)           what each button does: put away and bring back, Auto on and off (kept), pen and
                                  highlighter (a second tap puts it down), the eraser, a note, undo (the last stroke of the
                                  question's most-marked host), and clear (asked first); then the rail is drawn again.
     selectTool(t, env)           a tool picked keeps the colour each tool last had.
     buildSticky(host, qid, n, env)
                                  one note: its text kept as it is typed and the box grown to it, deleted with its x,
                                  dragged by its head within the host and kept where it is dropped.
     addSticky(env)               a new note on the current question's card, in the next colour, and focused.
     palette(tool, hl, ink)       the colours a tool offers: the highlighter's (hl) for 'hl', the pen's (ink) for any
                                  other tool. It was the page's paletteFor(), which keeps its name and hands in
                                  HL_COLORS and INK_COLORS; the rail asks for it through env.paletteFor.

   icon is taken from env as a local, so the buttons' markup reads as the page's did and verify-ui-pure's scan of
   icon-only buttons still sees every one of them.

   env: T() (the tools' state), PencilFX(), penSeen(), toolColor() (each tool's last colour), INK(), NOTES(), NOTE_KEY(),
   NOTE_COLORS(), and the page's icon, currentQ, hasMarkup, railMin, paletteFor, syncInkMode, armAutoMinimize,
   disarmAutoMinimize, saveInkSoon, saveInkNow, repaintAll, saveJSON, drawNotes, attachNotes and refreshRail.

   document, localStorage, confirm, setTimeout and the clock are the browser's. ES2015; Safari 13.4 is the floor (README).
   Held by tests/verify-rail-pure.js, over a rail and a card written there.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function buildSticky(host,qid,n,env){
  const icon=env.icon;
  const el=document.createElement('div');
  el.className='sticky'+(n.color?' '+n.color:'');
  el.style.left=(n.x*100)+'%'; el.style.top=(n.y*100)+'%';
  el.innerHTML=`<div class="sticky-head"><span class="sticky-grip"></span>
    <button class="sticky-x" aria-label="Delete note">${icon('x','icon-sm')}</button></div>
    <textarea rows="2" placeholder="Note…"></textarea>`;
  const ta=el.querySelector('textarea');
  ta.value=n.text||'';
  const grow=()=>{ta.style.height='auto';ta.style.height=ta.scrollHeight+'px';};
  ta.addEventListener('input',()=>{ n.text=ta.value; grow(); env.saveJSON(env.NOTE_KEY(),env.NOTES()); });
  setTimeout(grow,0);
  el.querySelector('.sticky-x').addEventListener('click',()=>{
    env.NOTES()[qid]=(env.NOTES()[qid]||[]).filter(x=>x.id!==n.id);
    if(!env.NOTES()[qid].length) delete env.NOTES()[qid];
    env.saveJSON(env.NOTE_KEY(),env.NOTES()); env.drawNotes(host,qid); env.refreshRail();
  });
  const head=el.querySelector('.sticky-head');
  let drag=null;
  head.addEventListener('pointerdown',e=>{
    /* The x lives in this header, and a press that began on it is a click on it. Capturing the pointer here sent the
       release to the header, so the click landed on the header: the x answered a script's .click() and nothing a
       finger, a Pencil or a mouse did. */
    if(e.target.closest&&e.target.closest('.sticky-x')) return;
    head.setPointerCapture(e.pointerId);
    const r=host.getBoundingClientRect();
    drag={dx:e.clientX-(n.x*r.width)-r.left, dy:e.clientY-(n.y*r.height)-r.top, r};
    e.preventDefault();
  });
  head.addEventListener('pointermove',e=>{
    if(!drag)return;
    n.x=Math.min(.92,Math.max(0,(e.clientX-drag.r.left-drag.dx)/drag.r.width));
    n.y=Math.min(.94,Math.max(0,(e.clientY-drag.r.top-drag.dy)/drag.r.height));
    el.style.left=(n.x*100)+'%'; el.style.top=(n.y*100)+'%';
  });
  const stop=()=>{ if(drag){drag=null; env.saveJSON(env.NOTE_KEY(),env.NOTES());} };
  head.addEventListener('pointerup',stop); head.addEventListener('pointercancel',stop);
  return el;
}
function addSticky(env){
  const q=env.currentQ(); if(!q)return;
  const host=document.querySelector('.q-card.ink-host')||document.querySelector('.q-card');
  if(!host)return;
  (env.NOTES()[q.id]=env.NOTES()[q.id]||[]).push({
    id:'n'+Date.now().toString(36), x:.06, y:.08,
    text:'', color:env.NOTE_COLORS()[(env.NOTES()[q.id].length)%env.NOTE_COLORS().length]});
  env.saveJSON(env.NOTE_KEY(),env.NOTES());
  if(host.__noteLayer) env.drawNotes(host,q.id); else { env.attachNotes(host,q.id); }
  env.refreshRail();
  const last=host.querySelector('.note-layer .sticky:last-child textarea');
  if(last)last.focus();
}

function buildRail(env){
  const icon=env.icon;
  let rail=document.getElementById('rail');
  if(!rail){
    rail=document.createElement('div'); rail.id='rail'; rail.className='tool-rail hidden';
    document.body.appendChild(rail);
  }
  rail.classList.toggle('mini',env.T().min);
  if(env.T().min){
    const n=(()=>{const q=env.currentQ();return q&&env.hasMarkup(q.id);})();
    const html=`<button class="tool rail-open${n?' has-ink':''}" data-a="expand"
        title="Annotation tools" aria-label="Show annotation tools">${icon('pencil')}</button>`;
    /* Every draw of a screen asks for the rail, and a rail already as it should be is left alone: a new button runs its
       entrance, so the pencil popped again on every answer and every question. */
    if(rail.__html!==html){
      rail.__html=html; rail.innerHTML=html;
      rail.querySelector('[data-a]').onclick=()=>env.railMin(false);
    }
    return rail;
  }
  rail.__html=null;
  rail.innerHTML=`
    <button class="tool rail-min" data-a="min" title="Minimise" aria-label="Minimise tools">${icon('chevron-down')}</button>
    <button class="tool${env.T().autoMin?' auto-on':''} tool-auto" data-a="automin"
        title="Auto-minimise after a couple seconds" aria-label="Toggle auto-minimise">Auto</button>
    <div class="tool-sep"></div>
    <button class="tool${env.T().active&&!env.T().erase&&env.T().tool==='pen'?' on':''}" data-a="pen"  title="Pen" aria-label="Pen">${icon('pencil')}</button>
    <button class="tool${env.T().active&&!env.T().erase&&env.T().tool==='hl'?' on':''}"  data-a="hl"   title="Highlighter" aria-label="Highlighter">${icon('highlighter')}</button>
    <button class="tool danger${env.T().erase?' on':''}" data-a="erase" title="Eraser" aria-label="Eraser">${icon('eraser')}</button>
    <div class="tool-sep"></div>
    <div class="swatches">${env.paletteFor(env.T().tool).map(c=>
      `<span class="sw${env.T().color===c?' on':''}" data-c="${c}" style="background:${c}"></span>`).join('')}</div>
    <div class="tool-sep"></div>
    <div class="size-picker">${env.PencilFX().SIZE_ORDER.map(k=>
      `<button class="size-dot${env.T().sizeKey===k?' on':''}" data-sz="${k}" title="${k==='S'?'Small':k==='M'?'Medium':'Large'}" aria-label="${k==='S'?'Small':k==='M'?'Medium':'Large'} size"></button>`).join('')}</div>
    <div class="tool-sep"></div>
    <button class="tool" data-a="note" title="Sticky note" aria-label="Sticky note">${icon('sticky-note')}</button>
    <button class="tool" data-a="undo" title="Undo" aria-label="Undo">${icon('rotate-ccw')}</button>
    <button class="tool" data-a="clear" title="Clear this question" aria-label="Clear this question">${icon('trash')}</button>
    ${env.penSeen()?`<div class="pen-badge">${icon('pencil','icon-sm')} pencil</div>`:''}`;
  rail.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>railAction(b.dataset.a,env));
  rail.querySelectorAll('[data-c]').forEach(s=>s.onclick=()=>{
    env.T().color=s.dataset.c; env.toolColor()[env.T().tool]=env.T().color;
    env.T().erase=false; env.T().active=true; buildRail(env); env.syncInkMode();
  });
  rail.querySelectorAll('[data-sz]').forEach(b=>b.onclick=()=>{
    env.T().sizeKey=b.dataset.sz; try{localStorage.setItem('accsap12.inksize',env.T().sizeKey);}catch(_){}
    buildRail(env);
  });
  return rail;
}

function selectTool(t,env){
  if(env.T().tool!==t){ env.toolColor()[env.T().tool]=env.T().color; env.T().tool=t; env.T().color=env.toolColor()[t]||env.paletteFor(t)[0]; }
  env.T().erase=false; env.T().active=true;
}
function railAction(a,env){
  if(a==='min'){ env.disarmAutoMinimize(); env.railMin(true); return; }
  if(a==='expand'){ env.railMin(false); return; }
  if(a==='automin'){
    env.T().autoMin=!env.T().autoMin;
    try{localStorage.setItem('accsap12.autominimize',env.T().autoMin?'1':'0');}catch(_){}
    if(env.T().autoMin) env.armAutoMinimize(); else env.disarmAutoMinimize();
    buildRail(env); return;
  }
  if(a==='pen'||a==='hl'){
    if(env.T().active&&!env.T().erase&&env.T().tool===a){ env.T().active=false; }
    else selectTool(a,env);
  }
  else if(a==='erase'){ env.T().erase=!env.T().erase; env.T().active=env.T().erase||env.T().active; }
  else if(a==='note'){ addSticky(env); }
  else if(a==='undo'){
    const q=env.currentQ(); if(!q)return;
    const keys=Object.keys(env.INK()).filter(k=>k.startsWith(q.id+':'));
    let best=null,bt=-1;
    keys.forEach(k=>{ const s=env.INK()[k]; if(s.length&&s.length>bt){bt=s.length;best=k;} });
    if(best){ env.INK()[best].pop(); if(!env.INK()[best].length)delete env.INK()[best]; env.saveInkSoon(); env.repaintAll(); }
  }
  else if(a==='clear'){
    const q=env.currentQ(); if(!q)return;
    if(!confirm('Clear all ink and notes on this question?'))return;
    Object.keys(env.INK()).filter(k=>k.startsWith(q.id+':')).forEach(k=>delete env.INK()[k]);
    delete env.NOTES()[q.id];
    env.saveInkNow(); env.saveJSON(env.NOTE_KEY(),env.NOTES()); env.repaintAll();
  }
  buildRail(env); env.syncInkMode(); env.armAutoMinimize();
}

function palette(tool,hl,ink){ return tool==='hl'?hl:ink; }

/* Moved from the page in E1, part 7i, each as it stood (undoing the renames gives back the shell's text exactly), handed
   PEN_ENV: the rail minimised after a still pen and on demand, a host's sticky notes, the rail drawn again, the pen's mode on
   each host, whether the pencil's tools are offered, and the rail shown only on a question with the tools on. autoMinTimer
   stays the page's (verify-polish reads it), reached through env's getter and setter. */
function armAutoMinimize(env){
  env.disarmAutoMinimize();
  if(!env.T().autoMin||env.T().min) return;
  env.autoMinTimer=env.PencilFX().armAutoMinimize(2400,()=>{ if(env.T().autoMin&&!env.T().min) env.railMin(true); });
}

function disarmAutoMinimize(env){ if(env.autoMinTimer){ clearTimeout(env.autoMinTimer); env.autoMinTimer=null; } }

function railMin(v,env){ env.T().min=v; if(!v)env.T().active=env.T().active;
  try{localStorage.setItem('accsap12.railmin',v?'1':'0');}catch(_){}
  if(v){env.T().active=false;env.syncInkMode();} env.buildRail(); }

function attachNotes(host,qid,env){
  if(!host||host.__notes)return;
  host.__notes=qid; host.classList.add('ink-host');
  const layer=document.createElement('div');
  layer.className='note-layer'; host.appendChild(layer);
  host.__noteLayer=layer;
  env.drawNotes(host,qid);
}

function drawNotes(host,qid,env){
  const layer=host.__noteLayer; if(!layer)return;
  layer.innerHTML='';
  (env.NOTES()[qid]||[]).forEach(n=>layer.appendChild(env.buildSticky(host,qid,n)));
}

function refreshRail(env){ if(document.getElementById('rail')) env.buildRail(); }

function syncInkMode(env){
  document.querySelectorAll('.ink-host').forEach(h=>{ if(env.T().active&&h.__make)h.__make(); h.classList.toggle('ink-on',env.T().active); });
}

function pencilOn(env){ return env.displaySettings().pencil==='on'; }

function syncRailShown(env){
  const rail=document.getElementById('rail'); if(!rail) return;
  rail.classList.toggle('hidden',env.S().screen!=='quiz'||!env.pencilOn());
  if(!env.pencilOn()&&(env.T().active||env.T().erase)){ env.T().active=false; env.T().erase=false; env.syncInkMode(); env.buildRail(); }
}

root.Rail = { buildRail, railAction, selectTool, buildSticky, addSticky, palette, armAutoMinimize, disarmAutoMinimize, railMin, attachNotes, drawNotes, refreshRail, syncInkMode, pencilOn, syncRailShown };

})(typeof window !== 'undefined' ? window : this);
