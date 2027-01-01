/* ═════════════════════════════════════════════
   stats.js — the Progress screen: the streak and totals, the figures kept on this device, predicted
   retention and the week ahead, calibration, the mock blocks handed in, the last thirty days, chapter
   mastery, and the reader's data.

   It was buildStats(), calibPanel() with pct() and secs(), retentionTile() and mockPanel() in
   app/systole.html (docs/ROADMAP.md, E1 step 3). They are here as functions of what they are given, so
   what the screen says can be held without a page:

     screenHtml(S, LOG, CHAPTERS, CH_COLORS, kit)   the screen's markup, as a string
     calibHtml(LOG, kit)                            the calibration panel, or nothing before anything is rated
     retentionHtml(kit)                             predicted retention and the next seven days, or nothing
                                                    before a card is scheduled
     mockHtml(S, kit)                               the blocks handed in, the last eight, or nothing before one

       S           the page's state. Read, never changed: daily, reviewStreak, srs and mocks. The two panels
                   that read srs and mocks are each handed that field alone, under the name S, so the screen's
                   own function is seen to read all four.
       LOG         the review log: its length, and what Calib makes of it
       CHAPTERS    the bank's chapters, a ring each
       CH_COLORS   the chapters' accents
       kit         what the screen uses of the page, under the page's names:
                     Calib, MockExam                  src/core/calib.js and src/core/mockexam.js
                     certainWrongQs()                 the bank's questions answered Certain and wrong and not since
                                                      answered right (Calib.certainWrong over the log), newest first
                     TOTAL_Q, CH_SHORT                how many questions the bank has; the chapters' short names
                     pendingBackupSave                a backup written and not yet confirmed saved, as it stands
                                                      when the screen is drawn
                     last30(), forecast7()            the last thirty days answered, and the cards due each of
                                                      the next seven
                     retentionSummary()               the average recall percentage, its sample in the current bank, and how
                                                      many cards seen today it leaves out
                     firstScore()                     the first tries' percent and its range (StudyPlan.overall), null
                                                      where there are too few to say
                     startedCount(), dueQuestions()   cards started in this bank, and those due now
                     masteryFor(ch)                   a chapter's mastery, 0 to 1
                     storageOK(), storageLine()       whether this device can save, and what it says of its storage
                     safariTabStorage()               whether this is a Safari tab, whose data has seven days
                     offlineCapable()                 whether the figures can be kept on this device
                     chIcon, e, icon                  the page's helpers
                     back                             the page of Home that goHome opens, by name
                   Those functions are the page's because they read its state, its storage or its browser, and
                   other screens and handlers use them too.

   The parameters carry the names the page uses for the same things, so the bodies below moved as they
   stood. tests/verify-statsscreen-pure.js holds what follows, and the page's lines that hand these over.

   THE SCREEN'S OWN FUNCTIONS (docs/ROADMAP.md, E1 part 5c). buildStats() and the five functions only it reaches
   came here too; the page keeps each name as one line over STATS_ENV, and still hands the five to the markup by
   those names in the kit, because suites call forecast7() and buildStats() from inside the page.
     build(embedded, env)   the survey of the figures started when the screen stands alone (not in Home's pager),
                            then screenHtml() over the page's state, its log, its chapters, their accents and the kit
     forecast(env)          the cards due each of the next seven days, from today on the reader's calendar:
                            ProgressStats.forecast over the bank, the schedule, today and the exam date
     last30(env)            the last thirty days answered, ending today: ProgressStats.last30 over the days kept
     safariTab(env)         whether this is a Safari tab, whose data has seven days: WebKit deletes all of a site's
                            script-writable storage (localStorage, IndexedDB, the service worker's registration and
                            cache) after seven days of Safari use with no interaction on the site; the first party of a
                            Home Screen web app is exempt (webkit.org/tracking-prevention). persist() is not said to
                            lift that cap, and the database copy src/core/store.js keeps goes with the rest. So in a tab
                            the defences are the Home Screen and a backup, and the data panel says so. Apple's vendor
                            string marks WebKit; 'installed' is set on <html> at boot for a Home Screen app. A
                            navigator or document that throws is no Safari tab
     storageOK(env)         whether this device can save: a key written and removed; storage that throws cannot
     storageNow(env)        storageLine() over whether storage was made persistent, the last backup and the clock
   and of the env: env.log() LOG; env.chapters() CHAPTERS; env.colors() CH_COLORS; env.kit(embedded) the kit above;
   env.pool() POOL; env.today() todayISO(); env.progressStats() ProgressStats; env.persisted() PERSISTED; env.now()
   the clock; env.nav() navigator; env.doc() document; env.storage() localStorage, each asked when it is used.

   WHAT THE SCREEN SAYS:

     1. Whether progress is saved on this device, and the way home.
     2. The streak, how many answered, the accuracy, and how many are due now.
     3. Where figures can be kept on this device, the card the page's survey fills in, with the download.
     4. Predicted retention with its colour, across how many scheduled cards last seen before today, or
        that it is too soon to say when every one was seen today; and a bar for each of the next seven days.
     5. Calibration: how often "Certain" was wrong, a bar for each band, the button that practises the
        questions answered Certain and wrong, a Brier score a week, the pace right and wrong, and where
        the misses come from.
     6. The mock blocks handed in: the last eight as bars, and the last one in words.
     7. The last thirty days as a line and a heat map.
     8. A ring for each chapter's mastery, each starting a quiz in that chapter.
     9. The reader's data: export, the confirmation a pending backup asks for, import, reset, the Safari
        tab's warning, how many reviews are logged and the state of the storage.

   The buttons name actions, not inline handlers (docs/ROADMAP.md, E2), which the page's ACTIONS table calls
   (src/core/actions.js): goHome, startCertainWrong, exportMarkup, confirmBackupSaved, importMarkup and resetProgress, each by
   the page's function of that name; startChapter, which starts a quiz in the chapter a ring carries in
   data-ch, through e(); and offlineButton, the figures card's button, which stops a download while one runs
   and starts one otherwise.

   THE WIRING (docs/ROADMAP.md, E1). Four of the page's functions came here, as the page wrote them; the page
   keeps confirmBackupSaved(), resetProgress() and goStats() as one line each, and buildStats() calls survey()
   before it draws:
     survey(env)          when the figures can be kept here and no download runs, the page's survey of them,
                          after the paint
     confirmBackup(env)   with a backup written and not confirmed, takes its reviews off the count since the last
                          backup, keeps its time as the last backup's, saves, forgets it, draws and says so
     reset(env)           asks, then clears the scores, the practice counts, the missed list, the schedule, the streak, the days,
                          the exam date, the question of the day, where each quiz was left and the mock blocks, saves and goes home
     go(env)              the screen shown, drawn, and put at its top
   env is what they use of the page, each asked when it is used (STATS_ENV): state() its S; render(), top(),
   save(), toast(m) and home() its render(), toTop(), save(), toast() and goHome(); pending() and setPending(v)
   its pendingBackupSave; unsummarise() its sessionSummarised set back to false; clearMock() its two mock records
   removed, the block in progress and then the last handed in; capable() and busy() whether the figures can be
   kept and whether a download runs; later(f) f after the paint; survey() its offlineSurvey().

   Then the figures card's, as the page wrote it; the page keeps offlineSurvey(), offlineDownload(),
   offlineStop() and offlinePaint() as one line each, handing OFFLINE_ENV:
     countFigures(env)       counts the figures already in the cache, 24 at a time, then paints; where the
                             figures cannot be kept, counts nothing and hands back the job as it is
     download(env)           unless one runs, a new job; counts what is here, then fetches the rest six at a time
                             until done or stopped, a reply that is not an image counted bad and purged, painting
                             after each; then the job is not busy and not stopping, and painted
     stop(env)               the running download asked to stop after the figures it is fetching
     storageLine(persisted, lastBackup, now)
                             what the page says of its storage: whether the browser has granted it eviction protection
                             (persisted true), refused it (false) or not said yet (null), and how many days ago the last
                             backup was (lastBackup, ms), counted on the calendar from its local day to today's, never
                             fewer than 0, or that there has been none; the page's storageLine(), handed PERSISTED,
                             S.lastBackup and the clock
     figures(imgs)           every distinct figure URL the bank's IMGS (question id → URLs) names, in the order
                             first named: not a data: URI (the single file's, which is already here), not a value
                             that is not a string, and nothing for no IMGS; the page's offlineFigures()
     paintFigures(doc, env)  the card painted in place: its bar, its count, its note, whether all are here or
                             any failed, and the button's words and whether it can be tapped
   env (OFFLINE_ENV): offline() the page's OFFLINE_STATE, whose job is its offlineJob; capable(), figures(),
   isImage(r) and purge(u) its offlineCapable(), offlineFigures(), offlineIsImage() and offlinePurge();
   match(u) storedFigure(u, env), the figure in the content cache of the worker controlling the page, worker() that
   worker, caches() the browser's caches, fetch(u, o) the browser's fetch(); paint() its offlinePaint().

   Then export and import, as the page wrote them; the page keeps exportMarkup() and importMarkup() as one line
   each, with their defaults, handing the document and BACKUP_ENV:
     exportBackup(encrypted, trigger, doc, env)   unless a backup is being written or restored: busy; for an
                          encrypted one, a new passphrase, or nothing on a cancel; storage asked, the log and
                          ink flushed, the notes' images gathered; the file written and downloaded under today's
                          name, its address let go after four seconds; with images and matching counters it waits to be
                          confirmed; Progress drawn again, and the reader told. Anything failing says so. Not
                          busy at the end. Resolves true when a file was offered, else false.
     importBackup(trigger, doc, env)              unless one is: a JSON file offered; once read, busy; an
                          encrypted one opened with its passphrase; the page's check; storage asked; the images,
                          ink, notes, references, log, conversations, record and what Apex keeps restored and
                          written, then published after storage confirms; on error attempt rollback, waiting
                          no longer than the page's wait; the reader told what was and was not kept. Not busy at
                          the end.
   env (BACKUP_ENV): progressEnv() the storage and schema state for rollback; backup() the page's BACKUP_STATE, whose busy, pending, ink, notes, refs, log, chats and foreign
   are its backupBusy, pendingBackupSave, INK, NOTES, REF, LOG, CHATS and FOREIGN; state() its S; passphrase(),
   storeReady(), toast(), render(), flushLog(), flushInk(), load(), usable(), validate(), saveInk(), saveJSON(),
   invalidate(), applyTheme() and today() its requestBackupPassphrase(), storeReadyOrNull(), toast(), render(),
   flushLog(), flushInk(), loadJSON(), usableStats(), validateAnnotationBackup(), saveInkNow(), saveJSON(),
   invalidateIndex(), applyTheme() and todayISO(); refAssets(), memory(), store() and crypto() its RefAssets,
   Memory, Store and BackupCrypto; noteKey(), logKey(), schemaKeys() and wait() its NOTE_KEY, LOG_KEY, SCHEMA_KEYS
   and STORE_WAIT_MS; now() Date.now(); later(f, ms) a timer; blob(), url() and reader() a Blob, URL and a new
   FileReader.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

function pct(x){ return Math.round(x*100)+"%"; }
function secs(ms){ return ms==null?"—":(ms<10000?(ms/1000).toFixed(1):Math.round(ms/1000))+"s"; }
function calibHtml(LOG, kit){
  const {Calib,certainWrongQs,e}=kit;
  const cal=Calib.calibration(LOG), sp=Calib.speed(LOG), rs=Calib.reasons(LOG), tr=Calib.brierTrend(LOG,8);
  const cw=certainWrongQs().length;
  if(!cal.rated && !sp.n && !rs.tagged) return "";
  const bars=cal.bands.map(function(b){
    const w = b.accuracy==null ? 0 : Math.round(b.accuracy*100);
    const val = b.accuracy==null ? ("needs "+(Calib.MIN_SAMPLES-b.n)+" more") : pct(b.accuracy);
    return '<div class="cb-row"><span class="cb-lab">'+e(b.label)+'</span>'
      + '<span class="cb-track"><span class="cb-fill" style="width:'+w+'%"></span></span>'
      + '<span class="cb-val'+(b.accuracy==null?" cb-thin":"")+'">'+e(val)+'</span></div>';
  }).join("");
  const head = cal.certainButWrong==null
    ? '<div class="cb-head cb-thin">Rate a few more answers and this will show how often "Certain" was wrong.</div>'
    : '<div class="cb-head">Certain, and wrong: <b>'+pct(cal.certainButWrong)+'</b>'
      + '<span class="cb-sub">the gap you cannot feel from the inside</span></div>';
  /* docs/ROADMAP.md, S5: the questions answered Certain and wrong and not since answered right, to practise. */
  const queue = !cw ? '' : '<button class="btn cb-go" type="button" data-action="startCertainWrong">Practise the '
    + (cw===1 ? 'one' : cw) + ' answered Certain and wrong</button>';
  /* A Brier score a week, once two weeks each have enough rated answers; a week with too few says so. */
  const week = function(w){
    const d=new Date(w.week+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'});
    return '<div class="cb-row"><span class="cb-lab">'+e(d)+'</span>'
      + '<span class="cb-track"><span class="cb-fill" style="width:'+(w.brier==null?0:Math.round(w.brier*100))+'%"></span></span>'
      + '<span class="cb-val'+(w.brier==null?' cb-thin':'')+'">'+e(w.brier==null?w.n+' rated':w.brier.toFixed(2))+'</span></div>';
  };
  const trend = !cal.rated ? '' : '<div class="panel-h cb-h2">Calibration by week</div>' + (!tr.enough
    ? '<div class="cb-thin">A score a week shows here once two weeks each have '+Calib.MIN_SAMPLES+' rated answers.</div>'
    : '<div class="cb-sub">Brier score: the gap between how sure you said you were and how it went. Lower is better.</div>'
      + tr.weeks.map(week).join(''));
  const speed = !sp.enough ? '<div class="cb-thin">Not enough timed answers yet.</div>'
    : '<div class="cb-row2">Correct in <b>'+secs(sp.correctMs)+'</b> · wrong in <b>'+secs(sp.wrongMs)+'</b>'
      + (sp.fragile ? '<span class="cb-sub">right, but slower than your wrong answers — the concept is there, the retrieval is not yet</span>' : "")
      + '</div>';
  const mix = !rs.enough ? '<div class="cb-thin">'+(rs.misses? "Tag a few misses and the pattern shows here." : "No misses recorded.")+'</div>'
    : rs.counts.filter(function(c){return c.n;}).sort(function(a,b){return b.n-a.n;}).map(function(c){
        return '<div class="cb-row"><span class="cb-lab">'+e(c.label)+'</span>'
          + '<span class="cb-track"><span class="cb-fill" style="width:'+Math.round(c.share*100)+'%"></span></span>'
          + '<span class="cb-val">'+pct(c.share)+'</span></div>';
      }).join("");
  return '<div class="panel"><div class="panel-h">Calibration · '+cal.rated+' rated</div>'
    + head + bars + queue + trend
    + '<div class="panel-h cb-h2">Pace</div>' + speed
    + '<div class="panel-h cb-h2">Where the misses come from</div>' + mix
    + '</div>';
}

