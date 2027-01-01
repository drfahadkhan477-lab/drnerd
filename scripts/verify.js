#!/usr/bin/env node
/*
 * Run every behavioural suite against a build.
 *
 *   node scripts/verify.js [build/systole.html] [options]
 *
 *   --only <a,b>   run just these suites (names as in tests/verify-<name>.js)
 *   --skip <a,b>   run everything except these
 *   --bail         stop at the first failing suite
 *   --suite-timeout N  stop any one suite after N minutes (0 = never);
 *                  default 3x its recorded time, at least 20 minutes
 *   --pwa          also build, serve and test the Stage 1 split build
 *   --jobs N       run N suites at once (default 1; `auto` = cores-1, capped
 *                  at 4). The suites that measure wall-clock time or WebGL
 *                  contexts always run alone — see SERIAL below.
 *                  SYSTOLE_JOBS in the environment sets this machine's default.
 *   --engine <e>   chromium (default), webkit or firefox
 *   --tag <a,b>    run only suites with these tags: pure, browser, build, serial,
 *                  laptop (the suites no CI job runs: the quick run with your export)
 *                  (read from each suite's code — tests/_targets.js tagsOf)
 *   --report-json <file>  also write the results as JSON: suite, tags, status,
 *                  counts and time. No output text, so nothing licensed.
 *   --list         print the suites, their tags and what each covers, then exit
 *   --reuse        do not measure a browser suite again when everything its
 *                  last pass read is byte-identical (scripts/suite-cache.js,
 *                  as `npm test` does). Printed REUSED, never as a pass; a run
 *                  that reused anything writes no counts. Off by default: a
 *                  private run is a measurement unless you ask otherwise.
 *
 * WHY THIS EXISTS. There are 260 suites and roughly 14087 checks, and they
 * were only ever runnable by remembering both the file name and that Playwright
 * lives in the global node_modules. One command now runs the lot and prints a
 * table, so "is the build good?" has an answer rather than a procedure.
 *
 * They run one at a time on purpose. Most of them drive a real WebGL context —
 * the heart is a live renderer, not a fixture — and several measure timing or
 * animation. Running them concurrently would have them competing for the GPU
 * and for CPU time, and the failures that produced would be about the harness
 * rather than the app, which is the least useful kind of red.
 *
 * verify-pwa needs more than a file path — it tests the Stage 1 split build over
 * HTTP, so it has to be built, served and torn down. `--pwa` does all three.
 *
 * It is worth the trouble, and this review proved why: the split shell had
 * silently grown from 566 KB to 1.7 MB because a megabyte of base64 heart scan
 * was being inlined into it. verify-pwa holds the shell to a size budget (it
 * says which, and why it is counted gzipped) and would have caught it the day
 * it happened — but nothing ran it, so nobody knew. A check that exists and is
 * never run is not a check.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync, execSync } = require('child_process');
const { childEnv } = require('./gitenv.js');   // a suite never inherits where git looks for a repository

const ROOT = path.join(__dirname, '..');

/* Every suite, with the claim it exists to defend. Order is roughly the order
   the features were built, so a regression reads as a story. */
