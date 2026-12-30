---
name: systole-apex-audit
description: Independently review an Apex pull request or diff in Systole against its acceptance criteria, without editing. Use for a second-agent review or before the owner accepts a gate. For answer quality use systole-apex-review.
---
# Audit one Apex change

Read AGENTS.md and docs/APEX-WORKFLOW.md. You read and run checks. You do not edit, push, comment, resolve threads or merge unless the owner asks. If you wrote the change, say so: this is then not the independent review.

1. Record the base and head commits. Read the acceptance criteria and the whole diff before the writer's summary.
2. For each criterion find the code and the check that shows it. A criterion with no check is not met, whatever the summary says.
3. Check that the tests run. Each new suite is in scripts/verify.js and .github/workflows/verify.yml, and a run shows its line: `npm run test:pure` for a suite that needs no browser, the CI job that names it for one that does. Python tests run in `verify-apex-local.yml`, not in either. A green CI says nothing of a suite it does not start.
4. Look for checks that cannot fail: a constant condition, an empty list, an expected value read back from the code. For the ones that matter, put the defect in on a scratch copy and read the FAIL line.
5. Follow the data. Does anything new reach a request, a log, storage or a build? Is `ApexSharing` still asked at the moment of sending, and again after each wait? Could a passage, the bank, a key or a learner's record be in it?
6. Try the edges: nothing, null, too much, the wrong type, the reverse order, an old saved record, a provider changed half-way.
7. Compare what changed with what was asked, and the documentation with the code. Name anything outside the scope.

Report findings first, worst first. Each has the file and line, how to reproduce it, what it does to the user, and the smallest fix.

- **P1**: wrong, unsafe or leaking; blocks acceptance.
- **P2**: a real fault or a missing check; fixed before acceptance unless the owner accepts it.
- **P3**: worth doing, does not block.

Say which are confirmed by running something and which by reading. List what you did not check. End with one line: approve, approve with notes, or request changes. No findings is a valid result. A verdict is advice to the owner and authorizes nothing.
