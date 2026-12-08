# Systole — the shape of it, in one page

Written 2026-10-27, for the reader who has to change something and wants to know
what they are standing on. `AGENTS.md` holds the rules; this holds the map.

## The spine

One HTML file ships. `app/systole.html` is the shell: markup, styles and the
app's own code, with `@@SLOT[kind:name]@@` tokens where generated content goes.
`scripts/assemble-app.js` fills those slots and writes the build.

    app/systole.html  ──┐
    app/css/*.css       ├─ assemble-app.js ─→ build/systole.html (one file, offline)
    src/**/*.js         │                          │
    the bank + figures ─┘                          └─ build-pwa.js ─→ dist/ (split build)

Three slot kinds. `payload` is data (the bank, the seeded notes, the baked heart
mesh). `src` is a module from `src/`. `app` is a file from `app/` (a stylesheet,
a vendored library). `scripts/app-slots.js` defines the token and the fill.

The **split build** (`scripts/build-pwa.js`) takes that single file apart again
for the web: a small shell, the bank as a separate fetch, figures on demand,
fonts and big libraries lifted into `vendor/` and precached by the service
worker. The shell has a hard budget on gzip(index.html) + gzip(app.js), set and
enforced by `tests/verify-pwa.js`. Three things have been lifted out of
it to stay under: PhotoSwipe, perfect-freehand, and the Practice Lab.

## The layers

| Layer | Holds | Rule |
|---|---|---|
| `src/core/` | Models with no DOM: physio, FSRS, pearl, brain, store, flagset, apexsignals, and what has left the shell (markdown, providererror, geminifetch, geminiturn, reviewqueue, apexwire, apexturn, ranker, apextools, apexcontext, apexsummary, progress (the progress record and S as a launch builds it), and actions, the one delegated listener E2 puts in place of inline handlers) | Must run under Node for the pure suites |
| `src/ui/` | Presenters that draw: wiggers, ecg12, echo, heroRhythm, pencil, livingDiagram, and what left the shell in E1: ink (the pen's layer over a host), pearlcurrent (the ECG along the pearl's card), heroheart (the 3D heart on Home), figviewer (the figure viewer) rail (the pen's tool rail and sticky notes) brainlive (the Brain page, live) and pearlfit (the pearl's card, fitted) | DOM allowed, no business rules |
| `src/lab/` | The Practice Lab: sounds, tracings, strips, heartmap, drill, progress, items, ui | Only `mountPractice()` reaches it |
| `src/app/` | Screens that have left the shell, one file each: results, memory, rhythmlab, annotations, mockreport, search, study, refs, quiz, mock, sessions, stats, home, apexpanel, the Apex panel's markup, refimporter, what the library's Import does with the files picked, apexsetup, the setup panel's controls, selftest, the on-device self-test, and page, what every screen calls of the page itself (`toast`, `toTop`, `applyTheme`) and the draw (`render`, `renderNow`) | A function of what the page hands it; changes nothing it is given; must run under Node |
| `app/` | The shell, its CSS, vendored libraries | Slot tokens live here |

## The shell's script

Most of the app's logic is still one inline script in `app/systole.html`, where
every function can reach every script-level name. `docs/SHELL-MAP.md` says what
each one reads, writes and calls, and in what order they can leave;
`tools/shell-map.js` writes it, and `--check` says whether it is current.

A function leaves by one pattern (roadmap E1). Its body goes to a `src/` module,
slotted where the function stood, taking as arguments what it used to reach
for. The shell keeps a one-line function of the same name, so no caller, inline
handler or suite changes. A pure suite holds the module, and holds the shell's
line to handing over the right things. Before moving one, read its entry in the
map for what runs as the script loads: a function declaration is hoisted and a
module is not.

A screen leaves the same way, into `src/app/` (roadmap E1 step 3). Its builder
becomes `screenHtml(S, …, kit)`: the page's state, the bank's names it reads,
and a kit of the page's helpers its markup uses (`e`, `icon` and the like). The
parameters keep the page's names for the same things, so the body moves as it
stood. The handlers its buttons name stay in the shell: an inline handler is
read where it is tapped, in the page. The map follows the state into the
module, so the screen is still listed under each field it reads.