const SUITES = [
  ['stage0',       'the single-file build is stable and works offline'],
  ['keys',         'the answer keys agree with the commentary that explains them'],
  ['apex',         'the tutor, its tools, and the 3D heart it sits beside'],
  ['stage2',       'FSRS-5 scheduling replaces SM-2'],
  ['stage3',       'Apex can read figures and remembers who it teaches'],
  ['polish',       'Pencil feel, the hero heart, the rhythm library'],
  ['splash',       'the pre-paint loading screen, on a throttled CPU'],
  ['braunwald',    'grounded mode answers only from your references'],
  /* The app's words for its bank come from the bank's label: run as a bank
     that is not ACCSAP's, through the code-only deploy's hand-off, it names
     that bank and claims no peer statistics it does not have. */
  ['bankname',     'the app calls the bank what the bank calls itself, and claims nothing a bank without ACCSAP\'s data cannot back'],
  ['leads',        'the 12-lead morphology falls out of one dipole'],
  ['physio',       'the cardiac cycle is computed, not drawn, and keeps its own clock'],
  ['loops',        'no animation loop outlives the screen it was started for, so after every screen has been visited and left a quiz runs the one loop that runs everywhere'],
  ['frames',       'no canvas draws what nobody can see: nothing outside an animation frame behind a hidden page, the home screen\'s canvases stopped when it is hidden, and no canvas drawn off screen once a move has settled'],
  ['theme',        '16 palettes, two axes, unthemed semantics, and the four retired still resolve'],
  ['home',         'the welcome bar, the progress bar, three layouts, and the home screen\'s buttons, the brain\'s keys, and the pager\'s and the pearl\'s scrolls reach what they say'],
  ['splash-heart', 'the photographed heart paints before the app parses'],
  ['crisp',        'every canvas backs itself at high device-pixel density'],
  ['type',         'one modular type scale and one spacing scale, still held'],
  ['references',   'the worked reference notes obey the guide, and are retrievable'],
  ['gemini',       'a free provider with real vision, wired to its own wire shape'],
  ['memory',       'Apex still knows you next time, and you can see what it kept'],
  ['assets',       'an imported chapter brings its figures, and keeps them'],
  ['chatfigs',     'the figure Apex is reasoning from is one you can see'],
  ['pearl',        'the home screen opens with something worth knowing'],
  ['glassbudget',  'no screen has more blurred surfaces than before the revamp, and nothing animates, roots or moves beneath one'],
  ['worker',       'the Gemini key lives on the edge, and the site still serves'],
  ['fsrs',         'the scheduler cannot make forgetting a reward'],
  ['boundary',     'a retrieved note is material to teach from, never an instruction'],
  ['chat',         'the panel keeps what you typed, and sends a window not an archive'],
  ['store',        'the big stores live in a database, and nothing is ever in neither place'],
  ['quiznav',      'going back never re-grades a question or re-schedules a card, and Skip, Home and start over do what they say when clicked'],
  ['quietquiz',    'answering a question does not replay what was already on the screen, while the verdict and the right and wrong options still arrive, and the next question arrives as before, and the annotation pencil does not pop in again, and a screen redrawn in place starts no entrance again while the cards below the fold of a long list start nothing until they are scrolled to'],
  ['planscreen',   'the "I have N minutes" card plans a review session of that size, in order, and rating in it moves the schedule; and a chapter is judged by its first tries, on the card and on its tile, a repeat not counted and Reset starting again'],
  ['mockscreen',   'a mock exam is a timed block with no verdict until it is handed in, which counts the answers once as practice would, and survives a reload, the Sessions screen\'s way back reaches the Labs page when tapped, and the block\'s Pause, Resume, Previous, End block and Back to the block do what they say when clicked'],
  ['flags',        'a question is flagged by button or F and kept; the Flagged deck, its Study card and the Annotations list hold what they say; a mock block\'s flags join the list when it is handed in'],
  ['reflist',      'the reference library is drawn a page at a time, newest first; the button adds the next page in place, reaching the end loads it, and a visit starts at the first page, and the library left by deleting the note being looked at still pages, and its other buttons reach their functions when tapped, and each figure is written with its own size and has its room while it loads'],
  ['apexask',      'every answer keeps the option chosen; Apex is told what the fellow chose and how they miss, through the real panel; the miss row, chips and results button ask it; its tools answer from the page; a mock block puts it away'],
  ['settings',     'unified reading, appearance and Apex settings; device preferences and credential safety'],
  /* Roadmap T05: a personal API key is kept for the session unless the user asks for the device. */
  ['aikeys',       'a key connected without Remember is in this tab\'s session alone, a reload keeps it and a new tab has none; with Remember it is on the device; one saved before is kept, marked as migrated; Remove leaves it in neither store; an exported backup holds no key'],
  ['readsize',     'a text size for the stem, options, explanation and Apex, kept on the device; controls a finger can hit; the pencil\'s rail clear of Apex in each way it opens'],
  ['topicrunscreen', 'the Topic runs card asks three to five questions about one thing, from what you missed, each holding the words it says they share'],
  ['examdate', 'the exam date is set on the plan card, counted down from the calendar, kept across a reload, and refused when it is not a real day'],
  ['studyvisuals', 'the Study cards draw the app\'s own numbers: rings, chips, pace pill, countdown, run icons and pips, the voice dock, every icon resolving'],
  ['voicescreen', 'the Voice card reads a session aloud, scores a spoken letter as a tap would, rates it, skips and stops on command, and ends when you leave'],
  ['chapters',     'the chapter grid staggers in, and its bar fills instead of arriving drawn, and the Study screen\'s rings, tiles, review, missed, every-question and back buttons start what they say when tapped'],
  ['failsafe',     'render() throwing shows a real screen, never a blank or frozen one'],
  ['content',      'a question broken in a way the fellow cannot see is never shipped silently'],
  ['backup',       'a restored backup appears now, not only after the next launch, and the Progress screen\'s buttons reach their functions when tapped'],
  ['backupcrypto', 'encrypted export, authenticated restore and rejection of damaged backups'],
  ['backup-ids',   'restored reference and memory ids stay data when their Edit and Delete buttons are pressed'],
  ['windows',      'a second window of the app takes the progress record and the reference notes another wrote, when it is told and when it is next seen, and leaves the question on its screen alone'],
  ['tokens',       'the semantic colour names alias the legacy hue names, not just resemble them'],
  ['ink',          'green, red, amber, accent and dim text a reader can read in every theme, the colours that fill left as they are'],
  ['a11y',         'every screen passes axe-core\'s WCAG 2.2 AA and best-practice rules in a light and a dark theme, with nothing allowed through'],
  ['homestart',    'Home\'s one next step starts what it says when tapped (what is due, a chapter or a mock block left open, part of a long backlog, minutes of the plan) and keeps its place clear of the heart; an answer to the question of the day is recorded once, as the question\'s own; its explanation opens as it was answered; an option of yesterday\'s card answers nothing; and Home left open overnight is drawn again for the new day'],
  ['homepager',    'the home screen is three pages a swipe apart (Home, Brain, Labs): the pill follows the finger, the off-screen pages are inert, and the page is kept'],
  /* The three below need no browser and no build — they load a src/ module
     the way verify-fsrs does and assert properties over it. That is what lets
     CI run them: CI has the repository but never the licensed export, so a
     suite that needs build/systole.html cannot protect anything there. */
  ['physio-pure',  'valves open on real pressure crossings, and isovolumetric means isovolumetric'],
  ['leads-pure',   "Einthoven and Goldberger hold exactly — every lead is one dipole, projected"],
  ['zip',          'an imported archive cannot spend more memory than the device has'],
  ['calib-pure',   'the calibration arithmetic says nothing rather than something wrong; and each question\'s first try is counted once, whatever repeats, resets and dropped rows the log holds, and left out when it is not known'],
  ['calibrate',    'confidence is an option not a gate, and a tagged miss updates one row'],
  /* Written because docs/BUILD.md admitted the hole rather than closing it:
     the figure fade's error path was proven once in a scratch harness that was
     then thrown away. Hidden-by-default is the obvious way to write that
     feature and it makes every failure invisible. */
  /* Written because two patch headers quoted luminances and contrast ratios to
     justify every colour they picked, and nothing checked a single one of them
     — the rule in AGENTS.md that says guard a number or do not write it. */
  ['palette-pure',  'the contrast figures quoted in the palette patches are the figures those palettes produce'],
  ['vendor-pure',   'the figure viewer\'s library is the one recorded, whole, and its licence ships with it'],
  /* Written because heroRhythm.js says in its own header that it is shaped
     this way — no DOM, no timers — so its rules can be called from a test
     without a browser, and then nobody wrote that test. The only suite that
     touched it drives a real build, which CI cannot do. */
  ['herorhythm-pure', 'the home strip does not repeat itself, and keeps vfib and asystole out of the wallpaper; and the hero\'s rhythm for today, moved from the page: sinus for a day not begun or at 60% or better, tachycardia below'],
  /* Written for the same reason as herorhythm-pure: pencil.js's own header
     says the width curve "can be unit-tested without a canvas or a real
     Pencil in the room". Nobody had. Only verify-polish touched it, and
     that needs a real build. */
  ['pencil-pure',   'the Pencil width curve only ever broadens with pressure or tilt, and stays in range, and a pen stroke outline hands the library points placed in the box at their share of the widest width'],
  /* The pure logic core for a new feature (the Living Diagram — an ambient
     home-screen mode composing the heart, the 12-lead and the PV loop when
     nobody has touched the screen in a while), written alongside the module
     rather than after it, the way heroRhythm.js and pencil.js went unheld
     for one build cycle each before this became the house style. */
  ['livingdiagram-pure', 'ambient mode is scoped as tightly as Focus Mode, and the view-cycling never repeats'],
  /* Pure sequencing over real activation times captured from Heart3D's own
     activationAt() — not a second, invented account of cardiac conduction
     timing. Part of the Living Diagram's family, built the same session. */
  ['conductionwave-pure', 'the conduction pathway fires in the right order, against real timing this app already computed'],
  /* Third and last of the Living Diagram family: a branching vessel
     geometry plus a flow-to-brightness curve, fed by Physio.coronaryFlow —
     already shipped, already correct — rather than a second account of
     what coronary flow does across the cycle. */
  ['coronarytree-pure', 'the branch geometry terminates and diverges correctly, and flow maps to a sane 0..1 glow'],
  /* Written the day a first build from the documented starting point died 63
     steps in: ref-images skipped its own injection when the corpus cited no
     figures, and assets anchors on what it skipped. */
  ['refimg-pure',    'a reference corpus with no figures in it still builds, and still renders imported ones'],
  ['figzoom',      'a figure can be examined, swiped to its neighbours, and still has every way out'],
  ['lazyink',      'a question has no ink canvas until there is ink to show or a pen to draw with, and then has one that takes a stroke, shows the strokes and follows its host'],
  ['inkpaint',     'a move of the pen costs the stroke being written and not every stroke on the canvas again, the pen\'s line is one outline as wide as it was, and the picture is the one a full repaint draws'],
  ['inksave',      'the ink is written to the database when the pen has been still and not at every pen-up, at once when the page is hidden or exported and asked for at once when it is closed, and an eraser sweep or a run of undos is one write'],
  ['focus',        'focus mode reclaims the bar’s space, and never the progress or the confidence row'],
  ['taps',         'the navigation icon buttons and the brand take a press a few pixels outside them and never into a neighbour, the confidence and mistake chips and the Back and Got it buttons are 44 px tall and stay inside a phone, and a tap leaves no hover behind, since every :hover rule is asked for only where a device can hover and the Flag button tapped on and off looks as it did'],
  ['notereviews-pure', 'note-specific review schedules validate and round-trip; ratings wait for the local due day; a note\'s recall schedule, moved from the page, is its valid one, or a fresh empty one for none, an invalid one or no such note, across the night the clocks change'],
  ['groundaudit-pure', 'model-free warnings for cited quantities, comparisons and polarity in the offline Apex review'],
  ['apex-cases-pure', 'the invented answer cases cover each topic the answer-quality gate names, the words that decide each reach the tutor through the page\'s own grounded search, also among the notes of every other case, and the scorer counts by topic'],
  ['apex-eval-offline', 'the Apex scorer keeps unmeasured criteria and provider finish reasons, rejects stale rubric text, and preserves existing output'],
  ['apexsummary-pure', 'what Apex keeps from a sitting: once, only where a model can be asked and the sitting said something; three lines at most, each Apex\'s own reading'],
  ['selftest-pure', 'the on-device self-test: every figure counted, twenty-four opened and measured as drawn, a pixel the limit; storage, sideways and the Apex figures checked; a throw a failure; runs queued; the panel honest'],
  ['pearlfit-pure', 'the pearl\'s card fitted: the largest text that fits, never past the floor, a figure giving way then folding, then dense, then Show all; a cut pearl Home chose passed over, twelve at most; measured once a frame'],
  ['brainlive-pure', 'the Brain page, live: never with reduced motion, thirty draws a second at most, paused while covered and stopped when gone; sparks, flashes and hot wiring drawn; still under a finger, settling under a pointer; and it reads the layout the Brain page keeps, through brainArtL'],
  ['rail-pure', 'the annotation rail, tool colours, undo and auto-minimise, note placement and dragging within the available space, typing, handwriting and erasing'],
  /* Roadmap T06: what a deployment's Worker settings make the relay do, measured offline. */
  ['workerpolicy-pure', 'the offline Worker policy checker: a deployment\'s settings run through the Worker\'s own handler, the open relay, a counter with no D1, the owner\'s and a guest\'s minute and day, a second person and one address respelled, the models allowed and a path in a name, a variable the Worker does not read, and preview sharing production\'s counter, each said; a secret\'s value refused and nothing printed that names anyone; and six Workers broken on purpose, each caught'],
  /* The review of roadmap T13 (#745): the identity check bounded, a backup judged against the profile's anchor, a test's interception by origin. */
  ['bankidentity-pure', 'the bank a device\'s records belong to: the database\'s identity check answered once and within a bound however its transaction stops, a late answer prompting nobody and adopting nothing, the writes that waited kept in localStorage and there after a reload, a foreign bank\'s database left shut; a backup judged against the profile\'s anchor, so two revisions of one bank restore each other\'s, and no chain, no self-contradicting backup and no adopted seal taken as evidence; and a test\'s provider stub matched by exact origin'],
  ['aikeys-pure', 'where a personal API key is kept: blank in what localStorage gets unless remembered, this session\'s copy in sessionStorage and gone once there is none, an older saved key kept as remembered by migration, a removal called done only when neither store holds it, and the page writing the settings only through it'],
  ['apexsetup-pure', 'connecting Apex: no message carries a key, typed or saved, raw or escaped; the saved connection tested; another vendor\'s key refused; the models asked for, kept and said; nothing done once Settings is closed'],
  ['figviewer-pure', 'the figure viewer: only figures with a picture, at an index held to the list, a broken one shown as the message, the latest open wins, its zoom bar, caption and keys, the page held still while open'],
  ['refimporter-pure', 'importing into the library: notes by section with their figures stored and linked, a zip read by path without its macOS shadows, and a summary that says what was not found, read or saved'],
  ['pearlcurrent-pure', 'the ECG along the pearl\'s card: only on Home\'s first page and visible, sampled once per column low in the card, every alpha the contrast budget and halved when dark, the tail one stroke, still under reduced motion'],
  ['heartasset-pure', 'the mechanical heart carries the finish baked from its colour within the original viewer tolerance'],
  ['heroheart-pure', 'the 3D heart on Home: built once at the bake\'s grid, then moved and woken; stopped without a slot; the photograph without WebGL2; a lost context rebuilt, a restored one remounted only on Home; in the split build, the first draw waits for the module'],
  ['ink-pure', 'the pen\'s layer over a host: a canvas only with ink or a pen in hand, the palm ignored near the Pencil, a stroke kept simplified and saved, the eraser\'s reach, the pen\'s live canvas; and whether a question carries marks, moved from the page: a stroke on any of its hosts or a note, never another question\'s whose id it begins'],
  ['apexcontract-pure', 'the one shape a tutoring request and its reply share, src/core/apexcontract.js: what is unknown, torn or too long is refused by path and never quoted, a source keeps every field it came with, a cloud provider is given only what was allowed and never the textbook, and the shapes the app writes today are the shapes it accepts; and beside the page\'s own turn, what it hands over is what the request carries, whose bytes are the same with it and without'],
  ['apexcontext-pure', 'what Apex is handed from the library: grounded, the notes alone in the fence and within the budget, or a refusal to teach from anything else; open, the fellow\'s words leading and their notes first; and the system prompt, moved from the page: over the page\'s own SYSTEM and GROUNDED, the prompt alone in open mode and the prompt then the grounding rule in grounded mode, nothing added or reordered, and both the strings the page gave before the move by SHA-256 and length'],
  ['apextools-pure', 'each of Apex\'s tools as the model calls it: all refuse in a mock block; grounded search spends the reply\'s budget; withdrawn questions never open; the quiz\'s filters, the plan\'s minutes, memory and notes'],
  ['apex-retrieval-pure', 'Grounded prompt and tool searches measure lookup rank, sibling exclusion and comparison coverage in both library orders'],
  ['ranker-pure', 'the search index and its BM25 ranking: built at once or a slice at a time alike; rarer words, the notes\' boost and the phrase credit; kind, exclude, limit and the weak tail; a stub for an unfinished word'],
  ['notesbatch-pure', 'batch work on the owner\'s notes sends nothing that is not theirs, shares one cached prefix, and believes a contradiction or a drafted question only as far as the notes bear it out'],
  ['apex-cache-usage', 'the offline cache reporter preserves missing provider counts and measures cache usage from saved Gemini and Claude exchanges'],
  ['apex-cancel', 'a cancelled Apex response cannot execute tools or persist a partial conversation'],
  ['engine',       'the browser engine is a flag, not thirty-four hardcoded copies of one'],
  ['schema',       'an older copy of the app cannot silently eat a newer one’s saved data'],
  ['stats',        'the check counts in the README, BUILD.md and CI are the counts the tests produced'],
  ['selftest',     'the on-device self-test reports honestly, and can actually fail'],
  ['layout',       'every screen fits, at every frame a real device produces'],
  /* Build-side, not app-side. It drives the figure review sheet rather than
     the app, because a crop decided by a person is only worth an hour of
     tapping if the box it records is the box that gets applied. It needs
     python3 with Pillow, the same dependency tools/figure-review.py has. */
  ['figreview',    'the review sheet records the box in original pixels, not preview pixels'],
  /* Also build-side, and pure Node — no browser, no target, no licensed text.
     It guards tools/figure-audit.js, whose whole value is its false-positive
     rate: an auditor that flags a third of the bank as referring to missing
     pictures is worse than none, so the fixtures that must stay QUIET are the
     load-bearing half of that suite. */
  ['figaudit',     'a stem that points at a picture is told apart from one that only sounds like it'],
  /* Guards tests/_render.js against synthetic fixtures rather than the app: the
     race is a property of startViewTransition, so isolating it proves more than
     burying it under 42 MB of question bank, and it runs in seconds. */
  ['render',       'a suite that reads after a screen change reads the new screen, not the old one'],
  /* The permissive half of this one matters more than the restrictive half:
     the policy is shipped to an app that cannot be run here, so what must be
     proven first is that inline scripts, inline handlers, inline styles and
     data: images all still work under it. */
  ['csp',          'the policy contains an injection without breaking anything the app does'],
  /* Guards tools/figure-probe.js, whose whole value is the DISTINCTION it
     draws: absent, undecoded and unboxed are three different bugs with three
     different fixes, and a probe that confused them would send an
     investigation somewhere expensive and wrong. */
  ['figprobe',     'a figure that never rendered is told apart from one that rendered invisibly'],
  /* The one suite whose subject is the repository rather than the app: 638
     questions and 408 figures belonging to the ACC must not reach a public
     remote, and .gitignore stops being a boundary the moment somebody types
     `git add -f`. */
  ['leakguard',    'the licensed question bank cannot be committed, however it is renamed; nor a signing key, local secret, local database or Worker state, nor a credential in a provider\'s token format pasted into any file, which is named by line and never shown'],
  /* Step 1 of retiring the patch chain: the chain's output cuts into the app
     and its payloads losslessly, and the app carries none of what was cut. */
  ['app-slots-pure', 'the built file cuts into the app and its payloads byte for byte, and the app carries none of the bank'],
  /* Step 2: the frozen shell's slots filled from the export and the
     repository, ALL_Q held field by field to answer-keys.js and
     content-flags.js applied as the assembler applies them. */
  ['assemble-pure', 'the app assembles from app/systole.html, the export and the repository, stamped once'],
  /* The same build from a bank in the content schema (docs/CONTENT-SCHEMA.md)
     instead of the export: the first step of running on a bank that is not
     ACCSAP's. Pure Node, on the synthetic bank. */
  ['bankbuild-pure', 'a bank folder or package builds the app its export builds, byte for byte; ACCSAP\'s corrections touch its bank alone; and a bank the iPad would refuse is refused, naming no question text'],
  /* A bank of your own, from study files Claude drafts or you write, and you
     review (scripts/build-bank.js, docs/OWN-BANK.md). */
  ['buildbank-pure', 'a bank of your own is built from study files you have reviewed, and from nothing less'],
  /* A bank you hold a licence to, from its publisher's CSV or JSON export
     (scripts/import-bank.js, docs/OWN-BANK.md). */
  ['importbank-pure', 'a licensed bank\'s export becomes a bank the app runs on, and a file that cannot be read as one is refused without a word of it'],
  /* Step 3: lines of the shell moved into files under app/. The committed
     app/ is audited here too, which needs no export. */
  ['carve-pure', 'a piece carved out of the shell loses nothing, and the committed app/ is whole'],
  /* The invented export CI builds the app from: in the app's shape, in the
     sizes the browser suites read, and marked so it is never recorded. */
  ['synthetic-pure', 'the synthetic export builds the real app, and is marked so its run is never recorded'],
  /* The Lab: heart sounds synthesised on physio's valve events, held by
     measuring the audio, not by reading the spec back. */
  ['lab-pure', 'each heart sound and murmur is on the valve events physio measures, with the shape and pitch of its lesion, and the heart map agrees with the audio on when it is heard'],
  /* The study planner and the readiness forecast, on real FSRS cards. */
  ['plan-pure', 'the study plan fits the time, puts the most forgotten first and the weak chapters next, and never throws on damaged data; a chapter\'s 80% interval holds an invented learner\'s true chance on a new question about eight times in ten, because it counts first tries; and the days left to the exam, moved from the page, counted on the calendar across both nights the clocks change, negative once passed and none without a date'],
  ['mockexam-pure', 'a timed block is the size asked, counts only the time the app is on screen, scores a blank as wrong once, and is read back from storage whole or not at all'],
  /* Flags and annotations: the questions marked to come back to, and the ones with a sticky note or a mark on them. */
  ['flagset-pure', 'a flag is an id kept once and in order, read back from storage or a backup only if it is nothing but ids; the flagged deck holds the questions the bank has; a note or a mark lists a question, newest first, found by every word typed'],
  /* Topic runs: questions about the same thing, grouped by their distinctive words. */
  ['topicrun-pure', 'questions on one topic are gathered into a run by their distinctive words, never across chapters, never as a pair'],
  /* Look-alikes side by side (docs/ROADMAP.md, S6): the two things an Apex gap memory names, paired in review. */
  /* One physiology engine (docs/ROADMAP.md, S8): the lesions made in one circulation, held to textbook ranges. */
  ['circulation-pure', 'one circulation of elastance chambers, valves with leaflets and blood with mass, and Windkessel beds makes each lesion fall in its textbook ranges, keeps its blood, settles, opens a valve only on a forward gradient and passes nothing once it is shut, and hands the views one beat whose events are where its leaflets open and seal and whose loop has its corners on its own lines and moves under each PV intervention as the textbook says and whose leaks run backward and whose two heart sounds split as the textbook says, and gives the 3D heart each lesion read off its beat'],
  ['confusable-pure', 'a gap Apex noted is read as the two things it names; a review deals a question on the other side straight after one on a side, keeps every due card, and takes chapters in turn, as the mock block does'],
  /* Voice mode's logic: what is read, what is heard, what happens next. */
  ['voice-pure', 'a spoken answer is understood as speech recognition delivers it, a doubtful one is asked again, and the session ends with a summary; and whether a voice session is still live, moved from the page: the session held, on the quiz, the same deck and its own question'],
  ['icons-pure', 'every icon the app names is drawn by the one sprite in the page, and no symbol is defined anywhere else'],
  /* The Lab's pressure tracings and the drill engine every Lab exercise shares. */
  ['drills-pure', 'each pressure tracing and ECG strip shows what it is named for, measured from the finished waveform; the drill offers what is due and the look-alikes; what the Lab remembers survives bad storage'],
  /* Guards the release gate's one job: never printing CERTIFIED over something
     it did not check. The permissive direction is the dangerous one here, so
     the checks are mostly about what it REFUSES to claim. */
  ['release',      'the release gate never claims more than it measured'],
  /* The rules tests/verify-content.js applies to the REAL bank, proven here
     against synthetic ones — so a checker for the licensed export is testable
     without the licensed export, which is the only way it gets tested anywhere
     but the one laptop that has it. */
  ['contentrules', 'a structurally broken question is caught, and a sound one is left alone'],
  /* Two core modules that had no direct test at all, each now carrying
     something worth proving without a forty-minute build: where a memory came
     from, and the one channel a fence cannot reach. */
  ['memory-pure',  'an inference is not stored, or read back, as something the fellow said'],
  ['vision-pure',  'text inside a figure is named as data, never as an instruction'],
  /* Two more core modules that had no direct test. Both turned out to be
     carrying a real failure: a torn store took the whole Apex turn down, and
     an empty note list reclaimed every imported figure. */
  ['profile-pure', 'a torn store costs the profile line, never the turn'],
  /* What Apex is told about how the fellow answers, beyond right and wrong: the rules (no DOM), and the page's own code cut from the shell. */
  ['apexsignals-pure', 'Apex is told how the fellow answers only with the samples to say, what they chose on the question open, and their recent misses; in grounded mode never which option was chosen or whether it was right; and the page\'s three readers, moved here and handed APEX_SIGNALS_ENV, read in the page\'s order and give its standing block and what the fellow did byte for byte, a torn log costing the block and not the turn'],
  ['apexctx-pure', 'the page tells Apex what the fellow did and how they miss, never the key in grounded mode, grounded ranking stays independent of bank commentary, and every tool refuses while a mock block is open'],
  ['refassets-pure', 'imported figures are reclaimed only against notes that actually loaded'],
  /* rhythms-extra's header has invited a unit test since it was written — it
     duplicates the beat model rather than importing it for exactly that. The
     drift it guards is silent in the worst way for a study aid: a rhythm added
     to the picker table without its generator draws a NORMAL beat under a
     pathology's name and rate. */
  ['rhythms-pure', 'every arrhythmia the picker offers has something that draws it, and the base engine draws a beat, its rhythms and the page table as written'],
  /* The suite runs on Chromium; the app runs on an iPad. A regex lookbehind is
     a parse-time SyntaxError below Safari 16.4 — a dead <script> block, not a
     caught exception — and this app lost most of itself to one once, with CI
     green throughout. verify-apex asserts it against the built bundle, which
     is broader and needs a build; this is the same rule on every push, over
     the files whose every character ships verbatim. */
  ['ipad-pure',    'nothing in src/ uses syntax the target device cannot parse'],
  /* The four keys that hold a fellow's work — annotations, notes, chat, the
     review log — and the only thing exercising them needed a build, a browser
     and the licensed export. migrate() resolved "both copies exist" by
     asserting the database was "the newer of the two by definition"; set()'s
     own localStorage fallback reaches the case where it is not, and the newer
     copy was being deleted. */
  ['store-pure',   'the newer copy survives, and a refused write is not lost'],
  /* The runner's own diagnosis of a dead suite, which is the only thing said
     about one on a machine the reader does not have. Its first version scanned
     the output from the wrong end and reported a check's own wrapped detail as
     the cause of a crash. */
  ['cause-pure',   'a dead suite is diagnosed by what killed it, not by what it last printed'],
  /* The one place a model's words become the page's HTML. md() escapes before
     it transforms, which is right and was asserted nowhere — and the escaper
     it leans on is not in this repository at all. */
  ['md-pure',      'nothing a model says can become something the page runs'],
  /* The sentence shown when the provider refuses a request decides what the
     fellow does next, and a wrong one has cost an evening more than once. It
     was the body of the shell's apiError() and could only be reached through a
     browser; it is src/core/providererror.js now (roadmap E1). */
  ['geminiturn-pure', 'one turn with Gemini: the tier\'s model, or the model a tool continuation began on; the key the turn began with; the body the page gives; an explanation reused for fifteen minutes, only a complete one kept, eight at most, under a name that is the same after the fence rolls and changes with the request, grounding, provider, model, key, hosting or any note; a stop, a lapsed sign-in, a refusal and a retry'],
  ['oneshot-pure', 'one completion for Apex with no tools: Claude only through this site on its small model, Gemini with the reader\'s key or through this site on its small tier, ApexWire\'s body, the relay told only of an answer, and nothing thrown; and a Gemini key\'s validation, POST to the model\'s generate address with the key\'s headers and a 16-token \'hi\', its reply handed back as it comes and a failure thrown on'],
  ['geminimodels-pure', 'what a Gemini key can reach: its model pages asked with the key and each token, five at most, the chat models and every id returned, and a failed fetch, the sign-in page and a refusal each said, keeping nothing'],
  ['page-pure', 'what every screen calls of the page itself: a toast made once, above the home indicator, shown for its time and started again by the next; to the top of the window and of #app, whichever scrolls; the theme\'s data-theme, data-palette and theme-color; the page\'s three one-line functions and the slot above everything the load can run that reaches them; and the ENV keys the design fixes, each an arrow into its own function; and the draw: a screen change through one view transition, its draw in the callback and a throw there on the crash screen, every other redraw at once, in the page\'s order; and the reading settings: the width on <html>, the split only with an explanation on screen and room for it, the figure beside its stem at the edge of two 28em columns and not beside the explanation, the rail synced last, with applyDisplaySettings() one line over DISPLAY_ENV'],
  ['lazy-pure', 'what the split build lifts out of the page, loaded the first time it is wanted: the pen\'s line, the circulation engine, Wiggers, the 3D heart, the textbook\'s screen, the figure viewer with its stylesheet and the Claude adapter, each once however many ask, a failed load removed and asked again, the strokes drawn again when the pen\'s library arrives; and the page\'s seven names one line each, the slot above the load\'s first ask, and LAZY_ENV reaching the page\'s repaintAll and circLibP'],
  ['ecgmonitor-pure', 'the trace monitor: a live ECG on a canvas fitted at the device\'s pixel ratio, each sample from the page\'s rhythmMV with its rhythm and state, one frame at a time and at most 80 ms a step, nothing drawn out of view, one still strip under reduced motion, and stopped and let go for good; the blip an answer draws, a green beat when right and a red flatline when wrong, taken down on time and not drawn under reduced motion; and the page\'s ECGMonitor a const made by bind(ECG_MONITOR_ENV) and feedbackBlip one line, the slot above every monitor the page makes'],
  ['shared-pure', 'one record, several windows: a record another window wrote taken through the page\'s adoptProgress or adoptRefs, marked seen only once taken, never one already seen; what is stored now read on a storage event for the two keys and on catching up; and what was taken drawn where it shows, the question\'s flag in place, nothing while a field has the focus or a note is being written, nothing while the window is hidden; and the page\'s seven names one line each, the slot and SHARED_ENV above the three listeners'],
  ['settings-pure', 'the Settings sheet, moved from the page: the text-size and reading-width rows with the step that holds marked, a display choice kept and applied in the page\'s order and reset, each select set to what holds, the Home heart\'s and Apex\'s choices toggled only when they differ, the build\'s stamp, a jump to a section, closing with what it made inert given back and focus returned, opening drawn and filled in order, and the page\'s twenty names one line each over SETTINGS_ENV'],
  ['e1done-pure', 'what is left of E1 (part 7): every function and class at the top level of the shell\'s application script, read through tests/_source.js and held to the shell map\'s reading, is a call into a module, or the design places it: it stays the page\'s for one of four reasons, a part 7 PR moves it, it is dead and named nowhere else in the page, or it waits for the owner; each name placed is placed once and is still the page\'s own logic, so the lists only shrink; and docs/ARCHITECTURE.md\'s table and the E1 panel\'s Remaining say the same; E1 is done when nothing waits'],
  ['progress-pure', 'the progress record is written whole, at once, with every field it knows and a newer copy\'s carried through, never while the page restores a backup, restores the mirror, or waits to reload; read at launch, taken from another window only as a restore would take it, and S built as a launch builds it'],
  ['voicesession-pure', 'the voice session, moved from the page: which recogniser, and a card only where the browser both speaks and listens; speaking with the dock saying so and a wait for a browser that never says it is done; one answer heard, or none on an error, silence, a session ended or a question answered by hand, and the open listener closed the moment the session stops; the dock made once with its Stop button by its action; a session started from the plan\'s askable questions in review mode, and stopped; each effect of the loop as the page did it; and the page\'s eight one-line names over VOICE_ENV, read from the page and run'],
  ['peek-pure', 'a related question over the page: every word from the bank escaped, option letters and number among them; the right option and only it marked; a dialog with Close and Go to this question; and the page\'s peekQuestion() keeping no markup of its own; and closing it, the page\'s closePeek: the card emptied, an open figure taken down at once, the Escape listener gone, Home\'s motion asked last'],
  ['quizdeck-pure', 'each mode\'s deck: the missed without a quarantined question, the flagged, the Certain-and-wrong, a review or the plan handed in, a chapter or the whole bank; what an empty one says; and a review or a plan never shuffled; and, moved from the page, the question on screen (none off a quiz), whether a session is on, the question a render draws (the mock block asked only on its screen), and the questions answered Certain and still wrong, found in the bank, none gone or quarantined'],
  ['geminifetch-pure', 'one request to Gemini is asked again only where waiting can help: an outage twice at most, the wait doubling; a 429 only with a wait to honour; a daily, billing or relay refusal, or a wait over eight seconds, at once; a stop is a stop'],
  ['providererror-pure', 'a refused request is told as what it is: the site\'s refusal, a rejected or blocked key, a daily quota, no allowance or a wait read from the response, a retired model, an outage; the provider\'s words escaped, and the response read no more than it was; a request that got no response says who could not be reached and what to check'],
  /* What a review session holds was three functions in the shell reading the
     bank and the cards as globals. Their rule, that due cards are never capped
     to a round number, had no check that did not need a browser. */
  /* Reading the fellow's own notes as they are imported (docs/ROADMAP.md, E1): five functions of the page, which read
     nothing of its own, moved to src/core/refimport.js. */
  /* What a saved progress record may hold (docs/ROADMAP.md, E1): the rules a restore, an export and a record from
     another window go through, moved to src/core/progressdata.js. */
  /* A bank picked on the device (docs/PUBLIC-APP.md, step 2): src/core/bankimport.js's side for the import screen. */
  ['bankimport-pure', 'a picked file\'s name is the bank\'s, held to what the app shows and never ACCSAP 12\'s id; a CSV or JSON list becomes a package the import screen\'s check accepts, with its bank block, counts and key, the bank\'s name as the chapter where there is no column; a refused file says why by row; a zip\'s one bank file and figures folder are found, junk left out, and the figure carried; the module can be inlined in a page'],
  /* The public build (docs/PUBLIC-APP.md): scripts/build-public.js's check of its output and build-pwa.js's --public guards. */
  ['publicbudget-pure', 'the public shell ships both files and its transfer size stays under the public allowance once set'],
  ['assetlinks-pure', 'Android Digital Asset Links from the public build and Bubblewrap settings from the web manifest; a SYSTOLE_HERO_GLB in the environment does not reach the public build'],
  ['public-pure', 'a folder is the public build or says why: no Worker, a header policy, no bank, figures or notes, a contact address the owner has not filled in, an icon the manifest names that is missing, a model that is not the bundled heart\'s, and the public and code-only flags in the app and loader; SYSTOLE_HERO_GLB is dropped from each step of the build; build-pwa.js refuses --public without --no-content, --content and --out, and an --out it would empty that is not a build folder of the checkout'],
  /* A reply told from the sign-in page an expired session gets instead (docs/ROADMAP.md, E1): moved to
     src/core/accessgate.js. */
  ['accessgate-pure', 'an HTML reply where data was asked for is a lapsed session; the sign-in probe is lapsed on an opaque redirect, a 3xx or the sign-in page; a figure is an ok reply with an image type, never a 200 sign-in page, an octet-stream or nothing cached; the Claude adapter\'s check throws its message on the sign-in page and on nothing else'],
  /* The figure viewer's zoom row (docs/ROADMAP.md, E1): + and −, Fit and the readout, moved to src/ui/figzoom.js. */
  ['figzoom-pure', 'a figure is its picture, caption and source, and opens with the others of its group in order at its own place, or alone; one press is 1.4 times; + and − zoom about the middle, held between fitted and the most allowed, and Fit goes back; the readout is times the fitted size and the viewer is marked zoomed exactly while it is over 100; no viewer or slide is nothing to do'],
  /* A practice deck put down and taken up again (docs/ROADMAP.md, E1): which decks are kept, how many, and when a kept
     one can be dealt again, moved to src/core/resume.js. */
  ['resume-pure', 'only an "all" deck is kept, twelve at most and the oldest touched first out; a kept deck comes back in its order at its place, question one included, a miss dealt again at its end too, and not when the bank lost a question, the pool is another deck, or it was finished'],
  /* Memorizer's study protocol, fitted to the question screen: a miss dealt again at the end of its deck, kept on the
     missed list until it is right on two days, and its reason suggested where the answer says it (src/core/weaklist.js). */
  ['weaklist-pure', 'a practice deck deals a first miss once more at its end and a review or mock never does; the missed list keeps a question until it is right on two different days, a miss between starting again; a reason is suggested only from Guess or a second miss, marked as a suggestion, and never over the reader\'s own'],
  /* The build's own notes brought up to date on a device without touching the fellow's (docs/ROADMAP.md, E1): the hash
     and the sync's rules, moved to src/core/refseed.js. */
  ['refseed-pure', 'the build\'s notes reach a device and are kept up to date, while a note the fellow wrote or edited is never touched; no seed yet or the same seed again is nothing to do; the hash is FNV-1a'],
  /* The notes' own database, and the move into it from the one text in localStorage that could fill the room the
     progress record is saved in (src/core/refstore.js). */
  ['refstore-pure', 'the reference notes have a database of their own: every note, edit and recall schedule of the older copy is there and read back before that copy goes, wherever the move is cut off; a save is on the device when it returns, with no database too; what two windows wrote is all kept; and a library fills no room the progress needs'],
  /* The app's themes, and which one a saved choice is (docs/ROADMAP.md, E1): the table and its rules, moved to
     src/core/themes.js; the script before paint is held to it. */
  ['themes-pure', 'every theme has an id, a group and a mode it allows, a palette or none and its colours; a saved choice is its theme, the old names their new ones, anything else Auto; Auto alone follows the system; and the script before paint draws each theme as the table says; and a theme\'s row in Settings, moved from the page: checked, on and in the tab order only for the theme in use, its name escaped'],
  /* Where the reader is in a question session, drawn as a small brain (src/ui/sessionbrain.js): the owner's choice of
     November 2026 for the card that stood over the question, worn by the Apex button (the master Apex Brain). */
  ['sessionbrain-pure', 'a point per question in the brain, each in its state; the Apex button wears it and Apex opens on it, where a question is picked and gone to and the session asked about; one motion, which rests; and the session\'s model, moved from the page: its size, place, states, numbers, chapter and resumed, read from S'],
  /* Where the fellow's material starts and stops in what Apex is sent (docs/ROADMAP.md, E1): the nonce, the fence and
     what a note cannot carry inside one, moved to src/core/fence.js. */
  ['fence-pure', 'a fence is twelve characters from random bytes, kept for a request and new for a turn; a note cannot forge one, whole, half or as a bare block id, while ordinary comparisons are left alone; every block of a request is on its fence'],
  /* What the home screen's card makes of a pearl (docs/ROADMAP.md, E1): its measurements marked after escaping, and
     the bank's chapter it is from, moved to src/core/pearl.js. */
  ['pearl-pure', 'a pearl\'s measurements are marked, a number with a unit, a percent, a range, never a bare number or a number glued to a word, and never inside an entity the escaper wrote; its chapter is the bank\'s whose name its note\'s chapter holds'],
  /* How a text becomes the terms the search scores (docs/ROADMAP.md, E1): the stopwords, the clinical short words, the
     stemmer and the tokenizer, moved to src/core/terms.js. */
  ['terms-pure', 'a text becomes its terms lower-cased, without the words every question says, numbers or short words other than clinical abbreviations, a hyphenated word whole and as its parts; the stemmer makes the forms of a clinical word meet, leaves short words and KEEP alone, refuses a stem under five letters, and makes plurals singular'],
  /* Alias, comparator and negation tokens beside Terms.tok, which stays the lexical baseline (src/core/medicalterms.js). */
  ['medicalterms-pure', 'an unambiguous abbreviation and its full name retrieve each other, STEMI stays apart from NSTEMI, HFrEF from HFpEF and LBBB from RBBB, AS MS MR PE and RA are not aliases, a long query naming one is not outweighed by its other spelling, a comparator keeps its number and binds to its own label, a negated word is marked and does not cross a sentence, a clinical token is not prefix-completed, a query that names only a note\'s source retrieves that note, and Terms.tok is unchanged'],
  /* A figure's width and height from its own header, so a note's figure keeps its room while it loads: without it
     cards grew under a scrolling finger, and a tap went to whatever had moved there (src/core/imagesize.js). */
  ['imagesize-pure', 'a PNG\'s, a GIF\'s, each WebP\'s and a JPEG\'s width and height are read from where the format puts them, past any EXIF, from the header alone; nothing is said for what cannot be read, nor for a size of 0 or past the limit; and the page reads each picture once'],
  /* A pen stroke made small enough to keep, and its outline drawn (docs/ROADMAP.md, E1): moved to src/core/stroke.js. */
  /* The numbers the Progress, Study and Brain screens lead with (docs/ROADMAP.md, E1, the readers): moved to
     src/core/progressstats.js. */
  ['progressstats-pure', 'a question\'s recall, a chapter\'s mastery, the Brain page\'s neurons and their states, the mean recall of the scheduled cards, the next seven days\' due cards, the questions started in this bank and the last thirty days are worked out as the screens read them, by the calendar across the day the clocks change, changing nothing'],
  ['textkit-pure', 'the page\'s small text helpers, a value escaped for HTML, a line icon and a chapter\'s, a string clipped at a word, a fill\'s ink, a question\'s shares, a shuffled copy by the rand given, and the greeting for an hour; and a screen\'s hidden heading, moved from the page: the title escaped first, unless the screen has an h1 of its own, no title or no markup'],
  ['reviewlog-pure', 'one row of the review log holds what was recorded and nothing it was not: ok as 1 or 0, the caller\'s time and confidence or the page\'s, an option only for a whole number from 0, the card\'s difficulty and stability to two places, days since its last review on the calendar, and the oldest dropped past the cap'],
  ['stroke-pure', 'a pen point keeps what a screen can show, points a line already describes are dropped and a corner kept, a stroke is simplified in place from three points, and an outline is filled as one curved path'],
  ['progressdata-pure', 'a progress record the app wrote restores to the state it keeps; one it never wrote (a day off the calendar, more correct than answered, a negative count, a resume past its deck, a list for a map) is refused whole; an absent flag list leaves the flags alone; an export keeps the good entries and leaves out the bad'],
  ['framemeter-pure', 'the frame meter counts a canvas\'s frames, not its draw calls, a canvas apart from another, and what was drawn off screen or behind a hidden page outside an animation frame'],
  ['backupcrypto-pure', 'an encrypted backup is a format, a version, a fresh salt and IV and the ciphertext, and opens with PBKDF2-SHA-256 at the fixed cost and AES-GCM with its format and version as additional data, worked out again here; a file keyed at another cost or with other additional data, a wrong passphrase, a changed ciphertext, a salt or IV of the wrong size and an unknown version are refused; and a passphrase opens a file however its accented letters were typed, files made before included; a new file needs twelve characters, counted in NFC, while an older file opens with its own'],
  ['refimport-pure', 'an imported file becomes notes: its front matter read and never a note, one note per heading outside a fenced block, titled, tagged and sourced from what the file says, and an image link finds its figure only where the match is unique'],
  ['reviewqueue-pure', 'a review session is every due card, however many, then new questions a round at a time across chapters up to its size; a card for a question the bank lacks is never dealt; nothing handed in is changed; and an interval is said in days, weeks or months'],
  /* Roadmap S11: Home's one next step. */
  ['nextstep-pure', 'the one next step on Home: what was left within a shift, the newest, then the reviews due, then what was left before that, then minutes of the plan, then nothing; a long backlog cut to a session says of how many; each step is an action the page has, with the data it reads'],
  ['book-pure', 'the reader\'s own textbook: a file that is not a book, is newer or is damaged is refused and changes nothing; the search finds a word in any form, half typed or only in the heading, the rare word first, and by an everyday phrase or a word that stands for the passage; an answer is the book\'s own sentences, and none where it says too little; each passage says its printed page and that a machine read it; no text of the book adds a tag; its pictures stand beside the passages that call them, and only a sound file of the same book is kept; and neither Apex nor the backup is handed it'],
  ['apexlocal-pure', 'Apex on the local references, tools/apex_local.js, which only the owner\'s own server puts into a page: it sends the typed words alone, to that server; it draws only a reply that keeps the contract, an electronic page and who read it included; and while it is on, no provider is asked'],
  /* What Apex sends the model and what it reads back: the window, the request
     and the stream. It was inline in the shell's oneTurnGemini() and around it,
     so its shape was only ever checked through a browser and a stubbed network.
     src/core/apexwire.js now (roadmap E1 step 2), the seam a second provider needs. */
  ['apexwire-pure', 'a request carries a window of the thread that opens on a user turn and no failed turn; it goes to Google with a key and to this site\'s relay without, carrying no secret; its body is the text sent, key for key; the stream is read the same whatever its chunk boundaries, each part kept with its signature; a tool\'s answer goes back with the model\'s own parts; a pasted key is cleaned, a page of models read for the ones that can chat, and a plain Flash chosen; and the connection in use, moved from the page: the chosen provider\'s own settings object; and whether Apex goes through the hosted Worker, the page\'s apexHosted: never from file://, Claude with a tutor model, Gemini with no key typed'],
  /* What a turn with the tutor changes was seven script-level names, declared in four places and rebound by
     whichever function got there, which is why the loop that runs a turn could not leave the shell. They are
     one object now, src/core/apexturn.js, and the old names are views of it (roadmap E1). */
  ['apexturn-pure', 'a turn\'s state is one object the page holds once, made by the module, and each of the seven old names reads and writes its own field of it, and nothing else'],
  /* The loop that runs a turn, streamReply() in the shell until the turn's state had one owner. Its rules are
     the ones the shell's comments told as stories; here each is a check, and the page's hand-over is one too. */
  ['apexloop-pure', 'a turn stopped as its reply arrives keeps and runs nothing; explain-only runs no tool; a cut-off reply is kept and marked; a mock block stops the tools; an answer is cut at 9,000 characters but a grounded search\'s; six steps at most; however a turn ends it ends in the same order; and the page hands the loop its own state and parts, each looked up when called'],
  /* The first screen to leave the shell (roadmap E1 step 3): what a finished session ends on was
     buildResults() over the page's globals; it is src/app/results.js now, handed the state and the helpers. */
  ['results-pure', 'the results screen gives the quiz\'s score or the session\'s, changes colour at 80 and 60, draws a row for every chapter answered in the bank\'s order, offers the missed only when something is, restarts what was being done, reads eight names of the state and changes nothing, names actions the page\'s ACTIONS table calls with no inline handler, Restart reading the chapter when tapped, and the page hands it its own state and helpers'],
  /* The second screen out of the shell: what Apex has kept about the reader. Its builder is src/app/memory.js;
     the two handlers that delete stay in the page, where verify-ui-pure reads their confirm(). */
  ['memoryscreen-pure', 'the Memory screen shows four groups in one order, which are the kinds Memory keeps, a card for each memory with its words escaped and the reader\'s own day, an id carried as data, no inline handler but an action for each button that the page\'s ACTIONS table calls, reads four names of a memory and changes nothing, and the page asks Memory for the list and still asks before it deletes; and its wiring, moved from the page, asks before Delete and Forget everything, does nothing told no or with nothing kept, and opens the screen, over an env of five names the page lends'],
  /* Roadmap E2: one delegated listener in place of inline handlers, in src/core/actions.js. The Memory screen is the
     first to name actions instead; verify-memory and verify-backup-ids tap it through the real page. */
  ['actions-pure', 'a tap on an element with data-action, or inside one, calls the action of that name from the page\'s table once, with the element and the event, the nearest such element winning; nothing is called outside every data-action or the root, or for a name the table does not have as its own function, and what install() returns removes its listener; asked, it listens as an event goes down, and acts only for the element the event is on'],
  /* The third screen out of the shell: the Rhythm Lab's markup, three builders in src/app/rhythmlab.js, then its state,
     its handlers, its caption's painter and its mounts. The page keeps their names, one line each, and lends what they
     use of it (LAB_ENV); this holds where they meet. */
  ['rhythmlab-pure', 'the Rhythm Lab names the chosen rhythm and its rate, has a chip for every rhythm, heads the cycle panel with the chosen view and asks the page whether it plays, offers interventions in the PV loop alone, keeps its state as one object read from what was saved, with each old name a view of its field, captions the cycle panel by its view, lesion and intervention, asking the beat and phase only where it needs them, keeps, remembers and marks what a tap on a rhythm or a cycle chip chooses, deciding whether the cycle plays from the device the first time it is asked, and reaches the page only through what the page lends it, hands the diagram the chosen lesion\'s beat, asking for the engine while it is not there, paints the caption in Wiggers only when the phase turns over, mounts the monitor, the 12-lead and the cycle once per canvas, binding the chips, the drag and a tap on a lead, draws a lead\'s card with its territory, artery and what to look for, and a 12-lead only for a rhythm that has one, changes nothing it is given, every element the mounts look up is in the markup under that name, and its chips and Home button name actions the page\'s ACTIONS table calls, with no inline handler'],
  /* The fourth: "Your annotations", five functions in src/app/annotations.js, because typing repaints three
     pieces of the screen and leaves the box alone. ANNO, annoInput() and practiceAnnotated() stay in the page. */
  ['annotations-pure', 'the annotations screen draws a row for each question with a note or pencil marks, says what it carries, hands the note and the stem to FlagSet.highlight() with the page\'s e(), says which of two things no rows means, counts what matches, changes nothing it is given, and the page\'s own lines draw it, repaint it on typing with what the screen itself draws, start a quiz of what is shown and follow a tap by the attribute the row carries, and its box and buttons name actions the page\'s INPUT_ACTIONS and ACTIONS tables call, with no inline handler, and its wiring is the module\'s: typing keeps the words and repaints the list, the count and the button, the way in clears what was typed, Practise is a shuffled quiz of the rows shown, and a tap on a row jumps to its question'],
  /* The fifth: the report a mock block ends on, one builder in src/app/mockreport.js. mockReview(), which two of
     its buttons name, stays in the page. */
  ['mockreport-pure', 'the mock report gives the grade\'s percent with its colour, words and ring at 80 and 60, the counts, the time in the three ways a block can end, the flags against the Flagged list as it is now, the three slowest, a row for each chapter weakest first, offers what there is to learn from only when there is something, reads two names of the state and changes nothing, the page\'s own line over the real MockExam grades a block as the arithmetic says, and its buttons name actions the page\'s ACTIONS table calls, with no inline handler; and its wiring, moved from the page, opens the report only when one is kept, and reviews the missed or every question the bank still has on the quiz screen with the answers given, over an env of ten names the page lends'],
  /* The sixth: the topic search, its builder with hl() and snippet() in src/app/search.js. What is typed, the
     search, its timer and the handlers its markup names stay in the page. */
  ['search-pure', 'the topic search marks the words typed in text escaped first, quotes the part of a question where one is found, offers topics before anything is typed, counts and lists the matches with their chapter, flags, figures, stem and right answer, has a chapter choice, Quiz these and Clear, reads three names of the search and changes nothing, the page\'s line over its own helpers draws a search, and its controls name seven actions the page\'s ACTIONS, INPUT_ACTIONS and CHANGE_ACTIONS tables call, each from the table for its event, with no inline handler; and its wiring, moved from the page, searches, waits 160 ms for typing, keeps the caret, opens once, warms the index and quizzes the matches, over an env of ten names the page lends'],
  /* The seventh: the Study screen, its builder with arc() and examLeftText() in src/app/study.js, and since E1 part 5b
     its topic runs and drawing too: StudyScreen.build works the runs out first into STUDY_RUNS.shown, which startRun()
     reads; the page keeps buildStudy() and topicRunsNow() as one line each and _runsKey, _runs, _runsShown as views. */
  ['study-pure', 'the Study screen draws a ring and a tile for each chapter as full as it is mastered, the review queue in its three states, the study plan with its two rings, pace, three plans and the exam date in the reader\'s days, topic runs, missed, flagged and annotated only when there are any, reads five names of the state and changes nothing, and the page works out the runs first and draws them over the real core modules; and its wiring, moved from the page, notes the review queue on the way in, starts a plan or a topic run as a review deck of what the bank still has, keeps only a real exam date, and clears the flags the Flagged card counts in two taps with a dwell, over an env of fifteen names and STUDY_STATE; and the screen\'s own state, moved from the page: the topic runs worked out again only when the bank, the count missed or the count due changes or the key is cleared, none when TopicRun throws, and drawn after they are worked out, the old names views of STUDY_RUNS and a replaced topicRunsNow() the one asked'],
  /* The eighth: the reference library, its builder and pager in src/app/refs.js. refCard() stays in the page,
     because refMore() adds a page of cards with it in place. */
  ['refs-pure', 'one note\'s card escapes its title, id, source and tags, shows eight tags and counts the rest, and nests an excerpt\'s headings under its title; the reference library shows the newest page of notes in the order given with a pager for the rest, one note on its own with the way back and the form hidden unless it is edited, Save changes and Cancel while editing, reads only how many notes there are and changes nothing, and the page\'s line draws a library through its own refCard() and the real Markdown, and its buttons name seven actions the page\'s ACTIONS table calls, with no inline handler; and its wiring, moved from the page, adds the next page in place and watches the pager, saves, edits, cancels, asks before it deletes, exports and opens the library or one note, over an env of seventeen names and the page\'s state lent through REFS_STATE; and what the library reads, moved from the page: the notes newest first as a copy, and the note looked at or null'],
  /* The ninth: the question screen, its builder with the confidence and miss rows in src/app/quiz.js. The handlers,
     and setConfidence() and setMissReason(), which repaint those rows' chips in place, stay in the page. */
  ['quiz-pure', 'the question screen shows the chapter, place and score, the question and its options before and after answering, the reveal with the commentary and peer figures where every option has one, how sure and why missed with the one chosen marked, the review ratings with when each card comes back until it is rated, home, back, flag and next or skip, the question\'s figures as cards with the one enlarged and a full-screen button beside each, reads the state it is given and changes nothing, and the page\'s line draws a review over the real FSRS and ReviewQueue, and its buttons name nine actions the page\'s ACTIONS table calls, with no inline handler; and answering and moving, moved from the page, count, log and seed an answer once with the confidence chosen before, let a failing verdict, blip or haptic go, finish a deck into the results or the mock report, and arrive at a question fresh, over an env of eighteen names the page lends; and marking the question, moved from the page, chooses or takes back a band before answering, sets or takes back a reason on the newest answer in the log, and flags or unflags on the quiz, each painted in place, over an env of seven names; and rating, moved from the page, rates an answered question once, credits a due review, schedules the card from the one it had and moves on by the page\'s nextQ(); and starting, moved from the page, says why an empty deck is empty and does nothing else, brings a saved deck back where it was left and says so in the live region, and otherwise deals a deck shuffled or in order and keeps it for resuming, each call in the order the page made it, over the env the page lends; and the figure zoom and the keys, moved from the page, enlarge and shrink a figure in place, and choose, flag and move by key, leaving a text field, Apex, an open viewer and a focused control their own keys, and the mock block its own'],
  /* The tenth: a mock exam block, its builder and summary in src/app/mock.js. The four mock helpers the ticker and the
     keys repaint with stay in the page. */
  ['mock-pure', 'a mock block shows none open, paused with the clock stopped, or the question with the clock, place, progress, answered and flagged, pace, options with the chosen one pressed, back, flag, next or hand in and a grid of the questions, and the summary of the blank and flagged before handing in, reads two names of the state and changes nothing, the page\'s line draws a block over the real MockExam, and its buttons name eleven actions the page\'s ACTIONS table calls, with no inline handler; and working the block, moved from the page, chooses and takes back, flags, moves between questions and to the summary, pauses and resumes the clock, repaints in place and takes keys, over the real MockExam and an env of nine names the page lends; and its clock, moved from the page, marks the page and puts Apex away and back, starts and stops the tick, counts only while shown, keeps every fifth tick, hands in when out of time, says five minutes and one minute once each, paints the clock and pace, and stops when the page is hidden or closed, calling its own functions by the page\'s names; and starting, resuming and handing in, moved from the page, deal a block in the page\'s order for the card\'s size, pace and chapter, take an open one up again, and hand one in once, writing what was handed in before counting any answer, then flags, history, study and the report; and the page\'s readers for a block, moved to MockExam and handed QBYID, S and POOL: a question only if the bank owns it, its chapter and place or null, seen by any route, restored only unquarantined with its options counted and a finite last start, the card\'s chapter\'s count, and the question on screen or null'],
  /* The eleventh: the Sessions screen, with the mock exam's card and the voice card, in src/app/sessions.js. What is
     inside the mock card stays a function of the page, because setMockCfg() draws it again in place; the page hands
     over its three variables as they stand at each drawing. */
  ['sessions-pure', 'the Sessions screen shows the way back to Labs, the mock exam\'s card and the voice card where the browser can speak and listen: a block in progress with how far it is, resume and a discard that asks twice, or the sizes, paces and chapters to set one up with the chosen ones pressed, the start button, and the last block\'s score as the way to its own report, reads three names of the state and changes nothing, and the page\'s lines draw it over the page\'s own setMockCfg() and the real MockExam, and its controls name eight actions the page\'s ACTIONS and CHANGE_ACTIONS tables call, each from the table for its event, with no inline handler; and its wiring, moved from the page, keeps only a size, pace or chapter it can start, draws the card again with the keyboard back on what was pressed, asks twice in five seconds to discard, and opens the screen, over an env of thirteen names the page lends'],
  /* The twelfth: the Progress screen, with its calibration, retention and mock panels, in src/app/stats.js. The page
     keeps the line that starts its survey of the figures on this device, the handlers, and the functions it hands
     over, which read its state, storage and browser. Named for the screen: verify-stats holds the record's numbers. */
  ['statsscreen-pure', 'the Progress screen shows whether progress is saved, the streak, answers, accuracy and cards due, the card for figures kept on this device, predicted retention and the week ahead, calibration by band with the pace and where the misses come from, the mock blocks handed in, the last thirty days as a line and a heat map, a ring for each chapter\'s mastery, and the reader\'s data with the pending backup\'s confirmation and the Safari tab\'s warning, reads four names of the state and changes nothing, and the page\'s line draws it over the real Calib, FSRS, ReviewQueue and MockExam and starts the survey after the paint, and its buttons name seven actions the page\'s ACTIONS table calls, with no inline handler; and its way in, its reset with its question, the confirmation of a saved backup and the start of the survey, in the order the page did them, over the page\'s STATS_ENV; and the figures card\'s count twenty-four at a time, its download six at a time with Stop and the bad replies purged, and its paint, over the page\'s OFFLINE_ENV; and export and import, each part written and said in the page\'s order, encrypted or not, refused while another runs, over the page\'s BACKUP_ENV; and the screen\'s own six, moved from the page: buildStats() surveys only standing alone, the next seven and the last thirty days stepped by the calendar, the Safari tab and the storage test safe when the browser throws, each one line over STATS_ENV; the tally printed only once they end'],
  /* The thirteenth, in parts: the home screen's three pages left one at a time into src/app/home.js, the Labs page, the
     Brain page and the Home page with the hero and the pearl. */
  ['dailyq-pure', 'the question of the day: only a whole question with no figure, the same all day, Another never the one shown, the streak by the calendar, the first answer kept, the card before and after an answer, the record kept through saveJSON'],
  ['bullseye-pure', 'the Brain door\'s bullseye: a segment per chapter round each ring, fills in proportion, a colour it cannot read falls back, drawn sharp, easing from what was shown, stopped when hidden or out of view, still with Reduce Motion'],
  ['homescreen-pure', 'the home screen\'s Home page shows the daily pearl or what it is for (its steps each named, numbered and in their family, and a key on its figure opening or scrolling it), the heart in 3D or as an illustration with its menu, the session strip and its one button, and the greeting for someone new; its Labs page shows the four labs and the six study tools with what they say of the app; its Brain page shows the brain, a neuron for each part lit by how well it is remembered, the chosen one\'s info, the gauge and figures, and a row for each chapter; each reads only what it should and changes nothing, and the page\'s lines draw them, the Home page over its own pearl and greeting with the reading flag set as it draws, the Brain page over the real FSRS and BrainMap with the info read after the art lays the brain out; and the greeting and the welcome, moved from the page: the hour\'s greeting, the welcome counted dismissed when the store cannot be read, and offered only to someone with no cards and no reviews, over HOME_ENV; and the Brain page\'s own, moved from the page: the neurons over BRAIN_PER, the layout laid out again only when what a neuron shows changes or it is cleared, brainArtL a view of it, over BRAIN_ENV; and Home\'s own, moved from the page: the pearl picked once and kept, none with no notes, the reading decided before the kit is made, atlasReading, pearlCurrent and pearlPicked views of HOME_STATE, over HOME_ENV; and the E1 panel\'s count of screens held to the shell map\'s'],
  /* Last of the screens table: the Apex panel's markup, in src/app/apexpanel.js. buildAI() stays the page's, because
     it reads what was being typed and where the panel was scrolled, puts the markup in, wires the chat and the avatar,
     and keeps the figures' memo; the module is handed that memo's answer and the head already drawn. */
  ['apexpanel-pure', 'the Apex panel shows its head with what Apex answers from or about and its four buttons, the setup where there is no key to call with, the thread with each reply as it went or what Apex can do, the dots while a reply is written, what the reply drew on for this thread only, the figures from those notes open or shut, the prompts that apply, the box, Send or Stop and what it is powered by; each part reads only what it draws with and changes nothing, and the page\'s lines draw it over its own helpers, prompts, providers and markdown, finding the figures once per reply, and keeps the place the reader had scrolled to, writing it only when it changes; and, moved from the page, the actions on this device (the session\'s asks first in the tray on a question, every pill disabled while Apex writes) and the tool chips, each byte for byte as the page drew them'],
  /* The 12-lead's paper. verify-leads covers the morphology and reaches ECG12
     in three of its checks; what a fellow MEASURES on — a millimetre, a big
     square, 0.04 s — had nothing on it, and needed a browser to reach. */
  ['ecg12-pure',   'a big square is 0.2 s, on every canvas the panel is given'],
  /* The only diagnostic a fellow standing in front of a broken deployment
     has. It said one sentence for every failure and that sentence was right
     for one of them; the wrong one cost an evening. */
  ['loader-pure',  'a splash that cannot load the bank says which failure it was'],
  /* The split build is assembled from two inputs produced by two different
     commands, and until now nothing checked they were the same build. A
     rebuilt single file split against a stale content/ gave a dist/ whose
     shell was new, whose bank was old, and whose three build stamps all
     agreed with each other — so every existing guard passed over it. */
  ['provenance-pure', 'a split build cannot be half of one build and half of another'],
  /* The five pairings a deploy can leave behind. One of them — a new shell
     against an app.js too old to carry a stamp — walked straight through the
     check meant to catch it, because the guard against a ReferenceError had
     become a guard against the test. */
  ['swupdate-pure', 'a deploy landing under a running app leaves a pair that is noticed'],
  ['swlifetime-pure', 'the service worker keeps the event alive for each cache write it makes, including the refresh behind a cache hit that the network answers late'],
  ['offlineready-pure', 'Settings says ready to study offline only when this build\'s worker has stored what the app needs and a bank is on the device: a controller alone, another build\'s worker, a refused install or a stored sign-in page is not ready, missing artwork is reported apart, and a failed registration is kept'],
  ['dailyretention-pure', 'the Worker\'s daily counter keeps seven UTC days, swept once a day after a request is counted, a failed sweep refusing no one and tried again; at any retention today\'s row and one dated ahead stay, and the cap still refuses after a sweep'],
  ['releaseevidence-pure', 'release evidence is judged against the release it certifies: another target, project or commit, a failed job or stage, an unhashed file or a public run that read a private input is NOT CERTIFIED; a missing or skipped job or stage, unknown coverage or no known-good version is INCOMPLETE; a public pass never certifies a private release'],
  ['hover-pure', 'no :hover rule in any stylesheet the pages ship applies where a device cannot hover, so a tap leaves no hover style behind'],
  ['gnav-pure', 'the header\'s capsule shows where it should, lights the right section, is no tab bar, takes over only the back buttons it covers, and the page keeps it in step'],
  ['cssvars-pure', 'every var() with no fallback in the stylesheets the pages ship names a custom property something defines, or one listed as waiting for a decision; and every custom property declared on the page itself is declared in tokens.css'],
  ['hexcolours-pure', 'a hex colour goes in a token, not in a rule or a script: no file holds more than the table says, and the review ratings are tokens'],
  ['labactivity-pure', 'what was last done in the Labs, from the records the Practice Lab, a mock block and Echo Studio each keep: a line each, the newest day first, when it was by the calendar, and nothing from a record that is not whole or a day that has not come'],
  ['figcalipers-pure', 'the time calipers of the figure viewer: a large box is 200 ms, marked one or five, a time to the nearest 10 ms, a rate only where it could be one, nothing before a scale is set, and their button where the page lends them'],
  ['strikeout-pure', 'an option held, or pressed with Shift, is ruled out in the quiz and in a block, a tap on it only puts it back, a tap or a scroll is not a hold, it is kept with the session and never stored, and an answer given wrong says when the right one had been ruled out'],
  ['sizes-pure', 'a size, a space or a corner goes in a token, not in a rule: none is typed where a token has its value, each token has one value, and the typed ones left only get fewer'],
  ['cssstates-pure', 'a dark token reaches Auto on a dark device, and an element that drops its outline shows keyboard focus another way'],
  /* The stylesheets use CSS that iPadOS 13.4, the floor, does not read, and an older Safari does not stop at it: it skips the declaration, the whole rule or
     the whole @media, and says nothing. ipad-pure holds the script to a list; this holds every property, function, unit, pseudo-class, at-rule and
     media feature the stylesheets use to a table of the first Safari that reads it (tests/css-floor-table.json), and what the table says is done about
     one that is newer, where it can be read from the text. */
  ['floor-css-pure', 'every CSS feature the stylesheets use is in the table of what iPadOS 13.4 reads, and one that is newer has the fallback its row says: a companion @supports not rule, an older value before it, a list that is split, or no use at all'],
  /* Two facts that were true when an audit looked and had nothing holding
     them that way: four native dialogs, all deliberate, and no icon-only
     button without an accessible name. Written down where they fail. */
  ['ui-pure',      'no native dialog arrives unmeant, and an icon is not a name'],
  ['refscheck-pure','the corpus checker holds every floor it claims, and reads before reporting'],
  ['echo-pure',    'the echo tables point at what exists, and the arithmetic is the arithmetic'],
  ['echoui-pure',  'Echo Studio computes only what was measured, and restates no cutoff'],
  /* The heart its live picture draws, and the scan of it (src/core/echoheart.js, echoscan.js, echosigns.js). */
  ['echoheart-pure', 'the heart Echo Studio draws is the app\'s own circulation engine\'s; what is measured on it is graded as the tables beside it say, and an area worked out is the one the engine was given; a narrowed valve is drawn to scale; each line of what to look for has its sign, inside the picture; and the scan shows it: fluid round the heart in tamponade, a shadow behind calcium, a jet back into the atrium, a wall between the pulmonary artery and the left atrium, walls and valves brighter than the cavities, and four-chamber colour kept off the sector edge in early filling'],
  /* Echo Studio's wiring, out of the shell (docs/ROADMAP.md, E1): the three listeners the page puts on the document for
     it, and the repaint of its results, in src/app/echoscreen.js. */
  ['echoscreen-pure', 'a tap on an Echo tab or disease chooses it, draws the screen and puts focus back on it, the arrow keys, Home and End move focus along the tabs, typing keeps a finite number or forgets the field and repaints the results alone, and the page installs the listeners once from a module written after the two it lifts; the screen is EchoUI\'s once it is there, and before, the split build\'s file is loaded once, the screen drawn again when it is in if the page is still on Echo, and a failed load is said, taken out, and tried again on the way back in'],
  ['echovolume-pure', 'the chest the Echo Studio simulator scans: a baked skin, ribs and lung, and a solid heart with the sizes, valves and speeds of the one the Reference tab draws; every view starts on the skin between the ribs and shows its chambers the right way round; bone, lung and a lifted probe stop the beam; continuous wave reads low off the jet; and the cue leads to each view'],
  ['echo-kernel-pure', 'Echo Studio formula validity, Doppler Nyquist wrapping, the stepwise circulation driver, and hybrid baked or live beats'],
  ['echo-cath-pure', 'Echo Studio cath-lab pressures from Circulation, the Tier 1 registry, and the offline teaching snapshot'],
  ['echoblind-pure', 'an unknown heart is a fair question that nothing on the screen gives away, what is said to settle it is true of the heart the engine drives, and each Doppler sample reads every heart (src/core/echoblind.js)'],
  /* Run on worker threads: the engine once for each version of each heart. */
  ['echoversions-pure', 'every version of each unknown heart is what the engine gives, a patient its lesion is taught with, and in its heart\'s grade: the right ventricular pressure taught is the engine\'s within 10 mmHg, and the aortic leak\'s half-time is clear of 200 ms however it is read'],
  ['echostudy-pure', 'a heart named wrongly is scheduled by FSRS and comes back, one named rightly early does not move, and the heart offered beside a question comes from its topics or its chapter and never its text (src/core/echostudy.js)'],
  ['wigglabels-pure', 'the cardiac cycle\'s curve names stand clear of one another and of the curves, in every condition and width'],
  ['heldback-pure', 'questions set aside for the last month are dealt by nothing before it, and then sat as one block'],
  ['circuit-pure', 'the Circuit: ten stations by the clock, a bell, no going back, every mark scheme whole, and what was missed said at the end'],
  ['murmur-pure', 'an answered question offers the sound its topic names, by its tags alone, played only when asked and stopped when left'],
  ['tagtopics-pure', 'the topics worked out for a bank on its owner\'s machine: what is sure and what is asked, that the owner\'s word is kept, that nothing of a question is written or printed, and that the build uses only what is sure or said, from beside its own source (scripts/tag-topics.js)'],
  ['echo-sound-pure', 'Echo Studio heart sounds timed to the picture beat, with murmurs only in the valve window that makes them'],
  /* The three above stop where strings become a document. This one starts
     there: it cuts Echo out of app/ into a scaffold and drives the result, so
     the glue, the delegated listeners and the caret are held rather than
     argued about in a comment. It needs no build — see its header for what
     that buys and what it costs. */
  ['echo',         'Echo Studio routes, delegates and keeps the caret where it was'],
  ['echoview',     'Echo Studio\'s live picture, in the app: drawn as sharp as the screen, it keeps time and its buttons, the slider and a finger stop and move it; a diagnosis changes the heart on it and a sign is found on it; it asks for no frame when it is stopped, out of sight or on another screen; it starts still with Reduce Motion on; on an iPad either way up it stays in sight while its signs are read; at 1180×820 the mode, speed and stop keys are on the first screen, with Getting this view wide enough to read, and a short landscape window keeps a usable picture'],
  ['echosim',      'Echo Studio\'s Simulator, in the app: a patient and a machine are drawn and the heart beats; a finger, the arrow keys and the sliders move the probe and the picture with it; Show me holds every view; Freeze, another tab and a hidden page ask for no frame; a new diagnosis keeps the probe; it says so without WebGL or when the patient does not load; and on an iPad and a phone it fits, with 44 px controls that Apex does not cover'],
  /* Needs no build: the repository's own physio, coronaryTree and wiggers in
     a real browser, measured for the physiology the view is there to show. */
  ['coronaryview', 'the Coronary view draws the left bed collapsing in systole, on one scale'],
  /* Needs no build: the shipped ambient block, cut out of app/ into a
     scaffold, with the repository's own Heart3D, ECG12, Wiggers and
     LivingDiagram. */
  ['ambient',      'the Living Diagram waits, stays off the quiz, wakes without a click-through, frees its GL'],
  /* Search your notes: the ranking, quoting and marking in pure Node (with the
     proof that its four anchors are echo's own output), then the patched
     screen driven in a browser over a scaffold, the way echo is. */
  ['notesearch-pure','a note titled with the words is found first, quoted and escaped'],
  /* The notes search's screen, out of the shell and out of NoteSearch (docs/ROADMAP.md, E1): its markup, its two
     listeners, the repaint of its results and the way in, in src/app/notesearchscreen.js. */
  ['notesearchscreen-pure', 'the notes search draws, over the real NoteSearch, how many notes there are before two characters are typed, that none matched naming the query, or "1 note" and "2 notes" with a button for each, every word of a note, its id and the query escaped, and an open note whole through md() in place of the list with a way back; typing in the notes search keeps the query as typed and repaints the results alone, a tap on a note or inside its card opens it and the way back opens none, each drawing the screen again at its top, the results are NoteSearch\'s over the shelf with the page\'s ranker and escape, the way in opens no note, and the page draws it with buildNoteSearch() and installs the listeners once from its own section; and the notes to search, moved from the page: those handed, or none'],
  ['heartbake-pure', 'the heart is loaded from a mesh baked at build time, value for value, and any other copy is refused'],
  /* The seeded notes' pearls, found at build time: exactly what the search finds,
     no note text in the table, and any entry that does not fit is searched afresh. */
  ['pearlbake-pure', 'the pearls found at build time are the ones the search finds, and an entry that does not fit is searched afresh'],
  ['refsmerge-pure', 'a reference unit adds only sections that are new and high yield, and what it writes splits back into notes'],
  ['phrase-pure', 'a note holding the query\'s words in the query\'s order outranks one holding them scattered; questions, one-word queries and stubs rank as before'],
  ['indexwarm-pure', 'the search index built a slice at a time is the index built at once, is cut into slices, is finished by a search that cannot wait, and is dropped when a note changes'],
  ['olderacc-pure', 'an older ACC bank\'s questions parse in each layout, keep their answer or are left out, skip what the bank has, and print no word of it'],
  ['corpus-pure', 'the synthetic extraction corpus prints exactly what its truth says, the same for the same seed, and its scorer counts each kind of extraction error, wrong keys first'],
  ['extract-pure', 'extraction refuses an id that could leave figures/, bytes that are not the image their mime claims, and damaged base64 — and a refusal leaves the last good content/ untouched'],
  ['bankpack-pure', 'the code-only deploy\'s package: packed, read back through the page\'s own reader and checker, and every bad package refused, naming why'],
  ['bankstore', 'the code-only deploy in a browser: import screen with no bank and no request to content/, a refused package changes nothing, a good one launches the app, a replacement is atomic, a normal build unchanged'],
  ['offline', 'the public build\'s worker in a browser: Settings says saving while the install waits, not ready when it was refused, ready once saved again, ready offline after closing with the server gone, not ready under another build\'s worker, and ready again on reconnecting'],
  ['nosend', 'nothing leaves the device unasked: behind a deny-by-default transport, boot, a refused import, the import, a review, a backup restore, offline and reconnect send only GETs for the deploy\'s own files, no seeded marker reaches any request, nothing is queued, and the identity lookup runs only while Settings is open'],
  ['devtools-pure', 'each build in its own workspace, suite tags read from the code, a JSON report with no output text, doctor, and a clean that cannot reach the export'],
  ['testpublic-pure', '`npm test` runs every suite CI runs, pure and browser, from the workflow\'s own list — a failure, a missing file or a missing browser fails it, and a pure-only run says what it left out'],
  /* scripts/suite-cache.js and scripts/trace-inputs.js: npm test reuses a
     browser suite's pass when everything the run read is identical, and never
     otherwise. Held in bare node, on invented suites in a temporary folder. */
  ['suitecache-pure', 'a browser suite\'s pass is reused only when nothing it depended on has changed — the suite, the files it and its children read, the build it was handed, the variables its source reads, the day, the tools — and a failure, or a run the tracer cannot vouch for, is never kept'],
  /* scripts/ci-changes.js: a pull request skips a browser job only when every
     changed file is known not to reach it, and anything doubtful runs both. */
  ['cichanges-pure', 'a pull request skips a browser job only when none of its files can reach it, and a failed decision runs both'],
  /* scripts/shard.js and scripts/browser-done.js: the browser jobs' shards run
     every suite once, and the one required check fails on any shard that did not pass. */
  ['shard-pure', 'every suite of a sharded browser job runs in exactly one shard, each step only in its own, and browser-done fails on a failed, cancelled or unexplained skipped job'],
  ['record-pure',    'the counts record is written only from a run where every registered suite ran and passed, and keeps nothing that is no longer a suite'],
  ['suitetime-pure', 'a suite that runs far past its recorded time is stopped and named with the section it was in, and every section is timed'],
  /* The browser half of floor-css-pure. It makes the features that have a fallback unknown to the engine, the way an older Safari does not know
     them, and compares what the app draws with what it draws as it ships, and with the fallbacks laid over the features. Needs the built page. */
  ['floor', 'with the features that have a fallback made unknown, nothing in the app moves, resizes or loses a ground, a border or a text colour, and each @supports not rule gives an element what the rule it stands in for would have'],
  ['glass', 'neutral controls turn to glass, colours that mean something do not, and High contrast and reduced motion are left alone'],
  ['refimgdefer-pure', 'the note figures load after the home screen has drawn, one unit at a time, the pearl\'s first'],
  ['stripcomments-pure', 'the split build ships src/\'s modules without their comments, and every one still compiles and behaves'],
  ['cssdocs-pure', 'the split build omits CSS documentation while preserving strings, URLs and token boundaries'],
  ['notesearch',   'the notes search opens, keeps the caret, and opens a note with its figures'],
  ['book', 'the reader\'s own textbook in the app: added through the file picker, searched with the caret kept, by everyday words and by meaning, its pictures drawn and opened from a second file, there after a reload with the connection cut, sent nowhere, kept through a damaged file, gone once removed, and searched all the same where the browser keeps nothing'],
  ['searchwarm',   'the search index is not built at boot, is built in slices when the search screen opens, a query or a note written while it is built is not lost to it, and the screen\'s chips, Clear, box, chapter, rows, Quiz these and Home do what they say when tapped, typed in and chosen from'],
  /* Retrieval quality as a number rather than an impression. It exists because
     the adoption plan gated a MiniSearch swap on "measurably better recall"
     and nothing could measure either side. */
  ['retrieval',    'the library still finds the right note, and prose queries stay its best case'],
  /* The scheduler against an implementation that is not ours. Its 46 checks
     were all written by the hand that wrote the code, which catches typos and
     regressions but never a formula transcribed wrongly from the paper. */
  ['oracle',       'our FSRS agrees with ts-fsrs on our own weights, everywhere but the one cap we chose'],
  /* The two hearts the app shows are now one photograph, and the panel that
     reads the long answers can take the whole page. */
  ['heroart',      'the home hero beats on the rhythm, and the home screen spends no WebGL'],
  ['apexpage',     'Apex can take the whole page, and a numbered list stays numbered'],
  ['resume',       'a chapter you left is the chapter you come back to'],
  ['figsharp',     'no figure is drawn wider than the pixels it has'],
  ['heartreuse',   'navigating the app does not spend WebGL contexts'],
  ['flushguard',   'a reply can be stopped, and the last chunk is painted however the stream ends'],
  /* What the result cache learns of a page a browser loads from the repository,
     held in the engine that runs it. CI runs it in all three. */
  ['suitecache',             'the browser reports every file a page loads from disk, in the engines the result cache traces, and the cache stays off for an engine that reports none'],
  ['lab',                    'the Practice Lab inside Systole — its door opens it, a redraw keeps it and leaving stops it, the audio played is the item asked, nothing names the answer early, progress is real, and the heart map is drawn from the map'],
];

