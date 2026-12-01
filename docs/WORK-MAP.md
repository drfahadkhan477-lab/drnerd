# Systole work map

Use this guide to pick up work from another account. The [roadmap](ROADMAP.md) shows progress and live PR overlap. The [roadmap notes](ROADMAP-NOTES.md) define individual items. GitHub PRs hold the source, decisions, and validation for
each change. A session can recover what another account pushed and documented.
Work left only in a chat, a laptop checkout, or an unpushed cloud worktree
needs a handoff from that account.

## Claim and hand off work

1. Read [AGENTS.md](../AGENTS.md) and the roadmap for the task. Fetch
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

## Work to pick up

Snapshot taken on 28 November 2026 from `master` at `0da25ef` and the open
PRs. Refresh both before using this table to make a merge or release decision.
The models below are recommendations for Codex.

| Work | Where to continue | Model and effort |
| --- | --- | --- |
| A3 grounded Apex evaluation | The synthetic runner and offline scoring are merged through [#399](https://github.com/drfahadkhan477-lab/drnerd/pull/399). Use the [evaluation guide](APEX-QUALITY.md) to collect and grade bounded live samples with the approved provider budget. | GPT-6.2 Sol High for the runner and checks. GPT-6.2 Astra Extra high for rubric or evidence judgments. |
| A2 Gemini cache measurement | Prompt ordering and cached-token reporting are merged through [#410](https://github.com/drfahadkhan477-lab/drnerd/pull/410) and [#400](https://github.com/drfahadkhan477-lab/drnerd/pull/400). Run the report on saved reviews that include the provider's cached-token counts. Savings are unmeasured in the sample documented in the roadmap. | GPT-6.2 Sol Medium for the CLI. GPT-6.2 Sol High for measurement design. |
| A1 provider seam, then A4–A6 | A1 remains separate from measurement. Use the F9 decision in the [roadmap](ROADMAP-NOTES.md) for provider and data-use context. Reassess citation and retrieval work after the A3 results. A6 is built (`scripts/notes-batch.js`): the owner runs it with their key on their notes, then reviews the audit and signs the drafts. | GPT-6.2 Astra High for adapters, grounding, and retrieval. |
| Home, Pearl, and D5 | The live heart stays on Home. [#460](https://github.com/drfahadkhan477-lab/drnerd/pull/460) settled D5's rule that controls clear text at rest. E5 still needs physical iPad battery readings before setting a frame budget. | GPT-6.1 Terra High for visual checks. GPT-6.2 Sol Medium for E5 measurements. |
| UI revamp and D6 themes | Claude's Study Tools bento, header capsule, Apex orb, and glass checks are in master through [#440](https://github.com/drfahadkhan477-lab/drnerd/pull/440), [#449](https://github.com/drfahadkhan477-lab/drnerd/pull/449), and [#455](https://github.com/drfahadkhan477-lab/drnerd/pull/455). [#459](https://github.com/drfahadkhan477-lab/drnerd/pull/459) kept Auto, Daylight, Midnight, and Contrast. The [UI revamp plan](UI-REVAMP.md) tracks the remaining device and release checks. | GPT-6.1 Terra High for device and visual checks. |
| Apex interaction | Answer-limit handling and scroll preservation are merged through [#333](https://github.com/drfahadkhan477-lab/drnerd/pull/333) and [#465](https://github.com/drfahadkhan477-lab/drnerd/pull/465). Reproduce any new interaction regression on current master before choosing its scope. | GPT-6.2 Sol High. |
| Study engine | S2 exam-date scheduling shipped and its mathematical review merged in [#441](https://github.com/drfahadkhan477-lab/drnerd/pull/441). S4 load spreading, S5 calibration, S6 interleaving, and S7 readiness intervals are in master. S7 still needs owner-supplied blueprint weights. | GPT-6.2 Astra High for scheduling or readiness math. |
| S9 study activity | The local report, encrypted-input support, and completed-session counts are merged. [#483](https://github.com/drfahadkhan477-lab/drnerd/pull/483) owns daily due-queue snapshots. After that change is available to the owner, use two complete weeks of activity to choose the next study improvement. | GPT-6.2 Sol Medium for report review. |
| S8 circulation | The shared engine drives the main lesion and normal-cycle views. The normal EDPVR is now the textbook's, and a septum was tried for constriction and not adopted (see S8 in the roadmap notes). Remaining modeling work is right-heart filling from outside the pericardium on inspiration, for constriction's breathing signs. Keep validation with the modeling change. | GPT-6.2 Astra Extra high for model and validation. |
| Architecture | E1 extracted several screen modules, and E2 shipped delegated actions and a hashed split-build script policy. Use the generated [shell map](SHELL-MAP.md) to see the wiring a new extraction would touch. | GPT-6.2 Sol Low for lookup. |
| E3, E4, and browser reliability | [#404](https://github.com/drfahadkhan477-lab/drnerd/pull/404) consolidated the browser-shard workflow. [#470](https://github.com/drfahadkhan477-lab/drnerd/pull/470) replayed held-out Chromium timings and kept the current weights. Measure a new regression before changing the weights. | GPT-6.2 Sol Medium for CI log review. GPT-6.2 Sol High for workflow changes or flake diagnosis. |
| E7 encrypted backup | Export and restore are merged through [#411](https://github.com/drfahadkhan477-lab/drnerd/pull/411). Compatibility and passphrase changes are documented under E7 in the [roadmap](ROADMAP-NOTES.md). | GPT-6.2 Sol High for implementation. GPT-6.2 Astra Extra high for cryptography review. |
| D1 theme tokens | [#466](https://github.com/drfahadkhan477-lab/drnerd/pull/466) added the hex-literal lint and moved the rating colors into tokens. [#528](https://github.com/drfahadkhan477-lab/drnerd/pull/528) settled the inner-screen direction (Home's floating top bar and page heading everywhere), and the page's own tokens are now declared only in `app/css/tokens.css`, held by `tests/verify-cssvars-pure.js`. D1 is done; new colours and page-level properties go in that sheet. | GPT-6.2 Sol Medium for token work. GPT-6.1 Terra High for visual comparisons. |
| Private release and suite record | Deferred at the owner's request. [#374](https://github.com/drfahadkhan477-lab/drnerd/pull/374) records an earlier candidate. When work resumes, choose a master SHA, run the [private release gate](RELEASE-GATE.md), and verify the deployed SHA in Cloudflare. | GPT-6.2 Sol High to run the gate. GPT-6.2 Astra Extra high for unexplained failures or certification review. |

The release coordinator can assign parallel reviews of Apex and physiology.
Keep one owner for the shared workflow files and one for production deployment.
