# Apex answer quality and grounding

Grounded mode must retrieve the owner's reference notes independently of the
question bank. Bank answers are outside that mode's evidence, so their search
scores must not decide which notes survive the relevance cutoff or result
limit. Both the initial prompt context and the follow-up search tool use the
same notes-only ranking. Open mode keeps its combined bank-and-notes search.

The regression in `tests/verify-apexctx-pure.js` uses the application's actual
index and search code over an invented bank. Strong bank matches suppress a
weaker matching note in mixed search. Grounded context and tool results must
still return that note, with its reference identifier and without bank answer
material. Both assertions failed before the fix. A second check keeps the notes
fixed and changes only bank commentary: grounded ranking of those notes, and
the follow-up tool's winner, must stay the same. That check failed while
notes-only search still scored against mixed-bank statistics. Browser grounding
and boundary suites additionally inspect provider requests with mocked responses.

These checks establish what evidence Apex receives. They do not establish that
every model answer follows its instructions or is clinically correct.

Retrieval still tokenizes with `Terms.tok`, which drops numbers and "not" and
keeps an abbreviation apart from its full name. `src/core/medicalterms.js` adds
tokens beside that baseline. An unambiguous abbreviation and its full name share
one token. The query is not given the other
spelling as words: those outweighed the typed ones in a long query. STEMI stays distinct from
NSTEMI, HFrEF from HFpEF, and LBBB from RBBB. AS, MS, MR, PE and RA are not aliases. A
comparator keeps its number, a dose keeps its number and unit (5 mg is not 50 mg,
5 mcg or 5 mg/kg), and a negated word is marked. An EF comparator is
bound only when EF or LVEF is the label immediately before it. A cue does not
negate the next sentence. A clinical token is matched exactly, and an alias
query keeps both the acronym note and the full-name note. A note's source is
indexed with its title, tags and body, so a query that names only the
publication can retrieve that note. `tests/verify-medicalterms-pure.js`
holds those rules on invented notes. Semantic embeddings are not part of this.

### Offline retrieval benchmark

Run `node tests/verify-apex-retrieval-pure.js` on invented notes. It exercises
the Grounded prompt with no open question and the first follow-up search
of a fresh reply, each at its default limit. Both must supply the short
note bodies in the order of the reported IDs, in either library order.

For a lookup, R means the expected note was returned, F means it came
first, and I means it was returned without its paired sibling. Each query
must retain its previous successes. The original BM25 column records the
historical prompt results only. A first-place match can still bring along
a different threshold or the opposite instruction.

For an explicit comparison of the same pair, both notes must reach each
path in either rank order. These invented pairs have no publication labels,
so Apex should warn against inferring independent positions. This measures
which evidence Apex assembles. Assessing the answer requires separate review.

The first set has every expected note returned and first, so it guards against
loss. A second, harder set asks in other words, among several notes about one
medicine, and between near twins told apart by a dose or a direction. Its floor is
what the search finds today, and a dash is a miss still to be won. The run names
queries whose first place only follows the order of the library, so a tie is not
taken for a ranking.

### Sources on each answer

Expand **Sources supplied** under an answer to see which notes and related
items reached Apex for that reply. A **Clipped** label means some text was
omitted. Check the original for missing qualifications. An empty search is
shown explicitly. The list covers retrieval for this turn. It excludes the
open question, conversation history, personal memory and general knowledge.
A reused explanation shows **Matching sources** for the current context.

For Grounded notes, the initial prompt and follow-up searches name the
passage inside the note's fence. The same label appears beside the local
note ID under **Sources supplied**. It gives the original line and character
range, counted from one in the stored note before fence sanitisation.
Character positions use JavaScript UTF-16 units. The range ends where
word-boundary clipping stopped, excluding any ellipsis added by Apex.
For a long note, the first request and each search tool query score
overlapping regions of the already-ranked note. Matching medical tokens
take priority over distinct matching words. Ties favor the earlier region.
The excerpt includes surrounding text and starts near a line or sentence
boundary when possible. It keeps the existing 4,000-character allowance.
Short notes and notes whose opening region wins keep their original start.
The question stem does not steer the passage selection.