/* ── suites registered since the last full green run ──────────────────────────
   tests/test-stats.json records what a full green run measured, and nothing
   else may write it. A suite added between two such runs is therefore
   registered above and absent from the record, which is a real and temporary
   state rather than a defect — but it is indistinguishable, to a checker, from
   the defect verify-stats exists to catch: a suite registered and then quietly
   never run, showing up only as a total that is mysteriously too low.

   So the difference is DECLARED here instead of being inferred. Naming a suite
   in this list says "measured counts are pending, on purpose"; leaving it out
   says "this should already be in the record". verify-stats asserts both
   directions, and the second one is what keeps this list from rotting: an
   entry that IS in the record fails, so a name cannot be parked here to
   silence anything — the next full run forces its removal.

   Nothing is fabricated to clear it. Writing a measured count here by hand
   would mean also inventing the --pwa figure and the CI subset total, which is
   exactly the hand-maintained arithmetic that made verify-stats necessary.

   EMPTY, which is the state it should normally be in — and every time it
   has been emptied, it was a full green run that did it rather than anybody
   deciding it looked untidy. It held fourteen names for weeks, every suite
   added while the only machine that could run the full thing was not being
   run; the first full green run wrote all fourteen at once. It then filled
   again with eleven — focus, figfade-pure, palette-pure, herorhythm-pure,
   refimg-pure, shellanchor-pure, pencil-pure, refscheck-pure, echo-pure,
   echoui-pure and echoanchor-pure — which the green run of 2026-09-22
   measured. If it fills to fourteen again, that is the same gap reopening.

   Add a name when you register a suite; empty it AFTER the run that measures
   it, never before.

   Emptied a third time by the green run of 2026-09-22 on 28f4e5c, which
   measured the four that had been waiting — livingdiagram-pure,
   conductionwave-pure and coronarytree-pure from the Conduction Wave branch,
   and echo.

   Emptied a fourth time by the green run of 2026-09-25 on the owner's Windows
   laptop, which measured the twenty-one that had been waiting: notesearch-pure,
   notesearch, coronaryview, ambient, and the seventeen Memorizer suites. That
   run predates memorizer-pack-pure, which master registered meanwhile.

   Emptied a fifth time by the full green run with --pwa on the owner's
   Windows laptop at 9f57fa2 (recorded in 6c3bd7a: 4951 checks across 114
   suites, 133 on the split build), which measured the three that had been
   waiting: memorizer-pack-pure, heartbake-pure and stripcomments-pure.

   Emptied a sixth time by the full green run with --pwa on the owner's
   Windows laptop at 43b53db (5088 checks across 118 suites, 133 on the split
   build), which measured the four that had been waiting: refimgdefer-pure,
   glass, refsmerge-pure and phrase-pure.

   Emptied a seventh time by the full green run with --pwa on the owner's
   Windows laptop at 491e183 with the older ACC bank merged (681 questions,
   173 figures; 5229 checks across 119 suites, 133 on the split build), which
   measured the one that had been waiting: olderacc-pure.

   Emptied an eighth time by the full green run with --pwa on the owner's
   laptop at 573e571 (5387 checks across 123 suites, 134 on the split build),
   which measured the four that had been waiting: extract-pure, bankpack-pure,
   bankstore and testpublic-pure.

   Emptied a ninth time by the full green run with --pwa on the owner's
   laptop at 9a647f9 (5432 checks across 124 suites, 134 on the split build),
   which measured the one that had been waiting: devtools-pure (38 checks).

   Emptied a tenth time by the full green Chromium run on the owner's laptop at
   654315d (6447 checks across 147 suites), which measured the 23 that had been
   waiting. That run's --pwa step stopped at the stats suite, which found this
   prose stale against the record the same run had just written, so the
   split-build figure (134) is carried over from the ninth emptying and was
   not re-measured.

   Emptied an eleventh time by the Systole-only green Chromium run on the
   owner's laptop at 7252e87 (5970 checks across 149 suites, the Memorizer
   half kept from the tenth emptying), which measured the seven that had been
   waiting: topicrunscreen, voicescreen, examdate, studyvisuals, icons-pure,
   cichanges-pure and record-pure. That run's --pwa step did not start
   (build-pwa found content/ extracted from a different build), so the
   split-build figure (134) is carried over again and was not re-measured.

   Emptied a twelfth time by the Systole-only green Chromium run with --pwa on
   the owner's laptop at 35a2086, two suites at a time (5986 checks across 150
   suites, the Memorizer half kept from the tenth emptying), which measured
   the one that had been waiting: suitetime-pure. The split build was measured
   by this run for the first time since the ninth emptying, and came to the
   same 134.

   Emptied a thirteenth time by the Systole-only green Chromium run on the
   owner's laptop at c324c21, three suites at a time (6930 checks across 152
   suites, the Memorizer half kept as recorded at 28a8df4), which measured the
   one that had been waiting: pearlbake-pure. The split-build figure is still
   134; the record does not say whether this run measured it again.

   Emptied a fourteenth time by the full green Chromium run with --pwa in a
   cloud container at ec92df9, one suite at a time (14087 checks across
   260 suites), on a build whose bank, figures and notes were carried over
   from the owner's own built app. It measured the 102 that had been waiting,
   and the split build again: 198. */
