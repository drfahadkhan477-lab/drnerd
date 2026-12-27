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
  under Find a view says one thing to do next, worked out from how the plane
  held differs from the plane wanted.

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
