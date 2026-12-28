# Systole design plan: the brass heart, themes, layout and fixtures

> **Status, 14 December 2026** (master at `1b9eaca`): sections A to F and H1 to H4 are done (H1 and H2 #690, #698,
> #699; H3 and H4 #700; F2 #701). What is left needs the iPad or the laptop, in section H below. The rest of this document is the plan as written on 9 December.

> Proposed plan, 9 December 2026. Surveyed on the synthetic build of `faacbdd` in Chromium at iPad and phone sizes;
> rechecked against master at `6627900` before it was committed. File and line references will drift: re-read the
> code before acting on one. Each task names a model and effort, as `docs/ROADMAP-NOTES.md` section 7 does.
> The owner has a private page of this plan with its screenshots and a working prototype of section B.

**In short.** Fix three measured layout defects first. Then make the steampunk heart run on the app's own
physiology, let every theme reach the heart and the feature cards, and give design review fixtures that look like the
real bank. Seven decisions are the owner's (section G); everything else can start in a cloud session.

Every figure below was measured on the dates above, in this container (no WebKit, software WebGL, synthetic content).
None is a record of the iPad, and none is held by a check until a task below adds one.

## A. Fix first: three defects

| # | Defect | Cause | Fix | Check (seen to fail first) |
|---|---|---|---|---|
| A1 | On a phone the mechanical heart covers "Good morning": its box overlapped the heading by 2,184 px² at 390 px wide, 3,469 px² and the rhythm line at 360, 411 px² at 430 | On phones `.hero-medical` takes 38% at the top right (`app/css/home.css`, the `max-width:699px` rule) while `.hero-inner` keeps 64% | Keep the copy clear of the heart's column on phones | No hero text box crosses the heart's silhouette box at 360, 390 and 430 px; the viewer reports the silhouette box beside the vent |
| A2 | The pearl card's chapter label loses the left edge of its first letter on every wrapped line, in every theme and size | `.pearl-cap` keeps the `overflow:hidden` of its one-line ellipsis form after Home's rule lets it wrap | `overflow:visible` on the wrapped label (confirmed in Chromium on the same pearl, before and after) | The label draws the same pixels with and without its clip |
| A3 | In light themes the hero's glow is a grey-teal (Daylight) or brown (Paper) smudge in an empty corner | `#homePage0 .hero-live::before` paints the accent at 20% from the card's top-right corner, written for a heart at the top right; on a landscape iPad the brass heart sits lower | Put the glow behind the heart (from the viewer's projected centre); on light grounds use a contact shadow | The glow's centre falls inside the heart's box; on a light ground the corner matches the card |

*Done (December 2026):* all three. On a phone the heading takes a size that follows the width, so each of the day's
greetings ends before the heart (at 56px "Good afternoon" ran under it at 360, 390 and 430px wide, worse than the morning
case above); the wrapped label is no longer clipped; and with the mechanical heart the tint is centred on it in the dark
themes and not drawn on a light card. The viewer now reports the heart's projected box (`MedicalHeart.silhouette()`).
`verify-homepager` holds each, and each of its checks failed on the old stylesheet.

## B. The heart should run on the app's own physiology

What it is today (`src/ui/medical-viewer.mjs`, `src/ui/medicalheart.js`, the "3D heart handoff" section below): one mesh, one
material, one 2048 px JPEG; drawn once per size. A voltage threshold on the hero's trace starts a 190 ms sine that
scales the canvas by x +9%, y −12% about the vent, and lets out three wisps of steam, grey from `--muted`, which read
as a smudge on light cards. The squash is anchored at the top, so the apex rises toward a fixed base: the reverse of
a real heart, whose apex stays still while the base descends.

`Physio.sample(t)` (`src/core/physio.js`) already gives LV and aortic pressure, LV volume and aortic flow on one
clock. Drive the heart from it:

| Part | Proposed | Cost per frame |
|---|---|---|
| Beat | Ejected share `(EDV − V)/(EDV − ESV)` on the beat clock; the base descends to a still apex; flat through the isovolumetric phases | One CSS transform, as now |
| Steam | Puffs in proportion to aortic flow; an ink per palette (`--steam-ink`) | The same 2D canvas |
| Gauge | A needle at LV pressure, 0 to 150 mmHg, drawn on the overlay over the painted dial, only when the dial is large enough to read | One path on that canvas |
| Rhythms | AF varies with filling; VT weak and fast; VF a quivering needle and no steam; asystole still; PEA (if added) sparks with no output | None |
| Live 3D (later) | Draw while the heart moves, at most 30 fps, behind a setting | Decided by the iPad's battery readings (E5) |

New heart logic belongs in the viewer module, which loads on demand: the shell had 16,801 bytes left under its
320 KiB (gzip level 6, synthetic build, one merge behind `faacbdd`). The owner raised the budget to
340 KiB on 9 December 2026, with master at 325,470 bytes, and to 360 KiB on 18 December 2026, when
the private build reached 348,745 bytes.

*Done (December 2026), B1 and B2:* `MedicalHeart.cycle()` puts the heart on Physio's cycle from the hero's R waves:
the pump is the share of the stroke ejected (still through isovolumetric contraction, the whole stroke at aortic
closure, held through relaxation), scaled for a short filling time; the base descends to a still apex; a puff of steam
leaves for every 9 mL ejected, so VF makes none. `verify-heroheart-pure` and `verify-homepager` hold it.

*Done (December 2026), B3:* the gauge's dial is found in the GLB by a ray cast through its centre in a render (the
same reconstruction puts the known vent exactly where the viewer reports it); the viewer projects it once per size, and a
canvas of its own draws an enamel face, ticks every 25 mmHg and a red needle at the ventricle's pressure from
`MedicalHeart.cycle()` (121 mmHg at its peak, 9 at end-diastole; a weak beat peaks lower; VF quivers near zero).
The colours are tokens (`--gauge-face`, `--gauge-ink`, `--gauge-needle`).

*Done (December 2026), B4:* `MedicalHeart.ejects()` is the table: every rhythm with an organised ventricular beat ejects,
and VF, asystole and PEA do not. PEA is a rhythm of its own in the Rhythm Lab (an organised trace with no pulse), and in
the 3D heart its depolarisation wave still runs while the muscle hardly moves and the outflow valves stay shut.

**Inspect the engine** (owner's decision): a full-screen viewer opened from the hero's menu, so a tap still pauses
the heart. Drag to turn, pinch to zoom, draw only while a finger moves. Hotspots map the metaphor to the physiology:
the gauge to the Wiggers diagram, the exhaust to stroke volume and output, the gears to the conduction system and the
Rhythm Lab, the pipes to the great vessels. The 2048 px texture loads only here; the hero takes a 1024 px one.

*Done (December 2026), B5, in the cloud:* Inspect the engine opens from Settings' Home heart, and from the hero's menu
where that is reachable: over the mechanical heart a tap pauses it and the menu is not drawn, so Settings is the way
there. The heart fills the screen in the theme's stage light; a drag turns it, a pinch, the wheel or + and − draw it
nearer (to 2.5 times), the arrows turn it from the keyboard, and it draws only when one of them moves it. Four hotspots
stand on the gauge (left ventricular pressure, the Wiggers cycle), the exhaust (stroke volume and output, the
pressure–volume loop), the large gear (the conduction system, the Rhythm Lab) and the aortic arch (the great vessels,
Echo Studio); one facing away is hidden. Their points were found as the dial's was, the gauge's within .007 of B3's.
It is a second viewer with its own WebGL context, given back on close. A session on the iPad remains.

*Done (December 2026), H1:* the build reads the metal and polish from the scan's colour and packs them into the
model. The viewer uses the embedded finish on Home and in Inspect. `verify-heartasset-pure` compares its pixels
with the original arithmetic and checks that the viewer no longer reads the colour back.

*Done (December 2026), H2:* Home draws the smaller colour. Only opening Inspect loads the larger one.
The split build keeps it out of the shell and the service worker's install list. The single file carries both
models and decodes the larger one on demand. `verify-heartasset-pure` holds the budgets in `scripts/medical-asset.js`,
and the Home and split-build checks watch the requests and the decoded colours.

*Done (December 2026), H3, in the cloud:* the bundled GLB is cut, not the R2 master: `tools/heart-parts.py` (Blender, or
the bpy module) takes the large gear out of the scan's one fused surface by geometry (its cylinder, in front of the
atrium), caps the hole in dark, lays an enamel face and seven ticks over the painted dial, and adds a needle; Gear and
Needle are pivots on the gear's axis and the dial's normal, each with one mesh, all on the one material and texture.
`tools/heart-parts.mjs` quantizes it and carries the credit over, within the mesh and transfer budgets. The viewer
rests the needle at 0 mmHg and Inspect opens it where the hero's gauge last stood; the hero keeps its overlay. The lever
across the gear's rim is fused to it and turns with it. Turning them live is H4.

*Done (December 2026), H4, in the cloud, off by default:* Settings' Home heart Motion has "Beating, live 3D". While the
heart moves, the model is drawn at most 30 times a second: the needle (H3) at the ventricle's pressure, the gear a tooth
on through each R-R, so it runs in PEA and stands in asystole, and a frame whose pose has not changed is not drawn. The 2D
gauge steps aside; the CSS beat and the steam are as before. Whether it should ever be on by default is E5's question,
answered by the iPad's battery readings.

## C. The heart ignores the theme

Its key, rim and fill lights, exposure and warm stage are constants (`medical-viewer.mjs`; the stage rule in
`home.css`), so all sixteen themes light it the same. Give each palette stage tokens (`--stage-glow`,
`--stage-shadow`, `--steam-ink`, `--brass-key`, `--brass-rim`, `--brass-exposure`), each dark rule with its Auto twin;
the viewer reads them at mount and when `data-theme` or `data-palette` changes: one draw per change, none per frame.
On a landscape iPad the heart filled 17% of the hero card against 30% upright: make it larger, and fold its fourteen
position rules in `home.css` into one table of custom properties per layout band (a refactor of its own).

*Done (December 2026), C2:* the stage tokens are in `app/css/tokens.css` (defaults are the values the viewer and stage
had, so Daylight and Midnight are lit as before); each dark palette rims the brass in its own colour, Ink gets a low lamp
and Contrast no glow. A theme change lights the heart again with one draw. The steam takes `--steam-ink`: grey on a light
card, pale on a dark one (the old steam averaged a luminance of 94 of 255 even on Midnight). `verify-homepager` holds all three.

*Done (December 2026), C3:* on an iPad on its side the mechanical heart has its own box, centred under the words with
the trace behind it: as drawn it covers 28%, 26% and 31% of the hero card at 1024, 1180 and 1366px wide (it was 11%, 11%
and 16%), clear of every greeting (`verify-homepager`).

*Done (December 2026), C1:* one rule in `home.css` places the mechanical heart, from `--hm-t`, `--hm-r`, `--hm-b`,
`--hm-l`, `--hm-w` and `--hm-h`; the phone, upright and on-its-side bands set only those, and `.hero-medical` has left the
anatomical heart's selector lists. Its box and its silhouette were the same, to the pixel, before and after, in every
size and pearl state swept.

## D. The palette stops at the feature cards

The Rhythm, Echo, Practice and Sessions cards and Home's Labs and Apex doors are gradients with fixed hues
(`app/css/tokens.css`, "Labs card accents"); only the first stop, `--navy`, follows the palette, so Paper and Ink get
the same saturated cards. Make them tokens whose defaults are today's values (no change in Daylight and Midnight by
construction), then sets per family: earth pigments for Paper, Amber and Flexoki; low chroma for Ink and Soft Dark;
Frost and Aurora for Nord; Catppuccin's accents; solid cards for Contrast. A pure check holds white text at both
gradient stops to 4.5:1 in every palette.