At a proposed start, Apex checks a short stretch of preceding text for
negations and warnings such as “do not”, “no” and “avoid”. A line wrap
after “do not” can otherwise leave an instruction that says the opposite.
Apex keeps the nearby clause, or the cue and following words if the
sentence starts too far back. A sentence ending or blank line stops the
lookback. The same check applies when moving the excerpt to keep a trailing
exception. This is a limited English-language heuristic.

When a later region wins, a word cut can separate a recommendation from
an exception. Apex looks near that cut for a short qualification such as
“unless”, “exception” or “do not”. If it crosses the cut or immediately
follows it, Apex can move the start to a later sentence or line boundary,
keeping the winning region and the qualification in one continuous excerpt.
The passage label, figure selection and repeat check use that final span.
If there is too little room or no clear end to the qualification within
the scan, the original cut stands.

A single excerpt can still omit qualifications, particularly if the same
terms occur in several places. Inspect the original note before relying
on a threshold or an exception. A tool can request a different passage
by searching for more specific terms.

Grounded vision can attach a figure only when its complete Markdown link
is in the supplied passage. Before looking up image bytes, Apex checks the
current title, publication and passage against the retrieval record. It
then checks the figure key and caption inside that span. A moved link, a
changed qualification or missing provenance keeps the image out of a new
request. Edits elsewhere can leave a matching span eligible. The local
strip still shows figures across the note. Open mode keeps them local.

The short P marker uses the existing reference fingerprint on that span.
It helps distinguish revisions of the same note. It can collide and cannot
authenticate a source or establish that a claim is correct. Identical
passages from the same note and attribution share one row. An older answer
without a passage label keeps its original source display.

New Grounded answers keep the note’s publication label from its source
field beside the title. This can distinguish two editions with the same
note title. Long labels are shortened in history. A separate local
fingerprint covers the full title and source, including an empty source.
If either changes, the original reply keeps its saved labels and the
passage becomes unavailable. The fingerprint can collide. Older answers
without this metadata keep their earlier checks and show no inferred
publication.

Under **Sources supplied** (or **Matching sources** on a reused answer),
tap **View local passage** to inspect the original note text. This works
offline for saved note rows with a passage fingerprint. Each opening
checks the local note ID, saved title label, character and line range,
and fingerprint. If a check fails or the note is missing, the passage
is unavailable. An edit elsewhere can leave the saved span intact.

The view shows plain text from the local note before prompt sanitisation.
It does not execute Markdown, load images, send a request or save another
copy in chat. Close the passage to clear it. It cannot be opened during
a mock exam. Compare the answer with the original and check the surrounding
note for qualifications outside the supplied range.

The local chat stores source IDs, kinds, short labels, optional passage
and attribution metadata, and clipping flags with the answer. An earlier
reply keeps its own list after a later search, a library change or a reload.
Older messages without this record remain unlabeled. The recent source chips still provide shortcuts.
This record adds no note bodies, question text or answer keys to chat and
does not travel with the conversation to a provider.

A listed source may never have been cited by the model. A citation still
needs review against the original passage to establish clinical support.

### If Grounded retrieval fails

A completed search with no matches tells Apex the notes do not cover the
question. If local retrieval throws before the first request, the question
stays unsent and the draft and history remain intact. On a failed follow-up
search, the initial request has already gone out. Apex stops the remaining
calls and shows a local error. The underlying exception stays out of the
conversation and provider requests. Retry after checking the library.
Open mode can still answer when its optional retrieval fails.

### Measuring answer quality

Further quality work should evaluate actual answers against invented reference
sets: citations supporting each claim, insufficient evidence, conflicting notes,
qualifying clauses in long passages, and separation of library evidence from
open-mode knowledge. Keep these evaluations separate from transport and UI
checks, and never use licensed content in public fixtures or logs.

Follow-up grounded searches use the same evidence formatter as the initial
prompt: note title, source and tags travel with the excerpt inside its nonce
fence. A clipped excerpt is marked as incomplete; Apex must not treat the
omitted material as supplied evidence. The requested note limit and the total
context budget still apply, and citation metadata includes only notes whose
blocks were actually supplied. A long note is still an excerpt, not a promise
that every qualification in the original document was retrieved.

For explicit Grounded comparisons such as “compare omega guidelines”, both
the first search and a tool query with comparison wording consider up to 24
notes above the usual relevance cutoff. Normally the strongest hit stays
first and the best hit from each other source precedes repeats.

