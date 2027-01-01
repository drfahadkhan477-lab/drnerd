/* ═════════════════════════════════════════════
   home.js — the home screen's pages, as they leave app/systole.html one at a time (docs/ROADMAP.md, E1
   step 3). All three are here now: the Home page itself, with the hero and the pearl, the Brain page and
   the Labs page.

   They were buildHome(), buildLabs(), buildBrain(), buildBrainArt() with brainHash(), brainDendrites() and
   brainAxon(), and brainInfoHtml() in app/systole.html. They are here as functions of what they are given, so what
   the pages say can be held without a browser:

     homeHtml(S, CHAPTERS, kit)         the home screen: its three pages side by side, Home with doors to the other two
       S           read, never changed: sessionTotal, sessionCorrect, daily and homeLayout
       CHAPTERS    the bank's chapters, for how much of the bank is mastered
       kit         POOL, TOTAL_Q; the page's switches as they stand when it is drawn (atlas3D, atlasPaused,
                   atlasReading, heroCutaway); the two heart images, each a whole <img>
                   element with the build's slot in it (ATLAS_IMG, HERO_IMG: the build fills a slot in the
                   page only, and the split build finds each image by its element); dueQuestions(),
                   startedCount(), todayISO(), masteryFor(); the pearl's pearlNow(), pearlAll() and
                   pearlLadder(), which its handlers repaint with too; showHello(); buildBrain() and buildLabs(),
                   the page's lines over the two pages below, which draw them with what this one counted;
                   CH_COLORS, for the Mastery door's chapters; dailyHtml(), the question of the day's card
                   (src/app/dailyq.js); and nextStep(), the step the hero offers, or null (src/core/nextstep.js). The
                   page sets atlasReading from pearlNow() before it draws, and hands it over.

     greet(env)                         the hero's greeting for the hour on the reader's clock (TextKit.greeting)
     helloSeen(env)                     whether the welcome was dismissed on this device. TRUE when the record cannot be read,
                                        deliberately: if the dismissal cannot be remembered then showing the card would mean
                                        showing it on every launch for ever
     showHello(env)                     whether to welcome: only someone who genuinely has not used this yet, not yet
                                        welcomed, with an empty scheduler and an empty review log, not merely an unset flag;
                                        a state or a log that cannot be read is let be, as the page let it be
       env         what the three read of the page (the page's HOME_ENV), each asked when it is used: state() the page's S;
                   log() its LOG, or undefined where it has none; storage() localStorage; hour() the clock's hour;
                   greeting(h) TextKit.greeting. They were the page's greet(), helloSeen() and showHello() (E1 part 5d),
                   which the page keeps as one line each, and still hands the markup as showHello and greet in the kit.

     labsHtml(S, CHAPTERS, dueN, kit)   the Labs page's markup, as a string

       S           the page's state. Read, never changed: mock (a block in progress, if any)
       CHAPTERS    the bank's chapters: how many
       dueN        how many cards are due now, as buildHome() counted them for all three pages
       kit         what the page uses of the app, under the app's names:
                     REF       the reader's notes, or undefined where the app has none
                     Memory    what Apex remembers (src/core/memory.js), or undefined where it is not loaded
                     TOTAL_Q   how many questions the bank has
                     e, icon   the app's helpers
                     hearts    how many of Echo Studio's hearts are due
                     recent    what was last done here (src/core/labactivity.js), drawn under the study tools; with
                               nothing done there is no heading and no box

     brainHtml(S, CHAPTERS, CH_COLORS, dueN, seenN, covered, masteryPct, today, kit)
                                        the Brain page's markup
       S           read, never changed: srs, practice and examDate for each chapter's cards seen and due
       CHAPTERS, CH_COLORS   the chapters, a row each, in their accents
       dueN, seenN, covered, masteryPct, today
                   what buildHome() counted for all three pages: cards due, cards started, the share
                   started, the share mastered, and today's answers ({a, c})
       kit         POOL, TOTAL_Q, avgRetention(), masteryFor(ch), todayISO(), chInk, chIcon, e, icon, and
                   the page's own buildBrainArt() and brainInfoHtml(), below, which the Brain page draws
                   in that order: the art can lay the brain out anew, and the info reads that layout.

     THE HOME PAGE'S OWN (E1 part 5f). buildHome(), pearlNow() and avgRetention() came here too, with the three names
     only Home and the pearl's handlers write, which were the page's atlasReading, pearlCurrent and pearlPicked. The page
     keeps each function as one line over HOME_ENV and HOME_STATE, and the three names as views of HOME_STATE's fields,
     because pearlNext(), pearlOpen(), PEARL_FIT_ENV, syncHomeMotion() and the browser suites read and write them.
     homeState()                        { reading, current, picked }: whether Home has a pearl to read (true before the
                                        first drawing, as the page's let was), the pearl on Home, and the one Home chose
                                        itself (null when the reader asked for another)
     pearlNow(st, env)                  the pearl on Home: the one already up, or, where the notes have pearls, one picked by
                                        Pearl.pick (the first, if it cannot pick), kept as both the current and Home's own
                                        pick; with no notes, none, and no placeholder card
     avgRetention(env)                  the mean recall the Brain page leads with: the page's retentionSummary()'s percent
     home(st, env)                      the home screen: first whether there is a pearl to read, kept in st.reading, then
                                        homeHtml() over the state, the chapters and the page's Home kit, asked for after,
                                        so it holds the reading just decided
       env         the page's HOME_ENV, each asked when it is used: besides what greet() and the welcome read, pearlAll()
                   the page's harvested pearls; pearl() Pearl, or undefined where it is not loaded; pearlNow() the page's
                   pearlNow(); retention() its retentionSummary(); chapters() CHAPTERS; homeKit() the kit homeHtml()
                   reads (above), which stays the page's because the build fills the two heart images' slots in the page
                   only

     HOME'S MOTION (E1 part 4d). syncHomeMotion() came here, the page's decision whether Home's moving parts run; the
     page keeps it as one line over HOME_MOTION_ENV, which the screens' ENVs and the pager call by that name.
     syncMotion(env)                    Home is visible when it is the screen, its own page (0) is the one in view, the
                                        document is not hidden, no figure is open and Apex is not full; motion stops when
                                        it is paused or Reduce Motion is on. Then, in the page's order: the mechanical
                                        heart (MedicalHeart.sync) and the wallpaper (Wallpaper.sync) are told; the 3D
                                        anatomy heart is mounted once per slot (the split build's prepareHeroMesh, or
                                        mountHeroHeart3d with the slot marked); the pause button is labelled, pressed and
                                        hidden; the strip, the 3D heart and the pearl's trace are started or stopped; the
                                        rhythm's rotation is started once, or cleared
       env         the page's HOME_MOTION_ENV, each asked when it is used: S(), homePage(), figPs(), apexIsFull(),
                   atlasPaused(), atlas3D(), atlasReading(), reduced() (prefers-reduced-motion), doc(), win(),
                   MedicalHeart(), Wallpaper(), prefersSteampunk(), homeWallpaper(), themeIsDark(), mountHeroHeart3d(),
                   heroMon(), heroHeart3d(), pearlTrace(), rotateTimer() and setRotateTimer(v) (heroRotateTimer, which
                   mountHero() clears too, so it stays the page's), startHeroRotation(), and self(): the page's own
                   syncHomeMotion as it stands when asked, handed as the callback, so a suite that replaces it is still
                   the one called back

     THE BRAIN PAGE'S OWN (E1 part 5e). buildBrain(), buildBrainArt(), brainLayoutNow() and brainUnits() came here
     too, with the layout they keep, which was the page's brainArtL. The page keeps each name as one line over its
     BRAIN_ENV, and brainArtL as a view of BRAIN_STATE.art, because brainPick(), brainKey(), brainInfoHtml(), the live
     brain (BRAIN_LIVE_ENV, src/ui/brainlive.js) and two browser suites read it.
     brainState()                       { art }: the layout last worked out, { sig, L }, or null before there is one
     brainUnits(env)                    the neurons: ProgressStats.brain over the bank, the chapters, the schedule, the
                                        practice, today and BRAIN_PER
     brainLayout(st, env)               the brain's layout: worked out again by BrainMap.brainLayout only when what the
                                        neurons show (each section's state and recall, from the page's brainUnits())
                                        differs from st.art.sig, and kept in st.art; returned
     brainArt(env)                      brainArtHtml() over the chapters' accents and the page's art kit
     brainPage(env, dueN, seenN, covered, masteryPct, today)
                                        brainHtml() over the state, the chapters, their accents, those counts and the
                                        page's page kit
       env         the page's BRAIN_ENV, each asked when it is used: state() S; pool() POOL; chapters() CHAPTERS;
                   colors() CH_COLORS; today() todayISO(); per() BRAIN_PER; progressStats() ProgressStats; brainMap()
                   BrainMap, or undefined where it is not loaded; units() the page's brainUnits(); pageKit() and
                   artKit() the two kits below, as they stand when the page is drawn

     brainArtHtml(CH_COLORS, kit)        the brain itself, an svg, or nothing before there is one
       kit         BrainMap (src/core/brain.js, or undefined where it is not loaded), brainLayoutNow()
                   (the page's: it keeps the layout it worked out), brainSel (the neuron chosen, or -1),
                   BRAIN_TUNE, BRAIN_STATE_LABEL, e

     brainInfoHtml(kit)                  what the chosen neuron holds, or how to choose one
       kit         brainArtL (the page's kept layout), brainSel, BRAIN_STATE_LABEL, e, icon. brainPick()
                   draws it again in place when a neuron is chosen.

   The parameters carry the names the page uses for the same things, so the bodies below moved as they
   stood. tests/verify-homescreen-pure.js holds what follows, and the page's lines that hand these over.

   WHAT THE LABS PAGE SAYS:

     1. What Labs is: traces, echo views, sounds and strips.
     2. A card for each lab, each a way in: the Rhythm Lab, Echo Studio, the Practice Lab and Sessions,
        which says that a mock block is open when one is.
     3. The study tools: Chapters, saying how many chapters and how many cards are due or, with none due,
        how many questions there are; Search; Progress; Notes, saying how many references there are;
        Memory, saying how many things Apex knows; and Annotations.

   WHAT THE HOME PAGE SAYS:

     1. With no pearl to read, what the daily pearl is for and the way to the notes; with one, the pearl
        itself, compact and in words alone (no figure, no emblem): what it is about and its chapter, the
        statement as a ladder, the way to another pearl and to its note; and beside it the question of the day.
     2. The hero: a greeting; for anyone but someone new, the one next step (src/core/nextstep.js), Home's only filled
        button; and the living heart, with the 3D model's place and the menu with chambers and flow, motion and the
        model's credit. The step stands above the rhythm's name, which changes as the rhythm does and can take two lines:
        below it, it moved under the finger.
     3. In the hero, how many questions there are; and, once something is started or answered, how much of the bank is
        started and how many were answered today (docs/ROADMAP.md, D4: for someone new they were two zeros).
     4. For someone new, what Chapters and Apex are.
     5. A door to the Brain page and one to the Labs page, in words with no icon; the Brain door carries the
        bullseye (src/ui/bullseye.js, drawn into #homeBullseye), how much is mastered, seen and due, and the two
        chapters furthest behind once anything is started. Each of those pages opens with a way back Home.

   WHAT THE BRAIN PAGE SAYS:

     1. What it is: FSRS's own estimate of what would be recalled today, chapter by chapter.
     2. The brain: a neuron for each part of each chapter, lit by how well it is remembered, with its
        legend; what the chosen neuron holds and the way to practise its chapter, or how to choose one.
     3. A gauge of how much is mastered within how much is seen; how much is seen of the bank, how many
        are due, how many were answered today and how many right, and the recall of the cards scheduled;
        and, with cards due, the way to review them.
     4. A row for each chapter: its mastery, how many of its questions are seen and due, each a way to
        practise it.

   The buttons name actions, not inline handlers (docs/ROADMAP.md, E2), which the page's ACTIONS table calls
   (src/core/actions.js). The Home page's: the next step's own (startDue, startDueTop, startChapter, startAll, resumeMock or
   startPlan, with its data attributes), goRefs, toggleHeroMenu, toggleAtlasMotion, toggleHeroMechanics,
   toggleHeroCredit, pearlNext, pearlToggleAll, pearlOpen and dismissHello; and its two
   doors homeOpen, with the page in data-page, as the Home button at the top of Brain and Labs. The Labs page's: goLab, goEcho, goPractice, goSessions, goStudy, openSearch,
   goStats, goRefs, goMemory and goAnnotations. The Brain page's: brainTap on the brain, startDue, and startChapter
   with the chapter in data-ch through e(). A key in the brain is the page's KEY_ACTIONS under the same name,
   brainTap, which calls brainKey(); the pager and the pearl's statement name
   homePagerScroll and pearlScroll, which SCROLL_ACTIONS calls for a scroll of that element itself. No inline handler
   is left. The functions stay the page's.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const FSRS=root.FSRS || (typeof require==='function' && require('../core/fsrs.js').FSRS);

function homeHtml(S, CHAPTERS, kit){
  const {POOL,TOTAL_Q,atlas3D,atlasPaused,atlasReading,heroCutaway,heroLesion,PHYSIO_LESIONS,ATLAS_IMG,HERO_IMG,
    dueQuestions,startedCount,todayISO,masteryFor,pearlNow,pearlAll,pearlLadder,showHello,buildBrain,buildLabs,buildProgress,greet,e,icon,
    CH_COLORS,nextStep,dailyHtml}=kit;
  const p=S.sessionTotal>0?Math.round(S.sessionCorrect/S.sessionTotal*100):0;
  const dueN=dueQuestions().length, seenN=startedCount();

  const today=S.daily[todayISO()]||{a:0,c:0};
  const covered=TOTAL_Q?Math.min(100,Math.round(seenN/TOTAL_Q*100)):0;
  /* Mastery is FSRS's own recall estimate, summed over the whole bank — the
     same measure the chapter rings show, aggregated. So the bar and the rings
     can never tell different stories. */
  const masteryFrac=TOTAL_Q?CHAPTERS.reduce((s,ch)=>s+masteryFor(ch)*POOL.filter(q=>q.ch===ch).length,0)/TOTAL_Q:0;
  const masteryPct=Math.round(masteryFrac*100);
  /* The Mastery door: the bullseye (src/ui/bullseye.js, drawn into #homeBullseye once the page is up), how much is
     mastered and seen, and the chapters furthest behind, so the door says where to go before it is opened. */
  const masteryDoor=()=>{
    const rows=CHAPTERS.map(ch=>({ch,n:POOL.filter(q=>q.ch===ch).length,m:masteryFor(ch)})).filter(r=>r.n>0)
      .sort((a,b)=>a.m-b.m||(a.ch<b.ch?-1:1));
    const weak=seenN>0?rows.slice(0,2):[];
    return `<button class="home-door home-door-mastery" data-action="homeOpen" data-page="1">
        <canvas class="home-bullseye" id="homeBullseye" aria-hidden="true"></canvas>
        <span class="hm-text"><b>Brain</b><i>What you remember</i>
          <span class="hm-stats"><em><strong>${masteryPct}%</strong> remembered</em><em>${covered}% seen</em><em>${dueN} due</em></span>
          ${weak.length?`<span class="hm-weak">${weak.map(r=>`<span><i class="hm-dot" style="--c:${CH_COLORS[r.ch]||'var(--teal)'}"></i>${e(r.ch)} <b>${Math.round(r.m*100)}%</b></span>`).join('')}</span>`
            :`<span class="hm-weak hm-new">Each chapter lights up as you answer it.</span>`}
        </span>${icon('arrow-right','icon-sm')}</button>`;
  };

  /* The first day's welcome. Where Home has the pearl and the question of the day, the welcome takes the question's place
     beside the pearl (the owner's choice, December 2026), so nothing is squeezed and nothing scrolls, and dismissing the welcome brings
     the question in (dismissHello in the page); with no pearl it keeps a row of its own. */
  const hello=showHello();
  /* The hero's heading (the owner's screenshot, December 2026). The longest of the day's greetings, before 5 a.m., is drawn
     smaller: at the heading's size it took four lines and ran under the heart's top (verify-homepager). */
  const greeting=greet();
  const helloHtml=cls=>`<div class="hello${cls}" id="homeHello">
      <span class="hello-ic">${icon('zap')}</span>
      <div class="hello-txt">
        <b>New here?</b>
        <i>Explore ${TOTAL_Q} questions by chapter. Track progress in <b>Brain</b> and ask <b>Apex</b> about answers and figures.</i>
        <button type="button" class="hello-study" data-action="goStudy">Browse chapters ${icon('arrow-right','icon-sm')}</button>
        <button class="hello-x" data-action="dismissHello">${cls?'Show today’s question':'Got it'}</button>
      </div>
    </div>`;

  /* The first day's one filled button is the welcome's Browse chapters. */
  const next=hello?null:nextStep();
  const nextHtml=next?`<button type="button" class="hero-next" data-action="${next.action}"${Object.keys(next.data).map(k=>` data-${k}="${e(next.data[k])}"`).join('')}><span><b>${e(next.title)}</b>${next.detail?` <i>${e(next.detail)}</i>`:''}</span>${icon('arrow-right')}</button>`:'';

  const pearl = pearlNow();
  const intro = `<section class="atlas-intro" id="atlasIntro"${atlasReading?' hidden':''} aria-labelledby="atlasTitle">
      <div class="atlas-eyebrow">${icon('sun')} <span>Daily pearl</span></div>
      <h1 id="atlasTitle">Make one <br>idea stick.</h1>
      <p class="atlas-description">Explain the mechanism in your own words.<br>Then reveal the note and compare.</p>
      <ol class="atlas-steps">
        <li><span class="atlas-step-icon">${icon('eye')}</span><span class="atlas-step-arrow">${icon('arrow-right')}</span><strong>Observe</strong><span>Study the figure<br>and prompt.</span></li>
        <li><span class="atlas-step-icon">${icon('message-circle')}</span><span class="atlas-step-arrow">${icon('arrow-right')}</span><strong>Explain</strong><span>Put it in your<br>own words.</span></li>
        <li><span class="atlas-step-icon">${icon('clipboard')}</span><strong>Recall</strong><span>Reveal the note<br>and compare.</span></li>
      </ol>
      <div class="atlas-intro-actions"><button class="atlas-primary" data-action="goRefs">Open notes${icon('arrow-right')}</button></div>
    </section>`;

  /* With no pearl (a bank with no notes, as every bank imported in the public app), the question and the introduction. A
     phone stacks Home in this order, so where there is a next step the hero comes first: after them it was a screen and a
     half down. An iPad places each by its grid area, whatever the order (home.css, .home-without-pearl). */
  const aside=pearl?intro:`<div class="home-without-pearl">${dailyHtml()}${intro}</div>`;

  return `<div class="home-pages${atlasPaused?' atlas-paused':''}" id="homePages">
    <div class="home-pager" id="homePager" data-action="homePagerScroll">
    <section class="home-page" id="homePage0" role="region" aria-label="Home"><div class="home-page-in">
    <div class="home-wrap anim-fade${atlasReading?' atlas-reading':''}" data-home="${e(S.homeLayout)}">
    ${hello&&!pearl?helloHtml(''):''}
    ${next&&!pearl?'':aside}
    <div class="hero-live${atlas3D?' atlas-3d':''}${next?' hero-next-on':''}">
      ${ATLAS_IMG}
      <div class="hero-orbit" aria-hidden="true"><span></span><span></span></div>
      <canvas id="heroECG" class="hero-ecg" aria-hidden="true"></canvas>
      <div class="hero-inner">
        <div class="hero-greet">${hello?'Welcome':'Welcome back'}</div>
        <div class="hero-h1${greeting.length>14?' hero-h1-long':''}">${e(greeting)}</div>
        ${nextHtml}
        <div class="hero-rhythm-label" id="heroRhythmLabel">&nbsp;</div>
      </div>
      <div class="hero-heart-plate" id="heroHeart" aria-hidden="true">
        <div class="h-beat">${HERO_IMG}</div>
      </div>
      <div id="heroHeart3dSlot" class="hero-heart-3d" aria-hidden="true"></div>
      <button class="hero-heart-hit" id="heroHeartBtn" data-action="toggleHeroMenu" aria-label="Heart model: motion, chambers and credit"
        aria-expanded="false" aria-controls="heroMenu" title="Heart model"></button>
      <div class="hero-menu" id="heroMenu" role="group" aria-label="Heart model" hidden>
        <button class="hero-tool hero-mechanics${heroCutaway?' is-active':''}" id="heroMechanics" data-action="toggleHeroMechanics"
          aria-pressed="${heroCutaway}">${icon('layers','icon-sm')}<span>Chambers and flow</span></button>
        ${PHYSIO_LESIONS?`<label class="hero-tool hero-lesion">${icon('heart-pulse','icon-sm')}<span>Lesion</span>
          <select id="heroLesion" data-action="heroLesion">${PHYSIO_LESIONS.map(([k,label])=>
            `<option value="${e(k)}"${heroLesion===k?' selected':''}>${e(label)}</option>`).join('')}</select></label>`:''}
        <button class="hero-tool atlas-pause" id="atlasPause" data-action="toggleAtlasMotion" aria-pressed="${atlasPaused}">${icon(atlasPaused?'play':'pause','icon-sm')}<span>${atlasPaused?'Play motion':'Pause motion'}</span></button>
        ${root.HERO_MEDICAL_ASSET?`<button type="button" class="hero-tool" data-action="showSteampunk" aria-controls="heroMedicalHeart">${icon('heart-pulse','icon-sm')}<span>Mechanical view</span></button>`:''}
        ${root.HERO_MEDICAL_ASSET?`<button type="button" class="hero-tool" data-action="inspectEngine" aria-haspopup="dialog">${icon('expand','icon-sm')}<span>Inspect the engine</span></button>`:''}
        <button class="hero-tool hero-credit-btn" id="heroCreditBtn" data-action="toggleHeroCredit" hidden
          aria-expanded="false" aria-controls="heroScanCredit">${icon('info','icon-sm')}<span>Model credit</span></button>
        <p class="hero-scan-credit" id="heroScanCredit" hidden></p>
      </div>
      ${root.HERO_MEDICAL_ASSET?`<div class="hero-medical" id="heroMedicalHeart" hidden>
        <div class="hero-medical-view"></div>
        <button type="button" class="hero-medical-tap" id="medicalPause" data-action="toggleAtlasMotion" aria-label="Pause motion"></button>
      </div>`:''}
    </div>
    ${next&&!pearl?aside:''}

    ${(()=>{ const p=pearl; if(!p) return '';
      /* On an iPad mini upright the two share one card and this switch chooses which is shown (home.css, duoShow in the
         page); everywhere else it is not drawn and the two stand side by side. */
      return `<div class="home-duo" id="homeDuo"><div class="duo-tabs" role="group" aria-label="Show on Home">
        <button class="duo-tab" type="button" data-action="duoShow" data-view="p" aria-pressed="true">Pearl</button>
        <button class="duo-tab" type="button" data-action="duoShow" data-view="q" aria-pressed="false">${hello?'Welcome':'Question'}</button>
      </div><div class="pearl-card pearl-compact" id="pearlCard"${atlasReading?'':' hidden'}>

        <canvas id="pearlCurrent" class="pearl-current" aria-hidden="true"></canvas>
        <div class="pearl-rule"></div>
        <div class="pearl-main">
          <div class="pearl-head">

            <span class="pearl-tag">${icon('zap','icon-sm')} Pearl</span>
            <span class="pearl-cap" id="pearlCap">${e(p.chapter||'From your notes')}</span>
            <button class="pearl-next" data-action="pearlNext"
              title="Another pearl" aria-label="Another pearl"${pearlAll().length<2?' disabled':''}>${icon('rotate-ccw','icon-sm')}</button>
          </div>
          <h1 class="pearl-concept" id="pearlConcept" tabindex="-1">${e(p.concept||p.title)}</h1>

          <div class="pearl-bodywrap" id="pearlBody" role="region" aria-labelledby="pearlConcept" tabindex="0" data-action="pearlScroll">${pearlLadder(p)}</div>
          <button class="pearl-morecue" id="pearlMore" data-action="pearlToggleAll" aria-controls="pearlBody" aria-expanded="false" hidden>${icon('chevron-down','icon-sm')}<span>Show all</span></button>
          <div class="sr-only" id="pearlAnnounce" aria-live="polite" aria-atomic="true"></div>
          <div class="pearl-actions">
            <button class="pearl-open" data-action="pearlOpen" title="${e(p.source||'Your reference notes')}">Read note ${icon('arrow-right','icon-sm')}</button>
          </div>

        </div>
      </div>${hello?helloHtml(' hello-duo'):dailyHtml()}</div>`; })()}

    <nav class="home-doors" aria-label="More of Systole">
      ${masteryDoor()}
      <button class="home-door home-door-labs" data-action="homeOpen" data-page="2">
        <svg class="hd-art" viewBox="0 0 240 60" preserveAspectRatio="none" aria-hidden="true"><path pathLength="100" d="M0 34h46l6-3 6 3h14l5 6 6-36 6 44 5-14h16l8-6 9 6h40l6-3 6 3h14l5 6 6-36 6 44 5-14h14"/></svg>
        <span class="home-shortcut-icon" aria-hidden="true">${icon('activity')}</span>
        <span class="hd-txt"><b>Labs</b><i>Rhythm · Echo · Practice · Sessions</i></span></button>
      <button type="button" class="home-door home-door-apex" data-action="openHomeApex">
        <span class="hd-orb" aria-hidden="true"></span>
        <span class="home-shortcut-icon" aria-hidden="true">${icon('message-circle')}</span>
        <span class="hd-txt"><b>Apex</b><i>Ask about any question</i></span></button>
    </nav>
    </div></div></section>
    <section class="home-page home-brain" id="homePage1" role="region" aria-label="Brain"><div class="home-page-in"><button class="home-back" data-action="homeOpen" data-page="0">${icon('arrow-left','icon-sm')}<span>Home</span></button>${buildBrain(dueN,seenN,covered,masteryPct,today)}${buildProgress?`<section id="brainProgress" aria-label="Progress">${buildProgress()}</section>`:''}</div></section>
    <section class="home-page home-labs" id="homePage2" role="region" aria-label="Labs"><div class="home-page-in"><button class="home-back" data-action="homeOpen" data-page="0">${icon('arrow-left','icon-sm')}<span>Home</span></button>${buildLabs(dueN)}</div></section>
    </div>
  </div>`;
}

