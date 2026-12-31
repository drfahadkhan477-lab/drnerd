# Systole roadmap

**[Open the interactive Systole roadmap](https://systole-roadmap.drfahadkhan477.workers.dev/)**

The link opens in your browser. It serves the map from `master`, so merged roadmap updates appear automatically and the URL stays the same.

Use the map to expand work lanes, filter completed and remaining milestones, follow dependencies, and check which open GitHub PRs touch the same files. The live PR panel refreshes when opened and on demand.

For offline access or a branch snapshot, choose **Code → Download ZIP** on that branch, extract it, and open `docs/ROADMAP.html` in your browser. The milestone view works offline.

[Detailed roadmap notes](ROADMAP-NOTES.md) · [Handoff rules](#claim-and-hand-off-work) · [Work to pick up](#work-to-pick-up) · [Shell map](SHELL-MAP.md)

[Development dashboard](DEVELOPMENT-DASHBOARD.md) · [Development skills](DEVELOPMENT-SKILLS.md) · [Apex gates](APEX-WORKFLOW.md)

## Picking up work

Use this page to pick up work from another account. The interactive map above shows progress and live PR overlap. The [roadmap notes](ROADMAP-NOTES.md) define individual items. GitHub PRs hold the source, decisions, and validation for
each change. A session can recover what another account pushed and documented.
Work left only in a chat, a laptop checkout, or an unpushed cloud worktree
needs a handoff from that account.

### Claim and hand off work

1. Read [AGENTS.md](../AGENTS.md) and the roadmap item for the task. Fetch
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

Snapshot taken on 14 December 2026 from `master` at `5f74322a`, with no open
PRs. The status table in [REVIEW-2026-12-14.md](REVIEW-2026-12-14.md) has
the item-by-item state. Refresh both before using this table to make a merge or release decision.
The models below are recommendations for Codex.

| Work | Where to continue | Model and effort |
| --- | --- | --- |
| A3 grounded Apex evaluation | The synthetic runner and offline scoring are merged through [#399](https://github.com/drfahadkhan477-lab/drnerd/pull/399). Offline work is open now, as gate 1 of the [Apex gates](APEX-WORKFLOW.md). Live samples are not: they wait for the owner's key and request limit, and then follow the [evaluation guide](APEX.md). | GPT-6.2 Sol High for the runner and checks. GPT-6.2 Astra Extra high for rubric or evidence judgments. |
| A2 Gemini cache measurement | Prompt ordering and cached-token reporting are merged through [#410](https://github.com/drfahadkhan477-lab/drnerd/pull/410) and [#400](https://github.com/drfahadkhan477-lab/drnerd/pull/400). Run the report on saved reviews that include the provider's cached-token counts. Savings are unmeasured in the sample documented in the roadmap. | GPT-6.2 Sol Medium for the CLI. GPT-6.2 Sol High for measurement design. |
| A1 provider seam, then A4–A6 | A1 remains separate from measurement. Use the F9 decision in the [roadmap](ROADMAP-NOTES.md) for provider and data-use context. Reassess citation and retrieval work after the A3 results. A6 is built (`scripts/notes-batch.js`): the owner runs it with their key on their notes, then reviews the audit and signs the drafts. | GPT-6.2 Astra High for adapters, grounding, and retrieval. |
| Home, Pearl, and D5 | The live heart stays on Home. [#460](https://github.com/drfahadkhan477-lab/drnerd/pull/460) settled D5's rule that controls clear text at rest. The design plan's hero, physiology, placement, palette and heart-texture items are done (DESIGN-PLAN.md); H4's live 3D shipped off by default. E5 still needs physical iPad battery readings: they set the frame budget and H4's default, and B5 still needs its iPad session. | GPT-6.1 Terra High for visual checks. GPT-6.2 Sol Medium for E5 measurements. |
| UI revamp and D6 themes | Claude's Study Tools bento, header capsule, Apex orb, and glass checks are in master through [#440](https://github.com/drfahadkhan477-lab/drnerd/pull/440), [#449](https://github.com/drfahadkhan477-lab/drnerd/pull/449), and [#455](https://github.com/drfahadkhan477-lab/drnerd/pull/455). [#459](https://github.com/drfahadkhan477-lab/drnerd/pull/459) kept Auto, Daylight, Midnight, and Contrast; D6 has since grown to the theme set in DESIGN-PLAN D2–D4. The [UI revamp plan](UI-REVAMP.md) tracks the remaining device and release checks. | GPT-6.1 Terra High for device and visual checks. |
| Apex interaction | Answer-limit handling and scroll preservation are merged through [#333](https://github.com/drfahadkhan477-lab/drnerd/pull/333) and [#465](https://github.com/drfahadkhan477-lab/drnerd/pull/465). Site quotas, their reset time and the connection messages followed in [#707](https://github.com/drfahadkhan477-lab/drnerd/pull/707), [#708](https://github.com/drfahadkhan477-lab/drnerd/pull/708), [#709](https://github.com/drfahadkhan477-lab/drnerd/pull/709) and [#714](https://github.com/drfahadkhan477-lab/drnerd/pull/714). F8's shared limits wait on the owner binding `APEX_DB` and setting `APEX_OWNER_EMAIL`. Reproduce any new interaction regression on current master before choosing its scope. | GPT-6.2 Sol High. |
| Study engine | S2 exam-date scheduling shipped and its mathematical review merged in [#441](https://github.com/drfahadkhan477-lab/drnerd/pull/441). S4 load spreading, S5 calibration, S6 interleaving, and S7 readiness intervals are in master. S7 still needs owner-supplied blueprint weights. Its intervals count first tries only since S12 (in the notes), so a table can be entered when there is one. | GPT-6.2 Astra High for scheduling or readiness math. |
| S9 study activity | The local report, encrypted-input support, and completed-session counts are merged. [#483](https://github.com/drfahadkhan477-lab/drnerd/pull/483) owns daily due-queue snapshots. After that change is available to the owner, use two complete weeks of activity to choose the next study improvement. | GPT-6.2 Sol Medium for report review. |
| S8 circulation | Model values and lesion validation complete for the teaching presets. The deep-breath runs test constriction against a matched control and isolate the contributions of venous return, lung inflation and the rigid sac. Home and Labs use a breath-held beat. See S8 in the roadmap notes. | Keep validation with any future model change. |
| Architecture | E1 is done: every screen draws from a module in `src/app/`. E2 shipped delegated actions and a hashed split-build script policy. Use the generated [shell map](SHELL-MAP.md) to see the wiring a new extraction would touch. | GPT-6.2 Sol Low for lookup. |
| E3, E4, and browser reliability | [#404](https://github.com/drfahadkhan477-lab/drnerd/pull/404) consolidated the browser-shard workflow. [#470](https://github.com/drfahadkhan477-lab/drnerd/pull/470) replayed held-out Chromium timings and kept the current weights. Measure a new regression before changing the weights. | GPT-6.2 Sol Medium for CI log review. GPT-6.2 Sol High for workflow changes or flake diagnosis. |
| E7 encrypted backup | Export and restore are merged through [#411](https://github.com/drfahadkhan477-lab/drnerd/pull/411). [#702](https://github.com/drfahadkhan477-lab/drnerd/pull/702) added a restore confirmation and detects an interrupted restore. Compatibility and passphrase changes are documented under E7 in the [roadmap](ROADMAP-NOTES.md). | GPT-6.2 Sol High for implementation. GPT-6.2 Astra Extra high for cryptography review. |
| D1 theme tokens | [#466](https://github.com/drfahadkhan477-lab/drnerd/pull/466) added the hex-literal lint and moved the rating colors into tokens. [#528](https://github.com/drfahadkhan477-lab/drnerd/pull/528) settled the inner-screen direction (Home's floating top bar and page heading everywhere), and the page's own tokens are now declared only in `app/css/tokens.css`, held by `tests/verify-cssvars-pure.js`. D1 is done; new colours and page-level properties go in that sheet. | GPT-6.2 Sol Medium for token work. GPT-6.1 Terra High for visual comparisons. |
| Public app | The public build, bank import, public host code and Android scaffold are merged (steps 1 to 5 under "What is left, in order" in [PUBLIC-APP.md](PUBLIC-APP.md)). The legal contact is set. Public shell size is report-only by owner choice. Remaining steps include a separate Pages project with no Access or secrets, the Android package id and signing key, and the Play listing. | Owner steps first. |
| Private release (R1) and suite record | Deferred at the owner's request. [#374](https://github.com/drfahadkhan477-lab/drnerd/pull/374), an earlier candidate's record, was closed as stale. To release, choose a master SHA, run the [private release gate](RELEASE-GATE.md), and verify the deployed SHA in Cloudflare. | GPT-6.2 Sol High to run the gate. GPT-6.2 Astra Extra high for unexplained failures or certification review. |

The release coordinator can assign parallel reviews of Apex and physiology.
Keep one owner for the shared workflow files and one for production deployment.

## Publishing

The public `systole-roadmap` Cloudflare Worker serves [ROADMAP.html](ROADMAP.html) with the browser’s HTML content type. Changes to the map only need a merge to `master`. To redeploy the Worker itself, use the Systole Cloudflare account and run `npx wrangler deploy tools/roadmap-worker.mjs --name systole-roadmap --compatibility-date 2026-11-30`.
