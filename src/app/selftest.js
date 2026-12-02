/* ═════════════════════════════════════════════
   selftest.js — the on-device self-test, #selftest (docs/ROADMAP.md, E1).

   This was app/systole.html's self-test section; the page keeps runSelfTest(), openSelfTest() and closeSelfTest() as one
   line each (verify-selftest calls them, and the boot hook and the hashchange listener open it), and hands in
   SELF_TEST_ENV once, by use(env), when the script loads:

     use(env)            the page's parts: IMGS() (the figures by question), closePeek, openFigure, icon and e.
     runSelfTest()       the checks, run one run after another (two at once tear each other's figures out of the viewer).
     openSelfTest()      the panel: running…, then each check's result, with Run again and Close; a second tap while it
                         runs does nothing.
     closeSelfTest()     takes the panel away, and #selftest off the address.

   As the page had it:

      The checks come to the device because the gap they cover is the device. The
   suites run a Linux build of WebKit at chosen sizes against invented figures;
   a figure-fit defect once clipped nearly every real figure on an 11-inch iPad
   in landscape while every suite passed. Open the app with #selftest and a few
   invariants run in the real engine, at the real size and orientation. They
   open real figures and measure what is drawn rather than recompute the sizing
   rule, which would agree with a wrong rule. Scheduling and answer keys are not
   here: those do not vary by device and are settled in Node.

   document, location, history, navigator, localStorage, indexedDB and the frame clock are the browser's. ES2015 with async
   functions; Safari 13.4 is the floor (README). Held by tests/verify-selftest-pure.js, over a page written there, and by
   tests/verify-selftest.js on the real one.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

let env=null;
function use(x){ env=x; }

const ST_SAMPLE=24;
const stFrame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));

/* EVERY figure, not one per question. A question can carry several and the
   later ones are not the same shape as the first — sampling only [0] quietly
   halved the bank the check could see. */
function stFigureUrls(){
  const out=[];
  try{ for(const id in env.IMGS()){ const l=env.IMGS()[id]; if(!l) continue;
    for(const u of l) if(typeof u==='string'&&u) out.push(u); } }catch(_){}
  return out;
}

/* THE ONE THAT BROKE. Opens real figures and measures the rendered rectangle
   against the frame — never recomputes the sizing rule, which would agree with
   a wrong one. */
async function stFiguresFit(){
  const urls=stFigureUrls();
  if(!urls.length) return {ok:null,detail:'this build carries no figures'};
  const step=Math.max(1,Math.floor(urls.length/ST_SAMPLE));
  let seen=0,missed=0,worst=0,worstAt='';
  for(let i=0;i<urls.length&&seen<ST_SAMPLE;i+=step){
    let ps=null;
    try{ env.closePeek(); ps=await env.openFigure(urls[i],'Self-test',''); }catch(_){}
    if(!ps||!ps.currSlide||ps.currSlide.data.broken){ missed++; continue; }
    /* Measured at rest: after the opening animation, which scales the figure
       out of nothing, and once the picture itself has loaded. A rectangle read
       mid-animation reported a 12px overflow on a figure that fits exactly. */
    await new Promise(res=>{ if(ps.opener&&ps.opener.isOpen) return res();
      ps.on('openingAnimationEnd',res); setTimeout(res,3000); });
    const content=ps.currSlide.content, img=content&&content.element;
    if(img&&!(img.complete&&img.naturalWidth)){
      await new Promise(res=>{ let done=0; const fin=()=>{ if(!done++) res(); };
        img.addEventListener('load',fin,{once:true});
        img.addEventListener('error',fin,{once:true});
        setTimeout(fin,4000); });
      await stFrame();
    }
    if(!img||!img.naturalWidth){ missed++; continue; }
    await stFrame();
    /* Fitted, the whole picture is inside the viewer: none of its edges past
       the overlay's. */
    const r=img.getBoundingClientRect(), box=ps.element.getBoundingClientRect();
    const over=Math.max(0,box.left-r.left,r.right-box.right,box.top-r.top,r.bottom-box.bottom);
    if(over>worst){ worst=Math.round(over); worstAt=img.naturalWidth+'x'+img.naturalHeight; }
    seen++;
  }
  try{ env.closePeek(); }catch(_){}
  if(!seen) return {ok:false,detail:missed+' figures could not be loaded — download them on this device first'};
  return {ok:worst<=1,
    detail:seen+' sampled · worst overflow '+worst+'px'+(worst>1?' on a '+worstAt+' figure':'')+
           (missed?' · '+missed+' unreachable':'')};
}

/* A sideways scrollbar is the other thing that only appears at a real width. */
function stNoSideways(){
  const d=document.documentElement, over=Math.round(d.scrollWidth-d.clientWidth);
  return {ok:over<=1,detail:over<=1?'nothing overflows the width':over+'px wider than the screen'};
}

/* The figures under an Apex answer used to arrive with no way to put them
   away. Shut-by-default is now the promise; this is where it is kept. */