function labsHtml(S, CHAPTERS, dueN, kit){
  const {REF,Memory,TOTAL_Q,e,icon,recent}=kit;
  return `<header class="page-head"><span class="page-eyebrow">${icon('activity','icon-sm')} Labs</span>
      <h1 class="page-title">Hear it, see it, read it</h1>
      <p class="page-sub">Traces drawn live, echo views to explore, and sounds and strips to practise on.</p></header>
    <div class="labs-grid">
      <button class="lab-card lab-rhythm" data-action="goLab">
        <svg class="lab-art" viewBox="0 0 240 60" preserveAspectRatio="none" aria-hidden="true"><path class="la-dim" d="M0 34h46l6-3 6 3h14l5 6 6-36 6 44 5-14h16l8-6 9 6h40l6-3 6 3h14l5 6 6-36 6 44 5-14h14"/><path class="la-live" pathLength="100" d="M0 34h46l6-3 6 3h14l5 6 6-36 6 44 5-14h16l8-6 9 6h40l6-3 6 3h14l5 6 6-36 6 44 5-14h14"/></svg>
        <span class="lab-txt"><b>Rhythm Lab</b><i>Every trace, drawn live</i></span>
      </button>
      <button class="lab-card lab-echo" data-action="goEcho">
        <svg class="lab-art" viewBox="0 0 240 90" aria-hidden="true"><path class="la-dim" d="M120 4 62 76a96 96 0 0 0 116 0z"/><path d="M108 32c-20 10-26 34-16 46 12 6 22 0 24-10zM126 32c18 8 26 30 18 44-12 8-20 2-22-8z"/><path class="la-dim" d="M108 32q9 6 18 0"/></svg>
        <span class="lab-txt"><b>Echo Studio</b><i>${kit.hearts?`${kit.hearts} heart${kit.hearts===1?'':'s'} due for review`:'Views, findings and the arithmetic'}</i></span>
      </button>
      <button class="lab-card lab-practice" data-action="goPractice">
        <svg class="lab-art" viewBox="0 0 240 90" preserveAspectRatio="none" aria-hidden="true"><path d="M0 45L4 45L8 45L12 44L16 52L20 19L24 71L28 38L32 50L36 37L40 56L44 33L48 56L52 37L56 50L60 41L64 63L68 27L72 49L76 45L80 45L84 45L88 45L92 45L96 45L100 45L104 45L108 45L112 45L116 45L120 45L124 45L128 45L132 44L136 52L140 19L144 71L148 38L152 50L156 37L160 56L164 33L168 56L172 37L176 50L180 41L184 63L188 27L192 49L196 45L200 45L204 45L208 45L212 45L216 45L220 45L224 45L228 45L232 45L236 45L240 45"/></svg>
        <span class="lab-txt"><b>Practice Lab</b><i>Sounds, tracings, strips</i></span>
      </button>
      <button class="lab-card lab-sessions" id="labSessions" data-action="goSessions">
        <svg class="lab-art" viewBox="0 0 240 90" aria-hidden="true"><path class="la-dim" d="M124 10h18v18h-18zM99 35h18v18h-18zM174 35h18v18h-18zM199 35h18v18h-18zM24 60h18v18h-18zM49 60h18v18h-18zM74 60h18v18h-18zM99 60h18v18h-18zM124 60h18v18h-18zM149 60h18v18h-18zM174 60h18v18h-18zM199 60h18v18h-18z"/><path class="la-fill" d="M24 10h18v18h-18zM49 10h18v18h-18zM74 10h18v18h-18zM99 10h18v18h-18zM149 10h18v18h-18zM174 10h18v18h-18zM199 10h18v18h-18zM24 35h18v18h-18zM49 35h18v18h-18zM74 35h18v18h-18zM124 35h18v18h-18zM149 35h18v18h-18z"/></svg>
        <span class="lab-txt"><b>Sessions</b><i>${S.mock?'A mock block is open · resume it':'Timed mock exam · voice drill'}</i></span>
      </button>
    </div>
    <h2 class="page-h3">Study tools</h2>
    <div class="door-row lab-doors">
      <button class="door" data-action="openSearch"><span class="door-ic" aria-hidden="true">${icon("search")}</span><span class="door-txt"><b>Search</b><i>the whole bank</i></span></button>
      <button class="door" data-action="goRefs"><span class="door-ic" aria-hidden="true">${icon('folder')}</span><span class="door-txt"><b>Notes</b><i>${typeof REF!=='undefined'&&REF.length?`${REF.length} reference${REF.length===1?'':'s'}`:'your references'}</i></span></button>
      <button class="door" data-action="goMemory"><span class="door-ic" aria-hidden="true">${icon('pin')}</span><span class="door-txt"><b>Memory</b><i>${typeof Memory!=='undefined'&&Memory.count()?`${Memory.count()} thing${Memory.count()===1?'':'s'} Apex knows`:'what Apex knows'}</i></span></button>
      <button class="door" data-action="goAnnotations"><span class="door-ic" aria-hidden="true">${icon('highlighter')}</span><span class="door-txt"><b>Annotations</b><i>flags and notes</i></span></button>
    </div>${recent.length?`
    <h2 class="page-h3">Recent activity</h2>
    <div class="lab-recent">${recent.map(r=>`<button type="button" data-action="${r.go}"><b>${r.what}</b><span>${e(r.did)}</span><i>${r.when}</i></button>`).join('')}</div>`:''}`;
}

