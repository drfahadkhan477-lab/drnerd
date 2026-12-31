# Apex: showing that chosen practice helps

Written before any result, so that the result cannot choose its own test. The gate it serves is the fifth in
[APEX-WORKFLOW.md](APEX-WORKFLOW.md). Running it waits for the answer-quality gate and for the owner's readings of their own study
(roadmap S9).

## The question

Does practice chosen by the learner's record help more than the same amount of ordinary review?

- **Chosen practice:** the weak list, look-alikes set side by side, and missed questions dealt again.
- **Ordinary review:** what is due, and new questions in the order the app would give them.

Both have the same number of questions, on the same days. Time and number of questions answered are recorded and are not a result.

## What counts

**The first answer to a question never seen before.** Not a question practised earlier, not a card's rating, not how the learner feels.
`Calib.firstTries` already reads first answers. What the app lacks is a way to set questions aside, so that neither kind of practice
deals them: that has to be built first, and the questions set aside before the first day.

## How

1. For each chapter, take the learner's first-try accuracy so far. Pair the chapters that are closest.
2. In each pair one chapter gets chosen practice and the other ordinary review, by a coin toss written down on the day. Whole chapters,
   because practice on one question helps with its neighbours.
3. In every chapter set aside questions never seen, the same number in each of a pair.
4. Practise for a time fixed now, not until the numbers look good.
5. Answer the set-aside questions once, in one mixed block, with no sign of which kind each chapter had.
6. Report the difference within pairs with its 95% range, and each pair. Comparing within pairs is what allows for one chapter being
   harder than another.

Nobody looks at the result early. A chapter that cannot be paired is left out, and named.

## How many answers it takes

Unseen first answers needed **for each kind** of practice, to see a true gain from 65% four times in five, at the usual 5% level:

| Accuracy after chosen practice | Answers for each kind | Both together |
|---|---|---|
| 70% | 1374 | 2748 |
| 75% | 326 | 652 |
| 80% | 136 | 272 |
| 85% | 70 | 140 |

These take every answer as independent. Answers from one chapter are not, so the true need is larger.

**So one learner cannot settle it.** A gain of ten points would need more unseen questions than a whole bank of ordinary size leaves
after study has begun. One learner can show only a very large difference, or none that can be seen. Several learners, each with their own coin tosses,
could show a moderate one. That would mean sharing study data, which is a separate decision for each of them.

## What each result would mean

| Result | Reading |
|---|---|
| The whole range is above nothing gained | Chosen practice helped **this learner, on these chapters**. Keep it for them |
| The range includes nothing gained | Not shown. Do not write that it works, or that it does not |
| The whole range is below nothing gained | It did harm here. Turn it off, and find out why before trying again |
| Fewer answers than planned | Not measured. Report the number |

None of these says that it helps fellows in general, or that it helps in the examination or at the bedside.

## What the learner is told

What was seen and what is guessed from it stay apart: "7 of 12 right in this chapter" is seen, "you are weak on this chapter" is a guess. The
learner can correct either, and sees no verdict on chosen practice before the last answer.