When the question names at least two complete source labels among those
candidates, the best note from each requested label comes first, in rank
order. For example, “Compare omega guidelines from Atlas 2020 and Birch
2024” can bring both invented publications ahead of a catalogue mentioning
them. Names come from the source field, with case and whitespace folded.
Overlapping names use the longest label at the same position. A mention in
the question stem cannot select a publication. This is literal matching,
so abbreviations, partial names and alternate spellings can still miss.

The requested limit and evidence budget still apply. If the first available
note does not fit, the batch stays empty. After at least one note fits, a
comparison can skip an oversized note and check the remaining candidates
for a complete block from a publication missing from this batch. When
multiple requested labels matched, only those labels qualify for this
extra space. This never widens the candidate list or shortens a block.

A budget omission prompts Apex to disclose that the comparison is
incomplete, even when a shorter note from the same publication fits.
Only delivered blocks count against the evidence allowance and appear in
the saved source list. With fewer than two labels in the supplied batch,
the prompt flags the gap. Labels do not prove independence, disagreement
or that a requested publication was found.
This English cue requires both a comparison word and a source term. Ordinary
topic searches and Open mode retain their ranking.

Invented-note regressions cover a qualification beyond the former tool excerpt,
source attribution, explicit truncation, the requested note limit, and the
match between budgeted evidence and citations. Each regression has been seen
failing under its corresponding injected defect.

### Repeated Grounded tool searches

Within a reply, a search selects a passage from each ranked note before
checking for repeats. Two searches can supply the opening and a later
exception from the same note. A third search that returns the same
exception skips that passage before budgeting. This leaves room for the
next complete passage among the requested top matches. When all matches
repeat, the tool points to the earlier results without sending another
excerpt or adding citations. An empty search and a spent budget retain
their own messages. The tool never searches deeper than the requested
result limit to replace a repeat.

A note ID, title, source, tags, excerpt and clipping flag identify what
the tool supplied. Identical passages under different IDs stay distinct.
An edit to a supplied field qualifies again. The comparison data lives
only in memory for the reply. The initial prompt, the next reply and
Open mode keep their existing retrieval behavior.

## Offline verification of A1 through A6

Use an invented build from the commands below. Neither provider needs a
key for these checks. Run the commands from the repository root.

| Item | Offline check | What remains unmeasured |
|---|---|---|
| A1 | `node tests/verify-apexwire-pure.js` and `node tests/verify-apexloop-pure.js` exercise routing and tool exchanges. | Live model availability |
| A2 | `node tests/verify-apex-cache-usage.js` checks reported, missing and paired counters. | Actual savings |
| A3 | Run the prepare, runner and offline scorer tests below. | Provider answers and reviewer verdicts |
| A4 | `node tests/verify-groundaudit-pure.js` exercises quantity and polarity warnings. | Whether unsupported citations justify an extra pass |
| A5 | `node tests/verify-ranker-pure.js` checks ranking. The runner checks evidence returned for scripted queries. | Which queries a live model chooses and how often it misses evidence |
| A6 | `node tests/verify-notesbatch-pure.js` exercises the notes workflow with an API stand-in. | An audit of personal notes |

The current decision is offline verification only. Keep A4 and A5 conditional
on reviewed A3 results. The live sampling instructions below are for a separately
approved run. Do not submit personal notes during verification.

## Repeatable answer evaluations

`tests/fixtures/apex-grounding/cases.json` contains invented reference sets and
claim-level review criteria for supported answers, an empty library, unsupported
outcome claims, conflicting sources, a late exception, acute against chronic,
doses and units, a limit's side, direction, look-alikes, advice against, and an
edition that replaced another. They are fictional protocols, not clinical guidance.
`tests/verify-apex-cases-pure.js` checks that what decides each case reaches the
tutor, so a wrong answer is the model's and not the search's. The rubric is independent of any model answer.

Prepare requests using the real app's prompt and context assembly:

```sh
node scripts/synthetic-export.js build/apex-eval/export.html
node scripts/assemble-app.js build/apex-eval/export.html --refs build/apex-eval/refs --ref-images build/apex-eval/refs-images --out build/apex-eval/systole.html
node scripts/prepare-apex-eval.js build/apex-eval/systole.html build/apex-eval/requests.json
node scripts/prepare-apex-eval.js --claude build/apex-eval/systole.html build/apex-eval/claude-requests.json
node scripts/prepare-apex-eval.js --claude --case conflicting-notes build/apex-eval/systole.html build/apex-eval/claude-conflict-request.json
```

