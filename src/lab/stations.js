/* ═════════════════════════════════════════════
   stations.js — the Circuit's stations and their mark schemes (issue #974): what is shown, one line about the patient, and
   the points an examiner would want said, in the order they would be said.

     STATIONS   [{ id, kind, key, sign, name, stem, clips, points }]
       kind     'echo' a heart of Echo Studio's, 'ecg' a rhythm of strips.js, 'trc' a pressure of tracings.js
       key      its name there
       sign     what it teaches. Two stations of one sign are never in one circuit: the pressure of a tamponade and the echo
                of one are the same question asked twice
       name     the diagnosis, as it is told at marking
       stem     the patient, invented, in a line. It never names the answer
       clips    for an echo, the pictures to be seen: { view, mode, trace }, one to three
       points   [role, words]: 'seen' what is on the picture, 'named' the diagnosis, 'why' its cause, its grade or what it is told
                apart by, 'next' what to do. One 'named' in each
     ROLES      the four, with what each is called

   NO CLINICIAN HAS REVIEWED THESE. They were written for this app in January 2027 from the guidelines each names and from
   general teaching; docs/TEACHING-SIGN-OFF.md lists them for the owner to sign, and the Circuit says so on its first screen.
   No question bank and no textbook is quoted or paraphrased. tests/verify-circuit-pure.js holds their shape.
   ═════════════════════════════════════════════ */