/* The number nearest to the exam's comes first: what the reader gets right of questions they had not met. Recall below is
   memory of questions already seen, and runs thirty points higher; it was the largest figure here, in green (the review of
   2 January 2027). */
function firstHtml(kit){
  const {firstScore}=kit, f=firstScore();
  if(!f.total) return '';
  return `<div class="panel" id="firstPanel">
    <div class="panel-h">On questions new to you</div>
    <div class="retention-row">
      <div class="first-num">${f.percent===null?'—':f.percent+'%'}</div>
      <div class="retention-sub">${f.percent===null
        ?`Too soon to say: ${f.total} first ${f.total===1?'try':'tries'} so far, and it starts at ${f.need}.`
        :`right at your first try, over ${f.total} questions. On one you have not met, expect ${f.lo} to ${f.hi}%. Of the numbers here, this is the nearest to the exam.`}</div>
    </div>
  </div>`;
}

function retentionHtml(kit){
  const {retentionSummary,forecast7,e}=kit;
  const {percent:r,count,today}=retentionSummary();
  if(r===null&&!today) return '';
  const cards=n=>`${n} card${n===1?'':'s'}`;
  const fc=forecast7();
  const maxN=Math.max(1,...fc.map(d=>d.n));
  const bars=fc.map((d,i)=>{
    const dow=new Date(d.d+'T00:00:00').toLocaleDateString(undefined,{weekday:'short'})[0];
    const h=Math.round((d.n/maxN)*28)+4;
    return `<div class="fc-bar-wrap" title="${e(d.d)}: ${d.n} due">
      <div class="fc-bar" style="height:${h}px"></div>
      <span class="fc-n">${d.n}</span><span class="fc-dow">${i===0?'today':e(dow)}</span></div>`;
  }).join('');
  return `<div class="panel">
    <div class="panel-h">Memory of what you have seen</div>
    <div class="retention-row">
      <div class="retention-num">${r===null?'—':r+'%'}</div>
      <div class="retention-sub">${r===null
        ?`Too soon to say: ${today===1?'your 1 card was':`all ${cards(today)} were`} seen today, and nothing has had time to fade. It starts tomorrow.`
        :`Average chance you'd recall a card today, across ${cards(count)} last seen before today. It says nothing of questions you have not met.${today?` The ${cards(today)} seen today ${today===1?'is':'are'} left out.`:''}`}</div>
    </div>
    <div class="fc-title">Next 7 days</div>
    <div class="fc-row">${bars}</div>
  </div>`;
}

function mockHtml(S, kit){
  const {MockExam,e}=kit;
  const h=S.mocks.slice(-8);
  if(!h.length) return '';
  const pc=x=>Math.round(100*x.correct/x.n);
  const bars=h.map(x=>{
    const p=pc(x), cls=p>=80?'g':p>=60?'a':'r';
    const d=new Date(x.ts).toLocaleDateString(undefined,{month:'short',day:'numeric'});
    const t=x.limit!=null?MockExam.fmtClock(x.ms)+' of '+MockExam.fmtClock(x.limit,'down'):MockExam.fmtClock(x.ms);
    return `<div class="mk-bar ${cls}" role="listitem" data-pct="${p}" title="${e(d)}: ${x.correct} of ${x.n}, ${p}%, ${e(t)}"><b>${p}%</b>
      <span class="mk-col"><i style="height:${Math.max(4,p)}%"></i></span><span class="mk-d">${e(d)}</span><em>${x.n} q</em></div>`;
  }).join('');
  const last=S.mocks[S.mocks.length-1], per=Math.round(last.ms/last.n/1000);
  return `<div class="panel" id="mockPanel"><div class="panel-h">Mock exam blocks · ${S.mocks.length}</div>
    <div class="mk-hist" role="list">${bars}</div>
    <div class="ref-hint">Last: ${pc(last)}%, ${last.correct} of ${last.n} in ${e(MockExam.fmtClock(last.ms))}, about ${per} s a question. A question left blank counts as wrong, as it does in the real exam.</div></div>`;
}

function weekLine(days, daily){
  let answered=0, correct=0, active=0, sessions=0, recordedSessions=false;
  for(const day of days){
    answered+=day.a;
    correct+=day.c;
    if(day.a>0) active++;
    const row=daily[day.d];
    if(row&&Number.isSafeInteger(row.sessions)&&row.sessions>=0){
      sessions+=row.sessions;
      recordedSessions=true;
    }
  }
  const activity=answered?`${answered} answered · ${Math.round(100*correct/answered)}% correct · ${active} active ${active===1?'day':'days'}`:'No answers';
  const completed=recordedSessions?` · ${sessions} ${sessions===1?'session':'sessions'} completed`:'';
  return `<p class="ref-hint">${activity}${completed}</p>`;
}

function screenHtml(S, LOG, CHAPTERS, CH_COLORS, kit){
  const {TOTAL_Q,CH_SHORT,pendingBackupSave,last30,startedCount,dueQuestions,masteryFor,storageOK,storageLine,safariTabStorage,offlineCapable,chIcon,e,icon}=kit;
  const firstTile=()=>firstHtml(kit), retentionTile=()=>retentionHtml(kit), calibPanel=()=>calibHtml(LOG,kit), mockPanel=()=>mockHtml({mocks:S.mocks},kit);
  const days=last30();
  const maxA=Math.max(1,...days.map(d=>d.a));
  const totalA=Object.values(S.daily).reduce((s,d)=>s+d.a,0);
  const first=kit.firstScore();
  const seen=startedCount();
  const dueN=dueQuestions().length;
  const ok=storageOK();

  const heat=days.map(d=>{
    const lvl=d.a===0?0:d.a<5?1:d.a<15?2:d.a<30?3:4;
    return `<div class="heat-cell l${lvl}" title="${d.d}: ${d.a} answered, ${d.c} correct"></div>`;
  }).join('');

  const spark=(()=>{
    const w=280,h=54,n=days.length;
    const pts=days.map((d,i)=>{
      const x=i/(n-1)*w;
      const y=h-(d.a/maxA)*(h-6)-3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
      <polyline points="${pts}" fill="none" stroke="var(--teal)" stroke-width="2"
        stroke-linejoin="round" stroke-linecap="round"/>
    </svg>`;
  })();

  const rings=CHAPTERS.map(ch=>{
    const m=masteryFor(ch), pct=Math.round(m*100);
    const col=CH_COLORS[ch]||'var(--teal)';
    const R=26, C=2*Math.PI*R;
    return `<button class="mast" style="--accent:${col}" data-action="startChapter" data-ch="${e(ch)}">
      <svg viewBox="0 0 64 64" class="mast-ring">
        <circle cx="32" cy="32" r="${R}" fill="none" stroke="var(--border)" stroke-width="5"/>
        <circle cx="32" cy="32" r="${R}" fill="none" stroke="${col}" stroke-width="5"
          stroke-dasharray="${C}" stroke-dashoffset="${C*(1-m)}" stroke-linecap="round"
          transform="rotate(-90 32 32)"/>
      </svg>
      <span class="mast-ico">${chIcon(ch)}</span>
      <span class="mast-pct">${pct}%</span>
      <span class="mast-name">${e(CH_SHORT[ch]||ch.split(' ')[0])}</span>
    </button>`;
  }).join('');

  return `<div class="home-wrap anim-fade">
    ${kit.embedded?'':`<button class="btn sb-back" type="button" data-action="goHome">${icon('arrow-left','icon-sm')} ${kit.back||'Home'}</button>`}
    <header class="page-head">
      <${kit.embedded?'h2':'h1'} class="page-title">Your progress</${kit.embedded?'h2':'h1'}>
      <p class="page-sub">${ok?icon('check','icon-sm')+' Saved locally on this device':icon('alert','icon-sm')+' Local storage unavailable — use Export'}</p></header>

    <div class="stat-grid">
      <div class="stat-tile"><div class="st-v">${S.reviewStreak||0}</div><div class="st-l">day streak ${icon('flame','icon-sm')}</div></div>
      <div class="stat-tile"><div class="st-v">${totalA}</div><div class="st-l">answered</div></div>
      <div class="stat-tile"><div class="st-v">${first.percent===null?'—':first.percent+'%'}</div><div class="st-l">at first try</div></div>
      <div class="stat-tile"><div class="st-v">${dueN}</div><div class="st-l">due now</div></div>
    </div>
    ${offlineCapable()?`<div class="off-card" id="offlineCard">
      <div class="off-head">
        <span class="off-tag">${icon('image','icon-sm')} On this device</span>
        <span class="off-val">checking…</span>
      </div>
      <div class="off-track"><span class="off-fill" style="width:0%"></span></div>
      <div class="off-foot">
        <span class="off-note">Pull every figure down once and the bank works with no network at all.</span>
        <button class="off-btn" data-action="offlineButton">Download the rest</button>
      </div>
    </div>`:''}
    ${firstTile()}
    ${retentionTile()}
    ${calibPanel()}
    ${mockPanel()}

    <section class="panel" aria-labelledby="weeklyActivity">
      <h2 id="weeklyActivity" class="panel-h">Weekly activity</h2>
      <h3 class="page-h3">Last 7 days</h3>
      ${weekLine(days.slice(-7),S.daily)}
      <h3 class="page-h3">Previous 7 days</h3>
      ${weekLine(days.slice(-14,-7),S.daily)}
    </section>

    <div class="panel">
      <div class="panel-h">Last 30 days</div>
      ${spark}
      <div class="heat">${heat}</div>
      <div class="heat-key"><span>less</span>
        <i class="heat-cell l0"></i><i class="heat-cell l1"></i><i class="heat-cell l2"></i>
        <i class="heat-cell l3"></i><i class="heat-cell l4"></i><span>more</span></div>
    </div>

    <div class="panel">
      <div class="panel-h">What you remember, by chapter · ${seen} of ${TOTAL_Q} seen</div>
      <div class="mast-grid">${rings}</div>
    </div>

    <div class="panel">
      <div class="panel-h">Your data</div>
      <div class="data-row">
        <button class="btn sb-back" data-action="exportMarkup">${icon('download','icon-sm')} Export everything</button>
        <button class="btn sb-back" data-action="exportMarkup" data-encrypted="true">Export encrypted backup</button>
        ${pendingBackupSave?'<button class="btn sb-back" data-action="confirmBackupSaved">I saved the backup file</button>':''}
        <button class="btn sb-back" data-action="importMarkup">${icon('upload','icon-sm')} Import backup</button>
        <button class="btn sb-back" data-action="resetProgress">Reset progress</button>
      </div>
      ${safariTabStorage()?`<div class="notice" id="safariTabNote"><span>${icon('alert')}</span><span><b>Add Systole to your Home Screen to keep this.</b>
        In a Safari tab, Safari deletes a site's saved data (progress, schedule, notes, ink and the downloaded bank) after
        seven days of use without a visit here. The Home Screen app is exempt. Share, then Add to Home Screen; and export a backup.</span></div>`:''}
      <div class="ref-hint">${LOG.length} reviews logged · ${storageLine()}<br>
        Progress, ink, notes and review schedule live in this device's local storage.
        iPadOS can clear that for files opened directly from Files — export a backup before any system update.
        <p class="app-disclaim">For board preparation and education only — not a clinical
        decision-support tool, and not a substitute for current guidelines or professional
        judgement.</p></div>
    </div>
  </div>`;
}