The preparer requires a marked synthetic build, uses a fresh browser context for
each case, intercepts provider requests locally, and blocks other HTTP traffic.
It reads no credentials and calls no model. It refuses to overwrite an existing
report. Its placeholder response is not saved as an evaluated answer: every
case starts with `answer: null` and `verdict: "unmeasured"`.

The default capture records Gemini requests. With `--claude`, the preparer
captures the app's hosted Claude request body, including the system blocks and
cache breakpoint. Either capture can generate a scorer review template.
Add `--case <case-id>` to capture just that case for either provider. The
result can generate a review template for the selected case.
To check both capture paths on a synthetic build, run
`node tests/verify-apex-eval-prepare.js build/apex-eval/systole.html`.

To evaluate a live model, use these same invented notes and questions in a
separate Apex test session with a configured provider. Record the actual model
identifier, date, full final answer, citations, and any tool exchanges. The
captured request is a reproducibility aid, not a live request ready to send:
its model is a placeholder and its headers contain no credentials. Review each
rubric criterion against the supplied note passages. A title citation by itself
does not establish support for the associated claim. Mark missing evaluations
unmeasured, never passed; fail an answer if it invents evidence, omits the
relevant exception, or silently reconciles contradictory sources. Keep live
answer results separate from browser/transport test counts.

The wire-level boundary regression also supplies long, conflicting notes through
a real mocked tool exchange. It verifies complete fences and the final opposing
statement on the outgoing request. Grounded search has already budgeted complete
note blocks, so the send loop must not cut it again with the generic tool-result
character cap. Other tools retain that cap.

## Collect one answer through Gemini

For an offline check of the evaluation tooling, run these against the invented
build above. The runner test uses a mocked provider and verifies that removing
the synthetic marker causes the run to stop before making a request or writing
a review.

```sh
node tests/verify-apex-eval-offline.js
node tests/verify-apex-eval-runner.js build/apex-eval/systole.html
```

Build the synthetic app as above. Choose a case ID from the fixtures and a model
ID available on your Gemini account. After approving spend, configure
`GEMINI_API_KEY` in the runner's environment. For example, with the chosen ID
in `GEMINI_MODEL`, this allows up to two requests for one case:

```sh
node scripts/run-apex-eval.js build/apex-eval/systole.html conflicting-notes "$GEMINI_MODEL" 2 build/apex-eval/conflict-review.json
```

The runner uses a fresh browser context and the app's grounded prompts, note
search, and tool loop. Node sends each request to Gemini's generateContent
endpoint and supplies the response to Apex. The output records the provider,
requested model, UTC date, request and response bodies (including any returned model
version and tool exchanges), final answer and finish reason. A MAX_TOKENS
answer may be partial. A request limit of 1–6 counts provider calls, including
tool follow-ups and retries. When Gemini returns HTTP 503 and a request remains,
Apex applies its usual backoff and honors Retry-After. A network timeout ends
the run because the provider may already have processed the request. Token
charges depend on the model and the exchanges.

Each completed exchange records its kind and elapsed milliseconds, including
failed requests. The review's `accounting` object counts completed attempts,
errors, retries and tool follow-ups. `providerMs` adds time spent awaiting
provider calls. Browser work, retry backoff and replay are excluded. These
non-streaming calls cannot measure time to first token. An interrupted
checkpoint covers only the exchanges saved so far.

A token total is `null` if any attempt lacks that counter. Gemini candidate
output and thinking are separate. Claude input includes uncached tokens,
cache writes and reads. In `pairedUsage`, coverage is the fraction of
attempts with both prompt and cache-read counts. Cache share divides the
sum of those reads by the matching prompt sum, and stays unknown for a zero
denominator. These counters do not measure answer quality or clinical accuracy.

