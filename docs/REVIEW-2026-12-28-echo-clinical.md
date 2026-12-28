# Echo Studio's hearts, read as a clinician would, 28 December 2026

A critical reading of the numbers a student is shown for all 24 hearts and the versions of the unknown ones, against published
sources. Observations of commit `475665c`, not maintained claims. **An AI model made it. It is not a clinician's sign-off:
the sheet at the end is for that.** The owner then decided every doubt, and seven hearts changed: see "Decided". The
tables give the hearts as they were read.

"Abstract" means the PubMed abstract was read. "Search summary" means only that. Pressures are in mmHg.

## What I would question, most important first

| | What the student sees | Why it is doubtful | Evidence | What I suggest |
|---|---|---|---|---|
| 1 | **The left atrium is too low for the ventricle.** Left atrial mean against LV end-diastolic: HFpEF 15 and 31, pseudonormal 10 and 26, mitral regurgitation 15 and 31, aortic regurgitation 16 and 29. The cath lab lists the two together, and asks for the end-diastolic pressure of the first two and the atrial mean of the third | The two are not the same pressure and differ in many patients, but not usually by 13 to 16. In mitral regurgitation the a wave (27) is as tall as the v wave (25). The cause is in the recipes: these atria contract at 0.2 to 0.55 where the normal one is 0.15 | HFpEF, 152 patients: wedge 21.5 ± 5.6, end-diastolic 19.5 ± 5.2 (Mascherbauer 2017, doi 10.1016/j.jchf.2017.08.005, abstract). 2,270 catheterizations: mean difference −1.6, with a wide spread (Hemnes 2018, doi 10.1016/j.chest.2018.08.1033, abstract). A wedge is not quite the atrial pressure | See "What was tried" |
| 2 | **Acute severe mitral regurgitation ejects 89%**, with a left atrial mean of 17 and a v wave of 28 | A ventricle emptied from 167 to 18 mL is hard to believe, and an atrium that has not stretched should be under more pressure than this | No series was found that gives these together; single cases have fractions of 50 to 70% (search summary). **For expert review** | A weaker ventricle and a stiffer atrium |
| 3 | **Tamponade beats at 75 a minute** with a pressure of 63/47 and an output of 2.2 L/min | Most such patients are tachycardic | Tachycardia in 77% (95% CI 69 to 85) of patients with tamponade (Roy 2007, doi 10.1001/jama.297.16.1810, abstract) | Draw it near 110, once its Doppler reads well there; or say that the rate is held at 75 to compare hearts |
| 4 | **E/e′ of 16 with a left atrial mean of 5** in aortic stenosis, and 17 with 7 in the paradoxical low-flow heart | The app says an average E/e′ of 14 or more is one input for raised filling pressure, and this heart's is normal | The ASE 2025 line already in `src/core/echo.js` | A little more volume, so the atrium is raised, or an e′ of 7 to 8 |
| 5 | **The aortic leak was called "decompensated"** in the earlier review, and ejects 75% | A decompensated ventricle has usually begun to fail. This one ejects well at a high filling pressure. It is also smaller, with a wider pulse pressure (128), than chronic disease in one series | Chronic regurgitation: volume 264 ± 64 mL/m², pulse pressure 105 ± 22 (Mann 1975, doi 10.1056/NEJM197507172930302, abstract). The drawn 241 mL is about 127 mL/m² for an average adult | Keep the heart, as decided. Call it "severe, with a raised filling pressure" |
| 6 | **Restrictive filling has a normal vena cava** (1.7 cm, collapsing 62%), which reads as a right atrial pressure of 3. The engine's is 12 | The picture and the catheter disagree | The ASE rule for the vena cava, already in `src/core/echo.js` | Draw it at 2.2 cm with 40% collapse, or leave the right heart out of this one |

### What was tried for the first

On a copy, with only the atrium's contraction and the blood volume changed. Nothing here is in the app.

| Heart | Atrial contraction, volume | LA mean | LV end-diastolic | a / v wave | E to A, by flow |
|---|---|---|---|---|---|
| Mitral regurgitation, now | 0.20, 1900 | 15 | 31 | 27 / 25 | 1.7 |
| Mitral regurgitation, tried | 0.10, 1900 | 19 | 21 | 20 / 30 | 6.1 |
| HFpEF, now | 0.50, 1620 | 15 | 31 | 31 / 19 | 3.4 |
| HFpEF, tried | 0.25, 1800 | 20 | 25 | 24 / 25 | 21 |
| HFpEF, tried | 0.15, 1800 | 21 | 23 | 22 / 26 | 36 |

Mitral regurgitation gains by it: an atrium under more pressure, and a v wave over the a wave. Its orifice and fraction hold (regurgitant
fraction 0.51), though its inflow has less of an A wave. HFpEF can be given the published pressures only by nearly losing its A
wave, which makes it a restrictive heart. The same is true of the pseudonormal one, whose whole point is its A wave. Those two
are a choice about what to teach, not a number to correct.

### Decided, 28 December 2026, by the owner

- **Mitral regurgitation's atrial kick is halved** (0.20 to 0.10). Left atrial mean 19 for an end-diastolic pressure of 21, a wave 20,
  v wave 30. Its two versions follow: 18 for 21, and 21 for 22. Mitral inflow is now E 2.0 and A 0.4 m/s where it was 1.8 and
  1.1, and the version with the largest leak shows hardly an A wave. The orifice and the regurgitant fraction hold.
- **HFpEF and pseudonormal filling keep their A wave**, and so their low left atrium. The cath lab and the explanation now say so.
- **Acute mitral regurgitation's atrium followed from the first.** The app teaches that its left atrial mean is over the chronic
  leak's, and at 17 against 19 that was no longer true. Its atrium is stiffer and kicks less: mean 21, v wave 35. Its mitral
  inflow had an A wave of 0.6 m/s and now shows hardly one. Its ventricle is as it was, and ejects 88%, so the second doubt stands.