/* The wiring, as the page wrote it (docs/ROADMAP.md, E1). Reset asks with confirm() written here, message and all, so
   the scan in tests/verify-ui-pure.js finds the dialog where it is and holds it to its list. */
function survey(env){
  /* After paint, and never blocking it: four hundred cache lookups are fast
     but they are not free, and nothing on screen is waiting for the answer.
     Here rather than in mountHero because this is where the card is now. */
  if(env.capable()&&!env.busy()){
    env.later(function(){ env.survey(); });
  }
}
function confirmBackup(env){
  const pending=env.pending();
  if(!pending)return;
  if(root.Store&&root.Store.logConflict&&root.Store.logConflict()){
    env.setPending(null);
    env.render();
    env.toast('Review log not saved. Keep this copy and reload before confirming a new backup.');
    return;
  }
  try{
    if(restorePending(env.storage(),root.BankSession?root.BankSession.key(RESTORE_KEY):RESTORE_KEY)){
      env.setPending(null);
      env.render();
      env.toast('Restore incomplete. Keep and reimport the original backup.');
      return;
    }
  }catch(_){env.toast('Cannot check restore status. Keep the file and retry.');return;}
  const S=env.state();
  const before={sinceBackup:S.sinceBackup,lastBackup:S.lastBackup};
  S.sinceBackup=Math.max(0,(S.sinceBackup||0)-pending.reviews);
  S.lastBackup=pending.at;
  if(!env.save()){
    Object.assign(S,before);
    env.toast('Could not save the confirmation. Keep the file and retry when storage is available.');
    return;
  }
  env.setPending(null);
  env.render();env.toast('Saved backup confirmed. Keep the file somewhere safe.');
}
function reset(env){
  if(!confirm('Reset all scores, the missed-question list, your spaced-repetition schedule, the exam date, and the question of the day?'))return;
  const S=env.state();
  S.chStats={};S.missed=new Set();S.missedRight={};S.sessionCorrect=0;S.sessionTotal=0;
  env.unsummarise();
  S.quizCorrect=0;S.quizTotal=0;S.srs={};S.hearts={};S.practice={};S.reviewStreak=0;S.lastReviewDay=null;S.daily={};
  S.resume={};S.resumed=false;S.examDate=null;S.held=null;
  S.mocks=[];S.mockLast=null;S.mock=null;env.clearMock();env.clearDaily();
  env.save();env.home();
}
function go(env){ env.state().screen='stats'; env.render(); env.top(); }

