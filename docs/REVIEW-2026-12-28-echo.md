# Echo Studio: versions, the aortic leak and pulmonary hypertension, 28 December 2026

A review of the numbers added to Echo Studio on this date: two further versions of each unknown heart, a changed recipe
for aortic regurgitation and for tricuspid regurgitation, and a table for the probability of pulmonary hypertension.
Observations of this change, not maintained claims. **It is a check against the model and published sources, made by an
AI model. No clinician has reviewed it.**

"Read" means the full page was read; "abstract" and "search summary" mean only that.

## One row to a claim

| Claim | What the model does | Evidence | Limits | Held by |
|---|---|---|---|---|
| A severe aortic leak's half-time is clear of 200 ms, however it is read | 150, 140 and 130 ms by the slope; 170, 156 and 143 ms where the trace itself falls to 0.707. Before: 175 to 198 ms, by where the line was laid | Under 200 ms supports severe: the ASE 2017 band already in `src/core/echo.js` | The half-time is one supporting sign. Many severe chronic leaks read over 200 ms | `verify-echoversions-pure` |
| A stiffer aorta and ventricle shorten it | Aortic compliance 1.5 to 1.2 mL/mmHg and the ventricle's passive exponent 0.020 to 0.022 took the slope reading from about 180 to 150 ms with the orifice unchanged at 0.65 cm² | Griffin and others, 1994, Eur Heart J 15:681, PMID 8056010 (search summary): slope depends inversely on ventricular and aortic compliance. An animal study | **Asymptomatic** chronic regurgitation has a *more* compliant arterial tree than controls (Arq Bras Cardiol 2001, search summary). So the drawn heart is an older or decompensated patient, not a well compensated one: end-diastolic 29 mmHg, aorta 161/33 | the same |
| Every version of a graded heart keeps its grade | Aortic stenosis 4.7, 4.4, 4.9 m/s; low flow 2.9, 2.6, 2.8 m/s with 0.9 to 0.98 cm²; mitral regurgitation 0.55, 0.50, 0.68 cm²; mitral stenosis 240, 260, 290 ms | The bands in `src/core/echo.js` | Low-flow stenosis stays in the *velocity* band "mild" on purpose; its area is severe | `verify-echoblind-pure` |
| The right ventricular pressure taught is the ventricle's | 4v² and the vena cava's band give 49, 56, 42 (strain) and 42, 46, 37 (tricuspid regurgitation) for the engine's 55, 61, 51 and 34, 40, 32 mmHg | The ASE rule for the vena cava, already in `src/core/echo.js` | Within 10 mmHg, which is about what the method can claim | `verify-echoversions-pure` |
| The probability of pulmonary hypertension from peak tricuspid velocity | 2.8 m/s or less: low, intermediate with other signs. 2.9 to 3.4: intermediate, high with other signs. Over 3.4: high | 2022 ESC/ERS Guidelines, Eur Heart J 43:3618, doi 10.1093/eurheartj/ehac237, Figure 5 and Table 10, page 3645: **read** in the document | Other signs count only from two of its three categories. An unmeasurable jet is in the first band, not a negative test. It does not hold where the way out of the right ventricle is narrowed | `verify-echo-pure`, `verify-echoui-pure` |

## What the review found wrong, and changed

- **Tricuspid regurgitation taught a pressure its own heart did not have.** The question asked for 42 mmHg while the engine's
  right ventricle peaked at 30: the drawn vena cava said 15 mmHg and the engine's right atrium was at 9.5. The recipe is now
  fuller, with a little more resistance in the lungs: right atrium 14, right ventricle 34, taught 42.
- **A half-time was wrong whenever the heart rate was moved.** It was worked out for a beat of 0.8 s whatever the rate. The
  1.0 cm² mitral valve read as 1.67 cm² at 55 a minute and 0.63 at 90. Half of that was the next item.

## Found by an audit the same day, and changed

- **Every Doppler reading was taken at fixed tenths of the beat**, which are right at 75 a minute only: systole takes the same
  time at any rate, and so another share of the beat. Tamponade and constriction were said to fall "NaN%" at 110, and a normal
  mitral valve had an area of 11 cm². Each diastole is now found from the aortic valve's own shutting and opening. The 1.0 cm²
  valve reads 1.0 at 50 and 60 a minute and in fibrillation, and the aortic leak 140 to 160 ms from 50 to 95.
- **Where the atrium kicks before early filling is over, nothing is measured.** The two waves run together, and the screen says
  so instead of giving a ratio or a half-time. In this model that begins between 85 and 95 a minute, sooner than in most
  people: its PR interval does not shorten with the rate.
- **A named heart was graded as the controls had left it.** At 100 a minute the severe aortic leak was "moderate", and the
  mitral stenosis took the screen down. The controls now wait for the grade, which is the heart's at rest.

## For the owner

1. **Decided, 28 December 2026: the owner keeps the decompensated aortic leak.** The question was whether it is the one to
   draw, since a compensated one would usually read over 200 ms and could not be graded by its half-time. This settles which
   heart is drawn. It is not a clinical review of its numbers. A later reading doubts the word "decompensated" for a
   ventricle that ejects 75%: `docs/REVIEW-2026-12-28-echo-clinical.md`, which also has a sheet for a cardiologist to sign.
2. The drawn stenoses held for you (0.8 and 1.0 cm²) and the mitral leak (0.55 cm²) are not moved; the versions are beside them.
3. The versions are fitted by running them. None is taken from a patient.
