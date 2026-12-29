/* ═════════════════════════════════════════════
   figviewer.js — the figure viewer: one figure or a set, opened over the page (docs/ROADMAP.md, E1).

   This was app/systole.html's openFigures(list, index); the page keeps that name as one line, handing in FIG_VIEWER_ENV.
   E1 part 7k brought figMeasure, openFigure, openFigureFrom and openQuestionFigures here too (measure, openOne, openFrom,
   openQuestion, below), each a line in the page:

     open(list, index, env)   closes a peek, keeps the items that have a src, and opens PhotoSwipe at the index (held to
                              the list) once the library and every figure's size are in. A second open before the first
                              is ready replaces it, and the first resolves null. A figure that would not load is shown as
                              the message, not handed to the library. The bar gets − and +, the zoom readout and Fit; the
                              root a caption with its source and the gestures' hint; the keys +, − and 0 zoom as a browser
                              does. The page beneath is held still while it is open. Resolves the viewer, or null.

   env: figPs() and setFigPs() (the open viewer, or the ticket of one opening: the page keeps it, and verify-chatfigs and
   verify-apexpage read it), closePeek, syncHomeMotion, figLib (PhotoSwipe, loaded), figMeasure (a figure's size, or
   broken), figZoomBy, figFit and figSyncZoom (src/ui/figzoom.js, through the page's names), calipers(ps) (src/ui/figcalipers.js; optional), step() (FIG_STEP), err()
   (FIG_ERR), e (the page's escaper) and toast; and, for the three ways one opens, openFigures (an arrow into the page's
   name), FigZoom, QBYID, IMGS, S, figLabel and figsHeld (the figures not to be seen before the answer).

   document and requestAnimationFrame are the browser's. ES2015; Safari 13.4 is the floor (README). Held by
   tests/verify-figviewer-pure.js, over a PhotoSwipe written there; tests/verify-figzoom.js opens the real one.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const BACKGROUND='#navbar,#shell,#focusExit,#aiFab';
let background=null;
let modalCount=0;
/* The status bar's height in pixels, by which figviewer.css moves the viewer's bar down (--sat). A custom property reads
   back as its text, an env() or a max(), so it is measured on an element. Asked at each layout, as a turn changes it. */
function topInset(){
  const probe=document.createElement('div');
  probe.style.cssText='position:fixed;visibility:hidden;padding-top:var(--sat,0px)';
  document.body.appendChild(probe);
  const px=parseFloat(getComputedStyle(probe).paddingTop)||0;
  probe.remove();
  return px;
}
function holdBackground(){
  if(modalCount++>0)return;
  background=Array.from(document.querySelectorAll(BACKGROUND),el=>{
    const record=[el,el.getAttribute('inert'),el.getAttribute('aria-hidden')];
    el.setAttribute('inert','');
    el.setAttribute('aria-hidden','true');
    return record;
  });
}
function releaseBackground(){
  if(--modalCount>0)return;
  for(const [el,inert,hidden] of background){
    if(inert===null)el.removeAttribute('inert'); else el.setAttribute('inert',inert);
    if(hidden===null)el.removeAttribute('aria-hidden'); else el.setAttribute('aria-hidden',hidden);
  }
  background=null;
}

