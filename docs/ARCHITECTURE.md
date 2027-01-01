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
| `src/core/` | Models with no DOM: physio, FSRS, pearl, brain, store, flagset, apexsignals, and what has left the shell (markdown, providererror, geminifetch, geminiturn, reviewqueue, nextstep, apexwire, apexturn, ranker, apextools, apexcontext, apexsummary, progress (the progress record and S as a launch builds it), and actions, the one delegated listener E2 puts in place of inline handlers) | Must run under Node for the pure suites |
| `src/ui/` | Presenters that draw: wiggers, ecg12, echo, heroRhythm, pencil, livingDiagram, and what left the shell in E1: ink (the pen's layer over a host), pearlcurrent (the ECG along the pearl's card), heroheart (the 3D heart on Home), figviewer (the figure viewer) rail (the pen's tool rail and sticky notes) brainlive (the Brain page, live) and pearlfit (the pearl's card, fitted) | DOM allowed, no business rules |
| `src/lab/` | The Practice Lab: sounds, tracings, strips, heartmap, drill, progress, items, ui | Only `mountPractice()` reaches it |
| `src/app/` | Screens that have left the shell, one file each (statsview and refsview are what Progress and Notes say, loaded when drawn): results, memory, rhythmlab, annotations, mockreport, search, study, refs, quiz, mock, sessions, stats, home, apexpanel, the Apex panel's markup, refimporter, what the library's Import does with the files picked, apexsetup, the setup panel's controls, selftest, the on-device self-test, and page, what every screen calls of the page itself (`toast`, `toTop`, `applyTheme`) and the draw (`render`, `renderNow`) | A function of what the page hands it; changes nothing it is given; must run under Node |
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

Two tiers, deliberately. Boot state (progress, flags, FSRS cards) is
synchronous and small. Large stores (reference images, bank packs, the
reference notes) live in IndexedDB behind `src/core/refassets.js`,
`src/core/bankstore.js` and `src/core/refstore.js`, written atomically so a
half-finished write never strands the last good copy.

The reference notes were in the first tier until 30 December 2026: one text in
`localStorage`, most of the room Safari gives the whole app, in which the
progress record is saved too. `src/core/refstore.js` says how a save is kept
until the database has it, how two windows' notes are put together, and how the
older copy is taken in. The version of the build's notes a device holds is
stored with them, so neither is ever there without the other.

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
  `halted:()=>reloadingForRestore||backupRestoring||Store.isRestoring()` (#600's
  guard, and a backup import in flight), `SEEN`, `toast`, `warnStorage`, the timer, `applyTheme`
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
   changed. `RefStore` (`src/core/refstore.js`), slotted above `let REF`, does
   the same for the notes, which it changes in place: its `onChange` draws them.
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

## What is left (E1 part 7)

**Done (9 December 2026).** Every part below has moved, and `tests/verify-e1done-pure.js` finds its
pending lists empty: E1 is done. The design is kept as the record of where each function went.

Written 2026-12-08 as the design that finishes E1; no code moved with it. Parts 4
and 6 are done as designed, and every screen draws from a module, but the shell
still holds page logic no design covered: functions that are neither a call into
a module, an ENV, nor the boot (`docs/SHELL-MAP.md`, "The snapshot in numbers").
E1's target (`docs/ROADMAP-NOTES.md`, E1) is a shell of markup, slots and a boot,
with the application's logic in `src/app/*.js` and `src/core/*.js`. This places
every remaining top-level function, and makes "E1 done" a check.

**What "E1 done" means, as a check.** `tests/verify-e1done-pure.js` reads the
shell's application script through `tests/_source.js` and finds every function
and class declared at its top level. Each must be a call into a module (one
statement that returns or makes one call on a member of a module a slot writes
into the page, as the map's "a call into"), or be on one of its lists: `STAYS`,
with one of the four reasons below; `PENDING`, under the part 7 PR that moves it;
`DEAD`, under the PR that removes it; or `ASKED`, waiting for the owner. A
function on none of them fails, and so does a listed name that is no longer the
page's own logic, so each PR takes its names off as it moves them and the lists
only shrink. The suite holds its reading of the text to the map's (written from
a real parser): the same names, the same calls into a module, into the same
member. It holds this section's table and the E1 panel's Remaining list to its
lists. E1 is done when `PENDING`, `DEAD` and `ASKED` are empty, and its last line
says so.

**How each function was placed.** From the map, function by function, one of:

1. *It moves* into the module that already owns its subject (as `closePeek` went
   to `Peek`, `startQuiz` to `QuizScreen`, `syncHomeMotion` to `HomeScreen`), or
   into a new module, named below. The page keeps its name as one line.
2. *It stays the page's*, for one of four reasons only: it is the boot; it is an
   ENV or a one-line name that joins the page to a module; it installs a listener
   on `window` or `document` where the order of the boot matters; or a browser
   suite replaces it from inside the page and its callers must reach the
   replacement. Any other reason is asked of the owner.
3. *It is dead*: the map finds no caller, and no inline handler or `ACTIONS`
   entry names it. Its removal is a PR of its own.

A browser suite that replaces a function from inside the page (`verify-apexpage`
`buildAI`, `verify-quiznav` `fire`, `verify-chat` `refFiguresForHits`,
`verify-flushguard` `makeStreamPainter`, `verify-theme` `notifyThemeRenderers`,
`verify-readsize` `syncRailShown`, `verify-quietquiz` `settleEntrances`,
`verify-home` `toggleHeroMechanics` and `homePagerScroll`, `verify-homepager`
`search`, `verify-figzoom` `openQuestionFigures`, `verify-backup`
`offlineCapable`) is no reason for its body to stay: the page keeps the name as
one line, and the module reaches it through an env arrow into that name, never a
call of its own, so the replacement is still the one reached (the rule
`HOME_MOTION_ENV.self()` set in part 4d). None of the four reasons needed more
than the second.

**What stays the page's.** All for the second reason:

- `labView`, `apexTurnView` and `studyRunsView`: one line each, making the old
  names views of a field a module owns (`LAB`, `APEX_TURN`, `STUDY_RUNS`).
- `apexKit`, `sessionsKit` and `annoPage`: the kit handed to `ApexPanel`,
  `SessionsScreen` and `AnnotationsScreen`, made when it is asked, as an ENV is.
- `apexStandingLines`, `apexStanding` and `apexDid`: one line into
  `ApexSignals`, asking whether its slot was filled before reading it.

