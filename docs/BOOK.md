# A textbook on the iPad, searched offline

Systole can search one textbook of your own on the iPad, with no computer and no connection. It finds passages and shows
their own words, chapter, section and printed page. It does not answer questions: no AI model is involved.

## Add your book

1. Make the book file from the finished index (`docs/APEX-RECOVERY.md`), on your own computer:

   ```sh
   python -m tools.apex_book apex-index.zip Braunwald-book.json --allow-machine-corroborated
   ```

   From the kit, the same command is `python apex-api.pyz book …`. The flag includes passages whose printed page was read
   by machine; without it, an index that holds any is refused. The command never overwrites a file, and prints counts only.
2. Put the file in the Files app on the iPad.
3. In Systole, open **Search your notes**, then **Search your textbook**, then **Add a book file**.

Systole must be the version on your Home Screen that holds this screen. Safari and the Home Screen app keep separate
storage, so add the book in the one you use.

## Where the book goes

- The file is licensed text. Keep it out of Git and off any website. No build, deploy or backup holds it.
- The iPad keeps it in a database of its own (`systole-book`). Removing the book there deletes it. If the iPad clears
  Systole's storage, add the file again.
- Apex is never handed the book, and the two modules that read it cannot make a network request
  (`tests/verify-book-pure.js`).

## What the search can do

It matches words, not meaning: BM25 over stemmed words (`src/core/bookshelf.js`), the chapter and section headings
counted twice. Beta finds β. On the 78 questions the settings were chosen on, a right passage was among the first five
for 0.859 of them and the first ten for 0.923. On 60 short questions written afterwards, with a looser key, both were
0.933. Those runs were in Node on a cloud computer: 0.8 s to index the book and about 2 ms a search. An iPad has not been
timed.

## What the file changes from the PDF's text

- **Signs.** The PDF stores many signs under ordinary letters and digits: copied from it, "≥40%" reads "$40%" and "=40%"
  reads "540%". Each is put back by the font it is set in (`printed()` in `tools/apex_structure.py`). The pairs were read
  from the printed shapes, and every such glyph in the owner's book was compared with its shape; about 60, on three
  pages, are hidden there and follow the font alone. **Make a book file or an index again if it was made before this.**
- **Raised figures.** Exponents, charges and isotopes stay raised (cm², Ca²⁺, ¹⁸F). Numbers that point into a reference
  list are left out, because the list is not in the file.
- **Sentences cut by a page end** are whole again, and that passage gives both pages (530–531).
- **Tables** are rebuilt from where their words stand on the page, with `|` between columns. Check a value in your copy.

A page number was read by machine unless the owner has confirmed it, and each passage says so.