function brainHash(t){ let x=7; for(let i=0;i<t.length;i++) x=(x*31+t.charCodeAt(i))>>>0; return x; }
/* A neuron's four branches, each forked at the tip of every other one (Memorizer's ui.js dendrites). */
function brainDendrites(n){
  const h0=brainHash(n.key); let d='';
  for(let k=0;k<4;k++){
    const a=(h0%628)/100+k*Math.PI/2+((h0>>(k+3))%60-30)/100, len=n.r*(1.5+((h0>>(k*2))%9)/10), bend=((h0>>k)%2?1:-1)*n.r*0.5;
    const sx=n.x+Math.cos(a)*n.r*0.8, sy=n.y+Math.sin(a)*n.r*0.8, ex=n.x+Math.cos(a)*(n.r+len), ey=n.y+Math.sin(a)*(n.r+len);
    const cx=(sx+ex)/2-Math.sin(a)*bend, cy=(sy+ey)/2+Math.cos(a)*bend;
    d+='M'+sx.toFixed(1)+' '+sy.toFixed(1)+'Q'+cx.toFixed(1)+' '+cy.toFixed(1)+' '+ex.toFixed(1)+' '+ey.toFixed(1);
    if(k%2===0){ const fa=a+0.6; d+='M'+ex.toFixed(1)+' '+ey.toFixed(1)+'L'+(ex+Math.cos(fa)*n.r*0.7).toFixed(1)+' '+(ey+Math.sin(fa)*n.r*0.7).toFixed(1); }
  }
  return d;
}