(function (root) {
'use strict';

const ROLES = { seen: 'What you saw', named: 'The diagnosis', why: 'Why, and how bad', next: 'What you would do' };
const St = (kind, key, sign, name, stem, points, clips) => ({ id: kind + ':' + key, kind, key, sign, name, stem, points, clips: clips || null });
const c = (view, mode, trace) => ({ view, mode: mode || '2d', trace: trace || null });

const STATIONS = [
  /* ── projections: the hearts ── */
  St('echo', 'normal', 'normal', 'A normal heart', '24, brief sharp chest pain. Normal ECG.', [
    ['seen', 'Left ventricle of normal size, with walls that are thin and thicken evenly'],
    ['seen', 'Valves that open fully, and no turbulent jet in colour'],
    ['named', 'A normal study'],
    ['next', 'Say so plainly, and reassure: no further imaging for this pain'],
  ], [c('plax'), c('a4c'), c('a5c', 'colour')]),
  St('echo', 'as', 'aortic-stenosis', 'Severe aortic stenosis', '78, breathless on one flight of stairs. Harsh systolic murmur.', [
    ['seen', 'Bright, thick aortic cusps that barely part'],
    ['seen', 'Left ventricular walls thickened all the way round, with good contraction'],
    ['named', 'Severe aortic stenosis'],
    ['why', 'Severe by peak velocity 4 m/s or more, mean gradient 40 mmHg or more, or area 1.0 cm² or less'],
    ['next', 'Symptoms with severe stenosis: replace the valve, by catheter or surgery as age, risk and anatomy decide'],
  ], [c('plax'), c('psax-av'), c('a5c', 'doppler', 'aortic')]),
  St('echo', 'lflg', 'aortic-stenosis', 'Low-flow, low-gradient aortic stenosis', '74, infarct six years ago. Breathless at rest.', [
    ['seen', 'Aortic cusps that open poorly, but only a moderate jet through them'],
    ['seen', 'A large left ventricle that contracts poorly'],
    ['named', 'Low-flow, low-gradient aortic stenosis with a low ejection fraction'],
    ['why', 'The area is 1.0 cm² or less while the mean gradient is under 40 mmHg, because the ventricle cannot drive the flow'],
    ['next', 'Low-dose dobutamine echo, or a CT calcium score, to tell true stenosis from a valve that is only not being opened'],
    ['next', 'If it is truly severe, offer valve replacement and treat the heart failure'],
  ], [c('plax'), c('a4c'), c('a5c', 'doppler', 'aortic')]),
  St('echo', 'mr', 'mitral-leak', 'Severe primary mitral regurgitation', '55, no symptoms. Loud pansystolic murmur.', [
    ['seen', 'A leaflet that falls back into the left atrium in systole'],
    ['seen', 'An eccentric jet that runs along the atrial wall, away from the leaflet at fault'],
    ['named', 'Severe primary mitral regurgitation, from prolapse or flail'],
    ['why', 'Severe by an effective orifice of 0.40 cm² or more, or a regurgitant volume of 60 mL or more'],
    ['next', 'Operate for symptoms, or without them once ejection fraction is 60% or less or end-systolic dimension is 40 mm or more'],
    ['next', 'Repair in preference to replacement where the valve allows'],
  ], [c('plax', 'colour'), c('a4c', 'colour'), c('plax')]),
  St('echo', 'fmr', 'mitral-leak', 'Secondary mitral regurgitation', '66, infarct two years ago. Breathless on dressing.', [
    ['seen', 'A central jet between leaflets that are structurally normal and held down'],
    ['seen', 'A large left ventricle that contracts poorly'],
    ['named', 'Secondary (functional) mitral regurgitation'],
    ['why', 'The ventricle is the disease: it has pulled the papillary muscles away and widened the annulus'],
    ['next', 'Full heart failure therapy first, with resynchronisation if the QRS is broad, and revascularisation if it is needed'],
    ['next', 'Still severe and symptomatic after that: discuss edge-to-edge repair'],
  ], [c('a4c', 'colour'), c('a4c'), c('plax')]),
  St('echo', 'amr', 'mitral-leak', 'Acute severe mitral regurgitation', 'Inferior infarct three days ago. Pulmonary oedema since this morning.', [
    ['seen', 'A broad jet into a left atrium that is not enlarged'],
    ['seen', 'A left ventricle that is not dilated'],
    ['named', 'Acute severe mitral regurgitation, from papillary muscle rupture'],
    ['why', 'The posteromedial muscle usually, since one artery supplies it. The murmur can be soft'],
    ['next', 'Call the surgeon now: it is an emergency operation'],
    ['next', 'Lower the afterload meanwhile, with a vasodilator if the pressure allows or a balloon pump'],
  ], [c('a4c', 'colour'), c('plax')]),
  St('echo', 'ms', 'mitral-stenosis', 'Rheumatic mitral stenosis', '30, breathless from the fifth month of pregnancy.', [
    ['seen', 'A front mitral leaflet domed like a hockey stick, its tip held'],
    ['seen', 'A fish-mouth orifice in short axis, and a large left atrium'],
    ['named', 'Rheumatic mitral stenosis'],
    ['why', 'Severe at an area of 1.5 cm² or less, which goes with a pressure half-time of 150 ms or more'],
    ['next', 'Slow the heart with a beta blocker, and give a diuretic'],
    ['next', 'Balloon commissurotomy if it is still needed, with a suitable valve, no atrial clot and no more than mild regurgitation'],
  ], [c('plax'), c('psax-mv'), c('a4c', 'doppler', 'stenosis')]),
  St('echo', 'pms', 'mitral-stenosis', 'Obstructed mitral prosthesis', 'Mechanical mitral valve nine years ago. Breathless for a week.', [
    ['seen', 'A bright prosthetic ring in the mitral position'],
    ['seen', 'Fast inflow that falls away slowly'],
    ['named', 'Obstruction of the prosthesis: thrombosis until shown otherwise'],
    ['why', 'Significant by a peak velocity of 2.5 m/s or more, a mean gradient over 10 mmHg or a pressure half-time over 200 ms'],
    ['next', 'INR now, and transoesophageal echo or fluoroscopy to see the discs move'],
    ['next', 'Heparin, then surgery or fibrinolysis, as the patient’s state and the surgical risk decide'],
  ], [c('plax'), c('a4c', 'doppler', 'stenosis')]),
  St('echo', 'ar', 'aortic-leak', 'Severe aortic regurgitation', '48, a collapsing pulse. Blood pressure 168 over 46.', [
    ['seen', 'A jet from the aortic valve back into the ventricle, all through diastole'],
    ['seen', 'A wide left ventricular cavity'],
    ['named', 'Severe aortic regurgitation'],
    ['why', 'Look at the root as well as the cusps: bicuspid valve, dilated root, endocarditis, dissection, rheumatic disease'],
    ['next', 'Surgery for symptoms, or without them once ejection fraction is 55% or less (ESC: 50%) or end-systolic dimension is over 50 mm'],
  ], [c('plax', 'colour'), c('plax'), c('a5c', 'doppler', 'aortic-leak')]),
  St('echo', 'hcm', 'hcm', 'Obstructive hypertrophic cardiomyopathy', '22, fainted while playing football. A cousin died at 19.', [
    ['seen', 'A septum far thicker than the back wall'],
    ['seen', 'The mitral leaflet drawn to the septum in systole, and an outflow trace that peaks late, like a dagger'],
    ['named', 'Hypertrophic cardiomyopathy with outflow obstruction'],
    ['why', 'A wall of 15 mm or more with no other cause, or 13 mm in a relative. Obstruction is 30 mmHg or more, and 50 is the line for invasive treatment'],
    ['next', 'A beta blocker, and no vasodilators or dehydration. If that fails, a myosin inhibitor or septal reduction'],
    ['next', 'Assess the risk of sudden death for a defibrillator, and screen the family'],
  ], [c('plax'), c('plax', 'colour'), c('a3c', 'doppler', 'outflow')]),
  St('echo', 'amyloid', 'amyloid', 'Cardiac amyloidosis', '74, both carpal tunnels operated on. Ankle swelling.', [
    ['seen', 'Walls thick all the way round, with a bright, sparkling texture, and large atria'],
    ['seen', 'Small QRS complexes under thick walls, and only the apex still shortening well'],
    ['named', 'Cardiac amyloidosis'],
    ['why', 'Thick walls with low voltage are infiltrated, not hypertrophied'],
    ['next', 'Serum free light chains and immunofixation first, to rule out AL. If they are clear, a bone-tracer scan for transthyretin'],
    ['next', 'Diuretics with care, and treatment by type: a transthyretin stabiliser, or haematology at once for AL'],
  ], [c('plax'), c('a4c')]),
  St('echo', 'hfref', 'hfref', 'Dilated left ventricle with a low ejection fraction', '50, breathless for two months. No chest pain.', [
    ['seen', 'A large, rounded left ventricle whose walls hardly move, all round'],
    ['seen', 'No narrowed valve and no strong leak to account for it'],
    ['named', 'Heart failure with reduced ejection fraction: a dilated cardiomyopathy'],
    ['why', 'Look for the cause: coronary disease first, then alcohol, drugs, thyroid, iron, a family history, pregnancy'],
    ['next', 'Four drugs together: sacubitril-valsartan or an ACE inhibitor, a beta blocker, spironolactone or eplerenone, and an SGLT2 inhibitor'],
    ['next', 'Repeat the echo at three months: a defibrillator if 35% or less, resynchronisation if the QRS is broad'],
  ], [c('a4c'), c('plax'), c('psax-pm')]),
  St('echo', 'tamponade', 'tamponade', 'Cardiac tamponade', 'Breast cancer. Pulse 124, blood pressure 84 over 60.', [
    ['seen', 'Fluid all round the heart'],
    ['seen', 'The right atrium caves in, then the right ventricle in diastole, and the vena cava is full and does not narrow'],
    ['named', 'Cardiac tamponade'],
    ['why', 'Mitral inflow that falls by 30% or more as they breathe in, and a pulsus paradoxus over 10 mmHg'],
    ['next', 'Drain it now, guided by echo, and send the fluid'],
    ['next', 'Fluids while you prepare. Avoid diuretics, vasodilators and, if you can, ventilation'],
  ], [c('a4c'), c('ivc'), c('a4c', 'doppler', 'inflow')]),
  St('echo', 'constriction', 'constriction', 'Constrictive pericarditis', 'Ascites, clear lungs. Treated for tuberculosis at 20.', [
    ['seen', 'A septum that bounces, and leans with each breath'],
    ['seen', 'A brisk annulus, and hepatic vein flow that reverses as they breathe out'],
    ['named', 'Constrictive pericarditis'],
    ['why', 'A medial e′ of 8 cm/s or more speaks against restriction, where the muscle itself is slow'],
    ['next', 'CT or cardiac MRI for thickness, calcium and inflammation'],
    ['next', 'Pericardiectomy if it is chronic. If it is recent and inflamed, try anti-inflammatory drugs first'],
  ], [c('a4c'), c('a4c', 'doppler', 'annulus'), c('ivc', 'doppler', 'hepatic')]),
  St('echo', 'rv-strain', 'right-pressure', 'Acute right ventricular strain', 'Fifth day after a hip replacement. Sudden breathlessness.', [
    ['seen', 'A right ventricle wider than the left, its free wall still while the apex moves'],
    ['seen', 'A septum pressed flat into a D in short axis'],
    ['named', 'Acute right ventricular strain: pulmonary embolism'],
    ['why', 'A thin right ventricle cannot raise a high pressure at once: a tricuspid gradient over 60 mmHg suggests older disease'],
    ['next', 'Anticoagulate now if bleeding risk allows, and confirm with CT pulmonary angiography'],
    ['next', 'Shocked: systemic thrombolysis, or a catheter or surgery if it cannot be given. Stable: troponin and close watching'],
  ], [c('a4c'), c('psax-pm'), c('a4c', 'doppler', 'tricuspid')]),
  St('echo', 'tr', 'tricuspid-leak', 'Severe tricuspid regurgitation', 'Swollen legs. A pacemaker for ten years.', [
    ['seen', 'A broad systolic jet into a large right atrium'],
    ['seen', 'A full vena cava, and a left ventricle that stays round'],
    ['named', 'Severe tricuspid regurgitation'],
    ['why', 'Ask whether the lead holds a leaflet. Otherwise it is secondary: left heart disease, lung disease or atrial fibrillation'],
    ['next', 'Diuretics, and treat the cause'],
    ['next', 'Repair it at any left-sided valve operation. Alone, refer before the right ventricle fails'],
  ], [c('a4c', 'colour'), c('a4c'), c('ivc')]),
  St('echo', 'ps', 'pulmonary-valve', 'Pulmonary stenosis', '17, a murmur since birth. Tires on hills.', [
    ['seen', 'A fast, turbulent systolic jet into the pulmonary artery'],
    ['seen', 'An aortic valve beside it that opens fully'],
    ['named', 'Pulmonary valve stenosis'],
    ['why', 'Severe over 4 m/s, a peak gradient over 64 mmHg'],
    ['next', 'Balloon valvuloplasty for a doming valve, when it is severe or causing symptoms'],
  ], [c('psax-av', 'colour'), c('psax-av', 'doppler', 'pulmonic'), c('a4c')]),
  St('echo', 'pr', 'pulmonary-valve', 'Severe pulmonary regurgitation', '27, tetralogy of Fallot repaired in infancy. Palpitations.', [
    ['seen', 'A diastolic jet from the pulmonary artery back into the right ventricle'],
    ['seen', 'A large right ventricle'],
    ['named', 'Severe pulmonary regurgitation, after repair of tetralogy'],
    ['why', 'A pressure half-time under 100 ms: the jet is brief because the leak is free'],
    ['next', 'Cardiac MRI for right ventricular volume and function, and a rhythm monitor'],
    ['next', 'Pulmonary valve replacement for symptoms, or as the right ventricle enlarges or weakens'],
  ], [c('psax-av', 'colour'), c('psax-av', 'doppler', 'pulmonic-leak'), c('a4c')]),

  /* ── stations: the ECG strips ── */
  St('ecg', 'afib', 'atrial-fibrillation', 'Atrial fibrillation', '72 with hypertension. Palpitations for three days. Blood pressure 128 over 76.', [
    ['seen', 'Irregularly irregular QRS complexes, with no P waves'],
    ['named', 'Atrial fibrillation'],
    ['why', 'Look for a cause: hypertension, a mitral valve, the thyroid, alcohol, sepsis'],
    ['next', 'Control the rate: a beta blocker, or diltiazem or verapamil if the left ventricle is good'],
    ['next', 'Anticoagulate by stroke risk, whether or not the rhythm is restored'],
    ['next', 'Over a day or two, or unsure: three weeks of anticoagulation, or a clear transoesophageal echo, before cardioversion'],
  ]),
  St('ecg', 'flutter', 'flutter', 'Atrial flutter with 2:1 conduction', '58, pulse 150 and perfectly regular.', [
    ['seen', 'A sawtooth of about 300 a minute, with no flat line between the waves'],
    ['seen', 'Regular narrow QRS complexes at 150'],
    ['named', 'Atrial flutter with 2:1 conduction'],
    ['why', 'If the waves are hidden, adenosine or a vagal manoeuvre slows the node and shows them'],
    ['next', 'Anticoagulate as for atrial fibrillation'],
    ['next', 'Cardiovert if the rate will not settle. Ablation of the cavotricuspid isthmus is the lasting treatment'],
  ]),
  St('ecg', 'svt', 'svt', 'Supraventricular tachycardia', '24, sudden palpitations. Blood pressure 118 over 70.', [
    ['seen', 'Regular, narrow complexes at about 190, with no clear P waves'],
    ['named', 'Supraventricular tachycardia, most often AV nodal re-entry'],
    ['next', 'A modified Valsalva manoeuvre first'],
    ['next', 'Then adenosine, fast, into a large vein: 6 mg, then 12. Not with pre-excitation, nor in severe asthma'],
    ['next', 'Synchronised cardioversion if the pressure falls. Offer ablation if it returns'],
  ]),
  St('ecg', 'vt', 'vt', 'Ventricular tachycardia', '64, old anterior infarct. Drowsy, blood pressure 82 over 50.', [
    ['seen', 'Regular, broad complexes at about 180'],
    ['named', 'Ventricular tachycardia'],
    ['why', 'A broad tachycardia after an infarct is ventricular until shown otherwise. Fusion or capture beats, or P waves that march alone, prove it'],
    ['next', 'Unstable: synchronised cardioversion now, with sedation'],
    ['next', 'Correct potassium and magnesium, look for ischaemia, and give amiodarone if it returns'],
    ['next', 'Assess for a defibrillator before discharge'],
  ]),
  St('ecg', 'vfib', 'arrest', 'Ventricular fibrillation', 'Collapses while you are talking. No pulse.', [
    ['seen', 'A chaotic baseline, with no organised complex'],
    ['named', 'Ventricular fibrillation'],
    ['next', 'Defibrillate at once, then two minutes of compressions before looking again'],
    ['next', 'Adrenaline every 3 to 5 minutes, and amiodarone 300 mg after the third shock'],
    ['why', 'Look for a reversible cause: an occluded coronary artery first, then potassium, hypoxia, a clot'],
  ]),
  St('ecg', 'asystole', 'arrest', 'Asystole', 'Found unresponsive. No pulse.', [
    ['seen', 'A flat line, with no P waves and no QRS complexes'],
    ['named', 'Asystole, once the leads, the gain and a second lead are checked'],
    ['next', 'Compressions and adrenaline at once'],
    ['next', 'No shock: it is not a shockable rhythm'],
    ['why', 'The four Hs and four Ts: hypoxia, hypovolaemia, potassium, hypothermia; tension, tamponade, toxins, thrombosis'],
  ]),
  St('ecg', 'torsades', 'long-qt', 'Torsades de pointes', 'On haloperidol and clarithromycin. Keeps fainting.', [
    ['seen', 'Broad complexes whose height swells and shrinks as they twist about the baseline'],
    ['named', 'Torsades de pointes: polymorphic ventricular tachycardia with a long QT'],
    ['next', 'Magnesium sulfate 2 g into a vein, whatever the level. Defibrillate if there is no pulse'],
    ['next', 'Stop every drug that prolongs the QT, and bring potassium to between 4.5 and 5'],
    ['next', 'If it returns with a slow rate, pace faster or give isoprenaline. Do not give amiodarone'],
  ]),
  St('ecg', 'longqt', 'long-qt', 'Long QT syndrome', '16, fainted while swimming. Well now.', [
    ['seen', 'A T wave that ends more than halfway to the next beat'],
    ['named', 'A long QT interval: here, long QT syndrome'],
    ['why', 'A corrected QT of 480 ms or more makes the diagnosis; over 500 carries the most risk. Rule out drugs, low potassium and low calcium'],
    ['next', 'A beta blocker, best nadolol or propranolol, and a list of drugs to avoid'],
    ['next', 'Screen the family, and offer a gene test. A defibrillator after an arrest, or if fainting goes on'],
  ]),
  St('ecg', 'chb', 'av-block', 'Complete heart block', '81, two faints today. Blood pressure 92 over 58.', [
    ['seen', 'Regular P waves and regular QRS complexes that have nothing to do with each other'],
    ['seen', 'A broad escape at about 38'],
    ['named', 'Complete (third-degree) heart block'],
    ['why', 'Look for what can be undone: an inferior infarct, a beta blocker or digoxin, high potassium'],
    ['next', 'Temporary pacing, with isoprenaline or adrenaline as a bridge. Atropine seldom helps a broad escape'],
    ['next', 'A permanent pacemaker unless the cause goes'],
  ]),
  St('ecg', 'mobitz1', 'av-block', 'Mobitz I second-degree block', '28, a runner. Seen overnight on a monitor.', [
    ['seen', 'A PR interval that lengthens until one P wave has no QRS'],
    ['seen', 'An R to R that shortens before the pause'],
    ['named', 'Mobitz I (Wenckebach) second-degree block'],
    ['why', 'The block is in the AV node, from vagal tone here. Drugs and inferior infarction also do it'],
    ['next', 'No treatment without symptoms'],
  ]),
  St('ecg', 'mobitz2', 'av-block', 'Mobitz II second-degree block', '70, dizzy spells for a month.', [
    ['seen', 'A PR interval that never changes, then a P wave with no QRS'],
    ['named', 'Mobitz II second-degree block'],
    ['why', 'The block is below the AV node, and can become complete without warning'],
    ['next', 'Admit to a monitor, with pacing to hand'],
    ['next', 'A permanent pacemaker, even without symptoms'],
  ]),
  St('ecg', 'stemi', 'stemi', 'ST-elevation myocardial infarction', 'Lead V3. 52, chest pain for an hour.', [
    ['seen', 'A domed ST segment, lifted well above the baseline, that runs into the T wave'],
    ['named', 'ST-elevation infarction, anterior by its lead'],
    ['why', 'Confirm in the neighbouring leads, and look for ST depression opposite'],
    ['next', 'Primary angioplasty, if it can be done within 120 minutes of the ECG'],
    ['next', 'If it cannot, fibrinolysis within 10 minutes, then transfer'],
    ['next', 'Aspirin, a second antiplatelet drug and an anticoagulant, without delaying either'],
  ]),
  St('ecg', 'pericarditis', 'pericarditis', 'Acute pericarditis', '31, sharp pain that eases on sitting forward.', [
    ['seen', 'ST elevation that is concave, like a saddle'],
    ['seen', 'A PR segment below the baseline'],
    ['named', 'Acute pericarditis'],
    ['why', 'It crosses the territories of the arteries, with no reciprocal depression but in aVR and V1'],
    ['next', 'Echo for an effusion, and troponin for the muscle beneath'],
    ['next', 'Aspirin or ibuprofen until it settles, with colchicine for three months, and no sport meanwhile'],
  ]),
  St('ecg', 'wpw', 'pre-excitation', 'Wolff-Parkinson-White', '19, racing heartbeats twice this year. Well now.', [
    ['seen', 'A short PR interval, and a delta wave that slurs into a broad QRS'],
    ['named', 'Pre-excitation: Wolff-Parkinson-White syndrome, since there are symptoms'],
    ['why', 'The danger is atrial fibrillation down the pathway: fast, broad and irregular'],
    ['next', 'In that rhythm, no adenosine, verapamil, digoxin or beta blocker: cardiovert, or give procainamide'],
    ['next', 'Refer for an electrophysiology study and ablation'],
  ]),
  St('ecg', 'lbbb', 'bundle-branch', 'Left bundle branch block', 'Lead V6. 66, breathless on full treatment. Ejection fraction 30%.', [
    ['seen', 'A broad QRS, over 120 ms, notched, with a P wave before each'],
    ['seen', 'A T wave that points the other way'],
    ['named', 'Left bundle branch block'],
    ['why', 'It means heart muscle or conduction disease until shown otherwise, and hides the usual signs of infarction'],
    ['next', 'Resynchronisation pacing: ejection fraction 35% or less, sinus rhythm, symptoms on full treatment, and best at a QRS of 150 ms or more'],
  ]),
  St('ecg', 'hyperk', 'potassium', 'Hyperkalaemia', 'On dialysis. Missed two sessions, now weak.', [
    ['seen', 'Tall, narrow, pointed T waves'],
    ['seen', 'Flat P waves and a QRS that is starting to widen'],
    ['named', 'Severe hyperkalaemia'],
    ['next', 'Calcium into a vein now, before the laboratory answers'],
    ['next', 'Insulin with glucose, and nebulised salbutamol, to move it into the cells'],
    ['next', 'Dialysis to remove it'],
  ]),
  St('ecg', 'paced', 'pacing', 'Ventricular pacing', '76, sent for a pre-operative check.', [
    ['seen', 'A sharp spike before every QRS, and every spike followed by one'],
    ['seen', 'Broad complexes, with a T wave pointing the other way'],
    ['named', 'Ventricular pacing with full capture'],
    ['why', 'Look for a spike with no QRS (capture lost) and for spikes that ignore the heart’s own beats (sensing lost)'],
    ['next', 'Ask why it was put in and whether the heart beats without it, and have the device checked around diathermy'],
  ]),
  St('ecg', 'bigeminy', 'ectopics', 'Ventricular bigeminy', '45, a feeling of missed beats.', [
    ['seen', 'An early, broad beat after each sinus beat, with no P wave before it'],
    ['seen', 'A pause after it'],
    ['named', 'Ventricular bigeminy'],
    ['why', 'Check potassium and magnesium, and think of ischaemia, drugs and cardiomyopathy'],
    ['next', 'An echo and a 24-hour monitor: over about one beat in ten can weaken the ventricle'],
    ['next', 'A normal heart and few beats: reassure, or a beta blocker for the symptom'],
  ]),

  /* ── stations: the pressures ── */
  St('trc', 'ra-tr', 'tricuspid-leak', 'Tricuspid regurgitation', 'Right atrium. Swollen legs, and a liver that pulses.', [
    ['seen', 'No x descent: a large systolic cv wave in its place'],
    ['seen', 'A steep y descent after it'],
    ['named', 'Severe tricuspid regurgitation'],
    ['why', 'The atrium is open to the ventricle all through systole, so its pressure begins to look like a ventricle’s'],
    ['next', 'Echo for the valve, the right ventricle and the left heart behind it'],
    ['next', 'Diuretics, and the cause'],
  ]),
  St('trc', 'ra-ts', 'tricuspid-stenosis', 'Tricuspid stenosis', 'Right atrium. Rheumatic fever as a child, in sinus rhythm.', [
    ['seen', 'A giant a wave'],
    ['seen', 'A y descent that is slow and shallow'],
    ['named', 'Tricuspid stenosis'],
    ['why', 'Nearly always rheumatic, with mitral disease beside it. Carcinoid is the other cause to name'],
    ['next', 'Echo: a mean gradient of 5 mmHg or more matters. Treat it with the mitral valve'],
  ]),
  St('trc', 'ra-cannon', 'av-block', 'Cannon a waves', 'Right atrium. Dizzy, pulse 36.', [
    ['seen', 'A giant a wave that falls in systole'],
    ['named', 'Cannon a waves: the atrium and the ventricle beat independently'],
    ['why', 'The atrium contracts against a shut tricuspid valve. Irregular in complete heart block and ventricular tachycardia, regular in a junctional rhythm'],
    ['next', 'A 12-lead ECG now: at this rate, complete heart block'],
    ['next', 'Pacing'],
  ]),
  St('trc', 'ra-constriction', 'constriction', 'Constrictive pericarditis', 'Right atrium. Ascites out of proportion to the ankles.', [
    ['seen', 'A high pressure, with deep x and y descents: an M or a W'],
    ['named', 'Constrictive pericarditis'],
    ['why', 'The pressure rises as they breathe in (Kussmaul’s sign), and the ventricles’ diastolic pressures meet'],
    ['why', 'Restriction looks the same here. In constriction one ventricle’s systolic pressure rises with a breath as the other’s falls'],
    ['next', 'CT or cardiac MRI, then pericardiectomy if it is chronic'],
  ]),
  St('trc', 'ra-tamponade', 'tamponade', 'Cardiac tamponade', 'Right atrium. Two days after an ablation, blood pressure 78 over 54.', [
    ['seen', 'A high pressure with the x descent kept'],
    ['seen', 'No y descent'],
    ['named', 'Cardiac tamponade'],
    ['why', 'The atrium can fill only while the ventricles eject. Once the tricuspid valve opens there is no room'],
    ['next', 'Echo at the bedside, and drain it now. Reverse the anticoagulant'],
  ]),
  St('trc', 'ra-pulmhtn', 'right-pressure', 'A stiff right ventricle', 'Right atrium. Breathless, with a loud second sound on the left.', [
    ['seen', 'A giant a wave'],
    ['seen', 'A y descent of ordinary speed'],
    ['named', 'A stiff right ventricle: pulmonary hypertension here'],
    ['why', 'The y descent tells it from tricuspid stenosis, where the atrium empties slowly'],
    ['next', 'Echo, a lung scan for old clots, and right heart catheterisation before any drug for it'],
  ]),
  St('trc', 'pcwp-mr', 'mitral-leak', 'Acute mitral regurgitation', 'Wedge pressure. Infarct four days ago, now in pulmonary oedema.', [
    ['seen', 'A giant v wave that climbs through systole'],
    ['seen', 'A steep y descent'],
    ['named', 'Acute severe mitral regurgitation'],
    ['why', 'A ruptured septum also gives a tall v wave: a step-up in oxygen from atrium to pulmonary artery tells them apart'],
    ['next', 'Echo now, and the surgeon'],
    ['next', 'Lower the afterload, with a vasodilator if the pressure allows or a balloon pump'],
  ]),
  St('trc', 'pcwp-ms', 'mitral-stenosis', 'Mitral stenosis', 'Wedge pressure. 41, coughs up blood at night.', [
    ['seen', 'A high mean pressure'],
    ['seen', 'A y descent that is slow and shallow'],
    ['named', 'Mitral stenosis'],
    ['why', 'It is the gradient from the wedge to the left ventricle in diastole that proves it, and a fast heart raises it'],
    ['next', 'Slow the heart, and give a diuretic'],
    ['next', 'Echo for the valve’s shape and area, and for balloon commissurotomy'],
  ]),
];
const byId = id => STATIONS.find(s => s.id === id) || null;

root.Stations = { STATIONS, ROLES, byId };
})(typeof window !== 'undefined' ? window : this);