/* The complete Systole family run at 391f7c5 also measured reader-assets-pure. */
const PENDING_RECORD = ['apex-cases-pure', 'apexcontract-pure', 'refstore-pure', 'echoheart-pure', 'echoview', 'echovolume-pure', 'echosim', 'echo-kernel-pure', 'echo-cath-pure', 'echoblind-pure', 'echoversions-pure', 'echostudy-pure', 'wigglabels-pure', 'heldback-pure', 'circuit-pure', 'murmur-pure', 'tagtopics-pure', 'sizes-pure', 'strikeout-pure', 'figcalipers-pure', 'labactivity-pure', 'echo-sound-pure', 'medicalterms-pure', 'apex-retrieval-pure', 'apexlocal-pure', 'book-pure', 'book'];

/* ── suites deleted since the record was last written ───────────────────────
   The mirror of PENDING_RECORD. A suite removed from the registry is still in
   tests/test-stats.json until a green run rewrites the record
   (scripts/record.js drops unregistered names), and until
   then verify-stats would read it as the record holding something that is no
   longer a suite. Naming it here says that is on purpose. Checked in both
   directions like PENDING_RECORD: a name here must still be in the record and
   must not be registered, so the next write forces it out of this list. */
/* The passing Memorizer family run at 9bcb827 removed the retired Claude
   entries. Systole's active counts still come from its previous green run. */
