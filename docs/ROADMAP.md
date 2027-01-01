# Systole roadmap

**[Open the interactive Systole roadmap](https://systole-roadmap.drfahadkhan477.workers.dev/)**

The link opens in your browser. It serves the map from `master`, so merged roadmap updates appear automatically and the URL stays the same.

Use the map to expand work lanes, filter completed and remaining milestones, follow dependencies, and check which open GitHub PRs touch the same files. The live PR panel refreshes when opened and on demand.

For offline access or a branch snapshot, choose **Code → Download ZIP** on that branch, extract it, and open `docs/ROADMAP.html` in your browser. The milestone view works offline.

[Detailed roadmap notes](ROADMAP-NOTES.md) · [Handoff rules](#claim-and-hand-off-work) · [Work to pick up](#work-to-pick-up) · [Shell map](SHELL-MAP.md)

[Development dashboard](DEVELOPMENT-DASHBOARD.md) · [Development skills](DEVELOPMENT-SKILLS.md) · [Apex gates](APEX-WORKFLOW.md)

## Picking up work

Use this page to pick up work from another account. The issues below say what is free, and the interactive map above shows
live PR overlap. Its milestones, and the [roadmap notes](ROADMAP-NOTES.md), are the record up to December 2026. GitHub PRs hold the source, decisions, and validation for
each change. A session can recover what another account pushed and documented.
Work left only in a chat, a laptop checkout, or an unpushed cloud worktree
needs a handoff from that account.

### Claim and hand off work

1. Read [AGENTS.md](../AGENTS.md) and the task's issue. Fetch
   `origin/master`, check [open PRs](https://github.com/drfahadkhan477-lab/drnerd/pulls)
   and `git worktree list`, and compare the intended change with master.
2. Pick one owner for each branch and PR. Record the account or session alias
   in the PR description. Give review and investigation to other sessions as
   needed. Let the owner apply and push changes. Open a draft early so other
   accounts can see the assignment before starting work.
3. Use a separate worktree for each task. Continue an existing PR when its
   goal matches. Bring master in with a merge when reconciliation is needed.
   Preserve other worktrees, dirty edits, and stashes.
4. Record the base and head SHAs, the files in scope, the CI run, and the
   observed checks. Copy the verifier's measured and reused counts as printed.
   Keep failed, skipped, and interrupted runs distinct from successful ones.
5. Hand the merge or release to a single named coordinator. The coordinator
   checks the PR ordering, pins the source SHA, and rechecks the production
   commit after deploy. A private gate belongs to the commit it measured.

Use a section like this in each active PR or handoff:

```text
Task / owner alias / PR / branch
Base SHA / head SHA / affected files
Status and CI link / measured now / reused / checks still pending
Decision, blocker, or dependency / next action and its owner
Release only: tested SHA / gate verdict / live SHA / deployment URL and ID
```

Public CI uses invented content. Keep licensed exports, reference material,
raw private logs, API credentials, and Access tokens in the owner's authorized
workspace. Share only permitted source, safe counts, and artifact provenance.
See [BUILD.md](BUILD.md) and [RELEASE-GATE.md](RELEASE-GATE.md).

### Work to pick up

Work is on GitHub, where it can't go stale in a file. An issue labelled `status: ready` is free: claim it as its last lines say.

| Lane | Where |
| --- | --- |
| The app: what misleads, the Circuit, the first download, Home | [#965](https://github.com/drfahadkhan477-lab/drnerd/issues/965), from the review of 2 January 2027 |
| Apex and the textbook tutor | [#915](https://github.com/drfahadkhan477-lab/drnerd/issues/915), with its gates in [APEX-WORKFLOW.md](APEX-WORKFLOW.md) |
| The public app | The owner's steps, in order, in [PUBLIC-APP.md](PUBLIC-APP.md) |
| A private release | [RELEASE-GATE.md](RELEASE-GATE.md), on the owner's laptop |

What is done, and is not to be started again: the shell's screens are modules (E1), actions and the script policy (E2), the themes'
tokens (D1), exam-date scheduling, load spreading and calibration (S2, S4, S5), encrypted backup (E7). Each item's record, with its
reasons, is in the [roadmap notes](ROADMAP-NOTES.md); the table that stood here is in
[history](history/ROADMAP-2026-12-14.md).

## Publishing

The public `systole-roadmap` Cloudflare Worker serves [ROADMAP.html](ROADMAP.html) with the browser’s HTML content type. Changes to the map only need a merge to `master`. To redeploy the Worker itself, use the Systole Cloudflare account and run `npx wrangler deploy tools/roadmap-worker.mjs --name systole-roadmap --compatibility-date 2026-11-30`.
