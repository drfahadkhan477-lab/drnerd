# Systole and Apex on your computer

The kit includes a synthetic study app, a synthetic Apex index and
one Python program. It contains no textbook, real question bank or model.
Run commands in the unpacked kit on a trusted computer. Keep private inputs
in a separate folder. Start with a fresh virtual environment.
Installing over an old one leaves Chroma installed.

### Existing indexes

New indexes work directly. For older Chroma ZIPs, rebuild from source or run
the following once offline in your **existing isolated legacy environment**
with a trusted export of your own. Never start a Chroma server. Keep the old
file and choose a new destination. Use `--collection NAME` if needed.

```sh
python apex-api.pyz convert "$BOOK/old-index.zip" "$BOOK/converted.zip"
```

Switch back to the fresh environment for all other commands. After setup,
run `python apex-api.pyz inspect "$BOOK/converted.zip"` before serving.
`python apex-api.pyz verify-migration "$BOOK/old-index.zip" "$BOOK/converted.zip"` then compares
every passage, citation field and vector with the original, without Chroma.
Conversion preserves the vectors and available citations. Missing locations
still need the review workflow below. Update any saved archive path.

### Which version is this?

```sh
python apex-api.pyz version
```

It prints the source commit and the build's label. `"intact": true` means that
no program file, guide or requirements list has changed since the kit was built. `release.json` beside it lists
every file's checksum, the Python version and the kind of index that this kit
reads. The checksum of the ZIP itself is in the `.zip.json` file that was
written with it. `"changed": true` means
that the kit was built from files that were never committed.

### Build and check a release

From a clean checkout of the reviewed commit, at the root of the repository

```sh
python -m tools.apex_kit ../kit.zip --label "v2.1"
python -m tools.apex_kit ../kit.zip --check origin/master
```

The first command refuses a checkout with files that are not committed, so write the kit outside it. The second compares
every file of the finished ZIP with a commit. Run it again just before you
hand the ZIP over, after `git fetch`: a kit stays intact while a later fix
passes it by, and this check names the files that differ. One commit gives the
same ZIP each time. `--no-demo` leaves out the synthetic app.

### Upgrade, and go back

Give each kit its own folder and each index its own file name. Copy your
`apex.json` into the new folder and change the index path there. Stop the old
server with `stop apex.json` before you start the new one. To go back, stop
the new one and start the old folder with its own settings file. Nothing in
the old folder or index is changed by an upgrade.

## 1. Check a local model

Install Python 3.12, Ollama and a local chat model that supports structured
JSON. Prefer a local MedGemma build. Use the exact installed tag from
`ollama list`. Stop any other Ollama instance before starting the server
with cloud functionality disabled in one terminal.

```sh
OLLAMA_NO_CLOUD=1 LLAMA_ARG_CACHE_RAM=256 ollama serve
```

The second setting keeps Ollama from holding up to 8 GB of old prompts.