/* homeprog went with the progress bar it checked: the owner took the bar off Home, and the Brain page's gauge, which
   carries the same two numbers, is held to its claims in verify-home. */
/* Memorizer moved to its own repository (drfahadkhan477-lab/Memorizer, copied
   from this one at 396a465), and its suites with it: those below that start
   memorizer, and two that held Memorizer's code from here —
   reader-assets-pure (the pinned readers only Memorizer's suites load) and
   study-file-check (what Memorizer's import would say of a study file). Their
   counts stay in the record, untouched, until the next green run rewrites it
   and drops them; verify-stats leaves them out of every number it holds the
   prose to meanwhile. */
const RETIRED_RECORD = [];

/* ── the suites that must have the machine to themselves ──────────────────────
   --jobs runs suites concurrently, which is free for a suite that asserts on
   what is on screen and dishonest for one that asserts on how long something
   took. Four browsers competing for four cores make every wall-clock number
   larger and every animation advance smaller; a suite measuring those would
   fail for a reason that has nothing to do with the build.

   So these run alone, with the pool drained first, whatever --jobs says. Each
   is here because of a specific assertion, named — not because it felt risky:

     stage0       ok('launches without stalling', launchMs < 5000)
     physio       the cursor's advance over 600ms of wall clock, at 68 bpm
     splash       fixed waits for the splash sequence to have finished
     splash-heart the same, for the heart's own animation
     heroart      twenty mount/destroy cycles against the 16-context cap
     heartreuse   twenty navigations against the same cap

   heroart and heartreuse are here for a resource the driver shares between
   processes rather than for a clock.

   AND THREE MORE THE OWNER'S LAPTOP FOUND, which this machine did not:

     home         viewport sweeps with a five-identical-frames settle
     figsharp     waits for 55 ref figures to DECODE, 20s cap
     chatfigs     the same, for the figures under an Apex answer

   All three passed on that machine run serially and failed under --jobs 3 —
   home "did not report" after 170s, figsharp reported "0 of 55 placed" with
   every image still undecoded. They are not measuring a clock; they wait on
   work the browser does off the main thread, and three browsers sharing the
   cores starve exactly that. The tell was the wall time: that run went 23.6 min
   serial to 24.2 min at --jobs 3, so the parallelism bought nothing there and
   cost three suites to do it.

   Everything else in the registry asserts on content, geometry or arithmetic,
   and was verified to give the same result under --jobs 3 as it does alone —
   that comparison is the evidence, not this list. */
