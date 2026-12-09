/* ═════════════════════════════════════════════
   heroheart.js — the 3D heart on Home: built once, then moved and woken on every visit (docs/ROADMAP.md, E1).

   This was app/systole.html's mountHeroHeart3d(); the page keeps that name as one line, handing in HERO_HEART_ENV:

     mount(env)   with no slot on the screen, stops the heart's loop and keeps it; with the heart already built, moves its
                  canvas into the slot and wakes it, allocating nothing; without Heart3D yet, loads it and mounts again;
                  otherwise builds it once on a canvas of its own, and falls back to the photograph when there is no
                  WebGL2.

   env: Heart3D() (or undefined), load() (the page's loadHeart3d: a promise of whether Heart3D is now there), S(),
   heart() and setHeart() (heroHeart3d), canvas() and setCanvas() (heroHeart3dCanvas; the page keeps both, which
   verify-heroart reads), heroCurrentKind(), heroCutaway(), and the page's applyHeroLesion, paintHeroScanCredit,
   syncHomeMotion, heroLoadScan and remount (mountHeroHeart3d, for a restored context or a module just loaded).

   Since roadmap E1, part 7t, it is also the rest of Home's heart: the page's setHeroLesion, applyHeroLesion,
   toggleHeroMechanics, mountHero, startHeroRotation, heroLoadScan, paintHeroScanCredit, toggleHeroCredit,
   setHeroBeatRate and paintHeroLabel are setLesion, applyLesion, toggleMechanics, mountHero, startRotation, loadScan,
   paintCredit, toggleCredit, setBeatRate and paintLabel, over HERO_ENV (described where they stand, below).

   As the page had it:

   Same identity-checked mount pattern as the lab heart (see mountLabHeart) —
   a screen-change render() can replace this canvas node out from under a
   running instance, so we compare nodes, not just check truthiness. Falls
   back to the photograph, already in the markup and already painted, if
   WebGL2 is missing.

   It draws: document and window are the browser's. ES2015 and optional chaining, as the page uses; Safari 13.4 is the
   floor (README). Held by tests/verify-heroheart-pure.js, over a slot and a Heart3D written there.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function mount(env){
  const Heart3D=env.Heart3D();
  const slot=document.getElementById('heroHeart3dSlot');
  /* Not on a screen that has a slot — the home markup is gone. The instance
     stays alive with its context; only the render loop stops, because a rAF
     loop drawing into a detached canvas is a frame budget spent on nothing. */
  if(!slot){ if(env.heart()) env.heart().stop(); return; }
  /* NO TEST CONTEXT FIRST. This asked hasWebGL2(), which made a throwaway
     canvas and a WebGL2 context just to see if one could be had, and then
     Heart3D.create asked again on the real canvas: two contexts per launch,
     the first measured at 0.04 s with the CPU slowed 4x, and a slot of WebKit's sixteen held
     until it was collected. create() returns null when there is no WebGL2,
     and that is handled below exactly as the test's "no" was. */
  /* THE FIRST DRAW WAITS FOR THE MODULE. The split build ships Heart3D on demand (scripts/build-pwa.js, HEART3D_SRC):
     until it is in, the photograph stays, and once it is, the heart is mounted again through the page, which mounts
     only while Home's slot is on the screen. A module that cannot be had leaves the photograph, as before. */
  if(typeof Heart3D==='undefined'){
    document.getElementById('heroHeart')?.classList.remove('heart-3d-active');
    if(env.load) env.load().then(function(ok){ if(ok) env.remount(); });
    return;
  }
  /* THE HEART IS ALREADY BUILT: move it and wake it. This is the path taken on
     every visit home after the first, and it allocates nothing. */
  if(env.heart()&&env.canvas()){
    if(env.canvas().parentNode!==slot) slot.appendChild(env.canvas());
    const darkNow=document.documentElement.getAttribute('data-theme')==='dark'
      || (!document.documentElement.hasAttribute('data-theme')
          && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    env.heart().setDark(darkNow);
    env.heart().setRhythm(env.heroCurrentKind()||'sinus');
    env.heart().setMode(env.heroCutaway()?'cutaway':'whole');
    env.heart().setAutoRotate(false);
    env.applyHeroLesion();
    env.heart().start();
    document.getElementById('heroHeart')?.classList.add('heart-3d-active');
    env.paintHeroScanCredit();
    env.syncHomeMotion();
    return;
  }
  /* First mount of the page, or a rebuild after a genuinely lost context. The
     canvas is made here rather than in the markup precisely so that render()
     cannot replace it. */
  const cv=document.createElement('canvas');
  /* KEEPS THE ID THE MARKUP USED TO CARRY. The element moved from the template
     into script, but #heroHeart3d is a contract: verify-heroart samples the
     pixels through it to prove the specimen style really rendered, and nothing
     else in the app should have to learn a new name for the same canvas. */
  cv.id='heroHeart3d';
  slot.appendChild(cv);
  const dark=document.documentElement.getAttribute('data-theme')==='dark'
    || (!document.documentElement.hasAttribute('data-theme')
        && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  env.setHeart(Heart3D.create(cv,{rhythm:env.heroCurrentKind()||'sinus',mode:env.heroCutaway()?'cutaway':'whole',dark,
    /* Mechanistic: anatomical tissue, coronaries as relief, and the conduction
       system drawn as a source with the depolarisation front travelling it.
       See the style's own comment in src/core/heart3d.js — the current is the
       module's existing wave, not an effect added for the look of it. */
    style:'mechanistic',
    /* THE MESH IS NO LONGER THE COARSE ONE. [40,52,32] was chosen when this
       was a 92px mark in the corner, where nobody could see a facet. At the
       size it is drawn now the low mesh showed as flat planes across the
       ventricular wall, and the coronary tree — seventeen vessels since the
       branches were added — was landing on a surface too blocky to sit on.
       Roughly 2.6x the cells and about a third of a second at mount, which
       happens once, behind the splash — or did, until the mesh was baked at
       build time on this same grid: HERO_RES in scripts/heart-bake.js is the
       one number both read. */
    resolution:[58,76,48], distance:26, yaw:0.32, pitch:0.10,
    /* STILL, AND BEATING (the owner's choice, December 2026). The heart no longer turns: it is held at this
       anterior view, the coronaries toward the reader, and what moves is the heart itself, beating at the
       rhythm shown. Each frame's contraction (the cycle's v, 0 relaxed to 1 fully contracted) is handed to the
       slot as --pulse, which the glow behind it swells with (home.css), so the glow beats with the muscle,
       not on a timer of its own. Written only when it changes by a visible amount. */
    autoRotate:false,
    onCycle:function(c){
      const slot=cv.parentNode; if(!slot||!slot.style) return;
      const v=Math.round(Math.max(0,Math.min(1,c&&c.v||0))*50)/50;
      if(v!==cv._pulse){ cv._pulse=v; slot.style.setProperty('--pulse',String(v)); }
    },
    /* Clearing both handles matters as much as showing the fallback: the
       identity guard at the top of this function returns early while a stale
       instance is still assigned to this canvas, so without nulling them a
       restore could not re-mount even when asked. */
    /* A lost context cannot be revived by re-attaching its canvas, so this
       drops the canvas too and the next mount builds a new one. It is the only
       path that gives the hero a second context (ambient mode builds one heart
       of its own, once), and it fires when the GPU resets or iPadOS reclaims
       memory — not on navigation. */
    onLost:function(){
      if(env.canvas()&&env.canvas().parentNode) env.canvas().remove();
      env.setHeart(null); env.setCanvas(null);
      const mechanics=document.getElementById('heroMechanics'); if(mechanics)mechanics.disabled=true;
      document.getElementById('heroHeart')?.classList.remove('heart-3d-active');

      env.paintHeroScanCredit();
    },
    onRestored:function(){
      if(env.S().screen==='home') env.remount();
    }}));
  if(!env.heart()){
    cv.remove();
    const mechanics=document.getElementById('heroMechanics'); if(mechanics)mechanics.disabled=true;
    document.getElementById('heroHeart')?.classList.remove('heart-3d-active');
    return;
  }
  env.setCanvas(cv);
  const mechanics=document.getElementById('heroMechanics'); if(mechanics)mechanics.disabled=!env.heart();
  cv.style.pointerEvents='none';           // decorative — never eats a home-screen scroll
  document.getElementById('heroHeart')?.classList.add('heart-3d-active');
  env.applyHeroLesion();
  env.syncHomeMotion();
  env.heroLoadScan(env.heart());
}

/* ── Home's heart, its strip and its menu (roadmap E1, part 7t): app/systole.html's setHeroLesion(), applyHeroLesion(),
   toggleHeroMechanics(), mountHero(), startHeroRotation(), heroLoadScan(), paintHeroScanCredit(), toggleHeroCredit(),
   setHeroBeatRate() and paintHeroLabel(), moved as they stood, with whether the scan's credit is open (heroCreditOpen),
   which only these read. The page keeps each name as one line over HERO_ENV: the page's lets heroLesion, heroCutaway,
   heroMon, heroHeart3d, heroRotateTimer and heroCurrentKind by getter and setter (browser suites read and set them
   from inside the page); S, duoView, RHYTHMS, PHYSIO_LESIONS, ECGMonitor, HeroRhythm, MedicalHeart and Circulation
   (undefined until loaded) by getter; e as itself; and an arrow into each page name called, so verify-home's
   replacement of toggleHeroMechanics is still the one reached. These read the document, the window, storage and the
   network as the page did. ── */
let heroCreditOpen=false;
function setLesion(id,env){
  env.heroLesion=env.PHYSIO_LESIONS.some(x=>x[0]===id)?id:'normal';
  try{ localStorage.setItem('accsap12.herolesion',env.heroLesion); }catch(_){}
  env.applyHeroLesion();
}
function applyLesion(env){
  if(!env.heroHeart3d||!env.heroHeart3d.setLesion) return;
  if(env.heroLesion!=='normal'&&typeof env.Circulation==='undefined'){
    env.heroHeart3d.setLesion(null);
    const load=env.loadCirculation();
    if(load) load.then(()=>{ if(typeof env.Circulation!=='undefined') env.applyHeroLesion(); });
    return;
  }
  try{ env.heroHeart3d.setLesion(env.heroLesion==='normal'?null:env.Circulation.heartSpec(env.heroLesion)); }catch(_){ env.heroHeart3d.setLesion(null); }
}
function toggleMechanics(env){
  if(!env.heroHeart3d)return;
  env.heroCutaway=!env.heroCutaway;
  env.heroHeart3d.setMode(env.heroCutaway?'cutaway':'whole');
  const button=document.getElementById('heroMechanics');
  if(button){button.setAttribute('aria-pressed',String(env.heroCutaway));button.classList.toggle('is-active',env.heroCutaway);}
}
function mountHero(env){
  env.mountPearlCurrent();
  env.pearlWatch();
  env.mountBullseye();
  env.duoShow(env.duoView);
  if(env.heroMon){ env.heroMon.destroy(); env.heroMon=null; }
  if(env.heroRotateTimer){ clearInterval(env.heroRotateTimer); env.heroRotateTimer=null; }
  const cv=document.getElementById('heroECG');
  if(!cv){
    env.syncHomeMotion();
    return;
  }
  env.heroCurrentKind=env.heroRhythm();
  /* Read the accent off the page rather than hard-coding mint, so the strip is
     the same colour as the greeting above it under every theme. render() remounts
     the hero on a theme change, so a fresh read here is all it takes to follow. */
  const heroAccent=getComputedStyle(document.documentElement).getPropertyValue('--hero-accent').trim();
  env.heroMon=new env.ECGMonitor(cv,{kind:env.heroCurrentKind,speed:0.12,amp:34,lineWidth:2,color:heroAccent,onSample:env.MedicalHeart.sample,onFrame:env.MedicalHeart.draw});
  env.paintHeroLabel(env.heroCurrentKind);
  env.syncHomeMotion();
  return;
}
/* Extracted so visibilitychange can restart exactly what mountHero started.
   Two hand-copied interval bodies would drift the moment either changed. */
function startRotation(env){
  return setInterval(()=>{
    env.heroCurrentKind=env.HeroRhythm.nextInPlaylist(env.heroCurrentKind);
    env.heroMon.setRhythm(env.heroCurrentKind);
    if(env.heroHeart3d) env.heroHeart3d.setRhythm(env.heroCurrentKind);
    env.setHeroBeatRate(env.heroCurrentKind);
    env.paintHeroLabel(env.heroCurrentKind);
  },11000);
}
/* THE SCANNED HEART. "Realistic Human Heart" by neshallads, CC BY 4.0, baked by
   scripts/prep-glb.js into this app's anatomy so it beats on the same clock as
   the procedural one. Only the split build ships it (scripts/build-pwa.js sets
   HEART_SCAN_BASE and copies assets/heart-scan/ beside the app); the single
   file has no URL to fetch it from and keeps the procedural heart. It loads
   after the first paint, and any failure leaves the procedural heart turning.

   The credit is the licence's condition, not decoration. It is painted from
   the manifest the scan was loaded with, and offered only while the scan is
   what is drawn: an info button in the hero's tools, which opens the full
   credit (work, author, source, licence) in place. CC BY asks for attribution
   in a manner reasonable for the medium; a one-tap credit on the model it
   names is that, the way a map credits its tiles (tests/verify-pwa.js). */
function loadScan(h,env){
  const base=window.HEART_SCAN_BASE;
  if(!base||!h||h.hasScan()) return;
  fetch(base+'heart-scan.json').then(r=>{ if(!r.ok) throw new Error('heart-scan.json '+r.status); return r.json(); })
    .then(man=>{
      const t=man.textures||{};
      return h.loadScan({manifest:man,bin:base+'heart-scan.bin',base:base+t.base,normal:base+t.normal,mr:base+t.mr});
    })
    .then(credit=>{
      /* The instance may have been lost and replaced while this loaded; a scan
         belongs to the context it was uploaded to. */
      if(!credit||h!==env.heroHeart3d) return;
      h.setModel('scan');
      env.paintHeroScanCredit();
    })
    .catch(err=>{ console.warn('heart scan not loaded; keeping the procedural heart:', err&&err.message); });
}
function paintCredit(env){
  const el=document.getElementById('heroScanCredit'), btn=document.getElementById('heroCreditBtn'); if(!el) return;
  const c=env.heroHeart3d&&env.heroHeart3d.model()==='scan'&&env.heroHeart3d.scanCredit();
  if(!c){ el.hidden=true; el.textContent=''; if(btn){btn.hidden=true;btn.setAttribute('aria-expanded','false');} return; }
  const author=String(c.author||'').replace(/\s*\(.*\)\s*$/,'');
  const lic=/CC-BY-4\.0/i.test(c.license||'')?'CC BY 4.0':String(c.license||'').replace(/\s*\(.*\)\s*$/,'');
  el.innerHTML='3D heart adapted from <a href="'+env.e(c.source||'')+'" target="_blank" rel="noopener">\u201c'+env.e(c.title||'')+'\u201d</a> by '
    +env.e(author)+', <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">'+env.e(lic)+'</a>';
  if(btn){ btn.hidden=false; btn.setAttribute('aria-expanded',String(heroCreditOpen)); }
  el.hidden=!heroCreditOpen;
}
function toggleCredit(env){
  heroCreditOpen=!heroCreditOpen; env.paintHeroScanCredit();
  const menu=document.getElementById('heroMenu'), credit=document.getElementById('heroScanCredit');
  if(menu&&credit&&!credit.hidden) menu.scrollTop=Math.max(menu.scrollTop,credit.offsetTop+credit.offsetHeight+4-menu.clientHeight);
}
/* the fallback SVG's CSS beat animation is keyed to a fixed 1.1s regardless
   of what's on the trace — sync its duration to the rhythm actually showing,
   so a 150bpm flutter doesn't beat at the same rate as 44bpm bradycardia. */
function setBeatRate(kind,env){
  const hr=(env.RHYTHMS[kind]||{}).hr;
  const beatEl=document.querySelector('#heroHeart .h-beat');
  if(beatEl) beatEl.style.animationDuration=env.HeroRhythm.beatDurationMs(hr)+'ms';
}
function paintLabel(kind,env){
  const el=document.getElementById('heroRhythmLabel');
  if(!el) return;
  const r=env.RHYTHMS[kind]; if(!r) return;
  el.classList.remove('anim-in'); void el.offsetWidth; el.classList.add('anim-in');
  // The rate and its unit wrap as one: a narrow column broke "68 / bpm" apart.
  const rate=document.createElement('span'); rate.className='nb'; rate.textContent=r.hr+' bpm';
  el.replaceChildren(r.name, ...(r.hr?[' · ',rate]:[]));
  env.setHeroBeatRate(kind);
}

root.HeroHeart = { mount, setLesion, applyLesion, toggleMechanics, mountHero, startRotation, loadScan, paintCredit, toggleCredit, setBeatRate, paintLabel };

})(typeof window !== 'undefined' ? window : this);
