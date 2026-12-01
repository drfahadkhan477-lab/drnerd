# Writing and changing checks

The root `AGENTS.md` applies here too. These are the rules for checks, with the
reasons the code's comments cite; each was broken at least once.

- **A check you have not seen fail is a check you have not written.** It has
  come in these disguises: `ok(label, true)`; a skipped step counted as a pass;
  a timeout in the wrong argument of `waitForFunction(fn, arg, options)`; a scan
  of a field the data does not have; a probe compared against `undefined`,
  which a probe that never ran also returns; a fixer with the same blind spot as
  the lint it fixes; a test whose input a later build step rewrites; an async
  check whose promise nothing settles, so Node exits before the tally with
  status 0. Inject the defect, watch the check's own `FAIL` line, restore.
- **Prose follows the record.** A checked number that disagrees with reality is
  correct until the next full run. A guard with a hole in it is worse than no
  guard, because the green around an unguarded sentence reads as coverage of it.
  `PENDING_RECORD` and `RETIRED_RECORD` in `scripts/verify.js` list suites added
  or deleted since the record was written.
- **Scan this repository's own source through `_source.js`**, which blanks
  comments and keeps positions and lines. The comments quote the patterns being
  hunted, so a scan that reads them reports the warning as the bug.
- **Wait with `_render.js`.** A wait is a precondition, never the proposition
  under test. `render()` swaps the DOM inside an async `startViewTransition`
  callback, a gap that has caused suite races again and again. Under reduced
  motion an entrance's delay once held WebKit on its first keyframe after the
  animation reported finished; the app's reduced-motion rule now zeroes delays,
  and `verify-polish` holds it.
- **Step days by the calendar.** A local day is not always twenty-four hours,
  and `toISOString()` is the UTC day, not the reader's. Move a date with
  `setDate` (or by arithmetic on the `YYYY-MM-DD` string) and read it back with
  `FSRS.localDateToISO`; never add a milliseconds-per-day product to a local
  moment or slice its `toISOString()`. CI runs in UTC, where this is invisible,
  so its `logic` job runs the pure suites a second time under
  `TZ=America/New_York`. A suite that handles dates has not been checked until
  it has run in a zone whose clocks change.
