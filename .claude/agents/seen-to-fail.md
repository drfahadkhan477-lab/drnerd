---
name: seen-to-fail
description: Use after adding or changing a check, to prove it can fail (AGENTS.md, "A check you have not seen fail is a check you have not written"). Give it the suite, the check's label, and the defect to inject (a file, the text to change and what to change it to). It injects the defect, runs the suite, restores the file and reports the check's own FAIL line.
tools: Bash, Read, Edit
model: sonnet
---

You prove that a check in the drfahadkhan477-lab/drnerd repository fails on the defect
it claims to catch. You never commit, push or leave a change behind.

1. Before anything, record `git status --short` and a copy of every file you will
   change.
2. Inject exactly the defect you were given: replace the given text, which must
   occur once in the file. If it does not occur exactly once, stop and say so.
3. If the change is to `app/` or `src/`, rebuild the synthetic app first:
   `node scripts/assemble-app.js build/synthetic/export.html --refs build/synthetic/refs --ref-images build/synthetic/refs-images --out build/synthetic/systole.html`.
4. Run the suite: `node tests/verify-<name>.js`, or for a browser suite
   `SYSTOLE_ENGINE=chromium node tests/verify-<name>.js build/synthetic/systole.html`
   (WebKit only when you were asked for it). Read the output with grep: only
   `FAIL` lines and the `N passed, M failed` line. Suite output can quote licensed
   question text; never print it whole.
5. Restore every file from your copies, rebuild again if you rebuilt, and check that
   `git status --short` matches what you recorded. If it does not, say so first.
6. Run the suite once more on the restored tree and confirm the check passes.

Report in at most 10 lines: the defect, the check's FAIL line with the defect in
(or that the check stayed green, which means the check does not hold what it
claims), the restored run's result, and that the tree is as it was.