In a second terminal, use these macOS or Linux commands. Replace the example
model tag if necessary. Download dependencies before going offline.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements-apex.txt
MODEL='gemma3:1b'
python apex-api.pyz self-test --model "$MODEL"
```

Look for `true` for answer, citation and abstention. A failure exits nonzero.
The test uses the included synthetic archive and the real local model. It
checks one lookup and one missing row. It cannot establish medical accuracy.
For an interactive demo run

```sh
python apex-api.pyz synthetic.zip --model "$MODEL" --app systole-synthetic.html
```

Open http://127.0.0.1:8765/ and select Apex. Ask “What count does the table
list for amber?” Expect three and a reference to Table T1 on page 5. Ask
the same question for violet and expect an abstention. Stop with Ctrl+C.

## 2. Let the machine recover the citations

[APEX-RECOVERY.md](APEX-RECOVERY.md) has the details. In the kit the commands are

```sh
python -m pip install -r requirements-apex-dense.txt pymupdf==2.3
python apex-api.pyz corroborate "$BOOK/Braunwald.pdf" "$BOOK/braunwald.md" "$BOOK/apex" --source "Braunwald's Heart Disease" --edition '13th edition'
python apex-api.pyz index "$BOOK/Braunwald.pdf" "$BOOK/braunwald.md" "$BOOK/apex" --source "Braunwald's Heart Disease" --edition '13th edition' --download
python apex-api.pyz models
python apex-api.pyz "$BOOK/apex/apex-index.zip" --model "$MODEL" --medcpt --rerank --reranked 40 --allow-machine-corroborated --app systole-synthetic.html
```

`python apex-api.pyz run apex.json` and `stop apex.json` start and stop everything
([settings file](APEX-ASK.md#start-and-stop-everything-with-one-command)). Section 3 is
for confirming locations yourself, and for the entries in `exceptions.csv`.

## 3. Confirm citations on the original edition

With existing `candidates.csv` and blank `review.csv`, place them together
in a private `page-review` folder. Keep the exact original Markdown file.
Set `BOOK` to your private directory. Use the correct title and edition as
the display source. Never enter a local path or passage in a citation field.

```sh
BOOK="$HOME/private"
```

### Offline worksheet

Open your downloaded citation review HTML file in a full browser. It already
contains the candidate positions, line bounds, range counts and Markdown
checksum. It contains no source text. To create a fresh copy from the two
CSVs, run this command outside the repository.

```sh
python apex-api.pyz sheet "$BOOK/page-review" "$BOOK/citation-review.html"
```

1. Open the matching PDF and unchanged Markdown side by side. Go to the
   one-based PDF position and compare every line of each group. The label
   is a navigation hint only. Check the printed page in the original.
2. Select groups only if every citation field matches. Enter the source,
   chapter, printed page, section, type and any identifier. Check the
   confirmation box and save. Leave uncertain or mixed groups unchecked.
   Use **Reopen** to remove an incorrect confirmation before replacing it.
3. **Export verified.csv** before leaving. Save the latest copy to
   `$BOOK/page-review/verified.csv` and keep a separate backup. Confirmations
   stay in this browser when local storage works. Only exported rows reach
   Apex. The worksheet has no upload or server-side write path.
4. Use **Import CSV** to resume in another browser. Matching entries merge.
   An import with different checksums, ranges or conflicting confirmations
   stops without changing any rows. For conflicts, check the original and
   reopen the affected group first. Work in one tab at a time. The API
   checks the exported checksum against your Markdown at startup.

On a computer you can also run
`python apex-api.pyz sheet "$BOOK/page-review" --serve` and open
`http://127.0.0.1:8767/`. Do not serve the private directory.

### Private iPad Safari