A handler that asks with `confirm()` stays in the shell as it is, even when
only its screen calls it. `tests/verify-ui-pure.js` lists every native dialog by
the file that calls it, and reads only a call written out with its message; one
reached through a part handed to a module would be a dialog that rule could no
longer see.

A screen with state of its own keeps it in the shell for now, with the handler
that writes it and the mounts that draw into its canvases: the Rhythm Lab's
`labKind`, `setLab()` and `mountLab()`. The module is handed the values as they
are when the screen is drawn. A function that decides something the first time
it is asked (`physioIsPlaying()`, from Reduce Motion) is handed over as the
function, never as its answer. The markup and the mounts meet at element ids
and data attributes, and the screen's pure suite holds that each one the page
looks up is in the markup under that name.

A screen that repaints part of itself gives each part as a function of its own.
Typing in "Your annotations" repaints the list, the count and the Practise
button and leaves the box alone, so `src/app/annotations.js` has `listHtml()`,
`countText()` and `practiseHtml()` beside `screenHtml()`, and the screen is
built from those three. The page's `annoInput()` asks for each through a
one-line function of the old name, and `annoPage()` makes what they are handed
each time it is asked, so the module reads the state as it is then. It hands
over the fields of `S` the module reads (`S.flagged`, `S.missed`) and not `S`,
so the map still lists the screen under those two fields. The suite holds that
what typing writes is what the screen draws for the same words.

A function that reads and writes much of the page's state is handed one
object, `<NAME>_ENV`, written beside its one-line function: a getter for each
name it reads (`AI:()=>AI`), a setter for each it writes
(`setFigPs:v=>{figPs=v;}`), and the page's functions it calls. State that only
the module uses moves into it; state a browser suite reads (`figPs`,
`blobBytes`) stays a page `let`, reached through the object. The module keeps
`icon` and `e` as locals (`const icon=env.icon, e=env.e;`), so its markup still
reads `${icon(...)}`: `tests/verify-ui-pure.js` and `tests/verify-icons-pure.js`
find icon-only buttons and icon names by that text, and `${env.icon(` hid
thirteen of the rail's buttons from them. The object is handed `icon` itself,
never a wrapper around it. When the body is renamed to reach through the object,
the rename skips quoted text (`'heroHeart3d'`) and property access (`x.AI`) but
not a spread (`{...AI[p]}`); undoing every rename on the moved text must give
back the shell's text exactly, and that comparison is how the move is checked.
The module's pure suite holds the shell's one line, the slot's place, and that
the object names every key the module reads.

A builder that writes the page's state as it draws keeps the write in the
shell. `buildStudy()` worked out the topic runs into `_runsShown`, which
`startRun()` reads when a run is tapped; the shell's `buildStudy()` now does that
first and hands the result to `src/app/study.js`, which writes nothing.

## What every screen calls (E1 part 4)

Written 2026-12-06 as the design for part 4b; no code moved with it. The screens
have left, but each still reaches the shell's most-called functions (the map's
"What every screen calls") through its `<NAME>_ENV`: `render:()=>render()`,
`top:()=>toTop()`, `toast:m=>toast(m)`. Before the shell can be emptied each of
them needs a home a module can reach. Part 6 is the state itself: `S`, `save()`,
`load()` and `render()`.

**Where each goes.**

- *Into a new `src/app/page.js` (`Page`), in 4b (done):* `toast`, `toTop` and
  `applyTheme`. Each is handed the browser objects it touches
  (`Page.toast(msg, document)`, `Page.top(window, document)`,
  `Page.applyTheme(document, t, dark, bar)` with the theme, whether it is dark
  and the light bar colour worked out by the page). `Page` keeps no state, so a
  pure suite holds it with a stub document. The shell keeps each name as one
  line.
