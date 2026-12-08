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
                     retentionSummary()               the average recall percentage and current-bank sample count
                     startedCount(), dueQuestions()   cards started in this bank, and those due now
                     masteryFor(ch)                   a chapter's mastery, 0 to 1
                     storageOK(), storageLine()       whether this device can save, and what it says of its storage
                     safariTabStorage()               whether this is a Safari tab, whose data has seven days
                     offlineCapable()                 whether the figures can be kept on this device
                     chIcon, e, icon                  the page's helpers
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
     4. Predicted retention with its colour, across how many scheduled cards, and a bar for each of the
        next seven days.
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
     reset(env)           asks, then clears the scores, the missed list, the schedule, the streak, the days,
                          where each quiz was left and the mock blocks, saves and goes home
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
   match(u) and fetch(u, o) the browser's caches.match() and fetch(); paint() its offlinePaint().

   Then export and import, as the page wrote them; the page keeps exportMarkup() and importMarkup() as one line
   each, with their defaults, handing the document and BACKUP_ENV:
     exportBackup(encrypted, trigger, doc, env)   unless a backup is being written or restored: busy; for an
                          encrypted one, a new passphrase, or nothing on a cancel; storage asked, the log and
                          ink flushed, the notes' images gathered; the file written and downloaded under today's
                          name, its address let go after four seconds; with every image there it waits to be
                          confirmed; Progress drawn again, and the reader told. Anything failing says so. Not
                          busy at the end. Resolves true when a file was offered, else false.
     importBackup(trigger, doc, env)              unless one is: a JSON file offered; once read, busy; an
                          encrypted one opened with its passphrase; the page's check; storage asked; the images,
                          ink, notes, references, log, conversations, record and what Apex keeps restored and
                          written, each into the page's own variable as well as storage; storage flushed, waiting
                          no longer than the page's wait; the reader told what was and was not kept. Not busy at
                          the end.
   env (BACKUP_ENV): backup() the page's BACKUP_STATE, whose busy, pending, ink, notes, refs, log, chats and foreign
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

