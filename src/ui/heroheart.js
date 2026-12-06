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

root.HeroHeart = { mount };

})(typeof window !== 'undefined' ? window : this);