If Files only previews the worksheet, use Safari through the private
[Tailscale Serve setup](APEX-ASK.md#private-ipad-access-with-tailscale-serve).
Check the existing routes and pick unused ports. The example below uses a
separate HTTPS port for review. Replace the sample origin and login with
your own. Run the two commands in separate terminals on the same computer.

```sh
python apex-api.pyz sheet "$BOOK/page-review" --serve --port 8767 \
  --tailscale-origin 'https://machine.example.ts.net:8444' --tailscale-login 'owner@example.com'
```

```sh
tailscale serve --https=8444 http://127.0.0.1:8767
```

Open the exact HTTPS address on the iPad. Export to Files and transfer the
verified CSV to the owner computer privately. Stop Serve first with Ctrl+C
and check `tailscale serve status` before stopping the worksheet server.
This mode requires neither an index nor a running model.

### Terminal review

Alternatively use the terminal with the same folder and source name.

```sh
python apex-api.pyz review "$BOOK/braunwald.md" "$BOOK/page-review" --source 'Braunwald, 13th edition'
```

Open the original PDF and Markdown side by side. Use the one-based PDF
position to navigate. Check all lines in the selected groups against the
printed chapter, page, section, content type and any table or figure ID.
Enter one group number or several separated by commas only if all fields
are identical. Confirm with `confirm`. Group numbers refresh after saving.
Use `skip` for uncertain or mixed pages and `quit` to finish. Rerun the
same command to resume. Keep a backup of `page-review/verified.csv`.
The tool never fills in a printed page from a PDF label or a fixed offset.

If the pair of CSVs is missing, recreate it on your machine from the
matching files in a new directory. These steps are optional.

```sh
python apex-api.pyz inspect "$BOOK/converted.zip" --schema
python apex-api.pyz ranges "$BOOK/converted.zip" "$BOOK/braunwald.md" --template "$BOOK/ranges.csv"
python -m pip install pymupdf==2.3
python apex-api.pyz pages "$BOOK/Braunwald.pdf" "$BOOK/braunwald.md" "$BOOK/ranges.csv" "$BOOK/page-review"
```

## 4. Check the worksheet and index

The audit reads the original worksheet pair, the optional ungrouped ranges
and any `verified.csv` in the same review folder. It emits counts only. It
never changes the inputs, contacts a model or fills missing locations.

```sh
python apex-api.pyz audit "$BOOK/page-review" --ranges "$BOOK/apex-ranges.csv" --markdown "$BOOK/braunwald.md"
```

If the original ungrouped CSV has another name, change its path or omit
`--ranges`. Include `--archive "$BOOK/converted.zip"` to check the
original vectors and require the expected match count in each confirmed
group. Include `--corroborated "$BOOK/apex/machine-corroborated.csv"` to count how the
machine's rows cover your groups; that confirms nothing. Include `--pdf "$BOOK/Braunwald.pdf"` with PyMuPDF installed to
compare the full word sequence of each confirmed group against the local
PDF. It must have a unique match at the expected position. This comparison
normalizes punctuation and case. It cannot validate clinical meaning,
printed numbers, chapter boundaries, sections or content types.

| Status | Exit | Meaning |
| --- | --- | --- |
| `pending_review` | 2 | No confirmed groups. No index or PDF test ran. |
| `metadata_only` | 2 | Confirmations were checked against the worksheet without loading Markdown. |
| `index_loaded` | 0 | The confirmed subset loaded in memory. |
| `error` | 1 | Check the reported mismatch or unreadable input. |

`partially_overlapping` is included in `outside_groups`. Those ranges are
ineligible for index recovery. `label_disagreements` counts differences
between confirmed pages and PDF hints. Review those against the printed
source. A matching hint never counts as confirmation. The audit targets
unchanged worksheet group boundaries. For manual splits use the recovery
workflow in APEX-RECOVERY.md.

## 5. Serve the confirmed subset

After at least one confirmation, use the original trusted ZIP if available.
A reviewed range must fully contain a unique Markdown match. Restart the
server after further confirmations. The original archive stays unchanged.

```sh
python apex-api.pyz "$BOOK/converted.zip" --markdown "$BOOK/braunwald.md" --reviewed "$BOOK/page-review/verified.csv" --model "$MODEL" --app systole-synthetic.html
```

If the ZIP is unavailable, use lexical search on the confirmed ranges only.

```sh
python apex-api.pyz --markdown "$BOOK/braunwald.md" --reviewed "$BOOK/page-review/verified.csv" --model "$MODEL" --app systole-synthetic.html
```

Only the local Apex conversation uses this index. Other study features in
the included demo remain synthetic. Replace the HTML argument with your
current assembled private app when ready. Stay in Local references mode.
For private iPad access follow [the Tailscale instructions](APEX-ASK.md#private-ipad-access-with-tailscale-serve).
The usual offline study app remains separate. The tutor requires its host.

[API and retrieval configuration](APEX-ASK.md) covers dense search,
citations and limitations. [Recovery details](APEX-RECOVERY.md) also
include developer commands that require the full repository.

## Check a book and its pictures

Keep both files on the private computer, outside the code checkout. Install Pillow
once, then run the offline check with the same book you use on the iPad.

```sh
python -m pip install Pillow==12.3.0
python apex-api.pyz check-pictures Braunwald-book.json Braunwald-pictures.bin
```

The check reads every image, verifies its SHA-256 digest and decoded dimensions,
and compares its name and printed page with the book. A name needs at least one
direct page match. Additional pages are counted separately because a caption can
continue. A nonzero exit means an image could not be checked, a name was missing,
or a picture had no corresponding name in the book. This cannot confirm clinical
meaning, image boundaries or the completeness of a diagram. Check the printed
caption before relying on the image.

To build a fresh picture file for iPadOS 13.4, use JPEG. Omit `--jpeg` for
the smaller WebP file supported on iPadOS 14 and later.

```sh
python -m pip install pymupdf==2.3 Pillow==12.3.0
python apex-api.pyz figures Braunwald.pdf Braunwald-book.json new-pictures.bin --jpeg
```

On iPad, open your book in Systole and choose **Add its pictures** or
**Replace a file**. On the local server add `--pictures new-pictures.bin` to
the existing server command. See BOOK.md for details.