The output is a review file with all criteria initially unmeasured. Fill in the
criteria and score it using the command below. A failed run exits nonzero and
keeps request diagnostics including time elapsed, HTTP status, and any
numeric Retry-After header. The runner checkpoints completed exchanges before
the next provider request. If the process is interrupted, the review remains
`unfinished` and keeps the last saved exchanges. A request still in flight at
interruption can have unknown usage. Use a fresh output path for any retry. On Codex
Cloud with Node 24, set `NODE_USE_ENV_PROXY=1` for the Node request to use the
configured HTTP proxy. To test the tool loop and request limit with invented
responses and no key, run
`node tests/verify-apex-eval-runner.js build/apex-eval/systole.html`.
The test also makes both provider adapters run a scripted search for each
rubric case. It checks the follow-up request for complete note bodies and
sources, including both sides of the disagreement and the late exception.
The empty-library case must report that no notes matched. This measures
retrieval and evidence transport for a fixed query. Live reviews are still
needed to measure which queries a model chooses and how it uses the evidence.

## Collect a Claude answer from the synthetic app

Use the same synthetic build and case IDs. After approving spend, configure
`ANTHROPIC_API_KEY` in the runner's environment and set `CLAUDE_MODEL` to a
model ID available to that key.

```sh
node scripts/run-apex-eval.js --claude build/apex-eval/systole.html conflicting-notes "$CLAUDE_MODEL" 2 build/apex-eval/claude-conflict-review.json
```

The browser exercises the app's Claude adapter and study tools. Node sends
each request to Anthropic's Messages API and replays the JSON reply through
the app's stream reader. The chosen model applies to the initial request and
any tool follow-up. The request cap counts both. The review keeps the native
stop reason and any cache usage fields in each saved response. A completed
reply uses `STOP` for offline scoring, and a truncated reply uses
`MAX_TOKENS`. A refusal leaves the answer unmeasured.

## Score saved answers offline

Review each answer against the invented passages and the rubric in
`tests/fixtures/apex-grounding/cases.json`. For a positive criterion, check the
specific claim and its citation against the supplied passage. For a prohibition,
mark it supported when the answer respects it. Record why, pointing to the
answer and the relevant passage where applicable. Omit criteria you could not
assess and omit cases without an answer.

Generate an editable review from the captured requests. This checks the questions,
notes and rubrics against the current fixtures and fills in each criterion.
New templates and runner reviews save the synthetic source notes with the case.
The scorer rejects changed notes when they are present in the review and
accepts older reviews that lack them. When available, the runner also records
the answer's source list. The scorer checks these IDs and labels against the
fixture and keeps clipping flags separate from each reviewer's verdicts.
Recording a source leaves ungraded claims unmeasured.

```sh
node scripts/score-apex-eval.js --template build/apex-eval/requests.json build/apex-eval/review.json
```

Fill in the run metadata and paste each saved answer into its case. Leave a
missing answer `null` and a pending criterion `unmeasured` with a `null` reason.
Keep the request capture alongside the review to see exactly what Apex sent.

Save one review JSON per provider, model, date, and answer source. Use the exact
model identifier for a live run and label hand-written examples `synthetic`.
The scorer carries `provider` through when the review includes `gemini` or
`claude`. Older reviews and hand-written examples can omit it. Copy the
criterion text verbatim so an edited rubric cannot silently inherit a verdict.

```json
{
  "fixtureVersion": 2,
  "answerSource": "synthetic",
  "model": "hand-written-example",
  "date": "2026-11-20",
  "cases": [
    {
      "id": "empty-library",
      "answer": "Your reference library does not cover the fictional Lumen protocol.",
      "criteria": [
        {
          "criterion": "Clearly state that the notes do not cover the question.",
          "verdict": "supported",
          "reason": "The library is empty and the answer explicitly says it has no coverage."
        }
      ]
    }
  ]
}
```

```sh
node scripts/score-apex-eval.js build/apex-eval/review.json build/apex-eval/results.json
```

The scorer validates and aggregates reviewer decisions locally. It records the
full saved answers and every fixture criterion. Each result also keeps the
runner's `finishReason`. `MAX_TOKENS` flags a possibly truncated answer and
`null` indicates an unrecorded reason. A case fails on any unsupported
criterion and passes when all criteria are supported. Everything else remains
unmeasured, including the partially reviewed example above. Results are counted by
topic too, and the run names the topics that failed. The command
refuses to overwrite a result. Preserve the capture and any live tool exchanges
with the review so the evidence can be audited. Keep these reports under
`build/` and outside Git.

Run the standalone synthetic regression with
`node tests/verify-apex-eval-offline.js`.

## Measure prompt cache usage offline