function stFigStripShut(){
  const w=document.querySelector('.fig-strip');
  if(!w) return {ok:null,detail:'no Apex answer on screen to check'};
  return {ok:!w.classList.contains('open'),
    detail:w.classList.contains('open')?'it opened by itself':'arrives folded, as it should'};
}

/* Private browsing, an MDM profile, or a full disk all present as this, and
   all of them silently lose a morning of annotations. */
function stStorage(){
  try{
    const k='accsap12.selftest';
    localStorage.setItem(k,'1');
    const back=localStorage.getItem(k)==='1';
    localStorage.removeItem(k);
    const idb=typeof indexedDB!=='undefined';
    return {ok:back&&idb,detail:back?(idb?'readable and writable':'localStorage fine, IndexedDB missing')
                                   :'writes are not coming back'};
  }catch(e){ return {ok:false,detail:'storage refused: '+(e&&e.name||'error')}; }
}

/* Not a check — the context every other line has to be read against. */
function stEnv(){
  const ua=navigator.userAgent, w=innerWidth, h=innerHeight;
  const engine=/\bCriOS|Chrome\//.test(ua)?'Blink':(/Firefox\//.test(ua)?'Gecko':'WebKit');
  return {ok:null,detail:engine+' · '+w+'x'+h+' '+(w>h?'landscape':'portrait')+
    ' · dpr '+(devicePixelRatio||1)+' · '+stFigureUrls().length+' figures'};
}

const ST_CHECKS=[
  ['this device and orientation',stEnv],
  ['every figure fits the viewer at Fit',stFiguresFit],
  ['nothing scrolls sideways',stNoSideways],
  ['the Apex figures arrive folded',stFigStripShut],
  ['annotations can be saved here',stStorage],
];

async function runSelfTestNow(){
  const out=[];
  for(const [name,fn] of ST_CHECKS){
    let r; try{ r=await fn(); }catch(e){ r={ok:false,detail:'threw: '+(e&&e.message||e)}; }
    out.push({name:name,ok:r.ok,detail:r.detail});
  }
  return out;
}

/* SERIALISED, NOT DROPPED. The figure check drives a single shared viewer, so
   two overlapping runs have each other's images torn out by the other's
   env.closePeek() — which reports as figures being "unreachable" on a device where
   every one of them is fine. Queueing rather than refusing means a caller
   always gets a real answer: arriving on #selftest fires both the boot hook
   and the hashchange listener, and Run again is a button a finger can hit
   twice. */
let stQueue=Promise.resolve();
function runSelfTest(){
  stQueue=stQueue.then(runSelfTestNow,runSelfTestNow);
  return stQueue;
}

function renderSelfTest(rows,busy){
  const e=env.e, icon=env.icon;
  let el=document.getElementById('selftest');
  if(!el){ el=document.createElement('div'); el.id='selftest'; document.body.appendChild(el); }
  const real=rows.filter(r=>r.ok!==null), bad=real.filter(r=>!r.ok);
  el.innerHTML='<div class="st-card"><div class="st-head"><b>Self-test</b>'+
    '<button class="st-x" id="stClose" aria-label="Close">'+icon('x','icon-sm')+'</button></div>'+
    '<div class="st-rows">'+rows.map(r=>
      '<div class="st-row"><span class="st-dot '+(r.ok===null?'info':(r.ok?'pass':'fail'))+'">'+
      (r.ok===null?'i':(r.ok?'✓':'✗'))+'</span><span class="st-txt"><b>'+e(r.name)+'</b>'+
      '<span>'+e(r.detail||'')+'</span></span></div>').join('')+'</div>'+
    '<div class="st-foot"><span>'+(busy?'running…':
      (bad.length?bad.length+' of '+real.length+' failing':'all '+real.length+' holding here'))+
    '</span><button class="st-run" id="stRun"'+(busy?' disabled':'')+'>Run again</button></div></div>';
  const x=document.getElementById('stClose');
  if(x) x.onclick=closeSelfTest;
  const run=document.getElementById('stRun');
  if(run) run.onclick=openSelfTest;
}

function closeSelfTest(){
  const el=document.getElementById('selftest'); if(el) el.remove();
  if(location.hash==='#selftest'){
    try{ history.replaceState(null,'',location.pathname+location.search); }catch(_){}
  }
}

/* The queue above keeps runs from colliding; this keeps a second tap from
   throwing the panel back to "running…" over results that are already there. */
let stRunning=false;
async function openSelfTest(){
  if(stRunning) return;
  stRunning=true;
  renderSelfTest(ST_CHECKS.map(c=>({name:c[0],ok:null,detail:'…'})),true);
  try{
    const rows=await runSelfTest();
    renderSelfTest(rows,false);
  } finally { stRunning=false; }
}

root.SelfTest = { use, runSelfTest, runSelfTestNow, openSelfTest, closeSelfTest, renderSelfTest, ST_CHECKS };

})(typeof window !== 'undefined' ? window : this);
