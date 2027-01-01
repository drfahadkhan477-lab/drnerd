# Lessons

Read this at the start of a session: it is short so that it can be. `AGENTS.md` has the rules; these are the mistakes made again
after the rule was written. After a correction from the owner or a reviewer, add one line here, and take one out when there are more
than twenty. The story goes in the commit. The whole record is in `docs/history/LESSONS.md`, to search and not to read.

## A check that proves nothing

1. **See it fail for its own reason.** Inject the defect, keep the code valid, and read which `FAIL` line appears. A stack, a
   timeout or "no page error" is another check noticing, and yours is blind.
2. **Start where the reader starts.** Call what the tap calls, not the function below it, and set a state up with the app's own
   function, never by the class or field it leaves behind.
3. **Measure what is seen, with something the defect can't move.** The drawn box and not the source's width; the pixel and not the
   attribute; a list written in the test and not the builder's own constant.
4. **Make the fixture able to break the bound.** For at most, at least or a ratio, show that the quantity isn't trivially zero, and
   give every member of a set its own case.
5. **Hold a negative with a positive.** "Nothing was sent" and "there is no panel" pass on a blank page.

## A wait that lies

6. **A wait is a precondition, never the claim.** If arriving is the claim, ask `reached()` and `ok()` it. If the check reads the
   page, wait for a redraw made after the state, and for the element the new screen owns.
7. **A failure seen only in CI has a cause there.** Print what was read and the frame count, reproduce it (`TZ`, one CPU, WebKit), and
   don't call a fix proven by a run that never failed. Never raise a timeout for it.
8. **Before a click or a stroke, look at what lies on top.** `elementFromPoint` at the target, across it, after the animations that
   are its own. Something on the page always pulses, so never wait for all of them.

## A fix that moves the fault

9. **Fix the hazard, not the caller that showed it.** Search for every caller and every suite that reads the same function, the same
   store or the same colour before the push.
10. **Say what the reader is left holding.** Before a fix refuses an action or aborts a write, ask what remains. Prefer to do it and
    say that it doesn't count.
11. **A width with a breakpoint has two sides.** Measure one in each band, and every theme before scoping a colour to some.
12. **Ask what a fact adds to what the model already holds.** A harmless line can give away the key beside another.

## Work beside others

13. **Look at the open PRs and the issue's comments before the first edit, and again before the push.** Three sessions once fixed one
    report, and an afternoon went on a file that an open PR was deleting.
14. **A clean merge can still be wrong.** Run `verify-stats`, the shell map's check and the pure suites after every merge.
15. **Say what ran.** Which suites, on which commit, measured or reused, and which did not. A number in a commit comes from that
    commit's own tree, and a one-suite run ends in the same "all green" as a full one.
16. **Give the owner one command to a block, with its branch.** `git switch master` before `git pull`, and the commit line to expect.
17. **A test writes only under its own temporary folder,** and a git command for a throwaway repository drops `GIT_DIR`
    (`scripts/gitenv.js`).
