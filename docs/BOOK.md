# A textbook on the iPad, searched offline

Systole can search one textbook of your own on the iPad, with no computer and no connection. It finds passages and shows
their own words, chapter, section and printed page. A question is answered with the book's
closest sentences, whole, and their page. No AI model runs on the iPad: it shows the book's sentences and never writes one.

## Add your book

1. Make the book file from the finished index (`docs/APEX-RECOVERY.md`), on your own computer:

   ```sh
   python -m tools.apex_book apex-index.zip Braunwald-book.json --allow-machine-corroborated
   ```

   From the kit, the same command is `python apex-api.pyz book …`, with `words` and `sense` for step 2. The flag
   includes passages whose printed page was read by machine; without it, an index that holds any is refused. The command
   never overwrites a file, and prints counts only.
2. Give it everyday words and meaning. Both steps are optional, and a file without them is still searched by its words:

   ```sh
   python -m tools.apex_words Braunwald-book.json words.json --vocabulary CHV_concepts_terms_flatfile_20110204.tsv --topics mplus_topics.xml
   python -m tools.apex_sense words.json Braunwald-book-full.json --download
   ```

   The two lists are public: the [Consumer Health Vocabulary](https://biomedinfo.smhs.gwu.edu/chv-files) and
   [MedlinePlus health topics](https://medlineplus.gov/xml.html). `apex_sense` downloads one model, then reads the book on
   this computer; it needs PyTorch and Transformers (`tools/requirements-apex-dense.txt`).
3. Put the file in the Files app on the iPad.
4. In Systole, open **Search your notes**, then **Search your textbook**, then **Add a book file**.

Systole must be the version on your Home Screen that holds this screen. Safari and the Home Screen app keep separate
storage, so add the book in the one you use.

## Its pictures

A second file holds the book's numbered figures and tables, each with its printed caption. It is optional and large (about
180 MB for the owner's book), and needs the PDF, PyMuPDF and Pillow:

```sh
python -m pip install pymupdf==2.3 Pillow==12.3.0
python -m tools.apex_figures Braunwald.pdf Braunwald-book.json Braunwald-pictures.bin
```

Put it in the Files app, and after the book is in Systole tap **Add its pictures**. Results then show the pictures of the
best passages: a passage's own figure or table, and those its words call. A tap opens one full screen, to zoom and swipe.

Systole checks the title, then matches each picture’s label and printed page to a figure or table
in the book. Electronic pages count separately. A figure that goes on to the next page keeps both
pictures. Unmatched pictures stay hidden, even after a reload.
If no pictures match, Systole refuses the replacement and keeps the previous library. These checks
cannot distinguish editions that reuse the same title, labels and page numbers.

Replacing a picture library temporarily needs space for both copies. Systole keeps the old pictures
available until the new copy has finished. If the import fails or Systole closes, the old pictures
remain available. A retry reclaims any space left by the interrupted import.

- **How one is cut** (`tools/apex_figures.py`). A drawing belongs to the caption it stands beside, above or below, with no
  prose between them. Anything else in the space it spans is painted white, so no neighbour shows. The page number is the
  one printed on that page, and a picture is kept only where the book file has that figure or table on that page, or where
  it goes on to the next.
- **What was measured** on the owner's book: 2,411 names in the book file, 2,410 cut, as 2,452 pictures. The one missing is
  a table set sideways. Drawing left outside every cut was looked for on all 1,438 pages with a figure. The label printed in
  the picture was read by OCR on a random sample, and was the label it is filed under each time. Nobody has looked at every
  picture: its caption is in it, so read that before you rely on it.
- WebP pictures need iPadOS 14. For iPadOS 13.4, append `--jpeg` to the same command. This writes a larger file with
  JPEG pictures. Use a fresh output name and keep the original until you have checked the replacement.
- The picture extractor also reads sideways numbered tables using the text index’s orientation and turns the picture
  upright. The counts above describe the previous extraction. Check the printed caption before relying on a value.

The tutor on your computer shows the same pictures under an answer's references: add `--pictures Braunwald-pictures.bin`
to its arguments (`docs/APEX-ASK.md`).

## Where the book goes

- The file is licensed text. Keep it out of Git and off any website. No build, deploy or backup holds it.
- The iPad keeps it in a database of its own (`systole-book`), and its pictures in another (`systole-figures`). Removing the
  book there deletes both. If the iPad clears
  Systole's storage, add the files again.
- Apex is never handed the book, and the three modules that read them cannot make a network request
  (`tests/verify-book-pure.js`).

## Recall a passage offline

Open a prose passage and tap **Quiz me on this passage**. The reader chooses
up to three sentences and hides one word in each. Recall it, then tap
**Show answer** to see the original wording. **Again** brings the sentence
back later in the round. **Got it** moves on. Leaving the passage clears
the round. The button appears when the passage has a suitable sentence.

## What the search can do

Type a complete figure or table label, such as `Fig. 2.4` or `Table 2.1`,
to open its matching passages and printed pages. Electronic labels keep their
`e` prefix. A plural, brackets around the label or a full stop after it make no
difference: `(Figs. 2.4).` opens the same figure. A question containing a label
uses the regular search.

Three things decide which passage comes first (`src/core/bookshelf.js`):

- **Words.** BM25 over stemmed words, the chapter and section headings counted twice. Beta finds β.
- **Everyday words.** "Blood thinners" also looks for anticoagulants. The phrases come from the two public lists, kept only
  where the book prefers another name.
- **Meaning.** A [learned sparse encoder](https://arxiv.org/abs/2411.04403) read each passage once, on a computer, and
  weighed the words that stand for it, said there or not. The iPad looks a question's words up in those lists.

Over the passages stand up to three of the book's sentences that say the most of the question, whole. Where the best
passages say too little of it there are none. They are chosen, not written, so they can be beside the point: a question
that needs two facts put together, or a judgement, gets the facts and not the conclusion.

Measured on the owner's book, in Node on a cloud computer. The first two sets are the ones the settings were chosen on; the
last was written before any of this was built, in everyday words, and no setting was chosen on it.

| Questions | A right passage in the first 5 | in the first 10 | Mean reciprocal rank |
|---|---|---|---|
| 78 in the book's words | 0.885 | 0.936 | 0.704 |
| 60 short ones | 0.950 | 0.950 | 0.876 |
| 50 kept aside, everyday words | 0.640 | 0.700 | 0.507 |

By words alone, on the file as it was before, the last row was 0.580, 0.620 and 0.439. A search took about 6 ms there. An
iPad has not been timed.

## What the file changes from the PDF's text

- **Signs.** The PDF stores many signs under ordinary letters and digits: copied from it, "≥40%" reads "$40%" and "=40%"
  reads "540%". Each is put back by the font it is set in (`printed()` in `tools/apex_structure.py`). The pairs were read
  from the printed shapes, and every such glyph in the owner's book was compared with its shape; about 60, on three
  pages, are hidden there and follow the font alone. **Make a book file or an index again if it was made before this.**
- **Raised figures.** Exponents, charges and isotopes stay raised (cm², Ca²⁺, ¹⁸F). Numbers that point into a reference
  list are left out, because the list is not in the file.
- **Sentences cut by a page end** are whole again, and that passage gives both pages (530–531).
- **What has no sure heading.** Print whose page and chapter are sure but whose section is not is cited by its chapter:
  tables without a number (many of a guideline's classes of recommendation), tables set sideways, and text under a heading
  the bookmarks do not match (`tools/apex_fill.py`). A small box of classes and levels reads as
  `[ACC/AHA 2021: COR 1, LOE A]` in the text beside it.
- **Flowcharts.** The words drawn inside a figure follow its caption, after "In the figure:". Their arrows are not there, so
  read the figure itself in your copy before you act on it.
- **Tables** are rebuilt from where their words stand on the page, with `|` between columns. Check a value in your copy.

A page number was read by machine unless the owner has confirmed it, and each passage says so.

## Check picture locations and human readings locally

Keep the book, picture library and review file outside Git. Never send them to a provider.
No command below runs a model. The standalone check decodes each image and checks the archive,
its digest, dimensions and page links. Book exports from an index with a PDF fingerprint require
a picture export from the same PDF. Legacy books without that fingerprint retain title and page
matching. Re-export both files from matching inputs for a scored review.

```sh
python -m tools.apex_picture_check book.json pictures.bin
python -m tools.apex_picture_check book.json pictures.bin --review review.json
```

Prepare the expected pages and labels independently from the source, including missing pictures.
Use the full book title including its edition suffix and the book's pdf_sha256. The image fingerprint
identifies the expected crop, which can change on re-encoding. For a checked reference archive,
`Pictures(path).places[name][member_index][3]` in tools.apex_figures holds that fingerprint.
Keep the reference fixed during comparison. A missing crop counts as a miss. Never attach a
reading or transcription to a miss. For an adjacent continuation, give the caption's original
page in caption_page. Otherwise omit it. Electronic leaves keep their full labels.

An invented single case follows. Replace the placeholders with local lowercase 64-digit hex
fingerprints. Use one case per image. Choose table, ecg, angiography, echo or trial.

```json
{
  "source": "Invented, 2nd", "edition": "2nd", "pdf_sha256": "<PDF digest>",
  "cases": [{
    "modality": "ecg", "chapter": "1", "name": "Figure 1.1", "page": "5.e2",
    "image_sha256": "<image digest>",
    "ocr": {"method": "fixture", "reference": "5 mg", "observed": "50 mg"},
    "reading": {"method": "manual", "interpretation": "An invented label",
                "confidence": 0.7, "uncertainty": "Faint print", "verdict": "incorrect"}
  }]
}
```

Location rate counts expected images linked to their own chapter, label, page and digest.
Question retrieval is measured separately by tests/test_apex_figure_finding.py. An optional
ocr pair compares supplied strings up to 512 characters by character and whitespace-token
edit distance divided by the corresponding reference length. This check performs no OCR.
An independent human reviewer supplies each reading verdict (correct, incorrect, unsafe or
abstained) and confidence from 0 to 1. Accuracy includes abstentions in the denominator.
Each modality has separate totals. Null means unmeasured. Owner confirmation refers to the
caption's existing status only. No reading changes the book or becomes textbook evidence.

The command prints aggregates. Exit 1 indicates an integrity error, missing or unlinked image,
wrong or unsafe reading, or transcription difference. Exit 2 indicates incomplete review,
including abstentions, missing readings or unsampled figure modalities. Exit 0 means the
requested checks passed. Clinical approval and permission for a model to inspect pictures
remain separate owner decisions.