function brainHtml(S, CHAPTERS, CH_COLORS, dueN, seenN, covered, masteryPct, today, kit){
  const {POOL,TOTAL_Q,avgRetention,masteryFor,todayISO,chInk,chIcon,buildBrainArt,brainInfoHtml,e,icon}=kit;
  const day=todayISO(), exam=FSRS.examWindow(day,S.examDate);
  const ret=avgRetention();
  const rows=CHAPTERS.map(ch=>{
    const qs=POOL.filter(q=>q.ch===ch), m=Math.round(masteryFor(ch)*100), col=CH_COLORS[ch]||'var(--teal)';
    const seen=qs.filter(q=>S.srs[q.id]||S.practice[q.id]).length, due=qs.filter(q=>FSRS.isDue(S.srs[q.id],day,exam)).length;
    return `<button class="brain-ch" style="--c:${col};--ci:${chInk(col)}" data-action="startChapter" data-ch="${e(ch)}"
        aria-label="${e(ch)}: ${m} percent remembered, ${seen} of ${qs.length} seen${due?`, ${due} due`:''}">
      <span class="brain-ch-ic" aria-hidden="true">${chIcon(ch)}</span>
      <span class="brain-ch-main"><b>${e(ch)}</b>
        <span class="brain-bar" aria-hidden="true"><i data-w="${m}"></i></span>
        <span class="brain-ch-meta">${seen} of ${qs.length} seen${due?` · <em>${due} due</em>`:''}</span></span>
      <span class="brain-ch-pct" aria-hidden="true">${m}%</span>
    </button>`;
  }).join('');
  return `<header class="page-head"><span class="page-eyebrow">${icon('brain','icon-sm')} Your brain</span>
      <h1 class="page-title">What you remember</h1>
      <p class="page-sub">How much of the bank you would recall if asked today. It is memory of questions you have met, not a score on new ones.</p></header>
    <div class="brain-hero">
      <div class="brain-stage"><div class="brain-3d" id="brain3d"><div class="brain-tilt" id="brainTilt">${buildBrainArt()}</div></div>
        <div class="brain-legend" aria-hidden="true"><span><i data-state="solid"></i>solid</span><span><i data-state="fading"></i>fading</span><span><i data-state="weak"></i>weak</span><span><i data-state="new"></i>not seen yet</span><span class="brain-livetag"><i></i>live</span></div>
        <div class="brain-info" id="brainInfo" aria-live="polite">${brainInfoHtml()}</div>
      </div>
      <div class="brain-gauge" role="img" aria-label="${masteryPct}% remembered, ${covered}% seen">
        <svg viewBox="0 0 132 132" aria-hidden="true">
          <circle class="bg-track" cx="66" cy="66" r="58"/>
          <circle class="bg-seen" cx="66" cy="66" r="58" pathLength="100" stroke-dasharray="0 100" data-frac="${covered}" transform="rotate(-90 66 66)"/>
          <circle class="bg-track" cx="66" cy="66" r="44"/>
          <circle class="bg-mast" cx="66" cy="66" r="44" pathLength="100" stroke-dasharray="0 100" data-frac="${masteryPct}" transform="rotate(-90 66 66)"/>
        </svg>
        <div class="brain-mid">${icon('brain')}<b>${masteryPct}%</b><span>remembered</span></div>
      </div>
      <div class="brain-side">
        <div class="brain-stats">
          <span class="brain-stat bs-seen"><b>${covered}%</b><i>seen · ${seenN} of ${TOTAL_Q}</i></span>
          <span class="brain-stat bs-due"><b>${dueN}</b><i>due for review</i></span>
          <span class="brain-stat bs-today"><b>${today.a}</b><i>answered today${today.a?` · ${today.c} right`:''}</i></span>
          <span class="brain-stat bs-ret"><b>${ret==null?'—':ret+'%'}</b><i>remembered, of those seen</i></span>
        </div>
        ${dueN?`<div class="brain-actions"><button class="brain-go primary" data-action="startDue">${icon('repeat','icon-sm')} Review ${dueN} due</button></div>`:''}
      </div>
    </div>
    <div class="brain-ch-head"><h2 class="page-h3">Chapters</h2>
      <button class="brain-all" data-action="goStudy">${icon('book','icon-sm')}<span>Browse all chapters</span>${icon('arrow-right','icon-sm')}</button></div>
    <div class="brain-chs">${rows}</div>`;
}

