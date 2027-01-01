# Apex local question service

FastAPI serves `POST /ask` on the owner's computer. It loads a trusted Apex v1 ZIP
or reviewed Markdown into memory once at startup. Add `--app` to serve an assembled
Systole file and open the local conversation. FastAPI always binds to
loopback. The default mode trusts local processes and rejects forwarded
requests. The optional iPad mode relies on Tailscale Serve for identity.
Neither mode enables cross-origin access.

## Setup

Use Python 3.12 and a local Ollama installation. Install dependencies before
going offline. Keep the archive, Markdown, review file and Ollama model files
outside the checkout. Use a fresh virtual environment. Convert older Chroma
archives offline first using [the migration guide](APEX-RECOVERY.md#convert-an-older-index). For repository use, run these from the project root.

```sh
python3 -m venv "$HOME/.apex-venv"
. "$HOME/.apex-venv/bin/activate"
python -m pip install -r tools/requirements-apex.txt
python -m unittest discover -s tests -p 'test_apex*.py'
```

The Python tests use Node and synthetic fixtures. The separate PDF comparison
tests require PyMuPDF. The service itself needs neither Node nor the PDF reader.

Use `ollama list` to identify a model installed on the same computer.
Prefer your local MedGemma 2 build when it supports structured JSON output.
Use its actual installed tag. Disable cloud functionality on the **Ollama
server** before private use. For example, start it with
`OLLAMA_NO_CLOUD=1 LLAMA_ARG_CACHE_RAM=256 ollama serve` after stopping any other instance.
The second setting stops Ollama from keeping up to 8 GB of old prompts, which ended the model on a 16 GB computer. Do not
enable prompt logging. The API uses a fixed loopback address, ignores proxy
variables, refuses redirects and checks model information for remote tags.
The model server itself must be trusted. Nothing here pulls a model.

## Start with the enriched index

[Build it first](APEX-RECOVERY.md). Then:

```sh
MODEL='your-installed-model-tag'
python -m tools.apex_api "$BOOK/apex/apex-index.zip" --model "$MODEL" \
  --medcpt --rerank --reranked 40 --allow-machine-corroborated --app systole.html
```

`--medcpt` searches by meaning beside the keyword search and is refused unless the index
says it was made with MedCPT's article encoder. `--rerank` reorders the best candidates
with MedCPT's cross-encoder. Both read models already on this computer and never the
network: run `python -m tools.apex_medcpt` once, online, to fetch both. With
`--rerank` a passage that scores below 0 is not evidence, and a question with none is not
answered at all; `--min-score` moves that line, and `--pool` how many candidates each
search contributes. Without `--allow-machine-corroborated` an index whose pages were read by
machine does not load.

Leave the line at 0 (#919). On the private question file it was chosen on, every higher line that
stopped more of the questions without an answer also lost right passages, and a second file that
chose nothing lost none at 0. It is a coarse filter: most of that second file's questions that the
book does not answer still got passages. So passages found do not mean that the book holds the
answer, and the model and the checks on its claims have to settle that. Another index or reranker
needs the line measured again (`python -m tools.apex_evaluate` with `--limits`).

`--second` has a small general cross-encoder read the same candidates and fuses the two
orders; the line at 0 still belongs to MedCPT. Fetch it with `--second`
on the command above. It moved the right passage up within the first five and brought no more
of them in, and it makes the search longer. The model reads all five, so the start above leaves
it out. `--reranked` is how many candidates they read, 20 unless set. More takes longer.
`--reranker NAME` replaces MedCPT's cross-encoder and then needs a `--min-score` of its own,
because scales differ. `--passages` is how many passages the model reads, 5 unless set.

The keyword search meets variants of a word ("stenotic" and "stenosis"), skips words such as
"the", counts a heading twice, and looks for the drug behind a brand name. `--plain-words`
turns that off. The model and the rerankers always get the question as it was typed.

## Start and stop everything with one command

Keep a settings file outside the checkout, for example `apex.json`:

```json
{"arguments": ["/private/apex/apex-index.zip", "--model", "your-tag", "--medcpt", "--rerank", "--reranked", "40",
               "--allow-machine-corroborated", "--app", "/private/systole.html", "--port", "8766"]}
```

```sh
python -m tools.apex_run run apex.json
python -m tools.apex_run stop apex.json
```

`run` starts Ollama with its cloud models off if none is running, checks that the model
is installed, starts the server and says `ready`. Ctrl+C, or `stop` from another window,
ends what this run started and nothing else. An Ollama that was already running is left
alone, and its cloud setting is yours to check.

For the iPad add `"https_port": 8443` and the two Tailscale arguments below. `run` then
starts Tailscale Serve last and stops it first. It refuses a port that already has a
route, and it never uses Funnel. To start at sign-in, have Task Scheduler (Windows),
launchd (macOS) or a systemd user unit call the same `run` command.

To see a cited figure or table, cut the book's pictures once (`docs/BOOK.md`, "Its pictures") and add
`"--pictures", "/private/Braunwald-pictures.bin"` to the arguments. **View Figure 12.3** then stands under the reference
whose passage it belongs to, or whose words call it. `GET /picture` gives one picture by the name in that file's own list,
under the same access rules as `/ask`; the model is never given one.

On Windows use PowerShell, `py -3.12 -m venv .venv`, `.venv\Scripts\Activate.ps1`,
`$env:BOOK` in place of `$BOOK`, and full paths with `/` or doubled `\` in the JSON.

## Start with the old index and a reviewed file

For a source-only ZIP, use the original Markdown and verified CSV from the
[recovery workflow](APEX-RECOVERY.md). A blank template or PDF position
hints cannot authorize an answer. Use only the exact edition and reviewed
printed locations. Set MODEL to your installed tag before starting.

```sh
MODEL='your-installed-model-tag'
python -m tools.apex_api /private/converted.zip \
  --markdown /private/braunwald.md --reviewed /private/verified.csv \
  --model "$MODEL"
```

With an archive, only unique matches contained in a reviewed range enter the index. Startup
fails if there are no eligible matches. If using an already verified ZIP
with complete structured citations, omit both review flags. The importer
checks metadata format. It cannot establish that a printed page was correctly
assigned. For multiple collections add `--collection NAME`. Restart after
changing the inputs. The original ZIP stays unchanged.

If the ZIP is unavailable, omit the archive and use both `--markdown` and
`--reviewed`. In this mode each explicitly verified, nonblank range becomes
a single BM25 chunk. Split ranges longer than 12,000 characters at verified
boundaries before starting. Collection and embedding options require the
archive. An invalid ZIP never triggers an automatic switch of data source.

The downloadable kit uses `python apex-api.pyz` in place of
`python -m tools.apex_api` and `requirements-apex.txt` in place of
`tools/requirements-apex.txt`. It includes an artificial table in
`synthetic.zip` so the request below can run before any private review.
In the unpacked kit, activate a virtual environment, set MODEL and run

```sh
python -m pip install -r requirements-apex.txt
python apex-api.pyz synthetic.zip --model "$MODEL"
```

## Open Systole with local references

The optional `--app` flag serves exactly one assembled HTML file at `/`.
For the synthetic demo use the included `systole-synthetic.html` and
`synthetic.zip`. Start this command in place of the API-only command above.

```sh
python apex-api.pyz synthetic.zip --model "$MODEL" --app systole-synthetic.html
```

Open `http://127.0.0.1:8765/` on the server computer. Open Apex and ask
“What count does the table list for amber?” The synthetic demo is for
testing only. For private use, pass your own current assembled HTML file and
the reviewed archive arguments. Never serve the repository or a directory
containing source files. Opening the HTML directly skips the local provider.

**Settings → Apex AI → Conversation provider** switches between Local
references and Gemini with a personal key. The local server has no hosted
Gemini relay. Local mode starts on each load. Each send contains only
the typed question. The conversation shows up to twenty recent exchanges
in memory. The service receives no prior turns, attachments, saved notes,
bank context or credentials. Switching away clears local turns and drafts.
Stop cancels the browser request. Inference may still finish on the server.
Connection failures retain the draft. Study shortcuts work without the model.

The server places `<meta name="apex-local" content="/ask">` in the served
copy. The default PWA has no marker and makes no discovery requests.

## Private iPad access with Tailscale Serve

On an iPad, `127.0.0.1` points to the iPad. Use a dedicated private HTTPS
origin for Apex so the app and `/ask` share one address. Your existing PWA
and its offline storage stay separate. The demo serves a single HTML file
with caching disabled. Keep the computer awake and connected for local answers.

Use a trusted computer and a user-owned iPad signed into Tailscale. Enable
HTTPS for your tailnet, restrict access to your devices and check
`tailscale serve status` first. Reserve an unused HTTPS port (8443 here)
and a free loopback port (8766 here). Leave existing routes alone.
Use **Serve only**. Never use Funnel, a public tunnel or a LAN listener.
Serve authenticates the requesting user. Other processes running on the
computer could forge the proxy headers. Keep that machine private.

1. In the unpacked kit, activate the environment and set `MODEL` as above.
   Replace the example hostname with the computer's full lowercase DNS name
   from Tailscale and the login with the exact Tailscale account on the iPad.
   Start with the synthetic files.

   ```sh
   APEX_ORIGIN='https://machine.example.ts.net:8443'
   APEX_LOGIN='owner@example.com'
   python apex-api.pyz synthetic.zip --model "$MODEL" --app systole-synthetic.html \
     --port 8766 --tailscale-origin "$APEX_ORIGIN" --tailscale-login "$APEX_LOGIN"
   ```

2. After FastAPI starts, run [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve)
   in a second terminal on the same computer. Keep it in the foreground.

   ```sh
   tailscale serve --https=8443 http://127.0.0.1:8766
   ```

3. Confirm the printed HTTPS address matches `APEX_ORIGIN`. Open it in
   iPad Safari, select Apex and ask the demo question above. Check for a
   table citation. Test before using any private files. For a reviewed
   collection change the archive and app paths and supply the same review
   arguments as in the local setup.
4. Stop Serve with Ctrl+C first, confirm the route is gone with
   `tailscale serve status`, then stop FastAPI. Omit both Tailscale flags
   when returning to local-only use.

A 403 means the proxy, host, user or browser origin check failed. Direct
loopback requests are denied in this mode. Use the exact Serve address,
including the port, and check the iPad account. Tagged clients lack user
identity. Do not add identity headers in the browser. Both switches must
be set together. Only the configured login can use the proxied service.

## Request and response

In default loopback mode, try this synthetic question in a second terminal
on the same machine. Expect a paraphrase giving three with a table reference if the
model passes both checks. Model behavior can vary.

```sh
curl -sS http://127.0.0.1:8765/ask \
  -H 'Content-Type: application/json' \
  -d '{"question":"What count does the table list for amber?"}'
```

Example response using the synthetic fixture

```json
{
  "status": "answered",
  "answer": "The count for amber is three. [1]",
  "citations": [
    {
      "ref": 1,
      "source": "Synthetic library",
      "chapter": "Arrhythmias",
      "section": "Point 1",
      "page": 5,
      "content_type": "table",
      "table_id": "T1",
      "figure_id": null,
      "page_label": "5",
      "verification": null,
      "page_end": null
    }
  ],
  "pictures": [],
  "statements": [
    {"text": "The count for amber is three.", "ref": 1, "part": "answer"}
  ],
  "withheld": null
}
```

Citation numbers are local to each answer. The client should render the
answer as plain text and show the corresponding structured reference for
each number. The API returns no source passages, evidence spans, embeddings
or raw database IDs. Do not put notes or private paths in metadata fields.

`page_label` is the page as printed, such as `530.e3` for an electronic page after 530.
`verification` is `owner_confirmed`, `machine_corroborated` or null, and the app says
beside a reference when only a machine has read its page. `page_end` is the last printed page
of a passage whose closing sentence runs over a page end, otherwise null.

`statements` holds the answer's claims one by one. The first answers the question and any
others explain it. `withheld` says why there is no answer: `no_evidence` (nothing was found,
nothing scored high enough, the question names no subject, as in "What is the dose?", or no passage
holds the year or the trial it names), `not_answered` (the model found no answer in the passages) or
`failed_check` (its draft failed a check). `answer`, `citations` and `pictures` are as before, so
a client that knows only those still works. No score is returned: a likeness of words is not
confidence in a medical fact.

`GET /health` answers while the server runs. `GET /ready` is 503 unless the index holds
passages and Ollama holds the model. `GET /stats` gives counts only. All three follow the
same access rules as `/ask` and name no passage, path or model.

| HTTP | Meaning |
| --- | --- |
| 200, answered | Each claim references a retrieved passage. |
| 200, insufficient_evidence | The answer was withheld. Citations are empty. |
| 403 | The request failed the access checks. |
| 422 | Provide only a nonblank question of at most 2,000 characters. |
| 503 | Local retrieval, query encoding or model service failed. |

Each claim must carry an exact continuous part of its own passage as evidence. Only
line breaks and divided words may differ. The server checks that evidence, that every
number in the claim stands in it, the citation bounds and the schema, and that no fourteen
words in a row repeat a passage. For a table, the evidence must be the row that the
claim is about, and a number must stand in the column and part that the question names, where the
headings tell them apart. That check can miss an alias or a row that runs over several lines.
In a table without columns, the title says what the list is about, and the claim may name only
what the quoted lines hold.
The server also refuses a claim whose value has another unit than its evidence, loses or adds
a "per kg", "per m²" or "per hour", or is given at another frequency, also where a number is
written as a word. It refuses one that turns a limit round, gives advice against as advice
for, drops, adds or moves a "not", gives a rise as a fall, gives a trial
the result of another, names one side of an "either ... or", rests on a bare name or a flowchart's labels, gives a dose from a
passage that does not name the illness the question asks about, tells what was done "in 1948" as if
it were done today, or names a medicine that its passage does not or that takes the place of the evidence's own (`tools/apex_claims.py`).
It refuses a claim that fills in "this maneuver" with the one the question names when its sentence
does not, two claims that answer the question in opposite directions, and an answer without a number
to "how many" or "what is the normal pressure".
An answer to a neighbouring question can still pass, because no fixed check reads the question for its
sense. A second request that asked the model only "does this answer the question" was tried on saved
answers and left out: it refused several right ones. A claim that leaves out "twice daily" beside a dose, or gives one medicine the dose of
another in the same sentence, can still pass.
When a claim fails, the model is told why and may try once more under the same checks. A claim
that fails then withholds the whole answer. A last request to the same model
reviews the claims against the passages. Citations come from the
index, never from the model.

These checks reduce errors. They cannot prove clinical accuracy, and a model can miss
its own mistake. Check an answer against the printed page before you rely on it.

## Retrieval compatibility

Search starts with BM25, which works with any index. `--medcpt` adds MedCPT vectors
and is the tested choice for an index from `tools.apex_index`. For another index,
`--embedding-model TAG` asks local Ollama's `/api/embed` for the question's vector:
use it only when you know that the collection was made with that same model and
preprocessing, because equal sizes prove nothing. `--min-similarity VALUE` is a cosine
cutoff between zero and one for those candidates. A different size causes a 503.

For custom deployments, `create_app(index, model, encode=..., rerank=..., second=..., widen=...)`
takes the existing retrieval index, a generator with draft and verify
methods (`redraft` is optional), and an optional query encoder, rerankers and wording. No requests
can choose a backend, model, file or URL. No cloud fallback occurs.

## Judge the answers without knowing the setup

Which model or setting answers better is for a clinician to say, and knowing which one is speaking sways the judgement. Start the
server with one setup, save its replies, and do the same for the next. Then make one shuffled sheet of them all:

```sh
python -m tools.apex_judge ask "$BOOK/questions.json" "$BOOK/judge/a.json"
python -m tools.apex_judge ask "$BOOK/questions.json" "$BOOK/judge/b.json"
python -m tools.apex_judge sheet "$BOOK/judge/blind" --setup a="$BOOK/judge/a.json" --setup b="$BOOK/judge/b.json"
python -m tools.apex_judge score "$BOOK/judge/blind"
```

`ask` looks for the server at `http://127.0.0.1:8765`, where it starts by itself. For a server started with another `--port`, such as
the 8766 in the settings file above, add `--server http://127.0.0.1:8766`.

Fill in `sheet.csv` with yes or no before opening `key.json`. An answer can have any one of the three verdicts without the others:

- **correct**: clinically right today;
- **supported**: the source it cites says so;
- **teaching**: it would help a fellow learn.

Mark **superseded** what is true to the book and no longer advised, and **unsafe** what could harm a patient if acted on. One unsafe
answer fails its setup, whatever the rest. Some answers come twice, and the score says how often the two readings agree. The same
answer from two setups is judged once for both. An answer that is not fully judged, or `unsafe` left blank, leaves the setup not finished.

Write down what counts as correct before the first answer is read. The sheet holds a textbook's answers, so it is refused inside the
repository, only a server on this computer is asked, and only counts are printed.
