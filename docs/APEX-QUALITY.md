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
material. Both assertions failed before the fix. Browser grounding and boundary
suites additionally inspect provider requests with mocked responses.

These checks establish what evidence Apex receives. They do not establish that
every model answer follows its instructions or is clinically correct.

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

Invented-note regressions cover a qualification beyond the former tool excerpt,
source attribution, explicit truncation, the requested note limit, and the
match between budgeted evidence and citations. Each regression has been seen
failing under its corresponding injected defect.

## Repeatable answer evaluations

`tests/fixtures/apex-grounding/cases.json` contains invented reference sets and
claim-level review criteria for supported answers, an empty library, unsupported
outcome claims, conflicting sources, and a late exception. They are fictional
protocols, not clinical guidance. The rubric is independent of any model answer.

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
accepts older reviews that lack them.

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
  "fixtureVersion": 1,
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
unmeasured, including the partially reviewed example above. The command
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