function open(list,index,env,trigger){
  const opener=trigger||document.activeElement;
  env.closePeek();
  const items=(list||[]).filter(it=>it&&it.src);
  if(!items.length) return Promise.resolve(null);
  const at=Math.max(0,Math.min(items.length-1,index||0));
  const ticket={};
  env.setFigPs(ticket);   /* a second open before this one is ready replaces it */
  env.syncHomeMotion();
  return Promise.all([env.figLib(),Promise.all(items.map(env.figMeasure))]).then(([PhotoSwipe,data])=>{
    if(env.figPs()!==ticket) return null;
    const ps=new PhotoSwipe({
      /* A figure that would not load is shown as the message, not handed to
         the library to find out again: WebKit's decode() of a missing image
         resolves, so the library calls it loaded and draws an empty box. */
      dataSource:data.map(d=>d.broken
        ?{html:'<div class="pswp__error-msg-container figv-err"><div class="pswp__error-msg">'+env.err()+'</div></div>',
          caption:d.caption||'',source:d.source||'',broken:true}
        :{src:d.src,width:d.width,height:d.height,alt:d.caption||'Figure',
          caption:d.caption||'',source:d.source||'',element:d.element||null}),
      index:at,
      bgOpacity:.94, spacing:.08, loop:false, paddingFn:()=>({top:56+topInset(),bottom:96,left:12,right:12}),
      initialZoomLevel:'fit',
      /* A tap: to the picture's own pixels when fitting shrank it (a
         Braunwald legend is six-point type, and sharp is not legible), or to
         twice the fit when it was already whole at its own size. */
      secondaryZoomLevel:z=>Math.max(1,z.fit*2),
      maxZoomLevel:z=>Math.max(3,z.fit*6),
      imageClickAction:'zoom', bgClickAction:'close', doubleTapAction:'zoom',
      /* On a touch screen a tap anywhere comes here. On the picture it
         magnifies, as a click does; anywhere else it closes. */
      tapAction:function(pt,ev){
        const t=ev&&ev.target;
        if(t&&t.classList&&t.classList.contains('pswp__img')){ if(this.currSlide) this.currSlide.toggleZoom(pt); }
        else this.close();
      },
      zoom:false, closeTitle:'Close figure', arrowPrevTitle:'Previous figure', arrowNextTitle:'Next figure',
      indexIndicatorSep:' of ',
      errorMsg:env.err(),
      mainClass:'figv-ps', returnFocus:false,
      showHideAnimationType:data[at].element&&!data[at].broken?'zoom':'fade'
    });
    ps.on('uiRegister',()=>{
      const btn=(name,order,label,html,act)=>ps.ui.registerElement({name,order,isButton:true,appendTo:'bar',
        title:label,ariaLabel:label,html,onClick:()=>act(ps)});
      btn('figv-out',8,'Zoom out','<span class="figv-glyph" aria-hidden="true">−</span>',p=>env.figZoomBy(p,1/env.step()));
      ps.ui.registerElement({name:'figv-pct',order:9,isButton:false,appendTo:'bar',html:'100%',
        onInit:(el,p)=>{ el.setAttribute('aria-live','off');
          const show=()=>env.figSyncZoom(p);
          /* Taps and gestures call PhotoSwipe directly. Read their new level
             in the next frame; our own buttons synchronize it immediately. */
          p.on('zoomPanUpdate',show); p.on('change',show); p.on('beforeZoomTo',()=>requestAnimationFrame(show)); }});
      btn('figv-in',10,'Zoom in','<span class="figv-glyph" aria-hidden="true">+</span>',p=>env.figZoomBy(p,env.step()));
      /* The time calipers (src/ui/figcalipers.js), where the page lends them. */
      const cal=env.calipers&&env.calipers(ps);
      if(cal) ps.ui.registerElement({name:'figv-cal',order:7,isButton:true,appendTo:'bar',title:'Calipers',ariaLabel:'Calipers',
        html:'<span class="figv-glyph figv-calglyph" aria-hidden="true"></span>',onInit:el=>el.setAttribute('aria-pressed','false'),onClick:()=>cal.toggle()});
      btn('figv-fit',11,'Fit to screen','<span class="figv-glyph figv-fitword" aria-hidden="true">Fit</span>',env.figFit);
      ps.ui.registerElement({name:'figv-cap',order:12,isButton:false,appendTo:'root',tagName:'figcaption',
        onInit:(el,p)=>{
          const show=()=>{ const d=p.currSlide&&p.currSlide.data||{};
            el.hidden=!d.caption;
            el.innerHTML=d.caption?env.e(d.caption)+(d.source?`<span>${env.e(d.source)}</span>`:''):'';
            p.element.setAttribute('aria-label',d.caption||'Figure'); };
          p.on('change',show); }});
      ps.ui.registerElement({name:'figv-hint',order:13,isButton:false,appendTo:'root',
        html:'tap to magnify · pinch or scroll to zoom · swipe for the next · swipe down or tap outside to close'});
    });
    /* The pairs a browser already trains people to expect for zoom. */
    ps.on('keydown',ev=>{
      const k=ev.originalEvent&&ev.originalEvent.key;
      if(k==='+'||k==='='){ ev.preventDefault(); env.figZoomBy(ps,env.step()); }
      else if(k==='-'||k==='_'){ ev.preventDefault(); env.figZoomBy(ps,1/env.step()); }
      else if(k==='0'){ ev.preventDefault(); env.figFit(ps); }
    });
    let held=false;
    ps.on('bindEvents',()=>{
      ps.element.setAttribute('aria-modal','true');
      holdBackground(); held=true;
    });
    ps.on('destroy',()=>{
      if(held){ releaseBackground(); held=false; }
      if(env.figPs()===ps){
        env.setFigPs(null);
        if(opener&&opener.isConnected&&!opener.closest('[inert]')) opener.focus({preventScroll:true});
      }
      if(!env.figPs()) document.body.classList.remove('peek-locked');
      env.syncHomeMotion();
    });
    env.setFigPs(ps);
    /* The page beneath must not scroll under the overlay: a drag that moves the
       page while the picture stays still is exactly what "stuck" feels like. */
    document.body.classList.add('peek-locked');
    ps.init();
    return ps;
  },err=>{
    if(env.figPs()===ticket) env.setFigPs(null);
    env.syncHomeMotion();
    if(typeof env.toast==='function') env.toast(err&&err.message?err.message:'The figure could not be opened');
    return null;
  });
}