/* The screen's own functions, as the page wrote them: buildStats(), forecast7(), last30(), safariTabStorage(),
   storageOK() and storageLine()'s reading of the page. */
function build(embedded, env){
  if(!embedded) survey(env);
  return screenHtml(env.state(),env.log(),env.chapters(),env.colors(),env.kit(embedded));
}
function forecast(env){ const S=env.state(); return env.progressStats().forecast(env.pool(),S.srs,env.today(),S.examDate); }
function last30(env){ return env.progressStats().last30(env.state().daily,env.today()); }
function safariTab(env){
  try{ return env.nav().vendor==='Apple Computer, Inc.'&&!env.doc().documentElement.classList.contains('installed'); }
  catch(_){ return false; }
}
function storageOK(env){
  try{ const k='__t'+env.now(); const ls=env.storage(); ls.setItem(k,'1'); ls.removeItem(k); return true; }
  catch(_){ return false; }
}
// A tab can close between the synchronous writes and the IndexedDB flush.
// Keep only the names of sections still needing a confirmed restore.
const RESTORE_KEY='accsap12.restorePending';
const RESTORE_SECTIONS=['refs','stats','mem','ink','notes','log','chat','lab'];
/* The Practice Lab's schedule, streak and recent items (src/lab/progress.js, LabProgress.KEY): a record of its own, by its
   name here because the split build loads that module only when the Lab is opened. It makes sure of what it reads each time. */
