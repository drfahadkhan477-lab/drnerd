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
counted twice. On 78 questions about the owner's book, a right passage was among the first five for 0.846 of them and the
first ten for 0.910. The heading weight and length setting were chosen on those same questions, so expect a little less on
new ones; with the usual settings it was 0.795 and 0.910. Those runs were in Node on a cloud computer: 0.8 s to index
15,365 passages and about 2 ms a search. An iPad has not been timed.

A page number was read by machine unless the owner has confirmed it, and each passage says so.