function brainArtHtml(CH_COLORS, kit){
  const {BrainMap,brainLayoutNow,brainSel,BRAIN_TUNE,BRAIN_STATE_LABEL,e}=kit;
  const brainAxon=(a,b,i)=>{ const c=BrainMap.axonCtrl(a,b,i); return 'M'+a.x+' '+a.y+'Q'+c.x+' '+c.y+' '+b.x+' '+b.y; };
  if(typeof BrainMap==='undefined') return '';
  const L=brainLayoutNow(), B=BrainMap.BRAIN, nodes=L.nodes;
  if(!nodes.length) return '';
  const lit=nodes.filter(x=>x.state!=='new').length;
  const grad=(id,cls)=>`<radialGradient id="${id}"><stop offset="0" class="${cls} g0"/><stop offset=".45" class="${cls} g1"/><stop offset="1" class="${cls} g2"/></radialGradient>`;
  const folds=(cls,dx)=>`<g class="${cls}" clip-path="url(#sbClip)"><g${dx?` transform="translate(${dx} ${dx})"`:''}>${B.GYRI.map(d=>`<path d="${d}"/>`).join('')}${B.SULCI.map(d=>`<path class="major" d="${d}"/>`).join('')}</g></g>`;
  const defs=`<defs>
    <radialGradient id="sbTissue" cx="42%" cy="36%" r="72%"><stop offset="0" class="bt-1"/><stop offset=".62" class="bt-2"/><stop offset="1" class="bt-3"/></radialGradient>
    <linearGradient id="sbSheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="bs-1"/><stop offset=".5" class="bs-2"/></linearGradient>
    ${grad('sbGlowSolid','gl-solid')}${grad('sbGlowFading','gl-fading')}${grad('sbGlowWeak','gl-weak')}${grad('sbGlowNew','gl-new')}${grad('sbGlowSpark','gl-spark')}
    <linearGradient id="sbGlint" x1="0" y1="0" x2="1" y2="0"><stop offset="0" class="bgl-0"/><stop offset=".5" class="bgl-1"/><stop offset="1" class="bgl-0"/></linearGradient>
    <clipPath id="sbClip"><path d="${B.cerebrum}"/></clipPath><clipPath id="sbCblClip"><path d="${B.cerebellum}"/></clipPath>
    <radialGradient id="sbShade" cx="68%" cy="88%" r="75%"><stop offset="0" class="sh-0"/><stop offset="1" class="sh-1"/></radialGradient>
    <radialGradient id="sbFloor" cx="50%" cy="50%" r="50%"><stop offset="0" class="fl-0"/><stop offset="1" class="fl-1"/></radialGradient>
    <radialGradient id="sbSoma" cx="36%" cy="30%" r="70%"><stop offset="0" class="ss-0"/><stop offset=".55" class="ss-1"/><stop offset="1" class="ss-2"/></radialGradient></defs>`;
  const glowOf=st=>'url(#sbGlow'+st.charAt(0).toUpperCase()+st.slice(1)+')';
  const body=`<g class="brain-body" aria-hidden="true">
    <ellipse class="brain-floor" cx="520" cy="652" rx="330" ry="24" fill="url(#sbFloor)"/>
    <path class="brain-stem" d="${B.stem}"/><g class="brain-stem-lines">${B.STEM_LINES.map(d=>`<path d="${d}"/>`).join('')}</g>
    <path class="brain-cbl" d="${B.cerebellum}"/><g class="brain-folia" clip-path="url(#sbCblClip)">${B.FOLIA.map(d=>`<path d="${d}"/>`).join('')}</g>
    <path class="brain-cortex" d="${B.cerebrum}" fill="url(#sbTissue)"/>
    ${folds('brain-grooves',0)}${folds('brain-gyri-lit',-2.2)}${folds('brain-sulci',0)}
    <g class="brain-fine" clip-path="url(#sbClip)">${B.FINE.map(d=>`<path d="${d}"/>`).join('')}</g>
    <path class="brain-shade" d="${B.cerebrum}" fill="url(#sbShade)"/><path class="brain-sheen" d="${B.cerebrum}" fill="url(#sbSheen)"/>
    <g clip-path="url(#sbClip)"><g transform="skewX(-20)"><rect class="brain-glint" x="-420" y="0" width="260" height="720" fill="url(#sbGlint)"/></g></g>
    <path class="brain-rim" d="${B.cerebrum}"/></g>`;
  const lobes=`<g class="brain-lobes" clip-path="url(#sbClip)" aria-hidden="true">${L.units.map(u=>{ const c=CH_COLORS[u.name]||'var(--brain-lobe-default)';
    return `<circle cx="${u.x}" cy="${u.y}" r="${Math.round(L.gap*(1.2+Math.sqrt(u.n)))}" fill="${c}" fill-opacity=".14"/>`; }).join('')}</g>`;
  const axons=`<g class="brain-axons" aria-hidden="true">${L.edges.map((ed,i)=>`<path d="${brainAxon(nodes[ed.a],nodes[ed.b],i)}" data-fired="${ed.lit}" data-state="${ed.state}" data-kind="${ed.kind}" data-e="${i}"/>`).join('')}</g>`;
  const signals=`<g class="brain-signals" aria-hidden="true">${L.edges.map((ed,i)=>ed.lit===2?`<path d="${brainAxon(nodes[ed.a],nodes[ed.b],i)}" data-state="${ed.state}" style="animation-delay:-${(brainHash(nodes[ed.a].key)%30)/10}s"/>`:'').join('')}</g>`;
  const glow=`<g class="brain-glow" aria-hidden="true">${nodes.map(x=>x.state==='new'?'':`<circle cx="${x.x}" cy="${x.y}" r="${(x.r*2.6).toFixed(1)}" fill="${glowOf(x.state)}" style="animation-delay:-${(brainHash(x.key)%36)/10}s"/>`).join('')}</g>`;
  const flashes=`<g class="brain-flashes" aria-hidden="true">${nodes.map((x,i)=>`<circle class="flash" data-i="${i}" cx="${x.x}" cy="${x.y}" r="${(x.r*3.4).toFixed(1)}" fill="${glowOf(x.state)}" style="opacity:0"/>`).join('')}</g>`;
  const sparkR=Math.max(18,L.gap*0.8).toFixed(1);
  const sparks=`<g class="brain-sparks" aria-hidden="true">${Array.from({length:BrainMap.liveTune(BRAIN_TUNE).MAX_SPARKS},()=>`<g class="bspark" style="display:none"><circle class="tail t1" r="4.2"/><circle class="tail t2" r="3.5"/><circle class="tail t3" r="2.8"/><circle class="tail t4" r="2.1"/><g class="head"><circle class="halo" r="${sparkR}" fill="url(#sbGlowSpark)"/><circle class="core" r="5"/></g></g>`).join('')}</g>`;
  const cells=`<g class="brain-neurons">${nodes.map((x,i)=>{ const label=`${x.title}, ${BRAIN_STATE_LABEL[x.state]}${x.recall!=null?`, recall ${x.recall}% today`:''}`;
    return `<g class="neuron${i===brainSel?' sel':''}" data-i="${i}" data-state="${x.state}" role="button" tabindex="${i===(brainSel<0?0:brainSel)?0:-1}" aria-label="${e(label)}" aria-pressed="${i===brainSel}">
      <circle class="nhit" cx="${x.x}" cy="${x.y}" r="${Math.max(x.r*1.9,L.gap*0.5).toFixed(1)}"/><path class="dendrite" d="${brainDendrites(x)}"/>
      <circle class="soma" cx="${x.x}" cy="${x.y}" r="${x.r}"/><circle class="soma-shine" cx="${x.x}" cy="${x.y}" r="${x.r}" fill="url(#sbSoma)"/>
      <circle class="nucleus" cx="${(x.x-x.r*0.25).toFixed(1)}" cy="${(x.y-x.r*0.25).toFixed(1)}" r="${(x.r*0.34).toFixed(1)}"/></g>`; }).join('')}</g>`;
  return `<svg class="brain-svg" id="brainArt" viewBox="${B.VIEW}" role="group" aria-label="Your brain: ${lit} of ${nodes.length} parts of the bank lit. Arrow keys move between them; Enter practises that chapter."
      data-action="brainTap">${defs}${body}<g class="brain-net" id="brainNet">${lobes}${axons}${signals}${glow}${flashes}${sparks}${cells}</g></svg>`;
}

