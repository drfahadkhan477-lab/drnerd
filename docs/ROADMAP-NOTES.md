# Systole: review and roadmap, November and December 2026 (history)

The record of what was decided and why. Code comments cite its items by id. What is open now is on GitHub: [ROADMAP.md](ROADMAP.md).

Written 2026-11-10 from a whole-repository review of `master` at `af0e384`.
The findings are observations of that commit, not maintained claims: a later
commit may already have changed one. The plan is the owner's to reorder.

Every item has an id (`F1`, `E2`, `S3` …) and a model tier, so a session can be
started with "do S1 from docs/ROADMAP-NOTES.md" on the model that item names. The tier
table is in section 7.

These notes and [the roadmap](ROADMAP.html) share milestone IDs, while [the design plan](DESIGN-PLAN.md)
uses its own A, D and F IDs, so include the document name when referring to one of those items.

**Done since:** F1, F2, F3 (the Apex button; the chip is PR #339's), F5, F6,
F7, F8 (it needs one dashboard step) and S1 (first answer only), in PR #340. Each item below says what
was done.

**On 6 December 2026** (master at `a13f199a`, through #602): since the
overview of #582, E1 moved the readers and leaves of #584 to #596 (the
related question's card is in review as #604); S10 landed (#593, with
#597's retry count); and work outside the roadmap merged: the Home
dashboard and its optional hero heart (#598, #599), five storage fixes
(#600), the cloud environment file (#601) and Memorizer's note-study tools
(#602). At the owner's request #603 removes `verify-contrast` (D2) and the
brightness and contrast sliders. The owner chose Gemini alone for Apex's
live work (A1, A3). Two things wait on the owner: a Gemini key in the
environment and a spending limit for A3, and a working Cloudflare token
(this session's was refused, so the `APEX_DB` binding of F8 and the Pages
secrets were not read).

**On 9 December 2026** (master at `c973d66`, through #665): E1 is done.
The owner chose to make Systole a public app: import-only questions, Apex
with the user's own key, Google Play first. `docs/PUBLIC-APP.md` is that
plan and its order; its first PR adds `npm run build:public`.

**On 14 December 2026** (master at `1b9eaca0`, through #703): a whole-repository
review, `docs/REVIEW-2026-12-14.md`, holds the status of every lane and the
findings, ranked. Since 9 December:
- **Public app:** steps 2 and 3 are done (#671). Step 4's code (#691), step
  5's TWA scaffold (#694) and step 7's size report (#692) are in. What
  remains of them is the owner's.
- **Design plan:** sections A to F, and H1 to H4, are done (#669–#690,
  #698–#701). H4's live 3D is off until E5's battery readings, and B5 waits
  on an iPad session.
- **Apex:** flagged keys no longer reach retrieval (#693). Verified attribution
  and role-aware quotas are in (#696, #697), so F8's `APEX_DB` is now
  required once `APEX_OWNER_EMAIL` is set. A retired Gemini model is
  refreshed once (#703).
- **Backup:** it confirms before it writes and detects an interrupted restore
  (#702).
- **Shell budget:** raised to 340 KiB (#681), then to 360 KiB on 18 December 2026.

The review's two high findings are fixed in the PR that adds it. CI skipped
the public-browser job for `app/` and `assets/` changes that the job reads, and
`PUBLIC-APP.md`'s serve command served `dist/`. Findings 3 to 9, the Apex
Worker's quotas and messages, are fixed in #709. The first open finding is
that keystores and secrets files are ignored too narrowly.

## How this review was done

- **Read:** `AGENTS.md`, every page in `docs/`, `tasks/lessons.md`, the shell
  (`app/systole.html`), `src/`, the Apex Worker, `scripts/`, the CI workflow.
- **Measured in this session:** `npm run test:pure` (every pure suite passed,
  measured, none reused) and `npm run leak-guard` (clean). The browser suites
  were not run here; CI's run of `af0e384` on master was green.
- **Looked at:** the app built around the synthetic bank
  (`scripts/synthetic-export.js`, then `scripts/assemble-app.js`, output kept
  outside `build/`), with Home, Chapters, a question before and after answering,
  and Brain captured in Chromium at iPad landscape, iPad portrait and phone
  widths, light and dark.
- **Not seen:** the real bank, the owner's notes, a physical iPad, WebKit
  rendering, production Cloudflare, and any live Apex answer. Every layout
  observation below is Chromium's.

## The verdict

What is strong, and should be kept as it is: the verification culture (checks
seen to fail, the CSS floor table, honest records, reuse that says REUSED), the
licensing boundary (leak guard, synthetic fixtures, private build kept apart),
physiology that is computed rather than drawn, a storage design that has thought
about quota and atomicity, and Apex's grounding discipline (fenced evidence,
grounded mode withholding the key).

The risks, in the order they matter:

1. **Use lags build.** `docs/ux-discovery/2026-10-27-systole-discovery.md` says
   it plainly, and nothing since changes it. No item below is worth more than
   real study sessions, so Phase 0 is studying.
2. **The app lives in the shell.** `src/` holds the models; most application
   logic is one inline script in `app/systole.html` over a global `S`, wired by
   inline `onclick` handlers. It cannot be tested without a browser, and every
   change to it is a change to one very large file. (The inline handlers are
   gone since E2, and the split build now ships a `script-src`.)
3. **Two design languages.** The landing pages (Quiet Atlas: warm surface, teal
   rail, serif) and the inner screens (navy bar, cool gradient, dark gradient
   buttons) differ by accident rather than decision. F1 is one result. (Settled
   in D1: the inner screens now share Home's top bar, page heading and tokens.)
4. **The study engine discards signal.** Quiz answers never reach the scheduler,
   target retention is fixed, and the exam date does not shape intervals.
5. **Apex depends on one vendor's free tier** for a request that, in open mode,
   carries licensed text. Cost and latency are fine; the data-use terms need a
   decision (F9).

## 1. Fix now

**F1 — The inner-screen header is unreadable in light themes.** `app/css/home.css`
(the `.nav-title` and `.nav-sub` rules near line 666) colours the wordmark with
`var(--text)` and the subtitle with `var(--muted)` on every screen, while on
screens other than Home `#navbar` is navy (`app/css/cardiac.css:527`). Measured in
Chromium, Daylight, on Chapters: wordmark 1.34:1, subtitle 1.76:1, where text
needs 4.5:1. Dark themes read about 12:1. Why no suite caught it:
`tests/verify-a11y.js` keeps only axe's `violations`, and axe files contrast over
a translucent or backdrop-filtered ground as `incomplete`; `tests/verify-ink.js`
measures a list of texts that does not include the header. Fix: scope the Quiet
Atlas wordmark colours to `body.on-home`, or give `#navbar` its own ink tokens.
Regression: add the header's two texts to verify-ink's measured text in every
theme state; inject today's rule, watch that check's FAIL, restore. *Sonnet.*
*Done:* the colours are scoped to Home; verify-ink reads the bar on Study and on
Home in every theme state.

**F2 — First run asks for a decision.** With nothing seen and nothing due, Home's
Continue opens Chapters, which is a menu. The discovery doc's first principle is
that removing the decision beats adding a feature. When there is no history,
label it Start and open a planned session (`studyplan.plan` at the default
length); keep Chapters one tap away. *Sonnet.*
*Done:* with nothing answered, the strip's button says Start and begins the
20-minute plan; with history it still says Continue and opens Chapters.
verify-homepager holds both.

**F3 — Floating controls cover text on a phone.** At phone width the Apex button
sits over the pearl's text and the "Live cardiac cycle" chip sits over the heart.
A floating control reserves its own space in the scroll container and never sits
over text. Check: at phone width, on Home, a question and an explanation, no
floating control's box intersects a text node's box. Read PR #339 first; it
touches Home. *Sonnet.*
*Done, for Home:* on a phone the Apex button is a round button in a band of its
own under the pages (where the tab bar stood until the owner removed it in
November 2026), which the pages never reach; verify-home asserts its box never
meets the pager's at three phone sizes. PR #339 hides the chip. On the quiz the
button still floats over text mid-scroll and the page's end scrolls clear of it,
which is the ordinary trade for a floating button; it was left as it is.

**F4 — On iPad landscape the ECG panel covers the heart.** The strip's glass panel
and the Illustration and Pause controls sit over the lower half of the 3D heart.
Put the strip beside or below the heart, or size the heart's box to clear it.
Coordinate with PR #339. *Sonnet* (Opus if it becomes a layout-system change).
*Done:* on an iPad on its side the strip runs below the heart and meets none of it, and upright, where the strip runs
the hero's width, the heart is painted over it. `verify-home` holds both: the trace's box and the heart's share nothing at
13-inch and 11-inch landscape, and upright, where they meet, the heart is what is found on top. The one control left
over the heart is the heart's own button.

*Settled by the Home rework that #339 carried, measured 24 November 2026 in WebKit
and Chromium on the synthetic build.* On an iPad on its side the trace is a strip
below the heart and meets none of it, and the Illustration and Pause controls are
in the heart's menu, shown only when the heart is tapped. Upright, the trace runs
the hero's width under the words and passes behind the heart at its right
(`app/css/home.css`, "An iPad upright"): the heart is the one drawn where they
meet. `verify-home` holds both, at 1366x1024 and 1194x834 on its side and at
1024x1366 and 834x1194 upright.

**F5 — A storage premise to re-check.** `src/core/store.js` (the paragraph ending
near line 93) says the keys moved to IndexedDB are protected from eviction.
WebKit's seven-day cap on script-writable storage, for a site used in a Safari
tab, covers IndexedDB as well as localStorage; Home Screen web apps are exempt.
If that is still WebKit's policy, the IndexedDB mirror protects against
localStorage alone being cleared, not against the cap. Confirm against WebKit's
current storage policy, then correct the comment, and in a Safari tab (not
`display-mode: standalone`) show a one-line nudge to Add to Home Screen beside a
more prominent backup reminder. *Sonnet* (Opus if the policy reading is unclear).
*Done:* WebKit's tracking-prevention page confirms the cap covers IndexedDB and
the service worker's cache, exempts the Home Screen app, and says nothing of
`persist()`. `store.js` and `docs/IPAD.md` say so; in a Safari tab the Progress
screen's data panel tells the fellow to add it to the Home Screen and back up
(verify-backup).

**F6 — Comments that point at files that no longer exist.** Comments send the
reader to retired patch scripts for the reasoning behind a rule:
`scripts/glass-patch.js`, `schema-patch.js`, `curate-patch.js`,
`offline-patch.js`, `resume-patch.js` and `selftest-patch.js` (in
`app/systole.html`, and `src/core/store.js` for resume). The banner over the FSRS
code still reads "SM-2 spaced repetition" (`app/systole.html:1878`);
`scripts/csp.js` describes inline handlers as living in the patch scripts;
`src/core/notesearch.js` says the question search lives in the licensed export.
Recover each "why" from history (`git log -S` on the deleted file) into the
comment or a docs page, or remove the pointer. *Haiku* (Sonnet where the history
has to be read).
*Done:* each reason recovered from the scripts as they stood before `c57a593`
and written where the pointer was, including five more pointers in the
stylesheets.

**F7 — Two numbers for one question.** The quiz header reads "Q 1/20" and the
card under it "Question 10 · Arrhythmias": position in the session and the bank's
item number, in the same words. Call the second one "Item 10", or move it to a
meta line. *Sonnet.*
*Done, the other way round:* the tag keeps "Question 10", the bank's own number
and what Apex cites; the counter reads "1 of 20", with "in this session" for a
screen reader. verify-quiznav holds it.

**F8 — Shared Apex rate limiting.** The Worker shares minute counters
through D1. With roles disabled, only the minute limiter can fall back to a
per-isolate count. Daily limits and owner/guest quotas require `APEX_DB`.
Check the active deployment and the counter tables using [the iPad guide](IPAD.md#check-the-shared-counters-before-sharing-the-site)
before changing bindings. Setting `APEX_OWNER_EMAIL` enables distinct owner
and guest quotas. Review guest limits first because one study question can
make multiple requests.

**F9 — Decide the data-use terms for Apex.** Open mode sends a question's stem,
options and commentary to the model provider. Check the bank licence's terms on
third-party processors, and the provider tier's data-use terms (free API tiers
have historically allowed use for product improvement; paid tiers generally have
not). Choose a paid tier or a provider whose terms exclude training, or make
grounded mode the default. The owner's decision; no code until it is made.
*Done:* the owner accepted the documented Gemini arrangement and its licensing uncertainty. Read this entry before changing
what Apex sends a provider.

*Decided 23 November 2026: the free Gemini tier, and bank content keeps
being sent.* What the decision rests on:

- **What Apex sends.** Both modes send the current question's stem and
  options, and its figures (`Vision.withFigures`, for `gemini`). Open mode
  also sends the official commentary, the keyed option and the share of
  candidates who chose each option. Both send retrieved reference notes and
  their figures, and the fellow's own notes, profile, memory and misses. So
  grounded mode never kept the bank on the device: it withholds the answer,
  not the question.
- **Google's terms** ([Gemini API Additional Terms](https://aistudio.google.com/docs/terms),
  effective 23 March 2026). The Unpaid Services may use what is sent "to
  provide, improve, and develop" Google's products and machine-learning
  technologies, and human reviewers may read it after it is disconnected
  from the account. The terms say not to send sensitive, confidential or
  personal information. The Paid Services (a Cloud project with an active
  billing account) do not use it to improve products. They log it "for a
  limited period of time", for abuse detection and legal disclosure. Paid
  treatment for unpaid use applies only in the EEA, Switzerland and the UK.
- **ACC's terms** (the [Registered User Agreement](https://www.acc.org/footer-pages/registered-user-agreement)
  and [Terms of Service](https://www.acc.org/footer-pages/terms-and-conditions),
  both effective 16 October 2018). The licence is personal and
  non-commercial. The agreement forbids content being transmitted,
  reproduced or distributed. Neither page names AI, machine learning or
  third-party processors, so sending a question to a provider for personal
  study is a question the terms do not settle. No separate ACCSAP licence
  was found.

The owner accepted both: Google's use of what Apex sends, and the licence
question. A1 is therefore not set off by F9. Changing the tier needs no code:
an active billing account on the Cloud project behind the Worker's
`GEMINI_API_KEY`. The docs that said the bank stays on the owner's devices
now say what Apex sends (`README.md`, `docs/IPAD.md`,
`docs/REFERENCE-GUIDE.md`).

## 2. Engineering

**E1 — Move the app out of the shell, one module at a time.** Target: the shell
holds markup, slots and a boot; application logic lives in `src/app/*.js`,
included through `src:` slots in today's order. No bundler, no new runtime, the
same Safari floor. Order: (1) helpers that already touch no DOM (`md()`, the
provider-error classifier, interval formatting, the review queue) move to
`src/core/` with pure suites; (2) the Apex send loop and its wire format, which
A1 needs; (3) each screen's render function, one per change. Each move is
behaviour-preserving: the browser suites in Chromium and WebKit before and after,
measured rather than reused, and `docs/ARCHITECTURE.md`'s warnings about the
baked heart mesh respected. *Fable* (very high effort) for the dependency map of
the globals and the first two moves; *Opus* for each screen after that, following
the map.
*Done so far:* the map (`docs/SHELL-MAP.md`, written by `tools/shell-map.js`);
step 1 (`src/core/markdown.js`, `providererror.js`, `reviewqueue.js`); and the
wire half of step 2 (`src/core/apexwire.js`: the window, Gemini's request and
its stream, as `ApexWire.gemini`, which is where A1's second adapter goes).
Each is held by a pure suite, and the shell keeps a one-line function of each
old name. Then the rest of step 2: the seven names a turn rebinds (`aiBusy`,
`aiAbort`, `toolTrace`, `groundedTurnLeft`, `lastHits`, `lastHitsKey`,
`pendingNav`) became one owner, `APEX_TURN` (`src/core/apexturn.js`), with the
old names kept as views of its fields; and `streamReply()`, the loop that runs a
turn, moved there as `ApexTurn.run()`, handed the page's parts. The views go
when nothing says the old names; the map lists who still does, and fourteen
browser suites say them from inside the page. Step 3 has begun, in the map's
order of screens: its first rows were already calls into a module
(`buildEchoScreen`, `buildNoteSearch`) or one line of markup (`buildPractice`),
so the first screen to move is the results screen, now `src/app/results.js`
(`ResultsScreen.screenHtml(S, CHAPTERS, CH_COLORS, kit)`), held by
`verify-results-pure`. The map now follows state handed whole to a module's
function, so a screen that has moved is still listed under the fields it reads
and changes. The Memory screen followed (`src/app/memory.js`,
`MemoryScreen.screenHtml(all, kit)`, held by `verify-memoryscreen-pure`): its
builder only, because `memForget()` and `memForgetAll()` ask with `confirm()`,
which `verify-ui-pure` reads where it is called. Then the Rhythm Lab
(`src/app/rhythmlab.js`, `RhythmLabScreen.screenHtml(p)`, held by
`verify-rhythmlab-pure`): `buildLab()` with `buildPhysio()` and
`buildTwelveLead()`, the first screen with state of its own. `labKind`,
`setLab()` and the mounts stay in the shell, and the module is handed the
values. Then "Your annotations" (`src/app/annotations.js`,
`AnnotationsScreen`, held by `verify-annotations-pure`): the screen and the
three pieces of it that typing repaints, five functions in all. `ANNO`,
`annoInput()` and `practiceAnnotated()` stay in the shell, and of the page's
state the module is handed the flagged and the missed and no more. Then the
mock block's report (`src/app/mockreport.js`,
`MockReportScreen.screenHtml(S, CH_COLORS, CH_SHORT, kit)`, held by
`verify-mockreport-pure`): its builder only; `mockReview()`, which two of its
buttons name, stays in the shell. Then the topic search
(`src/app/search.js`, `SearchScreen.screenHtml(SQ, S, CHAPTERS, CH_COLORS, kit)`,
held by `verify-search-pure`): the builder with `hl()` and `snippet()`, which
only it used; `SQ`, `runSearch()`, `searchInput()` and its timer and the
handlers stay in the shell. Then the Study screen (`src/app/study.js`,
`StudyScreen.screenHtml(S, CHAPTERS, CH_COLORS, kit)`, held by
`verify-study-pure`): the builder with `arc()` and `examLeftText()`. Its one
write, the topic runs into `_runsShown`, which `startRun()` reads, stays in the
shell and happens before the module is asked. Then the reference library
(`src/app/refs.js`, `RefsScreen.screenHtml(REF, kit)`, held by
`verify-refs-pure`): the builder and its pager; `refCard()` stays in the shell
because `refMore()` adds cards with it, and the import, export and edit
handlers stay there too. Then the question screen (`src/app/quiz.js`,
`QuizScreen.screenHtml(S, LOG, CH_COLORS, kit)`, held by `verify-quiz-pure`):
the builder with its confidence and miss rows; `fsrsPreview()`,
`fmtInterval()`, `hasPeers` and every handler stay in the shell, and so do
`setConfidence()` and `setMissReason()`, which repaint those rows' chips in
place. Then a mock exam block (`src/app/mock.js`,
`MockScreen.screenHtml(S, kit)`, held by `verify-mock-pure`): the builder and
its summary before handing in; `mockQ()`, `mockClockText()`, `mockPaceText()`
and `mockCellLabel()` stay in the shell, because the ticker and the keys
repaint the clock, the pace line and the grid with them. Then the Sessions
screen (`src/app/sessions.js`, `SessionsScreen.screenHtml(S, CHAPTERS, kit)`,
held by `verify-sessions-pure`): the screen, the mock exam's card and the voice
card. `mockCardInner()` stays in the shell as one line, because `setMockCfg()`
draws the card's inside again in place; `_mockCfg`, `_mockArm` and `_mockLost`
are handed over as they stand at each drawing, and every handler that writes
them stays in the shell. The row after it, `buildNoteSearch`, was already a
call into a module before step 3 began (`NoteSearch.screenHtml`, in
`src/core/notesearch.js`). Then the Progress screen (`src/app/stats.js`,
`StatsScreen.screenHtml(S, LOG, CHAPTERS, CH_COLORS, kit)`, held by
`verify-statsscreen-pure`): the screen with its calibration, retention and mock
panels. `buildStats()` keeps the line that starts the survey of the figures on
this device, which is the page's doing and not the markup's; the export,
import, reset and download handlers stay in the shell, and so do the functions
the screen is handed, which read the page's state, storage and browser. That left
one screen in the shell, `buildHome`, with the Apex panel's `buildAI`
listed apart. It was three pages and left in three parts, into
`src/app/home.js`, held by `verify-homescreen-pure`. The Labs page is the
first (`HomeScreen.labsHtml(S, CHAPTERS, dueN, kit)`): `buildLabs()` stays one
line, and hands the notes and Apex's memory only where the app has them. The
Brain page is the second (`HomeScreen.brainHtml`, `.brainArtHtml` and
`.brainInfoHtml`): `buildBrain()`, `buildBrainArt()` and `brainInfoHtml()` each
stay one line, the last because `brainPick()` repaints the info in place, and
the Brain page is handed the other two, which it draws art first, because the
art can lay the brain out anew and the info reads that layout.
`brainLayoutNow()` and the layout it keeps stay the page's. The Home page is
the last (`HomeScreen.homeHtml(S, CHAPTERS, kit)`), the hero and the pearl:
`buildHome()` keeps its one write, `atlasReading`, set before the page is
drawn, and the two inlined heart images, whose asset slots the assembler fills
in the shell only, are handed over as whole elements. The pearl's and the
greeting's helpers, and every handler the page names, stay in the shell. With
it the screens of step 3 have left the shell. Last is the Apex panel, which
the screens table lists apart (`src/app/apexpanel.js`, held by
`verify-apexpanel-pure`): its head, the setup it shows where there is no key,
and the conversation leave as `ApexPanel.headHtml`, `.setupPanelHtml` and
`.panelHtml`. `buildAI()` stays the page's, because it is what touches the
page: it reads what was being typed and where the panel was scrolled, draws the
head before it asks whether there is a key, puts the markup in, wires the chat
and the avatar, and restores what it read. The figures from the notes drawn on
are found by the page's `apexFigsFor()`, which keeps the last answer
(`apexFigMemo`), and handed in.
Then the map's first group again, the leaves, a feature at a time: the notes
importer's parsers (`src/core/refimport.js`, `RefImport`, held by
`verify-refimport-pure`): a file into notes (`parse`), its front matter and its
sections, the file an image link names, and a note's figures, which were
`parseImportText()`, `stripFrontmatter()`, `splitSections()`,
`refResolveAsset()` and `extractRefImages()` and stay those names as one line
each. `refAbsorbImages()`, which stores the bytes, stays the page's.
Then what a saved progress record may hold (`src/core/progressdata.js`,
`ProgressData`, held by `verify-progressdata-pure`): the one table a restore,
an export and a record from another window are read by, and the rules over it,
which were `STAT_ENTRY`, `statDay()`, `statRecord()`, `statEntryOk()`,
`usableStats()`, `progressFromBackup()` and `validExamDate()`. The page keeps
the five it calls by name as one line each; `load()`, `save()` and
`adoptProgress()`, which touch storage and the page's state, stay the page's.
Then the pen's stroke geometry (`src/core/stroke.js`, `Stroke`, held by
`verify-stroke-pure`): a point rounded to what a screen shows, the
Ramer–Douglas–Peucker simplification, a stroke simplified before it is stored,
and an outline filled as one curved path, which were `roundPt()`, `rdp()`,
`simplifyStroke()` and `fillOutline()`. `penOutline()`, which reads the page's
pen and PencilFX's width curve, stays the page's.
Then the map's second group, the readers, a screen's numbers at a time: what
the Progress, Study and Brain screens lead with (`src/core/progressstats.js`,
`ProgressStats`, held by `verify-progressstats-pure`): a chapter's mastery, the
mean recall, the week's due cards, the questions started and the last thirty
days, which were `masteryFor()`, `avgRetention()`, `forecast7()`,
`startedCount()` and `last30()` reading `POOL`, `S` and the clock, and are now
handed them. The three screen suites that run the page's own lines
(`verify-statsscreen-pure`, `verify-homescreen-pure`, `verify-study-pure`)
load the module beside them.
Then the rules of connecting a key, into the modules that already hold the
wire and the refusals rather than a new one: `cleanKey()`, the reading of a
ListModels page and `geminiDefaultModel()` are `ApexWire.key`,
`ApexWire.gemini.models` and `ApexWire.gemini.pick`, and `networkErrorMsg()`
is `ProviderError.network`, each held by its module's suite. The fetch, the
pages and the errors of `geminiModels()` stay the page's; `ProviderError`'s
slot moved up beside `ApexWire`'s, above its first caller. `toOpenAITools()`
is called by nothing, and is left for a change of its own.
Then the notes search's tokenizer (`src/core/terms.js`, `Terms`, held by
`verify-terms-pure`): the stopwords, the clinical short words, the stemmer and
`tok()`, which were `STOP`, `KEEP`, `STEMMED`, `stem()`, `stemWord()`,
`SHORTOK` and `tok()`. The index, `stubTerms()` and `search()`, which read the
page's index, stay the page's; the four suites that cut the ranker out of the
shell start at the module's slot.
Then the page's calendar: `isoLocal()`, `todayISO()` and `addDays()` were
copies of `src/core/fsrs.js`'s date functions, and are now one line each into
them (`addDays` is new there, held by `verify-fsrs` in seven zones), and
`recentPerDay()` is `ProgressStats.recent`.
Then the mock exam's words and sizes: `mockSizes()`, `mockSize()`,
`mockStartText()`, `mockClockText()`, `mockPaceText()`, `mockCellLabel()` and
`mockSaidNow()` are `MockExam.sizes`, `size`, `startText`, `clockText`,
`paceText`, `cellLabel` and `said`, handed what they read of the page and held
by `verify-mockexam-pure`.
Then the words round what Apex is told of how the fellow answers:
`lastAnswerRow()`, `apexStanding()` and the end of `apexDid()` are
`ApexSignals.lastAnswer`, `standingBlock` and `didBlock`, held by
`verify-apexsignals-pure`; the page keeps the guards and what it reads.
Then the pearl's card: `PEARL_NUM` with `pearlMark()`, and `pearlChapter()`,
are `Pearl.mark` and `Pearl.chapterOf` (held by `verify-pearl-pure`);
`pearlLadder()`, which draws, and `pearlFigureKey()`, a key handler, stay.
Then the fence round the fellow's material in what Apex is sent: the nonce
(`refFenceId`), `refFence()`, `refFenceRoll()`, `refSafe()` and `refBlock()` are
`src/core/fence.js`'s `Fence` (held by `verify-fence-pure`, and in a browser by
`verify-boundary`).
Then the themes: `THEMES`, `THEME_BY_ID`, `themeDef()`, `themeIsDark()`,
`themeFollowsSystem()` and the step in `cycleTheme()` are `src/core/themes.js`'s
`Themes`; `verify-themes-pure` also holds the script that adopts the saved theme
before paint to the table, and `verify-stats` counts the palettes there.
Then the notes seeding: `refHash()` and the rules inside `refSeedApply()` are
`src/core/refseed.js`'s `RefSeed` (held by `verify-refseed-pure`); the page keeps
the stored version, the save and the index.
Then resuming a deck: `resumeKey()`, `RESUME_MAX`, the trimming in
`recordResume()` and the rules of `restoreDeck()` are `src/core/resume.js`'s
`Resume` (held by `verify-resume-pure`); the page keeps what it reads and writes
of `S`.
Then the figure viewer's zoom row: `FIG_STEP`, `figZoomBy()`, `figFit()`,
`figPct()` and `figSyncZoom()` are `src/ui/figzoom.js`'s `FigZoom` (held by
`verify-figzoom-pure`); the page keeps each name as one line into it.
Then the sign-in page told from a reply: `apexSessionLapsed()`, `offlineIsImage()`
and the test inside `signinLapsed()` are `src/core/accessgate.js`'s `AccessGate`
(held by `verify-accessgate-pure`).
Then the question's figures: `figLabel()` and `buildFigures()` are `src/app/quiz.js`'s
`QuizScreen.figLabel` and `figuresHtml` (held by `verify-quiz-pure`); the page keeps
`toggleZoom()`, which turns a card in place.
Then the pearl's steps and its figure's keys: `PEARL_KINDS`, `pearlLadder()` and
`pearlFigureKey()` are `src/app/home.js`'s `HomeScreen.pearlLadderHtml` and `figureKey`
(held by `verify-homescreen-pure`).
Then a lead's card in the Rhythm Lab: `leadCardHtml()` is `src/app/rhythmlab.js`'s
`RhythmLabScreen.leadCardHtml` (held by `verify-rhythmlab-pure`); `LEAD12_MAP` and
`mountTwelve()` stay the page's.
Then the place you had scrolled to in the Apex panel: `APEX_STICK`, `apexAtBottom()`,
`apexStick()` and the place `apexPanelRestore()` puts the conversation back to are
`src/app/apexpanel.js`'s `ApexPanel.STICK`, `atBottom`, `stick` and `keepPlace` (held by
`verify-apexpanel-pure`).
Then which figures open together: `FIG_GROUP`, `figFromEl()` and the gathering in
`openFigureFrom()` are `src/ui/figzoom.js`'s `FigZoom.GROUP`, `item` and `gather` (held by
`verify-figzoom-pure`); `openFigures()` stays the page's.
Then the cardiac waveform engine: the base `RHYTHMS`, `gauss()`, `beatMV()` and
`rhythmMV()` are `src/core/rhythms.js`'s `Rhythms` (held by `verify-rhythms-pure`); the page
keeps `RHYTHMS` (the base with the extras merged in), `RHYTHM_KEYS` and `rhythmMV()`.
Then a pen stroke's outline: `penOutline()` is `src/ui/pencil.js`'s `PencilFX.outline`, handed the
pen's width (held by `verify-pencil-pure`).
Then the screens' wiring, starting with the Rhythm Lab. First its state: thirteen script-level names
(`labKind`, `physio`, `physioView`, `twelveLead`…) are one object, `LAB`, made by
`RhythmLabScreen.state()` from what was saved, with each old name kept as a view of its field, as
`APEX_TURN` did for the turn. Then the cycle panel's caption: `physioNoteHtml()` is
`RhythmLabScreen.noteHtml()`, handed what the panel chose and the beat and phase to ask.
Then its handlers: `setLab()`, `setPhysioSlow()`, `physioIsPlaying()`, `setPhysioPlaying()` and
the three taps `mountPhysio()` wrote inline (a lesion, a view, an intervention) are
`RhythmLabScreen`'s, handed `LAB` and `LAB_ENV`, what they use of the page; the four names stay
as one line each, and the mount still gives each chip its listener.
Then the beat and the painter: `physioCycle()`, `physioRef()`, `physioApplyLesion()`,
`physioPhaseNow()` and `paintPhysioNote()` are `RhythmLabScreen`'s `cycle`, `ref`,
`applyLesion`, `phaseNow` and `paintNote`; the circulation engine's load stays the page's,
lent as `LAB_ENV.loadCirculation`, since the Practice Lab and the Home hero share it.
Then the mounts: `mountPhysio()`, `mountTwelve()` and `mountLab()` are `RhythmLabScreen`'s,
handed the page's document, theme, diagrams' code, next frame, screen and Wiggers' load
through `LAB_ENV`. The Rhythm Lab's wiring is then the module's; the page keeps its names,
one line each, the views of `LAB`, `LAB_ENV`, and the loads it shares with other screens.
Then Echo Studio's: the four listeners the page put on the document for it (a tab or a disease, a
phase, the keys on the tabs, typing in a field) and `echoRepaintResults()` are
`src/app/echoscreen.js`'s `EchoScreen.install` and `repaint`, handed `ECHO_ENV`; the module is
written into the page's own script, after the two slots the split build lifts, because the
listeners are needed before EchoUI is loaded (held by `verify-echoscreen-pure`). Then its
loader and way in: `buildEchoScreen()` and `goEcho()` are `EchoScreen.screenHtml` and `go`,
and the load's state is `ECHO_LOAD`, made by the module. Then the notes search's: its two
listeners (typing in the box, a tap on a note or the way back), `nsRepaintResults()` and
`goNoteSearch()` are `src/app/notesearchscreen.js`'s `NoteSearchScreen.install`, `repaint` and
`go`, handed `NOTESEARCH_ENV`; `nsShelf()` and `nsSearch()` stay the page's, lent to it (held by
`verify-notesearchscreen-pure`). Then "Your annotations": `buildAnnotations()`, `annoShown()`,
`annoInput()`, `goAnnotations()`, `practiceAnnotated()` and the tap on a row are
`AnnotationsScreen`'s, in the module that already held its markup, handed `ANNO_ENV`; `ANNO`
stays the page's (held by `verify-annotations-pure`). Then the topic search's: `runSearch()`,
`searchInput()` with its timer, `searchGo()`, `searchChapter()`, `openSearch()` and
`quizFromSearch()` are `SearchScreen.run`, `input`, `go`, `chapter`, `open` and `quiz`, in the
module that already held its markup, handed `SEARCH_ENV`; `SQ` stays the page's (held by
`verify-search-pure`, and `verify-indexwarm-pure` for the way in warming the index). Then the
Sessions card's: `setMockCfg()`, `discardMock()` with its five-second timer and `goSessions()`
are `SessionsScreen.setCfg`, `discard` and `go`, handed `SESSIONS_ENV`; `_mockCfg`, `_mockArm`
and the block stay the page's, and `startMock()` and `resumeMock()` stay with the block's clock
(held by `verify-sessions-pure`). Then the Memory screen's: `memForget()`, `memForgetAll()` and
`goMemory()` are `MemoryScreen.forget`, `forgetAll` and `go`, handed `MEMORY_ENV`; their two
`confirm()` calls moved with them, message and all, and `verify-ui-pure`'s list names
`src/app/memory.js` for them (held by `verify-memoryscreen-pure`). Then the notes library's:
`refMore()`, `mountRefPager()`, `refSave()`, `refEdit()`, `refCancel()`, `refRemove()`,
`refExport()` and `goRefs()` are `RefsScreen.more`, `mountPager`, `save`, `edit`, `cancel`,
`remove`, `exportNotes` and `go`, handed `REFS_ENV`; `refEditing`, `refViewing`, `refShown` and
`refPageWatch` stay the page's, read and written through `REFS_STATE`, and Delete's `confirm()`
moved with it (held by `verify-refs-pure`). Then the mock report's: `openMockReport()` and
`mockReview()` are `MockReportScreen.open` and `review`, handed `MOCKREPORT_ENV` (held by
`verify-mockreport-pure`). The results screen has no wiring of its own to move: its buttons call
`startQuiz()` and `askApexMisses()` from the page's tables. Then the mock block, in steps. First,
working it: `mockPick()`, `mockFlag()`, `mockGo()`, `mockNext()`, `mockPrev()`, `mockEnd()`,
`mockPause()`, `mockUnpause()`, `mockPaint()` and `mockKey()` are `MockScreen.pick`, `flag`, `go`,
`next`, `prev`, `end`, `pause`, `unpause`, `paint` and `key`, handed `MOCK_ENV` (held by
`verify-mock-pure`). Then its clock: `mockMount()`, `mockStartTicker()`, `mockStopTicker()`,
`mockLeave()`, `mockTick()`, `mockSay()`, `mockPaintClock()`, `mockStop()` and the two listeners that
stop it are `MockScreen.mount`, `startTicker`, `stopTicker`, `leave`, `tick`, `say`, `paintClock`, `stop`
and `installClock`, handed `MOCK_CLOCK_ENV`; they call one another by the page's names, which
`verify-mockscreen` stands in for, and the clock's four variables stay the page's, lent as
`MOCK_CLOCK`. Then starting, resuming and handing in: `startMock()`, `resumeMock()` and
`mockSubmit()` are `MockScreen.start`, `resume` and `submit`, handed `MOCK_RUN_ENV`; the Sessions
card's `_mockCfg`, `_mockArm` and `_mockLost` stay the page's. The mock block's wiring is all in
`src/app/mock.js` now; its state, `mockQ()` and the record's storage are still the page's
(held by `verify-mock-pure`).
Then the Study screen's: `goStudy()`, `startPlan()`, `startRun()`, `setExamDate()` and `clearFlags()`
are `StudyScreen.go`, `plan`, `run`, `examDate` and `clearFlags`, handed `STUDY_ENV`; `_runsShown`,
`_flagArm`, `_flagArmAt` and `FLAG_DWELL_MS` stay the page's, lent through `STUDY_STATE`, and
`topicRunsNow()` stays with `buildStudy()` (held by `verify-study-pure`).
Then the question screen, in steps. First, answering and moving: `selectOpt()`, `nextQ()`,
`prevQ()` and `goToQ()` are `QuizScreen.select`, `next`, `prev` and `goTo`, handed `QUIZ_ENV`
(held by `verify-quiz-pure`). Then marking it: `setConfidence()`, `setMissReason()`, `toggleFlag()`
and `paintFlag()` are `QuizScreen.confidence`, `missReason`, `flag` and `paintFlag`, handed
`QUIZ_MARK_ENV`. Then rating: `rateReview()` is `QuizScreen.rate`, handed `QUIZ_RATE_ENV`, moving on
by the page's `nextQ()`. Then the figure zoom and the keys: `toggleZoom()` is `QuizScreen.zoom`, and the
quiz's and the mock block's keydown listener is `QuizScreen.installKeys`, installed where the listener
was, handed `QUIZ_KEYS_ENV`. The question screen's wiring is all in `src/app/quiz.js` now.
Then the Progress screen's, first its way in, its reset and the confirmation of a saved backup:
`goStats()`, `resetProgress()` and `confirmBackupSaved()` are `StatsScreen.go`, `reset` and
`confirmBackup`, and the line in `buildStats()` that starts the survey of the figures is
`StatsScreen.survey`, handed `STATS_ENV`; `pendingBackupSave` and `sessionSummarised` stay the page's,
lent through it, and reset's `confirm()` moved with it (held by `verify-statsscreen-pure` and
`verify-ui-pure`). Then the figures card's: `offlineSurvey()`, `offlineDownload()`, `offlineStop()`
and `offlinePaint()` are `StatsScreen.countFigures`, `download`, `stop` and `paintFigures`, handed
`OFFLINE_ENV`; `offlineJob` stays the page's, lent through `OFFLINE_STATE`, and `offlineCapable()`,
`offlineFigures()`, `offlineIsImage()` and `offlinePurge()` stay with it. Then export and import:
`exportMarkup()` and `importMarkup()` are `StatsScreen.exportBackup` and `importBackup`, handed
`BACKUP_ENV`; `backupBusy`, `pendingBackupSave`, `INK`, `NOTES`, `REF`, `LOG`, `CHATS` and `FOREIGN` stay
the page's, lent through `BACKUP_STATE`, and so do the passphrase dialog and `validateAnnotationBackup()`.
The Progress screen's wiring is all in `src/app/stats.js` now.
Then the ranker, the largest piece of logic left that a pure suite could hold: what the Search screen finds and
what Apex is handed from the notes. The index and its ranking (`src/core/ranker.js`, `Ranker`, held by
`verify-ranker-pure`): a document's term counts, postings and adjacent pairs, the index built at once or a slice
at a time, a stub for an unfinished word, and BM25 with the notes' boost, the phrase credit, kind, exclusion and
the weak tail. These were the bodies of `indexAdd()`, `indexStep()`, `stubTerms()` and `search()`, which stay those
names as one line each, with `indexJob()`. `IDX`, `VOCAB`, the jobs and their scheduling (`warmIndex()`,
`indexYield`) stay the page's and are handed in. `verify-phrase-pure` and `verify-indexwarm-pure` still run the
ranker as the page includes it, with the module's text in its slot.
Then Apex's tools (`src/core/apextools.js`, `ApexTools.run(name, input, env)`, held by `verify-apextools-pure`):
what each tool does when the model calls it, which was `runTool()`. It stays that name as one line, handed
`APEX_TOOLS_ENV`, which sits between `apexAway()` and it, so `verify-apexctx-pure` and `verify-memory-pure`, which
cut the page there, still run the tools as the page has them. The turn's state the tools write (the reply's budget
of notes, where the app goes next, the trace) is written on `APEX_TURN`, whose views the old names are.
Then what Apex is handed from the library with each question (`src/core/apexcontext.js`, `ApexContext`, held by
`verify-apexcontext-pure`): grounded mode's notes alone, in the fence and within the budget, or a refusal to teach from
anything else; open mode's search led by the fellow's words, their own notes first, kept to the context budget. These
were `groundedContext()` and `retrievedContext()`, one line each now, handed `APEX_CONTEXT_ENV`; the module's two
functions are the page's text with its names read through env, which a comparison with the old text showed.
Then what Apex keeps from a sitting (`src/core/apexsummary.js`, `ApexSummary.run(env)`, held by
`verify-apexsummary-pure`): once, only where a model can be asked and the sitting said something, at most three lines
kept as Apex's own reading. It was `summariseSession()`, one line now, handed `APEX_SUMMARY_ENV`; the page keeps the
flag, `sessionSummarised`, which the Progress screen clears.
Then the pen's layer over a host (`src/ui/ink.js`, `Ink.attach(host, key, env)`, held by `verify-ink-pure`): the canvas
made only when there is ink or a pen in hand, the palm ignored within four seconds of the Pencil, the eraser's reach, and
the pen's stroke on a live canvas of its own. It was `attachInk()`, one line now, handed `INK_ENV`; the page keeps the
strokes, the tools and `penSeen`.
Then Home's two moving pictures. The pearl's current (`src/ui/pearlcurrent.js`, `PearlCurrent.mount(env)`, held by
`verify-pearlcurrent-pure`): drawn only on Home's first page while visible, every alpha the contrast budget and halved when
dark, the tail one stroke. And the hero's heart (`src/ui/heroheart.js`, `HeroHeart.mount(env)`, held by
`verify-heroheart-pure`): built once at the bake's grid, then only moved and woken, under WebKit's sixteen contexts. They
were `mountPearlCurrent()` and `mountHeroHeart3d()`, one line each now; the page keeps `pearlTrace`, `heroHeart3d` and
`heroHeart3dCanvas`, which the browser suites read. `verify-heartbake-pure` reads the hero's grid in the module now.
Then the library's importer (`src/app/refimporter.js`, `RefImporter.pick(env)` and `.absorb()`, held by
`verify-refimporter-pure`): notes by section with their figures stored and linked, a zip read by path without its macOS
shadows, and a summary that says what was not found, not read or not saved. It was `refImportText()` and
`refAbsorbImages()`, one line each now, handed `REF_IMPORTER_ENV`; the page keeps `blobBytes()` and `blobText()`, the only
places it reads a picked file (`verify-ipad-pure`).
Then the figure viewer (`src/ui/figviewer.js`, `FigViewer.open(list, index, env)`, held by `verify-figviewer-pure`): the
figures with a picture at an index held to the list, a broken one shown as the message, the latest open winning, its zoom bar,
caption and keys, and the page held still while it is open. It was `openFigures()`, one line now, handed `FIG_VIEWER_ENV`;
the page keeps `figPs`, which the browser suites read.
Then Apex's setup panel (`src/app/apexsetup.js`, `ApexSetup.bind(env, ...)`, held by `verify-apexsetup-pure`): no message
it writes carries a key, typed or saved, raw or escaped; the saved connection tested; another vendor's shape of key refused
before anything is asked; the vendor's models asked for, kept and said; nothing done once Settings is closed. It was
`bindSetup()`, one line now, handed `APEX_SETUP_ENV`. The move found one name the page had lent it by scope rather than
through env (`{...AI[p]}`, in the connection test), which the pure suite, run without the page, refused.
The setup panel's markup followed it (`ApexSetup.html(env, p)`, in the same module and suite): the provider buttons, the
key's field with the saved key escaped, the test, the models and Connect, or hosted Claude's connect. It was `setupHtml()`,
one line now. `icon` and `e` are locals there, so `verify-ui-pure` still sees its icon-only buttons, and
`verify-apexpanel-pure`, which draws the panel from the page's own code, reads the module and its env as they ship.
Then the pen's tool rail and sticky notes (`src/ui/rail.js`, held by `verify-rail-pure`): put away, one pencil not redrawn
while it would draw the same; out, every tool, colour and size; undo and clear only this question's, clear asked first; a note
kept, deleted, and dragged within its card. They were `buildRail()`, `railAction()`, `selectTool()`, `buildSticky()` and
`addSticky()`, one line each now, handed `RAIL_ENV`. The module takes `icon` from env as a local, so its buttons read as the
page's and `verify-ui-pure`'s scan of icon-only buttons still sees every one; that scan's list of meant dialogs names the
module for Clear's confirm now.
Then the Brain page, live (`src/ui/brainlive.js`, `BrainLive.mount(env)`, held by `verify-brainlive-pure`): never with
reduced motion, about thirty draws a second at most, paused while covered and stopped for good when gone; sparks, flashes and
hot wiring drawn; still under a finger, settling exactly under a pointer. It was `mountBrainLive()`, one line now, handed
`BRAIN_LIVE_ENV`; the page keeps `brainLiveRun`, which `brainPick` fires into and `verify-homepager` reads.
`verify-homescreen-pure`'s check that the ids the page looks for are drawn reads the page and this module, while the page
slots it.
Then the pearl's card, fitted (`src/ui/pearlfit.js`, held by `verify-pearlfit-pure` over a modelled layout): the largest
text scale that fits, never past the floor; a figure giving way, then folding to a thumbnail, then the text dense, then
Show all; a cut pearl Home chose passed over, twelve at most; measured again once a frame when it changes. They were
`pearlFit()`, `pearlScale()`, `pearlWatch()`, `pearlScroll()` and `pearlToggleAll()`, one line each now, handed
`PEARL_FIT_ENV`; the observer and its pending frame went with them, and the page keeps `pearlSkips`, which `verify-pearl`
reads.
Then the on-device self-test (`src/app/selftest.js`, held by `verify-selftest-pure` and, on the real page,
`verify-selftest`): every figure counted, twenty-four opened and measured as drawn, a pixel the limit; storage, sideways
overflow and the Apex figures checked; a check that throws a failure; runs queued; the panel's foot counting only real
checks. The page keeps `runSelfTest()`, `openSelfTest()` and `closeSelfTest()` as one line each and hands the module
`SELF_TEST_ENV` once; `openSelfTest` stays an `async function` in the page, which `verify-ipad-pure` names to know it is
reading the shell.
Then Gemini's retries (`src/core/geminifetch.js`, held by `verify-geminifetch-pure`): `geminiPause()` and the retry loop
of `geminiFetch()`, handed the page's fetch, timers, clock, jitter and `DOMException` through `GEMINI_FETCH_ENV`, so the
loop runs in bare Node on an invented clock. `geminiPause()` had no caller but the loop and went with it; `geminiFetch()`
stays a one-line function in the page, which its three callers and `verify-gemini` call by name.
Then a Gemini turn (`src/core/geminiturn.js`, held by `verify-geminiturn-pure`): `oneTurnGemini()`, handed the page's
names through `GEMINI_TURN_ENV`, a getter for each so each is read when the turn runs, and `aiAbort` at each use, since
the page replaces it every turn. The continuation's model went with it; `apexExplanationCache` stays in the page, which
`verify-gemini` reads, and `oneTurnGemini()` stays one line there, which it calls.
Then the page's small text helpers (`src/core/textkit.js`, `TextKit`, held by `verify-textkit-pure`): the escaper `e()`,
`icon()` and `chIcon()`, `clip()`, `semText()`, `hasPeers()`, `shuf()` and `greet()`, one line each now, handed what each
read of the page (`CH_ICONS`, `Math.random`, the clock's hour). The suites that build stand-in pages from the page's own
lines load the module beside them. That ended the leaves the map listed with a rule in them: `paletteFor`, `validateKey` and
`checkClaudeSession` are each a line over the page's own names and stay, and `closeThemeMenu()`, empty since the theme menu
became Settings, was removed with its calls.
Then more of the readers, each into the module that already holds its rule or its screen rather than a new one: a
question's recall, which `qRecall()` wrote out a second time beside `ProgressStats.mastery`, is `ProgressStats.recall`, and
the Brain page's neurons, `brainUnits()`, are `ProgressStats.brain`; the time an answer took, `answerMs()`, with its
ceiling, is `Calib.answerMs` beside `Calib.speed`, which reads it (Apex's longer ceiling in `apexsignals.js` is what it
quotes, not what is recorded, and stays); the figures to keep offline, `offlineFigures()`, are `StatsScreen.figures`, and
what the Progress screen says of its storage, `storageLine()`, is `StatsScreen.storageLine`. Each old name is one line.
*Done (6 December 2026):* the last three leaves left after all, at the owner's asking, each into the module of its
siblings: `checkClaudeSession()` is `AccessGate.check(r, msg)` (held by `verify-accessgate-pure`), `validateKey()` is
`OneShot.validateKey(env, key, model)`, handed `ONE_SHOT_ENV` (held by `verify-oneshot-pure`), and `paletteFor()` is
`Rail.palette(tool, hl, ink)` (held by `verify-rail-pure`). Each old name is one line; the map's leaves are none.
*Done (6 December 2026):* the mock exam's readers: `mockHas()`, `mockLookup()`, `mockSeen()`, `mockEnv()`, `mockAvail()`
and `mockQ()` are `MockExam.has`, `lookup`, `seen`, `restoreEnv`, `avail` and `question` in `src/core/mockexam.js`,
handed `QBYID`, `S`, `POOL` and the card's chapter (held by `verify-mock-pure`). Each old name is one line.
*Done (6 December 2026):* the references' readers: `refsNewestFirst()` and `refViewed()` are `RefsScreen.newestFirst` and
`viewed` (held by `verify-refs-pure`), `refRecallSchedule()` is `NoteReviews.scheduleOf`, handed `REF`, the card's note
id and `FSRS` (held by `verify-notereviews-pure`, in UTC and New York), and `nsShelf()` is `NoteSearchScreen.shelf`
(held by `verify-notesearchscreen-pure`). Each old name is one line.
*Done (6 December 2026):* the question's and the session's readers: `currentQ()`, `onSession()` and `renderQ()` are
`QuizDeck.current`, `onSession` and `shown`, handed `S` (and `mockQ`); `certainWrongQs()` is `Calib.certainWrongQs`, handed
`LOG` and `QBYID` (all four held by `verify-quizdeck-pure`); `sessionBrainModel()` is `SessionBrain.model(S)` (held by
`verify-sessionbrain-pure`); `hasMarkup()` is `Ink.hasMarkup`, handed `INK` and `NOTES` (`verify-ink-pure`); and `cur()` is
`ApexWire.connection(AI)` (`verify-apexwire-pure`). Each old name is one line. `recordResume()` stays the page's: it writes
`S.resume` through `Resume.keep`, which the map, reading the page alone, took for a reader.
*Done (6 December 2026):* what Apex is told: `systemPrompt()` is `ApexContext.system`, handed `AI_GROUNDED`, `SYSTEM` and
`GROUNDED` (the prompt, then the grounding rule: the stable head A2's caching needs; held by `verify-apexcontext-pure`, which
also holds both strings to their hashes from before the move); `apexStandingLines()`, `apexStanding()` and `apexDid()` are
`ApexSignals.standingLines`, `standingText` and `did`, handed `APEX_SIGNALS_ENV` (`verify-apexsignals-pure`); and
`apexLocalHtml()` and `toolStrip()` are `ApexPanel.localHtml` and `toolStripHtml` (`verify-apexpanel-pure`). Each old name
is one line; `aiCtx()`, which orders the blocks, and the fence stay the page's, unchanged.
*Done (6 December 2026):* the small readers: `examDaysLeft()` is `StudyPlan.daysLeft` (held by `verify-plan-pure`, in UTC
and New York), `voiceLive()` is `VoiceMode.live` (`verify-voice-pure`), `themeOptHtml()` is `Themes.optHtml`
(`verify-themes-pure`), `withScreenTitle()` is `TextKit.withScreenTitle` (`verify-textkit-pure`) and `heroRhythm()` is
`HeroRhythm.forToday` (`verify-herorhythm-pure`), each handed what it reads; each old name is one line. Two stay the page's:
`observeReviewQueue()` writes today's review queues into `S.daily` (`ProgressData.captureReviewQueue` creates and clears
them), and `pearlOpen()` opens a note (`goRefs()`): the map, reading the page alone, took both for readers. `avgRetention()`
moves with Home.
*Done (6 December 2026):* the 3D heart on demand. The split build lifts `src/core/heart3d.js` out of `app.js` as Echo
Studio and hosted Claude are lifted (`onDemandModules`, `HEART3D_SRC`, precached by the service worker); the page's
`loadHeart3d()` fetches it the first time a heart is drawn, Home's heart (`HeroHeart.mount`, handed `load`) waits for it
and mounts again through the page, and ambient mode starts it loading as it does the loop. The single file keeps it
inline and loads nothing. Measured on the synthetic split build, master at 87f8683 against this change made on that commit (gzip level 6, as the
budget is): `app.js` 782,121 to 706,593 bytes; `index.html` and `app.js` together 1,099,906 to 1,024,380 bytes, and
323,374 to 298,870 gzipped; `index.html` changed only in its provenance and hashes. The module ships as its own
82,637 bytes (25,953 gzipped). Held by `verify-pwa` (the heart not in the shell, its file precached, and Home's heart
drawn after a cold load offline) and `verify-heroheart-pure` (the first draw waits for the module).
Then ambient mode's heart in the split build, which nothing checked: shown the heart before the module is there,
it loads it offline from the precache, draws nothing yet, and draws the heart once it is in (`verify-pwa`, measured
only while no other part of the page has loaded the module).
*Done (7 December 2026):* part 4b's first PR, after the design of part 4a (`docs/ARCHITECTURE.md`, "What every screen
calls"): `toast()`, `toTop()` and `applyTheme()` are `src/app/page.js`'s `Page.toast`, `top` and `applyTheme`, handed the
document, the window, and `themeIsDark` as the function (held by `verify-page-pure`, which also holds every
`const <NAME>_ENV`'s shared keys to the page's own functions, with `NOTESEARCH_ENV`'s `top` the one recorded exception).
The module is slotted straight after `store.js`'s, above `Store.onFailure`, which can toast as the script loads; each
old name is one line, and `verify-ipad-pure` reads the toast's inset in the module. `saveJSON()` waits for part 6 with
`save()` and `load()`; `closePeek()` and `apexHosted()` are 4b's second PR.
*Done (7 December 2026):* part 5a, the notes search's markup beside its wiring. `buildNoteSearch()` called
`NoteSearch.screenHtml`, which with `resultsHtml` and `noteHtml` drew the screen from `src/core/notesearch.js`; the three
are now `src/app/notesearchscreen.js`'s `NoteSearchScreen.screenHtml(NOTESEARCH, notes, kit)`, `resultsHtml` and
`noteHtml`, handed `{ns, search, e, md, icon}`, and `repaint()` draws with the module's own `resultsHtml`. `NoteSearch`
keeps what decides: the ranking, the quote and the marking. `buildNoteSearch()` is one line, below the module's slot.
Held by `verify-notesearchscreen-pure`, which took the markup's checks from `verify-notesearch-pure` and adds the
escaping of every word, the empty and no-match states and the counts, over the real `NoteSearch`.
*Done (7 December 2026):* the progress record, the first change of part 6b (`docs/ARCHITECTURE.md`, "The state itself
(E1 part 6)"). `S`'s initializer, `load()`, `save()`, `saveJSON()` and `adoptProgress()`, with the record's key, schema version,
`SCHEMA_KEYS` and the note for a newer record, are `src/core/progress.js`'s `Progress.state`, `load`, `save`, `write` and
`adopt`, handed `PROGRESS_ENV` (held by `verify-progress-pure`, on a stub storage). The page keeps `S` as `const S`, the same
object every ENV hands out, and each old name as one line; `FOREIGN`, `loadedSchemaVersion`, `newerNoted` and
`reloadingForRestore` stay its own, lent by getter and setter, and `PROGRESS_ENV.halted` is both halves of #600's guard, which
`save()` asks first. Each moved body is the page's text with its names read through env: undoing the renames gives back the
shell's text exactly. `store.js`, the reload into restored progress, the mirror's tick and the service worker are untouched.
`render()` is the second change, into `Page`, which part 4b's first PR has now made.
*Done (7 December 2026):* part 5b, the Study screen's own functions and the state only they write. `topicRunsNow()`
and `buildStudy()` are `src/app/study.js`'s `StudyScreen.runsNow(st, env)` and `build(env)`, and `_runsKey`, `_runs`
and `_runsShown` are the fields of `STUDY_RUNS`, made by `StudyScreen.runsState()`: the runs are worked out again only
when the bank's size, the count missed or the count due changes, as before. The page keeps both names as one line each
and the three as views of `STUDY_RUNS` (as `APEX_TURN` and `LAB` did), because `verify-topicrunscreen` and
`verify-studyvisuals` clear `_runsKey`, read `_runsShown` and replace `topicRunsNow()` from inside the page; `build()`
asks for the runs through `STUDY_ENV.runsNow`, so a replaced `topicRunsNow()` is still the one drawn. `STUDY_ENV` lends
eight more names, the kit among them; `STUDY_STATE` reads `STUDY_RUNS.shown`. Held by `verify-study-pure`.
*Done (7 December 2026):* part 5c, the Progress screen's own functions. `buildStats()`, `forecast7()`, `last30()`,
`safariTabStorage()`, `storageOK()` and `storageLine()` are `src/app/stats.js`'s `StatsScreen.build(embedded, env)`,
`forecast`, `last30`, `safariTab`, `storageOK` and `storageNow`, handed `STATS_ENV`, which lends twelve more names (the
bank, today, `ProgressStats`, `PERSISTED`, the clock, `navigator`, `document`, `localStorage`, the log, the chapters,
their accents and the kit). The page keeps each name as one line, and the kit still hands the markup the five by those
names, as `verify-backup` and `verify-examdate` call `forecast7()` from inside the page. The days stay
`ProgressStats`'s, stepped by the calendar; `verify-statsscreen-pure` holds the next seven and the last thirty across
New York's change of clocks (a 24-hour step read back locally fails there and not in UTC), and
`verify-progressstats-pure` the two lines into `StatsScreen`. The map's Screens row for `buildStats` reads 1 own
function.
*Done (7 December 2026):* the draw, part 6b's second change. `render()` and `renderNow()` are `src/app/page.js`'s
`Page.render` and `Page.renderNow`, handed `RENDER_ENV`: the page's document, window and next frame, `S`, `lastScreen`,
`lastView` and `figCache` by getter and setter (the page's lets, which `verify-failsafe` rewrites), and every function the
draw calls under its own name, each an arrow into the page's function, so `verify-quietquiz`'s swap of `settleEntrances`
still reaches it. `render()` is one line and `renderNow()` keeps the line break `verify-failsafe` writes after; render
asks `env.renderNow()`, never its own. Both bodies are the page's text with `env.` in front of its names. A screen
change is still the only redraw that takes the view transition, and nothing now waits or adds a frame. No suite held
that before: with the transition dropped, `verify-failsafe` and `verify-render` stayed green. `verify-page-pure` holds
it now, with the other paths of render and the draw's order (held, with `verify-gnav-pure` and `verify-sessionbrain-pure`
now reading the draw in the module). E1 is not done: part 4b's second PR (`closePeek`, `apexHosted`), then `startQuiz`,
`syncHomeMotion` and `applyDisplaySettings`.
*Done (7 December 2026):* part 5d, the first of three Home moves: `greet()`, `helloSeen()` and `showHello()` are
`src/app/home.js`'s `HomeScreen.greet`, `helloSeen` and `showHello`, handed `HOME_ENV` (the state, the review log where
there is one, the store, the clock's hour and `TextKit.greeting`). The page keeps each name as one line, and `buildHome()`
still hands the markup `greet` and `showHello` in its kit, so nothing on Home changes and no element is added. The
welcome still counts as dismissed when the store cannot be read, and is offered only to someone with no cards and no
reviews. Held by `verify-homescreen-pure`. The map's Screens row for `buildHome` goes from 11 own functions to 10:
`helloSeen` leaves it, and `greet` and `showHello` stay listed, as one-line calls, while `buildHome()`'s kit names them.
*Done (7 December 2026):* part 5e, the second Home move: the Brain page's own. `buildBrain()`, `buildBrainArt()`,
`brainLayoutNow()` and `brainUnits()` are `src/app/home.js`'s `HomeScreen.brainPage`, `brainArt`, `brainLayout` and
`brainUnits`, handed `BRAIN_ENV` (the state, the bank, the chapters and their accents, today, `BRAIN_PER`,
`ProgressStats`, `BrainMap` where it is loaded, the page's `brainUnits()`, and the two kits); the layout they keep,
`brainArtL`, is the field of `BRAIN_STATE`, made by `HomeScreen.brainState()`, and the brain is laid out again only when
what a neuron shows changes or the layout is cleared, as before. The page keeps the four names as one line each and
`brainArtL` as a view of `BRAIN_STATE.art` (in the `Object.defineProperties(window,…)` form the map reads as a view),
because `brainPick()`, `brainKey()`, `brainInfoHtml()`, `BRAIN_LIVE_ENV` and `verify-home` and `verify-homepager` read
it; `BRAIN_LIVE_ENV` is unchanged. Held by `verify-homescreen-pure` and `verify-brainlive-pure`. The map's Screens row
for `buildHome` goes from 10 own functions, 14 shared, 2 not pure and four pieces of state to 6, 10, 1 and three:
`brainArtL` leaves it.
*Done (7 December 2026):* part 4b's second PR, the two functions every screen calls that have owners already
(`docs/ARCHITECTURE.md`, "What every screen calls (E1 part 4)"). `closePeek()` is `src/app/peek.js`'s `Peek.close`,
handed `PEEK_ENV`: the page's document, `figPs` and `peekKeyHandler` by getter and setter (the page's lets, which browser
suites read), and its `syncHomeMotion` as an arrow. `apexHosted()` is `src/core/apexwire.js`'s `ApexWire.hosted(AI,
location)`, beside `connection`. Each page name is one line, so `verify-apexask` and `verify-flushguard`, which replace the
page's `apexHosted` from inside it, still reach every caller. Both bodies are the page's text with its names read through
env. Held by `verify-peek-pure` (the card emptied, the body unlocked, an open figure taken down once and at once, marked,
with `figPs` already cleared; the Escape listener gone; Home's motion asked last) and `verify-apexwire-pure` (each branch:
`file:`, Claude's tutor model, Gemini's typed key, another provider, a throw), each check seen to fail;
`verify-apexpanel-pure` now cuts `apexHosted` in its one-line form. Next: `startQuiz`, `syncHomeMotion` and
`applyDisplaySettings`, a PR each.
*Done (7 December 2026):* part 5f, the last Home move. `pearlNow()`, `avgRetention()` and `buildHome()` are `src/app/home.js`'s
`HomeScreen.pearlNow`, `avgRetention` and `home`, handed `HOME_ENV` (which gained the page's pearls, `Pearl` where it is
loaded, `pearlNow()`, `retentionSummary()`, the chapters and the Home kit, which stays the page's because the build fills
the heart images' slots in the page only). What they write, `atlasReading`, `pearlCurrent` and `pearlPicked`, is
`HOME_STATE`, made by `HomeScreen.homeState()`; the three names stay as views of its fields, because `pearlNext()` writes
the last two too, and `pearlOpen()`, `PEARL_FIT_ENV`, `syncHomeMotion()` and the browser suites read and write them.
`home()` decides whether there is a pearl to read before it asks for the kit, as `buildHome()` did. Held by
`verify-homescreen-pure` (with `verify-pearlfit-pure`, `verify-progressstats-pure` and `verify-textkit-pure`, which
quoted the moved lines). The map's Screens row for `buildHome` is now 1 own function, 0 shared, writing `HOME_STATE`;
every one of the sixteen screens keeps nothing of its own in the shell but one-line calls into a module, which the E1
panel in `docs/ROADMAP.html` says and `verify-homescreen-pure` holds to the map.
*Done (8 December 2026):* part 4c, the first of the three after 4b (`docs/ARCHITECTURE.md`, "What every screen calls (E1
part 4)"). `startQuiz()` is `src/app/quiz.js`'s `QuizScreen.start(ch, mode, deck, QUIZ_START_ENV)`, the way
`MockScreen.start` went: the page's body with its names read through env, every call synchronous and in its order (no frame
or promise, since `render()` swaps the screen inside a view transition's callback). `QUIZ_START_ENV` lends the page's `S`,
`QUIZ_DECK_ENV`, `QuizDeck`, `toast`, `restoreDeck`, `resumeKey`, `shuf`, `saveResume`, `render`, `toTop` (as `top`),
`clearAnnounce`, `markShown` and the document, each an arrow, and `restoreQuizState` only where it is a function. The page
keeps `startQuiz` as one line, so `verify-figprobe` and `verify-home`, which replace it from inside the page, still reach
every caller. Nothing reaches it while the script loads, so the module's slot stays where it stood, below. Held by
`verify-quiz-pure` (an empty deck toasted and nothing else; a resumed deck's state, its answer restored only where the page
has `restoreQuizState`, the order and the live region's words; a fresh deck shuffled or not, kept for resuming, the order;
the names asked, and the page's line and env read from the page and run), each check seen to fail; `verify-quizdeck-pure`
reads the deck's first lines in the module, and `verify-results-pure`, which counts only the declaration, is unchanged.
Next: `syncHomeMotion`, then `applyDisplaySettings`.
*Done (8 December 2026):* part 4d, the second of the three after 4b (`docs/ARCHITECTURE.md`, "What every screen calls (E1
part 4)"). `syncHomeMotion()` is `src/app/home.js`'s `HomeScreen.syncMotion(HOME_MOTION_ENV)`. Home's module rather than
`src/ui/heroheart.js`, because home.js already holds Home's state (`HOME_STATE`, `BRAIN_STATE`) and the decision is all of
Home's, not the hero's alone: the wallpaper, the pearl's trace, the mechanical heart and the rotation as well as the 3D
heart. The body moved as it stood, every call synchronous and in its order. `HOME_MOTION_ENV` lends the page's names, each
an arrow asked when it is used; `heroRotateTimer` stays the page's `let`, because `mountHero()` clears it too, and is lent
by `rotateTimer()` and `setRotateTimer()`; `self()` hands the page's own `syncHomeMotion` as it stands, so the callback
`MedicalHeart.sync` and `prepareHeroMesh` keep is still the one a suite may have replaced. The page keeps the name as one
line, which every ENV's `syncHomeMotion:()=>syncHomeMotion()` still calls. Nothing reaches it while the script loads, so
the module's slot stays where it stood, above the env. Held by `verify-homescreen-pure` over a stub env (each condition
of visible alone; paused against Reduce Motion; the anatomy once per slot, or the split build's `prepareHeroMesh`; the
pause button's label, pressed and hidden states; the three loops; the rotation started once and cleared; the order; the
callback; the page's line and env read from the page and run), each check seen to fail; `verify-heroheart-pure`, which
cut the body from the page, runs the page's env and line over the module.
Next: `applyDisplaySettings`.
*Done (8 December 2026):* part 4e, the last of part 4 (`docs/ARCHITECTURE.md`, "What every screen calls (E1 part 4)").
`applyDisplaySettings()` is `src/app/page.js`'s `Page.display(DISPLAY_ENV)`: the page's body as it stood, every read and
write synchronous and in its order, so it still measures the new screen inside the draw's view-transition callback, with
no frame added. `DISPLAY_ENV` lends the page's document, `getComputedStyle`, `displaySettings()` and `syncRailShown()`,
each an arrow; the last two stay the page's, since they read storage, `S` and the pen. The page keeps the name as one
line. `RENDER_ENV` lends it as `display:()=>applyDisplaySettings()`, the one fixed key no ENV wrote, so `renderNow` calls
`env.display()`. The map has the load first reach the draw at the boot's `watchSystemTheme();`, and `page.js`'s slot
(after `store.js`'s) and `DISPLAY_ENV` both stand above it. Held by `verify-page-pure` (each width; split against focused,
with and without an explanation on screen; the figure columns at the 56em + 24px edge, just under and just over, and not
beside the explanation; no `#app`; no question card, at 16px; the rail synced last and once; the order; the page's line,
`DISPLAY_ENV` read from the page and run; the slot and env above the first reach), each check seen to fail.
That ends part 4, and part 6's design (the record and the draw) is done too. E1 is not: the map still counts logic of the
page's own beyond its one-line names, ENVs and boot (Settings, the header's capsule, the pen's line, Apex's thread window
and sign-in, the Brain page, the mock screen's handlers), and no design covers it yet. Next: that design, or a decision
that some of it stays the page's.
*Done (8 December 2026):* part 7a, the design that finishes E1 (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)");
no code moved. Every top-level function of the shell that is not a call into a module is placed, from the map: it moves
in one of the part 7 PRs, 7b to 7w in order (dead code first, then the lazy loaders, the trace monitor, the record's
writers, several windows, reading and theme, Settings, the pen, the draw's parts, figures, an answer's bookkeeping, the
ways in and out of a question, the notes and their index, the mock exam's record and voice, Apex's wire, conversation,
panel and session brain, Home's heart, pearl and pager, and the frames panel); it stays the page's as an ENV or a
one-line name that joins the page to a module (the old names' views, the kits, the `ApexSignals` lines); or it is dead
(7b removes it). `buildAI` was asked of the owner, since part 4's reason for keeping it is not one of the four; the owner
decided it moves into `ApexPanel` in 7r. A browser suite
that replaces a function from inside the page keeps its one-line name and is reached through an env arrow, so none
stays for that reason. Held by `verify-e1done-pure`, new: it reads the shell through `tests/_source.js`, holds its
reading to the map's, and fails on a function the design does not place, a name placed twice or no longer the page's
own, a reason not on the list, a dead name named elsewhere in the page, or a table row or panel entry that says
otherwise; each check seen to fail. Each part 7 PR takes its names off its lists; E1 is done when they are empty.
Next: 7b, the dead code.
*Done (8 December 2026):* part 7b, the dead code (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"). `setHomeLayout`,
`keyMsg`, `cycleTheme`, `toggleThemeMenu` and `openThemeMenu` are gone from the shell, with `HOME_LAYOUTS`, which only
`setHomeLayout` read; nothing in the app called them. `verify-readsize`, `verify-theme` and `verify-a11y` opened Settings
through the old names and call `openSettings()`; `verify-home` holds that the function is gone and that a stored layout
(written to `S` and saved) still does not change Chapters, is saved, and survives a cold load on Home; `verify-themes-pure`
no longer lists `cycleTheme` among the page's theme lines (`Themes.next` has no caller in the page since). Each changed
check seen to fail. `verify-e1done-pure`'s `DEAD` list is empty and the five rows read "done (7b)".
Next: 7c, the lazy loaders.
*Done (8 December 2026):* part 7c, the lazy loaders (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"). `inkLib()`,
`figLib()`, `loadCirculation()`, `loadWiggers()`, `loadHeart3d()` and `loadClaude()` are `src/app/lazy.js`'s `Lazy.ink`,
`fig`, `circulation`, `wiggers`, `heart3d` and `claude`: the page's bodies as they stood (undoing the two renames,
`env.repaintAll()` and `env.circLibP`, gives back the shell's text exactly). The loads under way of five of them are the
module's own; `circLibP` stays the page's `let`, because `verify-pwa` reads it from inside the page, and is lent through
`LAZY_ENV` with the page's `repaintAll`. The slot and `LAZY_ENV` stand above `var AMBIENT`, which asks for Wiggers and the
3D heart as the script loads. Each module function reads `window` and `document` as the page did. Held by
`verify-lazy-pure`, new: each load made once however many ask, a failed one removed and asked again, the strokes drawn
again when the pen's library arrives, the stylesheet not given twice, the page's six lines, the slot's place, the env
read from the page and run, and the loads' state gone from the page; each check seen to fail. `verify-rhythmlab-pure`,
which cut `loadCirculation` from the page, runs the page's line and `LAZY_ENV` over the module.
Next: 7d, the trace monitor.
*Done (8 December 2026):* part 7d, the trace monitor (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"). The class
`ECGMonitor` and `feedbackBlip()` are `src/ui/ecgmonitor.js`'s `EcgMonitor.bind(env)` and `EcgMonitor.blip`: the page's
bodies as they stood (undoing the two renames, `env.rhythmMV(` and `new env.ECGMonitor(`, gives back the shell's text
exactly). The design named the page's line `const ECGMonitor=EcgMonitor.Monitor;`; the class samples the page's
`rhythmMV`, so it is made by `bind(ECG_MONITOR_ENV)` and closes over the env instead, and the design's line says so. The
slot, `ECG_MONITOR_ENV` and the const stand just below `rhythmMV`, above `LAB_ENV`, `mountHero` and every monitor the page
makes. Held by `verify-ecgmonitor-pure`, new: the fit at the device's pixel ratio, every sample through the env, one frame
at a time and at most 80 ms a step, nothing drawn out of view, the still strip under reduced motion, stop and destroy, the
blip's two forms and its timing, the page's lines, the slot's place, and the env read from the page and run; each check
seen to fail (the one for no host only as the part throwing). `verify-rhythmlab-pure` and `verify-quiz-pure` needed no
change: the first already stands in its own `ECGMonitor`, the second reads the `blip` arrow, which did not move.
Next: 7e, the record's writers, the backup and the figures card.
*Done (8 December 2026):* part 7e, the record's writers, the backup and the figures card (`docs/ARCHITECTURE.md`, "What is
left (E1 part 7)"). Fourteen functions left the shell, each body as it stood (undoing the renames gives back the shell's
text exactly): `loadSeen` and `warnStorage` are `Progress.readSeen` and `Progress.warn` over `PROGRESS_ENV`, which now
lends `storageWarned` by getter and setter (browser suites reset it from inside the page); `storeReadyOrNull` is
`Store.readyOrNull(STORE_WAIT_MS)`; `saveLogSoon`, `flushLog` and `logReview` are `ReviewLog.saveSoon`, `flush` and `log`
over `LOG_ENV`, whether a save waits now the module's; `saveInkNow`, `saveInkSoon` and `flushInk` are `Ink.saveNow`,
`saveSoon` and `flush` over `INK_SAVE_ENV`, the pen's stillness now the module's; and `requestPersistence`, the passphrase
dialog, the backup's check, `offlineCapable` and `offlinePurge` are `StatsScreen.persist` (over `PERSIST_ENV`, `PERSISTED`
the page's, which `verify-stage0` reads), `passphrase` and `validate` (over `BACKUP_ENV`, which lends the document,
`setInert`, `NoteReviews`, `FSRS` and `progressFromBackup` too), `capable` and `purge` (over `OFFLINE_ENV`, which lends the
bank's figures and the caches). `requestPersistence` went to `StatsScreen` rather than the design's `Store`: it redraws
the Progress screen. Every write stays synchronous, through `saveJSON` as it was. Held by `verify-progress-pure`,
`verify-reviewlog-pure`, `verify-ink-pure` and `verify-statsscreen-pure`, each extended with the moved behaviour over stub
envs, the page's one-line names and each env read from the page and run; each new or changed check seen to fail.
Next: 7f, several windows.
*Done (8 December 2026):* part 7f, several windows (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"). `refDrafted()`,
`fieldFocused()`, `drawShared()`, `showShared()`, `takeShared()`, `onProgressStorage()` and `catchUpShared()` are
`src/app/shared.js`'s `Shared.refDrafted`, `fieldFocused`, `draw`, `show`, `take`, `onStorage` and `catchUp`: the page's bodies as
they stood (taking off `env.` gives back the shell's text exactly). `SHARED_ENV` lends `S`, `sharedStale`, `SEEN` and
`refEditing` by getter, `KEY` and `REF_KEY`, and an arrow into each page name called, the seven moved among them, so a suite
that replaces one inside the page is still the one reached. `sharedStale` stays the page's `const`: the visibilitychange
listener reads it. The three listeners stay where they stood, below the slot and env; nothing the load runs calls the seven.
Held by `verify-shared-pure`, new, each check seen to fail; `verify-progress-pure`'s check that `takeShared` takes a record
through the page's `adoptProgress` now reads the page's line, the env's arrow and the module, and was seen to fail on each.
Next: 7g, reading, theme and focus.
*Done (8 December 2026):* part 7g, reading, theme and focus (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)").
Twenty-one functions are `src/app/page.js`'s, each body as it stood (undoing the renames gives back the shell's text exactly):
the text size, the reading width, the display settings and the frame they are measured in (`READING_ENV`); focus mode, the
theme chosen and the system's, the renderers told, and a chapter's ink (`THEME_ENV`, which asks for the 3D heart, the 12-lead
and the cycle diagram when it uses them); the glass colour (`GLASS_ENV`, above the IIFE that runs it as the script loads);
and `readingAnchor`, `clearTune`, the inert fallback (`Page.inert`), the keyboard hints and the splash, which use no page name.
Each reads the browser's own names as the page did. `chInk` went to `Page` rather than the design's `TextKit`, which keeps no
DOM: it reads a computed style. `verify-theme`, which replaces `notifyThemeRenderers` from inside the page, is still the one
reached: the module calls it through `THEME_ENV`. Held by `verify-page-pure`, extended with each moved behaviour over a stub
document and storage, the page's twenty-one lines, the three envs read from the page and run, and their places in the load;
`verify-ipad-pure` reads the inert fallback in the module and still holds every `.inert` write to it; the five kit suites that
cut `chInk` from the page run its line, `THEME_ENV` and the module. Each new or changed check seen to fail. `verify-glass`,
which builds its fixture from the shell's Glass block, failed five checks in Chromium (the block's `glassSync()` reached a
`Page` the fixture did not have); it now puts `src/app/page.js` in front of the block, as the slot stands in the app.
Next: 7h, the Settings sheet.
*Done (9 December 2026):* part 7h, the Settings sheet (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"). Twenty functions
are `src/app/settings.js`'s (`SettingsScreen`): the sheet opened and closed, the text-size and reading-width rows, a display
choice and reset, the selects set to what holds, the Home heart's and Apex's choices, the sheet's Apex, device and theme
parts, the build's stamp, the section in view and a jump to one. Each body as it stood: undoing the renames gives back the
shell's text exactly, but for the two locals the markup-drawing functions keep (`const icon=env.icon`, `const e=env.e`),
so `${icon(` stays where `verify-ui-pure` and `verify-icons-pure` read it. `SETTINGS_ENV` hands the page's names, each
asked for when used, `icon` itself, and an arrow into each page name called, the twenty among them, so the browser suites
that call `openSettings`, `closeSettings` and the rest from inside the page reach the same functions. Where the sheet
returns focus, and the provider it shows, are now the module's. Held by `verify-settings-pure`, new, over a stub document
and storage and a recording env, each check seen to fail.
*Done (8 December 2026):* part 7s, the session brain (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"), taken out of
order at the owner's ask. `syncApexBrain()`, `apexSessionHtml()`, `paintApexSession()`, `toggleSessionDetail()`,
`sessionBrainTap()` and `sessionBrainKey()` are `src/ui/sessionbrain.js`'s `SessionBrain.sync`, `panelHtml`, `paint`, `toggle`,
`tap` and `key`: the page's bodies as they stood, reaching the page through `env.` and the module's own `orbHtml`, `dockHtml`,
`nearest`, `layout` and `step` without the `SessionBrain.` prefix. The reader's pick and the button's last drawing (`sbSel`,
`sbAt`, `sbDrawn`, `sbDetail`) are the module's: only these read them. `SESSION_BRAIN_ENV` stands below the slot and above the
boot, which asks for the panel's session. `sessionBrainModel()` and `onSession()` stay the page's one-liners. Held by
`verify-sessionbrain-pure`, extended by 13 checks over a fresh module and a stub document, each seen to fail (the one for no
screen transform only as the suite throwing).
*Done (8 December 2026):* part 7w, the frames panel, also out of order at the owner's ask. `openFrames()`, `closeFrames()`
and `framesWanted()` are `src/app/frames.js`'s `FramesPanel.open`, `close` and `wanted`: the page's bodies as they stood
(`env.closeFrames` the only rename), with the line's timer the module's. The slot and `FRAMES_ENV` stand above the boot, which
asks for both. Held by `verify-framemeter-pure`, extended by 8 checks over the module in a context of its own and the page's
lines, each seen to fail (the tap's only as the suite throwing).
*Done (9 December 2026):* part 7i, the pen and its rail (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"). `sweepInkHosts`,
`inkComp`, `repaintAll` and `mountInk` are `src/ui/ink.js`'s (`Ink.sweep`, `comp`, `repaintAll`, `mount`); `armAutoMinimize`,
`disarmAutoMinimize`, `railMin`, `attachNotes`, `drawNotes`, `refreshRail`, `syncInkMode`, `pencilOn` and `syncRailShown` are
`src/ui/rail.js`'s. Each body as it stood (undoing the renames gives back the shell's text exactly), handed `PEN_ENV`: the
page's names, `autoMinTimer` by getter and setter (`verify-polish` reads it from inside the page), and an arrow into each page
name called, so `verify-readsize`'s replacement of `syncRailShown` is still the one reached. Held by `verify-ink-pure` and
`verify-rail-pure`, each extended with the moved behaviour over stub documents and envs, the page's one-line names, and
`PEN_ENV` read from the page and run; their scans of what each module asks of `INK_SAVE_ENV` and `RAIL_ENV` stop where the 7i
part begins. Each new or changed check seen to fail.
Next: 7j, the draw's parts and the header's capsule.
*Done (9 December 2026):* part 7j, the draw's parts and the header's capsule (`docs/ARCHITECTURE.md`, "What is left (E1 part
7)"). `showCrashScreen`, `settleEntrances`, `mountScrollReveal`, `buildScreen`, `mountChapterBars` and `attachEvents` are `Page.crash`,
`settle`, `mountScrollReveal`, `buildScreen`, `mountChapterBars` and `attachEvents` (`DRAW_ENV`: `S`, the page's `e`, and an arrow
into each screen's builder and the two handlers); `gnavSync`, `gnavGo` and `buildNav` are `GNav`'s (`GNAV_ENV`, which lends
`homePage` by getter and setter). Each body as it stood (undoing the renames gives back the shell's text exactly, but for the
`e` and `icon` locals the markup keeps). `RENDER_ENV` still reaches each by the page's name, so `verify-quietquiz`'s replacement
of `settleEntrances` is still the one the draw calls. With `buildScreen` one line, `tools/shell-map.js` read no screens; it now
takes them from every `*_ENV` the router hands over, and `verify-homescreen-pure`, which held the Screens table to the panel,
was seen to fail without that change. Held by `verify-page-pure` (the six over stub documents and envs, `DRAW_ENV` read from the
page and run) and `verify-gnav-pure` (the moved bodies read in the module, `GNAV_ENV` read from the page and run); each new or
changed check seen to fail. Chromium caught what the pure checks had not: the moved bodies called `env.homePage()`, a getter, and
every header threw. They read it as a property now, and `verify-gnav-pure` holds that no accessor of `GNAV_ENV` is called and
draws the header over the page's own `GNAV_ENV`, both seen to fail on that defect.
Next: 7k, figures and the related question.
*Done (9 December 2026):* part 7l, an answer's bookkeeping (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"), taken before
7k at the owner's word. `bumpStreak`, `logAnswer`, `logRated` and `logStudyCompletion` are `ProgressData`'s (`PROGRESS_LOG_ENV`),
`observeReviewQueue` is `ReviewQueue`'s (`REVIEW_OBSERVE_ENV`), `reviewDeck` is `QuizDeck`'s (`REVIEW_DECK_ENV`, which hands
`Memory` only where the page has it), `hapticAnswer`, `recordAnswer`, `seedFirstCard` and `announceResult` are `QuizScreen`'s
(`QUIZ_ANSWER_ENV` for the two that write the record), and `recordResume`, `saveResume` and `clearResume` are `Resume`'s
(`RESUME_ENV`). Each body as it stood (undoing the renames gives back the shell's text exactly; `ReviewQueue.due` and
`Resume.keep` became the modules' own `due` and `keep`). The page keeps each name as one line, so `QUIZ_ENV`, `QUIZ_RATE_ENV`,
`MOCK_RUN_ENV`, `STUDY_ENV`, `QUIZ_DECK_ENV` and `QUIZ_START_ENV` are unchanged. Held by `verify-progressdata-pure`,
`verify-reviewqueue-pure`, `verify-quizdeck-pure`, `verify-quiz-pure` and `verify-resume-pure` (each moved body run over a stub
env, each env read from the page and held to what the module asks) and `verify-confusable-pure`, which now deals through the
module over the page's own `REVIEW_DECK_ENV`; each new or changed check seen to fail.
Next: 7k, figures and the related question.
*Done (9 December 2026):* part 7m, the ways in and out of a question (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"), also
before 7k at the owner's word. `startAdhocQuiz`, `jumpTo`, `restoreQuizState`, `clearAnnounce`, `markShown` and `restartQuiz` are
`QuizScreen`'s (`QUIZ_WAY_ENV`); `goHome` and `focusEl` are `Page`'s, and `goLab`, `goPractice` and `goLabs` are
`RhythmLabScreen`'s, `PracticeScreen`'s and `HomeScreen`'s (`GO_ENV`). Both envs hand `closePeek` by a getter that is undefined
where the page has none, so `goHome`'s guard reads as it did; `GO_ENV` lends `homePage` by getter and setter. Each body as it
stood (undoing the renames gives back the shell's text exactly). Held by `verify-quiz-pure` and `verify-page-pure` (each moved
body run over a stub env, each env read from the page and held to what the modules ask); the 7j and 7l env checks, which read
to the end of their module, now stop at 7m's section, and were seen to fail on a defect in their own; each new or changed
check seen to fail.
Next: 7k, figures and the related question.
*Done (9 December 2026):* parts 7k and 7o, in one PR (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"). 7k: `figMeasure`, `openFigure`, `openFigureFrom` and `openQuestionFigures` are `src/ui/figviewer.js`'s (`FigViewer.measure`,
`openOne`, `openFrom`, `openQuestion`), over `FIG_VIEWER_ENV`, which now lends an arrow into the page's `openFigures`, `figLabel`,
`FigZoom`, `QBYID`, `IMGS` and `S`, so `verify-figzoom`'s replacement of `openQuestionFigures` is still the one reached;
`peekQuestion` is `src/app/peek.js`'s `Peek.open`, over `PEEK_ENV`, which lends the bank, `closePeek`, `e` and `icon` too. 7o:
`mockRead`, `mockWrite`, `mockLoad` and `mockPersist` are `src/core/mockexam.js`'s (`readStored`, `writeStored`, `load`,
`persist`), storage reaching it only through `MOCK_STORE_ENV`, which stands above `S.mock=mockLoad();` and lends `_mockWarned`
and `_mockLost` by getter and setter (`sessionsKit` reads the second); `mockFresh` and `apexAway` are `src/app/mock.js`'s
(`MockScreen.fresh` over `MOCK_FRESH_ENV`, `MockScreen.away` handed the document and `S`); and `VOICE_SR`, `voiceAvailable`,
`voiceSay`, `voiceHear`, `voiceDock`, `startVoice`, `stopVoice` and `runVoice` are `src/app/voice.js`'s (`VoiceSession`, new),
over `VOICE_ENV`, with `_voice` the page's `let` (browser suites read it) and the open listener the module's. Each body as it
stood: undoing the renames gives back the shell's text exactly, but for two locals, the dock's `const icon=env.icon` (as 7h's
markup-drawing functions keep) and the card's `const document=env.doc()` (as `Peek.close` has). Held by `verify-figviewer-pure`, `verify-peek-pure` and
`verify-mock-pure`, each extended with the moved behaviour over stub envs, the page's one-line names and each env read from
the page and run, and by `verify-voicesession-pure`, new; `verify-apexctx-pure` and `verify-memory-pure` take `src/app/mock.js`
with `apexAway`, `verify-sessions-pure` the voice module with `voiceAvailable`, and `verify-figzoom-pure` and
`verify-apexpanel-pure` read the gathering in the module. Each new or changed check seen to fail.
Next: 7n, the notes and their index.
*Done (9 December 2026):* part 7t, Home's heart (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"), taken out of order at
the owner's ask. `setHeroLesion`, `applyHeroLesion`, `toggleHeroMechanics`, `mountHero`, `startHeroRotation`, `heroLoadScan`,
`paintHeroScanCredit`, `toggleHeroCredit`, `setHeroBeatRate` and `paintHeroLabel` are `src/ui/heroheart.js`'s (`HeroHeart.setLesion`,
`applyLesion`, `toggleMechanics`, `mountHero`, `startRotation`, `loadScan`, `paintCredit`, `toggleCredit`, `setBeatRate`,
`paintLabel`); `cssColor` and `mountBullseye` are `src/ui/bullseye.js`'s (`Bullseye.cssColor`, `mountHome`). Each body as it
stood (undoing the renames gives back the shell's text exactly), handed `HERO_ENV`, below both slots and above the boot: the
page's `hero…` lets by getter and setter (browser suites read and set them from inside the page), the names read by getter,
and an arrow into each page name called, so `verify-home`'s replacement of `toggleHeroMechanics` is still the one reached.
Whether the scan's credit is open (`heroCreditOpen`) and the bullseye drawn (`homeBull`) are the modules'. Held by
`verify-heroheart-pure` (39 new checks over a stub document and env, and `HERO_ENV` read from the page and run) and
`verify-bullseye-pure` (the page's reading replaced by `mountHome` run over a window), each new or changed check seen to fail.
Next: 7u and 7v, Home's pearl, question of the day, wallpaper, pager and Brain page, as one PR; then 7n.
*Done (9 December 2026):* part 7n, the notes and their index (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"), taken out
of order. Each body as it stood (undoing the renames gives back the shell's text exactly; inside a module
its own `Ranker.step`, `Ranker.search` and `RefSeed.apply` lose the prefix): `refSeedApply` is `RefSeed.sync` over
`REF_SEED_ENV`; `indexStep`, `buildIndex`, `warmIndex`, `invalidateIndex` and `search` are `Ranker.indexStep`, `build`, `warm`,
`invalidate` and `find` over `INDEX_ENV`, which lends `IDX`, `VOCAB`, `IDXJOB`, `IDXWARM` (the page's `let`s, which
`verify-searchwarm` and `verify-retrieval` read) and `pearlCache`; `refAdd`, `refUpdate`, `refDelete`, `adoptRefs` and
`rateNoteRecall` are `RefsScreen.addNote`, `updateNote`, `deleteNote`, `adopt` and `rateRecall` over `REF_STORE_ENV` (`REF` by
getter and setter); `blobBytes` and `blobText` are `RefImporter.bytes` and `text`; `refImgSrc` and `refImgSize` are
`RefAssets.src` and `size` over `REF_IMG_ENV`, the sizes read now the module's; `compareMemory` is `MemoryScreen.compare` over
`MEMORY_ENV`. `nsSearch` is gone: the kit and `NOTESEARCH_ENV` hand `(q,o)=>search(q,o)`. `REF`'s initializer reaches
`invalidateIndex` at load, so `ranker.js`'s slot, the index's state and `INDEX_ENV` now stand above it, with `REF_SEED_ENV`;
`pearlCache` is still declared far below, and the map still says so: at load the throw is caught inside the sync, as before.
Held by `verify-refseed-pure`, `verify-ranker-pure`, `verify-refs-pure`, `verify-refimporter-pure`, `verify-imagesize-pure`,
`verify-memoryscreen-pure` and `verify-notesearchscreen-pure`, each extended with the moved behaviour over stub envs and the
page's lines; `verify-indexwarm-pure`, `verify-phrase-pure`, `verify-apexctx-pure` and `verify-memory-pure` cut the ranker's new
place as a part of its own; `verify-ipad-pure` finds the two Blob reads in the importer and none in the shell. Each new or
changed check seen to fail, but one: with no figure store a delete's guard is behind its catch, so that check claims only that
nothing is thrown out of the delete.
Next: 7u and 7v, as one PR; then 7p, 7q and 7r.
*Done (9 December 2026):* parts 7u and 7v, Home's pearl, question of the day, wallpaper, pager and Brain page, as one PR at the
owner's ask. `dailyPaint`, `dailyAnswer`, `dailyAnother`, `duoShow` and `dailyOpen` are `src/app/dailyq.js`'s (`DailyQ.paint`,
`choose`, `swap`, `show`, `open`), over `DAILYQ_ENV`; `pearlAll`, `pearlOpen`, `pearlNext`, `dismissHello`, `homeWallpaper`,
`prefersSteampunk`, `chooseSteampunk`, `toggleAtlasMotion`, `toggleHeroMenu`, `brainPick`, `brainTap`, `brainKey`, `homeMotionOK`,
`homePagerScroll`, `homePagerSync`, `homeMark`, `homeFillBrain`, `homeGo`, `homeOpen` and `mountHomePager` are `src/app/home.js`'s, over
`HOME_PAGE_ENV`. Each body as it stood (undoing the renames gives back the shell's text exactly). The lets and views the browser
suites read and set from inside the page stay the page's, lent by getter and setter; the pager's pending frame and its resize
listener (`homeRaf`, `homeSized`) are the module's. The split build still calls `pearlAll` by the page's name. Held by
`verify-homescreen-pure` (the twenty handlers over a stub document, and `HOME_PAGE_ENV` read from the page and run) and
`verify-dailyq-pure` (the card's five, and `DAILYQ_ENV`), with `verify-pearlbake-pure` and `verify-gnav-pure` reading the
bodies where they now are; each new or changed check seen to fail.
Next: 7p, 7q and 7r.
*Done (9 December 2026):* part 7p, Apex's wire (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"). `oneTurn`,
`readApexStream`, `makeStreamPainter`, `viaRelay`, `relayAnswered`, `relayKnown` and `apiError` are `src/core/apexwire.js`'s
(`ApexWire.turn`, `read`, `painter`, `viaRelay`, `relayAnswered`, `relayKnown`, `error`); `oneTurnClaude` is
`src/core/apexclaude.js`'s `ApexClaude.turn`; `refFiguresForHits` and `refImagesForHits` are `src/core/refassets.js`'s
(`figuresForHits`, `imagesForHits`), all handed `APEX_WIRE_ENV`, which stands above the boot; `aiCtx` and `apexInstruction` are
`src/core/apexcontext.js`'s (`ctx`, `instruction`), handed `APEX_CONTEXT_ENV` with ten more names. Each body as it stood
(undoing the renames gives back the shell's text exactly); every page function they call is reached by an env arrow into its
name, so `verify-flushguard`'s replacement of `makeStreamPainter` and `verify-chat`'s of `refFiguresForHits` are still the ones
reached. Held by `verify-apexwire-pure`, `verify-apexcontext-pure` and `verify-refassets-pure`, each extended with the moved
behaviour over a stand-in world, the page's one-line names, and the env read from the page and run; `verify-providererror-pure`
and `verify-geminiturn-pure` read the moved lines where they now stand. Each new or changed check seen to fail.
*Done (9 December 2026):* part 7q, Apex's conversation and sign-in (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)").
`chatFor`, `bindChat`, `fire`, `askApex`, `askApexWhy`, `askApexMisses` and `toggleGrounded` are `src/app/apexpanel.js`'s
(`ApexPanel.chatFor`, `bindChat`, `fire`, `ask`, `askWhy`, `askMisses`, `toggleGrounded`); `switchProvider` and `apexReady` are
`src/core/apexwire.js`'s (`switchProvider`, `ready`); `flushNav` is `src/core/apexturn.js`'s; `signinLapsed` and `showSigninBar`
are `src/core/accessgate.js`'s (`signinLapsed`, `showBar`), with `signinAsked`, which nothing else read. All handed
`APEX_CHAT_ENV`, above the boot: the page's names; `aiBusy`, `lastHits`, `lastHitsKey`, `pendingNav`, `AI_GROUNDED`,
`apexChipsOpen` and `apexFigsOpen` by getter and setter, since browser suites read them from inside the page; and an arrow into
each page name called, so `verify-quiznav`'s replacement of `fire` is still the one a tap and `askApex` reach. Each body as it
stood. Held by `verify-apexpanel-pure`, `verify-apexwire-pure`, `verify-apexturn-pure` and `verify-accessgate-pure`, each extended
with the moved behaviour over a stand-in world, the page's one-line names, and `APEX_CHAT_ENV` read from the page and run;
`verify-apexctx-pure` and `verify-apexpanel-pure` cut the env with the page's lines they run, and `verify-ipad-pure` reads the
sign-in bar's insets where they now stand. Each new or changed check seen to fail.
*Done (9 December 2026):* part 7r, Apex's panel (`docs/ARCHITECTURE.md`, "What is left (E1 part 7)"). `apexPanelState`,
`apexPanelRestore`, `apexLocalAction`, `buildAI`, `apexPutPanel`, `apexFigsFor`, `mountApexAvatar`, `apexSetState`, `apexPulse`,
`mountFabAvatar`, `apexIsFull`, `toggleApexFull`, `openHomeApex` and `toggleAI` are `src/app/apexpanel.js`'s (`panelState`,
`panelRestore`, `localAction`, `build`, `putPanel`, `figsFor`, `mountAvatar`, `setState`, `pulse`, `mountFab`, `isFull`,
`toggleFull`, `openHome`, `toggle`), handed `APEX_BUILD_ENV`, above the boot; `buildAI` is `ApexPanel.build(APEX_BUILD_ENV)`, as
the owner decided. The figures' memo moved with `figsFor`, which alone wrote it; `aiBusy`, `apexAv` and `fabAvatar` stay the
page's, lent by getter and setter, and every page function the panel calls is reached by an arrow into its name, so
`verify-apexpage`'s replacement of `buildAI` is still the one reached. Each body as it stood (undoing the renames gives back the
shell's text exactly). Held by `verify-apexpanel-pure`, extended with the moved behaviour over a stand-in world, the page's
fourteen one-line names, and `APEX_BUILD_ENV` read from the page and run; `verify-sessionbrain-pure` reads `build` where it now
stands. Each new or changed check seen to fail.
*Done (9 December 2026):* E1. With parts 7p, 7q and 7r, every part of the design for the rest has moved, and
`verify-e1done-pure` finds PENDING, DEAD and ASKED empty: every top-level function of the shell is a call into a module or
stays the page's for a reason the design gives.

**E2 — Delegated events, then a real `script-src`.** Replace `onclick="fn(this)"`
with `data-action` attributes and one delegated listener per root, screen by
screen after E1. The split build can then ship `script-src 'self'` with the hash
of its boot script. Checks: a scan that no `on*` attribute remains in emitted
markup, and `tests/verify-csp.js` extended to show an injected inline handler is
blocked. *Opus.*
*Done so far:* the check, then the listener. `scripts/csp.js` holds the policy
E2 aims at (`scriptPolicy(hashes)`: today's directives and a `script-src` of
`'self'` and the boot's hash), shipped nowhere yet. `tests/verify-csp.js`
shows, in Chromium and WebKit, that under today's policy an injected `onclick`
runs, and that under the E2 policy the hashed boot and a same-origin script
run and a delegated `data-action` listener hears its button, while a
written-in `onclick`, an injected one and an injected unhashed script are each
refused with a `script-src` report. `src/core/actions.js` installs one
delegated listener that calls a `data-action` by name from the page's
`ACTIONS` table, which is the allowlist (`verify-actions-pure`). The Memory
screen is the first to carry no inline handler (`verify-memoryscreen-pure`
scans what it draws for any `on*` attribute; `verify-memory` and
`verify-backup-ids` tap it through the real page), then the Rhythm Lab
(`verify-rhythmlab-pure`; `verify-physio` taps a rhythm chip) and the
results screen (`verify-results-pure`; `verify-flags` taps Flagged Again and
`verify-apexask` Explain my misses), the annotations screen
(`verify-annotations-pure`; `verify-flags` types into its box and taps
Practise), the mock report (`verify-mockreport-pure`; `verify-mockscreen`
taps its review), the topic search (`verify-search-pure`; `verify-searchwarm`
taps, types into and chooses from it) and the Progress screen
(`verify-statsscreen-pure`; `verify-backup` taps each of its buttons), and the
notes library (`verify-refs-pure`; `verify-reflist` taps each of its buttons), and
the Sessions screen (`verify-sessions-pure`; `verify-mockscreen` and
`verify-voicescreen` tap its controls), and the quiz (`verify-quiz-pure`;
`verify-quiznav`, `verify-flags`, `verify-apexask` and `verify-mockscreen` tap
its buttons) and the mock block (`verify-mock-pure`; `verify-mockscreen` taps
its buttons) and the Study screen (`verify-study-pure`; `verify-chapters`
taps its rings, tiles, review, missed, every-question and back buttons,
`verify-planscreen` a plan, `verify-topicrunscreen` a run, `verify-examdate`
the date and its clear, and `verify-flags` the flagged and annotated cards), and the
home screen's three pages (`verify-homescreen-pure`; `verify-home` taps the buttons
no other suite taps, and `verify-homepager`, `verify-pearl`, `verify-pwa`,
`verify-mockscreen`, `verify-lab` and `verify-echo` the rest). Its keys are
in `KEY_ACTIONS`, under the name of the element pressed on: a tab's `homeGo`
calls `homeTabKey()`, the brain's `brainTap` calls `brainKey()`
(`verify-homepager` presses a tab's arrow, `verify-home` the brain's). Its
scrolls are in `SCROLL_ACTIONS`, which listens as a scroll goes down, since
one does not bubble, and acts only for the element scrolled
(`verify-home` scrolls each, and holds the statement's scroll, inside the pager,
to the statement alone; `verify-homepager` swipes the pager). An action that needs state reads it when
tapped, as its handler did: Restart reads the chapter then. What a field does
as it is typed in is in a table of its own, `INPUT_ACTIONS`, listened to for
input only, so a tap on a field calls nothing and a key in a button calls
nothing; what a choice does when another is chosen is in `CHANGE_ACTIONS`,
listened to for change only. Settings (`openSettings()` and the rows it draws)
carries none either: its text sizes, widths, themes, reset, close and Apex
memory are in `ACTIONS`, its two sliders in `INPUT_ACTIONS` and its layout in
`CHANGE_ACTIONS` (`verify-settings` scans the open dialog for any `on*`
attribute and taps, types into or chooses from each control; `verify-theme`
taps a theme). The bar along the top (`buildNav()`) carries none: its brand is
`goHome` and its search `openSearch`, and focus mode, the notes search, Home's
light and dark button (which asks which the theme is when tapped) and Settings
are in `ACTIONS` (`verify-theme` scans the bar on Home and on a question and taps
its brand, search and light and dark button; `verify-focus` taps focus mode,
`verify-notesearch` the notes search and `verify-settings` Settings). The Apex
panel's head and its figure strip (`src/app/apexpanel.js`) carry none: grounding,
full page, Apex's settings, close and a figure are in `ACTIONS`, and a figure is
handed to `openFigureFrom()`, which gathers a figure that names the action with
the ones that still carry the handler (`verify-apexpanel-pure` holds the markup
and the table; `verify-apexpage` taps the four buttons and `verify-figzoom` a
figure). Every figure that opens full size names an action: markdown's
(`verify-md-pure` now counts any `on*` attribute in `md()`'s output as an
offence) and the Apex strip's `openFigureFrom`, the pearl's `openPearlFigure`,
whose keys are in `KEY_ACTIONS` (`verify-pearl` opens it with Enter;
`verify-homepager` holds that End scrolls it and goes no further), and a
question figure's full-screen button `openQuestionFigures` (`verify-figzoom`
taps it; `verify-chatfigs` taps a reply's figure). The last ones name actions
too: Leave focus mode (`verify-focus` taps it), the related question's Close and
Go to this question (`verify-figzoom`), a note card's Edit and Delete
(`verify-backup-ids`), Apex's actions on this device (`verify-chat`) and the
voice dock's Stop (`verify-studyvisuals`). The crash screen's Reload has a
listener of its own, added when the screen is drawn, because that screen is
shown when something has already failed (`verify-failsafe` taps it), and the
last-resort fallback links to the page itself rather than to `javascript:`. No
`on*` attribute is left in `app/systole.html` or `src/`, and `verify-actions-pure`
keeps it so: it reads the shell and every module with comments blanked and fails,
naming the file and line, on one put back. *Done:* the split build ships the
`script-src`. `scripts/build-pwa.js`, as the last thing it does to the shell,
hashes each inline script and puts `scriptMeta(hashes)` in place of the base
`<meta>`, and refuses to build a shell with a script it cannot account for, an
inline handler or a `javascript:` URL in its markup; the Worker's header keeps
the other directives, since it ships verbatim. `verify-pwa` holds on the served
build that the hashes are exactly the inline scripts', that the app boots and
works with no violation, and that an injected `onclick`, inline script and
`javascript:` link are each refused and reported.

**E3 — Make the CI workflow reviewable.** Most of `verify.yml` is rationale in
comments. Move it to `docs/BUILD.md` under anchors the YAML links to, and express
the browser shards as one reusable workflow. Keep every job's `name:` text exactly
as it is: branch protection matches on it (`AGENTS.md`). *Opus.*
*Done:* `verify.yml` and `verify-browser-shard.yml` keep only short notes, each
linking to the `docs/BUILD.md` section that holds its reasoning ("Public CI",
"The leak guard reads every commit a run adds", "The public-browser job",
"Browser shards"), and both browser matrices call the one reusable shard
workflow. No job's `name:` changed.

**E4 — A budget for the checks on the checks.** The suite cache, input tracing,
records and stats are now a codebase of their own. Before adding another
meta-check, measure CI minutes per pull request, the flake rate, and which
meta-suites have failed across recent merges. Retire what has never failed and
guards nothing that can still break. *Opus* for the analysis; *Haiku* to read the
logs.
*Done:* measured after the movement and leak-guard fixes, and closed. Targeted Home CI, rebalanced shards and suite reuse
stay in force (#503, #507, #508, #515, #526, #565).

*Measured 21 November 2026:* the 30 most recently merged PRs targeting
`master`, from #365 to #396 by merge time, had 55 Verify workflow runs and
59 attempts. Match each `pull_request` run to the PR's head branch between
its opening and merge timestamps, then include every attempt. All 30 PRs
had a run at the merged head. Runner-minutes sum the GitHub Actions job
start-to-completion intervals, including time spent on failed or cancelled
jobs with timestamps and excluding skipped jobs. These are elapsed runner
minutes across jobs, so they differ from time spent waiting for a PR and
from billed minutes. The sample excludes post-merge pushes and manual runs.

| Scope | Median per PR | Mean per PR | 90th percentile per PR | Total |
| --- | ---: | ---: | ---: | ---: |
| All observed PR runs | 94.9 min | 176.0 min | 188.9 min | 5,281.5 min |
| Merged-head runs and their attempts | 91.9 min | 99.3 min | 101.2 min | 2,979.1 min |

The synthetic Chromium and WebKit shards accounted for 4,748.2 minutes
(89.9%), with 2,461.9 minutes in WebKit. PR #384 alone used 1,713.6
runner-minutes across its successive commits and attempts.

Four runs failed and then passed on the same workflow run and SHA. That is
4 of 55 observed runs (7.3%), or 3 of 30 at merged heads (10.0%). This is an
observed lower bound because failures without a same-SHA rerun are
unclassified. Eight runs ended cancelled. The four confirmed reruns used
364.2 runner-minutes:

- [#384](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/44524340807),
  `verify-splash-heart`.
- [#387](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/44514933922),
  `verify-mockscreen`.
- [#369](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/44208390958)
  and [#365](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/44183762046),
  `verify-lab`.

The named meta-suites all completed green. Durations below cover named
steps, separate from setup and the second timezone's grouped rerun. The
Actions API timestamps have second-level precision.

| Meta-suites | Successful measurements | Runner-minutes |
| --- | ---: | ---: |
| `verify-devtools-pure` | 59 | 13.0 |
| `verify-suitecache-pure`, `verify-suitetime-pure` | 59 each | 10.5 |
| `verify-suitecache` | 118 across both engines | 2.8 |
| `verify-testpublic-pure`, `verify-cichanges-pure`, `verify-stats`, `verify-shard-pure`, `verify-record-pure` | 59 each | 2.0 |

*Retirement recommendation:* keep these suites. They exercised distinct
contracts and together cost about 0.5% of measured runner time. Focus the
next measurement on WebKit shard balance and the browser suites that drove
reruns. The earlier `verify-homepager` Brain-turn failure was addressed by
[#357](https://github.com/drfahadkhan477-lab/drnerd/pull/357).
*WebKit follow-up after #397 merged:* two completed master push runs on each
side of the change ran the shared browser workflow and passed all WebKit shards
on attempt 1. The median slowest shard went from 15.25 to 11.72 minutes. The
median elapsed time from the first WebKit shard's start to the last one's
completion went from 15.80 to 11.72 minutes. The median sum of shard
runner-minutes went from 39.52 to 40.37. The push at the merge commit was
cancelled before its WebKit shards ran. One later workflow failed in Chromium
and is included because its WebKit jobs all completed successfully.
[Before](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/44857423826),
[before](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/44861112392),
[after](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/44861285980),
[after](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/44864440401).

Two later PR runs with four green first-attempt WebKit shards took 13.73 and
16.50 elapsed minutes, with 40.68 and 45.32 runner-minutes. The small master
sample supports keeping the weights. The PR timings show that the slowest
shard still varies across runs, so collect more data before retuning.
[#406 run](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/44862935819),
[#408 run](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/44866313083).

*Measured 23 November 2026, both engines:* the 60 most recent successful Verify
runs, from 21 to 23 November. A run counts for an engine when all four of its
shards passed on the first attempt: 55 runs for WebKit and 57 for Chromium.
WebKit stays as it is. Its slowest shard ran a median 1.13 times the mean
shard, and fresh step medians would leave the slowest shard's step time where
it is. Chromium was weighed by `tests/test-stats.json`, the laptop's times.
Its third shard was the slowest in 40 of the 57 runs, at a median 1.37 times
the mean shard. Chromium is now weighed by the median step times of those 57
runs (`scripts/chromium-ci-timings.json`), which predicts the slowest shard's
step time falling from 13.07 to 9.28 minutes. The next measurement should
check that prediction on runs made after the change.

*Follow-up:* the observed median slowest shard improved after the switch, with
a smaller gain than the prediction. A replay refit each suite's median on
earlier runs and scored the resulting assignment on later runs with a complete
current Chromium suite set. It used the existing shard planner and summed
measured suite step times, excluding setup. On the held-out runs the refit
increased the median slowest shard, so the weights stay. The replay treats a
suite's measured duration as portable between shards.
Held-out runs:
[loader merge](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/45597348113),
[CI diagnostics merge](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46039816110),
[colour lint merge](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46041978608),
[build reference merge](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46043999728)
and [Home pager PR](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46097923876).

*Measured 29 November 2026:* the latest 12 merges to `master` through #504
had 12 completed Verify runs at their merged heads and 14 attempts. Summed
non-skipped job time was 1,257.9 runner-minutes, with a median of 91.7 minutes
per PR. Chromium and WebKit synthetic shards accounted for 88.3% of that
time. The sample omits earlier heads and post-merge runs.

Two runs failed and passed on the same SHA. Their retry attempts used 174.1
runner-minutes. Both first attempts failed in `verify-home` at the same
point. After the Brain page's Practise action opened a quiz, the suite
returned to Home and the pager stayed on page zero while it waited for
Brain. [#493 run](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46198335261)
and [#500 run](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46269295981).


*Shard replay after the Codex integration:* the weights now come from the
earlier 25 of 37 successful first-attempt Verify runs with all four shards
and complete current suite coverage in both engines. The later 12 runs
were held out. Replaying their measured step durations with the same
four-shard planner lowered the median slowest shard from 617.5 to 556
seconds in Chromium and from 693.5 to 608.5 seconds in WebKit. Across both
engines the median fell from 693.5 to 614.5 seconds, with improvement on
10 of the 12 holdouts. WebKit regressed on two, including the unified
PR run. This replay excludes setup and assumes that a suite's duration
is portable between shards. Compare actual times on subsequent full
runs before changing the shard count or trimming coverage.
[First training run](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46185600702)
· [First held-out run](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46277762750)
· [Unified PR run](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46312277087).

*Measured 30 November 2026:* the 20 PRs merged to `master` after #504, from
#505 to #525, and the Verify runs made from #504's merge on: 41 matched to
those PRs by head branch between opening and merge, and 19 pushes to
`master`, 60 in all. Every run had one attempt; nothing was re-run.
Runner-minutes are measured as before.

| Scope | Median per PR | Mean per PR | Total |
| --- | ---: | ---: | ---: |
| Merged-head runs | 87.7 min | 76.5 min | 1,531.0 min |
| All runs of the PR | 93.0 min | 163.5 min | 3,269.9 min |

The synthetic shards took 85.6% of the PRs' time. Two PRs with seven runs
each, #519 and #525, took 1,144 of the 3,270 minutes. Ten runs were
cancelled. Nine were replaced by a newer run on the same branch (the
workflow cancels the one in progress), which turns `browser-done` red on the
replaced commit with no shard failed; one, on #507's branch, was not.

*Failures.* The `logic` job, which holds the meta-suites, ran 58 times and
never failed. Every failed shard is listed here; each was read from the job's
log, because a shard's step labels do not name the suite that runs under
them.

- Real, in Chromium: the pearl caption at 1.96:1 in `verify-contrast`, on
  two pushes to `master` and a commit of #519, until #524 fixed it.
  [master](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46314941533), [master](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46338808533),
  [PR](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46347240990).
- Real, in both engines: the glass suite failed every check on #513's head,
  and #513 merged with that run red. [run](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46310514783).
- Flaky, all in WebKit: `verify-contrast`'s "no text moved, appeared or went
  between its box being found and the photographs", three times, each on
  different screens ([#524](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46365831634), [#525](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46399270295),
  [#525](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46409679690)). Run alternately in WebKit on one machine,
  master failed the same check once in two runs and #525's branch passed both.
  `verify-voicescreen` waited 15 s for the quiz screen and it never came
  ([#525](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46393217373)), on a commit that changed only a test's strings.
  `verify-ink` lost its page ("Target page, context or browser has been
  closed") on a push to `master` ([run](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46305317060)).

That is five flaky WebKit shard failures and none in Chromium. Four fell in
the 48 runs whose four WebKit shards all finished (8.3%); the fifth was in a
run whose other shards were cancelled. None was at a merged head, so none
was re-run: each was replaced by a later push, so none cost a re-run's
minutes.

*Shards after #515's weights.* Runs whose four shards of an engine all
passed, before and after #515 merged, slowest shard by summed suite steps:

| Engine | Before: runs, median slowest | After: runs, median slowest | Slowest over mean shard, before → after |
| --- | --- | --- | --- |
| Chromium | 17, 616 s | 27, 604 s | 1.15 → 1.12 |
| WebKit | 17, 714 s | 26, 667.5 s | 1.23 → 1.15 |

The replay predicted 556 s and 608.5 s on its held-out runs. The balance
improved, but the slowest shard did not fall that far. Suites added since
grew the mean shard by about 16 s in Chromium and 5 s in WebKit, which
accounts for part of the gap in Chromium and little of it in WebKit; this
measurement does not explain the rest.

*Recommendation:* keep the meta-suites. They have not failed, but they hold
the shard planner, the record and the suite cache, which still change. Keep
the weights and the shard count. The cost worth removing is WebKit's flakes,
`verify-contrast`'s movement check first. Fix its wait, without widening it,
before adding any check on the checks. *(Since moot: `verify-contrast` was removed in #603, as the entry headed "Removed" below says; there is no wait left to fix.)*

*Then, the movement check's WebKit failures:* not its wait, but the app. The
reduced-motion rule in `app/css/figures.css` cut every animation to .001ms
and left its delay, so an entrance with a delay and fill `both` sat on its
first keyframe until the delay ran out (`.section-label` rises in after .40s,
Sessions' cards after .30s and more). For `riseIn` that keyframe is opacity 0,
14px down, at scale .985. WebKit sometimes kept the element there after the
animation reported finished: its computed transform stayed
`matrix(0.985, 0, 0, 0.985, 0, 14)` through three frames, a further 300 ms and
an empty stylesheet. Only a rule restyling every element moved it, and
`verify-contrast`'s stylesheet that hides the text is one, so the second
reading found the text 14px higher. A reproduction of the suite's steps on
Sessions, Search and Annotations over the six theme states found the stuck
state in 3 of 144 visits, all in Daylight. With the reduced-motion rule also
setting `animation-delay:0s` it found none in 288. `verify-polish` holds the
rule by what it decides: on Home, Sessions, Search and Annotations under
reduced motion, every animated element computes a delay of 0s.

*Measured 2 December 2026, and E4 closed:* every Verify run made after #525
merged, 91 in all through the morning of 2 December: 74 green, 8 red, 7
cancelled (each replaced by a newer push on its branch) and 2 still running.
Each red job was read from its log.

- *The meta-suites.* The `logic` job failed three times, each a step that ran
  to its 20-minute limit: `verify-leakguard` twice and `verify-release` once,
  the Node 24 deadlock on `process.exit` that
  [#541](https://github.com/drfahadkhan477-lab/drnerd/pull/541) fixed on
  1 December. It has not failed since, and no meta-check has failed on what it
  checks.
- *The movement flake.* None since the reduced-motion fix merged with D2
  ([#551](https://github.com/drfahadkhan477-lab/drnerd/pull/551)), in the 23
  later runs whose four WebKit shards all finished; the 30 November sample
  found it three times. Its
  last two failures were before the fix
  ([30 November](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46423863681),
  [1 December](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46645792619)).
- *A new WebKit flake.* In two of those 23 runs, `verify-contrast` stopped on
  `page.screenshot: Timeout 30000ms exceeded`: once before its first check, on
  the tablet, and once on the phone after the tablet's page had closed
  ([run](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46796733256),
  [run](https://github.com/drfahadkhan477-lab/drnerd/actions/runs/46843362481)).
  Both are pushes to `master` after D2 made the sweep longer (scrolled screens,
  a smaller phone) and #560 added two themes to it. The same suite passed in
  WebKit on this machine each time it ran.
- *Real failures.* Two PRs' shards failed on their own changes and were fixed
  in them: `apex-gemini-fixes` (stage3, braunwald, memory, bankname in both
  engines) and #560 (`verify-tokens`, Monitor's accent).

*Closed:* the questions E4 asked have answers that held across three
measurements. The meta-suites stay: they cost about half a percent of runner
time and still hold the shard planner, the record and the suite cache. The
weights and the shard count stay. What costs CI now is WebKit flakes, not
checks on the checks, and each has its own entry here when it is fixed: next,
`verify-contrast`'s screenshot timeout in WebKit.

**E5 — Measure battery on the iPad, then set a frame budget.** The discovery doc
showed the container cannot measure it. Add a hidden diagnostics line that counts
frames drawn per second per canvas, note the iPad's battery percentage before and
after a real session, and confirm every canvas stops when off screen or when the
page is hidden (several already do). A likely policy: one live animation on Home
at a time. *Sonnet.*

*Started 23 November 2026: the measuring.* `src/core/framemeter.js`
counts the frames each canvas draws by wrapping the 2D and WebGL draw calls.
One frame is counted per canvas, however many calls it takes. It also counts
what was drawn off screen, or behind a hidden page outside an animation frame.
`#frames` shows its line (`docs/IPAD.md`, "Measuring battery").
`verify-framemeter-pure` holds the counting. `verify-frames` holds the app to
three rules: nothing draws outside an animation frame behind a hidden page;
the home screen's canvases stop when it is hidden; and no canvas draws off
screen once a move has settled.

The rules found two canvases drawing what nobody could see, both on the Lab:
- the cardiac-cycle diagram, below the fold at iPad size, drew every frame;
- the rhythm monitor kept drawing once the reader had scrolled past it.

Both now skip drawing while out of view (an IntersectionObserver in
`src/ui/wiggers.js` and in the shell's `ECGMonitor`), and both draw again
when scrolled back.

One finding is left to the budget. The Apex button's beating heart is the one
loop that runs on every screen (`verify-loops`). It drew on every frame on
each screen measured, apart from Home's first page. There, every canvas shared
the slow software WebGL frames this container draws, so that page shows
nothing about the device. The battery readings decide whether
that is worth a budget. Still to come: those readings, then the policy.

**E6 — Sync, only if two devices are really used.** The sync weeks in
`docs/BUILD-PLAN.html` were never built. If wanted: the review log append-only,
cards last-write-wins per field, encrypted on the device, stored in the same
Cloudflare account behind the same Access (D1 or R2) rather than a second vendor;
the bank never syncs. *Fable* for the design (conflict rules, encryption, the
licensing boundary); *Opus* to build it.

**E7 — An encrypted backup.** A backup holds chats, notes and memory. Offer a
passphrase option (WebCrypto AES-GCM with a PBKDF2-derived key) beside the plain
export. *Sonnet*, with *Opus* reviewing the cryptography.
*Done:* `src/core/backupcrypto.js` (#411) seals the plain export's JSON with
AES-GCM-256 under a PBKDF2-SHA-256 key at a cost fixed in code, a fresh salt and IV
per file, and the format and version as additional data; restore checks the
envelope and the payload before it writes anything, and `verify-backupcrypto`
drives export and restore through Progress in both engines. *Reviewed:* the
primitives and parameters hold. A passphrase was keyed as typed, so the same
accented letters typed as one code point or as a letter and a combining mark made
different keys; it is now keyed in its NFC form (RFC 8265), and a restore also
tries the decomposed form and the passphrase as given, so files made before still
open. `verify-backupcrypto-pure` holds the envelope in Node against PBKDF2 and
AES-GCM written again with `node:crypto`. A new file needs a passphrase of at
least 12 characters, counted in its NFC form (the owner's choice); the export
dialog says so and refuses a shorter one, and a restore asks no length, so files
made before still open.

## 3. Design, themes and UI

*Proposed (December 2026):* [DESIGN-PLAN.md](DESIGN-PLAN.md) plans the mechanical heart on the physiology
(beat from LV volume, steam from aortic flow, a live pressure gauge), stage lighting per palette, feature-card hues
as palette tokens, realistic synthetic fixtures, and three Home layout fixes found on screenshots.
*Planned (November 2026):* [UI-REVAMP.md](UI-REVAMP.md) takes D1's first slice (one glass token set, a
lint for CSS variables used but never defined), the Labs page's Study Tools, and D5's navigation question (a glass
capsule in the header band on inner screens; Apex stays a floating button). Each of its tasks names a model and effort.
*Landed (November 2026):* the CSS-variable lint, with every undefined name it found fixed; the Study Tools bento; the
header capsule on inner screens, which now takes over the back buttons it covers (T3.6); the Apex orb; the lab cards'
focus ring and High-contrast ground; a glass budget (`tests/verify-glassbudget.js`: no screen blurs more surfaces than
before, and nothing moves beneath a blur); and the contrast sweep widened to the screens the capsule reaches. Still the
owner's: the private build and deploy, and a real study session on the iPad (UI-REVAMP.md, T5.7 and T5.8).

**D1 — One design language.** Decide whether the inner screens adopt Quiet Atlas
or are deliberately different, then make it so: (a) collect the tokens, which are
declared across `base.css`, `themes.css`, `figures.css`, `tablet.css`,
`refinements.css`, `nav.css`, `home.css` and `apex.css`, into one tokens block;
(b) move colours written as literals in script (the rating colours at
`app/systole.html:1940`, among others) into CSS variables so themes reach them;
(c) add a pure lint that fails on a new hex literal outside the tokens and themes
files, with an allowlist for illustration, and watch it fail on an injected one.
*Opus* (it reads screenshots well); *Sonnet* for the mechanical moves.
*Done:* Quiet Atlas is the Home desk. Inner screens use the same type,
spacing, semantic colors and elevation scale, with a denser study layout.
*The direction, settled (November 2026, #528):* the inner screens adopt Home's
language rather than a second one. One top bar, the floating island, serves
Home and every inner screen in place of the navy bar, with the current section
in `--primary`, the one primary-button colour. Every inner screen opens with
Home's page heading (eyebrow, serif title, one line). Shared palette values,
theme overrides and every custom property declared on the page itself (the
reading settings' values and focus mode's bar height among them) live in
`app/css/tokens.css`; `tests/verify-cssvars-pure.js` fails on one declared on
the page anywhere else. A property one component sets for itself stays with
that component. Chapter accents, navigation metrics, feedback,
theme previews, and feature color palettes use that sheet. The cold-start browser chrome, chart and ECG colors, and
stored annotation colors keep their fixed values. The existing hex-literal
guard checks the exact remaining hex values and their counts. New hex color
tokens belong in the shared palette stylesheets.
*Then, the last screens (December 2026):* Echo Studio and the results screen
open with the shared heading too. Echo's own card header gave way to the Home
button, the Labs eyebrow, the serif title and one line, with the page's icons
handed to its drawing through `ECHO_ENV` (`verify-echoui-pure`,
`verify-echoscreen-pure`). Results opens with the Results eyebrow and the
session's name as its title, from `QuizScreen.sessionName()`: the chapter, else
the kind of session (`verify-results-pure`, `verify-quiz-pure`). The question
screen keeps no heading, as the owner chose in November and again now: it
opens on the question, and `verify-quiz-pure` holds that too.

**D2 — Contrast for every text, not a list of texts.** Sweep every visible text
node on each landing and study screen in every theme state, against its effective
ground (composite translucent layers; read a backdrop-filtered layer as the page
under it). F1 is what the list missed. *Opus.*
*Started:* a probe that composites background colours read 3,704 texts across
nine screens and twelve theme states and found one real failure: an unchosen
option's letter, the accent at 3.5-3.9:1 (fixed; verify-ink holds it, and its
scan now sees the `--acc` alias). It could not measure 2,319 texts on gradients
or images, and it mis-read the selected tab, whose ground is a sibling pill. The
rest of D2 needs pixel sampling: hide the text, screenshot, read the ground
under each text box. Also seen, not fixed: the mock exam's chosen letter is
white on the raw accent (about 4.1:1).
*Done, pixel sampling:* `tests/verify-contrast.js` hides the text, photographs
eight screens in twelve theme states, and reads every text box against the
pixels under it (median; 10th percentile reported). It found three more: the
Apex button's name on a light accent (3.2:1), the score pill's red on
Parchment's bar (3.2:1), and the study-plan card's grey over its glow in the
dark themes (4.1:1); all fixed. It now also reads Sessions, the mock exam with
an answer chosen and its report, and five screens on a phone; the mock exam's
chosen letter, white on the raw accent, read 1.9:1 to 4.1:1 in nine theme
states and now fills with the accent's ink. Then a figure question, Apex
(before a key, and with a conversation) and Settings, on both devices: a
reader's own Apex message was white on the raw accent (1.9:1 on the light
accents) and now takes the same ink.
*Then, every screen on both devices (December 2026):* Results and the
notes search, read nowhere before, are read, and the phone reads every
screen (ten before). Three texts failed, in both engines, and are fixed:
- the search bar in Auto on a dark device was the light glass, since only
  `data-theme="dark"` had the dark one: its Home button read 2:1 on a phone;
- the notes search's match kept every mark's teal wash in the dark themes,
  which outranked its own transparent ground: 4.25:1;
- a chapter's percent in the mock report sat partly under the Apex button on
  a phone and was read against it (4.34:1). That is the trade D5 accepted,
  so a box any shown fixed control overlaps is now counted as covered, as one
  under its middle is, and a fixture check holds that rule.
The wider sweep also found that Chromium gave Echo's closed guidance
paragraph a box at one reading and none at the other; text inside a closed
`<details>` is no longer read. Chromium's run went from 184 s to about 200 s.
*Done (December 2026):* it also reads screens in their other states (Search
with results, a note opened, a note opened from the notes search), the long
ones scrolled to their end (Progress, the notes, Chapters, Sessions, Search),
and seven screens on a smaller phone (360x740). It found one more, in both
dark looks: a match in a search result's answer line was its green ink on
the mark's teal wash, 4.09:1. Auto on a dark device had kept the light
themes' stronger wash, as it had kept the light glass, and now has the dark
one, which clears it; a dark rule needs
its Auto twin (`AGENTS.md`). Moving text is left out on purpose: a
frame of an entrance or a transition is not where a reader reads, and the
suite reduces motion so each is read at rest. Nothing is left open here.
*Removed (December 2026, the owner's choice):* `verify-contrast` is deleted
(#603), with the brightness and contrast sliders it had read in Settings. The
fixes above stay in the stylesheets, but no suite now reads text against the
pixels under it; `verify-ink` still holds the semantic colours and
`verify-a11y` runs axe. A palette or layout change can lower a text's
contrast unnoticed until this is measured again.

**D3 — Figure questions on iPad landscape.** A figure item shows the figure full
width and pushes the stem below it. When there is width, default figure items to
side by side (figure left; stem and options right), keeping the reading measure;
the split control already exists. Check in WebKit at iPad sizes. *Opus.*
*Done:* where two columns of 28em fit (an iPad on its side
at Standard text, Apex closed), a figure question draws the figure on the left
and the stem and options on the right; on an iPad Air on its side the options
had begun at 911px of 820. Upright, on a phone, with Apex's column open or at
the Largest text the figure stays above. With the split preference the
explanation takes the second column once answered, never a third.
A mock block does the same. `verify-readsize` holds both.

**D4 — One focal point on Home.** The pearl teaches; the heart decorates unless
touched. Candidates to try in a real session: the heart still until tapped, the
strip beside rather than over it, the stats row hidden until there is data. The
owner picks, then *Sonnet*.
*Done:* the owner kept the live heart, and the empty first-run study figures were removed (#460); `docs/ROADMAP.html` records it.

*Decided (24 November 2026; the owner handed the choice to Claude):* two of the
three candidates ran into what the owner chose after this was written, from a
screenshot of the hero as it was before the Quiet Atlas (November 2026): the
heart live on Home without a tap, and the bank in one line under the greeting.
Those stand. So the heart stays live; it already stops when Home is out of view
or the page is hidden, and whether it should rest by default is E5's question,
answered by the iPad's battery readings. The strip sits clear of the heart (F4).
The bank's line keeps the bank's size, and its two other figures, the share
started and today's answers, come only once something is started or answered:
for someone new they were two zeros beside the pearl (`src/app/home.js`;
`verify-homescreen-pure` holds both cases).

**D5 — A rule for floating controls.** The pencil and Apex buttons get defined
safe areas, never cover text, and on tablets fold into the rail. *Sonnet.*
*Started, the end of every screen:* scrolled to its end, Sessions' last line
sat under the Apex button on a phone; the other seven screens read cleared it,
and an iPad either way up was clear. Below 1024px every screen but Home now
ends in the button's own space; from 1024px the column's padding already
clears it. `verify-readsize` reads eight screens at three sizes. Still open: text
passes under the button while a page scrolls (a sweep counted it on the
notes, Progress, Chapters and the Lab, mostly on a phone), and folding the
Apex button into the rail on tablets is a design decision.
*Done:* clearance at rest is the accepted rule, and the tablet keeps the floating Apex control; `docs/ROADMAP.html` records it.

*Decided (24 November 2026; the owner handed the choice to Claude):* the rule is
that a floating control never covers text at rest. Every screen scrolled to its
end clears the Apex button and the pencil's rail, on a phone and on an iPad
either way up, which `verify-readsize` holds. Text passing under them while a
page scrolls is the ordinary trade for a floating control, as F3 found for the
phone, and is accepted. There is no rail to fold the Apex button into: the
owner took the rail away (November 2026), and the UI revamp kept Apex a floating
button beside the header capsule on inner screens. Nothing is left open here.

**D6 — Fewer themes, each kept correct.** Every palette multiplies the contrast
and floor checks. Once usage shows which are used, keep those (at least Auto, one
light, one dark and the high-contrast one) and retire or freeze the rest. The
owner's decision.
*Done:* Auto, Daylight, Midnight and Contrast, with Nocturne and Monitor rebuilt as whole palettes at the owner's request; the
contrast and ink sweeps read every one, and legacy selections migrate (#459, #560).
*Since (December 2026):* the shelf grew again at the owner's request, Foundry
among them: `src/core/themes.js` holds the list, and `verify-theme` and
`tests/verify-stats.js` hold its count. DESIGN-PLAN D2 to D4 hold the shelves,
the picker and Auto's pairs (#684, #685, #687).

*Decided and done (24 November 2026; the owner handed the choice to Claude):*
the floor is what is kept, Auto, Daylight, Midnight and Contrast, because the
app keeps no record of which themes are used and none was coming. Slate,
Parchment, Nocturne, Cath Lab and Monitor are retired: their palettes are gone
from `app/css/themes.css`, and a choice saved under one of their names is the
kept theme of its own lightness (Daylight or Midnight), on a cold load before
the app is there as well as after (`src/core/themes.js`, `OLD`;
`verify-themes-pure`, `verify-theme`). `verify-palette-pure` fails on a palette
the stylesheet styles and no theme uses. The contrast and ink sweeps read the
four themes, with Auto and Daylight on a device of each kind, where they read
the retired palettes before.

*Two brought back (December 2026; the owner asked):* Nocturne (violet on deep
indigo) and Monitor (phosphor teal-green), rebuilt rather than restored. Each is
a whole dark palette: an ink ladder whose text, muted and dim each clear 4.5:1
on the page, a card and the raised surface; an accent that reads as text; a
primary button with a dark label; and glass tinted by the accent. Monitor's fills
take a deeper teal than its text accent, so a white label on them reads. A choice
saved under either name is that theme again, before and after the app loads;
Slate, Parchment and Cath Lab stay retired. The contrast and ink sweeps read
both (`verify-contrast`, `verify-ink`), and `verify-ink` now reads `--dim` too,
since the Wiggers diagram writes its labels in it.

*Nine added (December 2026; the owner chose them from a preview of the real
screens):* Flexoki, Catppuccin (Latte and Mocha) and Nord (Snow and Night), each
light and dark, from palettes published under MIT; and three for reading at
night: Soft Dark (Material's dark grey, text at about 87%), Amber (sepia paper,
brown ink) and Ink (true black, dimmed warm text). Each is built as Nocturne and
Monitor are, and where the default right, wrong and warning inks fell under
4.5:1 on a palette's grounds, it carries its own: Mocha and Nord Night their
palettes' green, red and peach, lightened; Flexoki its olive green, kept 20° of
hue from its teal accent; Amber its light inks a step deeper. Mocha's fills take a
deeper blue than its text accent, as Monitor's do, after `verify-ink` read the
session's place on the Apex button at 3.82:1. `verify-ink` reads all nine, each
on a device of the other scheme; `verify-theme` holds the table, a swatch drawn
from each palette's own page and accent, and a background of its own for each.

*A live wallpaper behind Home (December 2026; the owner asked):* Dusk landscape
(its sky follows the device's clock), Aurora night and Fireflies, chosen in
Settings under Home heart, None by default (`src/ui/wallpaper.js`). The rule
above, that nothing moves under Home's glass, stands: while a scene is drawn,
Home's cards are solid and nothing on Home blurs what is behind it, so no word
sits on the scene and no glass is blurred again each frame. It draws at up to 30
frames a second, at a fraction of the screen's pixels, only while Home's own page
is on screen and the page is visible, and is a still frame while motion is paused
or Reduce Motion is on. `verify-homepager` holds each of those, for each scene in
a light and a dark theme. Each scene draws its costly parts once per size and
stamps them each frame: at four times slower a CPU, Aurora night had taken Home
from 28 frames a second to 18 and Fireflies to 15, and now neither changes it
(`verify-heroheart-pure` counts the gradients a frame). Not measured: its cost on
the iPad's battery (E5).

## 4. AI — Apex

The order these are worked in, and what each stage must show before the next opens, is [APEX-WORKFLOW.md](APEX-WORKFLOW.md).
Its gates 1 and 2 are A5 and the offline half of A3, 3 is A3 and A4. Gate 5 starts from
S9's readings and goes further: its comparison of learning is the owner's milestone, not part of S9.

**A1 — A provider seam, and a second provider.** The tool list is already written
in Anthropic's `input_schema` shape, and `src/core/vision.js` was written against
Anthropic's image blocks. After E1 step 2, define one internal turn format with a
Gemini adapter and a Claude adapter, both behind the Worker so no key reaches the
device. Route by task: the smallest tier for memory extraction, session summaries
and classifying a miss; the middle tier for ordinary tutoring; the Opus tier for
figure reading and multi-step reasoning. Handle every stop reason explicitly
(refusal, output limit; PR #333 covers the output limit on the Gemini side).
Model ids are discovered at Connect through the provider's models endpoint, never
shipped as guesses, which is already the app's rule for Gemini. *Opus.*

*A1 implementation:* Hosted Claude and Gemini share the Apex turn outcomes and
the Worker’s Access and spending controls. Connect discovers models. Claude
prefers Haiku for summaries and miss classification, Sonnet for ordinary
tutoring and Opus for figures, explicit multi-step requests and tool follow-ups.
Hosted Gemini Connect uses Flash Lite, the selected tutor and Pro for the
corresponding tasks when available. Existing Gemini connections keep their
saved model until reconnected. The standalone file supports personal Gemini
keys. The setup and secret names are in `docs/IPAD.md`. Provider exchanges
are tested with synthetic fixtures. Live hosted Claude validation is pending.
The Pages relay uses Workers-compatible manual redirects across both providers’
model discovery and generation routes. An upstream redirect returns a gateway
error, keeping provider credentials on the configured host. The production
Pages configuration checked on 30 November 2026 had Gemini configured and no
Claude secret. Hosted Claude needs an Anthropic secret and a deployment that
includes the provider adapter and relay fix.

*Thinking and refusals (December 2026):* the current Claude models think by
default (Opus 5.5 always does), so a reply can open with a thinking block. The
adapter threw on any block but text and tool calls, so hosted Claude would have
answered nothing on a current model. It now reads thinking and redacted
thinking blocks, never shows them, and sends them back unchanged, signature and
all, inside the same reply's tool exchange; a finished turn is saved as its
words, which drops every thinking block at once, as Anthropic's
preserved-thinking rules allow. A refusal is now named: its words, if any came
before it, are not kept as an answer, and the notice says Claude declined
(`verify-apexwire-pure`, `verify-apexloop-pure`). Still open: live validation,
which needs the Anthropic secret on the Pages project and a deployment with
this adapter.
*The owner's choice (December 2026):* Gemini alone for live work. Hosted
Claude's live validation is set aside, not passed; the adapter and its
fixture checks stay.

**A2 — Prompt caching.** The system instruction carries the prompt, the profile,
memory and retrieved notes. Order it so the stable part (prompt, profile, memory)
comes first and retrieval last, and both providers can cache the prefix. Claim a
saving only from the cached-token counts the responses report. *Opus.*

*Gemini:* #410 moved the profile and study signals before memory and
question context. Explain-only also puts its instructions before the
context, so retrieved notes end the system instruction in both modes.
Memory and notes keep the per-turn fence, which changes on each turn.
#400 reports cached-token counts from saved exchanges. The saved sample
omitted those counts, so provider savings remain unmeasured.

*Claude:* The [offline cache reporter](APEX.md#measure-prompt-cache-usage-offline)
reads saved runner reviews, Messages responses and streams, including separate
cache reads and writes. #496 added the cache breakpoint. Live measurements
are pending.

**A3 — Measure live answers.** Use the fixture rubric to review individual
claims in answers from a configured provider, with the owner's key and approval
for the spend. Record the model ID, date, answer and verdict per criterion.
Keep unmeasured criteria and evaluation results separate from suite counts.
*Fable* to design the judge and the adversarial cases (conflicting notes, late
exceptions, insufficient evidence). *Sonnet* to run the evaluations.

The offline preparer captures requests for Gemini and Claude. The synthetic
runner supports both providers with a request limit, and the offline scorer
records the provider and each claim's verdict. Scripted tool calls verify
that both adapters deliver every synthetic case's expected evidence to the
follow-up request. Live answer measurements are pending. See
[APEX.md](APEX.md) for the rubric and replay commands.
Without live provider credentials, the fixture runs can establish routing,
evidence delivery and scoring behavior. Real answers and cache counters
remain unmeasured.
*Next:* a run with Gemini alone (the owner's choice), once a Gemini key is in
the environment (a network secret for `generativelanguage.googleapis.com` in
the `x-goog-api-key` header, or `GEMINI_API_KEY`) and the owner has set a
request limit; the same answers carry A2's Gemini cache counters.

**A4 — Check citations in the app.** After a grounded answer, a small-model pass
compares each sentence that cites a note with the fenced excerpt and marks the
unsupported ones. Build it only if A3 shows unsupported claims are common. *Opus.*
This remains conditional while live claims are unmeasured.

**A5 — Retrieval before embeddings.** BM25 is the retriever, and
`docs/APEX.md`, "Local-first Apex" rules out embeddings for now. Use A3 to count retrieval
misses; consider a small on-device embedding model only if they matter, and only
within the shell budget. *Opus.*
Scripted searches recover the expected evidence for the fixture cases. The
frequency of retrieval misses on queries chosen by a live model remains
unmeasured.

**A6 — Batch work on the owner's own notes.** A contradiction audit across the
notes, and drafted own-bank items with citations into the folder
`scripts/build-bank.js` already reads (`docs/OWN-BANK.md`, "Drafted by Claude").
Use the provider's batch interface. Never on the licensed bank unless F9 settles
that it is allowed. The most capable tier is worth its price here: offline, low
volume, quality-critical. *Opus* to build.
*Built:* `scripts/notes-batch.js` (`docs/OWN-BANK.md`, "Drafted in a batch").
- **The notes:** the owner's reference notes, or any folder of their
  Markdown.
- **The audit's goal:** passages that cannot both be true (opposite
  statements, different thresholds, a rule with and without its conditions,
  one term for two things).
- **The requests:** one Message Batch to Claude Opus, audit and drafting
  together. Each request carries the whole library as one cached system
  prefix, and answers come back as JSON in a schema.
- **What is kept:** a contradiction only as far as both its quotes are found
  word for word in your notes. A question only if it cites a section of
  them, and it is written as an unsigned study file that `build-bank.js`
  reads.
- **What is never sent:** anything naming the licensed bank, its payload, an
  image or a study file is refused before anything is sent.
- **The check:** `tests/verify-notesbatch-pure.js` holds all of this against
  a stand-in for the API.

Not yet measured: a live run on the real notes, which needs the owner's key.

## 5. SI — the study engine

Read here as study intelligence: scheduling, calibration and planning.

**S1 — Every answer counts.** Only review-session ratings update FSRS; a quiz
answer leaves the card as it was (the comment above `fsrsPreview` in
`app/systole.html`). A retrieval in a quiz is still a retrieval. Map each answer
to a default rating — wrong is Again; right with Guess or Unsure is Hard; right
with Fairly sure is Good; right with Certain and faster than the fellow's median
is Easy — offered preselected and overridable, or applied silently to a first
exposure only. The testing effect is the reason; grading by confidence is what
keeps a lucky guess from being scheduled as known. Checks: a pure suite over the
mapping; a browser check that a quiz answer creates a card. *Opus* (it changes
the scheduler's contract and the oracle's scope).
*Done, as the owner chose (first answer only):* a quiz's first answer to a
question with no card makes its card (wrong: Again; right and Guess or Unsure:
Hard; otherwise Good; never Easy). A card that exists is still moved by the
review queue alone, and the mock exam and its review schedule nothing.
`FSRS.firstRating` (verify-fsrs), the app (verify-stage0, verify-stage2).

**S2 — Schedule toward the exam.** With an exam date set: no card whose recall
would fall under 95% by the exam is scheduled past it; target retention rises as
the date nears, which needs the general interval formula, because `fsrs.js`
equates interval with stability only at 90%; and the final fortnight orders by
lowest retrievability weighted by chapter. Bump `SCHEDULER_VERSION`, and compare
with ts-fsrs at the same requested retention in the oracle suite. *Opus*, with
*Fable* reviewing the mathematics.
*Done:* exam-aware ranking and the interval mathematics shipped and were reviewed (#413, #441).

The S2 policy keeps 90% retention until 60 days out, then raises it
linearly to 95% on the eve. A card whose own schedule ends past the exam is
brought to the eve only if its recall on exam day would fall under 95%; one
whose recall holds keeps its day. A card rated on the eve whose recall would
still fall short comes due on exam day. From exam day onward, a new rating starts
an ordinary interval. Bring existing cards into the pre-exam queue without
rewriting their saved dates when the fellow changes or clears the exam date.
Quiz, review and Practice Lab ratings use the same deadline.
In the last 14 days rank due bank cards by estimated chance of forgetting times
chapter share, with equal shares until a matching owner blueprint is supplied.

*Reviewed.* The interval formula, the retention ramp and the final fortnight's
ranking match FSRS-5 and ts-fsrs (verify-oracle, verify-fsrs). The review found
that bringing every card to the eve put the whole deck in the eve's queue, again
on exam day, and again the day after from the saved dates. The owner chose to
bring forward only the cards that need it (`FSRS.needsDeadline`,
`SCHEDULER_VERSION` 4). verify-fsrs studies a deck to the exam: the eve holds
less than half of it, exam day and the day after under a tenth each, and every
card meets the exam reviewed on the eve or still at 95%.

**S3 — Weights fitted to the fellow.** `fsrs.js` runs FSRS-5's population weights
and is already built for a change (`SCHEDULER_VERSION`, the parameter
fingerprint). Once the log is large enough for the FSRS optimizer's guidance, fit
personal weights offline from an exported log with the reference optimizer (FSRS-6
also fits the decay), ship them as data, and switch only if held-out log-loss and
calibration improve. *Fable* for the fitting and validation design; *Opus* to
implement.

**S4 — Spread the load.** Without fuzz, cards learned together come due together.
Add a small fuzz seeded by card id and review count, so the same inputs still give
the same day and tests stay deterministic. *Sonnet.*
*Done:* a named card's interval of 2.5 days or more moves within the range
upstream FSRS-5 draws from (ts-fsrs's own ranges, recorded in a fixture), by a
hash of its id, review count and lapse count; Again is not moved, and an
unnamed card is not either, which is what the oracle compares. Forty cards
learned on one day and answered Good twice came due on one day; named, over 22.
The rating, its preview and the first-answer card all pass the question's id,
and the Practice Lab's drill items pass theirs.

**S5 — Calibration as a skill.** `src/core/calib.js` measures it; make it
trainable: a queue of answers marked Certain and wrong, and a Brier-score trend on
Brain once the bands have enough answers. *Sonnet.*
*Done, on Progress rather than Brain:* the standing rule in section 6 keeps new
elements off Home, and Progress already holds the calibration panel. A question
answered Certain and wrong joins a queue (`Calib.certainWrong`) and leaves it the
next time it is answered right; the panel's button practises the queue as a quiz
of its own (`startQuiz(null,'certain')`). A Brier score a week
(`Calib.brierTrend`), over answers rated with a band, each band read as a stated
chance (Guess 0.25, Unsure 0.5, Fairly sure 0.75, Certain 0.95, in `BANDS`), is
drawn once two weeks each have `MIN_SAMPLES` rated answers. verify-calib-pure,
verify-statsscreen-pure, verify-results-pure, verify-calibrate.

**S6 — Interleave the look-alikes.** Topic runs are blocked practice, which helps
first understanding; telling similar diagnoses apart improves with interleaving.
Build "confusable pair" sets from Apex's `gap` memories (constriction against
restriction, for example), and interleave chapters in review and mocks. *Opus.*
*Done:* `src/core/confusable.js` reads each `gap` memory as the two things it
names ("X as Y", "X vs Y", "X with Y", "between X and Y" …) and finds the
bank's questions that hold every word of a side. A review session, and Home's
review of every card due, deal a question on the other side straight after one
on a side when the deck holds none of it (at most `PAIR_MAX`, a card already met
first), keep every due card, and take chapters in turn; so does the mock block.
A gap that names no two things is left out, not guessed at. Apex's `remember`
tool now asks for a gap written as the two things. verify-confusable-pure.

**S7 — Readiness with its uncertainty.** `studyplan.readiness` gives a verdict
from point estimates. Use per-chapter beta-binomial posteriors weighted by the
exam blueprint, and show an interval rather than one number. The owner supplies
the official blueprint weights; do not estimate them. *Fable* for the model;
*Sonnet* for the screen.
*Done, all but the weights:* `StudyPlan.readiness` gives each chapter a Beta
posterior (a prior worth `PRIOR_N` answers centred on the fellow's own pooled
accuracy, updated by the chapter's right and wrong) and its middle 80%. With a
blueprint it gives the exam score as the Beta matching the weighted sum's mean
and variance, chapters taken as independent (checked against sums drawn
at random in verify-plan-pure). The readiness line names the weakest chapters as
intervals, over first tries since S12. `src/core/blueprint.js` ships empty: the
line says a likely exam score waits for the blueprint, and a table naming a
chapter the bank lacks is refused by name. Still the owner's: the weights, mapped onto the bank's
chapter names, and their source.
*The exam, and why the weights wait (December 2026):* the owner sits CPSP's
FCPS-II Cardiology. CPSP publishes the written exam's format (a short-answer
paper and a paper of single-best MCQs) and a syllabus without weights, but no
table of specifications. The owner chose to leave `src/core/blueprint.js` empty
rather than enter estimated weights: the per-chapter intervals stand alone, and
the exam-wide score waits for a CPSP table, if CPSP or a supervisor shares one.

**S8 — One physiology engine.** `src/core/physio.js` draws the resting cycle as
curves whose crossings are measured, and solves the PV loop from the elastances
for its presets; the Wiggers traces do not follow the presets. A lumped-parameter
circulation (time-varying elastance chambers, valves with forward and regurgitant
paths, an arterial Windkessel, pericardial constraint and ventricular
interdependence) would let one parameter set drive the Wiggers diagram, the PV
loop, heart sounds, Doppler and the 3D heart for aortic and mitral stenosis and
regurgitation, HFrEF, HFpEF, and tamponade against constriction with respiratory
variation. Validate each lesion against textbook haemodynamics with tolerance
tables, and keep the rule that valve events are curve crossings. *Fable* (very
high effort) for the model and its validation; *Opus* to wire the views.
*Started, the engine:* `src/core/circulation.js` is the closed circulation
above, with no view wired to it yet. It has four elastance chambers, Bernoulli
valves with forward and regurgitant orifices and no inertance, so a valve moves
only where two pressures cross. Its beds are three-element Windkessels, and a
pericardium holds the chambers and any fluid. Breathing reaches the chambers
only through a pericardium that passes it on. Each lesion is a change from
normal, run to a steady state and held by `Circulation.VALIDATION` to its
textbook ranges (verify-circulation-pure). At this stage the engine lacked constriction's
breathing signs (the mitral E wave falls a few percent where the textbook has a
quarter or more). The deep-breath model below closes this gap.
*The Wiggers view, wired:* `Circulation.cycle(preset)` gives one steady beat
with the chest held still, its valve events measured where the pressures cross
and its phases between them. The Wiggers view offers each lesion as a chip and
draws its beat, with axes sized to it; Normal stays physio.js's drawn cycle
(verify-physio, verify-rhythmlab-pure). *The PV loop, wired:* each beat
carries its loop, its corners where the physiologist puts them (end-diastole at
the R wave, end-systole at peak elastance) and on its own ESPVR and EDPVR; the
PV view draws a lesion's loop over the normal one, and offers the interventions
on Normal alone. *Flow, wired:* a lesion's valve flows, below the line where a
leak runs back (AR in diastole, MR in systole), and its coronary flow by
physio.js's own rule, so AR and AS starve the left coronary as the textbook
says. *The right heart, wired:* a lesion's RA, RV and PA on axes that fit, the
JVP's waves found on its own trace, and S2's split off the crossings: reversed
in severe AS, wide in MR. S1's split is left unsaid for a lesion: with no
inertia the mitral valve shuts at the end of the atrial kick in a stiff
ventricle. *Heart sounds, wired:* the Practice Lab places AS, AR, MS and MR's
sounds and murmurs on the engine's valve events (`HeartSounds.eventsFor`), so
AS is heard with P2 before A2 and its murmur running to its own late A2; the
other lesions keep physio.js's events, and the heart map still draws physio's
spans (it only names each lesion systolic or diastolic, and on the engine's
events every one is named the same). *Coronary, wired:* a lesion's coronary
glow and traces, on a scale that holds the normal heart's peak, so AR's starved
left bed reads dimmer. Curves and Conduction take no lesion.
*The constriction gap, measured:* the mitral E wave's inspiratory fall reaches
a quarter only with a pulmonary-vein-to-LA resistance of about 0.12 mmHg·s/mL
and a venous compliance of 40 to 60 mL/mmHg (with the stressed volume they hold
added back). That resistance drops 11 mmHg between the veins and the LA at a
normal output, where the real gradient is one or two, and the normal LA mean
falls to about zero and tamponade loses its pulsus. Within this structure the
gap cannot be closed by its numbers. Two mechanisms were then tried on every
preset and VALIDATION row. Inspiratory pooling in the lungs (their vessels'
compliance rising with inspiration) raises constriction's E-wave fall to 20%,
but the normal heart's to 12%, past its textbook ceiling of about 10%, so it
does not tell the two apart. A slower pulmonary venous refill (compliance 40 to
80 mL/mmHg, normal resistance, the volume added back) separates them cleanly
(constriction 11 to 15%, normal under 1%), but falls short of a quarter and
moves MS, HFpEF and tamponade out of their rows. An abdominal push on venous
return raised the normal RA on inspiration, which is wrong.
*The septum, tried (December 2026), and not adopted.*
- **What was tried:** the septum as a wall of its own. Its volume was solved at
  every step so that its pressure equals the LV free wall's less the RV's
  (after Smith, Chase et al., 2004). The septum was stiff in systole, and its
  diastolic stiffness was swept from stiff to soft, on every preset.
- **What it does right:** stiff, it reproduces today's engine. Softer, it moves
  toward the LV on inspiration, and the two ventricles fill reciprocally, as the
  textbook draws.
- **What it does not do:**
  - Constriction's E-wave fall did not grow. It shrank as the septum softened,
    from about 5% to about 4%. The gradient from the pulmonary veins to the LA
    barely moves over a breath, because the veins refill, and a septum cannot
    change that.
  - There is no discordance: on inspiration the RV's systolic pressure falls in
    constriction, as the LV's does, where the textbook has it rising. The right
    heart gains only a few millilitres, since no extra venous return reaches an
    RA the rigid sac shields.
  - The softer septa moved HFpEF and HFref out of their filling-pressure rows.
- **What the experiment left open:** how inspiration drives right-heart filling
  from outside the sac.
*The 3D heart, wired (the owner asked for it on Home, 2026-11-19):*
`Circulation.heartSpec(preset)` reads a lesion off the engine's beat against
the normal one (each chamber's size, how deeply the ventricles squeeze, how far
each valve opens or fails to shut), and `Heart3D.setLesion` shows it: chamber
sizes in the beat's shader, the squeeze and the valves on each moment of the
cycle. The Home heart's menu offers the lesions. *Remodelling:* the chronic
presets now carry what they do over years: AS's concentric hypertrophy (a
stronger, somewhat stiffer LV, and a wall 1.35 times as thick, which the 3D
heart draws), MS's dilated atrium (LA 1.6 times the normal volume), HFpEF's
hypertensive LV; every VALIDATION row still holds. MR comes twice, as acute
(a stiff, small LA and its tall v wave) and as chronic (`mrchronic`: the same
leak into a large, compliant LA, a small v wave, a wedge near normal, and a
dilated LV keeping forward output up); a check holds the two apart.
*Timing (before Normal can come from the engine):* the ventricles' half-cosine
activation gave isovolumic phases about twice the textbook's and a short
ejection. They now carry the double-Hill elastance curve (Stergiopulos,
Meister and Westerhof, 1996), and three VALIDATION rows hold the normal heart's
isovolumic contraction, ejection and isovolumic relaxation to the textbook's
ranges; the old curve fails all three. The RV's curve lasts a little longer,
standing in for the pulmonary hangout the engine has no inertance to make, so
S2 splits as it should. Three lesions were refitted, not their checks: AS's
hypertrophied LV contracts later and longer and relaxes slowly (so its loop
still sits high and its S2 still reverses); AR's dilated LV is more compliant
and its leak wider (so its coronaries still starve); MS's valve and blood
volume moved so the spared LV is not left empty.
*Valves with mass (the owner chose the notch before Normal, 2026-11-20):* drawn
from the engine, the normal Wiggers diagram had no incisura, which physio.js
draws by hand. Each valve now has leaflets that open on a forward gradient and
shut on a reversed one, and the blood through it has mass (after Mynard,
Davidson, Penny and Smolich, 2012, with a closing rate that reaches shut in a
finite time). The blood runs on against the gradient (the hangout), a valve
lets a little back as it shuts, and that backflow against the aortic root's
impedance is the incisura, which a VALIDATION row now holds; it is absent in
AS and AR, as the textbook has it. Valve events are where leaflets open and
seal, no longer where two pressures cross, and the checks that assumed
massless valves were re-derived, each with its injected defect. The AV
valves' blood columns are short, or the atrial kick's flow runs on and shuts
the tricuspid before systole; a check holds M1 before T1. AR and MS were
refitted again. A beat costs about half as much again to compute.
*Normal from the engine:* the cycle panel's Normal is now the engine's normal
beat in the Wiggers, PV, Flow, Right heart and Coronary views, so a lesion is
drawn against the same heart it is measured against: the PV loop's dashed loop
and the coronary glow's scale are the engine's normal. The PV loop's
interventions are engine runs too (`Circulation.INTERVENTIONS`: a fluid load,
the systemic resistance raised, Ees raised, and the two failures as their
lesions), each held to what the textbook says it does; the resting loop's note
gives the engine's own Ees, Ea and EDV. physio.js still draws until the
engine has loaded (the split build), and draws the Starling, Guyton and
conduction views, and ambient mode's loop.
*The normal EDPVR, as compliant as the textbook's (December 2026):*
- **What was wrong:** the normal LV's passive curve was steep, about 51 mmHg
  at 170 mL, so a fluid load widened the loop by half as much as physio.js
  draws.
- **What it is now:** about 11 mmHg at 130 mL and 26 at 170 (`p0` 2.2, `λ`
  0.019).
- **What a fluid load now does:** the preload intervention, its stressed
  volume raised to fill the LV to an end-diastolic pressure near 18, adds
  about 26 mL of filling and 14 mL of stroke.
- **What did not have to be refitted:** the lesions that remodel the LV (AS,
  AR, chronic MR, HFrEF) keep the curve they were fitted on, set in their
  presets. HFpEF already set its own. Every VALIDATION row holds unchanged.
- **What holds it:** verify-circulation-pure holds the curve to the
  textbook's, and asks the preload intervention for the 10 mL of stroke that
  physio.js's suite asks of its drawn loop.

*Deep respiration, fitted and checked (December 2026).* The normal deep-breath
control, tamponade and constriction now use the same pressure swing. Diaphragm
descent compresses the systemic venous reservoir outside the sac. Lung inflation
raises resistance across the pulmonary bed and slows pulmonary venous refill.
Both act through pressure and flow in the closed loop. Constriction also uses
a stiffer sac and pulmonary arterial bed and a more compliant left atrium.

- The mitral E peak falls by at least a quarter in constriction and by less
  than a tenth in the matched control. On inspiration LV systolic pressure
  falls, RV systolic pressure rises and mean RA pressure fails to fall.
- `verify-circulation-pure` removes the abdominal push, the inflation load and
  the sac's shielding in separate runs. It checks venous return, the opposite
  pressure changes and the E wave alongside the original catheter ranges.
- These are fitted teaching presets. The respiratory signs apply to the
  simulated deep breaths. The single-beat Home and Labs views still hold
  breathing at rest and cannot show a comparison across breaths.

The split build lifts
src/ui/wiggers.js too (it was the shell's last kilobyte): the shell is at 278 KB
of 288.

**S9 — Study the study.** Three readings from data already logged: sessions per
week, reviews done against reviews due, and the Certain-and-wrong rate. Read them
after two weeks of real use, and let them choose the next feature. *Sonnet.*

Run `node scripts/study-activity.js "<backup.json>"` on your own computer
to read the last two complete Monday-to-Sunday weeks in that computer's local
time zone. An optional `YYYY-MM-DD` argument sets the date from which the report
looks back. If the backup is encrypted, run the command in a terminal and enter
its passphrase at the hidden prompt. The command decrypts in memory and prints
aggregate counts only. The rating total sums the
days with a recorded count and shows how many days supplied one. The
Certain-and-wrong rate uses Progress's calibration rule, including its minimum
sample size. The session count includes completed quiz and review decks and
submitted mock blocks with at least one answer. Each counts on its completion
day, including a resumed deck. A week without recorded completions reports
`null`; earlier backups cannot reconstruct them. Exiting a deck early,
rereading a mock, and standalone Lab activity do not count.

For reviews due, the app captures the active bank's queue on the first Study
visit or review rating of each local day. A rating counts toward
`dueReviewsDone` once per card in that snapshot, including an Again rating.
New cards and repeat ratings still contribute to the separate `reviewsDone`
total. The report adds snapshots across banks and shows how many days it
observed. An observed empty queue counts as zero. Days without a snapshot
supply no due total, so a week without snapshots reports `null`. The
`dueReviewCompletionRate` divides the week's observed completions by its
observed due total and ranges from zero to one. A zero or missing due total
leaves the rate `null`.

The report suggests at most one local experiment in `nextFocus`. Compare
weeks only when each has seven observed queue days and a positive due total.
If completion fell, `review-completion` means trying a regular review slot
before starting new questions. Otherwise, if both weeks meet the existing
Certain sample minimum and the Certain-and-wrong rate rose,
`confidence-calibration` means checking the reasoning behind high-confidence
misses. A missing comparison or no decline gives `null`. Recheck the same
metric after two more complete weeks. This is a descriptive prompt for one
experiment, without a claim of statistical significance or clinical benefit.
Keep the backup and the report on the device.

**S10 — A miss comes back, and stays until it graduates.** Brought from
Memorizer's study protocol (drfahadkhan477-lab/Memorizer, `session.js` and
`skill.js`) and fitted to the question screen, in `src/core/weaklist.js`:
- **In the deck.** A first-try miss in a practice deck is dealt once more at
  its end. Only the first answer counts: the retry is not scored, logged or
  carded. Reviews, mock blocks and a mock's review never retry, nor does a
  miss on a deck's last question, which would follow itself with its answer
  still on screen (a question opened alone from search or Apex is such a
  deck). `Resume.restore` now takes a deck holding a question twice.
- **On the missed list.** A question leaves `S.missed` only after right
  answers on two different days with no miss between (`S.missedRight`, saved,
  restored and checked by `progressdata.js`). It used to leave at the first
  right answer. `DATA_SCHEMA_VERSION` stays 1, as it did when `resume` was
  added: an older copy carries the map through unread, and a day noted for a
  question it took off the list is dropped on the next load.
- **A suggested reason.** A miss marked Guess is suggested *Guessed*; a miss
  missed again on its retry, *Didn't know it*. The row carries `wa: 1`, the
  chip row says it is a suggestion, Apex says so too, and a reason the reader
  chooses or clears (`wa: 0`) is never replaced. Memorizer's "confused it with
  the option picked" is not read: in a single-best-answer bank every miss is
  a wrong option picked.

Not yet measured: whether the retry and the two-day rule help on real use.
Read S9's numbers again after two weeks with it.

**S11 — Home tells the truth about today, and starts it.** Two parts, in one PR
and two commits, so the second can be taken back without the first.

*An answer on Home is the question's answer (December 2026).* The question of the
day was a taste: not logged and not scheduled. Reproduced on the synthetic bank:
a question missed on Home left no record; "Read the explanation" showed the
question again, unanswered; and the only way to the commentary was to choose the
option the card had just given away, which was logged as a right first answer
and scheduled as one. It broke S10's own rule, that only the first answer
counts. Now:
- The answer is recorded where it is given, once, as an answer in a deck picked
  by hand is (`DailyQ.choose` through `recordAnswer` and `seedFirstCard`), with
  no confidence and no time: the card asks neither, and what the page would fill
  in is the last quiz question's.
- The question opens from the card as it was answered, its explanation showing.
  Before an answer the card has no "Open question": it holds the whole question,
  and a second place to answer it is a second answer.
- Each option carries its question. Home left open overnight still showed
  yesterday's question while the page had moved on to today's, and an option
  tapped on the one was kept as the answer to the other, which the reader had
  never seen.
- Home left open overnight also said last night's count of what is due. A screen
  now carries the day it was drawn for (`#app`'s `data-day`) and is drawn again
  when it is seen on another (`Shared.newDay`), never over a question or a field
  in use.

Answers already given on Home before this left no record and cannot be
recovered; right answers they led to may stand in the log as first answers.
`tests/verify-homestart.js` walks it in the app.

*Home starts the next thing (December 2026; kept by the owner, 22 December).* A
start control had left Home twice. The session strip went in November 2026, its
counts to be "the hero's line and the Brain page's" (#393); the hero's "Review
due" / "Continue studying" button went on 6 December, a day old (#599). The
hero's line has gone since, and on 21 December the owner confirmed what success
is: opening the app leads straight to questions or due reviews (`PRODUCT.md`).
A returning reader was left with what is due in small grey words inside the
Brain door, and with a half-finished chapter and an open mock block named on no
screen they would see. So one button came in, under the greeting, and one went
("Open question", above): the standing rule below holds by trading, not adding.
- The rule is `src/core/nextstep.js`: what was left within a shift, then what is
  due, then what was left before that, then ten minutes of the plan. One step at
  a time, so there is nothing to choose. It starts only what the app already
  starts elsewhere, by the same actions.
- A long backlog is a session of it, and the button says of how many. Simulated
  with the app's own scheduler at the real bank's size, a week away turns about
  twenty reviews a day into about a hundred, some two hours in one session,
  while FSRS still expects about nine in ten of everything studied to be
  recalled. The order was tested too: most forgotten first, shuffled and least
  forgotten first differ by a point or two of recall in the first week and not
  at all by the second, so what matters is the session's size. The planner's
  order is kept. `reviewqueue.js`'s rule 1 stands: the rest stay due, and
  Brain's and Study's Review deal every one.
- It stands above the rhythm's name, which changes with the rhythm and can take
  two lines: under it, the button moved beneath the finger every few seconds.
- With no pearl (a bank with no notes, as every bank imported in the public app)
  a phone stacked the question and the introduction above the hero, and the step
  was a screen and a half down; there the hero now comes first.

Not measured: whether study starts sooner in real use. Compare S9's
`dueReviewCompletionRate` for the two complete weeks after it is in use with the
two before, and take the result to the owner: taking the button out is their
word, as keeping it was. The code and its tests revert without a conflict; this
entry is then edited by hand, to say that it went.

**S12 — Readiness counts only first tries (December 2026).** `StudyPlan.readiness`,
`weakChapters` and `examScore` read `chStats`, which is every graded answer, so a
question right for the fourth time counted as much as one never seen, and each
repeat narrowed the interval. Every question on the exam is a never-seen one. They
are now given each question's first try, by chapter (`Calib.firstTries`), and so is
everything else that calls a chapter weak or says how it went: the plan, the tiles
on Study, Apex's view of the fellow, and the pearls Home aims.
- *Accepted on the test this entry set.* Over invented learners whose chance on a
  new question is known and does not change, studying the real bank's number of
  questions through the app's own scheduler and log, the 80% interval holds that
  chance about eight times in ten, from the second week to the fourth month. Over
  every answer it held it about one time in eight after a month and almost never
  after two. verify-plan-pure keeps a shorter run of the same test, and shows the
  old way failing it.
- *Nothing new is stored.* A row of the log keeps the card its question had, so the
  first try is the oldest answer since the question last had none. A reset clears
  the cards and leaves the log, and is respected. A question first answered before
  the log began (16 August 2026), or whose first row the log has dropped, is left
  out rather than guessed at; a chapter with none known says how all its answers
  went, and that it is all of them. verify-calib-pure holds it over random histories
  with the truth kept beside them.
- *What it cannot say.* A learner who gets better reads low, because a chapter all
  seen has no new first tries to say so: simulated, one who gains fifteen points in
  four months reads about nine low at the end. That errs the safe way, and the words
  say "at first try", not "now"; an exam-wide score (S7) would have to say it too.
  Taking only the newest thirty first tries of a chapter was tried: it costs little
  when nothing changes and wins back about two points of the nine. Do it if the
  owner's own log shows their first tries rising.
- Right first answers that Home led to before S11 stand in the log as first tries,
  and cannot be told apart.

## 6. Phases

- **Phase 0, this week.** Study: three real sessions, notes per the discovery doc.
  Fix F1, F3, F6 and F7. Decide F9.
- **Phase 1, the following weeks.** F2, F4, F5, F8; S1 and S4; D2; A2.
- **Phase 2.** E1 steps 1 and 2; A1 and A3; S2; D1 and D3.
- **Phase 3, chosen by what Phases 0 to 2 show.** S3, S7, S8, E2, E6, D6, A4 to A6.

One standing rule until S9 has data: no new screen and no new element on Home.
(The owner lifted it for the Home heart's lesion chooser, S8, 2026-11-19. S11
traded one control on Home for another, and the owner kept it, 2026-12-22.)

## 7. Which model and effort for which work

### How to switch

Start a fresh session for each item (`AGENTS.md`: one session per task), set the
model and effort before the first message, then give the item's id and its
acceptance line ("Do S1 from docs/ROADMAP-NOTES.md").

| Where | Model | Effort |
| --- | --- | --- |
| Terminal CLI | `/model fable` (or `opus`, `sonnet`, `haiku`); or start with `claude --model fable` | `/effort high` (levels `low`, `medium`, `high`, `xhigh`, `max`); or start with `--effort high` |
| Model picker (`/model` with no argument) | arrows to choose, `Enter` saves it as your default, `s` keeps it to this session | left and right arrows move the effort slider |
| Cloud session (claude.ai/code, the Claude app) | `/model fable`: the cloud session takes the name as an argument rather than opening the picker | `/effort high` typed the same way; if the session will not take it, run that item from the terminal CLI |
| One turn only | | put `ultrathink` in the message |

Defaults to know: Fable, Opus, Sonnet and Haiku all start at `medium` effort.
`/effort status` shows the level in force; a change applies from your next
message. Use `s` in the picker (session only) when you try a tier for one task,
so your default does not move.

What the levels are for, in this repository:

- `low`: tidying comments and docs, lookups, reading a CI log for its FAIL lines.
- `medium`: a change with a clear specification and a suite that already covers it.
- `high`: a bug fix or check where the "see it fail" evidence matters, anything
  that touches WebKit, the scheduler, storage, the Worker or the build. The
  default for this repository's real work.
- `xhigh`: long work across many files where a mistake is silent, and
  modelling (E1's map, S3, S8).
- `max`: only to probe the hardest problem once, unattended; the returns
  diminish and it can overthink. Not a default for anything here.

On Fable: give it the whole specification at the start and leave out the
"remember to verify" reminders; it checks its own work, and the reminders cost
tokens without adding care. Keep AGENTS.md's evidence rules in force all the
same: they are the project's, not a reminder.

### Every open item

| Item | Model | Effort | Note |
| --- | --- | --- | --- |
| F8 | (you) | | Verify the active D1 binding, choose guest allowances and set `APEX_OWNER_EMAIL` to enable role quotas (`docs/IPAD.md`) |
| E5 | `sonnet` | `medium` | Needs your iPad battery readings; they also decide H4's default |
| E6 design | `fable` | `xhigh` | Only if you study on two devices |
| E6 build | `opus` | `high` | |
| A1 | `opus` | `high` | Gemini alone for live work, by your choice; Claude stays behind the seam |
| A2 | `opus` | `medium` | Claim savings only from reported cached tokens |
| A3 design | `fable` | `high` | The judge and the adversarial cases |
| A3 runs | `sonnet` | `medium` | Spends your API credit; approve the budget first |
| A4, A5 | `opus` | `high` | Only after A3 shows the need |
| A6 | `opus` | `high` | Your own notes only |
| S3 | `fable` | `xhigh` | After S9 has data; an `opus` `high` session implements |
| S7 exam-wide score | `fable` | `high` | Needs a CPSP table of specifications |
| S8 | `fable` | `xhigh` | Validation tables per lesion; an `opus` `high` session wires the views |
| S9 | `sonnet` | `medium` | Real study data chooses the next feature |
| B5 iPad session | (you) | | DESIGN-PLAN B5, on a real iPad |
| P4 public host | (you) | | Pages project without Access or secrets, first deploy |
| P5, P6 Android and Play | (you) | | Package id, signing key, Play signing SHA-256, developer account, listing |
| P7 public size | Done | | Report only, by owner choice. See `verify-publicbudget-pure`. |
| R1 | `opus` | `high` | Green source SHA, private gate, deploy, live check; #374 was closed as stale on 14 December, so the new run is the record |
| A whole-repository review like this one | `fable` | `high` | Once a quarter |
| Watching a PR, reading CI | `sonnet` | `low` | `haiku` `low` to read one log |
