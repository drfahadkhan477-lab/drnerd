# Systole design plan: the brass heart, themes, layout and fixtures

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

What it is today (`src/ui/medical-viewer.mjs`, `src/ui/medicalheart.js`, `docs/3DHEART-HANDOFF.md`): one mesh, one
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
340 KiB on 9 December 2026, with master at 325,470 bytes.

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
It is a second viewer with its own WebGL context, given back on close. Still to do: the 2048 px texture for this view
(H2, on the laptop) and a session on the iPad.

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
| H1 Bake the metal map at build time | Laptop (R2) | Runtime loop gone; same pixels within a tolerance | opus, high | |
| H2 Hero and inspect levels of detail | Laptop | Budgets in `scripts/medical-asset.js` | opus, high | |
| H3 Gears and needle as their own nodes | Laptop (Blender) | Named nodes; four draws at most | opus, high | Yes or no |
| H4 Live 3D beat on demand | Cloud, then iPad | Battery readings (E5) | opus, high | After E5 |
| D2 Foundry | Cloud | `verify-ink` and the palette checks | sonnet, medium | Yes or no |
| D3 Picker with previews | Cloud | Accessibility and tap suites | opus, high | |
| D4 Auto pairs | Cloud | The pre-paint map holds each pair | opus, high | Yes or no |
| D5 Night-safe decoration | Cloud | No sheen; chroma cap measured | sonnet, medium | |
| F1–F4 Fixtures | Cloud (F2: laptop, numbers only) | As in section E | sonnet or opus | Run F2 |

## G. Decisions for the owner

1. How the heart beats: a CSS beat shaped by the physiology now, or live 3D later. *Recommended: CSS now, live 3D
   after the battery readings.*
2. The gauge: a needle drawn over the dial, or the needle and gears cut out in Blender. *Recommended: the overlay first.*
3. Inspect mode, opened from the hero's menu. *Recommended: yes.*
4. PEA as a rhythm. *Recommended: yes; it is the case the engine shows best.*
5. Foundry, a seventeenth theme.
6. Auto pairs.
7. Contrast on pixels: `verify-contrast` was removed at the owner's request; D1 and D2 lean on pure checks.

The mechanical heart is "Heart of the Problem – medical" by Brian Trepanier, CC BY 4.0
(`assets/medical-heart/ATTRIBUTION.md`).
