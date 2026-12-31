---
name: Systole
description: A cardiology study instrument, built around one brass heart
colors:
  primary: "#0369A1"
  on-primary: "#fff"
  accent: "#0284C7"
  teal-ink: "#0369A1"
  teal4: "#E0F2FE"
  bg: "#EFF3F8"
  card: "#FFFFFF"
  border: "#D1DCE8"
  border2: "#E8EEF4"
  text: "#0F172A"
  muted: "#475569"
  navy: "#0F1E3D"
  green-ink: "#046C4E"
  green-bg: "#ECFDF5"
  red-ink: "#B91C1C"
  red-bg: "#FFF1F1"
  amber-ink: "#92400E"
  amber-bg: "#FFFBEB"
typography:
  t-display:
    fontFamily: "DM Serif Display, Georgia, serif"
    fontSize: "48px"
    fontWeight: 400
  t-h1:
    fontFamily: "DM Serif Display, Georgia, serif"
    fontSize: "40px"
    fontWeight: 400
  t-lead:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "19px"
    fontWeight: 700
  t-body:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
  t-meta:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
  t-tiny:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 700
rounded:
  r: "16px"
  r2: "12px"
  r3: "8px"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "20px"
  s6: "24px"
  s7: "28px"
  s8: "32px"
  s9: "40px"
  s10: "48px"
  s11: "64px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.r2}"
  question-card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.text}"
    typography: "{typography.t-body}"
    rounded: "{rounded.r}"
  answer-correct:
    backgroundColor: "{colors.green-bg}"
    textColor: "{colors.green-ink}"
  answer-wrong:
    backgroundColor: "{colors.red-bg}"
    textColor: "{colors.red-ink}"
---

# Design System: Systole

The values above are Daylight's, named as their tokens in `app/css/tokens.css`, which decides. `tests/verify-palette-pure.js`
fails when the two disagree. Other themes restate the same tokens. Who the app is for is in `PRODUCT.md`.

## Overview

**Creative North Star: "The Brass Instrument"**

Systole is a precise instrument made by hand for one job. Its emblem is the mechanical heart on Home: brass gears and
gauges, alive, keeping time. The heart carries the character so that nothing else has to. Around it the app is quiet,
exact and legible, as a good instrument's dial is.

The instrument is judged in use. On a question, the reader sees the stem, the figure and the options, and little else.
Craft shows there as alignment, steady type and controls that answer the hand, not as ornament. Brass texture, gears and
steam stay with the heart; they do not become a skin for buttons and cards.

**Key Characteristics:**

- One living object, on a calm ground.
- White reading surfaces and dark ink; colour is a signal first.
- A serif for names and headings, a plain sans for work, a monospace for measured values.
- Motion that explains or confirms, and stops when asked.

## Colors

Cool paper and navy ink, one blue for action, and three signal colours that never change their meaning.

### Primary

- **Action blue** (`--primary`): the one main action on a screen, with `--on-primary` on it.
- **Accent** (`--accent`): fills, rings and progress. Text in the accent takes `--teal-ink`, which is darker so that it reads.

### Neutral

- **Paper and card** (`--bg`, `--card`): the page and what is read on it.
- **Ink ladder** (`--text`, `--muted`, `--dim`): reading, support, and axis labels.
- **Home's paper**: Daylight's Home restates the ground and accent as warm ivory and deep teal. Inner screens keep the cool set.

### Signals

- **Right, wrong, caution** (`--green-ink`, `--red-ink`, `--amber-ink`, each on its own `-bg`).
- **Chapter hues** (`--chapter-*`): identity only, on what stands for a whole chapter: its tile, its ring, its row. A
  question, on its card or in a list, names its chapter in words with its icon, in neutral ink: some of the hues are the
  signals' own, and there they read as a verdict.

**Echo Studio colour Doppler.** Inside the instrument, red means flow toward the probe and blue means
flow away before aliasing. Beyond the Nyquist limit the colours wrap. These colours encode direction
and speed and carry no verdict. Keep the direction labels beside the scale.