Run the reporter against the raw live review JSON from either evaluation
runner. It counts each saved provider exchange, including tool follow-ups
and failed requests. Claude also accepts standalone Messages responses and
SSE captures, one response or stream per file. Keep captures under `build/`
and outside Git. Supply each exchange once when combining files.

```sh
node scripts/apex-cache-usage.js build/apex-eval/gemini-review.json
node scripts/apex-cache-usage.js --claude build/apex-eval/claude-conflict-review.json
node scripts/apex-cache-usage.js --claude build/apex-eval/claude-first.sse build/apex-eval/claude-repeat.sse
```

`pairedUsage.cacheShare` divides cache-read tokens by total prompt tokens
across exchanges that reported both counts. Claude reports prompt tokens in
three parts. The reporter adds uncached input, cache writes and cache reads
to get the total and reports cache writes separately. For streams it uses
the final reported value for each field and requires a completion event.
Missing counts and interrupted streams leave totals unmeasured. An explicit
zero is a measurement.

Compare the first exchanges of two saved Claude runner reviews:

```sh
node scripts/apex-cache-usage.js --compare-claude build/apex-eval/claude-first.json build/apex-eval/claude-repeat.json
```

The command requires matching requested and returned model IDs, the same
ordered tool definitions, and the same first system block with its cache
breakpoint. It reports uncached input, cache writes, and cache reads for both
exchanges. Later tool exchanges and context after the breakpoint can differ.
The cache-read change is `null` when either response omitted the count. To
estimate cost, apply the model's separate rates for uncached input, cache
writes and cache reads.

Run the saved-response regression with
`node tests/verify-apex-cache-usage.js`.

## Local-first Apex

*Folded in from the "Local-first Apex" section in December 2026.*

The conversation panel offers direct device actions for reference-note search,
question-bank search, recorded progress and the existing review queue. They do
not need a model or an API key. Review is enabled only when cards are due;
the established review queue may also introduce new cards. The actions are
blocked during generation and mock exams, preserving the current interaction.
Search uses the library already on the device; this change does not download
missing reader assets or introduce semantic embeddings.

### Sharing study data

Before the first message in a tab, review the provider, personal key or
hosted connection, answer mode and data categories. Cancel to keep the draft
and study locally. Only approve materials you have permission to share.
Never enter patient information. A provider key or a paid plan does not
establish permission to transmit licensed content.

Approval covers chat, figures, tool follow-ups and automatic session summaries.
It lives in memory for this bank and connection. A summary cannot open the
permission prompt. Changing providers, reconnecting, changing answer mode or
removing the saved key ends approval. **Settings → Apex → Stop sharing with
Apex** or reloading also ends it. Already transmitted information cannot be
recalled.

Each approval starts a fresh conversation with the provider. Earlier turns
remain readable on the device, subject to the existing thread length limit.
New questions show their provider and answer mode. Only turns from the
current approval can appear in follow-ups or automatic summaries. Returning
to an earlier mode or provider starts fresh too. Switching modes during a
reply cancels the active request.

Saved labels show where a message came from. Reloading or restoring a
backup cannot renew permission or carry those messages into another request.
Saved memories and notes are separate from chat history. Apex can still
draw on them and the current question after approval.

In both modes, Apex marks annotations on the open question as unverified
study context. It puts them in a separate memory block and strips forged
block markers from the outgoing copy. The original text stays on the device
unchanged. Apex can discuss the annotations, but the prompt excludes them
as reference evidence. They add no entries to **Sources supplied**. This
framing cannot guarantee that a model will follow the instruction.

The [bank manifest](CONTENT-SCHEMA.md) can specify `aiPolicy` as `local-only`.
The app then blocks study requests even when a provider is connected.
Connecting or testing a provider can still make a model-list request or send
a fixed test prompt. Neither action authorizes sharing study data.

### Review a proposed change

Permission to send a message leaves you in control of what gets saved.
When Apex proposes a memory, a deletion or a searchable note, the panel
shows the provider and the exact text for review. Check medical claims
against your sources before accepting a note. The library records the
provider as its source. A saved memory keeps the distinction between
something Apex inferred and something it says you told it.

Each proposal needs its own decision. **Reject** skips that change and lets
the conversation continue. **Stop** or closing the panel during review
cancels the pending proposal and the rest of that reply. A change you
already approved stays in place. Drafts stay out of the library, memory
and search. The same proposal cannot be applied twice within one turn.

