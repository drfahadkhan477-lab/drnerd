# Product

<!-- impeccable:product-schema 1 -->

What Systole is for and who decides it. Design work reads this first; the look itself is in `DESIGN.md`. The owner
confirmed the user, the measure of success and their order on 21 December 2026. The rest is taken from the documents named.

## Platform

web

## Users

- **First: the owner**, a cardiology fellow preparing for the CPSP's FCPS-II examination in Cardiology, studying on an iPad,
  often offline. When a design choice helps one user and not the other, this one wins.
- **Second: anyone using the public app** with a question bank they have the right to use (`docs/PUBLIC-APP.md`). They
  inherit the owner's design. They arrive with no bank, no reference notes and no history, so every screen still needs an
  honest empty state.

## Product Purpose

Pass the exam, with understanding that lasts past it. Systole turns a question bank into scheduled study: answer,
see why, rate it, and meet it again when it is due.

**Success is that daily study starts fast.** Opening the app leads straight to questions or due reviews, on most days.
When features compete for room or attention, the one that gets the next question on screen sooner wins.

## The exam

Two written papers, one of short answers and one of single-best MCQs, then a clinical examination. In CPSP's guideline
for the clinical part ([Clinical & Viva Voce Fellowship Examination in Cardiology](https://www.cpsp.edu.pk/files/guidelines/clinical/FCPS-IIB/Cardiology.pdf),
which carries no date, so the owner confirms it with their supervisor) its 40 marks are:

| Part | Marks |
|---|---|
| One long case, 60 minutes | 10 |
| At least four short cases, 40 minutes | 10 |
| Twenty stations of two minutes: ECG, X-ray, nuclear, CT, catheter data | 10 |
| Twenty projections of two minutes: echocardiograms and angiograms | 10 |

The question bank is written for another exam (the ACC's, for the ABIM boards). It trains the MCQ paper. Nothing with
options on screen trains the rest, so a feature that asks for an answer before it offers one is worth more than
another way to choose.

## Positioning

The bank's own reader tests but does not schedule, does not know what was chosen, cannot teach across cases and does not
work offline on the ward. Systole does all four, on the device, and keeps its study records there. The real competitor is
the habit of opening that reader, not another app (`docs/ux-discovery/2026-10-27-systole-discovery.md`).

## Operating Context

- An iPad held or propped, by finger, Apple Pencil or keyboard. Phones are supported; the iPad leads.
- Long sessions of reading: stems, figures and explanations.
- A daily loop: Home, due reviews, a chapter or a timed mock, then Brain to see what is held.

## Capabilities and Constraints

- Scheduling by FSRS, a timed mock with no feedback until it is handed in, flags, annotations and reference notes.
- Apex, a tutor that shares study data with a provider only after permission.
- Labs: rhythm, echo, the cardiac cycle and practice, computed from the app's own physiology.
- Works offline. The oldest supported Safari is set in `README.md`, and newer CSS carries a fallback.
- The licensed bank is never published, committed or shown in a report or screenshot.
- **Undecided:** how much each feature is used in real study. The October discovery found almost no study hours, and no
  later document records a session. Treat claims about habits as guesses until one does.

## Brand Commitments

- The name is Systole. The header carries the owner's name and credentials on Home.
- The live, beating heart stays on Home. A static picture in its place is a defect.
- Green, red and amber mean right, wrong and caution, in every theme.

## Evidence on Hand

- `scripts/synthetic-export.js` makes an invented bank for every screenshot and test.
- There are no testimonials, outcome data or user studies. Do not write any.

## Product Principles

1. **The next question comes first.** Remove a decision before adding a feature.
2. **Earn the screen.** Anything beside the question must help answer it or learn from it.
3. **Say only what is known.** No invented readiness, no unlabelled number, no progress that was not measured.
4. **Teach the mechanism.** An explanation or a lab should show why, not only which.
5. **Build on observed study.** The next feature cites a session, not an intuition.

## Accessibility & Inclusion

- WCAG 2.2 AA in every theme, plus a Contrast theme beyond it.
- Press areas of 44 px, a visible keyboard focus, and reduced motion honoured.
- Text size and reading width are the reader's to set.