function brainInfoHtml(kit){
  const {brainArtL,brainSel,BRAIN_STATE_LABEL,e,icon}=kit;
  const L=brainArtL&&brainArtL.L, x=L&&L.nodes[brainSel];
  if(!x) return `<span class="brain-info-hint">${icon('zap','icon-sm')} Tap a neuron: it fires, and says what it holds.</span>`;
  return `<span class="brain-info-k">This neuron</span> <b>${e(x.docId)}</b>
    <span class="brain-info-m">${e(x.title.split(' · ')[1]||'')} · ${BRAIN_STATE_LABEL[x.state]}${x.recall!=null?` · recall ${x.recall}% today`:''}</span>
    <button class="brain-go primary" data-action="startChapter" data-ch="${e(x.docId)}">${icon('play','icon-sm')} Practise this chapter</button>`;
}

/* ── the pearl's steps ──
   They were the page's PEARL_KINDS and pearlLadder(), which keeps its name (one line handing over Pearl, e and icon).
   The pearl's figure, and its keys (figureKey), went when the pearl on Home became words alone (December 2026). */

/* Each step wears the name Pearl.lesson gives it from its own words (Mechanism, Cause, Result, Treatment, Key number…),
   with an icon, in its family's colour (Pearl.FAMILY), so the shape of the argument is seen before a word is read. The
   label is text, not only colour. */
/* A table of the page's icons, made when a ladder is drawn: the module loads before there is an icon() to call. Each
   name is written in its call, so tests/verify-icons-pure.js reads every one against the sprite. */
const PEARL_KINDS=icon=>({'Key point':icon('target','icon-sm'),'Finding':icon('stethoscope','icon-sm'),'Key number':icon('bar-chart','icon-sm'),'Key fact':icon('check-circle','icon-sm'),
  'Typical':icon('repeat','icon-sm'),'Mechanism':icon('settings','icon-sm'),'Cause':icon('zap','icon-sm'),'Result':icon('arrow-right','icon-sm'),'Condition':icon('flag','icon-sm'),'Treatment':icon('heart-pulse','icon-sm'),
  'Contrast':icon('layers','icon-sm'),'Risk':icon('trending-up','icon-sm'),'Caveat':icon('alert','icon-sm'),'Avoid':icon('x-circle','icon-sm')});
/* The welcome and the greeting, as the page wrote them: greet(), helloSeen() and showHello(). */
function greet(env){ return env.greeting(env.hour()); }
function helloSeen(env){
  try{ return env.storage().getItem('accsap12.welcomed')==='1'; }catch(_){ return true; }
}
function showHello(env){
  if(helloSeen(env)) return false;
  try{ const S=env.state(); if([S.srs,S.hearts].some(cards=>cards&&Object.keys(cards).length)) return false; }catch(_){}
  try{ const LOG=env.log(); if(LOG&&LOG.length) return false; }catch(_){}
  return true;
}

/* The Home page's own, as the page wrote them: pearlNow(), avgRetention() and buildHome(), with the three names they
   write (atlasReading, pearlCurrent, pearlPicked). */
function homeState(){ return { reading:true, current:null, picked:null }; }
function pearlNow(st,env){
  if(st.current) return st.current;
  const all=env.pearlAll();
  /* No notes, no card. 25dbcd0 returned a placeholder object here so a home-screen suite would not crash in a build with
     no reference notes; the one caller already renders nothing for null, and verify-pearl ("no notes means no card,
     rather than an empty one") caught the fake card on the owner's next full run. A suite that needs a pearl needs notes. */
  if(!all.length) return null;
  try{ st.current=env.pearl().pick(all, null); }catch(_){ st.current=all[0]; }
  st.picked=st.current;
  return st.current;
}
function avgRetention(env){ return env.retention().percent; }
function home(st,env){
  st.reading=!!env.pearlNow();
  return homeHtml(env.state(),env.chapters(),env.homeKit());
}

/* Home's motion, as the page wrote it in syncHomeMotion(): Home remains mounted behind pager panels and full-screen
   overlays, and its hidden canvases must not consume the foreground's frame budget. Every call synchronous and in the
   page's order. */
function syncMotion(env){
  const document=env.doc(), window=env.win();
  const visible=env.S().screen==='home'&&env.homePage()===0&&document.visibilityState!=='hidden'&&!env.figPs()&&!env.apexIsFull();
  const stop=env.atlasPaused()||env.reduced();
  const panel=document.getElementById('heroMedicalHeart');
  const mechanical=!!panel && !!window.HERO_MEDICAL_ASSET && env.prefersSteampunk();
  env.MedicalHeart().sync(panel,window.HERO_MEDICAL_ASSET,visible&&mechanical,stop,env.self());
  // The live wallpaper behind Home's cards (Settings, Home heart): drawn only while Home's own page is on screen, and
  // still while motion is paused or Reduce Motion is on.
  env.Wallpaper().sync(document.getElementById('homePages'),{kind:env.homeWallpaper(),active:visible,still:stop,dark:env.themeIsDark()});
  const anatomy=visible&&env.atlas3D()&&(!mechanical||env.MedicalHeart().failed(panel));
  const slot=anatomy&&document.getElementById('heroHeart3dSlot');
  if(slot&&!slot.dataset.anatomyMounted){
    if(window.prepareHeroMesh) window.prepareHeroMesh(env.self());
    else {
      // Mount calls syncHomeMotion again. Try once per slot even if WebGL is unavailable.
      slot.dataset.anatomyMounted='1';
      env.mountHeroHeart3d();
    }
  }
  const pm=document.getElementById('medicalPause');
  // The mechanical heart is its own pause button: no icon, only its name (Settings holds the rest).
  if(pm){const paused=env.atlasPaused(), label=paused?'Play motion':'Pause motion'; if(pm.getAttribute('aria-label')!==label) pm.setAttribute('aria-label',label);
    pm.setAttribute('aria-pressed',String(paused)); pm.hidden=stop&&!paused; }
  const on=visible&&!env.atlasPaused();
  /* The strip is drawn only in the 3D view; the illustration hides it (home.css), and a loop drawing what no one sees is a frame spent on nothing. */
  if(env.heroMon()) on&&env.atlas3D()?env.heroMon().start():env.heroMon().stop();
  if(env.heroHeart3d()) on&&anatomy?env.heroHeart3d().start():env.heroHeart3d().stop();
  if(env.pearlTrace()) on&&env.atlasReading()?env.pearlTrace().resume():env.pearlTrace().pause();
  if(!on&&env.rotateTimer()){ clearInterval(env.rotateTimer()); env.setRotateTimer(null); }
  else if(on&&env.heroMon()&&!env.rotateTimer()) env.setRotateTimer(env.startHeroRotation());
}

/* The Brain page's own, as the page wrote them: brainUnits(), brainLayoutNow() with the layout it kept (brainArtL),
   buildBrainArt() and buildBrain(). */