- *Into the module that already owns the thing, in 4b:* `closePeek` is
  `Peek.close(PEEK_ENV)` in `src/app/peek.js`, beside the card it closes;
  `figPs` and `peekKeyHandler` stay page `let`s, lent by getter and setter,
  because browser suites read `figPs`. `apexHosted` is `ApexWire.hosted(AI,
  location)`, beside `cur()`, which `ApexWire` already owns.
- *Into their owners after 4b, a PR each:* `startQuiz` as
  `QuizScreen.start(ch, mode, deck, QUIZ_START_ENV)`, the way `MockScreen.start`
  went (done, part 4c; `verify-results-pure` only counts its declaration, and
  `verify-quizdeck-pure` reads its first lines in `src/app/quiz.js` now); `syncHomeMotion` to Home's (`src/app/home.js` or `src/ui/heroheart.js`),
  handed Home's own state (`heroHeart3d`, `heroMon`, `pearlTrace`, `atlas3D`)
  (done, part 4d: `HomeScreen.syncMotion(HOME_MOTION_ENV)` in `src/app/home.js`,
  held by `verify-homescreen-pure`; `verify-heroheart-pure` runs the page's env
  and line over it);
  and `applyDisplaySettings` as `Page.display(DISPLAY_ENV)`. That one reads
  storage through `displaySettings()`, puts the pen's rail away through
  `syncRailShown()`, and measures the page, so it goes last (done, part 4e:
  `Page.display(DISPLAY_ENV)` in `src/app/page.js`, held by `verify-page-pure`;
  `displaySettings()` and `syncRailShown()` stay the page's, lent as arrows).
- *The page's until part 6:* `render` (with `renderNow`, `lastScreen` and the
  view transition), `save`, and `saveJSON`, which writes `SEEN` and
  `loadedSchemaVersion`, the record's bookkeeping across windows, and moves with
  `load()`. `apexAway` is already one line reading `S` and an attribute, and
  suites cut the page from its text, so it waits for `S`. `buildAI` stays the
  page's, as the Apex panel's move decided: it is the part that touches the page.

**What a screen is handed.** The shape does not change.

- `kit`: the markup's helpers (`e`, `icon`, `chIcon`, `semText` …), `icon`
  itself and never a wrapper.
- `<NAME>_ENV`: getters and setters for its state, its own handlers, and the
  page's shared functions under fixed keys, each an arrow into the shell's
  function of the old name: `render`, `toast`, `top`, `save`, `saveJSON`,
  `buildAI`, `syncHomeMotion`, `applyTheme`, `display`, `hosted`, `away`,
  `closePeek`. The ENVs already use these keys, each for its own function, with
  one exception: `NOTESEARCH_ENV`'s `top` scrolls the window alone, where
  `toTop()` also scrolls `#app`, which is the scroller in a stacked split.
  Whether that is meant is settled in a change of its own, not in a move.
  `quiz` is not in the list: Study's ENV means `startQuiz` by it, and Search's
  and Annotations' mean `startAdhocQuiz`; `startQuiz`'s key is chosen when it
  moves. `display` is `RENDER_ENV`'s since part 4e, the one key there not named
  for its function (`display:()=>applyDisplaySettings()`). A key bound with arguments
  takes a name of its own (`startDue:()=>startQuiz(null,'due')`). `streamReply()`'s env for
  `ApexTurn.run` uses `save` and `render` for the chats and the panel; it is
  the turn's, not a screen's, and keeps them.
- Not one shared `PAGE` object spread into every ENV: the map follows a call
  inside an arrow and not a property read of a constant, and each screen's suite
  reads its ENV's keys from the ENV's text. A spread would hide both. When part
  6 moves `render` and `save`, the arrows' bodies change
  (`render:()=>Page.render()`) and no module does.

**Slot order.** `src/app/page.js` goes straight after `src/core/store.js`'s
slot: above `saveJSON`, `warnStorage` and the `Store.onFailure(warnStorage)`
statement, which can reach `toast` as the script loads, and above the boot's
`applyTheme()` and the first screen's slot. The shell's one-line functions are
hoisted and the module is not, so a call above the slot would be a TypeError.
`Peek`, `ApexWire` and `QuizScreen` keep their slots; before a function moves
into one, look it up in the map's "Every function the load reaches, and what
reaches it": the slot has to stand above the first line named there, wherever
the function's own text stands.