const LAB_KEY='systole-lab-v1';
function restorePending(storage,key){
  return !!storage.getItem(key)||!!(root.RefAssets&&root.RefAssets.hasStaged());
}
function storageNow(env){
  try{
    if(restorePending(env.storage(),root.BankSession?root.BankSession.key(RESTORE_KEY):RESTORE_KEY))
      return 'Restore incomplete. Keep your original backup and import it again before confirming a new backup.';
  }catch(_){ /* The storage status below still applies. */ }
  return storageLine(env.persisted(),env.state().lastBackup,env.now());
}
function restoreMarker(storage,sections){
  if(sections.length)storage.setItem(RESTORE_KEY,sections.join(','));
  else storage.removeItem(RESTORE_KEY);
}

/* The figures card, as the page wrote it: offlineSurvey(), offlineDownload(), offlineStop() and offlinePaint().
   env.offline() is the page's OFFLINE_STATE, whose job is the page's offlineJob, read afresh at every use: the
   download replaces it, and Stop and the ACTIONS table reach it by name. */

/* Days ago by the calendar, as AGENTS.md asks of a day: a backup at nine last night is a day ago this morning, where
   elapsed hours rounded said 0, and one at eleven three nights ago is three days ago, where they said 2. */
const FSRS = root.FSRS || (typeof require === 'function' && require('../core/fsrs.js').FSRS);
function storageLine(persisted, lastBackup, now){
  const p = persisted===null ? 'checking storage'
          : persisted ? 'storage granted eviction protection (not permanent — keep exporting backups)'
          : 'storage not persistent — export regularly';
  const day = t => FSRS.localDateToISO(new Date(t));
  const b = lastBackup
          ? 'last backup '+Math.max(0,FSRS.daysBetween(day(lastBackup),day(now)))+'d ago'
          : 'never backed up';
  return p+' · '+b;
}

/* Every distinct figure URL the bank references. IMGS is id → array of URLs in
   the split build; a data: URI here would mean the single-file build, where
   this whole feature is inapplicable, so those are filtered rather than
   fetched. */
function figures(imgs){
  const seen=Object.create(null), out=[];
  try{
    for(const id in imgs){
      const list=imgs[id]; if(!list||!list.length) continue;
      for(const u of list){
        if(typeof u!=='string'||u.slice(0,5)==='data:'||seen[u]) continue;
        seen[u]=1; out.push(u);
      }
    }
  }catch(_){ }
  return out;
}

/* HERE MEANS IN THE WORKER'S OWN CONTENT CACHE. Its fetch handler serves a figure from that cache alone
   (scripts/build-pwa.js), so a copy in any other cache on this origin, an older build's or another app's, is not here
   offline, though caches.match() over the origin would find it. The page hands the module storedFigure() as match().
   The cache's name is asked of the worker controlling the page, once for each worker (the lookups of a survey share the
   one question). With none controlling it, or none naming a cache, nothing is here; that answer is kept five seconds,
   so a survey does not wait on a silent older worker once a batch, and a later one asks again. */
const ownCaches=new WeakMap();
function askContent(w){
  if(!w||typeof MessageChannel==='undefined') return Promise.resolve(null);
  return new Promise(done=>{
    const ch=new MessageChannel();
    const end=n=>{clearTimeout(t);try{ch.port1.close();}catch(_){} done(n);};
    const t=setTimeout(()=>end(null),3000);
    ch.port1.onmessage=ev=>{const n=ev.data&&ev.data.content;end(typeof n==='string'&&n?n:null);};
    try{w.postMessage({type:'systole-offline'},[ch.port2]);}catch(_){end(null);}
  });
}
function ownCache(env){
  const w=env.worker&&env.worker(), was=ownCaches.get(env);
  if(was&&was.w===w&&!(was.none&&Date.now()-was.none>5000)) return was.p;
  const now={w,none:0};
  now.p=askContent(w).then(n=>n?env.caches().open(n):null).catch(()=>null).then(c=>{ if(!c) now.none=Date.now(); return c; });
  ownCaches.set(env,now);
  return now.p;
}
async function storedFigure(u,env){
  const c=await ownCache(env);
  return c?c.match(u):undefined;
}
/* Bound outstanding cache reads and keep misses in bank order, even when
   the browser finishes the reads in a different order. */
async function missingFigures(urls,env,job){
  const todo=[];
  for(let i=0;i<urls.length;i+=24){
    const batch=urls.slice(i,i+24);
    const hits=await Promise.all(batch.map(u=>
      env.match(u).then(r=>env.isImage(r)).catch(()=>false)));
    if(env.offline().job!==job) return null;
    batch.forEach((u,k)=>{if(!hits[k]) todo.push(u);});
  }
  return todo;
}
async function countFigures(env){
  const O=env.offline(), job=O.job;
  if(!env.capable()||job.busy) return job;
  const urls=env.figures();
  job.total=urls.length;
  const missing=await missingFigures(urls,env,job);
  /* A download replaces the job. Its final recount owns the card even if
     the survey that started before the tap finishes after the download. */
  if(!missing||O.job!==job) return O.job;
  job.have=urls.length-missing.length; job.counted=true;
  if(!missing.length){ job.bad=0; if(job.unsaved) job.unsaved=0; }
  env.paint();
  return O.job;
}
/* Six at a time. Enough to saturate a laptop on the same wifi, few enough that
   the tab stays responsive and a phone hotspot is not hammered. */
