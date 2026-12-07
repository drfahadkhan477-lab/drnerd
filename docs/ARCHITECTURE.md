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
| `src/core/` | Models with no DOM: physio, FSRS, pearl, brain, store, flagset, apexsignals, and what has left the shell (markdown, providererror, geminifetch, geminiturn, reviewqueue, apexwire, apexturn, ranker, apextools, apexcontext, apexsummary, and actions, the one delegated listener E2 puts in place of inline handlers) | Must run under Node for the pure suites |
| `src/ui/` | Presenters that draw: wiggers, ecg12, echo, heroRhythm, pencil, livingDiagram, and what left the shell in E1: ink (the pen's layer over a host), pearlcurrent (the ECG along the pearl's card), heroheart (the 3D heart on Home), figviewer (the figure viewer) rail (the pen's tool rail and sticky notes) brainlive (the Brain page, live) and pearlfit (the pearl's card, fitted) | DOM allowed, no business rules |
| `src/lab/` | The Practice Lab: sounds, tracings, strips, heartmap, drill, progress, items, ui | Only `mountPractice()` reaches it |
| `src/app/` | Screens that have left the shell, one file each: results, memory, rhythmlab, annotations, mockreport, search, study, refs, quiz, mock, sessions, stats, home, apexpanel, the Apex panel's markup, refimporter, what the library's Import does with the files picked, apexsetup, the setup panel's controls, and selftest, the on-device self-test | A function of what the page hands it; changes nothing it is given; must run under Node |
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

- *Into a new `src/app/page.js` (`Page`), in 4b:* `toast`, `toTop` and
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
  went; `syncHomeMotion` to Home's (`src/app/home.js` or `src/ui/heroheart.js`),
  handed Home's own state (`heroHeart3d`, `heroMon`, `pearlTrace`, `atlas3D`);
  and `applyDisplaySettings` as `Page.display(DISPLAY_ENV)`. That one reads
  storage through `displaySettings()`, puts the pen's rail away through
  `syncRailShown()`, and measures the page, so it goes last.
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
  moves. `display` is the one no ENV writes yet. A key bound with arguments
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
into one, its entry in the map's "What runs as the script loads" says whether
the load calls it above that slot.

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
2. *Owners.* `closePeek` into `Peek` (held by `verify-peek-pure`; browser:
   `verify-figprobe`, the figure viewer's suites and `verify-taps`) and
   `apexHosted` into `ApexWire` (held by `verify-apexwire-pure`;
   `verify-apexpanel-pure` cuts `function apexHosted(){` to the next `}` line,
   and is changed to the one-line form). WebKit once at the end, for the peek's
   overlay and PhotoSwipe's teardown.

`startQuiz` (with `verify-quizdeck-pure` and `verify-results-pure`, which read
its first lines), `syncHomeMotion` (with `verify-heroheart-pure`, which cuts it)
and `applyDisplaySettings` (with `verify-readsize` and `verify-settings`) follow,
a PR each.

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