function brainState(){ return { art:null }; }
function brainUnits(env){ const S=env.state(); return env.progressStats().brain(env.pool(),env.chapters(),S.srs,S.practice,env.today(),env.per()); }
function brainLayout(st,env){
  const units=env.units(), sig=JSON.stringify(units.map(u=>u.sections.map(x=>x.state+(x.recall==null?'':x.recall))));
  if(!st.art||st.art.sig!==sig) st.art={sig, L:env.brainMap().brainLayout(units)};
  return st.art.L;
}
function brainArt(env){ return brainArtHtml(env.colors(),env.artKit()); }
function brainPage(env,dueN,seenN,covered,masteryPct,today){ return brainHtml(env.state(),env.chapters(),env.colors(),dueN,seenN,covered,masteryPct,today,env.pageKit()); }

function pearlLadderHtml(p,kit){
  const {Pearl,e,icon}=kit;
  let steps=[];
  try{ steps=Pearl?Pearl.lesson(p.text):[]; }catch(_){ steps=[]; }
  if(steps.length<2) return `<p class="pearl-body pearl-in">${Pearl.mark(e(p.text))}</p>`;
  const KINDS=PEARL_KINDS(icon);
  return `<ol class="pearl-steps pearl-in">${steps.map((s,i)=>{
    const label=KINDS[s.label]?s.label:(i?'Key fact':'Key point');
    return `<li class="pearl-step" data-kind="${Pearl.FAMILY[label]}" data-label="${e(label)}" style="--i:${i}"><span class="pearl-n">${i+1}</span>
      <span class="pearl-txt"><span class="pearl-role">${KINDS[label]}${e(label)}</span>
      ${s.lead?`<em class="pearl-lead">${e(s.lead)}</em> `:''}${Pearl.mark(e(s.text))}</span></li>`; }).join('')}</ol>`;
}

/* ── Home's own handlers (roadmap E1, parts 7u and 7v): app/systole.html's pearlAll(), pearlOpen(), pearlNext(),
   dismissHello(), homeWallpaper(), prefersSteampunk(), chooseSteampunk(), toggleAtlasMotion(), toggleHeroMenu(),
   brainPick(), brainTap(), brainKey(), homeMotionOK(), homePagerScroll(), homePagerSync(), homeMark(), homeFillBrain(),
   homeGo(), homeOpen() and mountHomePager(), moved as they stood, with the pager's pending frame (homeRaf) and whether its
   resize listener is on (homeSized), which only these read. The page keeps each name as one line over HOME_PAGE_ENV: the
   lets and views browser suites read and set from inside the page (pearlCache, pearlCurrent, pearlPicked, pearlSkips,
   atlasPaused, homePage, homeTween, homeLastGo, brainSel) by getter and setter; brainArtL, brainLiveRun, REF,
   REF_PEARLS, Pearl, Wallpaper, BrainMap, StatsScreen and STATS_ENV by getter; icon as itself; and an arrow into each
   page name called, so a replacement made in the page is the one reached (verify-home replaces homePagerScroll, which
   the scroll's action calls by the page's name). These read the document,
   the window, storage and the clock as the page did. ── */
let homeRaf=0, homeSized=false;
function pearlAll(env){
  if(env.pearlCache) return env.pearlCache;
  try{ env.pearlCache=(typeof env.Pearl!=='undefined'&&typeof env.REF!=='undefined')?env.Pearl.harvest(env.REF, typeof env.REF_PEARLS==='object'?env.REF_PEARLS:null):[]; }
  catch(_){ env.pearlCache=[]; }
  return env.pearlCache;
}
function pearlOpen(env){ if(env.pearlCurrent)env.goRefs(env.pearlCurrent.id); }
function pearlNext(auto,env){
  const all=env.pearlAll();
  if(all.length<2) return;
  /* Another pearl is another that can be taken in here. One that runs past the card is followed by a shorter one, twelve
     tries at most and before any of them is seen, so whatever fits this window is found in a few and not by luck; where none
     does, the first is given as it is, under its Show all. The one given is the reader's: automatic retries belong to Home's
     own selection (src/ui/pearlfit.js, a frame apart), never to a note a reader asked for, so it stays whatever its card
     does next. */
  const was=env.pearlCurrent, size=p=>String(p&&p.text||'').length;
  const pick=list=>{ try{ return env.Pearl.pick(list, env.pearlCurrent&&env.pearlCurrent.id); }catch(_){ return null; } };
  const shorter=()=>all.filter(p=>p!==was&&size(p)<size(env.pearlCurrent));
  const cut=p=>{ if(p) env.pearlCurrent=p; env.pearlPicked=auto===true?env.pearlCurrent:null; return pearlShow(env)&&env.pearlFit(); };
  let next=shorter();
  if(auto===true){ if(next.length) cut(pick(next)); return; }
  env.pearlSkips=0;
  const first=pick(all);
  let over=cut(first);
  for(let n=1;over&&n<12&&(next=shorter()).length;n++) over=cut(pick(next));
  if(over) cut(first);
  const announcement=document.getElementById('pearlAnnounce'), given=env.pearlCurrent;
  if(announcement&&given) announcement.textContent='New pearl: '+(given.concept||given.title);
}
/* The pearl put on its card; false where there is no card, or no pearl. */
function pearlShow(env){
  const el=document.getElementById('pearlBody');
  if(!el||!env.pearlCurrent) return false;
  /* Repaint in place: re-rendering the whole home screen to change one
     sentence would restart the ECG canvas and the heart behind it. Rebuilding
     the ladder from scratch also restarts its own stagger, which is the point
     — the steps should arrive one at a time on every pearl, not just the first. */
  el.innerHTML=env.pearlLadder(env.pearlCurrent);
  el.hidden=false;
  document.getElementById('pearlConcept').textContent=env.pearlCurrent.concept||env.pearlCurrent.title;
  const sourceButton=document.querySelector('.pearl-open'); if(sourceButton)sourceButton.title=env.pearlCurrent.source||'Your reference notes';
  const cap=document.getElementById('pearlCap');
  if(cap) cap.textContent=env.pearlCurrent.chapter||'From your notes';
  const card=document.getElementById('pearlCard');
  if(card){ card.classList.remove('pearl-all'); const home=card.closest('.home-wrap'); if(home) home.classList.remove('pearl-all-open'); }
  el.scrollTop=0;
  return true;
}
function dismissHello(env){
  try{ localStorage.setItem('accsap12.welcomed','1'); }catch(_){}
  const el=document.getElementById('homeHello');
  if(!el) return;
  /* Faded out rather than yanked: the card is directly under the doors, and
     removing it in one frame jumps everything below it upward. */
  el.classList.add('gone');
  /* Beside the pearl the welcome stood in the question of the day's place (src/app/home.js): the question takes it back,
     and the keyboard, if it was on the welcome, goes to the question's first option rather than to the page. */
  const had=el.contains(document.activeElement);
  setTimeout(()=>{ if(!el.parentNode) return;
    if(!el.classList.contains('hello-duo')){ el.remove(); return; }
    el.outerHTML=env.dailyHtml();
    const t=document.querySelector('#homeDuo .duo-tab[data-view="q"]'); if(t) t.textContent='Question';
    const f=had&&document.querySelector('#dailyQ .dq-opt'); if(f) f.focus({preventScroll:true}); },260);
}
function wallpaper(env){
  try { const v=localStorage.getItem('systole.wallpaper'); return env.Wallpaper.KINDS.indexOf(v)>0?v:'none'; } catch(_) { return 'none'; }
}
function prefersSteampunk(env){
  try { return localStorage.getItem('systole.heartModel')!=='anatomical'; } catch(_) { return true; }
}
function chooseSteampunk(open,env){
  try { localStorage.setItem('systole.heartModel',open?'steampunk':'anatomical'); } catch(_) {}
  env.toggleHeroMenu(false);
  env.syncHomeMotion();
  document.querySelector(open && document.getElementById('heroMedicalHeart')?.classList.contains('is-ready')
    ? '#heroMedicalHeart button' : '#heroHeartBtn')?.focus({preventScroll:true});
}
function toggleMotion(env){
  env.atlasPaused=!env.atlasPaused;
  document.getElementById('homePages')?.classList.toggle('atlas-paused',env.atlasPaused);
  const b=document.getElementById('atlasPause');
  if(b){b.innerHTML=env.icon(env.atlasPaused?'play':'pause','icon-sm')+'<span>'+(env.atlasPaused?'Play motion':'Pause motion')+'</span>';b.setAttribute('aria-pressed',String(env.atlasPaused));}

  env.syncHomeMotion();
}
/* The heart is the hero's one control: a tap opens its menu (motion, the chambers, the model's credit), where three
   round tools used to stand beside it. Closed by a second tap, by Escape, or by a tap anywhere else. */