function retentionHtml(kit){
  const {retentionSummary,forecast7,e}=kit;
  const {percent:r,count}=retentionSummary();
  if(r===null) return '';
  const col=r>=85?'var(--green-ink)':r>=65?'var(--amber-ink)':'var(--red-ink)';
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
    <div class="panel-h">Predicted retention</div>
    <div class="retention-row">
      <div class="retention-num" style="color:${col}">${r}%</div>
      <div class="retention-sub">Average chance you'd recall a reviewed card today, across ${count} scheduled card${count===1?'':'s'}.</div>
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
  const retentionTile=()=>retentionHtml(kit), calibPanel=()=>calibHtml(LOG,kit), mockPanel=()=>mockHtml({mocks:S.mocks},kit);
  const days=last30();
  const maxA=Math.max(1,...days.map(d=>d.a));
  const totalA=Object.values(S.daily).reduce((s,d)=>s+d.a,0);
  const totalC=Object.values(S.daily).reduce((s,d)=>s+d.c,0);
  const acc=totalA?Math.round(totalC/totalA*100):0;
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
    ${kit.embedded?'':`<button class="btn sb-back" data-action="goHome">${icon('arrow-left','icon-sm')} Home</button>`}
    <header class="page-head"><span class="page-eyebrow">${icon('trending-up','icon-sm')} Progress</span>
      <${kit.embedded?'h2':'h1'} class="page-title">Your progress</${kit.embedded?'h2':'h1'}>
      <p class="page-sub">${ok?icon('check','icon-sm')+' Saved locally on this device':icon('alert','icon-sm')+' Local storage unavailable — use Export'}</p></header>

    <div class="stat-grid">
      <div class="stat-tile"><div class="st-v">${S.reviewStreak||0}</div><div class="st-l">day streak ${icon('flame','icon-sm')}</div></div>
      <div class="stat-tile"><div class="st-v">${totalA}</div><div class="st-l">answered</div></div>
      <div class="stat-tile"><div class="st-v">${acc}%</div><div class="st-l">accuracy</div></div>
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
      <div class="panel-h">Chapter mastery · ${seen}/${TOTAL_Q} cards started</div>
      <div class="mast-grid">${rings}</div>
    </div>

    <div class="panel">
      <div class="panel-h">Your data</div>
      <div class="data-row">
        <button class="btn sb-back" data-action="exportMarkup">⤓ Export everything</button>
        <button class="btn sb-back" data-action="exportMarkup" data-encrypted="true">Export encrypted backup</button>
        ${pendingBackupSave?'<button class="btn sb-back" data-action="confirmBackupSaved">I saved the backup file</button>':''}
        <button class="btn sb-back" data-action="importMarkup">⤒ Import backup</button>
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
  const S=env.state();
  S.sinceBackup=Math.max(0,(S.sinceBackup||0)-pending.reviews);
  S.lastBackup=pending.at;env.save();env.setPending(null);
  env.render();env.toast('Saved backup confirmed. Keep the file somewhere safe.');
}
function reset(env){
  if(!confirm('Reset all scores, the missed-question list, and your spaced-repetition schedule?'))return;
  const S=env.state();
  S.chStats={};S.missed=new Set();S.missedRight={};S.sessionCorrect=0;S.sessionTotal=0;
  env.unsummarise();
  S.quizCorrect=0;S.quizTotal=0;S.srs={};S.reviewStreak=0;S.lastReviewDay=null;S.daily={};
  S.resume={};S.resumed=false;
  S.mocks=[];S.mockLast=null;S.mock=null;env.clearMock();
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
function storageNow(env){ return storageLine(env.persisted(),env.state().lastBackup,env.now()); }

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

/* caches.match() with no cache named searches every cache the origin has, so
   this asks the same question the worker's fetch handler asks, without needing
   to know what the worker called its cache. */
async function countFigures(env){
  const O=env.offline();
  if(!env.capable()) return O.job;
  const urls=env.figures();
  O.job.total=urls.length;
  let have=0;
  for(let i=0;i<urls.length;i+=24){
    const batch=urls.slice(i,i+24);
    const hits=await Promise.all(batch.map(u=>
      env.match(u).then(r=>env.isImage(r)).catch(()=>false)));
    have+=hits.filter(Boolean).length;
  }
  O.job.have=have; O.job.counted=true;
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
  const todo=[];
  for(const u of urls) if(!env.isImage(await env.match(u).catch(()=>null))) todo.push(u);
  O.job.have=urls.length-todo.length;
  let i=0;
  async function worker(){
    while(i<todo.length&&!O.job.stop){
      const u=todo[i++];
      /* The response is discarded on purpose: the worker's fetch handler has
         already put a clone in the cache by the time this resolves, and
         holding 19 MB of decoded image in the tab would be the one way to
         make this feature worse than the problem. A failure is skipped
         rather than fatal — one missing figure is not a reason to abandon
         the other four hundred. */
      try{
        const r=await env.fetch(u,{cache:'no-store'});
        if(env.isImage(r)) O.job.have++;
        else { O.job.bad++; await env.purge(u); }
      }catch(_){ O.job.bad++; }
      env.paint();
    }
  }
  await Promise.all([worker(),worker(),worker(),worker(),worker(),worker()]);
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
  card.classList.toggle('all-here',done);
  const bar=card.querySelector('.off-fill'); if(bar) bar.style.width=pct+'%';
  const val=card.querySelector('.off-val');
  if(val) val.textContent=!O.job.counted?'checking…'
    :done?`all ${O.job.total} figures on this device`
    :`${O.job.have} of ${O.job.total} figures here`;
  /* Said out loud rather than swallowed: a silent shortfall is how you end up
     revising from a bank of broken images. */
  const note=card.querySelector('.off-note');
  if(note) note.textContent=O.job.bad
    ?`${O.job.bad} did not come back as an image — if this is behind a sign-in, open it in a browser tab, sign in again, and retry.`
    :done?'This device has the whole bank. It works with no network at all.'
    :'Pull every figure down once and the bank works with no network at all.';
  card.classList.toggle('has-trouble',O.job.bad>0);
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
    const text=JSON.stringify({v:6,ink:B.ink,notes:B.notes,assets,
      refs:B.refs,
      log:B.log,
      chat:env.load('accsap12.chat',{}),stats:env.usable(env.load('accsap12.v2',{})),
      mem:env.memory().all()});
    const prepared={at:env.now(),reviews:env.state().sinceBackup||0};
    const output=encrypted?JSON.stringify(await env.crypto().encrypt(text,passphrase)):text;
    const blob=env.blob([output],{type:'application/json'});
    const a=doc.createElement('a');
    a.href=env.url().createObjectURL(blob);
    a.download=(encrypted?'systole-encrypted-backup-':'accsap12-annotations-')+env.today()+'.json';
    a.click(); env.later(()=>env.url().revokeObjectURL(a.href),4000);
    B.pending=missing.length?null:prepared;
    // Home mounts Brain's Progress panel even while another pager page is active.
    const screen=env.state().screen;
    if(screen==='stats'||screen==='home')env.render();
    if(!missing.length)env.toast('Download requested. After checking the saved file, confirm it in Progress → Your data.');
    if(missing.length) env.toast('Backup exported without '+missing.length+' image'+(missing.length>1?'s':'')+' your notes cite: '+(missing.length>1?'they are':'it is')+' not on this device.');
    return true;
  }catch(_){ env.toast('Backup could not be exported.'); return false; }
  finally{B.busy=false;}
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
        const assetsStored=d.assets==null||await env.refAssets().restoreBackup(d.assets);
        const writes=[];
        if(d.ink)  { B.ink=d.ink; writes.push(env.saveInk()); }
        if(d.notes){ B.notes=d.notes; writes.push(env.saveJSON(env.noteKey(),B.notes)); }
        if(d.refs){ B.refs=d.refs; writes.push(env.saveJSON('accsap12.ref',B.refs));
          env.invalidate(); }
        if(d.log&&Array.isArray(d.log)){ B.log=d.log; writes.push(env.saveJSON(env.logKey(),B.log)); }
        /* Every other line here updates the live variable as well as the
           store; this one only wrote, so a restored backup's conversations
           did not appear until the app was next launched. */
        if(d.chat){ B.chats=d.chat; writes.push(env.saveJSON('accsap12.chat',d.chat)); }
        if(d.stats){
          const S=env.state();
          Object.assign(S,progress);
          B.foreign={}; for(const k of Object.keys(d.stats)) if(!env.schemaKeys().includes(k)) B.foreign[k]=d.stats[k];
          /* The record kept is the backup's, as it is. A backup with no flagged list says nothing of the flags made since, and a
             reload must not lose them, so they go into it; with none made there is nothing to add. */
          writes.push(env.saveJSON('accsap12.v2',d.stats.flagged!=null||!S.flagged.size?d.stats:Object.assign({},d.stats,{flagged:[...S.flagged]})));
          env.applyTheme();
        }
        if(d.mem) writes.push(env.memory().replaceAll(d.mem));
        const writesStored=await Promise.race([env.store().flush(),new Promise(resolve=>env.later(()=>resolve(false),env.wait()))]);
        env.toast(!writesStored||writes.includes(false)?'Annotations restored for this visit, but storage did not confirm every change. Keep the backup and retry before closing.'
          :assetsStored?'Annotations restored.':'Annotations restored for this visit, but the images could not be saved. Export a backup before closing.'); env.render();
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
    ${encrypt?'<p>Choose a unique passphrase of at least '+env.crypto().MIN_PASSPHRASE+' characters and keep it somewhere safe. You will need it to restore this file.</p>':'<p>Enter the passphrase used to export this file.</p>'}
    <label>Passphrase<input name="passphrase" type="password" autocomplete="${encrypt?'new-password':'current-password'}" required></label>
    ${encrypt?'<label>Confirm passphrase<input name="confirmation" type="password" autocomplete="new-password" required></label>':''}
    <p role="status"></p>
    <div class="data-row">
      <button type="submit" class="btn sb-back">${encrypt?'Download encrypted file':'Unlock and restore'}</button>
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

function validate(d,env){
  const record=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
  if(!record(d)||(d.v!=null&&(!Number.isInteger(d.v)||d.v<1||d.v>6))) throw new Error('Invalid backup.');
  const safe=v=>{ if(v&&typeof v==='object') for(const k of Object.keys(v)){
    if(['__proto__','constructor','prototype'].includes(k)) throw new Error('Unsafe backup key.'); safe(v[k]);
  }};
  safe(d);
  for(const k of ['ink','notes','chat','stats']) if(d[k]!=null&&!record(d[k])) throw new Error('Invalid '+k);
  for(const k of ['refs','log','mem']) if(d[k]!=null&&!Array.isArray(d[k])) throw new Error('Invalid '+k);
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

root.StatsScreen = { screenHtml, calibHtml, retentionHtml, mockHtml, survey, confirmBackup, reset, go, countFigures, download, stop, storageLine, figures, paintFigures,
  exportBackup, importBackup, build, forecast, last30, safariTab, storageOK, storageNow, persist, passphrase, validate, capable, purge };
})(typeof window !== 'undefined' ? window : this);