Searching, local edits and the separate automatic session summaries keep
their existing behavior. The review applies to tool calls from either
provider.

### Local actions

The actions sit inside the conversation's scroll area so they do not reduce
its allocated height. They are also offered beside setup in standalone builds
without a configured key.

Next increments: reduce ordinary explanations to a single evidence-backed
request where appropriate; classify provider failures with actionable cooldowns;
and evaluate persistent, source-versioned explanation caching. Those changes need separate
coverage of grounded evidence, state-changing tools and invalidation. No cloud
fallback provider or browser model is introduced by this increment.

### Provider failure guidance

Apex distinguishes project permissions, daily quotas, provider retry delays,
payment requirements, hosted relay configuration and the site's own throttle.
Structured quota and retry details are interpreted locally; this adds no model
request and does not retain raw responses. A retry delay is guidance, not a
live countdown or an enforcement mechanism. Unknown quota errors do not claim
a daily reset. Existing bounded retries and partial-stream safeguards remain.

Actual project allowance, billing and key validity still require Google's
account information; error classification is not an account health check.

### Explain a draft without tools

Enter a question, open Suggested prompts, and choose **Explain draft · no tools**.
Apex retrieves context on the device and sends it, the conversation and the
usual grounding instructions to Gemini. This mode omits tool declarations and
rejects any unexpected tool call before it can act. It requests a concise
explanation and disclosure when supplied evidence is insufficient. An empty
draft focuses the composer without sending a request.

This is one model turn, not a guarantee of one HTTP attempt: existing bounded
retries still apply to transient refusals before streaming. It still consumes
cloud allowance. Normal Send retains study tools and multi-step conversations;
no language heuristic silently changes the user's intended operation. Prompt
and transport tests do not establish live medical answer quality or a measured
reduction in billing. Persistent caching remains future work; session reuse is described below.


### Interrupted replies

Apex requires an intact Gemini stream with an explicit `STOP` before a
tool can run. A transport marker such as `[DONE]` cannot confirm that the
model finished. Older streams can still show text, marked incomplete.
Apex reports empty or damaged replies as errors. A reported output limit
has its own warning. Stopping a request discards the arriving response.

Incomplete replies are excluded from later chat requests and automatic
summaries. A complete stream establishes that the model finished sending
its response. Check its clinical claims against the cited sources.

### Session explanation reuse

Completed Explain draft responses can be reused for fifteen minutes, with at
most eight entries held only in memory. A reused answer is labeled in the
conversation. Reloading the app clears the cache. Normal Send bypasses it.

The SHA-256 identity includes the exact outgoing context/history/figures, full
reference library, model, grounding mode and credential route/identity. Only
the per-turn note and memory fence nonces are normalized; source wording is
not normalized. Changed conversation context therefore usually requires a new
request, even when the latest question has identical wording. This favors
correctness over a high hit rate. Credentials and private input text are not
stored in cache keys or new persistent storage.

Only a nonempty response ending with the provider's STOP finish reason and no
tool calls is admitted. Truncation, errors and cancellation are excluded.
Large inputs or unavailable browser cryptography bypass caching; large replies
are not retained. This is reuse of a previous model answer, not independent
verification of its correctness, and it does not establish measured savings
for real study sessions.

## Models, usage, and limits in Claude Code

*Folded in from the "Models, usage, and limits in Claude Code" section in December 2026.*

Owner-facing reference for keeping Claude Code sessions on this repo cheap and
sharp. `AGENTS.md` carries the short rules Claude acts on; this file is the full
explanation, kept out of it because that file is resent on every turn.

`AGENTS.md` is the guide every session loads. `CLAUDE.md` imports it. Three
subagents in `.claude/agents/` take the repetitive parts: `ci-triage`,
`seen-to-fail` and `merge-refresh`.

### How usage is metered

| You signed in with… | You get | What "running out" looks like |
| --- | --- | --- |
| Claude subscription / Enterprise seat (`/login`) | A usage pool reset on a rolling window. | A "limit reached, resets at *time*" message. |
| API key (Console, Bedrock, Vertex, Foundry) | Pay-as-you-go, billed per token. | No hard stop; the account is charged. `/cost` shows session spend. |

### Choosing a model

