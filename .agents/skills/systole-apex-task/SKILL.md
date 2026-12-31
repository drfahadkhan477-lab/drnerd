---
name: systole-apex-task
description: Carry out one approved Apex change in Systole, from checking the gate to the handoff. Use when implementing or fixing Apex code, tests or tools. Not for reviewing someone else's change.
---
# Carry out one Apex task

Read AGENTS.md, then docs/APEX-WORKFLOW.md for the gates and boundaries. You are the only writer for this task.

1. Work from one issue of the tracker, #915. Claim it as the tracker says, before writing code, and stop if another claim is earlier. No issue covers the task: say so and propose one, unless the owner asked for it directly or it repairs an unsafe fault (one that can turn advice or a dose round, with a failing case in hand and the owner's word). That goes in its own small PR.
2. Check the branch, `git status` and open PRs. Run `npm run overlap -- --files <paths>`. Stop at changes you cannot account for. Never reset, stash or overwrite them.
3. Write the acceptance criteria as a list, and beside each the check that will show it. Name the files you expect to change.
4. Look for what already does the job: docs/APEX-WORKFLOW.md, "There now", then the code. Extend it. No second memory, scheduler, retriever or evaluator.
5. Make the smallest whole change. For a bug, reproduce it in a test first. See every new check fail on its own defect and restore the file.
6. Register a new JavaScript suite in scripts/verify.js, PENDING_RECORD and .github/workflows/verify.yml, then run tests/verify-stats.js. A suite outside them runs nowhere. A Python test named test_apex*.py is found by CI's own command.
7. Run the affected suite, then the checks AGENTS.md asks for before a push. For tools/apex_*.py run `python -m unittest discover -s tests -p 'test_apex*.py'`.
8. Hand over with the block in docs/ROADMAP.md and the PR template. Mark each criterion met, not met or not measured. Keep what you ran apart from CI and from earlier reports. End with "ready for the owner's approval" or "blocked", and the reason.

Put `Closes #N` in the PR and set the issue to `status: in review`. If you stop early, release the issue and say what is done.

Then stop. Do not merge, deploy or start the next task.