On the fixed instrument ground (#03060b), the small DIM labels measure 8.34:1 and INK measures
15.51:1 after alpha compositing. Reserve FAINT for ticks and baselines (3.20:1). The Echo UI suite
checks both canvases against 4.5:1 for text and 3:1 for lines. These ratios apply to the solid
ground only. Overlays on moving tissue need a separate visual check.

### Named Rules

**The Signal Rule.** Green, red and amber mean right, wrong and caution. They are never decoration.

**The Ink Rule.** A fill colour is not a text colour. Text in a hue takes that hue's `-ink` token, or the hue mixed toward `--text`.

**The Brass Rule.** Brass belongs to the heart.

## Typography

**Display:** DM Serif Display. **Body:** DM Sans. **Measured values:** JetBrains Mono. The sizes are one minor-third scale, named by role.

### Hierarchy

- **Display and headline** (`--t-display`, `--t-h1`): greetings, screen names, a score.
- **Title** (`--t-lead`): a card's heading.
- **Body** (`--t-body`): stems, explanations and notes, scaled by the reader's text size.
- **Label** (`--t-meta`, `--t-tiny`): controls and support, written as a sentence and not in capitals.
  Never what the reader came to read. A label that says what the heading under it says is left out.

**The Own Face Rule.** Every control is drawn in the app's typefaces. A browser's default face in a button is a defect.

## Layout

One centred column, `--measure` wide; reading text is held to `--reading-measure`, which the reader sets: about 70
letters a line on an iPad unless they choose otherwise. On an iPad on its
side a figure stands beside its question. Spacing comes from the four-point scale (`--s1` up). Phones stack the same parts
in the same order. Every header control stays inside the bar at every width.

## Elevation & Depth

Soft, offset shadows in three steps: resting (`--e1`), raised (`--e2`), floating (`--e3`); a hover goes up one. Glass blurs what
is behind navigation and options, within the budget `tests/verify-glassbudget.js` holds. Contrast draws borders in its place.

**The Clear Glass Rule.** No tint, sheen or wash is drawn over text to be read. It goes behind.

## Shapes

Rounded, in three steps: cards (`--r`), controls (`--r2`), small marks (`--r3`). Pills are for chips, the score and Apex.
`tests/verify-sizes-pure.js` refuses any other corner of 7px or more, and any other falling shadow.
A question card's leading edge is the accent, whatever its chapter.

## Components

### Buttons
Firm, plain and flat: no sheen, no blur. Four kinds: one primary per screen, filled in action blue (`.btn-next`); the rest
card-coloured with a border, which is what a bare `.btn` is; a text button for an aside; and `.btn-danger` for what cannot be
undone. Results leads with
retrying the session's misses when it had any, and with Home after one without; what to do stands over the detail. A press scales down
slightly. Keyboard focus draws one accent ring.

### The next step
Home's one filled button, under the greeting: what to do now, in words, with what it holds or what follows on a second
line. It keeps its place whatever changes below it, and stands clear of the heart. On a phone it takes the width.

### Options
Full-width rows with a letter badge, in the stem's size at every width. After answering, the right one and the chosen one say so in words as well as colour.
One ruled out before answering is struck through and muted, its letter ringed with dashes. A tap on it only puts it back, never
answers.

### Chips
Quiet pills for asides: how sure, and why it was missed. Smaller type than an option, the same press area.

### Answers kept back
Search and the related-question card do not give the answer to a question the reader has never tried: search shows it once
it has been tried, the card on Show answer.

### Ratings
Four equal buttons in their own tints, each with when the card returns. They are held at the foot of the window, on a solid
card the width of the question, from the answer until one is chosen, so a review can be rated wherever the page is
scrolled. They stand over the pencil's tools when those are out.

### Header
A floating bar with the mark, the session's score and icon buttons. On tablets it also carries the Home, Brain, Labs and
Chapters capsule.

### The heart
The signature. Live, on Home, driven by the app's rhythm, and paused by the reader's own control or reduced motion.

### Apex
A floating pill with a coloured ring. On a question it is a circle that wears the session's brain, with the place
at its foot. It gives way while a review is being rated, steps aside from a list
scrolled down, and is not drawn on Results or a mock's report.

### Instruments
A lab's card is paper with a dark monitor on it, drawing that lab's own signal in its own hue. Dark is for the instrument;
the name and what it is for are on the paper.
Under the tools, what was last done there is a plain line each, and nothing at all before anything is.
Calipers over a figure are one blue with a white edge, on white paper or black film, and say no time until the reader has set
the scale.

## Do's and Don'ts

### Do:
- **Do** take every colour, size, radius and space from a token.
- **Do** say a state in words as well as colour.
- **Do** give a new colour rule its dark twin and its Auto twin (`AGENTS.md`).
- **Do** check a change at phone, iPad upright and iPad on its side, in a light and a dark theme.

### Don't:
- **Don't** put gears, rivets or metal textures on the interface.
- **Don't** swap the live heart for a picture.
- **Don't** cover an answer with a floating control when there is room beside it.
- **Don't** add a second primary action to a screen.
- **Don't** use emoji where the app has an icon.
