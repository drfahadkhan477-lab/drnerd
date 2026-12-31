# Citations and search for a local textbook

How the owner's PDF, its Markdown and an optional converted index become a searchable index
in which every passage carries its printed page. Everything here runs on the
owner's computer. Outputs hold licensed locations or text: keep them in a private
folder outside the checkout. The commands print counts only.

For an old ZIP, [convert it first](#convert-an-older-index). A new PDF and
Markdown build needs no old database. Omit both optional flags in that case.

## Recover the citations by machine

```sh
python -m pip install pymupdf==2.3
python -m tools.apex_corroborate "$BOOK/Braunwald.pdf" "$BOOK/braunwald.md" "$BOOK/apex" \
  --source "Braunwald's Heart Disease" --edition '13th edition' \
  --archive "$BOOK/converted.zip" --candidates "$BOOK/page-review/candidates.csv"
```

`--archive` and `--candidates` are optional: they place the old rows and check the old
hints. PyMuPDF 2.3 matters, because the Markdown was made by that version and another
one can lay out a page's text differently.

| Output | Holds |
| --- | --- |
| `page-map.json` | each PDF position: the number printed on it, how it was found, and its chapter |
| `chapter-map.json` | each chapter and the signals that agree on it |
| `machine-corroborated.csv` | line ranges that lie in one section, page and kind |
| `exceptions.csv` | ranges a person must settle, with the reason |
| `citation-audit.json` | counts, bound to the checksums of both inputs |

A page is corroborated only when the number printed on it is read there and fits the
pages around it. A PDF label or a fixed offset never supplies one. A page such as
`530.e3` is an electronic page after 530: `page` is 530 and `page_label` keeps the rest.
Conflicts and missing numbers go to `exceptions.csv`.

`machine_corroborated` is not `owner_confirmed`. The two CSVs have different first
headings, so `--reviewed`, the worksheet and the audit's confirmations refuse the
machine's file. The server loads those pages only with `--allow-machine-corroborated`,
and every such citation says who read it.

A rerun of a finished folder is bound to the same two files, and another edition is
refused. Each file is replaced whole, so an interrupted run leaves the last good one.

## Build the search index

```sh
python -m pip install -r tools/requirements-apex.txt -r tools/requirements-apex-dense.txt
python -m tools.apex_index "$BOOK/Braunwald.pdf" "$BOOK/braunwald.md" "$BOOK/apex" \
  --source "Braunwald's Heart Disease" --edition '13th edition' --download
```

This writes `apex/apex-index.zip`, a new Apex index of page-sized passages with
MedCPT vectors. The original ZIP is only read, never changed. `--download` fetches the
encoder once. Encoding takes minutes on a CPU. Finished batches stay in `apex/batches`,
so an interrupted run resumes; delete that folder afterwards.

Many signs are ordinary letters in the PDF's text layer ("≥40%" is stored as "$40%"). The
passages carry the printed sign, by font (`docs/BOOK.md`, "What the file changes"). The
Markdown and the older path below do not, so do not answer from those. An index made
before this fix must be made again, under a new `--name` or in a new folder.

A sentence that runs over a page end is kept whole on the page where it begins. Its
citation then also has `page_end`, the printed page where that sentence ends.

Then look for text that extraction may have damaged. The command prints counts. `--list`
writes the printed page, kind and reason of each suspect to a private CSV, without its words.
It corrects nothing: settle a value by reading the page.

```sh
python -m tools.apex_quality "$BOOK/apex/apex-index.zip" --list "$BOOK/to-check.csv"
```

## Measure it

```sh
python -m tools.apex_evaluate "$BOOK/apex/apex-index.zip" "$BOOK/questions.json" --second --keep 40
python -m tools.apex_evaluate "$BOOK/apex/apex-index.zip" "$BOOK/questions.json" --modes E --second --keep 40 --model "$MODEL" --limit 5
python -m tools.apex_grounding "$BOOK/apex/apex-index.zip"
```

The first measures five searches: A keywords, B vectors, C both, D both with the
reranker, and E as the server
runs it, with medical word variants and what `--second` and `--keep` say. Each is reported whole and by topic and kind:
the hit rate at 1, 3, 5 and 10 (questions with any right passage by then), recall (how many of a question's right
passages), MRR, nDCG, how often the first hit is in the expected chapter and on a right page,
right tables and figures, times, and how many answerable and unanswerable questions pass the lowest score. The
times, the score line and abstention are for all questions together. The report
names the commit and carries a fingerprint of the passages, of their vectors and of the question file: compare two reports only where
those that should match do. A report without that part is older, and calls the hit rate recall. The
second also sends questions through `/ask` and counts the citations that name a passage of the index exactly, last
page included, and those that name one that holds the answer. Neither count says that a claim follows from its passage:
read the claims for that. The third turns the book's own sentences into
false claims by rule and counts how many the answer checks let through. It asks no model. For tables it claims a value for its own
row and column, then the value of another column and of another row.

To choose the lowest score, add `--limits` to a run of E. The report then has a line for each limit: how many answerable and
unanswerable questions keep evidence, and how many still have the right passage among those that the model reads. Without
numbers the limits are the one served and those that would take all evidence from 0, 1, 2, 4 and 8 answerable questions. Each
costs seconds, since the rerankers are asked once. Then confirm the one you chose on a second file that chose nothing:

```sh
python -m tools.apex_evaluate "$BOOK/apex/apex-index.zip" "$BOOK/questions.json" --modes E --second --keep 40 --limits
python -m tools.apex_evaluate "$BOOK/apex/apex-index.zip" "$BOOK/questions-2.json" --modes E --second --keep 40 --limits 0 2.5
```

First check the question file. It takes seconds, asks no model and prints numbers only: which questions to mend and why,
and which keys match so many passages that a wrong one could count.

```sh
python -m tools.apex_evaluate "$BOOK/apex/apex-index.zip" "$BOOK/questions.json" --check
```

The question file is yours and private. Each entry has `question`, `topic`, `kind` and
`gold`, where `gold` is `{"chapters": [..], "must": ["pattern", ..]}`, or null for a
question the book should not answer. Add `"anywhere": true` where a passage of another
chapter can be right too, `"pages": ["530"]` to say where the book prints the answer (without it, an index with wrong
pages scores as well as a right one), and `"against": {"must": [..]}` for a passage that says the opposite: a key that
takes both for right is refused. Beside `gold`, `"partly": true` marks a question the book answers only in part. The key is applied to every passage of the index,
so it does not depend on what a search returned. Choose settings on one file and report
another that you froze before searching it. This measures finding and citing. It
does not establish that an answer is clinically right.

### Without the book

```sh
python -m tools.apex_benchmark
```

This measures the keyword half of the search on invented passages and questions, with no model or network. They are
frozen in `tests/fixtures/apex-benchmark/`. `tests/test_apex_benchmark.py` fails when a right passage that stood
first, in the first five or in the first ten no longer does. After a change that is meant, `--record` writes the new baseline, and the diff shows each question that moved.
A change to the questions needs a new baseline too, and the two are not comparable.

## Local retrieval for the Apex service

`tools/apex_rag.py` runs in memory on Python 3.12 with NumPy.
Only an explicitly configured app connects to it through FastAPI. The
standard PWA keeps its existing note search, cloud and offline behavior. Run the synthetic checks from the project
root with Node available. These checks run separately from `npm run test:pure`.

```sh
python3 -m unittest discover -s tests -p 'test_apex*.py'
```

Give `HybridIndex(chunks, vectors=document_vectors)` one vector per chunk in
the same order. Use a compatible query encoder for
`index.search(query, vector=query_vector, min_similarity=threshold)`. Omit
vectors for BM25 alone. Each immutable `Chunk` represents a single passage,
table or figure caption on one page. Its unique ID must identify the source
edition and location unambiguously. Use the printed page number and preserve
the original chapter, section and available figure or table ID. Keep the
chunk text local. Use `chunk.citation()` for metadata without the passage.

The index scores chunk text with BM25 and scans supplied vectors for positive
cosine similarity. The similarity threshold filters only dense candidates.
Reciprocal rank fusion merges both lists. Of passages that print the same
text under the same heading only the best placed is kept. Passages that differ by a word,
a figure or a sign are both kept, because they can say the opposite. An optional local
`rerank(query, candidates)` returns one finite score per candidate in input
order, higher first in the final ranking. The caller must evaluate thresholds
on representative data. A ranked hit alone cannot establish support for a
medical claim. Withhold unsupported answers even when search returns hits.

The [owner-local FastAPI service](APEX-ASK.md) uses reviewed indexes and
Ollama for grounded answers. Install its requirements before running the
complete Python suite. Synthetic vectors test ranking mechanics only.
Process real documents exclusively on the owner's machine.

## The older path: review by hand

Use this for exceptions, or when the machine's reading is not enough.

### Convert an older index

New builds store a single collection as an Apex v1 ZIP. The manifest records
the collection, encoder metadata, count, dimension and SHA-256 checksums.
Rows are JSON lines in vector order. Vectors are little-endian float32.
The reader checks both members on full import without extracting files.
Checksums detect accidental mismatches. Use only trusted owner exports.

Prefer rebuilding from source. To preserve an old index without re-embedding,
disconnect from the network and run this **only in the existing isolated legacy
environment** with its installed Chroma client. Never run the Chroma server.
Use a new output path outside the checkout. Add `--collection NAME` for a
multi-collection export.

```sh
python -m tools.apex_convert "$BOOK/old-index.zip" "$BOOK/converted.zip"
```

The converter opens a temporary copy of one database (maximum 2 GiB expanded)
and retains IDs, documents, available metadata and embeddings. Missing citations
remain missing. Keep the original until the copy passes verification. For regular
use switch to a **new** Python 3.12 environment without Chroma. Reusing the old
environment leaves its installed packages in place.

```sh
python3 -m venv "$HOME/.apex-v1"
. "$HOME/.apex-v1/bin/activate"
python -m pip install -r tools/requirements-apex.txt
python -m tools.apex_chroma "$BOOK/converted.zip"
```

Then compare the copy with the original. This reads the old ZIP without Chroma and also
runs in the new environment:

```sh
python -m tools.apex_migration "$BOOK/old-index.zip" "$BOOK/converted.zip" --page-map "$BOOK/apex/page-map.json"
```

It compares every ID, passage, citation field and vector, and shows that damaged copies are
refused. `--encode` also encodes a sample again to check which encoder made the vectors. A
passed check says that the copy is the same as the original. It does not repair what was wrong there.

Success reports chunk counts by type and vector dimension. Failure exits
nonzero. Invalid metadata produces aggregate counts by field. Every row needs
a unique row ID, document, nonzero finite embedding of consistent dimension,
and metadata with `source`, `chapter`, `section`, positive printed `page` and
`content_type` (`text`, `table`, `figure`). Preserve `table_id` and `figure_id`
when available. If a field is missing, check the export schema and source
locations locally. Do not guess pages from Markdown line numbers.

For reuse within Python, `tools.apex_chroma.load_archive(path)` returns a
`HybridIndex`. Use lexical search until the original embedding model, revision
and query preprocessing are known. Matching vector dimensions alone cannot
establish compatibility. This check does not verify citation accuracy, match
the ZIP to a Markdown edition, or establish medical relevance.

### Diagnose rejected citation metadata

Run the metadata check on the owner's machine against the same trusted ZIP.

```sh
python -m tools.apex_chroma "$BOOK/converted.zip" --schema
```

This mode scans rows without loading vectors. It reports total rows, how many
satisfy the five required metadata fields together, and field counts by
validation outcome. A row can contribute to several error counts. A successful
scan means the diagnostic ran, even if no rows meet the requirements.

`other_known_fields` counts rows with recognized key spellings, grouped
without regard to case, spaces, hyphens and underscores. A suffix of
`_variant` marks a spelling that differs from a required key. Unrecognized
keys contribute only to an aggregate row count. No metadata values are
reported. These counts do not validate documents, vectors, figure or table
identifiers, or the accuracy of a citation.

Confirm any candidate mapping against the original export locally. In
particular, PDF offsets and page indices can differ from printed pages.
If the original chunks lack locations, recover them from a verified source
map or re-extract with page boundaries. Keep the original ZIP until a new
snapshot passes both the full import check and manual citation review.

### Recover locations from a source-only collection

Use the exact Markdown that produced the trusted ZIP on the owner's machine.
Keep these files and all review CSVs private, outside the checkout. Run the
following in the new Apex environment described above.

```sh
python -m tools.apex_recover /private/index.zip /private/book.md --template /private/ranges.csv
```

The first pass reads documents and metadata without requesting vectors.
It requires a single distinct source value. It compares each entire passage
against the full Markdown after collapsing whitespace. Case, punctuation and
Markdown syntax still matter. It reports unique, repeated and unmatched
passage counts. Repeated or unmatched passages are excluded. The page marker
and chapter heading counts recognize only a few common English patterns.
Zero detected markers cannot establish that an extraction lacks page data.

The new CSV contains only the Markdown checksum, unique candidate line
ranges and blank review fields. It uses one-based inclusive line numbers.
Keep the Markdown unchanged. Copy the template for review. Use the original
edition or its verified extraction map to supply source (including edition),
chapter, section, printed page and content_type (`text`, `table` or `figure`).
Include table_id or figure_id when available. Never use chunk order, a line
number or a PDF index as a printed page.

A reviewed row may cover several chunks if every part of those lines shares
one citation and content type. Merge or split rows accordingly. Keep reviewed
ranges disjoint. Leave uncertain locations blank. If one line spans multiple
locations, skip it. For large exports prefer converting a verified page and
section map to this CSV over manual annotation. If printed locations cannot
be verified, re-extract with page provenance and split at source boundaries.

```sh
python -m tools.apex_recover /private/index.zip /private/book.md --reviewed /private/verified.csv
```

This validates the subset in memory and reports `mapped`. It never rewrites
the ZIP or persists a new index. Retain the verified CSV alongside the exact
inputs. Within Python the same procedure returns a searchable subset.

```python
from pathlib import Path
from tools.apex_chroma import open_snapshot
from tools.apex_recover import read_ranges, recover

markdown = Path("/private/book.md").read_text(encoding="utf-8-sig")
ranges = read_ranges(Path("/private/verified.csv"), markdown)
with open_snapshot(Path("/private/index.zip")) as collection:
    index, counts = recover(collection, markdown, ranges)
```

The index is absent if no matches qualify. Each included chunk retains its
original ID, document and associated embedding. Review a sample against the
printed edition before use. The checksum detects a changed Markdown file.
It does not prove edition identity, correct annotations or query encoder
compatibility. This workflow never infers the encoder from vector dimensions.

### Compare recovered line ranges with the original PDF

For a Markdown export without reliable printed page boundaries, run this
optional comparison on the owner's machine. Use the original unannotated
CSV and the same edition. A local text layer is required. The tool does
not perform OCR, generate embeddings or write to Chroma.

```sh
python -m pip install pymupdf==2.3
python -m tools.apex_pages /private/book.pdf /private/book.md /private/apex-ranges.csv /private/page-review
```

The output directory must be new. The checker verifies the Markdown
checksum. It compares the full sequence of words in each inclusive line
range against the PDF text in extraction order. Matching ignores case and
punctuation and normalizes Unicode. It excludes ranges under eight words,
repeated matches, matches spanning pages, and overlapping candidate groups
that disagree on the page. Line ranges can extend beyond the original
chunk. Layout order, headers and hyphenation can prevent a match.

* `candidates.csv` gives the one-based PDF position for navigation. A
  unique numeric PDF label is shown only as a hint. Neither is automatically
  accepted as the printed page.
* `review.csv` uses the same disjoint ranges with blank citation fields.
  Check the entire range against the original page, including any change of
  section, table or figure. Split mixed ranges wherever the source permits
  and omit uncertain lines. Use a verified copy with `--reviewed` above.

When the PDF text layer is insufficient, prefer a local Docling extraction
with page provenance over relaxing citation checks. Keep both CSVs private.

### Resume private review

Use the original pair of CSVs from the PDF comparison. Run from the checkout
with the same Markdown as before. Replace the source label with a concise
title and edition fit for display as a citation.

```sh
python -m tools.apex_review /private/book.md /private/page-review --source 'Title and edition'
```

The tool checks the Markdown digest and the exact set of candidate line
ranges. It orders PDF positions by remaining range count. Navigation hints
come from the candidates file and cannot establish a printed page. Confirm
only groups with a single verified citation. Use one reviewer at a time.
The tool writes `verified.csv` in the review folder and rechecks it before
each replacement. Keep a backup. To correct a mistake edit a private copy,
preserving the checksum and the line bounds. Use a separate reviewed CSV
for manually split ranges. See [the portable kit guide](APEX-KIT.md).