**4b, in order.** Every PR runs the pure suites, `tools/shell-map.js --write`
then `--check`, `tests/verify-stats.js` and the leak guard, and registers a new
suite as `peek-pure` was (`scripts/verify.js`, `PENDING_RECORD`, its workflow
step). Every new or changed check is seen to fail on an injected defect, and
the PR shows its `FAIL` line.

1. *`Page`.* `src/app/page.js` with `toast`, `top` and `applyTheme`, and the
   shell's one-liners. A new `verify-page-pure` holds the module on a stub
   document, the shell's lines, the slot's place, and the keys above: every
   `const <NAME>_ENV=` key from that list is an arrow into its own function,
   read through `tests/_source.js`, with `NOTESEARCH_ENV`'s `top` named as the
   one exception until it is settled. `verify-ipad-pure` finds the toast's
   safe-area inset by cutting `function toast(msg){…}` from the shell; it reads
   `page.js` instead. Browser, Chromium while iterating: `verify-layout` (the
   toast clear of the insets), `verify-theme`, `verify-settings`,
   `verify-splash`, `verify-floor` and `verify-pwa` (the shell's budget); WebKit
   once at the end, since the toast's place and `theme-color` are seen on the
   iPad.
2. *Owners (done).* `closePeek` into `Peek` (held by `verify-peek-pure`; browser:
   `verify-figprobe`, the figure viewer's suites and `verify-taps`) and
   `apexHosted` into `ApexWire` (held by `verify-apexwire-pure`;
   `verify-apexpanel-pure` cuts `function apexHosted(){` to the next `}` line,
   and is changed to the one-line form). WebKit once at the end, for the peek's
   overlay and PhotoSwipe's teardown.

`startQuiz` (with `verify-quizdeck-pure` and `verify-results-pure`, which read
its first lines), `syncHomeMotion` (with `verify-heroheart-pure`, which cuts it)
and `applyDisplaySettings` (with `verify-readsize` and `verify-settings`) follow,
a PR each. All three are done (parts 4c, 4d and 4e), and with them part 4.

**Risks.**

- *The view-transition gap.* `render()` runs `renderNow()` inside
  `startViewTransition`'s callback, so `toTop()` and whatever follows `render()`
  run before the new screen is in the document. A move keeps every call
  synchronous and in the order it had: no frame or promise added. A new browser
  check waits with `tests/_render.js` and never takes the draw as done when
  `render()` returns. `applyDisplaySettings` measures inside that callback,
  which is one more reason it goes last.
- *WebKit.* Which element scrolls (`#app` or the window), the safe-area insets,
  `theme-color` and the split measured in Split View are what the iPad shows,
  and Chromium alone does not establish them.
- *Hover and the floor.* `Page` sets inline styles and adds no stylesheet rule,
  so no `:hover` comes with it; CSS text a later move adds puts any hover inside
  `@media (hover:hover)`. The toast's `max()`, `env()` and `var()` move from the
  shell into `src/`, which `verify-floor-css-pure` reads as well; a fallback the
  table claims for a use moves with the use. A theme change keeps the Auto twin
  of every dark rule.

## The clock

The teaching win, and the thing to be careful with. One cardiac cycle time
drives the physiology, the twelve-lead, the 3D heart and the rhythm strips, so
one event shows up in every view at the same instant. `src/core/physio.js`
computes valve events as **pressure crossings**, not as fixed offsets — that
invariant is why the Wiggers diagram and the PV loop agree. Changing a timing
constant changes every view at once.

## Storage

Two tiers, deliberately. Boot state (progress, flags, notes, FSRS cards) is
synchronous and small. Large stores (reference images, bank packs) live in
IndexedDB behind `src/core/refassets.js` and `src/core/bankstore.js`, written
atomically so a half-finished write never strands the last good copy.

## The state itself (E1 part 6)

Written 2026-12-07 as the design for part 6b; no code moved with it. The screens
have left the shell, and part 4 ("What every screen calls", PR #616) says where
their shared helpers go. Last are the names everything holds on to: `S`,
`save()`, `load()` and `render()` (`docs/SHELL-MAP.md`, "5. Last: the state
itself"). This says where each goes, how the old names stay, what the boot keeps,
and how each PR shows a fellow's data comes through.

**What the design rests on.** `S` is never rebound: everything that writes it
writes inside it (`Object.assign(S,…)` in `startQuiz` (`QuizScreen.start`, on `env.state()`), `adoptProgress`, `goHome`,
the mock report and the backup import). Browser suites read `S` and call
`save()`, `load()`, `render()` and `renderNow()` by name from inside the page.
Some of them replace a page function and expect its callers to reach the
replacement: `verify-backup` swaps `adoptProgress` under `takeShared`,
`verify-quietquiz` swaps `settleEntrances` under `renderNow`. `verify-failsafe`
rewrites the built page at `function renderNow(){` and `let lastScreen=null;`,
`verify-app-slots-pure` anchors on the shell's `function render(){`, and
`verify-gnav-pure` and `verify-sessionbrain-pure` read `renderNow`'s body from the
shell's text. No suite reads `save()`'s text, so its guard is held by behaviour
alone (`verify-flushguard`, `verify-backup`).

**Where each goes.**

- *`src/core/progress.js` (`Progress`), no DOM, held by a new
  `verify-progress-pure`:* the record's constants (its key, the schema version,
  `SCHEMA_KEYS`, the note shown for a record from a newer copy);
  `state(boot, env)`, which is today's initializer of `S`; `load(env)`;
  `save(S, env)`; `write(k, v, env)`, which is `saveJSON`; and
  `adopt(S, text, env)`, which is `adoptProgress`. Its slot, the record's
  names and `PROGRESS_ENV` stand straight after `SEEN`, above `saveJSON`: the AI
  settings' repair calls `saveJSON()` as the script loads, long before the boot
  reads the record. (The first placement, after `src/core/progressdata.js`'s
  slot, threw there. The map said nothing then: its load list named only
  functions reached from above their own text, and `saveJSON`'s text stood
  above that call. Since `c8ad4e6` it names every load-time statement that
  reaches each function, and lists `REF`'s initializer and that statement for
  `saveJSON`.) `const boot=load()` and `S` stay after `ProgressData`'s
  slot, which `state()` asks. It reaches
  `ProgressData`, `WeakList`, `MockExam` and `FlagSet` through `root` when it is
  asked, as `progressdata.js` does.
- *`PROGRESS_ENV`, what it is handed:* storage (`()=>localStorage`), the `Store`,
  a getter and setter for `FOREIGN` and for `loadedSchemaVersion`,
  `halted:()=>reloadingForRestore||Store.isRestoring()` (both halves of #600's
  guard under one key), `SEEN`, `toast`, `warnStorage`, the timer, `applyTheme`
  and `notifyThemeRenderers`. Each function is an arrow into the page's name.
- *`render` and `renderNow` into `src/app/page.js`, as `Page.render(env)` and
  `Page.renderNow(env)`, once part 4b has made `Page`:* handed `RENDER_ENV`, a
  getter and setter for `lastScreen`, `lastView` and `figCache`, and every page
  function they call (`buildNav`, `gnavSync`, `buildScreen`,
  `withScreenTitle`, `buildFigures`, `attachEvents`, the mounts,
  `settleEntrances`, `showCrashScreen`, `applyDisplaySettings`,
  `syncApexBrain`, `applyFocus`, `buildAI`, `setInert`, `mountScrollReveal`,
  `offlinePaint`, `offlineJob`), each an arrow into the page's name.
  `Page.render` calls `env.renderNow()`, never its own function, because
  `verify-failsafe` makes the page's `renderNow` throw to prove the crash screen
  catches it. `buildScreen` stays the page's dispatch.
- *The page's in 6b:* `takeShared`, `onProgressStorage`, `catchUpShared` and
  `drawShared`, which listen and draw. `takeShared` keeps calling
  `adoptProgress` by the page's name, because `verify-backup` swaps it to show
  `SEEN` waits for a record to be taken.

**How the old names stay.**

- *`S`* stays the page's name for the same object:
  `const S=Progress.state(boot,PROGRESS_ENV);`. It becomes `const`, so a rebind
  is a TypeError at once rather than two copies of a fellow's progress, one
  shown and one saved. It gets no accessor on `window`: that kind of view
  (`APEX_TURN`, `LAB`) is for a name a module rebinds, and nothing rebinds `S`.
  Every ENV's `state:()=>S` is unchanged.
- *`FOREIGN`, `loadedSchemaVersion`, `reloadingForRestore` and `SEEN`* stay the
  page's, lent by getter and setter. Suites read `FOREIGN` and `SEEN` by name;
  `reloadingForRestore` is the boot's; `SEEN` holds the notes record's text as
  well as the progress record's. Kept in the page, they leave `Progress` with no
  state of its own, so its pure suite holds it on a stub storage.
- *`save`, `load`, `saveJSON`, `adoptProgress`, `render` and `renderNow`* stay
  one-line functions of the same names, so the ENVs' `save:()=>save()` and
  `render:()=>render()`, and every suite that calls them, are unchanged. The
  shell keeps the text `function render(){`, and writes `renderNow` with a line
  break after `function renderNow(){`, so `verify-failsafe`'s sabotage still
  lands; if it ever misses, its check fails rather than passing on nothing.
- *Getters, never values,* for every name the boot rebinds once the database
  answers (`INK`, `NOTES`, `CHATS`, `LOG`), and for `REF` and `FOREIGN`. An env
  that held the earlier value would draw from, and add strokes to, an object
  the next save no longer writes.

**The boot.** It stays in the shell as statements in order, not a function in a
module: the order is the guarantee, and the boot is what E2 hashes.

1. `src/core/store.js`'s slot, first, so it reads what each mirrored key held
   before any of the app's code can write; then `Store.onFailure(warnStorage)`.
2. `INK`, `NOTES`, `LOG` and `CHATS`, read through `Store.get` before the
   database has hydrated.
3. `progress.js`'s slot, the record's names and `PROGRESS_ENV`, above every
   statement that writes a store as the script loads; later, after
   `progressdata.js`'s slot, `const boot=load();` and `const S=Progress.state(…)`,
   above the first statement that reads `S` as the script loads
   (`S.mock=mockLoad()…`).
4. The `storage`, `pageshow`, `visibilitychange` and `pagehide` listeners.
5. The theme, reading size and width, `watchSystemTheme()`, the error listeners,
   then `render()`. The first render has no screen before it, so it never takes
   the view transition and draws before it returns.
6. `Store.ready()`. On a restore: `reloadingForRestore=true` first, then the
   toast, then the reload after its delay. Otherwise the large stores are
   read again into the page's names, and the screen drawn again only if they
   changed.
7. The mirror's tick, armed only after `ready`, and doing nothing while the page
   restores or waits to reload.

Before a function moves, look it up in the map's "Every function the load
reaches, and what reaches it" (under "What runs as the script loads"). The
module's slot, and every `const` its environment reads, has to stand above the
first line named there; a module and a `const` are not hoisted. The list of
functions the load reaches from above their own text is not enough: 6b's
`saveJSON` is reached only from below its text, by `if(aiFixed)
saveJSON(AI_CFG,AI);` among others, and a slot and `PROGRESS_ENV` placed below
that statement made the script throw as it loaded. After the move, the map's
"What a function the load reaches needs from below its first reach" names a
slot or a declaration left below.

**Storage stays atomic, and a restore still reloads safely (#600).**

- `save()` stays one synchronous `setItem` of the whole record. `SEEN` changes
  only after it succeeds; a failure calls `warnStorage()`. Its first statement is
  the guard, `if(env.halted()) return;`, before the record is serialised.
  Nothing becomes asynchronous or deferred: a write that waited could be lost
  with a page the iPad kills.
- `FOREIGN` is carried through every save, and the version written is the
  greater of this build's and the one loaded whenever `FOREIGN` holds anything.
  `adopt` refuses a record through `ProgressData.fromBackup` before it changes
  `S`.
- Untouched by 6b: `src/core/store.js` (its restore pass, `restoring`, the
  unarmed mirror), the reload into restored progress, the mirror's tick,
  `rateNoteRecall()`'s guard, and the service worker: the reload on
  `controllerchange` and its once-per-tab flag live in `scripts/build-pwa.js`'s
  boot, not in the shell, and `sw.js` is not the shell's.

**The view-transition gap.** `render()` works out whether the screen changes and
writes `lastScreen` at once, then hands `renderNow` to `startViewTransition`,
whose callback runs later. Whatever follows `render()` (`toTop()`, a focus) runs
while the old screen is still in the document. That is today's behaviour, and the
move keeps it:

- No `await`, frame or promise is added in or around `render`; `Page.render`
  returns at once, as `render()` does now.
- `updateCallbackDone` still reaches the crash screen, and `ready` and `finished`
  are still swallowed, moved word for word.
- `startViewTransition` is looked up on the `document` handed in at each call,
  never kept: the WebKit harness deletes it (`tests/_engine.js`) and
  `tests/_render.js` wraps it on the prototype.
- WebKit runs do not take the transition, and the iPad's Safari does. Its path is
  measured in Chromium alone, and the PR that moves `render` says so; the plain
  path is measured in both.
- A new browser check waits with `tests/_render.js`, and never takes the draw as
  done when `render()` returns.

**6b, in order.** Every PR runs the pure suites, `tools/shell-map.js --write`
then `--check`, `tests/verify-stats.js` and the leak guard, and registers a new
suite as `peek-pure` was (`scripts/verify.js`, `PENDING_RECORD`, its workflow
step). Every new or changed check is seen to fail on an injected defect, and the
PR shows its `FAIL` line. Every moved body is shown to be the shell's text:
undoing each rename on the moved text gives back the shell's text exactly.

1. *The record, into `progress.js`.* It does not need 4b. `verify-progress-pure`
   holds, on a stub storage: the guard, both halves together and each alone;
   the `setItem` made before `save` returns; `FOREIGN` and the version; the note
   for a newer record, deferred; a record that does not parse read as nothing;
   `write`'s `SEEN` and version; `state()` on a missing record, a bad exam date,
   no flags list, and a day kept for a question no longer missed. From the
   shell's text, through `tests/_source.js`: the one-line functions, the slot
   above `const boot=load()`, every `PROGRESS_ENV` key an arrow or a getter, and
   `const S=` with nothing assigning `S`. Pure suites run beside it:
   `verify-progressdata-pure`, `verify-store-pure`, `verify-statsscreen-pure`.
   Browser, in Chromium while iterating: `backup`, `flushguard`, `store`,
   `schema`, `windows`, `flags`, `mockscreen`, `failsafe` and `inksave`; in
   WebKit once at the end: `backup`, `flushguard`, `store`, `schema` and
   `windows`.
2. *The draw, into `Page`, after 4b (done).* `verify-page-pure` holds `Page.render` and
   `Page.renderNow` and `RENDER_ENV`'s keys. `verify-gnav-pure` and
   `verify-sessionbrain-pure` read `renderNow` from the module, and are seen to
   fail there first; `verify-app-slots-pure`'s and `verify-failsafe`'s anchors
   stay. Browser, in Chromium: `render`, `failsafe`, `focus`, `quietquiz`,
   `layout`, `polish`, `engine`, `taps`, `floor`, and `pwa` for the shell's
   budget; in WebKit once at the end, the same.
   Before the move, no suite held the transition: with `render()` made to skip it, `verify-failsafe` and
   `verify-render` stayed green in Chromium. `verify-page-pure` now holds that a screen change starts one view
   transition with the draw in its callback, and it is seen to fail when the transition is dropped. `RENDER_ENV`'s
   keys are the page's own function names, so each moved body is the shell's text with `env.` in front of them.

**What could lose a fellow's data, and the proof each PR gives.**

| What | PR | Shown by |
|---|---|---|
| A save while the page waits to reload into restored progress writes the empty boot over it, and over its copy | 1 | `verify-flushguard`'s and `verify-backup`'s checks of that window, in Chromium and WebKit; the new pure check of the guard, seen to fail |
| A save drops a newer copy's fields, or stamps a lower version | 1 | `verify-backup`'s schema check, `verify-schema`, `verify-windows`, and a pure case |
| `S` built differently from today, so the first save writes the difference | 1 | The moved text compared with the shell's, and the pure cases of `state()` |
| Two progress objects, one drawn and one saved | 1 | `const S`, the check that nothing assigns it, `state:()=>S` unchanged |
| Another window's record taken without the restore's rules, or `SEEN` marked before it is taken | 1 | `verify-backup`'s `takeShared` check, `verify-windows` |
| A write made late, lost with the page | 1 | The pure check that `setItem` is called before `save` returns |
| An env holding an old `INK`, `NOTES`, `CHATS` or `LOG`, so new strokes go into an object nothing saves | 1, 2 | The checks that ENV keys are arrows or getters; `verify-store`, `verify-inksave` |
| A module slotted below a statement that calls it as the script loads: a blank app | 1, 2 | The map's load list, the slot check, `verify-failsafe`'s clean boot |

When 6b is done, the shell holds its markup, its slots, the boot, and the
one-line names and ENVs that join the page to its modules, with whatever the map
still lists. Part 6 does not claim to empty those.

## Where the heart is baked

Worth knowing before touching `src/core/heart3d.js` (2,118 lines).

The mesh is **not** computed in the browser. `assemble-app.js` reads
`heart3d.js` as a single file, evaluates it at build time, and bakes the surface
mesh into the build as the `HEART_MESH` payload. `build-pwa.js` then lifts that
baked mesh back out of `app.js` (`splitHeartMesh`) into its own digest-named
file, and lifts the module itself out of `app.js` into `vendor/` (`HEART3D_SRC`,
loaded by the page's `loadHeart3d()` when a heart is first drawn). The lift takes
the module only as it is in `src/` — if a build step edited it after the bake,
the build fails on purpose.

### If you split heart3d.js

It decomposes cleanly by section — vector/matrix helpers, SDF primitives, the
anatomy, mesh building, shaders, animation, the public API — but four places are
coupled to it being **one file**, and all four must move together:

1. `app/systole.html` — the `@@SLOT[src:src/core/heart3d.js]@@` line becomes several, in dependency order.
2. `scripts/assemble-app.js` — `HEART_MESH` reads one path; it would have to concatenate the pieces in the same order before baking.
3. `scripts/build-pwa.js` — `splitHeartMesh()` and the `heart3d` entry of `onDemandModules`, which lifts one file.
4. `tests/verify-heartreuse.js` and the floor suites, which drive the mounted heart.

The risk is specific: the mesh is baked, so a wrong concatenation order produces
a build that renders a subtly wrong heart **without failing anything**. Any split
must assert the baked mesh is byte-identical before and after. Do it as its own
change, with nothing else in it.

## Tests, in one breath

`scripts/verify.js` is the registry. Pure suites need no browser and run on every
push. Browser suites run in Chromium and, for anything the iPad touches, WebKit —
Chromium alone never establishes iPad compatibility. `tests/test-stats.json` is
written only by full green runs and is checked against the numbers quoted in
prose. A check you have not seen fail is a check you have not written.

## Deploy

`npm run build` from the licensed export, then `npm run pwa`, then direct upload
to the Cloudflare Pages project `systole` (`systole-9hq.pages.dev`), which sits
behind Cloudflare Access. The licensed inputs never enter Git; `scripts/leak-guard.js`
and a pre-push hook enforce that.