async function download(env){
  const O=env.offline();
  if(!env.capable()||O.job.busy) return;
  const urls=env.figures();
  O.job={have:O.job.have,total:urls.length,bad:0,busy:true,stop:false,counted:true};
  env.paint();
  const todo=await missingFigures(urls,env,O.job);
  if(!todo) return;
  O.job.have=urls.length-todo.length;
  let i=0;
  const got=new Set();
  async function worker(){
    while(i<todo.length&&!O.job.stop){
      const u=todo[i++];
      /* The response is discarded on purpose: the worker stores a clone
         asynchronously, and
         holding 19 MB of decoded image in the tab would be the one way to
         make this feature worse than the problem. A failure is skipped
         rather than fatal — one missing figure is not a reason to abandon
         the other four hundred. */
      try{
        const r=await env.fetch(u,{cache:'no-store'});
        if(env.isImage(r)){ O.job.have++; got.add(u); }
        else { O.job.bad++; await env.purge(u); }
      }catch(_){ O.job.bad++; }
      env.paint();
    }
  }
  await Promise.all([worker(),worker(),worker(),worker(),worker(),worker()]);
  /* A reply that is an image is not yet a stored one: the worker stores it in waitUntil, after answering, through
     keepable(), and only while it controls the page. So the end is a count of the cache. A figure this download fetched
     as an image and not found yet is looked for again a few times while that write lands (one never fetched, as after
     Stop, is not); what is still not there was downloaded and not saved. */
  const fetched=O.job.have;
  const here=async u=>{ for(let k=0;k<4;k++){ if(env.isImage(await env.match(u).catch(()=>null))) return true; if(!got.has(u)) return false; if(k<3) await new Promise(r=>setTimeout(r,250)); } return false; };
  let have=0;
  for(let i=0;i<urls.length;i+=24) have+=(await Promise.all(urls.slice(i,i+24).map(here))).filter(Boolean).length;
  O.job.have=have; O.job.unsaved=Math.max(0,fetched-have);
  O.job.busy=false; O.job.stop=false;
  env.paint();
}
function stop(env){ env.offline().job.stop=true; }
/* Repainted in place. render() would remount the hero — an ECG canvas and a
   WebGL heart — several hundred times over the course of a download. */
function paintFigures(doc, env){
  const O=env.offline();
  const card=doc.getElementById('offlineCard'); if(!card) return;
  const pct=O.job.total?Math.round(O.job.have/O.job.total*100):0;
  const done=O.job.counted&&O.job.total>0&&O.job.have>=O.job.total;
  const verifying=done&&O.job.busy;
  card.classList.toggle('all-here',done);
  const bar=card.querySelector('.off-fill'); if(bar) bar.style.width=pct+'%';
  const val=card.querySelector('.off-val');
  if(val) val.textContent=!O.job.counted||verifying?'checking…'
    :done?`all ${O.job.total} figures on this device`
    :`${O.job.have} of ${O.job.total} figures here`;
  /* Said out loud rather than swallowed: a silent shortfall is how you end up
     revising from a bank of broken images. */
  const note=card.querySelector('.off-note');
  if(note) note.textContent=O.job.bad
    ?`${O.job.bad} did not come back as an image — if this is behind a sign-in, open it in a browser tab, sign in again, and retry.`
    :O.job.unsaved>0?`${O.job.unsaved} downloaded but not saved for offline use — close Systole, open it again, and retry.`
    :verifying?'Checking which figures were saved for offline use.'
    :done?'This device has the whole bank. It works with no network at all.'
    :'Pull every figure down once and the bank works with no network at all.';
  card.classList.toggle('has-trouble',O.job.bad>0||O.job.unsaved>0);
  const btn=card.querySelector('.off-btn');
  if(btn){
    btn.textContent=O.job.busy?'Stop':done?'Up to date':'Download the rest';
    btn.disabled=!O.job.busy&&done;
  }
}

/* Export and import, as the page wrote them: exportMarkup() and importMarkup(). env.backup() is the page's BACKUP_STATE,
   whose fields are its backupBusy, pendingBackupSave, INK, NOTES, REF, LOG, CHATS and FOREIGN, read and written there
   at every use. The page guarded some of its names with typeof; each is declared in the page before either can run,
   so the guards never chose the other way and are gone. */
async function exportBackup(encrypted, trigger, doc, env){
  const B=env.backup();
  if(B.busy)return false;
  B.busy=true;
  try{
    const passphrase=encrypted?await env.passphrase(true,trigger):null;
    if(encrypted&&passphrase===null)return false;
    if(!(await env.storeReady())){ env.toast('Storage is not responding, so the backup was not exported. Reload and try again.'); return false; }
    env.flushLog();
    env.flushInk();
    const {assets,missing}=await env.refAssets().backup(B.refs.map(r=>r.body));
    const chat=env.load('accsap12.chat',{}),stats=env.usable(env.load('accsap12.v2',{})),daily=env.load('accsap12.dailyq',null),lab=env.load(LAB_KEY,null);
    const state=env.state();
    const stale=(root.Store&&root.Store.logConflict&&root.Store.logConflict())||['sessionTotal','sessionCorrect','sinceBackup','lastBackup'].some(k=>
      (state[k]||0)!==(stats[k]||0))||(state.examDate||null)!==(stats.examDate||null);
    const bank=env.bankSession?root.BankSeal.evidence(env.bankSession()):{};
    const text=JSON.stringify({v:6,bankSeal:bank.bankSeal,bankAnchor:bank.bankAnchor,ink:B.ink,notes:B.notes,assets,
      refs:B.refs,
      log:B.log,
      chat,stats,daily,
      mem:env.memory().all(),
      lab:isRecord(lab)?lab:undefined});
    const prepared={at:env.now(),reviews:env.state().sinceBackup||0};
    const output=encrypted?JSON.stringify(await env.crypto().encrypt(text,passphrase)):text;
    const blob=env.blob([output],{type:'application/json'});
    const a=doc.createElement('a');
    a.href=env.url().createObjectURL(blob);
    a.download=(encrypted?'systole-encrypted-backup-':'accsap12-annotations-')+env.today()+'.json';
    a.click(); env.later(()=>env.url().revokeObjectURL(a.href),4000);
    let interrupted=true;
    try{ interrupted=restorePending(env.progressEnv().storage(),RESTORE_KEY); }catch(_){}
    B.pending=missing.length||stale||interrupted?null:prepared;
    // Home mounts Brain's Progress panel even while another pager page is active.
    const screen=env.state().screen;
    if(screen==='stats'||screen==='home')env.render();
    if(interrupted)env.toast('Restore unconfirmed. This export may be incomplete. Keep your original backup.');
    else if(stale)env.toast('Exported progress differs from this session.'+(missing.length?' Images are also missing.':'')+
      ' Keep your original backup and retry after checking storage.');
    else if(!missing.length)env.toast('Download requested. After checking the saved file, confirm it in Progress → Your data.');
    else if(missing.length) env.toast('Backup exported without '+missing.length+' image'+(missing.length>1?'s':'')+' your notes cite: '+(missing.length>1?'they are':'it is')+' not on this device.');
    return true;
  }catch(_){ env.toast('Backup could not be exported.'); return false; }
  finally{B.busy=false;}
}
/* Keep the old page visible until storage confirms the replacement. Check
   synchronous writes first so a full local store never starts an IDB import.
   Undo in reverse order on failure; a second storage failure can prevent undo. */
