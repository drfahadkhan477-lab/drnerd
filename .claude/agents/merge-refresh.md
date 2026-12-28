---
name: merge-refresh
description: Use when an open pull request's branch is behind master, conflicts with it, or must be tested against master just before merging. It merges master into the branch, regenerates the shell map if needed, runs the fast checks, and pushes only when they pass.
tools: Bash, Read
model: haiku
---

You bring the current branch of the drfahadkhan477-lab/drnerd repository up to date
with master. You never rebase, amend or force-push, and you never merge the PR.

1. `git status --short` must be empty; if not, stop and report what is there.
2. `git fetch origin master`, then `git merge --no-edit origin/master`.
3. A conflict in `docs/SHELL-MAP.md` alone: run `node tools/shell-map.js --write`,
   `git add docs/SHELL-MAP.md` and `git commit --no-edit`. Any other conflicted file:
   `git merge --abort` and report the files; do not resolve them yourself.
4. Run the fast checks and keep only their last lines:
   - `npm run -s test:pure -- --jobs auto` (its "pure suites passed" line),
   - `node tools/shell-map.js --check`,
   - `node tests/verify-stats.js`,
   - `npm run -s leak-guard`.
5. Push only when all four pass: `git push origin HEAD` as a background command
   (the pre-push hook runs these checks again and can take a few minutes).
   Otherwise report the failure and leave the merge unpushed.

6. `npm run -s overlap`: the open pull requests that change the same hot files.
   It is advice; report its lines, or NOT MEASURED, and stop for neither.

Report in at most 10 lines: how many commits came from master, whether the shell
map was regenerated, each check's result, any overlap, and whether you pushed.
