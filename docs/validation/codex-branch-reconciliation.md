# Codex branch reconciliation

The integration branch `codex/unified-systole` starts at GitHub `master`
`0869fce8`. The inventory covers 13 live `codex/` refs before integration
and 96 GitHub PRs whose head branch matched Codex. Of those PRs, 86 were
merged, seven were closed without a GitHub merge, and three were open.
Git's diverging commit counts below measure ancestry. Squash merges can
leave the original branch ahead after its changes have landed.

## Live refs

| Branch under `codex/` | Head | Behind / ahead | Work and disposition |
| --- | --- | --- | --- |
| `apex-local-first` | `22ef69bc` | 591 / 5 | Local study actions, Explain-only answers, cache reuse and Gemini error guidance. The closed [#325](https://github.com/drfahadkhan477-lab/drnerd/pull/325) was incorporated through [#330](https://github.com/drfahadkhan477-lab/drnerd/pull/330), and later Apex changes build on it. |
| `apex-pagedown-fixture` | `0183f88b` | 88 / 0 | Waits for the reading fixture to settle before Page Down. The exact tip is reachable from master even though [#472](https://github.com/drfahadkhan477-lab/drnerd/pull/472) closed without a merge. |
| `apex-quality` | `4990bbe4` | 594 / 5 | Grounded evidence, source qualifications, retrieval ranking and offline evaluation preparation. The work from [#322](https://github.com/drfahadkhan477-lab/drnerd/pull/322) landed through [#323](https://github.com/drfahadkhan477-lab/drnerd/pull/323). Current Apex evaluation includes the subsequent A1–A3 work through [#509](https://github.com/drfahadkhan477-lab/drnerd/pull/509). |
| `atlas-reference-home` | `12a9d729` | 594 / 16 | Reference-led Home, portrait layout, Study Tools animation and CSS compaction. [#323](https://github.com/drfahadkhan477-lab/drnerd/pull/323) incorporated [#318](https://github.com/drfahadkhan477-lab/drnerd/pull/318). Current master contains the icon animations and CSS compactor. Later Home and contrast changes supersede the branch's layout and validation checkpoint. |
| `ci-targeted-canary` | `da9be1d9` | 232 / 1 | [#429](https://github.com/drfahadkhan477-lab/drnerd/pull/429) exercised CI with a one-line fixture comment. The fixture still removes its temporary note, and the harmless clarification was cherry-picked. Current CI routing comes from the later landed work. |
| `finish-d1-design-tokens` | `689f1d35` | 0 / 3 | Shared tokens, chapter colors, fixture updates and D1 completion in the map. Integrated the full head of [#513](https://github.com/drfahadkhan477-lab/drnerd/pull/513). |
| `interactive-roadmap` | `2bbb70c0` | 1 / 1 | The interactive map is already in master through [#511](https://github.com/drfahadkhan477-lab/drnerd/pull/511). Integrated the ZIP-download guidance from [#512](https://github.com/drfahadkhan477-lab/drnerd/pull/512). |
| `master-audit-fixes` | `b4916e3e` | 589 / 3 | Defensive Apex request handling, import validation and mock-exam timing. [#330](https://github.com/drfahadkhan477-lab/drnerd/pull/330) consolidated the changes from [#329](https://github.com/drfahadkhan477-lab/drnerd/pull/329). |
| `private-validation-record` | `587ef479` | 454 / 1 | [#374](https://github.com/drfahadkhan477-lab/drnerd/pull/374) records an earlier private Chromium run at `64ceb00` and carried forward a split count. Preserve it as historical evidence. Publishing those counts over today's registry would misstate what was measured. |
| `quiet-atlas-tablet` | `1d797e46` | 612 / 7 | Tablet layout, reading room, motion controls and keyboard caption scrolling. The work was carried by `atlas-reference-home` and the Atlas integrations [#308](https://github.com/drfahadkhan477-lab/drnerd/pull/308), [#309](https://github.com/drfahadkhan477-lab/drnerd/pull/309), [#310](https://github.com/drfahadkhan477-lab/drnerd/pull/310) and [#323](https://github.com/drfahadkhan477-lab/drnerd/pull/323). |
| `systole-cloud-completion` | `a4daae67` | 588 / 5 | Cloud handoff, Home and Apex fixes, and test stabilization. Its entire tip tree matches the squash commit `1cb86aaf` from [#331](https://github.com/drfahadkhan477-lab/drnerd/pull/331). |
| `unified-settings` | `b8652bc7` | 609 / 9 | Earlier reading, appearance and Apex Settings prototype on top of Quiet Atlas. Superseded by the reconciled Settings branch and its release. |
| `unified-settings-release` | `75ce6fc6` | 594 / 2 | Settings reconciled with Display and Sessions. [#323](https://github.com/drfahadkhan477-lab/drnerd/pull/323) incorporated [#319](https://github.com/drfahadkhan477-lab/drnerd/pull/319); later settings and appearance revisions are already in master. |

The remaining historical closed-without-merge cases are covered above.
Merged historical PRs contribute through the master baseline. The
generated-looking `ccr-4a586d2b-55rh9m` ref was checked separately. Its
tip `396a4654` is already an ancestor of master.

## Overlap and next work

1. **Choose a single merge route.** Review the unified PR against master.
   It carries both #512 and #513. After it lands, close any redundant
   standalone PR that GitHub leaves open.
2. **Coordinate #510 before merging.** Its Note Search extraction is a
   Claude branch. It overlaps D1 in `app/systole.html`,
   `docs/ROADMAP-NOTES.md` and the generated `docs/SHELL-MAP.md`.
   Keep its Note Search changes together, reconcile with the selected
   integration order, then regenerate the shell map once from the result.
3. **Verify the release on one SHA.** When the owner resumes private release
   work, supersede #374 with a fresh gate result for the chosen merged SHA.
   Confirm the production deployment SHA, Access and the Apex bindings
   through an authenticated Cloudflare read before calling it released.
4. **Use the next evidence to choose work.** Run the approved synthetic
   Apex live evaluation and record claim-level results plus cache counters.
   Take iPad frame and battery measurements before setting a frame budget.