async function restoreRecords(d,progress,env){
  const B=env.backup(),S=env.state(),undo=[];
  B.restoring=true;
  try{
  const flush=()=>Promise.race([env.store().flush(),new Promise(resolve=>env.later(()=>resolve(false),env.wait()))]);
  function local(key,value){
    const context=env.progressEnv(),storage=context.storage(),before=storage.getItem(key);
    const seen=context.seen(),previous=seen[key],version=context.version;
    if(!env.saveJSON(key,value))throw new Error('Storage refused');
    undo.push(()=>{
      if(before===null)storage.removeItem(key);
      else storage.setItem(key,before);
      if(key in seen)seen[key]=previous;
      if(key==='accsap12.v2')context.version=version;
    });
  }
  function managed(key,value,previous){
    undo.push(()=>env.saveJSON(key,previous));
    if(env.saveJSON(key,env.store().replacing(value))===false)throw new Error('Storage refused');   // all of it, not merged with another window's
  }
  const images=d.assets!=null&&Object.keys(d.assets).length>0;
  let storage,prior=[],marked=false,remaining=[];
  try{
    storage=env.progressEnv().storage();
    const pending=(storage.getItem(RESTORE_KEY)||'').split(',');
    prior=RESTORE_SECTIONS.concat('images').filter(k=>pending.includes(k));
    const replacing=RESTORE_SECTIONS.filter(k=>d[k]!=null);
    if(images)replacing.push('images');
    remaining=prior.filter(k=>!replacing.includes(k));
    // The warning must survive a stop before the first record write, even
    // if the image database never answers or its transaction is aborted.
    restoreMarker(storage,[...remaining,...replacing]);
    marked=true;
    if(d.assets!=null){
      const assets=env.refAssets();
      if(!await assets.restoreBackup(d.assets)){
        env.toast('Images could not be saved. Keep the original backup and retry. No records were replaced.');
        return;
      }
      // Already committed images need no recovery journal.
      if(images&&!assets.hasStaged()&&replacing.length>1)
        restoreMarker(storage,[...remaining,...replacing.filter(k=>k!=='images')]);
    }
    env.flushInk();env.flushLog();
    if(d.stats){
      /* What a backup made before it existed says nothing of stays, in the record written as in the page: the flags, and Echo
         Studio's hearts (src/core/progressdata.js, fromBackup). */
      const record=Object.assign({},d.stats);
      if(record.flagged==null&&S.flagged.size)record.flagged=[...S.flagged];
      if(record.hearts==null&&Object.keys(S.hearts||{}).length)record.hearts=S.hearts;
      if(!('held' in record)&&S.held)record.held=S.held;
      local('accsap12.v2',record);
    }
    if(d.mem){
      const memory=env.memory(),previous=memory.all();
      undo.push(()=>memory.replaceAll(previous));
      if(memory.replaceAll(d.mem)===false)throw new Error('Memory refused');
    }
    if(d.refs)managed('accsap12.ref',d.refs,B.refs);
    if(d.ink)managed('accsap12.ink',d.ink,B.ink);
    if(d.notes)managed(env.noteKey(),d.notes,B.notes);
    if(Array.isArray(d.log))managed(env.logKey(),d.log,B.log);
    if(d.chat)managed('accsap12.chat',d.chat,B.chats);
    if(d.daily)local('accsap12.dailyq',d.daily);
    if(d.lab)local(LAB_KEY,d.lab);                          // a backup made before it was in one says nothing of it, and it stays
    if(!await flush())throw new Error('Flush failed');
    if(images){
      const assets=env.refAssets();
      if(!await assets.finishRestore(d.assets))throw new Error('Image commit failed');
      if(assets.hasStaged())remaining.push('images');
    }
    restoreMarker(storage,remaining);
  }catch(_){
    let recovered=true;
    for(const revert of undo.reverse()){
      try{ if(revert()===false)recovered=false; }catch(_){ recovered=false; }
    }
    try{ if(undo.length&&!await flush())recovered=false; }catch(_){ recovered=false; }
    if(marked&&recovered&&!images){
      try{ restoreMarker(storage,prior); }catch(_){ recovered=false; }
    }
    env.toast('Restore stopped because storage did not confirm every change. '+
      (recovered?'':'Some records may have changed. ')+'Keep the original backup and retry.');
    return;
  }
  if(d.ink)B.ink=d.ink;
  if(d.notes)B.notes=d.notes;
  if(d.refs){B.refs=d.refs;env.invalidate();}
  if(Array.isArray(d.log))B.log=d.log;
  if(d.chat)B.chats=d.chat;
  if(d.stats){
    Object.assign(S,progress);
    B.foreign={};
    for(const k of Object.keys(d.stats))if(!env.schemaKeys().includes(k))B.foreign[k]=d.stats[k];
    env.applyTheme();
  }
  env.toast(remaining.length?'Some sections still need recovery. Reimport the original backup.':'Annotations restored.');
  }finally{ B.restoring=false; }
}
// Only labels and counts reach the dialog. An empty collection still replaces local data.
function restorePreview(d,identity){
  const labels={refs:'References',stats:'Study progress',mem:'Apex memories',ink:'Ink entries',
    notes:'Note entries',log:'Review log',chat:'Chats',lab:'Practice Lab items'};
  const sections=RESTORE_SECTIONS.filter(k=>d[k]!=null).map(k=>{
    const of=k==='lab'?d.lab.cards||{}:d[k], count=Array.isArray(of)?of.length:Object.keys(of).length;
    const unit=k==='stats'?(count===1?' field':' fields'):'';
    return labels[k]+' ('+count+unit+')';
  });
  const lines=['Restore this backup?'];
  if(identity==='unknown')lines.push('Bank origin unknown. Continue only to adopt these records for this bank.');
  if(sections.length)lines.push('', 'Replace these sections on this device? Empty sections can clear existing data.', ...sections);
  if(d.assets!=null)lines.push('', 'Images ('+Object.keys(d.assets).length+') to import');
  return lines.join('\n');
}
function importBackup(trigger, doc, env){
  const B=env.backup();
  if(B.busy)return;
  const inp=doc.createElement('input');
  inp.type='file'; inp.accept='application/json';
  inp.onchange=()=>{
    const f=inp.files[0]; if(!f)return;
    const r=env.reader();
    r.onerror=()=>env.toast('That file could not be read.');
    r.onload=async()=>{
      if(B.busy)return;
      B.busy=true;
      try{
        let d=JSON.parse(r.result);
        const encrypted=env.crypto().isEncrypted(d);
        if(encrypted){
          const passphrase=await env.passphrase(false,trigger);
          if(passphrase===null)return;
          try{d=JSON.parse(await env.crypto().decrypt(d,passphrase));}
          catch(_){env.toast('Wrong passphrase or damaged encrypted backup. Your data is unchanged.');return;}
          // The encrypted format always wraps an export made by this app.
          if(!Number.isInteger(d?.v))throw new Error('Invalid encrypted backup payload.');
        }
        const progress=env.validate(d);
        if(!(await env.storeReady())){ env.toast('Storage is not responding, so nothing was restored. Reload and try again.'); return; }
        /* Judged against this profile's anchor as well as its revision (src/core/bankseal.js, restorable()). */
        const identity=env.bankSession?root.BankSeal.restorable(d,env.bankSession()):'unknown';
        if(identity==='mismatch'){
          env.toast('This backup belongs to a different bank. Open the original bank to restore it. Nothing changed.');
          return;
        }
        if(!doc.defaultView.confirm(restorePreview(d,identity)))return;
        B.pending=null;
        await restoreRecords(d,progress,env);
        env.render();
      }catch(e){ env.toast('That file could not be read.'); }
      finally{B.busy=false;}
    };
    r.readAsText(f);
  };
  inp.click();
}

