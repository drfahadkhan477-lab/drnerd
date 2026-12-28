# Echo Studio research and scope

Reviewed 2026-10-17 against the society sources below. This is an educational
reference and arithmetic tool, not an automated echo report or HFpEF diagnosis.

- [ASE diastolic function, 2025](https://www.asecho.org/guideline/left-ventricular-diastolic-function-by-echo/)
  supersedes the 2016 document. The former four-variable vote has been removed
  from the HFpEF teaching page. Contextual interpretation replaces misleading
  universal normal ranges for annular velocities and pressure-related indices.
  The [full guideline](https://www.asecho.org/wp-content/uploads/2025/07/Left-Ventricular-Diastolic-Function.pdf)
  distinguishes diagnosis of dysfunction (Figure 2) from filling-pressure
  estimation (Figure 3). Displayed thresholds explicitly name the figure;
  the app does not implement either algorithm as a diagnostic calculator.
- [ASE right heart, 2025](https://www.asecho.org/guideline/right-heart-in-adults-pulmonary-hypertension/)
  supports comprehensive assessment. The UI explains the assumptions behind
  IVC-based pressure and the difference between RV and PA pressure when there
  is outflow obstruction. A missing TR envelope is not a negative PH test.
- [ASE reporting, 2025](https://www.asecho.org/guideline/guidelines-for-the-standardization-of-adult-echocardiography-reporting/)
  informed clearer units, acquisition context and explicit interpretation limits.
- [ASE artifact guidance announcement, 2026](https://www.asecho.org/news/ase-publishes-guideline-document-dedicated-to-cardiac-ultrasound-artifacts/)
  informed the acquisition-quality reminder. No society diagrams or tables are
  reproduced; the app contains original short summaries and publisher links.
- [W3C tab pattern](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)
  informed manual keyboard activation, arrow focus movement, panel associations
  and focus retention after rendering.

Calculator groups and responsive presentation are implementation choices based
on these needs. Valve bands retain their named ACC/AHA and ASE editions; this
work does not claim that all reference data have been replaced with one latest
clinical model. Source documents require connectivity; summaries and arithmetic
remain available offline. Clinical review is still needed before patient-care use.

Regression evidence is generated in the ignored private-validation directory.
The new input-domain checks were observed failing with the old core restored;
the grouped fields, contextual interpretation, warning and source-rendering
checks failed with the old UI restored. Reversing a numerical range and removing
a range each failed the corresponding data-contract check. Restoring the old
navigation failed keyboard behavior, and removing group markup failed the
phone-layout check. Sources were restored before final validation.

## The live picture

Added December 2026, in place of the schematic whose one shape was scaled up and
down. Reference and Visual guide show a simulated echocardiogram that beats: ten
views, in 2D, colour and Doppler, of the normal heart and of each diagnosis.

It is computed, not filmed, and says so on the screen.

- **The beats** are the app's own circulation engine's. Each heart is a recipe
  for it (`EchoHeart.CASES`): a stenosis is a smaller valve, a leak an orifice,
  tamponade a stiff sac. `tools/echo-bake.js` runs the engine and keeps one beat,
  or one breath where the breath is the sign, in `src/core/echobeats.js`.
- **The outlines** are geometry driven by those beats (`src/core/echoheart.js`),
  in centimetres. Their sizes are chosen inside the reference ranges of
  `src/core/echo.js`, or past them where the diagnosis says so. A narrowed valve
  is drawn to scale in short axis. The shapes themselves are original drawings and
  simplified: they are not traced from a patient, and regional wall motion,
  the coronary arteries and most of the pulmonary veins are not drawn.
- **The scan** (`src/core/echoscan.js`) lays the outlines into the beam's own
  coordinates and gives each tissue its loudness and speckle, so that shadowing
  and the drop-out of a wall along the beam follow from it. Chamber walls and
  leaflets that face the probe are brighter than the blood they bound, and the
  fan is drawn with its own edge. Colour is the speed along the beam, by
  continuity, wrapped past the limit, and is painted only in the blood, a
  margin inside that edge. The pulmonary vein in an apical view stops short of
  the far field, so early filling does not streak the sector rim.
- **The signs** (`src/core/echosigns.js`): each line of "What to look for" is
  shown at its place, in its view, at its moment. One curve is drawn rather than
  computed, the late-peaking outflow trace of hypertrophic cardiomyopathy,
  because the engine has no outflow tract that narrows as it empties. The tissue
  Doppler of the annulus is drawn from three speeds given for each heart. The
  clicks on a continuous wave are its own valve's, where the beat has it open
  and shut.

`tests/verify-echoheart-pure.js` holds the picture to the tables beside it: what
is measured on the model is graded by the same bands, and passes the numbers the
diagnoses' own lines name. It does not make the model a reference: the numbers
are one invented patient's for each diagnosis, and the drawings have had no
clinical review.

## The Simulator

The Simulator tab puts a probe in the reader's hand. The probe goes anywhere on
the front of a patient's chest, is turned, tilted and rocked, and the machine
beside it shows the slice that it cuts, live. Nothing is filmed or looked up:

- **The body** (`src/core/echobody.js`): a baked skin
  (`assets/echo/ATTRIBUTION.md`), and ribs and a breastbone laid under it as
  curves. A pose is a place on the skin and three angles.
- **The solid** (`src/core/echovolume.js`): a heart in three dimensions that
  answers what lies at any point at any moment. Every size, valve opening and
  blood speed is `EchoHeart.state()`'s, so a diagnosis is the same heart as in
  Reference. Lung, a rib and a probe that has left the skin stop the beam.
- **The machine**: the same receiver as the live picture's
  (`src/core/echoscan.js`), fed by the slice in place of a drawn view. It has
  2D, colour, continuous wave along a cursor, and M-mode.
- **The patient** (`src/ui/echobody3d.js`) and **the screen**
  (`src/ui/echosim.js`): WebGL for the body, a canvas for the machine. The cue
  under the two pictures says one thing to do next, worked out from how the plane
  held differs from the plane wanted.
- **The layout**: the machine and the patient are two cards of one shape, level
  at the top and the foot. The hint is under both, and the probe's movements and
  the picture's settings under that, so on an iPad either way up all of it is on
  one screen. The window lit is the one the probe is at, and the cursor's slider
  waits until a mode reads along it.

- **The score** (`src/core/echoacquire.js`): choosing a view starts an attempt.
  Half of it is time, from the first movement until the view is held still, and
  half is how direct the way was, in centimetres and degrees. Show me carries the
  probe, so it is not scored. The two rules are this app's own and tell one
  attempt from the next; they measure nobody's scanning. The best of the visit
  stands on the view's button and is not kept.

What it leaves out: chords, coronary arteries, movement with the breath, a
patient who is turned on the left side, and any difference between one chest and
the next. Continuous wave reads the speed along the cursor, so off the jet it
reads low, as on a patient. The windows were placed so that each view can be
reached between these ribs; they are one invented chest's, not a map for a real
one. Nobody clinical has reviewed it. `tests/verify-echovolume-pure.js` holds the
solid to the state it is made from and `tests/verify-echosim.js` holds the
screen.

## Source check of the live picture, 26 December 2026

Master at `b5ddc7a2`. Echo Studio runs each `EchoHeart.CASES` recipe at 75
beats a minute. That recipe is not the Rhythm Lab preset of the same name.
These figures are observations of that commit, not maintained claims. No
recipe, cutoff, or teaching sentence was changed.

`Circulation.measure` can read end-diastolic pressure at atrial onset when
ventricular activation leaves a residue of about \(2 \times 10^{-7}\) at the
start of a beat. The pressures below that say “R wave” are the sample just
before activation passes \(10^{-3}\).

The normal picture, breath held:

- Ejection fraction 61%, inside the ASE 2015 range of 52 to 72% printed
  beside the studio.
- Ejection time 290 ms. Weissler, Harris and Schoenfeld, PMID 5640345,
  predict 286 ms for men at 75 a minute.
- Isovolumic relaxation 56 ms. The Mayo Doppler series, PMID 8133658, found
  76 ± 11 ms under age 50.
- Left-ventricular pressure at the R wave 12.3 mmHg. Braunwald and
  colleagues, PMID 17533672, found 5 to 12 mmHg, mean 8.7. The suite
  average on the same run is 6.4 mmHg.
- Left atrial mean pressure 4.6 mmHg, inside that paper’s range of 2 to
  12 mmHg and below its mean of 7.9. Right atrial mean pressure 1.1 mmHg.
- Aorta 119/79 mmHg. Pulmonary artery 25/10 mmHg, mean 16 mmHg.

The diagnosis pictures that the physiology source check also reads:

- Mitral stenosis uses a valve area of 1.0 cm², not the Rhythm Lab’s
  0.85 cm². Mean gradient 14.5 mmHg. Pulmonary artery 39/25 mmHg, mean
  32 mmHg. Left atrial mean 20 mmHg. The 2020 ACC/AHA stages list
  pulmonary artery systolic pressure above 50 mmHg. The 2022 ESC/ERS
  definition of pulmonary hypertension is a mean pressure above 20 mmHg.
- Mitral regurgitation in the studio is its own recipe. Regurgitant
  fraction 47%, below the studio’s own line of 50% or more for severe
  primary regurgitation. End-diastolic volume 240 mL. Aorta 120/71 mmHg.
  The studio grades this heart by PISA orifice and regurgitant volume.
- Constriction: mitral E variation 26.7%, past the studio’s line of 25%.
  Early filling 71%. Inspiratory right-atrial change +0.09 mmHg. The suite
  gap between left and right end-diastolic pressure is 1.4 mmHg.
- Heart failure with preserved ejection fraction: ejection fraction 65%,
  R-wave filling pressure 31 mmHg.

Whether any of these readings should change a recipe or a sentence is left
for the owner.

## Left atrial mean on the right-heart lesions

The drawn acute strain heart and the right ventricular infarct heart had a left atrial mean pressure below nought, and the cath lab printed that figure. Both recipes now fill the left heart enough for that mean to stay above nought. The strain heart still keeps its tricuspid gradient under the 60 mmHg its line names, and the infarct heart still keeps pulmonary systolic pressure below acute strain. Left atrial mean pressure is not a wedge pressure. The drawings have had no clinical review.

## Studio lifecycle

The studio facade can choose a drawn heart, a view that heart names, a picture mode, and whether the picture plays. An unknown heart or a view that heart does not name is refused. It does not add a pressures panel. Left atrial mean pressure is not a wedge pressure.

## Prosthetic mitral stenosis

A stenotic mitral prosthesis is drawn beside the native stenosis. Its orifice is wider than the held native stenosis, its leaflets do not dome, and its diastolic jet is slower than that native heart. Its half-time is shown and sent to the calculator, but no area is worked out from it, because 220 divided by the half-time is a formula for native valves. The held stenosis and leak numbers are not moved. Left atrial mean pressure is not a wedge pressure. The drawing has had no clinical review.

## Filling patterns and a regional wall

Pseudonormal filling, restrictive filling and a regional wall-motion abnormality are drawn as their own hearts. Pseudonormal inflow keeps an E over A like the normal heart, with a slow annulus and a higher left ventricular end-diastolic pressure. Restrictive filling has hardly an atrial kick, and the walls are not the thick walls of the drawn amyloid heart. The regional heart thickens its back wall less than its septum, and its ejection fraction sits between the normal heart and the globally weak ventricle. These recipes do not move the held stenosis and leak numbers. Left atrial mean pressure is not a wedge pressure. The drawings have had no clinical review.

## Acute regurgitation and right ventricular infarction

Acute severe mitral regurgitation and right ventricular infarction are drawn as their own hearts. The acute leak goes into a smaller atrium than the drawn chronic regurgitation, and its left atrial mean pressure is higher. The infarct heart has a larger right ventricle and a lower pulmonary jet than acute right ventricular strain. These recipes do not move the held stenosis and leak numbers. The drawings have had no clinical review.

## Two further hearts

Paradoxical low-flow stenosis and functional mitral regurgitation are drawn beside the earlier hearts. Their recipes do not move the held aortic stenosis, mitral stenosis or mitral regurgitation numbers. The paradoxical heart keeps a preserved ejection fraction, a smaller cavity and a lower peak velocity than the drawn severe stenosis. Functional regurgitation empties less than the drawn prolapse leak, and its leaflets are held down. Neither reading is a patient study. The drawings have had no clinical review.

## Acquisition practice

The Reference picture can open a live probe trainer on a synthetic mannequin.
Drag to a window, then rotate and tilt to the plane. Missing the window blanks
the image. An oblique plane loses echoes with depth. Gain and depth change the
scan only. M-mode draws one steerable beam against time. Calipers measure a
frozen 2D or colour frame in centimetres. Two saved frames stay in memory until
reload. This trainer does not add a pressures panel. Left atrial mean pressure
is not a wedge pressure. The drawings have had no clinical review.

## Visual guide

The normal heart, stopped at end-diastole and at end-systole, beside a real echo
of the same view. The branching infographic is a study workflow, not a
replacement for a society diagnostic algorithm.

A real ultrasound example and a separately labelled anatomical illustration
are bundled with their attribution and license links; see
[asset credits](../assets/echo/ATTRIBUTION.md). The standalone file embeds them;
the PWA extracts content-addressed JPEG files, and the Simulator patient's skin, and precaches them for first-use
offline viewing. The split app also strips comments from its application
handlers to preserve the existing transfer budget without changing source
documentation or weakening the test.

## An unknown heart, and what Doppler samples

The Reference tab can ask instead of tell. **Unknown heart** puts one of
seventeen hearts on the screen with its name, signs, numbers, grades and
outline held back, all ten views and every Doppler sample open, and five names
to choose from (`src/core/echoblind.js`). The first answer stands. The verdict
says what settles it and, for a wrong name, what that heart would have shown.
The count is of this visit only. The hearts left out of
the pool are ones the pictures do not tell apart well enough. The five names
and the lines that settle them are written for teaching and have had no
clinical review.

Once it is named, the verdict sets the scan beside the heart: for each place
its findings show (its own signs, in their view and mode, without the signs
drawn on another shape of it), whether the picture went there, with a Show me
for those it did not; and how many views, colour views and Doppler samples
were opened. A 2D finding counts as seen under colour, which draws the same
picture beneath it. This adds no clinical claim: the places are the signs the
Reference tab already shows.

An unknown heart can be asked in the Simulator too, and is scanned there with
the probe. A view counts as seen there once it is held under Find a view;
Doppler samples are counted on Reference. Show me in its verdict opens the
finding on Reference, where the sign is drawn.

Named, aortic stenosis, low-flow aortic stenosis and mitral stenosis are then
graded from the number their trace prints: peak velocity, or the area by
pressure half-time; mitral regurgitation from its orifice by PISA, worked out
from the shell's radius, its aliasing velocity and the leak's peak, which the
question gives. Right ventricular strain and tricuspid regurgitation ask for the
right ventricle's systolic pressure instead: four times the square of the jet on
the trace, and the right atrial pressure `src/core/echo.js` gives for the vena
cava's width and collapse. The wrong choices are the gradient alone and the sums
with the other two atrial pressures, and the answer says which was taken.
The grade is held back on the screen until it is chosen,
then shown on the table's own scale. Low-flow stenosis reads milder by velocity
than its valve area, and the verdict says so. The grades are the bands already
in `src/core/echo.js`; no number is new.

Aortic regurgitation is graded by its pressure half-time, read off the leak's own
trace. Its recipe was changed for that, since on the preset the half-time fell on
either side of the 200 ms line by how it was read
([the review](REVIEW-2026-12-28-echo.md)).

**Versions.** Each of the seventeen has two further versions (`VERSIONS` in
`src/core/echoheart.js`): the same heart in another patient, run by the same
engine, in the same grade. A heart asked again is never in the version it was
last asked in, so the sum has to be done again. A version takes the place of its
heart, recipe and beat together, until the question is left.

**Coming back.** A heart named wrongly gets a card on the study schedule
(`src/core/echostudy.js`, the record's `hearts`), and is due the next day by the
same FSRS as a question. Home offers it once no question is due, the Labs card
counts it, and Unknown heart asks what is due first. Named rightly at first sight
a heart gets no card. The grade that follows the name is practice, and does not
move the card.

**From a question.** Once a question is answered, its topic tags, or else its
chapter, offer the heart in Echo Studio. The question's text is never read for it
(`docs/CONTENT-SCHEMA.md`).

Doppler can be sent to any of twelve samples on any heart. The outflow tract's
pulsed trace is new: its speed is the valve's flow over a tract 2.2 cm across.
Its integral, with the valve's, gives back the area the engine was given: 0.79
of 0.8 cm² in the drawn aortic stenosis.

## Value check, 27 December 2026

The physiology models, the lesion presets, Echo Studio's tables and its hearts were read against published figures.
What was wrong was changed, each with a check; the drawn stenoses (0.8 and 1.0 cm²) held for the
owner were not. The figures are from abstracts and tables, and this is not a clinical review.

- **End-diastolic pressure** was read at the atrial kick instead of the R wave, for the rounding described above. It is
  now read at the R wave: 12 mmHg rather than 6 in the normal heart. Everything the cath lab and its question say of
  end-diastolic pressure moves with it.
- **Mitral stenosis in the Rhythm Lab** held right and left atrial means both near 19 mmHg, which is equalisation, not
  stenosis. Before valvuloplasty the medians are 8 and 18 mmHg (58 patients,
  [PMC11431111](https://pmc.ncbi.nlm.nih.gov/articles/PMC11431111/)).
- **Chronic mitral regurgitation in the Rhythm Lab**, called compensated, had a right atrium at 21 mmHg over a left at
  13, and an aorta at 163 over 104. With 60 mL or more regurgitant, patients with a preserved ventricle had 7 ± 4 and
  a wedge of 14 ± 4 ([PMC6307562](https://pmc.ncbi.nlm.nih.gov/articles/PMC6307562)).
- **Low-flow, low-gradient stenosis** was given 1.1 cm², outside its own definition of 1.0 cm² or less. It has 0.9.
- **Hypertrophic cardiomyopathy**: "two thirds obstruct only on provocation" was wrong. Of 320 patients, 37% had 50 mmHg
  at rest and another 33% obstructed only with exercise (Maron 2006, PMID 17088454).
- **Amyloidosis**: the monoclonal protein screen comes first, and scintigraphy once AL is excluded
  ([ACC 2023](https://www.acc.org/Latest-in-Cardiology/ten-points-to-remember/2023/01/19/14/49/2023-acc-consensus-on-cardiac-amyloidosis)).
- **Doppler direction**: the aortic and pulmonary leaks, and the pulmonic jet, were on the wrong side of the baseline.

The annular velocity and E/e′ cutoffs were read again in the 2025 ASE document's own figures and stand.

## Further corrections, 27 December 2026

- The colour shells closing in on a mitral leak were drawn for an orifice of
  0.45 cm² in every heart: true only of the old regurgitation recipe. Each is
  now its own heart's (0.55, 0.32 and 0.70 cm²), so a radius read on them gives
  back that orifice by PISA. The aortic leak's shells were 0.45 cm² too, for
  an orifice of 0.65 cm²; they are now its own, and the pulmonary leak's its
  0.40 cm². The aortic orifice is written into its recipe at the preset's value,
  so the baked beats do not change.
- More of what each unknown heart's answer claims is now held to the heart as
  drawn: tamponade's atrium caving in before its ventricle, its full vena cava
  and its E falling with a breath in by more than the 25% of its own line;
  constriction's bouncing septum and full vena cava; the large left atrium of
  mitral stenosis and of HFpEF. All were already true; now each would fail if
  it stopped being so.

- The shut cusps of the regurgitant aortic valve leave a gap, as its line says.
- Outflow obstruction in hypertrophic cardiomyopathy is a gradient of 30 mmHg or
  more at rest or provoked. The 50 mmHg line is the one for considering septal
  reduction.
- On the owner's word, the mitral regurgitation recipe's orifice is 0.55 cm²,
  from 0.45. Its regurgitant fraction is 52%, from 47%, past its own line of 50%
  or more. Ejection fraction is 71% and forward output 6.2 L/min.
- Restrictive filling was tuned on the misread pressure. At the R wave its
  end-diastolic pressure was below pseudonormal filling's, against its own line.
  Its ventricle is stiffer and its circulation fuller: 30 mmHg against 26.
- Not changed, and still for the owner: isovolumic relaxation of 56 ms, and the
  pulmonary pressure of the mitral stenosis recipe.