function toggleMenu(force,ev,env){
  const menu=document.getElementById('heroMenu'), btn=document.getElementById('heroHeartBtn'); if(!menu||!btn) return;
  const open=typeof force==='boolean'?force:menu.hidden;
  menu.hidden=!open; btn.setAttribute('aria-expanded',String(open));
  /* Opened from the keyboard (a click with no pointer behind it), focus goes into the menu; a tap leaves it be. */
  if(open&&ev&&ev.detail===0){ const first=menu.querySelector('button:not([hidden])'); if(first) first.focus({preventScroll:true}); }
}
function brainPick(i,tap,env){
  const L=env.brainArtL&&env.brainArtL.L; if(!L||!L.nodes[i]) return;
  env.brainSel=i;
  if(tap&&env.brainLiveRun&&env.brainLiveRun.L===L) env.BrainMap.liveFire(env.brainLiveRun.st,L,i,Math.random,-1,'tap');
  document.querySelectorAll('#brainArt .neuron').forEach(g=>{ const on=+g.dataset.i===i; g.classList.toggle('sel',on); g.setAttribute('aria-pressed',String(on)); });
  const info=document.getElementById('brainInfo'); if(info) info.innerHTML=env.brainInfoHtml();
}
function brainTap(ev,env){ const g=ev.target.closest&&ev.target.closest('.neuron'); if(g) env.brainPick(+g.dataset.i,true); }
function brainKey(ev,env){
  const g=ev.target.closest&&ev.target.closest('.neuron'); if(!g) return;
  const L=env.brainArtL.L, i=+g.dataset.i, k=ev.key;
  if(k==='Enter'||k===' '){ ev.preventDefault(); env.brainPick(i,true); env.startQuiz(L.nodes[i].docId); return; }
  const step=k==='ArrowRight'||k==='ArrowDown'?1:k==='ArrowLeft'||k==='ArrowUp'?-1:0; if(!step) return;
  ev.preventDefault();
  const j=(i+step+L.nodes.length)%L.nodes.length, nx=document.querySelector(`#brainArt .neuron[data-i="${j}"]`);
  g.setAttribute('tabindex','-1'); if(nx){ nx.setAttribute('tabindex','0'); nx.focus(); }
}
function motionOK(env){ return !(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
/* Where the scroller is, as a fraction of a page (0 to 2): each page's depth, and which page is the current one. Read in
   a frame, so a glide costs one layout read per frame. */
function pagerScroll(env){ if(!homeRaf) homeRaf=requestAnimationFrame(()=>{ homeRaf=0; env.homePagerSync(); }); }
function pagerSync(env){
  const pg=document.getElementById('homePager'), root=document.getElementById('homePages');
  if(!pg||!root) return;
  const w=pg.clientWidth||1, f=Math.max(0,Math.min(2,pg.scrollLeft/w));
  pg.querySelectorAll('.home-page').forEach((el,i)=>el.style.setProperty('--hp-d',Math.min(1,Math.abs(f-i)).toFixed(4)));
  const i=Math.round(f);
  /* During go()'s glide the page is already the target (go marked it); the pages it passes are not current, so they do
     not move the capsule, the search or the back buttons. The glide's last frame syncs once, its tween then over. */
  if(env.homeTween&&root.dataset.page) return;
  if(i!==env.homePage||!root.dataset.page){ env.homePage=i; env.homeMark(); }
}
/* The current page is the one a screen reader reads; the others are inert until a door brings them in, so Tab never
   walks into a page that is off the screen. */
function mark(env){
  const root=document.getElementById('homePages'); if(!root) return;
  root.dataset.page=String(env.homePage);
  document.body.classList.toggle('home-dashboard-active',env.homePage===0);
  for(let i=0;i<3;i++){
    const page=document.getElementById('homePage'+i);
    if(page){ if(i===env.homePage){ page.removeAttribute('aria-hidden'); env.setInert(page,false); }
      else { page.setAttribute('aria-hidden','true'); env.setInert(page,true); } }
  }
  if(env.homePage===1){ env.homeFillBrain(); env.StatsScreen.survey(env.STATS_ENV); }
  env.syncHomeMotion();
  /* The header's capsule follows the page: shown on Brain and Labs, lit on the one in view (it runs when the page changes,
     and a glide changes it once, at its start: pagerSync leaves the pages it passes alone). */
  if(typeof env.gnavSync==='function') env.gnavSync();
}
/* The gauge and the chapter bars fill when the Brain page is first seen, not while it is off to the side. */
function fillBrain(env){
  const page=document.getElementById('homePage1'); if(!page||page.dataset.filled) return;
  page.dataset.filled='1';
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    /* A round cap on a zero-length arc is a dot, so an empty ring is not drawn at all. */
    page.querySelectorAll('circle[data-frac]').forEach(c=>{ const f=+c.dataset.frac||0;
      c.style.strokeDasharray=f.toFixed(1)+' 100'; c.classList.toggle('is-on',f>0); });
    page.querySelectorAll('.brain-bar i[data-w]').forEach(b=>{ b.style.width=(b.dataset.w||'0')+'%'; });
  }));
}
function go(i,env){
  const pg=document.getElementById('homePager'); if(!pg) return;
  i=Math.max(0,Math.min(2,i)); env.homePage=i; env.homeMark();
  const width=pg.clientWidth, from=pg.scrollLeft, to=i*width;
  if(env.homeTween){ cancelAnimationFrame(env.homeTween); env.homeTween=0; }
  const glide=width>0&&env.homeMotionOK()&&Math.abs(to-from)>=1; env.homeLastGo={to:i, glide};
  if(!glide){ pg.scrollLeft=to; env.homePagerSync(); return; }
  /* Eased by hand rather than scrollTo's smooth behaviour, which an iPad before 15.4 does not have; the snap is lifted
     for the glide, or it would pull every intermediate position back to a page. */
  pg.style.scrollSnapType='none';
  const t0=performance.now(), dur=420, start=from/width;
  const step=now=>{
    const k=Math.min(1,Math.max(0,(now-t0)/dur)), ease=1-Math.pow(1-k,3);
    /* An iPad can turn during the glide. Keep the same page fraction at the new width. */
    pg.scrollLeft=(start+(i-start)*ease)*pg.clientWidth;
    if(k<1) env.homeTween=requestAnimationFrame(step); else { env.homeTween=0; pg.style.scrollSnapType=''; env.homePagerSync(); }
  };
  env.homeTween=requestAnimationFrame(step);
}
/* Home is one page to the reader (the owner's choice, November 2026): no tab bar and no sideways swipe. Brain and Labs
   are reached by the two doors at its foot and left by the Home button at their top; the keyboard follows, to the page's
   Home button, or back to the door that was used. */
function open(i,env){
  const from=env.homePage; env.homeGo(i);
  /* Brain's and Labs' Home button is set aside while the header's capsule is up (gnav.css), so the way back is then the
     capsule's Home item. homeGo has already marked the page (homeMark runs gnavSync), so which one is drawn is known here. */
  const back=i===0?null:document.querySelector('#homePage'+i+' .home-back');
  const to=i===0?document.querySelector('#homePage0 .home-door[data-page="'+from+'"]')
    :back&&back.getClientRects().length?back:document.querySelector('#gnav .gnav-it[data-go="home"]');
  /* While the pages glide, each frame marks the page nearer the middle current and the others inert (homePagerSync), and
     an inert button loses focus: so focus is offered once the glide is over (homeTween is 0), each frame until it holds,
     for at most a few seconds. */
  let tries=240;
  const offer=()=>{ if(!to||!to.isConnected||--tries<=0) return;
    if(env.homeTween){ requestAnimationFrame(offer); return; }
    try{ to.focus({preventScroll:true}); }catch(_){ to.focus(); }
    if(document.activeElement!==to) requestAnimationFrame(offer); };
  requestAnimationFrame(offer);
}
/* After every render of the home screen: back to the page that was showing, without a glide, and kept there if the
   iPad turns (the page width changes and the scroller would otherwise land between two pages). */
function mountPager(env){
  const pg=document.getElementById('homePager'); if(!pg) return;
  pg.scrollLeft=env.homePage*pg.clientWidth;
  env.homePagerSync(); env.homeMark();
  if(!homeSized){ homeSized=true;
    window.addEventListener('resize',()=>{ const p=document.getElementById('homePager'); if(p){ p.scrollLeft=env.homePage*p.clientWidth; env.homePagerSync(); env.homeMark(); } }); }
}

/* Moved from the page in E1, part 7m, each as it stood (undoing the renames gives back the shell's text exactly). */
function goLabs(env){ env.homePage=2; env.goHome(); }

root.HomeScreen = { goLabs, homeHtml, labsHtml, brainHtml, brainArtHtml, brainInfoHtml, pearlLadderHtml, greet, helloSeen, showHello,
  brainState, brainUnits, brainLayout, brainArt, brainPage, homeState, pearlNow, avgRetention, home, syncMotion,
  pearlAll, pearlOpen, pearlNext, dismissHello, wallpaper, prefersSteampunk, chooseSteampunk, toggleMotion, toggleMenu,
  brainPick, brainTap, brainKey, motionOK, pagerScroll, pagerSync, mark, fillBrain, go, open, mountPager };
})(typeof window !== 'undefined' ? window : this);