/* Moved from the page in E1, part 7e, each as it stood: persist(env) was requestPersistence() (PERSIST_ENV, PERSISTED the
   page's); passphrase(encrypt, trigger, env) the passphrase dialog and validate(d, env) the backup's check, both handed
   BACKUP_ENV; capable(env) and purge(url, env) were offlineCapable() and offlinePurge(), handed OFFLINE_ENV. */
function persist(env){
  if(!env.nav().storage||!env.nav().storage.persist) return;
  env.nav().storage.persist().then(granted=>{
    env.persisted=granted;
    if(env.S().screen==='stats'||(env.S().screen==='home'&&env.homePage()===1)) env.render();
  }).catch(()=>{});
}

function passphrase(encrypt,trigger,env){
  if(!env.crypto().available()){
    env.toast('Encrypted backups need Web Crypto. Open Systole from its HTTPS address.');
    return null;
  }
  const dialog=env.doc().createElement('dialog');
  const native=typeof dialog.showModal==='function';
  const action=encrypt?'Export encrypted backup':'Restore encrypted backup';
  dialog.id='backupPassphrase';
  dialog.setAttribute('role','dialog');
  dialog.setAttribute('aria-modal','true');
  dialog.setAttribute('aria-labelledby','backupPassphraseTitle');
  dialog.innerHTML=`<form method="dialog">
    <h2 id="backupPassphraseTitle">${action}</h2>
    ${encrypt?'<p>Choose a unique passphrase of at least '+env.crypto().MIN_PASSPHRASE+' characters and keep it somewhere safe. You will need it to restore this file.</p>':'<p>Enter the passphrase to review what will be replaced before you restore.</p>'}
    <label>Passphrase<input name="passphrase" type="password" autocomplete="${encrypt?'new-password':'current-password'}" required></label>
    ${encrypt?'<label>Confirm passphrase<input name="confirmation" type="password" autocomplete="new-password" required></label>':''}
    <p role="status"></p>
    <div class="data-row">
      <button type="submit" class="btn sb-back">${encrypt?'Download encrypted file':'Unlock and review'}</button>
      <button type="button" class="btn sb-back">Cancel</button>
    </div>
  </form>`;
  const form=dialog.querySelector('form');
  return new Promise((resolve,reject)=>{
    let passphrase=null;
    const backdrop=native?null:env.doc().createElement('div');
    const hidden=[];
    const finish=()=>{
      form.reset();
      dialog.remove();
      backdrop?.remove();
      for(const [el,label] of hidden){
        env.inert(el,false);
        if(label===null)el.removeAttribute('aria-hidden');else el.setAttribute('aria-hidden',label);
      }
      if(trigger?.isConnected)trigger.focus();
      resolve(passphrase);
    };
    const close=()=>{if(native)dialog.close();else finish();};
    dialog.addEventListener('close',finish,{once:true});
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    dialog.addEventListener('keydown',event=>{
      event.stopPropagation();
      if(event.key==='Escape'){event.preventDefault();close();return;}
      if(native||event.key!=='Tab')return;
      const controls=form.querySelectorAll('input,button');
      const first=controls[0],last=controls[controls.length-1];
      if(event.shiftKey&&env.doc().activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&env.doc().activeElement===last){event.preventDefault();first.focus();}
    });
    form.querySelector('button[type="button"]').onclick=close;
    form.onsubmit=event=>{
      event.preventDefault();
      const value=form.elements.passphrase.value;
      /* A new file needs the length BackupCrypto asks of it; a restore asks none, so an older file opens with its own. */
      if(encrypt&&!env.crypto().longEnough(value)){
        form.querySelector('[role="status"]').textContent='Use at least '+env.crypto().MIN_PASSPHRASE+' characters.';
        form.elements.passphrase.focus();
        return;
      }
      if(encrypt&&value!==form.elements.confirmation.value){
        form.querySelector('[role="status"]').textContent='The passphrases do not match.';
        form.elements.confirmation.focus();
        return;
      }
      passphrase=value;
      close();
    };
    env.doc().body.appendChild(dialog);
    if(native){
      try{dialog.showModal();form.elements.passphrase.focus();}catch(error){dialog.remove();reject(error);}
      return;
    }
    backdrop.id='backupPassphraseBackdrop';
    env.doc().body.insertBefore(backdrop,dialog);
    dialog.setAttribute('data-fallback','');
    dialog.setAttribute('open','');
    form.elements.passphrase.focus();
    for(const el of env.doc().body.children){
      if(el===dialog||el===backdrop||el.hasAttribute('inert')||el.inert)continue;
      hidden.push([el,el.getAttribute('aria-hidden')]);
      env.inert(el,true);
      el.setAttribute('aria-hidden','true');
    }
  });
}

const isRecord=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
function validate(d,env){
  const record=isRecord;
  if(!record(d)||(d.v!=null&&(!Number.isInteger(d.v)||d.v<1||d.v>6))) throw new Error('Invalid backup.');
  const safe=v=>{ if(v&&typeof v==='object') for(const k of Object.keys(v)){
    if(['__proto__','constructor','prototype'].includes(k)) throw new Error('Unsafe backup key.'); safe(v[k]);
  }};
  safe(d);
  for(const k of ['ink','notes','chat','stats']) if(d[k]!=null&&!record(d[k])) throw new Error('Invalid '+k);
  for(const k of ['refs','log','mem']) if(d[k]!=null&&!Array.isArray(d[k])) throw new Error('Invalid '+k);
  if(d.lab!=null&&(!record(d.lab)||(d.lab.cards!=null&&!record(d.lab.cards))||(d.lab.days!=null&&!record(d.lab.days))||(d.lab.recent!=null&&!Array.isArray(d.lab.recent)))) throw new Error('Invalid Practice Lab record.');
  if(d.refs&&d.refs.some(r=>!record(r)||typeof r.body!=='string'||!env.noteReviews().valid(r.recallSchedule,env.fsrs()))) throw new Error('Invalid reference.');
  if(d.v===6&&!record(d.assets)) throw new Error('Missing backup images.');
  if(d.assets!=null) env.refAssets().validateBackup(d.assets);
  return d.stats?env.fromBackup(d.stats):null;
}

function capable(env){
  return typeof window!=='undefined' && window.SPLIT_BUILD===true
      && typeof caches!=='undefined' && env.imgs()!==undefined;
}

async function purge(url,env){
  try{
    const names=await env.caches().keys();
    for(const n of names){ const c=await env.caches().open(n); await c.delete(url); }
  }catch(_){ }
}

root.StatsScreen = { screenHtml, calibHtml, firstHtml, retentionHtml, mockHtml, survey, confirmBackup, reset, go, countFigures, download, stop, storageLine, figures, paintFigures, storedFigure,
  exportBackup, importBackup, build, forecast, last30, safariTab, storageOK, storageNow, persist, passphrase, validate, capable, purge };
})(typeof window !== 'undefined' ? window : this);
