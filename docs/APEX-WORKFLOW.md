# Apex: how the work is gated

Apex work is split into work packages under five gates. One agent writes each, another reviews, and the owner decides. [AGENTS.md](../AGENTS.md) holds the rules of
the repository and wins wherever this page is unclear. This page adds only what is particular to Apex.

**Status is on GitHub, and only there:** [issue #915](https://github.com/drfahadkhan477-lab/drnerd/issues/915) shows what is done, free, taken, blocked
or waiting for the owner, with one issue for each work package. This page says what the gates mean.

The owner accepted gate 0 on 30 December 2026, and on 31 December asked for the milestones to be continued. So the offline work of any gate may go ahead
once its issue says `status: ready`. A gate still closes only when all of its "Done when" is met and the owner accepts it: a merged PR, a green check or
an agent's recommendation does not close one.

## Taking a work package

1. Take one issue that says `status: ready`, comment `Claim: <alias> · branch <name>`, and read the comments again. The earliest claim that was not released
   wins. The commands are in #915.
2. Run `npm run overlap -- --files <paths>` and stay inside the files the issue lists. Two issues that list one file are not worked on at once.
3. The PR says `Closes #N` and `Owns: <paths>; overlaps: <PRs or none>`. Tick an issue's box only for what was run and seen.
4. Release what you cannot finish, saying what is done. A claim with no push and no comment for a day may be released by anyone.

## Who does what

| Role | Does | Does not |
|---|---|---|
| Writer, one per task (Claude Code by default) | the change, its tests, the PR and its CI | review its own work as the independent review |
| Reviewer (Codex by default) | reads the diff against the acceptance criteria, before the writer's summary | edit, push, resolve threads or merge |
| Adviser (ChatGPT, where used) | scope, clinical safety and whether the evidence meets the criteria | claim to have run or read what it was not given |
| Owner | accepts gates, settles clinical disagreements, authorizes merges | |

- `systole-apex-task` is the writer's skill, `systole-apex-audit` the reviewer's. Codex and Claude Code load both from `.agents/skills/`.
- An adviser outside the repository sees only what is pasted. Give it the criteria, the diff and result lines, never a private question
  file, a passage, a suite log or an answer about the owner's textbook.
- A review thread is resolved once its fix is pushed and the check for it passes, and not before.
- Deploying is not part of any gate. `AGENTS.md`, "Boundaries", and the [release gate](RELEASE-GATE.md) decide it.
- A handoff uses the block in [ROADMAP.md](ROADMAP.md#claim-and-hand-off-work) and the PR template. There is no third form.

## Boundaries for every gate

- `ApexSharing` alone approves sending the owner's study data to a provider. A saved label, a `sharing` object or an `apexOrigin` proves
  nothing about a live approval. That approval covers the app in the owner's hands. It does not let an agent send the same material.
- Textbook passages, the licensed bank and anything about a patient go to no outside service in development: not in a prompt, a review, a
  log or a fixture. Fixtures are invented.
- The cloud tutor and the local textbook tutor stay apart. Each has **its own retriever**: the app's search over the notes and the bank
  (`src/core/ranker.js`), and `HybridIndex` over the textbook (`tools/apex_rag.py`). The book screen on the iPad searches with a third
  (`src/core/bookshelf.js`), which is not Apex's. Say which one a result is about.
- FSRS stays the one scheduler and `Memory` the one memory.
- A page read by machine is `machine_corroborated`. Only the owner makes it `owner_confirmed`.
- Live work uses Gemini alone, by the owner's choice (roadmap A1). Evaluating hosted Claude needs the owner to reopen that.
- A right passage found is not a right answer. A supported claim is not a clinically correct one. Report the three apart.

## The gates

Each is accepted after the one before it, but for gate 5, which follows gate 3. "There now" is what a task must use or extend, not build again.

### 1. Evaluation laboratory

*Roadmap A3 and A5.* Make the measurements mean what they say, fix a benchmark, then measure today's retrieval, abstention and citations. No
retrieval change.

- **There now:** `tools/apex_evaluate.py` runs five searches over the owner's index, and with a model checks the citations. `tools/apex_grounding.py`
  counts false claims let through. For the app's search, `tests/verify-apex-retrieval-pure.js`; for answers, `tests/fixtures/apex-grounding/`.
- **Part (a) is #910.** It repairs measures that misled: the hit rate was called recall; a copy the search left out cost marks; a loose key gave full marks
  to the opposite passage; the right page was read from the index under test; and topic, kind, commit and inputs were left out of the report. It adds
  an invented benchmark that runs without the book. A report with no `measured` part comes from before it: do not use one as a baseline.
- **Harder cases for the app's own search** are in its benchmark too, beside the first set, which guards against loss.
- **The owner's private run on the repaired measures is made** (#916), and accepted on 31 December 2026 as a retrieval baseline, not as proof of clinical
  accuracy. Before another run, `tools/apex_evaluate.py --check` says which questions to mend.
- **In this order:** (a) the repairs and the invented benchmark, which any session can do; (b) the owner's private questions, run by the
  owner and reported in counts; (c) live answers from Gemini, closed until the owner sets a key and a request limit.
- **Done when:** the same inputs give the same scores twice; an injected ranking fault, a missing "not" passage and a wrong page each lower the score meant to
  show it; the questions were frozen before any search was tuned on them; (a) and (b) are reported. (c) does not hold the gate.

### 2. Retrieval correction

*Roadmap A5.* One error at a time, each reproduced first, each measured on the benchmark of gate 1.

- **Repaired ahead of the gate** (#909): `HybridIndex._distinct()` kept one of two passages whose words were nine tenths the same, so "should not be
  started" went as a copy of "should be started", and 50 mg as a copy of 5 mg. The answering model is told to give no claim when passages disagree,
  and never saw that they did. Now only the same text under the same heading is a copy. What it changes on the real index is for gate 1 to measure.
- **Then:** abbreviations, negation and qualifiers, the reranker's threshold, page and passage identity.
- **Done when:** each change has its failing case, its effect by topic, what got worse, abstention and time. A change without a measured gain
  is not kept, except one that stops an unsafe result and makes nothing else worse.

### 3. Answer quality

*Roadmap A3 and A4.* Score clinical correctness, support by the cited passage, and teaching as three separate results.

- **There now:** the rubric and offline scorer in [APEX.md](APEX.md), "Repeatable answer evaluations". Its invented cases cover the list below,
  and a check holds that what decides each one reaches the tutor. No model has answered them yet.
- **Cases to cover:** STEMI and NSTEMI; HFrEF and HFpEF; aortic stenosis and sclerosis; atrial fibrillation and flutter; acute and chronic;
  negation; raised and lowered; values, units, doses and frequency; conflicting sources; questions with no answer in the source.
- **True to the book is not up to date.** A textbook edition is fixed and guidelines move. An answer can be fully supported and superseded. Score
  it as its own result, with the guideline, its year and the edition, and show the reader the edition an answer comes from.
- **Done when:** the owner, or a clinician they name, has judged correctness against criteria written beforehand and without knowing which
  setup gave the answer. Some answers are judged twice to show how steady the judging is. Disagreements are recorded, not averaged. One confident
  unsafe answer fails the gate, whatever the average.

### 4. Figures and tables

- **There now:** `tools/apex_figures.py` and `src/core/figureshelf.js` find and show the book's pictures. No model is given one.
- **Tables before pictures.** A table is text already and holds most doses and thresholds. Check first that a value keeps its row, column and unit.
- **Owner decision (31 December 2026, #925):** the design may support both local image-capable models and Gemini for figure interpretation. This does not enable an inference path today. Local should remain local; Gemini may receive only the explicitly selected image when the owner approves sharing it in the app, with applicable rights and no patient identifiers. No automatic book or picture-library upload, no development use of private images, and no live validation without the separately agreed provider and request-limit gate.
- **Done when:** ECGs, angiograms, echocardiograms and trial figures are scored apart, and finding a picture apart from reading it. A reading keeps
  its page, figure name, method and uncertainty, and is never shown as the book's own words.

### 5. Adaptive teaching

*Wider than roadmap S9.* S9 takes three activity readings from two weeks of study and lets them choose the next feature. Those come first. The
comparison below is not in S9: it comes from the owner's milestone, "to measure learning improvement". Much of the rest exists already.

- **There now:** FSRS, the review log, `Calib`, `ApexSignals`, `Memory`, the weak list, missed questions dealt again, look-alikes interleaved
  (`src/core/confusable.js`), and readiness as a range over first tries.
- **Missing:** viva practice with a mark scheme, and any evidence that practice chosen this way helps more than ordinary review.
- **Done when:** the comparison was written down before it was run, on first tries at questions not seen before, with its range and the difficulty of
  the chapters taken into account. Repeated questions and time spent do not count as learning. One learner's data can guide that learner and proves
  nothing wider. What was observed is stored and said apart from what was inferred, and the owner can correct it.

## What the owner has decided

On 30 December 2026:

1. **An unsafe fault need not wait its turn.** One that can turn advice or a dose round, with a failing case in hand, may be repaired before its gate as
   its own small PR. `_distinct()` is the first.
2. **Gate 5 opens after gate 3.** Nothing in it needs figures, and its data takes weeks to gather. Gate 4 can follow or run beside it.
3. **The context contract waits for gate 3**, when one question has to reach both tutors the same way. Nothing uses it before then.

Still to decide:

- **Live Gemini runs.** The [interactive map](ROADMAP.html) records offline work only for A2, A3 and A6. Gate 1(c), and the cloud half of gate 3, need the
  owner's key and request limit.
- **Who judges.** Gate 3 needs the owner's time, or a clinician they name.

## Merging

The owner names the PR. Before that, on its exact head commit: the required CI jobs are green, the independent review has no open blocking finding,
and the handoff says what was not run. Approval of one PR is not approval of the next.