*Done (December 2026), D1:* the cards and the two doors paint from `--lab-ground` and two stops per card, defaults
the old values. Paper, Amber and the Flexoki pair take earth pigments on a walnut ground; Ink and Soft Dark low chroma;
Nord Snow and Night Frost and Aurora; Latte and Mocha Catppuccin's own hues, deepened. `verify-palette-pure` holds white
type to 4.5:1 on every stop in every palette (lowest 5.38:1).

**Foundry** (owner's decision): a dark brass theme made for the heart. Grounds `#14100C`, `#1E1812`, `#28201A`; text
`#EDE3D1`, muted `#C2B39A`, dim `#A8977C`, accent ink `#DDBD6E`, fill `#A87A2E`, primary `#D2A85A` with label
`#1A130B`; correct `#7FCB9A`, wrong `#F47A8A`, warning `#F28D5C`; lab gradients verdigris `#1B4A40→#2A6B5C`, indigo
`#26244A→#3D3770`, oxblood `#4E1C16→#7E2C20`, brass `#4A3612→#75561C`. Computed by the WCAG formula, every ink cleared
4.5:1 on all three grounds; `verify-ink` would hold that once it is a palette. Every theme multiplies the checks (D6).

*Done (December 2026), D2:* Foundry is the seventeenth theme, on the dark shelf, with the values above and its stage and
lab tokens; `verify-ink` holds its inks on all three grounds and `verify-theme` its swatch to its palette.

Smaller theme work: a picker with a small drawing of Home per palette, grouped Light, Dark, Night reading and
Accessibility; Auto pairs (Auto follows the system within a family, and the pre-paint script learns the pair); and
night-safe decoration in Ink, Soft Dark and Amber (no sheen sweep, low-chroma glows).

*Done (December 2026), D3:* Settings sets the themes on Light, Dark, Night reading (Soft Dark, Amber, Ink) and
Accessibility (Contrast), one radiogroup, each theme a tile with a drawing of Home in its own ground, cards, text,
accent and Labs and Apex doors. The swatch tokens were read from the live palettes, and `verify-theme` holds each to
its palette; `verify-settings` holds the shelves and the tiles, `verify-themes-pure` the shelf of every theme. Auto
previews its D4 pair, Home halved: the light theme's day beside the dark one's night.

*Done (December 2026), D4:* Auto follows the device between a pair, chosen in Settings under the shelves: Systole
(Daylight and Midnight, the CSS deciding, as before), Flexoki, Catppuccin (Latte and Mocha) or Nord (Snow and Night).
The pair is kept on the device (`systole.autopair`), so a backup's schema is unchanged; choosing one chooses Auto.
`Themes.resolve()` gives the theme Auto is drawn as, the change listener redraws it when the device turns, and the
script before paint holds the same pairs. `verify-themes-pure` runs that script for every pair by day and by night;
`verify-theme` taps Catppuccin and turns the device dark.

*Done (December 2026), D5:* in Ink, Soft Dark and Amber no sheen sweeps across the hero, the doors or the Labs cards,
and the cards' art draws without its glow (`verify-homepager`).

*Later (28 December 2026, the owner's choice):* Soft Dark was folded into Flexoki Dark, which it nearly was, both near black with a
teal accent, so there are sixteen themes and Night reading holds Amber and Ink. A choice saved as Soft Dark is drawn as Flexoki
Dark, on the first paint too (`Themes.OLD`). The notes above are as they were written.

## E. Fixtures that look like the real bank

Synthetic figures are grey PNGs with one dark band (`scripts/synthetic-export.js`), options are one short line, and
every screen opens on a first-run profile.

- **F1 Seeded study state**: a synthetic review history, restored through the backup format, so Brain, Progress and
  the due chips draw populated.
- **F2 Real lengths, no real text**: on the owner's laptop, measure the 50th, 90th and 99th percentile lengths of
  stems, options, explanations and chapter names, commit only the numbers, and draw synthetic lengths from them, with
  stress strings (units, Greek letters, ≤ ≥ ±, long drug names, tables).
- **F3 Procedural figures**: ECG strips and 12-leads from `rhythms.js` and `leads12.js`, echo-like sector fans, through
  the existing PNG encoder, at the sizes `verify-figzoom` and `verify-selftest` need.
- **F4 Contact sheets on demand**: `tools/design-shots.js`, screens × themes × sizes with the header cropped. A review
  aid, never a gate.

*Done (December 2026), F1 and F4:* `tools/design-shots.js` draws contact sheets of screens × themes × sizes, clipped
below the header; with `--history` it first plays six weeks of study through the page's own FSRS, review log and practice
records (`tests/_study-history.js`), so Brain, Progress and the due chips draw real shapes, and stops if the page took none.

*F2, the laptop's half, ready to run (December 2026):* `tools/text-lengths.js` reads the export (or a bank folder or
package) and writes `tests/fixtures/text-lengths.json`: per stems, options, commentaries and chapter names, the count
and the 50th, 90th and 99th percentile lengths, and nothing else; it refuses a synthetic build. With that file,
`scripts/synthetic-export.js` pads each placeholder to a length drawn from those percentiles (deterministic; stress text
only where its draw has room), and `verify-synthetic-pure` holds both. On the laptop: `node tools/text-lengths.js
source/<export>.html`, then commit the one file.

*Done (December 2026), F2:* the owner ran it on the export; `tests/fixtures/text-lengths.json` holds the numbers, and
the synthetic bank's stems, options and commentaries are drawn from them. The plain option placeholder is the bare
`Synthetic option A`, so the shorter half of the options can reach the bank's lengths.

*Done (December 2026), F3:* the synthetic figures are rhythm strips on ECG paper, rows of a rhythm drawn by
`src/core/rhythms.js` on its 1 mm and 5 mm grid, and one in four an echo-like sector of speckle, at the sizes the figure
suites need; deterministic, no one's figure.

## F. Order of work

One task per session; each new or changed check seen to fail (`AGENTS.md`); Chromium while iterating, WebKit once at
the end.

| Task | Where | Check | Model, effort | Owner? |
|---|---|---|---|---|
| A1 Phone heading clear of the heart | Cloud | No hero text crosses the silhouette at 360, 390, 430 px | opus, medium | |
| A2 Pearl label drawn whole | Cloud | Same pixels with and without the clip | sonnet, medium | |
| A3 Glow behind the heart | Cloud | Glow centre in the heart's box; light corners match the card | opus, medium | Pick from two screenshots |
| C1 One geometry table for the heart | Cloud | Pixel-identical at eight sizes, motion off | sonnet, high | |
| C2 Stage tokens; viewer re-lights on theme change | Cloud | One draw per change; lights read from tokens | opus, high | |
| C3 Larger heart on a landscape iPad | Cloud | Share of the hero at or above the target at 1024, 1180, 1366 | opus, high | The size |
| D1 Feature hues as tokens, then palette sets | Cloud | White on both stops ≥ 4.5:1 per palette | fable, high; sonnet, medium | Approve the sets |
| B1 Beat from LV volume | Cloud | Flat in isovolumetric phases, peak at end-ejection | opus, high | |
| B2 Steam from aortic flow | Cloud | Puffs follow volume ejected; none in VF and asystole | opus, high | |
| B3 Live gauge needle | Cloud | Angle maps pressure; needle pixels move | opus, high | |
| B4 Rhythm behaviour table | Cloud | Each rhythm's output asserted | sonnet, medium | PEA |
| B5 Inspect the engine | Cloud, then iPad | WebKit CI and a session on the iPad | fable, xhigh; opus, high | Yes or no |
| H1 Bake the metal map at build time | Cloud (bundled GLB); laptop re-run on the R2 master | Runtime loop gone; same pixels within a tolerance | opus, high | Done (see B) |
| H2 Hero and inspect levels of detail | Cloud, from the bundled colour | Budgets in `scripts/medical-asset.js` | opus, high | Done (see B) |
| H3 Gears and needle as their own nodes | Cloud (Blender's bpy) | Named nodes; four draws at most | opus, high | Done (see B) |
| H4 Live 3D beat on demand | Cloud, then iPad | Battery readings (E5) | opus, high | Done, off by default; E5 decides more |
| D2 Foundry | Cloud | `verify-ink` and the palette checks | sonnet, medium | Yes or no |
| D3 Picker with previews | Cloud | Accessibility and tap suites | opus, high | |
| D4 Auto pairs | Cloud | The pre-paint map holds each pair | opus, high | Yes or no |
| D5 Night-safe decoration | Cloud | No sheen; chroma cap measured | sonnet, medium | |
| F1–F4 Fixtures | Cloud (F2: laptop, numbers only) | As in section E | sonnet or opus | Done |

## G. Decisions for the owner

1. How the heart beats: a CSS beat shaped by the physiology now, or live 3D later. *Recommended: CSS now, live 3D
   after the battery readings.*
2. The gauge: a needle drawn over the dial, or the needle and gears cut out in Blender. *Recommended: the overlay first.*
3. Inspect mode, opened from the hero's menu. *Recommended: yes.*
4. PEA as a rhythm. *Recommended: yes; it is the case the engine shows best.*
5. Foundry, a seventeenth theme.
6. Auto pairs.
7. Contrast on pixels: `verify-contrast` was removed at the owner's request; D1 and D2 lean on pure checks.

## H. What is left, and who does it (14 December 2026)

| Item | Where | Who |
|---|---|---|
| H1 Bake the metal map at build time | Cloud: the bundled GLB is CC BY and in the repository, so the bake needs no R2 | Done (#690) |
| H2 Hero 1024 px and Inspect 2048 px levels | Cloud, from the bundled 2048 px colour | Done (#698, #699) |
| H3 Gears and needle as their own nodes | Cloud, Blender's bpy | Done (#700; owner said yes) |
| H4 Live 3D beat on demand | Cloud, then iPad | Done behind a setting (#700); E5's readings decide any default |
| E5 Battery readings | iPad, `#frames` (`docs/IPAD.md`) | Owner, one session of 30 minutes or more |
| B5 Inspect the engine on a real iPad | iPad | Owner, one session |
| F2 Real lengths, laptop half | Laptop, private export, numbers only | Done (#701; owner ran it) |

The re-run of H1's bake against the R2 master happens on the laptop at the next private build; nothing else here needs it.

The mechanical heart is "Heart of the Problem – medical" by Brian Trepanier, CC BY 4.0
(`assets/medical-heart/ATTRIBUTION.md`).

## Quiet Atlas continuation

*Folded in from the "Quiet Atlas continuation" section in December 2026.*

Open the existing repository in Claude Code or Codex and use this prompt:

> Read AGENTS.md and inspect Git status before editing. Continue the Quiet Atlas
> design in app/css/home.css and app/systole.html. Preserve private inputs,
> reference notes and images, study state, backups, stashes and other worktrees.
> Keep Memorizer outside this task. The selected design (the owner's, November
> 2026) is one glass page: the early hero (a greeting, Systole, the bank in one
> line and the live rhythm), the pearl under a small heading, the existing
> interactive heart, and a door to Brain and one to Labs at its foot. There is
> no navigation rail, tab bar, sideways swipe or session strip. Tablet Home, Brain and Labs landing pages
> should fit the viewport; long reading, enlarged text and small windows must
> remain accessible through scrolling. Preserve alternative palettes and dark
> mode. Do not replace the physiological heart with a static illustration.
>
> *Since the UI revamp (November 2026, [UI-REVAMP.md](UI-REVAMP.md)):* Home's first page keeps all of the above. The other
> screens wear a glass capsule in the header band on a tablet (Home, Brain, Labs, Chapters). It is a labelled group of
> buttons, not a tab bar (no `role="tab"`, no `.home-tabs`), and while it is up it takes over each back button whose
> destination it names. Phones, focus mode and the screens a question is read on have no capsule and keep their back
> buttons. `src/app/gnav.js` and `app/css/gnav.css` say where it shows; `tests/verify-gnav-pure.js` and
> `tests/verify-homepager.js` hold it.
>
> *Since S11 (December 2026, [ROADMAP-NOTES.md](ROADMAP-NOTES.md)):* the hero carries one button under its greeting, the
> next step (`src/core/nextstep.js`), Home's only filled one. It is not the session strip: no counts of its own, no meter.
> `tests/verify-homestart.js` holds it clear of the heart and of the words.
>
> Run affected Home, homepager, pearl, typography, accessibility and theme
> checks in Chromium and WebKit. Follow the repository's negative-test evidence
> requirements. Use synthetic content for public checks. Locate and hash the
> owner's export and complete reference library before a private build. Build
> the app, regenerate the PWA, and validate the actual release artifacts. Never
> infer current success from a previous conversation's test counts.
>
> Before a production release, verify the owner's deployment authorization,
> current Cloudflare project, Access protection, final source commit and full
> private validation. Preserve existing credentials and bindings. Keep licensed
> content and raw validation logs outside Git. Report measured results,
> limitations, artifact provenance and deployment status accurately.

The Home styling is scoped to the landing pages so question reading keeps its
existing measure. The three pages still sit side by side in the pager, but only
Home's doors move it (homeOpen), and Brain and Labs each open with a Home
button that goes back to the door it came by. What is due is reviewed from
Brain's Review; the 20-minute plan is in Chapters.

A different account cannot automatically access another session's files or
credentials. Prefer using the existing laptop checkout. Otherwise transfer
committed source through Git and the licensed inputs through a separate private
archive; authenticate Cloudflare separately. Never include secrets in a handoff
archive, and avoid concurrent agents editing or deploying the same checkout.

Build using the actual private export path:

```powershell
npm run build -- ".\source\ACCSAP_12_super_v12.html"
if ($LASTEXITCODE -ne 0) { throw "Build failed" }
npm run pwa
if ($LASTEXITCODE -ne 0) { throw "PWA build failed" }
```

Consult `node scripts/verify.js --help` and the current suite registry before
choosing validation options. Prepare reader assets before enabling offline test
mode. Keep synthetic preview outputs separate from private release outputs.

### Private validation checkpoint

See `docs/validation/quiet-atlas-private-checkpoint.json` for the latest measured
status. The licensed input archive has now been recovered and hash-verified.
The initial full run was interrupted after reproducing a short-portrait reading
failure. A layout correction is committed, but its focused probe is not a full
suite pass. Rebuild the PWA and complete the listed validation gates before
merging or deploying. Raw logs remain under the ignored
`build/private-validation/atlas-release/` directory in the current workspace.


The owner subsequently clarified that the redesign must preserve the previous
Home behavior: a real pearl is visible on arrival and the physiological heart
animates without an entry action. The invitation is now only the empty-library
fallback; Recall, Paragraph, Read note and Another pearl remain on Home. The
illustration is an optional view. A pearl explicitly requested with Another
pearl must not be replaced by the automatic fitter; Show all provides access
when it needs more room.

Short portrait layouts compact the model row, session-strip description and
first-visit hint before reducing reading space. The reading font floor, hint
text and touch controls remain unchanged. Browser checks should start directly
on the visible pearl and live model, rather than entering an invitation first.

`docs/validation/quiet-atlas-home-redesign.json` records the earlier invitation-led
composition. Treat it as historical evidence, not validation of the current
interaction behavior. Keep current local validation and build provenance separate
from those earlier checkpoints.

## 3D heart handoff

*Folded in from the "3D heart handoff" section in December 2026.*

The Home hero uses Brian Trepanier's CC BY 4.0 mechanical heart. Attribution and the model source are in `assets/medical-heart/ATTRIBUTION.md`. The bundled web GLB is `assets/medical-heart/heart.glb`, derived from the owner's original in private Cloudflare R2. Keep the original Blender and GLB files in R2 as editable sources.

The original GLB has 1,120,452 triangles and is 38,731,604 bytes. Build 599 used 358,461 triangles and 14,627,688 bytes. The optimized model has 81,789 triangles, one draw primitive and is 2,612,200 bytes. Its SHA-256 is `7c5053556d428ca036d327190d022ca0c27c07506d459258646e01015389ad00`. Its texture is 2048 pixels. The conversion uses glTF Transform 4.4.0, with parameters in `scripts/medical-asset.js`.

The fixed camera, sizing and WebGL resource cleanup are in `src/ui/medical-viewer.mjs`. ECG-driven contraction and smoke are in `src/ui/medicalheart.js`. Home layout and controls are in `app/css/home.css` and `src/app/home.js`. The fallback and lifecycle are wired in `app/systole.html`. The PWA build is `scripts/build-pwa.js`. See `docs/BUILD.md` for the asset override and build instructions.

Before release, build with the private export, exercise the actual model in Chromium and WebKit including pause, reduced motion, navigation and offline fallback, and verify the Cloudflare Access-protected production deployment. Never commit licensed question-bank material or credentials.

## Quiet Atlas design comparison

*Folded in from the "Quiet Atlas design comparison" section in December 2026.*

> Historical composition review. The owner has since restored the previous
> Home interaction: pearls and the live physiological heart appear immediately.
> The invitation is only an empty-library fallback and the illustration is an
> optional view. The invitation-led interactions described below are superseded;
> see the "Quiet Atlas continuation" section above for current behavior. Earlier captures do not
> establish the current build's validation status.

final result: pass with documented visual differences

This is the visual-composition review, not a declaration of release readiness.
Full application validation is tracked separately in the validation checkpoints.

### Reference and captures

The visual target is the owner's attached ivory Quiet Atlas Home, including the
large “Make one idea stick.” heading, three learning steps, anatomical heart,
left navigation and bottom session strip. The black letterboxing is outside the
app. The final Home capture uses a 1312×910 viewport matching that app region.
The source was inspected in the conversation; a source-image file is not stored
in this repository. Captures remain private under
`build/private-validation/atlas-release/1312-0.png` and the corresponding tablet
viewport files. No combined source/capture image is committed.

### Reviewed steps

1. **Home invitation — visually healthy.** The serif heading, ivory/teal colors,
   horizontal Observe → Explain → Recall flow, prominent heart, search and
   session strip now follow the reference composition. Session counts come from
   the real deck; the empty queue opens Chapters rather than claiming 12 due.
2. **Begin recall / Reveal / Back — functional.** The invitation opens the real
   pearl reader, hides the answer, reveals it on request, and restores focus on
   return. Read note opens its source. Long text keeps scrolling access.
3. **Brain — visually healthy.** Chapter progress and the existing brain remain
   accessible in the compact tablet layout.
4. **Labs — visually healthy.** Rhythm, Echo and Practice remain visible with
   their study-tool entry points.

All three landing pages fit the measured 1180×820, 834×1194 and 1024×768
viewports without page overflow. These geometry observations are recorded in the
private capture log; they do not mean long reading content never scrolls.

### Accessibility and motion

Focused Chromium and desktop WebKit checks cover the landing interactions,
keyboard rail navigation, typography, accessibility, alternate themes and touch
areas. The new illustration respects reduced motion and Pause. Explore in 3D
retains the physiological model and a separate Chambers & flow control. A
subsequent full run exposed native caption-scroll timing; Home/End now explicitly
move within the caption region, with the existing regression retained.

### Remaining visual differences and limits

- The heart is an original generated illustration, not the exact reference
  image. Its decorative anatomy is labeled as illustrative; reference callouts
  are not reproduced. The interactive physiological model remains separate.
- The existing logo, selected-rail colors and theme controls are retained with
  minor differences from the mockup. Paper texture is not reproduced.
- Portrait adapts to the taller viewport; phone and enlarged reading content
  may scroll. Desktop WebKit is not a physical iPad measurement.
- Production has not been updated. A full green application run is still a
  separate release gate; do not infer it from this visual review.


### Latest-master integration

Integrated origin/master through 5126783, including the Apex rail placement
(Echo remains in Labs), scanned-model attribution/menu, pearl sizing/readability,
chapter resume and CI changes. Fresh captures confirm the invitation, heart and
session strip on the combined source. Portrait review caught the legacy hero
summary leaking through a more-specific upstream rule; the corrected selector
keeps that copy hidden. Geometry checks at 1312×910, 834×1194 and 744×1000 show
Home, Brain and Labs fitting their page viewport. The focused reader reclaims
the session strip's space and uses a compact hero on short portrait tablets.

The visual comparison passes with the differences listed above. Full private
Chromium and WebKit/PWA validation remains a separate, pending release gate.
