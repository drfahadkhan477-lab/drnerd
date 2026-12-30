# Apex: how the work is gated

Apex work goes one gate at a time: one agent writes, another reviews, and the owner decides. [AGENTS.md](../AGENTS.md) holds the rules of
the repository and wins wherever this page is unclear. This page adds only what is particular to Apex.

**Current gate: 0**, PR #906, the shared context contract. The owner opens the next gate in their own words. A merged PR, a green check, a
roadmap line or an agent's recommendation does not. Whoever records that decision changes this line in the same PR.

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

Each opens when the owner accepts the one before it. "There now" is what a task must use or extend, not build again.

### 1. Evaluation laboratory

*Roadmap A3 and A5.* Make the measurements mean what they say, fix a benchmark, then measure today's retrieval, abstention and citations. No
retrieval change.

- **There now:** `tools/apex_evaluate.py` runs five searches and reports ranks, right chapter, page and table, times, and how many answerable and
  unanswerable questions pass the score. With a model it checks citations. `tools/apex_grounding.py` counts false claims let through. For the app's
  search, `tests/verify-apex-retrieval-pure.js`; for answers, `tests/fixtures/apex-grounding/`.
- **Repair first, or the baseline misleads.** Each was seen on invented passages:
  - `recall_at_k` is the share of questions with *any* right passage in the first k. One of three found scores full marks. Call it a hit
    rate, and report recall beside it.
  - `ndcg_at_10` counts near copies that the search removes on purpose, so a faultless result with one copy removed scores 0.613.
  - A loose answer key gives full marks when the passage saying "should not" was dropped and the one saying "should" was kept. Keys for
    contrast pairs must say which one is right, and a key that matches both sides of a pair is refused.
  - The report leaves out the topic and kind each question carries, the commit, the number of passages, and which index and questions it read.
- **Missing:** partly answerable questions; figures counted apart from tables; abstention as precision and recall; an invented benchmark that
  runs without the owner's book. The app's own benchmark returns every expected note first, so it guards against loss and cannot show a gain:
  it needs harder cases.
- **In this order:** (a) the repairs and the invented benchmark, which any session can do; (b) the owner's private questions, run by the
  owner and reported in counts; (c) live answers from Gemini, closed until the owner sets a key and a request limit.
- **Done when:** the same inputs give the same scores twice; an injected ranking fault, dropped "not" and wrong page each lower the score meant to
  show it; the questions were frozen before any search was tuned on them; (a) and (b) are reported. (c) does not hold the gate.

### 2. Retrieval correction

*Roadmap A5.* One error at a time, each reproduced first, each measured on the benchmark of gate 1.

- **Known, not fixed:** `HybridIndex._distinct()` keeps one of two passages whose words are nine tenths the same. On invented passages it dropped
  "should not be started" as a copy of "should be started", and 50 mg as a copy of 5 mg. Counting the medical `words()` there instead
  is not a repair: it told a pair of short sentences apart and still dropped the same change in a long one. How often it happens in the real index
  is not measured.
- **Why it comes first:** the answering model is told to give no claim when passages disagree. With one side dropped it never sees the disagreement.
- **Then:** abbreviations, negation and qualifiers, the reranker's threshold, page and passage identity.
- **Done when:** each change has its failing case, its effect by topic, what got worse, abstention and time. A change without a measured gain
  is not kept, except one that stops an unsafe result and makes nothing else worse.

### 3. Answer quality

*Roadmap A3 and A4.* Score clinical correctness, support by the cited passage, and teaching as three separate results.

- **There now:** the rubric and offline scorer in [APEX.md](APEX.md), "Repeatable answer evaluations".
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
- **Decide first:** letting any model read a picture changes that boundary, and is the owner's decision even for a local model.
- **Done when:** ECGs, angiograms, echocardiograms and trial figures are scored apart, and finding a picture apart from reading it. A reading keeps
  its page, figure name, method and uncertainty, and is never shown as the book's own words.

### 5. Adaptive teaching

*Roadmap S9.* Much of this exists. The gate is about showing that it teaches.

- **There now:** FSRS, the review log, `Calib`, `ApexSignals`, `Memory`, the weak list, missed questions dealt again, look-alikes interleaved
  (`src/core/confusable.js`), and readiness as a range over first tries.
- **Missing:** viva practice with a mark scheme, and any evidence that practice chosen this way helps more than ordinary review.
- **Done when:** the comparison was written down before it was run, on first tries at questions not seen before, with its range and the difficulty of
  the chapters taken into account. Repeated questions and time spent do not count as learning. One learner's data can guide that learner and proves
  nothing wider. What was observed is stored and said apart from what was inferred, and the owner can correct it.

## For the owner to decide

The agreed order above stands until the owner changes it. The December 2026 audit recommends:

1. **An unsafe fault need not wait its turn.** One that can turn advice or a dose round, with a failing case in hand, may be repaired before its gate as
   its own small PR, on the owner's word each time. `_distinct()` is the first candidate.
2. **Gate 5 after gate 3.** Nothing in it needs figures, and its data takes weeks to gather. Gate 4 can follow or run beside it.
3. **The context contract waits.** Using it in the app is in none of the gates, and gates 1 and 2 do not need it. Take it up in gate 3, when one question has
   to reach both tutors the same way.
4. **Live Gemini runs.** The [interactive map](ROADMAP.html) records offline work only for A2, A3 and A6. Gate 1(c), and the cloud half of gate 3, need the
   owner's key and request limit.
5. **Who judges.** Gate 3 needs the owner's time, or a clinician they name.

## Merging

The owner names the PR. Before that, on its exact head commit: the required CI jobs are green, the independent review has no open blocking finding,
and the handoff says what was not run. Approval of one PR is not approval of the next.