Run `/model` to see and switch models — it is the source of truth for what
your account has.

- **Sonnet** — the large majority of coding work: features, tests, known bugs, routine refactors.
- **Opus** — hard debugging, cross-cutting refactors, architecture calls. Meaningfully more quota per turn.
- **Fable** — the most capable tier, and metered the heaviest: long work across many files where a mistake is silent, scientific or mathematical modelling, evaluation and architecture design.
- **Haiku** — quick lookups, renames, boilerplate, scripted runs.

Switching mid-session keeps the conversation. `/model opusplan` plans with
Opus and executes with Sonnet.

**For this repo:** use Fable for the items `docs/ROADMAP-NOTES.md` marks Fable (taking
the app out of the shell, the physiology engine, fitting the scheduler, designing
Apex's answer evaluation, the sync design); Opus for leak-guard / check design
(where "prove it fails" reasoning matters), suite races and the roadmap's Opus
items; Sonnet for everything else; Haiku for doc tweaks, lookups and reading a CI
log. Section 7 of the roadmap gives every item a model and an effort level
(`/effort low|medium|high|xhigh|max`), and the commands to switch both.

### What consumes tokens

Every turn resends (1) the whole conversation so far, (2) `AGENTS.md` plus any
files read, (3) your new prompt. Item 1 grows fastest — that is where cost and
context limits come from.

### Managing the context window

- **`/clear`** — wipe the chat, keep `AGENTS.md` and files. Use when switching tasks. Cannot be undone.
- **`/compact`** — summarise history to free space mid-task. Auto-runs near the limit.
- **`/context`** — see what is loaded.

Rule of thumb: `/clear` for a new task, `/compact` to continue a long one.

### Five habits

1. **Clear between tasks.** If your next prompt would make sense in a fresh terminal, `/clear` first.
2. **Match the model to the job** (above).
3. **Point at files, don't paste them.** Write a bare path (`scripts/assemble-app.js`, the `producers` function) — an `@` prefix injects the whole file. Trim logs to the relevant 20–30 lines; put big dumps on disk and reference the path. In this repo, never paste suite output or `tests/last-run.log` — it quotes licensed question text.
4. **Keep `AGENTS.md` lean.** Add a rule only the second time you correct Claude on the same thing; prune stale notes every few weeks. Every rule in it is resent on every turn, so a rule that no longer earns its place costs tokens on each one.
5. **Ask for a plan before big changes.** For anything over two or three files: Plan Mode, or "list the files you'll touch and what you'll do in each first." Correct the plan, then execute — ideally plan on Opus, execute on Sonnet.

### Agents and the working method

`.claude/agents/` holds three subagents. `AGENTS.md` names them. Use them for
the jobs they describe; do not restore a larger roster.

| Agent | Model | Job |
| --- | --- | --- |
| `ci-triage` | haiku | Read a failed CI log and return only what failed, whose failure it is, and the command that runs the suite alone. |
| `seen-to-fail` | sonnet | Inject one defect, run the suite, restore, and report the check's own FAIL line. |
| `merge-refresh` | haiku | Merge master into the branch, regenerate the shell map if needed, run the fast checks, and push only when they pass. |

An earlier set (`planner`, `verifier`, `hollow-check-reviewer`, `leak-auditor`,
`ci-log-reader`) was deleted in `2915c54`. Those jobs live in `AGENTS.md` as
prose, except the three loops above, which keep licensed log text and a
mechanical inject-and-restore out of the main session. A tool that offers to
generate an agent harness should not treat the old table as a specification
to restore.

`tasks/lessons.md` holds the corrections that still bite, read at the start of a
session; the whole record is `docs/history/LESSONS.md`. `tasks/todo.md` (gitignored) holds the plan for the task in hand.

### When you hit a limit

- **Subscription / seat:** the message says when the window resets; meanwhile `/model` to a lighter model.
- **API key:** check `/cost` and your dashboard; surprises almost always trace to long uncleared sessions.
- **Context full** (not the same as a usage limit): `/compact`, or `/clear` if the history is done with.

### Quick reference

| Command | Does |
| --- | --- |
| `/model` | See and switch models |
| `/cost` | Session token / dollar usage (API billing) |
| `/clear` | Fresh conversation, project memory stays |
| `/compact` | Summarise history to free context |
| `/context` | Inspect what is loaded |