/* Backup restores and reloads a cold database with bounded open waits. The
   integrated two-worker run failed its image reload once, while the isolated
   unchanged suite passed all 131 checks. Keep that persistence measurement
   clear of other browser work, as the rendering budgets below already are. */
/* inksave counts what the page writes against the page's own timers, a pause of 900 ms and a ceiling of 10 s, and a loaded machine can hold
   a suite past them between one stroke and the next. */
const SERIAL = new Set(['stage0', 'physio', 'splash', 'splash-heart',
                        'heroart', 'heartreuse', 'home', 'figsharp', 'chatfigs', 'backup', 'inksave']);

const argv = process.argv.slice(2);
const flag = n => argv.includes(n);
const opt = (n, fb) => { const i = argv.indexOf(n); return i > -1 && argv[i + 1] ? argv[i + 1] : fb; };
const list = v => (v ? v.split(',').map(s => s.trim()).filter(Boolean) : []);

if (flag('--help') || flag('-h')) {
  console.log(`Usage: node scripts/verify.js [build/systole.html | URL] [options]

  --only <names>         Run these comma-separated suites
  --skip <names>         Exclude these comma-separated suites
  --tag <tags>           Select pure, browser, build, serial or laptop suites
  --engine <engine>      Select chromium, webkit or firefox
  --jobs <N|auto>        Set parallel workers; serial suites still run alone
  --suite-timeout <N>    Set the per-suite limit in minutes (0 disables it)
  --report-json <file>   Write counts and timings without suite output
  --no-record           Preserve the existing recorded test counts
  --reuse               Reuse a browser suite's pass when nothing it read has
                        changed (printed REUSED; such a run writes no counts)
  --bail                Stop at the first failure
  --pwa                 Build, serve and verify the split build
                        (with --only pwa, and no other suite)
  --list                List suites and their tags
  --help, -h            Show this help without starting verification
`);
  process.exit(0);
}

const VALUED = ['--release-progress', '--only', '--skip', '--engine', '--tag', '--report-json', '--suite-timeout', '--jobs'];
const SWITCHES = new Set(['--bail', '--pwa', '--list', '--no-record', '--reuse']);
const positional = [], seenOptions = new Set();
const argumentError = message => {
  console.error(`${message}\nUse --help to see verification options.`);
  process.exit(2);
};
// Reject malformed options before list/build/browser setup. Silently ignoring
// a typo or defaulting a missing selector can start a much larger run.
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (VALUED.includes(arg)) {
    if (seenOptions.has(arg)) argumentError(`${arg} was specified more than once.`);
    const value = argv[i + 1];
    if (!value || !value.trim() || value.startsWith('--')) argumentError(`${arg} requires a value.`);
    seenOptions.add(arg);
    i++;
  } else if (SWITCHES.has(arg)) continue;
  else if (arg.startsWith('-')) argumentError(`Unknown option: ${arg}`);
  else positional.push(arg);
}
if (positional.length > 1) argumentError('Only one target path or URL is allowed.');

const { tagsOf } = require(path.join(ROOT, 'tests', '_targets.js'));
const { mergeRecord } = require(path.join(ROOT, 'scripts', 'record.js'));
const { limitFor, sectionClock, slowest, stop, watch, spawnLimited, fmtMin } = require(path.join(ROOT, 'scripts', 'suitetime.js'));
/* `laptop`: a suite no CI job runs, so only a machine with the export ever
   does. Everything else GitHub runs on every pull request, on the synthetic
   bank or with no build at all, which makes `--tag laptop` the short routine
   run and the full registry the occasional one that writes the record. */
const { ciSuites, readShardWorkflow } = require(path.join(ROOT, 'scripts', 'test-public.js'));
const CI_SUITES = ciSuites(fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'verify.yml'), 'utf8'), readShardWorkflow(ROOT));
const tagsFor = n => tagsOf(n).concat(SERIAL.has(n) ? ['serial'] : [], CI_SUITES.has(n) ? [] : ['laptop']);
if (flag('--list')) {
  console.log('\nSuites, their tags, and what each defends:\n');
  for (const [name, claim] of SUITES) console.log(`  ${name.padEnd(14)} ${('[' + tagsFor(name).join(',') + ']').padEnd(18)} ${claim}`);
  console.log(`\n  pwa            the Stage 1 split build over HTTP — needs a server, so:`);
  console.log(`                 node scripts/verify.js --pwa\n`);
  process.exit(0);
}

/* A PATH OR A URL. Every suite already takes either — `file://` is just how a
   path reaches them — and the split build can only be driven over HTTP,
   because a fetch() will not cross file:// origins. Until now this file
   resolved the argument as a path unconditionally, so the only way to run the
   registry against a served build was --pwa, which runs one suite.

   That mattered the first time WebKit was pointed at the single file: the
   44 MB of inline base64 takes WebKitGTK about 150 seconds to parse, so every
   suite paid a 150s floor and a 5-second launch budget measured the container
   rather than the app. The same suites against dist/ over HTTP load a 731 KB
   shell — which is also what actually goes on the iPad. */
const rawTarget = positional[0] || path.join(ROOT, 'build', 'systole.html');
const TARGET_IS_URL = /^https?:\/\//.test(rawTarget);
const TARGET = TARGET_IS_URL ? rawTarget : path.resolve(rawTarget);
const shortTarget = TARGET_IS_URL ? TARGET : path.relative(process.cwd(), TARGET);

/* A build is needed only by suites that read one, and by --pwa. Checked once
   the selection is known (below): checked here, it refused `--tag pure` on a
   clean checkout, where the export and so the build cannot exist (found by
   review). */
function requireBuild() {
  if (TARGET_IS_URL || fs.existsSync(TARGET)) return;
  console.error(`\nNo build at ${TARGET}\n\n  Build one first:  npm run build -- path/to/your-export.html\n  or run only the suites that need none:  --tag pure\n`);
  process.exit(1);
}
/* --pwa builds dist/ from a standalone file and serves it. Handed a URL it has
   nothing to build FROM, and would be verifying whatever the URL already
   serves while claiming to have built it. */
if (TARGET_IS_URL && flag('--pwa')) {
  console.error('\n  --pwa builds the split build from a standalone file; it has nothing to do with a URL target.\n');
  process.exit(1);
}

const only = list(opt('--only')), skip = list(opt('--skip'));
/* --only pwa: THE SPLIT BUILD ALONE. pwa is not a registry suite; it is the
   --pwa phase at the end of this file. CI's split-build job runs that phase
   by itself, on a synthetic build, so a run that selects no registry suite is
   allowed when it names pwa AND asks for --pwa. Named without --pwa it would
   select nothing and run nothing, which is a usage error, so it is refused as
   one. Such a run never writes the record: not every suite ran. */
const PWA_ALONE = only.includes('pwa');
if (PWA_ALONE && !flag('--pwa')) {
  console.error('\n  --only pwa names the split build, which runs only with --pwa: add --pwa.\n');
  process.exit(2);
}
/* --suite-timeout N: minutes any one suite may run before it is stopped; 0 for
   no limit. Without it each suite gets three times its recorded time, never
   under 20 minutes (scripts/suitetime.js). */
const SUITE_TIMEOUT = opt('--suite-timeout');
try { limitFor(undefined, SUITE_TIMEOUT); } catch (e) { console.error(e.message); process.exit(2); }
const TAGS = ['pure', 'browser', 'build', 'serial', 'laptop'];
const wantTags = list(opt('--tag'));
for (const t of wantTags) if (!TAGS.includes(t)) {
  console.error(`\n  --tag ${JSON.stringify(t)} is not a tag. Use one of: ${TAGS.join(', ')}.\n`);
  process.exit(1);
}
const REPORT_JSON = opt('--report-json', null);
if (flag('--report-json') && !REPORT_JSON) { console.error('\n  --report-json needs a file to write.\n'); process.exit(1); }

/* The engine, resolved once here and handed to every suite through the
   environment. Validated before a single browser starts: a typo discovered on
   suite thirty-four, forty minutes in, is a worse way to learn you meant
   "webkit" than a refusal on the first line. */
const { ENGINES, DEFAULT_ENGINE } = require(path.join(ROOT, 'tests', '_engine.js'));
/* SYSTOLE_ENGINE IS HONOURED HERE TOO, AND IT WAS NOT.
   tests/_engine.js reads the environment, so `SYSTOLE_ENGINE=webkit node
   tests/verify-layout.js …` runs one suite on WebKit exactly as documented.
   This file read only --engine, and then handed children an explicit
   SYSTOLE_ENGINE of its own — so the same variable set in the same shell was
   silently overwritten with chromium, and `SYSTOLE_ENGINE=webkit node
   scripts/verify.js` produced a full green chromium run that looked like a
   WebKit one. A run that reports the wrong browser is worse than one that
   refuses, because nobody re-reads a green summary.

   The flag still wins when both are given: an argument is a decision made for
   this run, an environment variable is a default set for the shell. */
const ENGINE = (opt('--engine', process.env.SYSTOLE_ENGINE || DEFAULT_ENGINE) || '').trim().toLowerCase();
if (!ENGINES.includes(ENGINE)) {
  console.error(`\n  --engine ${JSON.stringify(ENGINE)} is not an engine. Use one of: ${ENGINES.join(', ')}.\n`);
  process.exit(1);
}
/* AND THAT THE BROWSER IS ACTUALLY THERE. Naming an engine the harness accepts
   is not the same as having it installed: firefox is in ENGINES and is not
   provisioned in every environment, and without this the run spawns
   fifty-four suites that each launch, each fail with
   "Executable doesn't exist at .../firefox-1495/firefox/firefox", and take
   fifteen minutes to say one thing once. Checked by path rather than by
   launching, so it costs nothing on the ordinary run.
   AND ONLY WHEN A CHOSEN SUITE NEEDS ONE. It ran before --tag and --only
   were applied, so `--tag pure` on a machine with playwright but no browser
   downloaded refused to run suites that launch nothing (found by review on
   the PR that added --tag). Called below, once the selection is known. */
function requireBrowser() {
  /* Resolved where the suites will resolve it: this checkout's node_modules,
     then NODE_PATH with the global root added below. It used to try only a
     plain require() and return quietly when that threw — so with no
     playwright at all (CI's logic job never runs npm ci) every browser suite
     was spawned to die on the same missing module, the case this check
     exists to stop. */
  let pw = null;
  try { pw = require(require.resolve('playwright', { paths: [ROOT].concat(nodePath.split(path.delimiter).filter(Boolean)) })); }
  catch (_) {
    console.error(`\n  The chosen suites need a browser, and playwright is not installed.`);
    console.error(`  install    npm ci && npx playwright install ${ENGINE}`);
    console.error(`  or         node scripts/verify.js … --tag pure   (the suites that need no browser)\n`);
    process.exit(1);
  }
  let exe = null;
  try { exe = pw[ENGINE].executablePath(); } catch (_) { return; }
  if (exe && !fs.existsSync(exe)) {
    console.error(`\n  --engine ${ENGINE}: playwright has no browser installed for it.`);
    console.error(`  expected   ${exe}`);
    console.error(`  install    npx playwright install ${ENGINE}\n`);
    process.exit(1);
  }
}
/* WHICH SUITES CAN BE POINTED AT A URL. The first version of this asked the
   wrong question: it looked for the `^https?:` guard and called that the
   answer. Three suites have that guard AND read the target off disk as text
   afterwards — verify-apex threw ENOENT, and verify-splash-heart swallowed the
   read and finished GREEN with eight checks where it has fourteen. The rule
   and the reasoning now live in tests/_targets.js, with tests/verify-engine.js
   holding them to the suites whose behaviour was actually observed. */
const { classify } = require(path.join(ROOT, 'tests', '_targets.js'));

const urlIncapable = [];
const chosen = SUITES
  .filter(([n]) => (!only.length || only.includes(n)) && !skip.includes(n))
  .filter(([n]) => {
    const f = path.join(ROOT, 'tests', `verify-${n}.js`);
    if (fs.existsSync(f)) return true;
    console.error(`missing suite file: tests/verify-${n}.js`);
    process.exit(1);
  })
  .filter(([n]) => !wantTags.length || tagsFor(n).some(t => wantTags.includes(t)))
  .filter(([n]) => {
    if (!TARGET_IS_URL) return true;
    const verdict = classify(n);
    if (verdict.capable) return true;
    urlIncapable.push(`${n} (${verdict.reason})`);
    return false;
  });

if (!chosen.length && !PWA_ALONE) { console.error('No suites selected.'); process.exit(1); }

/* Playwright is installed globally in this environment; the suites require it
   by bare name, so NODE_PATH has to point at the global root. Resolved once
   here rather than asked of every caller's shell. */