/* Moved from the page in E1, part 7k, each as it stood (undoing the renames gives back the shell's text exactly): a
   figure's size measured before PhotoSwipe lays its slide out, one figure opened, the figures around a tapped one, and a
   question's figures from the expand button on each card. The last three are handed FIG_VIEWER_ENV, whose openFigures is an
   arrow into the page's name, so the viewer opened is the one the page's openFigures() opens. */
function measure(it){
  const known=it.element&&it.element.tagName==='IMG'?it.element:it.element&&it.element.querySelector('img');
  if(known&&known.complete&&known.naturalWidth&&(known.currentSrc||known.src)===it.src)
    return Promise.resolve(Object.assign({},it,{width:known.naturalWidth,height:known.naturalHeight}));
  return new Promise(res=>{
    const im=new Image(); let done=0;
    const fin=ok=>{ if(done++) return; res(Object.assign({},it,ok&&im.naturalWidth
      ?{width:im.naturalWidth,height:im.naturalHeight}:{width:1200,height:900,broken:true})); };
    im.onload=()=>fin(true); im.onerror=()=>fin(false);
    setTimeout(()=>fin(im.complete&&im.naturalWidth>0),8000);
    im.src=it.src;
  });
}

function openOne(src,caption,source,env){
  if(!src) return Promise.resolve(null);
  return env.openFigures([{src,caption,source}],0);
}

function openFrom(el,env){
  if(!el) return Promise.resolve(null);
  const g=env.FigZoom().gather(el);
  return env.openFigures(g.items,g.at,el);
}

function openQuestion(qid,i,ev,trigger,env){
  if(ev){ ev.stopPropagation(); ev.preventDefault(); }
  const q=env.QBYID()[qid]; const src=q&&env.IMGS()[q.id];
  if(!src||!src.length) return Promise.resolve(null);
  /* The commentary's figures are not to be paged to before the answer; every figure keeps its place in the whole list. */
  const held=env.figsHeld(q), shown=src.map((u,j)=>j).filter(j=>!held.includes(j));
  if(!shown.includes(i)) return Promise.resolve(null);
  const cards={}; document.querySelectorAll('.fig-card').forEach(c=>{ cards[c.dataset.fig]=c; });
  return env.openFigures(shown.map(j=>({src:src[j],caption:env.figLabel(q,j,src.length),
    source:'Question '+(env.S().screen==='mock'&&env.S().mock?env.S().mock.i+1:q.n),
    element:cards[j]&&cards[j].querySelector('.fig-img')})),shown.indexOf(i),trigger);
}

root.FigViewer = { open, measure, openOne, openFrom, openQuestion };

})(typeof window !== 'undefined' ? window : this);