**Asked of the owner, and decided.** `buildAI`. Part 4 kept it the page's
because "it is the part that touches the page", which is not one of the four
reasons. The owner decided (8 December 2026) that it moves into `ApexPanel` in
7r, as `ApexPanel.build(APEX_BUILD_ENV)` with the page's one line;
`verify-apexpage` replaces it from inside the page, and every caller (the boot,
`RENDER_ENV`, the panel's own buttons) already reaches it by the page's name or
an env arrow. `ASKED` is empty.

**Rules for every move**, as parts 4 and 6 set them:

- The body moves as it stood, renamed only to reach through its env; undoing
  each rename gives back the shell's text exactly, and that comparison is how
  the move is checked. Every call stays synchronous and in its order.
- The page keeps the old name as one line (`function x(a){ return M.x(a,X_ENV); }`),
  so no inline handler, `ACTIONS` entry, other ENV or suite changes. The ENV is a
  getter for each name read, a setter for each rebound, and an arrow into the
  page's name for each function called. `icon` and `e` are handed as themselves.
- State that only the module uses moves into it; state a browser suite reads stays
  a page `let`, lent by getter and setter.
- A handler that asks with `confirm()` stays where `verify-ui-pure` reads it. None
  of the functions here does.
- Before a function moves, its entry in the map's "Every function the load
  reaches, and what reaches it": the slot, and every `const` its ENV reads, stand
  above the first line named there.
- `node tools/shell-map.js --write` then `--check`; `verify-e1done-pure` with the
  PR's names taken off its list and this table's rows for them set to
  "done (7x)"; the E1 panel's Remaining loses the PR when its list is empty.

**The PRs, in order.** Least entangled first; a module or a subject each, small
enough that the browser suites listed run in Chromium and WebKit in one session.
Every PR runs the pure suites, the map's `--check`, `tests/verify-stats.js` and
the leak guard; registers a new suite as `page-pure` was (`scripts/verify.js`,
`PENDING_RECORD`, its workflow step); shows each new or changed check failing on
an injected defect; and runs `npm test` in Chromium and in WebKit at the end.

1. **7b, dead code.** Removed: `setHomeLayout`, `keyMsg`, `cycleTheme`, `toggleThemeMenu`, `openThemeMenu` (done: removed in part 7b, with `HOME_LAYOUTS`, which only `setHomeLayout` read).
   The map finds no caller of any of them, and neither the page's markup, an inline handler nor an `ACTIONS`, `CHANGE_ACTIONS`, `KEY_ACTIONS` or `SCROLL_ACTIONS` entry names them. `setHomeLayout` lost its last control with the study flow (`verify-home` says so, and still calls it to hold that the choice persists); `keyMsg` became `src/app/apexsetup.js`'s own local (`verify-gemini` and `verify-apexsetup-pure` name the `#keyMsg` element, not the function); `cycleTheme` lost its control to the theme menu (`verify-themes-pure` quotes its line among the theme one-liners); `toggleThemeMenu` and `openThemeMenu` are called only by `verify-readsize`, `verify-theme` and `verify-a11y`, which open Settings through them. The PR changes those suites to call `openSettings`/`closeSettings`, and `verify-home` to hold what the Home screen draws without `setHomeLayout`.
   *Load:* None: nothing the load runs reaches them.
   *Suites that read them by name or text:* `verify-apexsetup-pure` `verify-themes-pure` `verify-a11y` `verify-gemini` `verify-home` `verify-readsize` `verify-theme`.
   *Browser, Chromium while iterating:* `home`, `readsize`, `theme`, `a11y`. *WebKit once at the end:* `readsize`, `theme`.
2. **7c, the lazy loaders.** Into `Lazy` (new, `src/app/lazy.js`): `inkLib`, `figLib`, `loadCirculation`, `loadWiggers`, `loadHeart3d`, `loadClaude` (done: part 7c, `LAZY_ENV` lending `repaintAll` and `circLibP`, held by `verify-lazy-pure`).
   *Load:* `loadWiggers` and `loadHeart3d` are reached at load through `var AMBIENT = (function(){`: `Lazy`'s slot, and every `const` its env reads, stand above that line. The split build names `figLib()`, `inkLib()`, `loadWiggers()` and `loadHeart3d()` in its comments and fills `PF_SRC`, `WIG_SRC`, `HEART3D_SRC` and `CLAUDE_SRC` on `window` (`scripts/build-pwa.js`); the module asks for them on `window` when it is called, never as it loads.
   *Suites that read them by name or text:* `verify-rhythmlab-pure`. *Replaced from inside the page:* `verify-rhythmlab-pure` replaces `loadWiggers` (a pure suite's own context, not the page).
   *Browser, Chromium while iterating:* `lazyink`, `physio`, `lab`, `figzoom`, `home`, `heartreuse`, `stage0`, `pwa` (`--pwa`). *WebKit once at the end:* `lazyink`, `physio`, `home`, `pwa` (`--pwa`).
3. **7d, the trace monitor.** Into `EcgMonitor` (new, `src/ui/ecgmonitor.js`): `ECGMonitor`, `feedbackBlip` (done: part 7d, `ECG_MONITOR_ENV` lending `rhythmMV` and the page's `ECGMonitor`, held by `verify-ecgmonitor-pure`).
   *Load:* None. `ECGMonitor` is a class, so the page keeps `const ECGMonitor=EcgMonitor.bind(ECG_MONITOR_ENV);` (the class closes over the env, which reaches the page's `rhythmMV`) above `LAB_ENV`, `mountHero` and `feedbackBlip`'s line; a `const` is not hoisted, so it stands above the first statement that can make a monitor.
   *Suites that read them by name or text:* `verify-quiz-pure` `verify-rhythmlab-pure`. *Replaced from inside the page:* `verify-rhythmlab-pure` replaces `ECGMonitor` (a pure suite's own context, not the page).
   *Browser, Chromium while iterating:* `lab`, `physio`, `quiznav`, `home`, `loops`, `crisp`. *WebKit once at the end:* `physio`, `lab`, `home`.
4. **7e, the record's writers, the backup and the figures card.** Into `Progress`, `Store`, `ReviewLog`, `Ink`, `StatsScreen`: `loadSeen`, `warnStorage`, `storeReadyOrNull`, `requestPersistence`, `saveLogSoon`, `flushLog`, `logReview`, `saveInkNow`, `saveInkSoon`, `flushInk`, `requestBackupPassphrase`, `validateAnnotationBackup`, `offlineCapable`, `offlinePurge` (done: part 7e; `requestPersistence` went to `StatsScreen` rather than `Store`, since it redraws the Progress screen and writes the page's `PERSISTED`; `storageWarned` and `PERSISTED` stay page `let`s, which browser suites read).
   *Load:* `warnStorage` is reached at `Store.onFailure(warnStorage)` and `loadSeen` was at `let REF = …` (gone since: `RefStore` reads the notes); `Progress`'s slot and `PROGRESS_ENV` already stand above both. `requestPersistence` is the boot's; `Store`'s slot stands above it.
   *Suites that read them by name or text:* `verify-ipad-pure` `verify-quiz-pure` `verify-reviewlog-pure` `verify-statsscreen-pure` `verify-backup` `verify-backupcrypto` `verify-calibrate` `verify-flags` `verify-inksave` `verify-pwa` `verify-store`. *Replaced from inside the page:* `verify-backup` replaces `offlineCapable`.
   *Browser, Chromium while iterating:* `store`, `inksave`, `flushguard`, `backup`, `backupcrypto`, `calibrate`, `windows`, `lazyink`, `flags`, `pwa` (`--pwa`). *WebKit once at the end:* `store`, `inksave`, `flushguard`, `backup`, `backupcrypto`.
5. **7f, several windows.** Into `Shared` (new, `src/app/shared.js`): `refDrafted`, `fieldFocused`, `drawShared`, `showShared`, `takeShared`, `onProgressStorage`, `catchUpShared` (done: part 7f, `SHARED_ENV` lending `S`, `sharedStale`, `SEEN`, `refEditing` and an arrow into each page name called, held by `verify-shared-pure`).
   *Load:* None of the functions; the three listeners (`storage`, `pageshow`, `visibilitychange`) are statements, not functions, and stay where they stand, below `Shared`'s slot and env.
   *Suites that read them by name or text:* `verify-progress-pure` `verify-backup` `verify-windows`.
   *Browser, Chromium while iterating:* `windows`, `backup`, `flushguard`, `reflist`. *WebKit once at the end:* `windows`, `backup`.
6. **7g, reading, theme and focus.** Into `Page`, `TextKit`: `readSize`, `applyReadSize`, `setReadSize`, `readWidth`, `applyReadWidth`, `setReadWidth`, `clearTune`, `readingAnchor`, `displaySettings`, `scheduleDisplaySettings`, `applyFocus`, `toggleFocusMode`, `notifyThemeRenderers`, `themeSystemChanged`, `watchSystemTheme`, `setTheme`, `glassSync`, `setInert`, `keysSeen`, `chInk`, `dismissSplash` (done: part 7g, all into `Page` over `READING_ENV`, `THEME_ENV` and `GLASS_ENV`; `chInk` went to `Page` rather than `TextKit`, which keeps no DOM, since it reads a computed style; `setInert` is `Page.inert`).
   *Load:* `glassSync` is reached at load by the glass IIFE; `applyReadSize`, `applyReadWidth`, `clearTune` and `watchSystemTheme` (with `themeSystemChanged` and `notifyThemeRenderers`) by the boot's statements; `dismissSplash` by the boot. `Page`'s slot (after `store.js`'s) stands above all of them; the new env (`READING_ENV` or more `DISPLAY_ENV` keys) has to stand above the glass IIFE too.
   *Suites that read them by name or text:* `verify-annotations-pure` `verify-cause-pure` `verify-homescreen-pure` `verify-ipad-pure` `verify-page-pure` `verify-quiz-pure` `verify-search-pure` `verify-study-pure` `verify-themes-pure` `_atlas-landing` `verify-a11y` `verify-backup` `verify-focus` `verify-glassbudget` `verify-home` `verify-homepager` `verify-ink` `verify-lab` `verify-layout` `verify-pearl` `verify-readsize` `verify-settings` `verify-theme` `verify-tokens` `verify-windows`. *Replaced from inside the page:* `verify-theme` replaces `notifyThemeRenderers`.
   *Browser, Chromium while iterating:* `readsize`, `settings`, `theme`, `focus`, `layout`, `glassbudget`, `floor`, `tokens`, `splash`, `a11y`. *WebKit once at the end:* `readsize`, `layout`, `theme`, `focus`, `floor`, `splash`.
7. **7h, the Settings sheet.** Into `SettingsScreen` (new, `src/app/settings.js`): `readWidthHtml`, `readSizeHtml`, `updateDisplaySetting`, `syncSettingsControls`, `setHeartModel`, `setHomeWallpaper`, `setHeartMotion`, `buildStamp`, `settingsDevice`, `settingsSpy`, `refreshSettingsThemes`, `closeSettings`, `settingsApex`, `resetDisplaySettings`, `settingsJump`, `openSettings`, `aiSettings`, `setApexOpens`, `setApexGrounded`, `apexOpensFull` (done: part 7h, over `SETTINGS_ENV`; where the sheet returns focus, and the provider it shows, are the module's).
   *Load:* None: the sheet is opened by a tap.
   *Suites that read them by name or text:* `verify-apexpage` `verify-gemini` `verify-homepager` `verify-ink` `verify-layout` `verify-polish` `verify-pwa` `verify-quietquiz` `verify-quiznav` `verify-readsize` `verify-settings` `verify-theme`.
   *Browser, Chromium while iterating:* `settings`, `readsize`, `theme`, `layout`, `apexpage`, `gemini`, `quiznav`, `homepager`, `taps`, `a11y`, `pwa` (`--pwa`). *WebKit once at the end:* `settings`, `readsize`, `layout`, `taps`.
8. **7i, the pen and its rail.** Into `Ink`, `Rail`: `sweepInkHosts`, `inkComp`, `armAutoMinimize`, `disarmAutoMinimize`, `railMin`, `attachNotes`, `drawNotes`, `refreshRail`, `syncInkMode`, `repaintAll`, `mountInk`, `pencilOn`, `syncRailShown` (done: part 7i, over `PEN_ENV`; `autoMinTimer` stays the page's `let`, which `verify-polish` reads).
   *Load:* None at load. `repaintAll` is reached by the boot's resize listener, which runs later.
   *Suites that read them by name or text:* `verify-ink-pure` `verify-page-pure` `verify-pencil-pure` `verify-rail-pure` `verify-inkpaint` `verify-inksave` `verify-lazyink` `verify-polish` `verify-quietquiz`. *Replaced from inside the page:* `verify-readsize` replaces `syncRailShown`.
   *Browser, Chromium while iterating:* `ink`, `inkpaint`, `inksave`, `lazyink`, `polish`, `quietquiz`, `readsize`, `taps`. *WebKit once at the end:* `ink`, `inkpaint`, `lazyink`, `readsize`, `taps`.
9. **7j, the draw's parts and the header's capsule.** Into `Page`, `GNav`: `showCrashScreen`, `settleEntrances`, `mountScrollReveal`, `buildScreen`, `mountChapterBars`, `attachEvents`, `gnavSync`, `gnavGo`, `buildNav` (done: part 7j, over `DRAW_ENV` and `GNAV_ENV`; `tools/shell-map.js` now reads the screens from the env `buildScreen` hands over).
   *Load:* None at load: `gnavSync` is reached by a resize listener and the draw, `showCrashScreen` by the error listener, both later.
   *Suites that read them by name or text:* `verify-gnav-pure` `verify-page-pure` `verify-chapters` `verify-quietquiz`. *Replaced from inside the page:* `verify-quietquiz` replaces `settleEntrances`.
   *Browser, Chromium while iterating:* `render`, `failsafe`, `quietquiz`, `polish`, `chapters`, `layout`, `taps`, `floor`, `homepager`. *WebKit once at the end:* `render`, `failsafe`, `quietquiz`, `polish`, `layout`, `taps`, `floor`.
10. **7k, figures and the related question.** Into `FigViewer`, `Peek`: `figMeasure`, `openFigure`, `openFigureFrom`, `openQuestionFigures`, `peekQuestion` (done: part 7k, over `FIG_VIEWER_ENV` and `PEEK_ENV`, each now lending the page names the moved bodies call; `figMeasure` takes no env).
   *Load:* None.
   *Suites that read them by name or text:* `verify-apexpanel-pure` `verify-figzoom-pure` `verify-md-pure` `verify-peek-pure` `verify-quiz-pure` `verify-apexpage` `verify-figzoom` `verify-homepager` `verify-layout`. *Replaced from inside the page:* `verify-figzoom` replaces `openQuestionFigures`.
   *Browser, Chromium while iterating:* `figzoom`, `figprobe`, `apexpage`, `layout`, `homepager`. *WebKit once at the end:* `figzoom`, `figprobe`, `layout`.
11. **7l, an answer's bookkeeping.** Into `ProgressData`, `ReviewQueue`, `QuizDeck`, `QuizScreen`, `Resume`: `logAnswer`, `logRated`, `logStudyCompletion`, `bumpStreak`, `observeReviewQueue`, `reviewDeck`, `recordAnswer`, `seedFirstCard`, `hapticAnswer`, `announceResult`, `recordResume`, `saveResume`, `clearResume` (done: part 7l, over `PROGRESS_LOG_ENV`, `REVIEW_OBSERVE_ENV`, `REVIEW_DECK_ENV`, `QUIZ_ANSWER_ENV` and `RESUME_ENV`; `hapticAnswer` and `announceResult` read only the browser's own `navigator`, `window` and `document`, and take no env).
   *Load:* None.
   *Suites that read them by name or text:* `verify-confusable-pure` `verify-mock-pure` `verify-quiz-pure` `verify-quizdeck-pure` `verify-resume-pure` `verify-study-pure` `verify-mockscreen` `verify-quiznav` `verify-resume`.
   *Browser, Chromium while iterating:* `quiznav`, `resume`, `calibrate`, `flags`, `mockscreen`, `store`, `loops`, `stage2`. *WebKit once at the end:* `quiznav`, `resume`, `calibrate`.
12. **7m, the ways in and out of a question.** Into `QuizScreen`, `Page`, `RhythmLabScreen`, `PracticeScreen`, `HomeScreen`: `restoreQuizState`, `focusEl`, `clearAnnounce`, `markShown`, `restartQuiz`, `startAdhocQuiz`, `jumpTo`, `goHome`, `goLab`, `goPractice`, `goLabs` (done: part 7m, over `QUIZ_WAY_ENV` and `GO_ENV`, which hand `closePeek` only where the page has it and `homePage` by getter and setter; `focusEl` and `clearAnnounce` read only the browser's own `document`, and take no env).
   *Load:* None. `goHome` is called by name from inside the page by most browser suites; the page keeps it as one line.
   *Suites that read them by name or text:* `verify-annotations-pure` `verify-dailyq-pure` `verify-echoscreen-pure` `verify-echoui-pure` `verify-gnav-pure` `verify-homescreen-pure` `verify-memoryscreen-pure` `verify-mock-pure` `verify-mockreport-pure` `verify-notesearchscreen-pure` `verify-peek-pure` `verify-quiz-pure` `verify-refs-pure` `verify-results-pure` `verify-rhythmlab-pure` `verify-search-pure` `verify-sessionbrain-pure` `verify-sessions-pure` `verify-statsscreen-pure` `verify-study-pure` `_atlas-landing` `_medical-heart` `verify-a11y` `verify-apex` `verify-apexask` `verify-apexpage` `verify-backup` `verify-bankname` `verify-boundary` `verify-braunwald` `verify-calibrate` `verify-chat` `verify-chatfigs` `verify-crisp` `verify-echo` `verify-examdate` `verify-figzoom` `verify-flags` `verify-floor` `verify-flushguard` `verify-focus` `verify-frames` `verify-gemini` `verify-glassbudget` `verify-heartreuse` `verify-home` `verify-homepager` `verify-ink` `verify-inkpaint` `verify-inksave` `verify-lab` `verify-layout` `verify-lazyink` `verify-leads` `verify-loops` `verify-memory` `verify-mockscreen` `verify-pearl` `verify-physio` `verify-polish` `verify-pwa` `verify-quietquiz` `verify-quiznav` `verify-readsize` `verify-reflist` `verify-resume` `verify-settings` `verify-stage0` `verify-stage2` `verify-stage3` `verify-taps` `verify-theme` `verify-voicescreen` `verify-windows`.
   *Browser, Chromium while iterating:* `quiznav`, `resume`, `flags`, `home`, `a11y`, `taps`, `figzoom`, `lab`, `mockscreen`, `homepager`, `focus`. *WebKit once at the end:* `quiznav`, `taps`, `home`, `homepager`.
13. **7n, the notes and their index.** Into `RefSeed`, `Ranker`, `NOTESEARCH_ENV`, as an arrow, `RefsScreen`, `RefImporter`, `RefAssets`, `MemoryScreen`: `refSeedApply`, `indexStep`, `buildIndex`, `warmIndex`, `invalidateIndex`, `search`, `nsSearch`, `refAdd`, `refUpdate`, `refDelete`, `adoptRefs`, `blobBytes`, `blobText`, `refImgSrc`, `refImgSize`, `rateNoteRecall`, `compareMemory` (done: part 7n; `RefSeed.sync` over `REF_SEED_ENV`; the index over `INDEX_ENV`, whose state `IDX`, `VOCAB`, `IDXJOB` and `IDXWARM` stays the page's, which browser suites read; the notes' writers over `REF_STORE_ENV`, `REF` by getter and setter; `REF_IMG_SIZE` is `RefAssets`'s own; `nsSearch` is gone, an arrow into `search` in the kit and `NOTESEARCH_ENV`).
   *Load:* `refSeedApply` and `invalidateIndex` are reached at `let REF = refSeedApply(loadJSON(REF_KEY, []), REF_SEED);`. `RefSeed`'s and `RefStore`'s slots stand above it; `Ranker`'s stands below, so the PR moves `src/core/ranker.js`'s slot above that line (the module reads nothing of the page as it loads), with the index's env. The split build calls `refSeedApply`, `invalidateIndex` and `search` by name (`scripts/build-pwa.js`), so the names stay.
   *Suites that read them by name or text:* `verify-annotations-pure` `verify-apexctx-pure` `verify-apextools-pure` `verify-apexwire-pure` `verify-gnav-pure` `verify-imagesize-pure` `verify-indexwarm-pure` `verify-ipad-pure` `verify-memory-pure` `verify-mock-pure` `verify-notesearch-pure` `verify-notesearchscreen-pure` `verify-phrase-pure` `verify-ranker-pure` `verify-refimgdefer-pure` `verify-refimporter-pure` `verify-refs-pure` `verify-refseed-pure` `verify-search-pure` `verify-statsscreen-pure` `verify-a11y` `verify-assets` `verify-bankname` `verify-boundary` `verify-braunwald` `verify-chat` `verify-flags` `verify-gemini` `verify-home` `verify-homepager` `verify-ink` `verify-layout` `verify-loops` `verify-notesearch` `verify-pearl` `verify-quietquiz` `verify-references` `verify-reflist` `verify-retrieval` `verify-searchwarm` `verify-theme` `verify-windows`. *Replaced from inside the page:* `verify-homepager` replaces `search`.
   *Browser, Chromium while iterating:* `references`, `reflist`, `retrieval`, `searchwarm`, `assets`, `notesearch`, `windows`, `chat`, `pearl`, `homepager`, `boundary`, `pwa` (`--pwa`). *WebKit once at the end:* `reflist`, `references`, `searchwarm`.
14. **7o, the mock exam's record and the voice session.** Into `MockExam`, `MockScreen`, `VoiceSession` (new, `src/app/voice.js`): `mockRead`, `mockWrite`, `mockLoad`, `mockPersist`, `mockFresh`, `apexAway`, `VOICE_SR`, `voiceAvailable`, `voiceSay`, `voiceHear`, `voiceDock`, `startVoice`, `stopVoice`, `runVoice` (done: part 7o, the record over `MOCK_STORE_ENV`, which stands above `S.mock=mockLoad();`, `mockFresh` over `MOCK_FRESH_ENV`, `apexAway` handed the document and `S`, and the voice over `VOICE_ENV`; `_voice`, `_mockWarned` and `_mockLost` stay the page's `let`s, lent by getter and setter, since browser suites and `sessionsKit` read them).
   *Load:* `mockRead`, `mockWrite` and `mockLoad` are reached at `S.mock=mockLoad(); …`, above `src/app/mock.js`'s slot: they go to `MockExam`, whose slot stands above that line, and their env stands above it too. Nothing else here is reached at load.
   *Suites that read them by name or text:* `verify-apexctx-pure` `verify-apexloop-pure` `verify-apextools-pure` `verify-memory-pure` `verify-mock-pure` `verify-progress-pure` `verify-sessions-pure` `verify-statsscreen-pure` `verify-mockscreen` `verify-studyvisuals` `verify-voicescreen`.
   *Browser, Chromium while iterating:* `mockscreen`, `voicescreen`, `studyvisuals`, `memory`, `sessions`. *WebKit once at the end:* `mockscreen`, `voicescreen`.
15. **7p, Apex's wire.** Into `ApexWire`, `ApexClaude`, `ApexContext`, `RefAssets`: `oneTurn`, `oneTurnClaude`, `readApexStream`, `makeStreamPainter`, `apexInstruction`, `aiCtx`, `viaRelay`, `relayAnswered`, `relayKnown`, `apiError`, `refFiguresForHits`, `refImagesForHits` (done: part 7p; `aiCtx` and `apexInstruction` are `ApexContext.ctx` and `instruction` over `APEX_CONTEXT_ENV`, the rest over `APEX_WIRE_ENV`, which stands above the boot; held by `verify-apexwire-pure`, `verify-apexcontext-pure` and `verify-refassets-pure`).
   *Load:* None.
   *Suites that read them by name or text:* `verify-apexctx-pure` `verify-apexloop-pure` `verify-apexpanel-pure` `verify-apexsignals-pure` `verify-apexwire-pure` `verify-memory-pure` `verify-providererror-pure` `verify-assets` `verify-gemini` `verify-memory`. *Replaced from inside the page:* `verify-flushguard` replaces `makeStreamPainter`; `verify-chat` replaces `refFiguresForHits`.
   *Browser, Chromium while iterating:* `chat`, `chatfigs`, `gemini`, `flushguard`, `memory`, `assets`, `apex`, `boundary`, `braunwald`, `bankname`. *WebKit once at the end:* `chat`, `gemini`, `flushguard`.
16. **7q, Apex's conversation and sign-in.** Into `ApexPanel`, `ApexWire`, `ApexTurn`, `AccessGate`: `bindChat`, `fire`, `askApex`, `askApexWhy`, `askApexMisses`, `chatFor`, `apexReady`, `toggleGrounded`, `switchProvider`, `flushNav`, `signinLapsed`, `showSigninBar` (done: part 7q, over `APEX_CHAT_ENV`, above the boot; `aiBusy`, `lastHits`, `lastHitsKey`, `pendingNav`, `AI_GROUNDED`, `apexChipsOpen` and `apexFigsOpen` stay the page's, lent by getter and setter; `signinAsked` is `AccessGate`'s; `askApex` is `ApexPanel.ask` and `showSigninBar` `AccessGate.showBar`; held by `verify-apexpanel-pure`, `verify-apexwire-pure`, `verify-apexturn-pure` and `verify-accessgate-pure`).
   *Load:* `bindChat` and `chatFor` are reached by the boot (an open panel is drawn at launch); `ApexPanel`'s slot stands above it. The sign-in check runs from the `load` listener, later.
   *Suites that read them by name or text:* `verify-accessgate-pure` `verify-annotations-pure` `verify-apexctx-pure` `verify-apexloop-pure` `verify-apexpanel-pure` `verify-figviewer-pure` `verify-homescreen-pure` `verify-ipad-pure` `verify-memory-pure` `verify-mock-pure` `verify-mockreport-pure` `verify-quiz-pure` `verify-results-pure` `verify-search-pure` `verify-sessionbrain-pure` `verify-sessions-pure` `verify-study-pure` `verify-apex` `verify-apexask` `verify-apexpage` `verify-bankname` `verify-boundary` `verify-braunwald` `verify-chat` `verify-chatfigs` `verify-engine` `verify-flushguard` `verify-gemini` `verify-layout` `verify-memory` `verify-readsize` `verify-resume` `verify-stage3`. *Replaced from inside the page:* `verify-quiznav` replaces `fire`.
   *Browser, Chromium while iterating:* `apexask`, `chat`, `quiznav`, `gemini`, `layout`, `resume`, `memory`, `stage3`, `boundary`. *WebKit once at the end:* `apexask`, `chat`, `layout`.
17. **7r, Apex's panel.** Into `ApexPanel`: `apexPanelState`, `apexPanelRestore`, `apexLocalAction`, `apexPutPanel`, `apexFigsFor`, `mountApexAvatar`, `apexSetState`, `apexPulse`, `mountFabAvatar`, `toggleApexFull`, `apexIsFull`, `openHomeApex`, `toggleAI`, `buildAI` (done: part 7r, over `APEX_BUILD_ENV`, which stands above the boot; the figures' memo, `apexFigMemo`, is the module's `figMemo`, since nothing else read it; `aiBusy`, `apexAv` and `fabAvatar` stay the page's, lent by getter and setter, and `homePage` is lent by getter).
   *Load:* `apexPanelState`, `apexPanelRestore`, `apexPutPanel`, `mountApexAvatar` and `mountFabAvatar` are reached by the boot, and so is `buildAI` (an open panel is drawn at launch); `ApexPanel`'s slot stands above it. `buildAI` is read or replaced by `verify-apexpanel-pure`, `verify-page-pure`, `verify-sessionbrain-pure` and `verify-apexpage` (⇄), among the browser suites already listed.
   *Suites that read them by name or text:* `verify-apexpanel-pure` `verify-apexwire-pure` `verify-homescreen-pure` `verify-a11y` `verify-apex` `verify-apexask` `verify-apexpage` `verify-bankname` `verify-boundary` `verify-braunwald` `verify-chat` `verify-chatfigs` `verify-flushguard` `verify-gemini` `verify-homepager` `verify-ink` `verify-layout` `verify-memory` `verify-mockscreen` `verify-polish` `verify-quiznav` `verify-readsize` `verify-resume` `verify-settings` `verify-stage3` `verify-taps`.
   *Browser, Chromium while iterating:* `apex`, `apexpage`, `chat`, `homepager`, `mockscreen`, `readsize`, `taps`, `a11y`, `polish`, `settings`, `layout`. *WebKit once at the end:* `apexpage`, `apex`, `layout`, `readsize`, `taps`.
18. **7s, the session brain.** Into `SessionBrain`: `syncApexBrain`, `apexSessionHtml`, `paintApexSession`, `toggleSessionDetail`, `sessionBrainTap`, `sessionBrainKey` (done: part 7s, `SESSION_BRAIN_ENV` below the slot and above the boot; the picks `sbSel`, `sbAt`, `sbDrawn`, `sbDetail` are the module's).
   *Load:* `apexSessionHtml` is reached by the boot; `SessionBrain`'s slot stands above it.
   *Suites that read them by name or text:* `verify-apexpanel-pure` `verify-page-pure` `verify-sessionbrain-pure`.
   *Browser, Chromium while iterating:* `quiznav`, `apexpage`, `polish`, `a11y`, `taps`. *WebKit once at the end:* `apexpage`, `taps`.
19. **7t, Home's heart.** Into `HeroHeart`, `Bullseye`: `setHeroLesion`, `applyHeroLesion`, `toggleHeroMechanics`, `cssColor`, `mountBullseye`, `mountHero`, `startHeroRotation`, `heroLoadScan`, `paintHeroScanCredit`, `toggleHeroCredit`, `setHeroBeatRate`, `paintHeroLabel` (done: part 7t, over `HERO_ENV` below `HeroHeart`'s slot; the page's `hero…` lets stay, lent by getter and setter, since browser suites read and set them; `heroCreditOpen` and `homeBull` are the modules').
   *Load:* None.
   *Suites that read them by name or text:* `verify-bullseye-pure` `verify-homescreen-pure` `verify-page-pure` `verify-heroart` `verify-home` `verify-polish` `verify-pwa`. *Replaced from inside the page:* `verify-home` replaces `toggleHeroMechanics`.
   *Browser, Chromium while iterating:* `home`, `heroart`, `polish`, `homepager`, `heartreuse`, `loops`, `floor`, `pwa` (`--pwa`). *WebKit once at the end:* `home`, `heroart`, `homepager`, `floor`.
20. **7u, Home's pearl, question of the day and wallpaper.** Into `HomeScreen`, `DailyQ`: `pearlAll`, `pearlOpen`, `pearlNext`, `dailyPaint`, `dailyAnswer`, `dailyAnother`, `duoShow`, `dailyOpen`, `homeWallpaper`, `prefersSteampunk`, `chooseSteampunk`, `toggleAtlasMotion`, `toggleHeroMenu`, `dismissHello` (done: part 7u, with 7v in one PR; the card's five into `DailyQ` over `DAILYQ_ENV`, the rest into `HomeScreen` over `HOME_PAGE_ENV`; `pearlCache`, `pearlSkips`, `dailyRec`, `duoView` and `atlasPaused` stay page `let`s, lent by getter and setter).
   *Load:* None. The split build calls `pearlAll` by name (`scripts/build-pwa.js`), so the name stays.
   *Suites that read them by name or text:* `verify-dailyq-pure` `verify-homescreen-pure` `verify-pearlbake-pure` `_pearl-stability` `verify-floor` `verify-glassbudget` `verify-home` `verify-homepager` `verify-pearl` `verify-pwa` `verify-settings` `verify-windows`.
   *Browser, Chromium while iterating:* `pearl`, `homepager`, `home`, `settings`, `windows`, `floor`, `glassbudget`, `pwa` (`--pwa`). *WebKit once at the end:* `pearl`, `homepager`, `home`.
21. **7v, Home's pager and the Brain page.** Into `HomeScreen`: `brainPick`, `brainTap`, `brainKey`, `homeMotionOK`, `homePagerScroll`, `homePagerSync`, `homeMark`, `homeFillBrain`, `homeGo`, `homeOpen`, `mountHomePager` (done: part 7v, over `HOME_PAGE_ENV`; `homePage`, `homeTween`, `homeLastGo` and `brainSel` stay page `let`s, lent by getter and setter; `homeRaf` and `homeSized` are the module's).
   *Load:* None.
   *Suites that read them by name or text:* `verify-gnav-pure` `verify-homescreen-pure` `verify-page-pure` `_atlas-landing` `verify-a11y` `verify-floor` `verify-frames` `verify-glassbudget` `verify-home` `verify-homepager` `verify-layout` `verify-pwa` `verify-theme`. *Replaced from inside the page:* `verify-home` replaces `homePagerScroll`.
   *Browser, Chromium while iterating:* `home`, `homepager`, `layout`, `a11y`, `floor`, `frames`, `glassbudget`, `theme`, `taps`. *WebKit once at the end:* `home`, `homepager`, `layout`, `taps`.
22. **7w, the frames panel.** Into `FramesPanel` (new, `src/app/frames.js`): `openFrames`, `closeFrames`, `framesWanted` (done: part 7w, `FRAMES_ENV` lending `closeFrames`; the line's timer is the module's; held by `verify-framemeter-pure`).
   *Load:* `framesWanted` and `openFrames` are reached by the boot: `FramesPanel`'s slot stands above it.
   *Suites that read them by name or text:* none.
   *Browser, Chromium while iterating:* `frames`, `stage0`, `splash`. *WebKit once at the end:* `frames`.

**Risks**, as parts 4 and 6 wrote them:

- *The view-transition gap.* `render()` swaps the screen inside
  `startViewTransition`'s callback, so what follows `render()` runs before the
  new screen is in the document. A move adds no frame and no promise; a new
  browser check waits with `tests/_render.js` and never takes the draw as done
  when `render()` returns. 7j moves the draw's own parts (`buildScreen`,
  `settleEntrances`, `mountScrollReveal`, `attachEvents`) and keeps `RENDER_ENV`'s
  order; `verify-page-pure` holds that order.
- *WebKit for what the iPad lays out.* The split and the reading width (7g), the
  Settings sheet and its safe areas (7h), the rail (7i), the figure columns (7k),
  the Apex panel beside the question (7r) and Home's pager (7v) are measured in
  WebKit before the PR is called done; Chromium alone does not establish them.
  WebKit runs do not take the view transition; the PR that touches the draw (7j)
  says its transition path was measured in Chromium alone.
- *Hover.* No move adds a stylesheet rule. Markup a module writes keeps the
  classes it had; a rule a PR adds puts any `:hover` inside `@media (hover:hover)`.
- *The CSS floor.* Inline styles that move (the toast's insets went in part 4b;
  `glassSync`'s `--card-glass`) move with any fallback
  `tests/css-floor-table.json` claims for them; `verify-floor-css-pure` reads
  `src/` as well as the shell.
- *A dark rule's Auto twin.* 7g moves the theme's own functions (`setTheme`,
  `watchSystemTheme`, `themeSystemChanged`, `notifyThemeRenderers`, `glassSync`,
  `inkComp` in 7i reads it too): Auto on a dark device has no `data-theme`, and
  each still asks `prefers-color-scheme` where it asked it.
- *Storage, synchronous and atomic.* 7e moves the writers of the review log and
  the ink, and 7f the taking of another window's record. Each write stays
  synchronous, through `saveJSON` (`Progress.write`) as it is, with #600's guard
  asked first; `verify-flushguard`, `verify-backup`, `verify-store`,
  `verify-inksave` and `verify-windows` run in both engines.
- *The split build.* `scripts/build-pwa.js` calls `pearlAll`, `refSeedApply`,
  `invalidateIndex` and `search` by name from the page, and names the lazy
  loaders in its comments: the one-line names keep the first, and 7c, 7n and 7u
  run `verify-pwa` (`--pwa`).

**Every function.** Status is the PR that moves it, `dead (7b)`, `stays: join`
(the second reason) or `asked`; a row becomes `done (7x)` when its PR merges.
"ENV and load" is what reaches it besides other functions: an ENV, an action
table, or a statement the load runs. "Suites" read its name or its text; ⇄
replaces it from inside the page (or, for a pure suite, from inside its own
copy). The map's section is the heading it stands under.

| Function | Map section | Goes to | Status | ENV and load | Suites |
|---|---|---|---|---|---|
| `ECGMonitor` | live scrolling monitor on a canvas | `EcgMonitor` (new, `src/ui/ecgmonitor.js`) | done (7d) | — | rhythmlab-pure ⇄ |
| `feedbackBlip` | one-shot feedback blip | `EcgMonitor` (new, `src/ui/ecgmonitor.js`) | done (7d) | `QUIZ_ENV` | quiz-pure |
| `loadSeen` | Apple-Pencil annotation · sticky notes · local persistence | gone: the notes' own storage (`src/core/refstore.js`) reads them | done (7e) | — | — |
| `warnStorage` | Apple-Pencil annotation · sticky notes · local persistence | `Progress` | done (7e) | `PROGRESS_ENV` load: `Store.onFailure(warnStorage)` | — |
| `saveLogSoon` | review log | `ReviewLog` | done (7e) | `QUIZ_ENV` `QUIZ_MARK_ENV` | quiz-pure reviewlog-pure |
| `flushLog` | review log | `ReviewLog` | done (7e) | `BACKUP_ENV` | statsscreen-pure store |
| `saveInkNow` | review log | `Ink` | done (7e) | `RAIL_ENV` `BACKUP_ENV` | backup backupcrypto inksave statsscreen-pure |
| `saveInkSoon` | review log | `Ink` | done (7e) | `INK_ENV` `RAIL_ENV` | inksave |
| `flushInk` | review log | `Ink` | done (7e) | `BACKUP_ENV` | statsscreen-pure |
| `logReview` | review log | `ReviewLog` | done (7e) | `QUIZ_RATE_ENV` | calibrate quiz-pure reviewlog-pure store |
| `sweepInkHosts` | ink hosts are released when they leave the document | `Ink` | done (7i) | — | — |
| `inkLib` | the pen's line is one outline, filled (perfect-freehand) | `Lazy` (new, `src/app/lazy.js`) | done (7c) | `INK_ENV` | — |
| `inkComp` | the pen's line is one outline, filled (perfect-freehand) | `Ink` | done (7i) | `INK_ENV` | — |
| `armAutoMinimize` | the pen's line is one outline, filled (perfect-freehand) | `Rail` | done (7i) | `INK_ENV` `RAIL_ENV` | pencil-pure |
| `disarmAutoMinimize` | the pen's line is one outline, filled (perfect-freehand) | `Rail` | done (7i) | `INK_ENV` `RAIL_ENV` | — |
| `railMin` | the pen's line is one outline, filled (perfect-freehand) | `Rail` | done (7i) | `INK_ENV` `RAIL_ENV` | ink-pure polish quietquiz rail-pure |
| `attachNotes` | sticky notes | `Rail` | done (7i) | `RAIL_ENV` | rail-pure |
| `drawNotes` | sticky notes | `Rail` | done (7i) | `RAIL_ENV` | rail-pure |
| `refreshRail` | tool rail | `Rail` | done (7i) | `INK_ENV` `RAIL_ENV` | rail-pure |
| `syncInkMode` | tool rail | `Rail` | done (7i) | `RAIL_ENV` | polish |
| `repaintAll` | tool rail | `Ink` | done (7i) | `RAIL_ENV` | inkpaint inksave lazyink |
| `mountInk` | wire ink layers into the current question render | `Ink` | done (7i) | `RENDER_ENV` | page-pure |
| `storeReadyOrNull` | export and import (survives file:// storage limits) | `Store` | done (7e) | `BACKUP_ENV` | statsscreen-pure |
| `setInert` | export and import (survives file:// storage limits) | `Page` | done (7g) | `RENDER_ENV` | ipad-pure page-pure |
| `requestBackupPassphrase` | export and import (survives file:// storage limits) | `StatsScreen` | done (7e) | `BACKUP_ENV` | ipad-pure statsscreen-pure |
| `validateAnnotationBackup` | export and import (survives file:// storage limits) | `StatsScreen` | done (7e) | `BACKUP_ENV` | flags statsscreen-pure |
| `reviewDeck` | Spaced repetition (FSRS-5, src/core/fsrs.js) + active recall | `QuizDeck` | done (7l) | `QUIZ_DECK_ENV` | confusable-pure quizdeck-pure |
| `observeReviewQueue` | active-recall rating (shown after the explanation, review se | `ReviewQueue` | done (7l) | `STUDY_ENV` `QUIZ_RATE_ENV` | quiz-pure study-pure |
| `bumpStreak` | active-recall rating (shown after the explanation, review se | `ProgressData` | done (7l) | `QUIZ_RATE_ENV` | quiz-pure |
| `logAnswer` | local progress tracking + stats | `ProgressData` | done (7l) | — | — |
| `refSeedApply` | BM25 retrieval over the bank's commentary + the fellow's own | `RefSeed` | done (7n) | load: `let REF=` | references refimgdefer-pure refseed-pure |
| `indexStep` | BM25 retrieval over the bank's commentary + the fellow's own | `Ranker` | done (7n) | — | ranker-pure |
| `buildIndex` | BM25 retrieval over the bank's commentary + the fellow's own | `Ranker` | done (7n) | — | indexwarm-pure phrase-pure ranker-pure |
| `warmIndex` | BM25 retrieval over the bank's commentary + the fellow's own | `Ranker` | done (7n) | `SEARCH_ENV` | indexwarm-pure search-pure |
| `invalidateIndex` | BM25 retrieval over the bank's commentary + the fellow's own | `Ranker` | done (7n) | `BACKUP_ENV` load: `let REF=` | assets boundary braunwald flags gemini pearl references refimgdefer-pure retrieval searchwarm statsscreen-pure |
| `search` | BM25 retrieval over the bank's commentary + the fellow's own | `Ranker` | done (7n) | `APEX_CONTEXT_ENV` `APEX_TOOLS_ENV` `SEARCH_ENV` | a11y annotations-pure apextools-pure apexwire-pure bankname flags gnav-pure home indexwarm-pure ink layout loops mock-pure notesearch-pure notesearch notesearchscreen-pure phrase-pure quietquiz ranker-pure retrieval search-pure searchwarm theme windows homepager ⇄ |
| `refAdd` | reference store CRUD | `RefsScreen` | done (7n) | `REF_IMPORTER_ENV` `APEX_TOOLS_ENV` `REFS_ENV` | a11y apexctx-pure apextools-pure assets memory-pure references reflist refs-pure searchwarm windows |
| `refUpdate` | reference store CRUD | `RefsScreen` | done (7n) | `REFS_ENV` | reflist refs-pure |
| `refDelete` | reference store CRUD | `RefsScreen` | done (7n) | `REFS_ENV` | assets refs-pure windows |
| `blobBytes` | reference store CRUD | `RefImporter` | done (7n) | `REF_IMPORTER_ENV` | ipad-pure refimporter-pure |
| `blobText` | reference store CRUD | `RefImporter` | done (7n) | `REF_IMPORTER_ENV` | ipad-pure refimporter-pure |
| `requestPersistence` | local progress tracking + stats | `StatsScreen` | done (7e) | load: the boot | — |
| `logRated` | local progress tracking + stats | `ProgressData` | done (7l) | `QUIZ_RATE_ENV` | quiz-pure |
| `logStudyCompletion` | local progress tracking + stats | `ProgressData` | done (7l) | `MOCK_RUN_ENV` `QUIZ_ENV` | mock-pure quiz-pure |
| `loadCirculation` | interactive Rhythm Lab | `Lazy` (new, `src/app/lazy.js`) | done (7c) | `LAB_ENV` `PRACTICE_ENV` | rhythmlab-pure |
| `labView` | the lab's state has one owner | one line: the Rhythm Lab's old names as views of `LAB` | stays: join | load: the lab views | rhythmlab-pure |
| `loadWiggers` | the lab's state has one owner | `Lazy` (new, `src/app/lazy.js`) | done (7c) | `LAB_ENV` load: `var AMBIENT` | rhythmlab-pure ⇄ |
| `goLab` | the lab's state has one owner | `RhythmLabScreen` | done (7m) | `ACTIONS` | a11y apex crisp floor frames glassbudget homepager homescreen-pure ink layout leads loops physio polish pwa readsize stage0 stage2 |
| `goPractice` | the lab's state has one owner | `PracticeScreen` | done (7m) | `ACTIONS` | a11y echo examdate frames glassbudget homepager homescreen-pure lab pwa |
| `toggleGrounded` | Apex agent — client-side tool loop | `ApexPanel` | done (7q) | — | bankname boundary braunwald |
| `apexAway` | Apex agent — client-side tool loop | `MockScreen` | done (7o) | `APEX_TOOLS_ENV` | apexctx-pure apexloop-pure apextools-pure memory-pure |
| `flushNav` | Apex agent — client-side tool loop | `ApexTurn` | done (7q) | — | apexctx-pure apexloop-pure memory-pure resume |
| `peekQuestion` | reference-note library UI + related-item peek | `Peek` | done (7k) | — | apexpanel-pure figzoom peek-pure |
| `figLib` | a figure, full size | `Lazy` (new, `src/app/lazy.js`) | done (7c) | `FIG_VIEWER_ENV` | — |
| `figMeasure` | a figure, full size | `FigViewer` | done (7k) | `FIG_VIEWER_ENV` | — |
| `openFigure` | a figure, full size | `FigViewer` | done (7k) | `SELF_TEST_ENV` | apexpage figzoom homepager layout |
| `openFigureFrom` | a figure, full size | `FigViewer` | done (7k) | `ACTIONS` | apexpanel-pure figzoom-pure figzoom md-pure |
| `openQuestionFigures` | a figure, full size | `FigViewer` | done (7k) | `ACTIONS` | quiz-pure figzoom ⇄ |
| `startAdhocQuiz` | a figure, full size | `QuizScreen` | done (7m) | `SEARCH_ENV` `ANNO_ENV` | a11y annotations-pure apexask apexpage figzoom flags floor homepager ink inkpaint inksave lab layout lazyink loops quietquiz quiznav readsize search-pure settings stage2 taps theme windows |
| `jumpTo` | a figure, full size | `QuizScreen` | done (7m) | `ANNO_ENV` `ACTIONS` | annotations-pure apex bankname boundary braunwald chat chatfigs dailyq-pure figzoom flags flushguard gemini home memory peek-pure pwa quietquiz resume search-pure stage0 stage3 |
| `rateNoteRecall` | the reference library screen | `RefsScreen` | done (7n) | `ACTIONS` | — |
| `compareMemory` | the reference library screen | `MemoryScreen` | done (7n) | `ACTIONS` | — |
| `nsSearch` | Search your notes | `NOTESEARCH_ENV`, as an arrow | done (7n) | `NOTESEARCH_ENV` | notesearchscreen-pure |
| `glassSync` | Glass | `Page` | done (7g) | load: the glass IIFE | — |
| `apexTurnView` | the turn's state has one owner | one line: the turn's old names as views of `APEX_TURN` | stays: join | load: the turn views | apexctx-pure apexloop-pure apexturn-pure memory-pure |
| `signinLapsed` | a lapsed sign-in is said, and can be renewed | `AccessGate` | done (7q) | — | accessgate-pure |
| `showSigninBar` | a lapsed sign-in is said, and can be renewed | `AccessGate` | done (7q) | — | ipad-pure layout |
| `apexStandingLines` | a lapsed sign-in is said, and can be renewed | one line into `ApexSignals`, asking for it before it reads it | stays: join | `APEX_TOOLS_ENV` | apexctx-pure apexsignals-pure memory-pure |
| `apexStanding` | a lapsed sign-in is said, and can be renewed | one line into `ApexSignals`, asking for it before it reads it | stays: join | — | apexsignals-pure |
| `apexDid` | a lapsed sign-in is said, and can be renewed | one line into `ApexSignals`, asking for it before it reads it | stays: join | — | apexsignals-pure |
| `aiCtx` | a lapsed sign-in is said, and can be renewed | `ApexContext` | done (7p) | — | apexctx-pure apexsignals-pure memory-pure |
| `chatFor` | a lapsed sign-in is said, and can be renewed | `ApexPanel` | done (7q) | load: the boot | apex apexask apexpage apexpanel-pure |
| `apexPanelState` | what survives a rebuild | `ApexPanel` | done (7r) | load: the boot | apexpanel-pure |
| `apexPanelRestore` | what survives a rebuild | `ApexPanel` | done (7r) | load: the boot | apexpanel-pure |
| `apexLocalAction` | what survives a rebuild | `ApexPanel` | done (7r) | `ACTIONS` | chat |
| `apexKit` | what survives a rebuild | the kit handed to `ApexPanel`, as an ENV is | stays: join | load: the boot | apexpanel-pure |
| `buildAI` | what survives a rebuild | `ApexPanel` | done (7r) | `APEX_SETUP_ENV` `RENDER_ENV` load: the boot | apex apexpage ⇄ apexpanel-pure bankname boundary braunwald chat chatfigs flushguard gemini ink layout memory page-pure polish quiznav readsize sessionbrain-pure settings stage3 |
| `apexPutPanel` | what survives a rebuild | `ApexPanel` | done (7r) | load: the boot | apexpanel-pure |
| `apexFigsFor` | what survives a rebuild | `ApexPanel` | done (7r) | — | apexpanel-pure |
| `mountApexAvatar` | the live avatar | `ApexPanel` | done (7r) | load: the boot | apexpanel-pure |
| `apexSetState` | the live avatar | `ApexPanel` | done (7r) | — | apex apexwire-pure |
| `apexPulse` | the live avatar | `ApexPanel` | done (7r) | — | apex apexwire-pure |
| `switchProvider` | the live avatar | `ApexWire` | done (7q) | `APEX_SETUP_ENV` | — |
| `keyMsg` | the live avatar | removed | done (7b) | — | apexsetup-pure gemini |
| `loadClaude` | the live avatar | `Lazy` (new, `src/app/lazy.js`) | done (7c) | `APEX_SETUP_ENV` `ONE_SHOT_ENV` | — |
| `aiSettings` | the live avatar | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | — | apexpage gemini ink |
| `bindChat` | the live avatar | `ApexPanel` | done (7q) | load: the boot | apexpanel-pure |
| `fire` | the live avatar | `ApexPanel` | done (7q) | — | annotations-pure apexask bankname boundary braunwald chat chatfigs engine figviewer-pure flushguard gemini homescreen-pure layout memory mock-pure readsize search-pure sessions-pure stage3 study-pure quiznav ⇄ |
| `apexReady` | the live avatar | `ApexWire` | done (7q) | — | — |
| `askApex` | the live avatar | `ApexPanel` | done (7q) | `ACTIONS` | apexask sessionbrain-pure |
| `askApexWhy` | the live avatar | `ApexPanel` | done (7q) | `ACTIONS` | quiz-pure |
| `askApexMisses` | the live avatar | `ApexPanel` | done (7q) | `ACTIONS` | annotations-pure mockreport-pure results-pure |
| `oneTurn` | how much of a thread rides on a request | `ApexWire` | done (7p) | — | apexloop-pure |
| `refFiguresForHits` | how much of a thread rides on a request | `RefAssets` | done (7p) | — | apexpanel-pure chat ⇄ |
| `refImagesForHits` | how much of a thread rides on a request | `RefAssets` | done (7p) | — | assets |
| `makeStreamPainter` | how much of a thread rides on a request | `ApexWire` | done (7p) | — | flushguard ⇄ |
| `apexInstruction` | how much of a thread rides on a request | `ApexContext` | done (7p) | `GEMINI_TURN_ENV` | — |
| `oneTurnClaude` | how much of a thread rides on a request | `ApexClaude` | done (7p) | — | — |
| `readApexStream` | how much of a thread rides on a request | `ApexWire` | done (7p) | `GEMINI_TURN_ENV` | apexwire-pure |
| `viaRelay` | how much of a thread rides on a request | `ApexWire` | done (7p) | — | — |
| `relayAnswered` | how much of a thread rides on a request | `ApexWire` | done (7p) | `GEMINI_MODELS_ENV` `ONE_SHOT_ENV` `GEMINI_TURN_ENV` | apexwire-pure |
| `relayKnown` | how much of a thread rides on a request | `ApexWire` | done (7p) | `APEX_SUMMARY_ENV` | memory |
| `apiError` | how much of a thread rides on a request | `ApexWire` | done (7p) | `APEX_SETUP_ENV` `GEMINI_MODELS_ENV` `GEMINI_TURN_ENV` | gemini providererror-pure |
| `refImgSrc` | how much of a thread rides on a request | `RefAssets` | done (7n) | — | chat homepager pearl refs-pure |
| `refImgSize` | how much of a thread rides on a request | `RefAssets` | done (7n) | — | imagesize-pure |
| `apexIsFull` | how much of a thread rides on a request | `ApexPanel` | done (7r) | `BRAIN_LIVE_ENV` `HOME_MOTION_ENV` | apexpanel-pure homepager homescreen-pure |
| `toggleApexFull` | how much of a thread rides on a request | `ApexPanel` | done (7r) | — | apexpage homepager mockscreen readsize |
| `apexOpensFull` | how much of a thread rides on a request | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | — | — |
| `setApexOpens` | how much of a thread rides on a request | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | `CHANGE_ACTIONS` | apexpage |
| `setApexGrounded` | how much of a thread rides on a request | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | `CHANGE_ACTIONS` | — |
| `openHomeApex` | how much of a thread rides on a request | `ApexPanel` | done (7r) | `ACTIONS` | homescreen-pure taps |
| `toggleAI` | how much of a thread rides on a request | `ApexPanel` | done (7r) | `ACTIONS` | a11y apex apexask apexpage apexpanel-pure bankname boundary braunwald chat chatfigs flushguard gemini homepager ink layout memory mockscreen polish quiznav readsize resume settings stage3 |
| `setHomeLayout` | application logic (v2) | removed | done (7b) | — | home |
| `chInk` | application logic (v2) | `Page` | done (7g) | `BRAIN_ENV` `STUDY_ENV` | annotations-pure homescreen-pure ink quiz-pure search-pure study-pure |
| `adoptRefs` | one record, several windows | `RefsScreen` | done (7n) | — | — |
| `refDrafted` | one record, several windows | `Shared` (new, `src/app/shared.js`) | done (7f) | — | — |
| `fieldFocused` | one record, several windows | `Shared` (new, `src/app/shared.js`) | done (7f) | — | — |
| `drawShared` | one record, several windows | `Shared` (new, `src/app/shared.js`) | done (7f) | — | — |
| `showShared` | one record, several windows | `Shared` (new, `src/app/shared.js`) | done (7f) | — | — |
| `takeShared` | one record, several windows | `Shared` (new, `src/app/shared.js`) | done (7f) | — | backup progress-pure |
| `onProgressStorage` | one record, several windows | `Shared` (new, `src/app/shared.js`) | done (7f) | — | windows |
| `catchUpShared` | one record, several windows | `Shared` (new, `src/app/shared.js`) | done (7f) | — | windows |
| `applyFocus` | focus mode | `Page` | done (7g) | `RENDER_ENV` | page-pure |
| `toggleFocusMode` | focus mode | `Page` | done (7g) | `ACTIONS` | focus windows |
| `notifyThemeRenderers` | focus mode | `Page` | done (7g) | `PROGRESS_ENV` load: `watchSystemTheme();` | theme ⇄ |
| `themeSystemChanged` | focus mode | `Page` | done (7g) | load: `watchSystemTheme();` | — |
| `watchSystemTheme` | focus mode | `Page` | done (7g) | load: `watchSystemTheme();` | — |
| `setTheme` | focus mode | `Page` | done (7g) | `ACTIONS` | _atlas-landing a11y backup cause-pure glassbudget homepager ink lab pearl settings theme themes-pure tokens |
| `cycleTheme` | focus mode | removed | done (7b) | — | themes-pure |
| `readSize` | reading size | `Page` | done (7g) | load: `applyReadSize();` | readsize settings |
| `applyReadSize` | reading size | `Page` | done (7g) | load: `applyReadSize();` | readsize |
| `setReadSize` | reading size | `Page` | done (7g) | `ACTIONS` | readsize settings |
| `readWidth` | reading width | `Page` | done (7g) | load: `applyReadWidth();` | readsize |
| `applyReadWidth` | reading width | `Page` | done (7g) | load: `applyReadWidth();` | readsize |
| `setReadWidth` | reading width | `Page` | done (7g) | `ACTIONS` | home layout readsize |
| `readWidthHtml` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | — | — |
| `readSizeHtml` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | — | — |
| `clearTune` | reading width | `Page` | done (7g) | load: `clearTune();` | — |
| `toggleThemeMenu` | reading width | removed | done (7b) | — | readsize theme |
| `openThemeMenu` | reading width | removed | done (7b) | — | a11y |
| `readingAnchor` | reading width | `Page` | done (7g) | — | — |
| `displaySettings` | reading width | `Page` | done (7g) | `DISPLAY_ENV` | page-pure settings |
| `pencilOn` | reading width | `Rail` | done (7i) | `INK_ENV` | — |
| `syncRailShown` | reading width | `Rail` | done (7i) | `DISPLAY_ENV` | page-pure readsize ⇄ |
| `updateDisplaySetting` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | `CHANGE_ACTIONS` | layout polish quietquiz readsize settings |
| `syncSettingsControls` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | — | — |
| `setHeartModel` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | `CHANGE_ACTIONS` | homepager |
| `setHomeWallpaper` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | `CHANGE_ACTIONS` | homepager |
| `setHeartMotion` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | `CHANGE_ACTIONS` | — |
| `buildStamp` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | — | — |
| `settingsDevice` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | — | settings |
| `settingsSpy` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | — | — |
| `refreshSettingsThemes` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | — | — |
| `closeSettings` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | `ACTIONS` | apexpage gemini layout pwa quiznav readsize settings theme |
| `settingsApex` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | — | — |
| `resetDisplaySettings` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | `ACTIONS` | settings |
| `settingsJump` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | `ACTIONS` | — |
| `openSettings` | reading width | `SettingsScreen` (new, `src/app/settings.js`) | done (7h) | `ACTIONS` | apexpage gemini layout quiznav readsize settings theme |
| `scheduleDisplaySettings` | reading width | `Page` | done (7g) | — | — |
| `recordResume` | navigation | `Resume` | done (7l) | `QUIZ_ENV` | quiz-pure resume-pure |
| `saveResume` | navigation | `Resume` | done (7l) | `QUIZ_START_ENV` `QUIZ_ENV` | quiz-pure |
| `clearResume` | navigation | `Resume` | done (7l) | `QUIZ_ENV` | quiz-pure resume |
| `VOICE_SR` | Voice session | `VoiceSession` (new, `src/app/voice.js`) | done (7o) | — | — |
| `voiceAvailable` | Voice session | `VoiceSession` (new, `src/app/voice.js`) | done (7o) | — | sessions-pure |
| `voiceSay` | Voice session | `VoiceSession` (new, `src/app/voice.js`) | done (7o) | — | — |
| `voiceHear` | Voice session | `VoiceSession` (new, `src/app/voice.js`) | done (7o) | — | — |
| `voiceDock` | Voice session | `VoiceSession` (new, `src/app/voice.js`) | done (7o) | — | studyvisuals voicescreen |
| `startVoice` | Voice session | `VoiceSession` (new, `src/app/voice.js`) | done (7o) | `ACTIONS` | sessions-pure voicescreen |
| `stopVoice` | Voice session | `VoiceSession` (new, `src/app/voice.js`) | done (7o) | `MOCK_RUN_ENV` `ACTIONS` | mock-pure voicescreen |
| `runVoice` | Voice session | `VoiceSession` (new, `src/app/voice.js`) | done (7o) | — | — |
| `hapticAnswer` | Exam date | `QuizScreen` | done (7l) | `QUIZ_ENV` | quiz-pure |
| `recordAnswer` | Exam date | `QuizScreen` | done (7l) | `MOCK_RUN_ENV` `QUIZ_ENV` | mock-pure quiz-pure quiznav |
| `seedFirstCard` | Exam date | `QuizScreen` | done (7l) | `QUIZ_ENV` | quiz-pure |
| `restoreQuizState` | Exam date | `QuizScreen` | done (7m) | `QUIZ_START_ENV` `MOCKREPORT_ENV` `QUIZ_ENV` | flags mockreport-pure mockscreen quiz-pure |
| `announceResult` | Exam date | `QuizScreen` | done (7l) | `QUIZ_ENV` | mockscreen quiz-pure |
| `focusEl` | Exam date | `Page` | done (7m) | `MOCK_ENV` `STUDY_ENV` `SESSIONS_ENV` `QUIZ_ENV` | flags mock-pure quiz-pure sessions-pure study-pure |
| `clearAnnounce` | Exam date | `QuizScreen` | done (7m) | `QUIZ_START_ENV` `MOCKREPORT_ENV` `QUIZ_ENV` | mockreport-pure quiz-pure |
| `markShown` | Exam date | `QuizScreen` | done (7m) | `QUIZ_START_ENV` `MOCKREPORT_ENV` `QUIZ_ENV` | mockreport-pure quiz-pure |
| `keysSeen` | keys | `Page` | done (7g) | — | — |
| `syncApexBrain` | the master Apex Brain | `SessionBrain` | done (7s) | `RENDER_ENV` | page-pure sessionbrain-pure |
| `apexSessionHtml` | the master Apex Brain | `SessionBrain` | done (7s) | load: the boot | apexpanel-pure sessionbrain-pure |
| `paintApexSession` | the master Apex Brain | `SessionBrain` | done (7s) | — | sessionbrain-pure |
| `toggleSessionDetail` | the master Apex Brain | `SessionBrain` | done (7s) | `ACTIONS` | sessionbrain-pure |
| `sessionBrainTap` | the master Apex Brain | `SessionBrain` | done (7s) | `ACTIONS` | sessionbrain-pure |
| `sessionBrainKey` | the master Apex Brain | `SessionBrain` | done (7s) | `KEY_ACTIONS` | sessionbrain-pure |
| `annoPage` | Your annotations | what `ANNO_ENV.page` hands `AnnotationsScreen` | stays: join | `ANNO_ENV` | annotations-pure |
| `restartQuiz` | Actions | `QuizScreen` | done (7m) | `ACTIONS` | quiz-pure results-pure resume sessionbrain-pure |
| `goHome` | Actions | `Page` | done (7m) | `STATS_ENV` `ACTIONS` | _atlas-landing _medical-heart a11y annotations-pure apex backup bankname calibrate echoscreen-pure echoui-pure floor focus glassbudget gnav-pure heartreuse home homepager ink lab layout loops memoryscreen-pure mockreport-pure mockscreen notesearchscreen-pure pearl polish pwa quietquiz quiz-pure quiznav readsize reflist refs-pure results-pure resume rhythmlab-pure search-pure stage2 statsscreen-pure study-pure taps theme voicescreen windows |
| `mockRead` | Mock exam | `MockExam` | done (7o) | load: `S.mock=mockLoad()` | — |
| `mockWrite` | Mock exam | `MockExam` | done (7o) | `STATS_ENV` `MOCK_RUN_ENV` `SESSIONS_ENV` load: `S.mock=mockLoad()` | mock-pure sessions-pure statsscreen-pure |
| `mockLoad` | Mock exam | `MockExam` | done (7o) | load: `S.mock=mockLoad()` | progress-pure |
| `mockPersist` | Mock exam | `MockExam` | done (7o) | `MOCK_ENV` `MOCK_CLOCK_ENV` `MOCK_RUN_ENV` | mock-pure mockscreen |
| `mockFresh` | the clock and what hides while a block is open | `MockScreen` | done (7o) | `MOCK_ENV` `MOCK_RUN_ENV` | mock-pure |
| `sessionsKit` | the screens | the kit handed to `SessionsScreen`, as an ENV is | stays: join | — | sessions-pure |
| `showCrashScreen` | render | `Page` | done (7j) | `RENDER_ENV` | — |
| `settleEntrances` | render | `Page` | done (7j) | `RENDER_ENV` | page-pure quietquiz ⇄ |
| `mountScrollReveal` | render | `Page` | done (7j) | `RENDER_ENV` | page-pure |
| `buildScreen` | render | `Page` | done (7j) | `RENDER_ENV` | page-pure |
| `gnavSync` | The header's capsule | `GNav` | done (7j) | `RENDER_ENV` | page-pure |
| `gnavGo` | The header's capsule | `GNav` | done (7j) | `ACTIONS` | gnav-pure |
| `buildNav` | The header's capsule | `GNav` | done (7j) | `RENDER_ENV` | page-pure |
| `setHeroLesion` | The header's capsule | `HeroHeart` | done (7t) | `CHANGE_ACTIONS` | homescreen-pure |
| `applyHeroLesion` | The header's capsule | `HeroHeart` | done (7t) | `HERO_HEART_ENV` | — |
| `toggleHeroMechanics` | The header's capsule | `HeroHeart` | done (7t) | `ACTIONS` | heroart home ⇄ homescreen-pure |
| `cssColor` | The header's capsule | `Bullseye` | done (7t) | — | bullseye-pure |
| `mountBullseye` | The header's capsule | `Bullseye` | done (7t) | — | bullseye-pure |
| `mountHero` | The header's capsule | `HeroHeart` | done (7t) | `RENDER_ENV` | bullseye-pure homescreen-pure page-pure |
| `startHeroRotation` | The header's capsule | `HeroHeart` | done (7t) | `HOME_MOTION_ENV` | homescreen-pure |
| `loadHeart3d` | The header's capsule | `Lazy` (new, `src/app/lazy.js`) | done (7c) | `HERO_HEART_ENV` load: `var AMBIENT` | — |
| `heroLoadScan` | The header's capsule | `HeroHeart` | done (7t) | `HERO_HEART_ENV` | — |
| `paintHeroScanCredit` | The header's capsule | `HeroHeart` | done (7t) | `HERO_HEART_ENV` | pwa |
| `toggleHeroCredit` | The header's capsule | `HeroHeart` | done (7t) | `ACTIONS` | homescreen-pure |
| `setHeroBeatRate` | The header's capsule | `HeroHeart` | done (7t) | — | heroart polish |
| `paintHeroLabel` | The header's capsule | `HeroHeart` | done (7t) | — | polish |
| `pearlAll` | The header's capsule | `HomeScreen` | done (7u) | `HOME_ENV` | _pearl-stability homepager homescreen-pure pearl pearlbake-pure pwa |
| `pearlOpen` | The header's capsule | `HomeScreen` | done (7u) | `ACTIONS` | homescreen-pure pearl |
| `pearlNext` | The header's capsule | `HomeScreen` | done (7u) | `PEARL_FIT_ENV` `ACTIONS` | _pearl-stability homescreen-pure pearl |
| `offlineCapable` | Putting the whole bank on the device | `StatsScreen` | done (7e) | `STATS_ENV` `OFFLINE_ENV` | statsscreen-pure backup ⇄ |
| `offlinePurge` | Putting the whole bank on the device | `StatsScreen` | done (7e) | `OFFLINE_ENV` | pwa statsscreen-pure |
| `dismissHello` | Putting the whole bank on the device | `HomeScreen` | done (7u) | `ACTIONS` | glassbudget home homepager homescreen-pure pearl pwa |
| `dailyPaint` | The question of the day | `DailyQ` | done (7u) | — | dailyq-pure |
| `dailyAnswer` | The question of the day | `DailyQ` | done (7u) | `ACTIONS` | dailyq-pure |
| `dailyAnother` | The question of the day | `DailyQ` | done (7u) | `ACTIONS` | dailyq-pure homescreen-pure |
| `duoShow` | The question of the day | `DailyQ` | done (7u) | `ACTIONS` | homepager homescreen-pure |
| `dailyOpen` | The question of the day | `DailyQ` | done (7u) | `ACTIONS` | dailyq-pure homescreen-pure |
| `homeWallpaper` | The question of the day | `HomeScreen` | done (7u) | `HOME_MOTION_ENV` | homescreen-pure settings |
| `prefersSteampunk` | The question of the day | `HomeScreen` | done (7u) | `HOME_MOTION_ENV` | homescreen-pure settings windows |
| `chooseSteampunk` | The question of the day | `HomeScreen` | done (7u) | `ACTIONS` | homescreen-pure |
| `toggleAtlasMotion` | The home screen's three pages | `HomeScreen` | done (7u) | `ACTIONS` | floor glassbudget home homepager homescreen-pure settings |
| `toggleHeroMenu` | The home screen's three pages | `HomeScreen` | done (7u) | `ACTIONS` | home homescreen-pure |
| `brainPick` | The brain on the Brain page | `HomeScreen` | done (7v) | — | home homescreen-pure |
| `brainTap` | The brain on the Brain page | `HomeScreen` | done (7v) | `ACTIONS` | homescreen-pure |
| `brainKey` | The brain on the Brain page | `HomeScreen` | done (7v) | `KEY_ACTIONS` | homescreen-pure |
| `homeMotionOK` | The brain on the Brain page | `HomeScreen` | done (7v) | `BRAIN_LIVE_ENV` | — |
| `homePagerScroll` | The brain on the Brain page | `HomeScreen` | done (7v) | `SCROLL_ACTIONS` | home ⇄ homescreen-pure |
| `homePagerSync` | The brain on the Brain page | `HomeScreen` | done (7v) | — | — |
| `homeMark` | The brain on the Brain page | `HomeScreen` | done (7v) | — | gnav-pure layout |
| `homeFillBrain` | The brain on the Brain page | `HomeScreen` | done (7v) | — | — |
| `homeGo` | The brain on the Brain page | `HomeScreen` | done (7v) | — | _atlas-landing a11y floor frames glassbudget home homepager homescreen-pure layout pwa theme |
| `homeOpen` | The brain on the Brain page | `HomeScreen` | done (7v) | `ACTIONS` | gnav-pure homescreen-pure |
| `mountHomePager` | The brain on the Brain page | `HomeScreen` | done (7v) | `RENDER_ENV` | page-pure |
| `mountChapterBars` | the page the material moved to | `Page` | done (7j) | `RENDER_ENV` | chapters page-pure |
| `studyRunsView` | the page the material moved to | one line: the topic runs' old names as views of `STUDY_RUNS` | stays: join | load: the runs views | study-pure |
| `goLabs` | the page the material moved to | `HomeScreen` | done (7m) | `ACTIONS` | gnav-pure mockscreen sessions-pure |
| `attachEvents` | the page the material moved to | `Page` | done (7j) | `RENDER_ENV` | page-pure |
| `mountFabAvatar` | keeping the progress blob copied | `ApexPanel` | done (7r) | load: the boot | — |
| `dismissSplash` | keeping the progress blob copied | `Page` | done (7g) | load: the boot | — |
| `openFrames` | frames per canvas (#frames) — roadmap E5 | `FramesPanel` (new, `src/app/frames.js`) | done (7w) | load: the boot | — |
| `closeFrames` | frames per canvas (#frames) — roadmap E5 | `FramesPanel` (new, `src/app/frames.js`) | done (7w) | — | — |
| `framesWanted` | frames per canvas (#frames) — roadmap E5 | `FramesPanel` (new, `src/app/frames.js`) | done (7w) | load: the boot | — |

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