let nodePath = process.env.NODE_PATH || '';
try {
  const globalRoot = execSync('npm root -g', { encoding: 'utf8' }).trim();
  if (globalRoot && !nodePath.split(path.delimiter).includes(globalRoot)) {
    nodePath = nodePath ? `${nodePath}${path.delimiter}${globalRoot}` : globalRoot;
  }
} catch (_) { /* a local node_modules will do just as well */ }
/* The build first: with neither, "build one first" is the step that comes
   first, and it is the answer on a runner with no playwright at all. */
if (flag('--pwa') || chosen.some(([n]) => tagsFor(n).includes('build'))) requireBuild();
/* --pwa launches one too (verify-pwa), whatever the selection. */
if (flag('--pwa') || chosen.some(([n]) => tagsFor(n).includes('browser'))) requireBrowser();

/* ── how many at once ─────────────────────────────────────────────────────────
   One, unless asked otherwise: the default has to stay the arrangement every
   recorded number was produced under, so that turning this on is a decision
   somebody makes rather than something that happens to them. `auto` leaves a
   core for the parent and for whatever else is on the machine — four browsers
   on four cores is how you turn a 5s launch budget into a 6s launch. */
const CORES = require('os').cpus().length || 1;
/* SYSTOLE_JOBS is the same decision made once per machine instead of once per
   command — the checked-in default is still 1, and --jobs still wins. A value
   that is not a count is refused rather than read as 1: a machine set up to
   run fast that silently runs serially looks exactly like one that was never
   set up. Refused only when it would have been USED: it is a default, so a
   stale one must not stop a run that says --jobs for itself (found by
   review). */
const envJobs = (process.env.SYSTOLE_JOBS || '').trim();
const envJobsOk = envJobs === 'auto' || /^[1-9]\d*$/.test(envJobs);
if (envJobs && !envJobsOk && !flag('--jobs')) {
  console.error(`\n  SYSTOLE_JOBS ${JSON.stringify(envJobs)} is not a number of jobs. Use a count, or auto.\n`);
  process.exit(1);
}
const jobsArg = opt('--jobs', envJobsOk ? envJobs : '1');
const JOBS = jobsArg === 'auto' ? Math.max(1, Math.min(4, CORES - 1))
                                : Math.max(1, parseInt(jobsArg, 10) || 1);
/* SAID OUT LOUD, NOT CLAMPED. Asking for more workers than the machine has
   cores does not fail, it just makes every suite slower and starves the ones
   waiting on image decode — measured on a laptop where --jobs 3 took 24.2 min
   against 23.6 serial, bought nothing, and cost three suites. Printing the
   comparison is enough; someone who knows their machine better than this does
   should still be able to ask for it. */
/* THE FIRST LINE OF EVERY RUN ON STDOUT, and the same header the failure log
   opens with. `node scripts/verify.js > 1.txt` keeps the failing suites' FAIL
   lines, which can quote question text; leak-guard knows such a file by this
   line (its rule 1b), so a redirect has to carry it. Before this, only
   tests/last-run.log did, and a redirected run was not recognised. */
console.log(`# systole verify — ${new Date().toISOString()}`);
if (JOBS > 1 && JOBS >= CORES) {
  console.log(`\n  note: --jobs ${JOBS} on ${CORES} core${CORES === 1 ? '' : 's'}.`
    + ` Suites will contend; --jobs ${Math.max(1, CORES - 1)} or the default 1 is usually faster.`);
}

/* Longest first, so the tail of the run is not one 90-second suite finishing
   alone while three workers idle. The durations come from the last recorded
   run — the same generated file the counts live in — and an unknown suite
   sorts first rather than last, because a suite nobody has timed is more
   likely to be new and slow than new and instant. */
const PREV_SECS = (() => {
  try { return require(path.join(ROOT, 'tests', 'test-stats.json')).seconds || {}; }
  catch (_) { return {}; }
})();
const cost = n => (n in PREV_SECS ? PREV_SECS[n] : Infinity);

const parallelSet = chosen.filter(([n]) => !SERIAL.has(n)).sort((a, b) => cost(b[0]) - cost(a[0]));
const serialSet = chosen.filter(([n]) => SERIAL.has(n));

console.log(`\nVerifying ${shortTarget}`);
/* A build assembled around scripts/synthetic-export.js (CI's build) runs the
   same suites, but its counts are of invented questions; writeStats will not
   record them. Said up front so a long run does not end in a surprise. */
const SYNTHETIC = !TARGET_IS_URL && require('./synthetic-export.js').isSyntheticBuild(TARGET);
if (SYNTHETIC) console.log('  synthetic build: tests/test-stats.json will not be written');
if (urlIncapable.length) {
  /* Named, counted, and NOT quietly re-pointed at the default build. Running
     them against a different artifact than the one on the command line would
     put two targets under one summary line. */
  console.log(`  ${urlIncapable.length} suite${urlIncapable.length === 1 ? '' : 's'} cannot take a URL and are not run:`);
  for (const line of urlIncapable) console.log(`    ${line}`);
  console.log(`    (give those a file path — and note the summary below is over the rest)`);
}
if (JOBS > 1) {
  console.log(`  ${chosen.length} suites on ${ENGINE}, ${JOBS} at a time`
    + ` — ${serialSet.length} of them alone (${serialSet.map(([n]) => n).join(', ')})\n`);
} else {
  console.log(`  ${chosen.length} suite${chosen.length === 1 ? '' : 's'}, one at a time, on ${ENGINE}\n`);
}

/* WHAT WAS TESTED, taken once, before any suite runs. Asked again later it
   describes a different tree: a --pwa run writes tests/test-stats.json after
   the suites and again after the split build, so the second write, and the
   "all green" line between them, saw the first write as an uncommitted change
   and labelled a clean checkout "+uncommitted changes" (the record of
   2026-10-08 says so of a tree that was clean). Set at the top of the run
   below, where provenance() is in scope. */
let STARTED_ON = '';
const results = [];

/* ── --reuse: the result cache, for a private run ─────────────────────────────
   `npm test` stopped re-measuring what had not changed (scripts/suite-cache.js);
   this runner did not, so every private run was the whole hour again in each
   engine, and a WebKit run asked for one changed suite still measured eighty.
   --reuse asks the same cache, under the same rule: a browser suite's pass is
   reused only when everything it read is byte-identical, the build it was
   handed included (less its stamp), along with the tools, the day and the
   variables its source reads. A pure suite is always measured: they are the
   guards, and they are fast.

   This runner adds two things to the key. Its own source, as a part of the
   fingerprint, since it decides how a suite is started; and the build must be
   inside the repository, because the cache keys only files there: a build
   elsewhere would be no part of the key, and one pass would be reused for any
   build at all. So a URL target, or a build outside the repository, turns
   --reuse off and says why. CI and SYSTOLE_NO_CACHE turn it off as they do for
   npm test, and so does Firefox, which the cache cannot trace.

   A reuse is not a measurement. It prints REUSED with the time of the pass,
   counts no checks, is reported as `reused` in --report-json, and a run that
   reused anything writes no counts record (writeStats). */
const SuiteCache = require(path.join(ROOT, 'scripts', 'suite-cache.js'));
const TARGET_REL = TARGET_IS_URL ? null : (() => {
  const { relativeIn, rootsOf } = require(path.join(ROOT, 'scripts', 'trace-inputs.js'));
  const r = relativeIn(TARGET, rootsOf(ROOT));
  return r === null ? null : r.split(path.sep).join('/');
})();
let CACHE = null;
const REUSE_OFF = !flag('--reuse') ? '' : TARGET_IS_URL ? 'the target is a URL, which the cache cannot read'
  : TARGET_REL === null ? 'the build is outside the repository, so it would be no part of the key'
  : SuiteCache.disabledBy(process.env, ENGINE);
const reusable = name => !!CACHE && tagsOf(name).includes('browser') && !tagsOf(name).includes('pure');
function openCache() {
  if (!flag('--reuse')) return;
  if (REUSE_OFF) { console.log(`  --reuse: off (${REUSE_OFF}); every suite is measured.\n`); return; }
  const self = require('crypto').createHash('sha256').update(fs.readFileSync(__filename)).digest('hex').slice(0, 16);
  CACHE = SuiteCache.open({ root: ROOT, engine: ENGINE, commit: STARTED_ON, override: { verifier: self } });
  console.log('  --reuse: a browser suite whose inputs are identical to an earlier pass is REUSED, not measured.\n');
}
/* The --pwa phases, which run outside the suite loop. Recorded here so the
   report covers everything the invocation measured: without them a run whose
   split build failed reported every suite it listed as passing, and only
   exitCode said otherwise (found by review). */
const phases = [];
const phase = (name, out, status, ms) => {
  const c = require(path.join(ROOT, 'scripts', 'cause.js')).countsOf(out);
  phases.push({ suite: name, tags: ['pwa'], status: !c.reported ? 'died' : (status === 0 && c.failed === 0 ? 'pass' : 'fail'),
                checks: c.checks, passed: c.passed, failed: c.failed, unmeasured: c.unmeasured, durationMs: ms });
};
const t0 = Date.now();
/* --report-json: written on the way out, whatever the exit — a red run is
   the one most worth having as data. Names, tags, counts and times only:
   never a line of suite output, which can quote the licensed corpus (that
   is why tests/last-run.log is gitignored), and the target is named by its
   kind, not its path, because an export's file name can carry its title. */