This settles what is drawn. It is not a clinical review of the numbers.

### The other doubts, decided the same day from a sheet the owner gave

The sheet sets a target for each doubt and cites Braunwald's Heart Disease, 12th edition, and the guidelines. A script wrote it and it
names no reviewer, so it is the owner's decision and **not a cardiologist's signature**. Its chapter references were not checked.

| Doubt | Target | Now |
|---|---|---|
| 2. Acute mitral regurgitation | Mean 28 to 35, v wave 40 to 60, ejection 68 to 75%, end-systolic volume 42 to 50 mL | 29, 42, 73% and 47 mL. A weaker ventricle, a stiffer atrium and a little more blood |
| 3. Tamponade | A rate of 105 to 115, or a label that it is fixed; systolic 70 to 85, output 2.2 to 2.5, a pulsus of 12 to 20 | The label. 70/52, 2.4 L/min, and a pulsus of 11, the most this model gave |
| 4. Aortic stenosis | Raise the left atrium, or raise e′ to 7 to 8 | e′ is 8 and E/e′ 12. None of 144 fillings raised the atrium to 15, kept an A wave and kept the stenosis out of "very severe" |
| 4. Paradoxical low-flow stenosis | Left atrial mean 16 to 20 | 18, with an E/e′ of 23 and a small A wave |
| 5. Aortic regurgitation | "Severe, with a raised filling pressure" | The Reference tab says so, and that it still ejects well. The heart is as it was |
| 6. Restrictive filling | Vena cava 2.2 cm, collapsing 40% | As asked: it reads 15 for the catheter's 12 |

- **The rate of tamponade.** Over about 90 a minute this model's E and A waves run together, and the fall of E with a breath in is what
  the heart is there to show. "Beta-blocked" was offered as the label too, and not used: it would be a history nobody gave.
- **HFpEF is not changed.** The sheet asks for a left atrial mean of 18 to 22 and an end-diastolic pressure of 22 to 26. None of 216
  settings gave a gap that small with an A wave to see, and the owner had already chosen the A wave.
- **The regional wall-motion heart** had an E/e′ of 14 with a left atrial mean of 7, the same fault. Its e′ is 9 now, for 8.
- **One figure in the sheet is misread.** 264 ± 64 in chronic aortic regurgitation is mL to the square metre, not mL (Mann 1975). The
  drawn 241 mL is a much smaller ventricle than that series had. Nothing was changed for it.

## What held

| Claim | Observed | Evidence |
|---|---|---|
| Constriction has a medial e′ of 8 cm/s or more | The app says 8, the heart has 13 | The 2025 ESC and ACC documents use over 8 (search summary). The Mayo derivation used 9 (Welch 2014, search summary), so both are met with in books |
| Tamponade: mitral inflow falls over 30%, tricuspid over 60% | As the app says | ACC 2025 (search summary) |
| Tamponade and constriction equalize the filling pressures | Right atrium 19 and left 19; 22 and 19 | Definition |
| A previously normal right ventricle cannot raise a mean pulmonary pressure over 40 in acute embolism | About 34, 36 and 32 in the three versions, and tricuspid gradients of 27 to 41, under the 60 of the 60/60 sign | McIntyre and Sasahara 1971, PMID 5155756 (search summary) |
| Right ventricular infarction: high right atrium, low lung pressure, low left atrium | 12, 15/8 and 2 | Definition |
| Mitral stenosis spares the ventricle | Atrium 20, end-diastolic 9, mean gradient 14 | Definition |
| Pulmonic stenosis is mild | 2.1 to 2.5 m/s, under 3. The app does not say "mild"; it could | 2018 AHA/ACC bands (search summary) |
| Low-flow stenoses are low in flow and gradient | Mean gradients 20 to 25 at EF 22 to 24%, and 36 at EF 55% | The 40 mmHg line in `src/core/echo.js` |
| The written teaching points of all 23 diseases | None contradicts a source used here | Read against the sources above and in `docs/REVIEW-2026-12-28-echo.md`; not each looked up again |

## Limits

- Only the numbers and the written points were read. The moving pictures were not judged, and nor were the other labs.
- Several of the sources are summaries of a search, and say so. The owner's own books outrank them.
- One model run is one patient. A number in a published range is not thereby right for the others beside it.

## The sheet to sign

For a cardiologist. Until it is filled in, no clinician has reviewed these hearts.

| | Question | Keep | Change | Note |
|---|---|---|---|---|
| 1a | Mitral regurgitation, with the atrial contraction halved | | | |
| 1b | HFpEF: an A wave, a low left atrium and a note that says so | | | |
| 1c | Pseudonormal filling: the same | | | |
| 2 | Acute mitral regurgitation: mean 29, v wave 42, ejecting 73% | | | |
| 3 | Tamponade at 75 a minute, with the reason given | | | |
| 4a | Aortic stenosis: e′ 8 and a left atrial mean of 5 | | | |
| 4b | Paradoxical low-flow stenosis: a left atrial mean of 18 | | | |
| 5 | The aortic leak: "severe, with a raised filling pressure, and still ejects well" | | | |
| 6 | Restrictive filling's vena cava, 2.2 cm and 40% | | | |
| 6b | Right ventricular infarction: the tricuspid valve never shuts fully (it stays at least 68% open), a fault of the model. The app says not to read it. A stronger ventricle shuts it for part of systole only | | | |
| 7 | Everything under "What held" | | | |

Reviewed by: ____________  Date: ____________