if (REPORT_JSON) process.on('exit', code => {
  const git = c => { try { return execSync(c, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (_) { return ''; } };
  const suites = results.map(r => {
    const c = countsOf(r.out);   // a suite that died still ran what it printed
    const row = { suite: r.name, tags: tagsFor(r.name), status: r.failed === null ? 'died' : (r.ok ? 'pass' : 'fail'),
             checks: c.checks, passed: c.passed, failed: c.failed, unmeasured: c.unmeasured, durationMs: r.ms };
    /* --reuse: a pass from an earlier run, measured then and not now. */
    return r.reused ? Object.assign(row, { status: 'reused' }) : row;
  }).concat(phases);
  const doc = {
    format: 'systole-verify-report', version: 1,
    commit: git('git rev-parse --short=12 HEAD') || 'unknown', engine: ENGINE,
    target: TARGET_IS_URL ? 'url' : 'file', exitCode: code,
    selected: chosen.length, ran: suites.length,
    passed: suites.filter(s => s.status === 'pass').length,
    reused: suites.filter(s => s.status === 'reused').length,
    checks: suites.reduce((n, s) => n + s.checks, 0),
    unmeasured: suites.reduce((n, s) => n + s.unmeasured, 0),
    suites,
  };
  try { fs.mkdirSync(path.dirname(path.resolve(REPORT_JSON)), { recursive: true }); fs.writeFileSync(REPORT_JSON, JSON.stringify(doc, null, 2) + '\n'); }
  /* A report asked for and not written fails the run: automation that
     wanted the file must not read exit 0 as "it is there". */
  catch (e) { console.error(`  could not write --report-json ${REPORT_JSON}: ${e.message}`); process.exitCode = 1; }
});
let stopScheduling = false;

/* Detached suite groups need explicit cleanup when the runner is interrupted. */
const activeChildren = new Set();
const stopChildren = () => { for (const child of activeChildren) stop(child, true); activeChildren.clear(); };
process.once('exit', stopChildren);
for (const [signal, status] of [['SIGINT', 130], ['SIGTERM', 143]])
  process.once(signal, () => { stopChildren(); process.exit(status); });

function runSuite(name, claim) {
  return new Promise(resolve => {
    const t = Date.now();
    /* --reuse: asked first, and failing open, to measuring. The key names the
       suite's file and the build as the repository spells it. */
    const key = `verify-${name}`, keyArgs = [TARGET_REL];
    let prep = null;
    if (reusable(name)) {
      let d; try { d = CACHE.decide(key, keyArgs); } catch (e) { d = { reuse: false }; }
      if (d.reuse) {
        return resolve({ name, claim, reused: true, at: d.entry.result.at, saved: d.entry.result.seconds || 0,
          passed: 0, failed: 0, checks: 0, secs: '0', ms: 0, ok: true, out: '', sections: [] });
      }
      try { prep = CACHE.prepare(key); } catch (e) { prep = null; }
    }
    const base = childEnv({ NODE_PATH: nodePath, SYSTOLE_ENGINE: ENGINE });
    const ch = spawn(process.execPath, [path.join(ROOT, 'tests', `verify-${name}.js`), TARGET], {
      env: prep ? CACHE.env(base, prep) : base,
      detached: process.platform !== 'win32',
    });
    activeChildren.add(ch);
    let out = '';
    /* Where the time went (scripts/suitetime.js): each "── section ──" heading
       timestamped as it arrives, and a ceiling past which the suite is stopped
       and reported as dead in the section it was in, instead of holding the
       whole run. */
    const clock = sectionClock(t);
    const limit = limitFor(PREV_SECS[name], SUITE_TIMEOUT);
    let stopped = false;
    const cancel = watch(ch, limit, () => {
      stopped = true;
      const where = clock.current();
      out += `\nError: stopped by verify.js after ${fmtMin(Date.now() - t)} (its limit: ${fmtMin(limit)})`
        + (where ? ` in section "${where}"` : ' before its first section') + '\n';
    }, true);
    const take = d => { const s = String(d); out += s; clock.feed(s, Date.now()); };
    ch.stdout.on('data', take);
    ch.stderr.on('data', take);
    ch.on('error', e => { out += '\n' + (e && e.message || e); });
    ch.on('close', status => {
      activeChildren.delete(ch);
      cancel();
      const m = out.match(/(\d+)\s+passed,\s+(\d+)\s+failed/);
      const passed = m ? +m[1] : 0, failed = stopped ? null : (m ? +m[2] : null);
      /* Only a pass the tracer vouches for is kept; anything else forgets the
         passes that held for these inputs (scripts/suite-cache.js store()). */
      if (prep) {
        const ok = !stopped && status === 0 && failed === 0;
        try { CACHE.store(key, keyArgs, prep, { status: ok ? 'pass' : 'fail', seconds: (Date.now() - t) / 1000, startedAt: t }); }
        catch (e) { CACHE.notRemembered.push({ name: key, why: `the cache could not keep it (${e.code || e.message})` }); }
        CACHE.discard(prep);
      }
      resolve({
        name, claim, passed, failed, checks: passed + (failed || 0),
        secs: ((Date.now() - t) / 1000).toFixed(0), ms: Date.now() - t,
        ok: !stopped && status === 0 && failed === 0, out,
        sections: clock.end(Date.now()),
      });
    });
  });
}

/* One whole line per suite, written when it finishes. In serial mode the name
   still goes out first so a suite that hangs is visible while it hangs; in
   parallel mode that would interleave four half-written lines. */
/* WHY A SUITE DIED, not merely that it did.

   A suite that throws prints no summary line, so verify records "did not
   report" and that is all the table said. The reason was in the child's output
   the whole time and the filter below walked past it: it matches lines opening
   with Error, TypeError or ReferenceError, and Playwright's own failures do not
   open that way —

       page.goto: Timeout 200000ms exceeded.

   That one line is the entire diagnosis of the first WebKit run, where 34 of 68
   suites died loading the 42 MB single file, and reading it took a round trip
   through tests/last-run.log on someone else's machine.

   The extraction itself lives in scripts/cause.js, with tests/verify-cause-pure.js
   over it: the first version of it scanned from the wrong end of the output and
   reported a check's own wrapped detail as the cause of a crash. */
const { causeOf, noteOf, countsOf } = require(path.join(ROOT, 'scripts', 'cause.js'));

function report(r) {
  const head = JOBS > 1 ? `  ${r.name.padEnd(14)} ` : '';
  let said = '', note = [];
  if (r.reused && journal) {
    console.log(`${head}RESUMED  passed ${r.at}`);
    return;
  }
  if (r.reused) {
    console.log(`${head}REUSED  inputs identical to the pass of ${String(r.at).slice(0, 16).replace('T', ' ')}Z  (${Number(r.saved).toFixed(0)}s not spent)`);
    return;
  }
  if (r.failed === null) {
    /* Checks that ran before the throw are real and are lost from the count,
       so say how many rather than letting the table imply none happened. */
    const ran = (String(r.out || '').match(/^\s*PASS\s/gm) || []).length;
    said = causeOf(r.out);
    console.log(`${head}did not report  (${r.secs}s)`
      + (ran ? `  — ${ran} had passed first` : '')
      + (said ? `\n      ${said}` : ''));
    /* AND WHAT THE PAGE SAID, which the filter below cannot show: its lines
       open with none of FAIL, Error, TypeError or ReferenceError, so the first
       suite to leave a note had it written to tests/last-run.log and printed
       nowhere — evidence collected, kept, and still not read. */
    note = noteOf(r.out);
    for (const line of note) console.log(`      ${line}`);
  }
  else console.log(`${head}${r.ok ? '✓' : '✗'} ${String(r.passed).padStart(3)} passed`
    + `${r.failed ? `, ${r.failed} FAILED` : ''}   ${r.secs}s`);
  if (!r.ok) {
    /* Print only the failing lines: the full transcript of seventeen suites is
       thousands of lines, and the failures are what you came for. */
    for (const ln of r.out.split('\n')) {
      const t = ln.trim();
      /* Not the cause again: when node formats the rejection with an `Error`
         prefix the filter below matches the very line already printed above,
         and the table said the same thing twice. */
      if (t && t === said) continue;
      /* Nor anything the note already showed: the page's errors are error-
         shaped, so without this every one of them printed twice. */
      if (t && note.includes(t)) continue;
      if (/^\s*FAIL\s/.test(ln) || /^\s*(Error|TypeError|ReferenceError)/.test(ln)) console.log(`      ${t}`);
    }
    if (flag('--bail')) stopScheduling = true;
  }
}

async function runPool(list, n) {
  const queue = list.slice();
  const workers = [];
  for (let i = 0; i < Math.min(n, queue.length); i++) {
    workers.push((async () => {
      while (queue.length && !stopScheduling) {
        const [name, claim] = queue.shift();
        const r = await runSuite(name, claim);
        results.push(r);
        report(r);
      }
    })());
  }
  await Promise.all(workers);
}

const releaseKey = opt('--release-progress', '');
if (releaseKey && (JOBS !== 1 || !flag('--no-record') || flag('--reuse') || flag('--pwa'))) {
  argumentError('Release checkpoints require serial standalone verification with --no-record.');
}
const journal = releaseKey && require('./release-progress').progress(path.join(ROOT, 'build'), ENGINE, releaseKey);

async function runSerial(list) {
  for (const [name, claim] of list) {
    if (stopScheduling) break;
    if (JOBS === 1) process.stdout.write(`  ${name.padEnd(14)} `);
    const at = journal && journal.previous(name);
    const r = at
      ? { name, claim, reused: true, at, passed: 0, failed: 0, checks: 0, secs: '0', ms: 0, ok: true, out: '', sections: [] }
      : await runSuite(name, claim);
    if (journal && !at && r.ok) journal.save(name);
    results.push(r);
    report(r);
  }
}

/* The shared ones first, then the ones that need the machine quiet — so the
   serial suites are never measuring a machine with three browsers still on it.
   At --jobs 1 the two calls are the same thing and the registry order is
   preserved, which is what every previous run printed. */
(async () => {
STARTED_ON = provenance();
openCache();
if (JOBS === 1) {
  await runSerial(chosen);
} else {
  await runPool(parallelSet, JOBS);
  await runSerial(serialSet);
}
/* Back into registry order: the run may have finished them in any order, and
   a log whose rows move between runs is a log nobody can diff. */
{
  const rank = new Map(chosen.map(([n], i) => [n, i]));
  results.sort((a, b) => rank.get(a.name) - rank.get(b.name));
}
if (flag('--bail') && stopScheduling) console.log('\n  --bail: stopping here.\n');

/* ── the counts, written down rather than remembered ──────────────────────────
   README.md, docs/BUILD.md and .github/workflows/verify.yml all quote how many
   checks exist and how many CI runs. Those numbers were maintained by hand, in
   three files, and they drifted — the CI header currently claims both "the
   other 1052" and "those 1210 checks" for the same quantity, because a total
   moved and only some of the sentences moved with it. tests/verify-stats.js
   reads this file and holds the prose to it, which is only possible if the
   file is generated. So: generated here, never edited.

   Written only from a run in which every registered suite ran and passed
   (scripts/record.js), so a --skip or --only run writes nothing. It was kept
   in two halves, Systole's and the Memorizer's, each written from its own
   green run, until Memorizer moved to its own repository. A --engine webkit
   run still writes nothing: it measures a different browser. */
function writeStats(pwaCount) {
  if (flag('--no-record')) return;
  /* A reused suite was not measured in this run, and the record holds what a
     run measured. */
  const reusedN = results.filter(r => r.reused).length;
  if (reusedN) { console.log(`  counts not written: ${reusedN} suite${reusedN === 1 ? ' was' : 's were'} reused, not measured\n`); return; }
  /* A URL run measures the split build, and the numbers in the docs are the
     single-file build's. Same reason --engine webkit does not write: a true
     number about the wrong thing is still wrong in the sentence it lands in. */
  if (TARGET_IS_URL) return;
  if (SYNTHETIC) return;
  if (ENGINE !== DEFAULT_ENGINE) return;
  const file = path.join(ROOT, 'tests', 'test-stats.json');
  let prev = {};
  try { prev = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) {}
  /* Checks EXECUTED, not checks passed (results[].checks). On a green run
     these are the same number. They differ only in the one case that can still
     reach a write — verify-stats failing because the record is stale — and
     there, counting passes would record a smaller total than the same suite
     produces once it goes green, so the record would never settle.
     Seconds are a scheduling hint for the next --jobs run and nothing else; no
     check reads them. They move with the counts. */
  const out = mergeRecord(prev, results, SUITES.map(([n]) => n), {
    engine: ENGINE,
    /* 1 is one suite at a time; higher ran the shared suites concurrently.
       It changes no count — it says which arrangement produced the numbers. */
    jobs: JOBS,
    commit: STARTED_ON,
    pwaCount,
  });
  if (!out) {
    console.log('  counts not written: not every registered suite ran and passed\n');
    return;
  }
  fs.writeFileSync(file, JSON.stringify(out.record, null, 2) + '\n');
  console.log(`  counts written to ${path.relative(process.cwd(), file)}\n`);
}

/* Written before the pass/fail gate, and deliberately NOT blocked by the one
   suite whose whole job is to notice that this file is out of date. Gating it
   on green would deadlock: add a suite, verify-stats fails because the record
   does not mention it, the run is red, the record is never rewritten, and the
   only way out is to know to pass --skip stats. So a run where verify-stats is
   the only casualty still rewrites the record — and still exits non-zero,
   because the prose in three documents may now disagree with it and that needs
   a person. Run it again after fixing those and it goes green. */
/* ── what ran, said in the log's own words ────────────────────────────────────
   A run reported from another machine arrives as the summary line — "17 suites
   failing: apex, polish, splash, …" — because that is what fits in a paste.
   The failures underneath it, which are the whole content of the report, get
   scrolled past. Worse, the summary carries no provenance: a run against a
   checkout three days old and a run against the current one produce the same
   shape of sentence, and the only way to tell them apart is to notice that the
   suite count is wrong, which nobody does.

   So a failing run writes the transcript out, with a header that names the
   branch, the commit and the build it tested. That header is the part that
   matters: it makes a stale run self-identifying instead of something to be
   deduced from arithmetic.

   Gitignored, deliberately: suite output quotes note titles and stem text out
   of the licensed corpus, and that stays on the machine that built it. */
function provenance() {
  const git = c => { try { return execSync(c, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch (_) { return ''; } };
  const sha = git('git rev-parse --short HEAD') || 'unknown';
  const branch = git('git rev-parse --abbrev-ref HEAD') || 'unknown';
  const dirty = git('git status --porcelain') ? ' +uncommitted changes' : '';
  return `${branch} @ ${sha}${dirty}`;
}

/* SYSTOLE_RUN_LOG sends this log elsewhere, for the runs a suite starts on
   purpose. verify-suitetime-pure starts runs built to fail, and each one wrote
   tests/last-run.log, over the output of the last real run that failed. A
   release check's next step runs that suite early in its own run, so a failing
   step's output was gone before anyone read it, as it once was on the owner's
   laptop. */
const RUN_LOG = process.env.SYSTOLE_RUN_LOG ? path.resolve(process.env.SYSTOLE_RUN_LOG)
                                            : path.join(ROOT, 'tests', 'last-run.log');
function writeFailLog() {
  const file = RUN_LOG;
  let built = TARGET_IS_URL ? 'served over HTTP' : 'not found';
  if (!TARGET_IS_URL) {
    try {
      const st = fs.statSync(TARGET);
      built = `${(st.size / 1048576).toFixed(2)} MB, modified ${st.mtime.toISOString()}`;
    } catch (_) {}
  }
  const header = [
    `# systole verify — ${new Date().toISOString()}`,
    `# checkout  ${STARTED_ON}`,
    `# engine    ${ENGINE}`,
    `# target    ${TARGET_IS_URL ? TARGET : path.relative(ROOT, TARGET)}  (${built})`,
    `# suites    ${results.length} run, ${total} checks, ${bad.length} failing`,
    `# failing   ${bad.map(r => r.name).join(', ')}`,
    '',
    '# Full output of the failing suites follows. The passing ones are omitted;',
    '# they are the same lines every time and they are not what you came for.',
  ].join('\n');
  const rule = '='.repeat(74);
  const body = bad.map(r =>
    `\n${rule}\n== verify-${r.name}  —  ${r.passed} passed, ${r.failed === null ? 'did not report' : r.failed + ' failed'}, ${r.secs}s\n${rule}\n${r.out.trimEnd()}\n`
  ).join('');
  fs.writeFileSync(file, header + body + '\n');
  return file;
}

const blockers = results.filter(r => !r.ok && r.name !== 'stats');

const total = results.reduce((n, r) => n + r.checks, 0);
const bad = results.filter(r => !r.ok);
const gaps = results.reduce((n, r) => n + countsOf(r.out).unmeasured, 0);
const reusedList = results.filter(r => r.reused);
if (journal) console.log('Release suites resumed: ' + reusedList.length);
console.log(`\n  ${total} checks across ${results.length - reusedList.length} suites in ${((Date.now() - t0) / 60000).toFixed(1)} min`);
if (gaps) console.log(`  and ${gaps} not measurable on ${ENGINE}, each allowed by tests/_unmeasured.js`);
if (CACHE) {
  /* The line AGENTS.md asks a report to quote as it stands. */
  console.log(`  ${results.length - reusedList.length} measured now, ${reusedList.length} reused`
    + (reusedList.length ? ` (${(reusedList.reduce((n, r) => n + Number(r.saved || 0), 0) / 60).toFixed(1)} min not spent)` : ''));
  const kept = CACHE.notRemembered.slice(0, 8);
  for (const x of kept) console.log(`    not kept for reuse: ${x.name} — ${x.why}`);
}
/* Where the time went: the longest sections of the run, so the next speed-up
   is aimed at a measured step. Section names are the suites' own headings,
   never suite output. */
{
  const top = slowest(results, 8).filter(x => x.ms >= 60000);
  if (top.length) {
    console.log('  slowest sections:');
    for (const x of top) console.log(`    ${fmtMin(x.ms).padStart(8)}  ${x.suite} › ${x.section}`);
  }
}
/* CALLED ON EVERY RUN; writeStats decides whether this run earned a write.
   It writes before --pwa, carrying the previous split-build figure
   forward. A full green run of 86 suites was once lost because the split build
   refused after every suite had passed, and process.exit(1) came before the
   only line that wrote the record. If the split build succeeds, the call below
   rewrites the file with the real figure and supersedes this one. */
writeStats();
if (bad.length) {
  console.log(`\n  ${bad.length} suite${bad.length === 1 ? '' : 's'} failing: ${bad.map(r => r.name).join(', ')}`);
  console.log(`  full output of those suites: ${path.relative(process.cwd(), writeFailLog())}`);
  console.log(`  checkout: ${STARTED_ON}\n`);
  /* A stats-only failure means the record is out of date, which is the one
     failure that must NOT stop the run: --pwa has not happened yet, and the
     split build's count is part of what needs rewriting. Exiting here left the
     record unwritten and the only way out was to know to pass --skip stats —
     the deadlock this whole arrangement exists to avoid, reintroduced two
     lines below where it was solved. */
  if (blockers.length) process.exit(1);
  console.log('  (only the counts record is stale — continuing so it can be rewritten)\n');
} else if (results.length) console.log(`  all green   —   ${STARTED_ON} on ${ENGINE}\n`);
else console.log('  no suite of the registry was asked for, so none was measured: the split build alone\n');

/* ── the split build ──────────────────────────────────────────────────────────
   Built, served on a free port, tested, torn down. Kept out of the loop above
   because it is the only suite that needs a running server, and mixing a
   server's lifetime into a loop over file-path suites is how a stray node
   process outlives its run. */
if (flag('--pwa')) {
  const PORT = 8137;
  /* Each phase below has no recorded time of its own, so it gets the default
     ceiling for an unrecorded suite, or what --suite-timeout says. */
  const PHASE_LIMIT = limitFor(undefined, SUITE_TIMEOUT);
  console.log('── the Stage 1 split build, over HTTP ──\n');
  let pt = Date.now();
  const b = spawnLimited(process.execPath, [path.join(ROOT, 'scripts', 'build-pwa.js'), TARGET], { encoding: 'utf8' }, PHASE_LIMIT, 'build-pwa');
  phases.push({ suite: 'build-pwa', tags: ['pwa'], status: b.status === 0 ? 'pass' : 'fail', checks: 0, passed: 0, failed: b.status === 0 ? 0 : null, durationMs: Date.now() - pt });
  if (b.status !== 0) { console.error(b.stdout + b.stderr); process.exit(1); }
  console.log((b.stdout.match(/shell total.*/) || ['  (built)'])[0].trim());

  const srv = spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve.js'), String(PORT), path.join(ROOT, 'dist')],
                    { stdio: 'ignore', detached: false });
  const done = () => { try { srv.kill(); } catch (_) {} };
  process.on('exit', done); process.on('SIGINT', () => { done(); process.exit(130); });

  /* Give the listener a moment, then run. */
  const wait = spawnSync(process.execPath, ['-e',
    `const t=Date.now();(function p(){require('http').get('http://localhost:${PORT}/',r=>{r.destroy();process.exit(0)})
     .on('error',()=>{if(Date.now()-t>15000)process.exit(1);setTimeout(p,200)})})()`], { encoding: 'utf8' });
  if (wait.status !== 0) {
    phases.push({ suite: 'pwa', tags: ['pwa'], status: 'died', checks: 0, passed: 0, failed: null, durationMs: 0 });
    console.error('  the static server never came up'); done(); process.exit(1);
  }
  pt = Date.now();

  const r = spawnLimited(process.execPath, [path.join(ROOT, 'tests', 'verify-pwa.js'), `http://localhost:${PORT}`, TARGET],
                      { encoding: 'utf8', maxBuffer: 1 << 26, env: childEnv({ NODE_PATH: nodePath, SYSTOLE_ENGINE: ENGINE }) }, PHASE_LIMIT, 'verify-pwa');
  const out = (r.stdout || '') + (r.stderr || '');
  phase('pwa', out, r.status, Date.now() - pt);
  const m = out.match(/(\d+)\s+passed,\s+(\d+)\s+failed/);
  for (const ln of out.split('\n')) if (/^\s*(PASS|FAIL|----)\s/.test(ln)) console.log(ln);
  /* AND WHY IT STOPPED, when it stopped. The filter above prints check lines
     and nothing else, which is right for a suite that finished and useless
     for one that died: its exception and its death note are exactly the lines
     that do not start with PASS or FAIL. The first --pwa death on the owner's
     laptop printed eighty-eight PASS lines, then "pwa FAILED", and nothing
     about the cause — the evidence was collected and thrown away at the one
     moment it was the only thing wanted. Same helpers the suite table uses. */
  if (!m) {
    const said = causeOf(out);
    console.log(`\n  verify-pwa did not report` + (said ? `\n      ${said}` : '  (and printed no cause)'));
    for (const line of noteOf(out)) console.log(`      ${line}`);
  }
  done();
  if (!m || +m[2] > 0 || r.status !== 0) {
    console.log(`\n  pwa FAILED\n`);
    process.exit(1);
  }
  const gap = countsOf(out).unmeasured;
  console.log(`\n  pwa: ${m[1]} checks, all green${gap ? ` (and ${gap} not measurable on ${ENGINE})` : ''}\n`);

  /* The Worker Pages actually runs, against the directory just built. Here
     rather than in the suite list because it needs dist/ to exist and to be
     fresh — verify-pwa serves that directory with a plain static server and
     never touches _worker.js, which in advanced mode owns every request to the
     project. A deployment went down once while that path had no test at all. */
  pt = Date.now();
  const wk = spawnLimited(process.execPath, [path.join(ROOT, 'tests', 'verify-pages.js'),
                                          path.join(ROOT, 'dist')], { encoding: 'utf8' }, PHASE_LIMIT, 'verify-pages');
  const wout = (wk.stdout || '') + (wk.stderr || '');
  phase('pages', wout, wk.status, Date.now() - pt);
  const wm = wout.match(/(\d+)\s+passed,\s+(\d+)\s+failed/);
  for (const ln of wout.split('\n')) if (/^\s*FAIL\s/.test(ln)) console.log(ln);
  if (!wm || +wm[2] > 0 || wk.status !== 0) {
    console.log(`\n  pages FAILED\n`);
    process.exit(1);
  }
  console.log(`  pages: ${wm[1]} checks on the Worker, all green\n`);

  /* And the cache buckets, read off the worker that was just generated. Here
     for the same reason as pages: it needs a dist/ that matches the build
     under test, and reading a stale one would report on a deploy that is not
     the one being verified. It drives no browser — the failure it guards is
     two deploys apart and is decidable from the worker's own source. */
  pt = Date.now();
  const cb = spawnLimited(process.execPath, [path.join(ROOT, 'tests', 'verify-cachebuckets.js'),
                                          path.join(ROOT, 'dist')], { encoding: 'utf8' }, PHASE_LIMIT, 'verify-cachebuckets');
  const cout = (cb.stdout || '') + (cb.stderr || '');
  phase('cachebuckets', cout, cb.status, Date.now() - pt);
  const cm = cout.match(/(\d+)\s+passed,\s+(\d+)\s+failed/);
  for (const ln of cout.split('\n')) if (/^\s*FAIL\s/.test(ln)) console.log(ln);
  if (!cm || +cm[2] > 0 || cb.status !== 0) {
    console.log(`\n  cachebuckets FAILED\n`);
    process.exit(1);
  }
  console.log(`  cachebuckets: ${cm[1]} checks on the caches, all green\n`);

  writeStats(+m[1] + +wm[1] + +cm[1]);
}

/* Deferred to here so a stale record still gets rewritten above, but never
   reports as a pass: the prose in three documents may now disagree with the
   record, and that needs a person. */
if (bad.length) process.exit(1);

/* The whole run after the pool lives inside the async wrapper the scheduler
   needs. Nothing below it — every exit above is a real exit. */
})();
