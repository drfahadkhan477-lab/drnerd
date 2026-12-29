# Reviews and audits, archived

Finished reviews, audits and branch snapshots, oldest first. Each is a record of the commit it names, not a maintained claim; the open review is [REVIEW-2026-12-14.md](REVIEW-2026-12-14.md), and items live in [ROADMAP-NOTES.md](ROADMAP-NOTES.md). The 28 December 2026 review of the Worker's security and of how study records are kept, with the contract the page relies on, is [REVIEW-2026-12-28-security.md](REVIEW-2026-12-28-security.md). The 26 December 2026 physiology source check is [REVIEW-2026-12-26-physiology.md](REVIEW-2026-12-26-physiology.md). The same day’s reading of the hearts Echo Studio draws is in [ECHO-RESEARCH.md](ECHO-RESEARCH.md).

## Review fixes, updated to master

*Folded in from the "Review fixes, updated to master" section in December 2026.*

The review branch was updated from `770f4cd` to `c6f12d9`. Current master
already includes fixes for recovery snapshots, nested progress records, bank
generation collisions, image CSP restrictions, splash observation, and PWA
corpus/image assumptions. Those upstream implementations and their additional
storage protections are retained.

This follow-up adds:

- Actual-calendar validation for daily keys and SRS dates, and validation of
  resume indexes and answer maps before backup import writes anything.
- Regressions for concurrent bank replacement at one timestamp and deletion
  recovery from a known complete snapshot, including clearing the final entry.
- Independent source/generator counts and question-order checks in PWA tests,
  with a compressed transfer comparison and the existing absolute shell budget.
- A forwarding-origin fixture that cuts actual network transport, independently
  checks that requests fail, and exercises the unchanged service worker in both
  engines. Cache readiness uses the existing Promise-aware `resolved()` helper;
  no missing observation or literal success is counted as a pass.

Validation after the update: 89 pure suites passed. Backup checks passed 86 in
each engine; bankstore passed 33 in Chromium and 32 in WebKit; CSP passed 24
and splash passed 14 in each. The synthetic PWA run completed with 116 passed
in Chromium, and 115 passed plus one explicitly unmeasured check in WebKit.
The fresh synthetic assembly/extraction/PWA build, staged-content guard and
whitespace checks also passed. These are selected checks, not the complete
61-suite browser registry.

Only synthetic content and public repository assets were used. Browser checks
require the repository-pinned Playwright browsers. Physical iPad/Home Screen
reopening, Firefox, licensed-export parity and live API/model access remain
outside this verification. WebKit heap measurements must be reported as
unmeasurable when the browser cannot provide them.

### Remaining restore finding completed

Restore now captures the current write ticket when its replacement is queued.
After commit it removes failure/latest entries only at or before that boundary;
tickets for newer queued writes remain. A refused replacement clears nothing.
This preserves the original ordering fix while retaining newer failed notes for
live reads, backup export and retry.

Native regressions cover both successful and refused replacement, inject a quota
failure into a newer queued note, compare the exact read/export payload, verify
old failure cleanup follows commit/rollback, and retry after removing the
refusal. All eight code findings from the review are now addressed. Device-only
acceptance items above remain unmeasured.

Validation of this final fix: the focused storage/backup pure regressions and all
89 pure suites passed. The complete Memorizer hardening suite passed 107 checks
in Chromium and 107 in WebKit, including the ten new native assertions. Staged
content and whitespace guards passed; the full browser registry and physical
iPad trials were not rerun for this bounded storage change.

### PR publication follow-up

The transport fixture now fixes its destination to the configured upstream and
refuses absolute, authority-form, backslash-host and malformed request paths.
Its regression verifies that none reaches a separate synthetic endpoint.

PWA completeness never uses the extraction manifest as its own oracle. The
normal runner passes the assembled source, synthetic URL-only runs regenerate
the independent fixture, and other URL-only runs require a source before
claiming completeness. Regressions reject a shortened bank with a matching
shortened manifest and check the runner's source wiring.

### Pending branch integration — 2026-10-13

PR #245's process lessons are already on master. PR #241, including follow-ups through ca588d8, is integrated on a
separate branch to preserve the fresh setup: its deleted Claude hook and test
stay deleted, while the licensing guard, CSP checks and supported Node versions
are retained. Node 22 is the minimum; local defaults and CI select Node 24.

The licensing guard detects renamed BMP, TIFF, AVIF/HEIC and SVG files. It reads
the complete bounded SVG text and scans doctypes without regex backtracking,
honoring quoted brackets and comments. Namespace-prefixed SVG roots, including non-ASCII XML names, are checked
against their namespace declaration. Namespace references and DTD-defaulted declarations are conservatively
refused without expanding DTD entities. These last two cases address the remaining
SVG review findings on #241. CSP source checks inspect every srcset and preload
candidate, with a regression for an external second candidate.

Focused validation on Node 24.19: licensing regressions 109 passed; CSP 26 passed
in Chromium and 26 in WebKit. The earlier measured private family records remain
historical results of their recorded commits; these selected checks do not
replace them or claim a new full private run. Physical iPad acceptance and live
model execution remain unmeasured. Old scratch branches are retained for diagnosis.

## Review of the nine Windows private-run failures, 13 December 2026

*Folded in from the "Review of the nine Windows private-run failures, 13 December 2026" section in December 2026.*

The clean Linux checkout at `43b73b19` reproduced five checks in one suite.
The laptop had local changes at `fc149238`. Its diff, original failure log
and private build were unavailable here. Only two documentation files differ
between the commits. A synthetic pass cannot establish the laptop's cause.

### Serial Chromium run

Node 24.22.3, two CPU quota, pinned Playwright, CI synthetic export and
assembler. All nine suites were measured fresh, zero reused. The runner
exited 1 with 946 passed and 5 failed out of 951 checks. Recorded counts
were preserved. WebKit received a page-launch check only.

```sh
node scripts/verify.js build/synthetic/systole.html --only chatfigs,pearl,readsize,chapters,backup,ink,homepager,figzoom,layout --jobs 1 --no-record
```

| Suite | Passed | Failed | Seconds |
| --- | ---: | ---: | ---: |
| chatfigs | 44 | 5 | 31 |
| pearl | 120 | 0 | 106 |
| readsize | 109 | 0 | 143 |
| chapters | 27 | 0 | 26 |
| backup | 161 | 0 | 142 |
| ink | 132 | 0 | 130 |
| homepager | 253 | 0 | 410 |
| figzoom | 69 | 0 | 45 |
| layout | 31 | 0 | 104 |

Fresh standalone chatfigs reruns passed 49/49 at both fc149238 (26.2 s)
and 43b73b19 (25.9 s) using the same synthetic inputs. The failure is
intermittent. The state of aiBusy at the failing assertion was not captured.

### Findings

- The five chatfigs checks concern one missing figure strip, including
  image decoding, caption, attribution and label. In tests/verify-chatfigs.js,
  ask() waits 1600 ms after fire() before pinning lastHits. In
  src/app/apexpanel.js, figsFor() suppresses figures while aiBusy is true.
  The earlier audit reported 49 passes after waiting for completion.
  Verify a bounded completion wait against a deliberately missing figure
  before adopting it. Keep a separate failure for a turn that never ends.
- In tests/verify-backup.js the two-second timer can resolve before either
  IndexedDB event. A timeout with blocked=false leaves the upgrade outcome
  unknown. Both versionchange handlers in src/core/store.js close the database.
  The laptop timing and any link to startup rendering remain unmeasured.
- Separate tutor finding (AI-TOOL-01). In app/systole.html, indexJob() and
  APEX_CONTEXT_ENV.bank use ALL_Q, while POOL filters bad items. A synthetic
  Node probe using Ranker and ApexContext.retrieved with grounding off
  included a bad item's keyed answer in the context. Filtering the item
  before indexing removed it. This measured context construction only.
  Check eligibility at retrieval and cover it with a flagged synthetic item.

For the Windows follow-up, preserve tests/last-run.log outside the checkout
before rerunning. Use the same suite selection with the private build and
add `--report-json ../systole-nine.json` for content-free counts and timings.

## Master audit: AI proxy and import boundaries

*Folded in from `validation/master-audit.md` in December 2026.*

Reviewed master at `9605a0aafeecf242fdc8a4d047c749b36041222c`.
This review concentrated on the AI proxy, archive reader, bank validation and
public synthetic-content development workflow. It is not a claim that every
application path or the production deployment has been audited.

### Fixes

- **AI output cost boundary:** `maxOutputTokens` limits each candidate, but the
  proxy forwarded requests for additional candidates. The app consumes a single
  answer. The proxy now refuses a supplied `candidateCount` unless it names a
  single candidate, and rejects duplicate keys and the protobuf snake_case alias. Omission and unrelated nested
  schema fields still work. Access authentication remains required.
- **AI request memory boundary:** the body cap was checked only after
  `request.text()` had buffered the complete request. A chunked upload without
  a trustworthy Content-Length could therefore exhaust memory before rejection.
  The worker now counts incoming bytes while decoding, cancels the unread
  remainder on overflow, and preserves the outgoing encoded-byte check. The
  regression observes cancellation before the complete oversized stream is read.
  A control forwards UTF-8 split across byte boundaries without changing it;
  deliberately disabling incremental decoding makes that control fail.
- **Bank validation:** a figure list supplied as an object or number threw
  instead of producing a refusal. Strings were interpreted as individual
  characters. Non-list figure values now produce an explicit validation problem,
  with no usable question bank returned. Missing and null optional lists retain
  their previous behavior.
- **Archive handling:** encrypted entries and entries with invalid local header
  signatures or inconsistent compression methods were accepted as files. They
  are now skipped by name, while valid neighboring entries remain readable.
  Inflated sizes must match the central directory for deflated entries as well
  as stored entries. An end-of-directory signature inside an archive comment
  must satisfy the archive's comment-length boundary before it can be used.

- **Test failure reporting:** an incidental stderr warning hid browser death
  diagnostics written to stdout. The public runner now retains that diagnostic
  context even when a warning is present, while keeping successful assertions
  from obscuring a real stderr error. A fake failing suite reproduces the loss
  and verifies the corrected output.

### Regression evidence

The new worker, bank-package and ZIP regressions were run against isolated copies
of the original source and produced their own FAIL lines. The same regressions
pass with the fixes. Both valid stored and deflated entries are exercised, and
valid single-candidate requests are forwarded byte for byte. No licensed export
or production credentials were used.

Commands for the focused checks:

```sh
node tests/verify-worker.js
node tests/verify-bankpack-pure.js
node tests/verify-zip.js
node tests/verify-testpublic-pure.js
node tests/verify-bankstore.js
SYSTOLE_ENGINE=webkit node tests/verify-bankstore.js
npm run leak-guard
npm run suites
git diff --check
```

### Validation and runtime limits

The full Chromium public run and split-PWA build passed, with every suite
measured and no passes reused. The pure suites also passed after the final
runner-reporting fix. The focused worker, bank-package, archive and runner
regressions passed, and bank-store browser integration passed in both engines.
The scheduler suite also passed in a daylight-saving timezone.

WebKit's initial full run includes an unexplained pearl-suite exit. The old
runner hid the stdout diagnostic behind the host-check warning. An isolated
rerun of the pearl suite passed every check, including all sampled themes, and
reported no page or console errors. The original exit is not counted as a pass,
and its cause cannot be reconstructed from the discarded output. All other
WebKit suites and the split-PWA check passed, with no cached passes reused. The
initial full WebKit command remains a failed run; the isolated pass is reported
separately. The reporting fix prevents the warning from hiding that context in
future runs.
Private-bank and production Cloudflare behavior are outside these checks.

This cloud host lacks system WebKit libraries and an administrative installer.
Signed Debian package metadata was used to download the missing shared libraries
for local extraction under `/workspace/browser-libs`. The browser wrapper resets
its library search path, so missing libraries were linked into its local runtime.
WebKit launched and rendered successfully after that correction. Its advisory
host check consults the system linker cache and does not see these local
libraries; `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1` is needed for this
instance. This does not skip application tests or artifact/TLS verification.

The cloud runtime restarted during earlier checks. Working-tree edits survived,
but `/tmp` logs and live processes did not. Checkpoints, test logs and a resource
monitor are kept outside the checkout under
`/workspace/scratch/drnerd-recovery`. Current-runtime resource counters do not
establish why earlier runtimes disconnected. No environment configuration was
republished, and no source changes were pushed or deployed.

## Branch and PR overlap review

*Folded in from `validation/branch-overlap-review.md` in December 2026.*

Observed 2026-11-01 04:33 PKT.

Snapshot based on fetched master `9605a0aafeecf242fdc8a4d047c749b36041222c`.
Git refs and GitHub PR metadata were checked together. This is a snapshot, not live branch ownership; fetch and compare again before future work. The bounded GitHub event feed is not a complete push audit log, so current fetched head SHAs are authoritative here.

| Branch | Head | Behind / ahead of master | Review and action |
|---|---|---|---|
| `ccr-4a586d2b-55rh9m` | `396a4654` | 15 / 0 | Ancestor of master; no unique commits to integrate. |
| `claude/bank-swap-rollback` | `dd28940c` | 256 / 1 | Old rollback commit dd28940 is not an ancestor, but its functionality already landed as da9808d with broader failure coverage. Preserve master’s implementation. |
| `claude/exciting-fermi-330ukl` | `b63984b3` | 0 / 1 | PR #328: independent removal of overridden Atlas CSS rules. Leave its CSS work separate. |
| `codex/apex-local-first` | `22ef69bc` | 2 / 5 | PR #325: distinct local study actions, explanation reuse and Gemini error handling. Reserve app/systole.html, verify-chat and verify-gemini for that work. |
| `codex/apex-quality` | `4990bbe4` | 5 / 5 | PR #322 stacked on #319. Its work was incorporated in release #323; quality docs, evaluation script and fixture match master. Reopening this old stack would overlap delivered work. |
| `codex/atlas-reference-home` | `12a9d729` | 5 / 16 | PR #318 was incorporated through release #323. Its original branch still diverges and the PR reports conflicts; retain later master fixes rather than merging this branch again. |
| `codex/master-audit-fixes` | `dc408e79` | 0 / 2 | PR #329: current audit branch; Apex worker, ZIP/bank validation and runner diagnostics. The proposed mock-clock change adds no shared files with other open PRs. |
| `codex/quiet-atlas-tablet` | `1d797e46` | 23 / 7 | Historical precursor: this head is an ancestor of codex/atlas-reference-home. Review it through the later Atlas/release history rather than as independent fresh work. |
| `codex/unified-settings` | `b8652bc7` | 20 / 9 | Historical Settings/Atlas variant. It is not patch-identical to the later Settings release; inspect any remaining differences individually rather than treating the whole branch as new work. |
| `codex/unified-settings-release` | `75ce6fc6` | 5 / 2 | PR #319 was incorporated through release #323. Settings documentation matches master; master additionally includes later regression coverage and fixes. |
| `master` | `9605a0aa` | 0 / 0 | Protected integration branch; verified remote head for this snapshot. |

### Open PRs

| PR | Base | Changed-file overlap with audit work | Disposition |
|---|---|---|---|
| [#318](https://github.com/drfahadkhan477-lab/drnerd/pull/318) | `master` | None in this snapshot | Delivered through #323; superseded draft closed during completion. |
| [#319](https://github.com/drfahadkhan477-lab/drnerd/pull/319) | `master` | None in this snapshot | Delivered through #323; superseded draft closed during completion. |
| [#322](https://github.com/drfahadkhan477-lab/drnerd/pull/322) | `codex/unified-settings-release` | None in this snapshot | Delivered through #323; superseded stacked draft closed during completion. |
| [#325](https://github.com/drfahadkhan477-lab/drnerd/pull/325) | `master` | None in this snapshot | Distinct pending feature; avoid its frontend/tool-action edits. |
| [#328](https://github.com/drfahadkhan477-lab/drnerd/pull/328) | `master` | None in this snapshot | Independent CSS cleanup; leave separate. |
| [#329](https://github.com/drfahadkhan477-lab/drnerd/pull/329) | `master` | Current audit PR | Current audit work. |

### Commit review evidence

- Release PR [#323](https://github.com/drfahadkhan477-lab/drnerd/pull/323), merged as `f6d63d0`, explicitly combines Settings `75ce6fc`, Apex quality `4990bbe`, and Atlas `12a9d72`. Original commit ancestry alone would misleadingly mark that work as unmerged because it was integrated into a release commit.
- The current master retains the exact Apex quality documentation, evaluation script and grounding fixture from the quality branch. Settings documentation and Atlas artwork also match their release inputs; later master fixes must be preserved.
- The independent rollback commit `dd28940` changes `scripts/bank-folder.js` and its build-bank regression suite. This audit deliberately leaves those paths alone.
- Our pushed commits `6be8dab` and `dc408e7` are on PR #329. Follow-up mock timing changes are confined to `src/core/mockexam.js` and `tests/verify-mockexam-pure.js`; comparison against every other fetched branch found no changes to either path in their branch diffs.

### Integration boundaries

Keep new audit fixes on PR #329. Do not cherry-pick the old Settings, Atlas or grounded-evidence stacks wholesale, duplicate the pending bank rollback fix, or change the frontend actions reserved by #325. Review old drafts for administrative closure separately; the initial audit left those records intact. Completion subsequently closed the already-delivered drafts, while retaining their branch refs.

### Continued audit finding

A delayed mock-exam tick could charge a question beyond the deadline while `finish()` clamped only the block total. The regression reproduces an inconsistent per-question report. The tick now charges only the time remaining in the block, preserving the existing untimed-clock and inactivity-gap rules. The pure suite demonstrates the original failure and the corrected totals; browser integration is checked with synthetic content in Chromium and WebKit.


### Completion of the remaining work

The unfinished feature work is integrated on `codex/finish-pending-branches`:
Apex local actions, safe explanation reuse and actionable provider errors from
#325, plus the independent CSS cleanup from #328. Master’s later key-redaction,
Settings, and grounded-context-budget fixes are preserved.

The bank rollback branch required no new implementation: `da9808d` already
provides rollback and broader failure controls on master. Its original older
commit was not reapplied. The build-bank regression suite passes on the retained
implementation. The previous interpretation of that branch as pending work was
corrected by comparing implementation and tests, rather than commit ancestry.

Historical Atlas/Settings branches contain precursor implementations and old
validation records. The paused/empty Home, expanded figures, active headings,
unified Settings and grounded-evidence behavior are present in current master;
those stacks are not being merged over newer fixes. Their branch refs remain
available as history. Superseded drafts #318, #319 and #322 were closed because
release #323 already delivered their work. PRs #325, #328 and #329 remain open
until the combined integration is accepted into master.


### Integration test correction

The final WebKit Home check exposed a measurement race in the existing ECG
regression: rhythm rotation resets the monitor clock, so subtracting its values
can report negative elapsed time even while the canvas draws. The check now
counts canvas paint calls across a forced rhythm reset. It still requires no
painting in the hidden illustration view and actual painting in the visible
view. An injected hidden-ECG defect is used as the negative control; application
motion guards are unchanged.


### Provenance UI integration

The local-action feature reused the reference strip’s visual classes. That made
an existing reference-isolation check count local buttons as stale evidence.
The rendered groups now carry distinct semantic markers for local actions and
reference sources, while keeping their shared styles. The isolation check
measures the source group, verifies that the current thread’s source pills
really are counted, and verifies that local actions remain available. Disabling
the per-thread evidence filter remains the negative control, so this does not
hide a real provenance leak.


### Long-running pearl checks and idle mode

CI identified the previously unexplained pearl failure: its layout sweeps can
last beyond the normal idle threshold, allowing the ambient overlay to intercept
an Open notes click. The suite now explicitly exercises that state, wakes Home
with a real keyboard event, and then presses the button. The screensaver timeout
and application behavior are unchanged. A broken keyboard-wake path is the
negative control; the test records that failure before cleaning up for the
remaining independent checks.

## Codex branch reconciliation

*Folded in from `validation/codex-branch-reconciliation.md` in December 2026.*

The integration branch `codex/unified-systole` starts at GitHub `master`
`0869fce8`. The inventory covers 13 live `codex/` refs before integration
and 96 GitHub PRs whose head branch matched Codex. Of those PRs, 86 were
merged, seven were closed without a GitHub merge, and three were open.
Git's diverging commit counts below measure ancestry. Squash merges can
leave the original branch ahead after its changes have landed.

### Live refs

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

### Overlap and next work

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

## Cloud recovery and validation

*Folded in from the "Cloud recovery and validation" section in December 2026.*

Recovered the explicitly approved source snapshot from commit
`6be6864ee9800c83139944912e8745e5e98f1614`. Extraction rejected absolute paths,
parent traversal, Git metadata paths, symlinks and unsupported modes before
writing files. The archive is removed from the branch tip; base assets remain.

The recovered change restores visible Home pearls and the live heart, keeps
manual pearl selections stable, adds local Apex study actions, and prevents a
stopped reply from executing tools or persisting a partial exchange. Cloud
follow-ups normalize line endings, register the cancellation regression in CI,
classify accessibility media queries, provide the Safari color fallback, and
move the ECG strip away from the center of the heart.

The cancellation regression was measured with the guard removed: it failed
because six tool actions ran. With the guard restored, both cancellation
assertions pass. Chromium Gemini checks measured 78 passing assertions.
Safari CSS floor, iPad CSS, registry and documentation-count checks pass after
repairing the handoff issues. Focused Home pager, pearl, Gemini and chat suites were measured in Chromium
and WebKit. The broader CI run then found an undersized ECG surface and a
heading probe crossing screen transitions and comparing CSS-capitalized
innerText to the underlying concept. The ECG now preserves the existing
readability threshold; the heading probe samples Home before navigating to
Progress, with a separate render precondition for each screen. It compares
semantic heading textContent to the selected concept, preserving exact equality. An injected
incorrect heading failed the heading assertion. Full CI must pass before merge. WebKit requires additional Debian libraries in
this environment; the browser bundle's library path needs those libraries too.
The repository's WebKit harness disables view transitions because its pinned
WebKit crashes on them; a pass does not validate WebKit view transitions.

All builds and screenshots use synthetic fixtures. No licensed bank is present
in this environment. Production has not been deployed: replacing the existing
site with this synthetic build would discard its licensed content. A production
release requires the owner's private build and the release checks described in
BUILD.md; preserve Access, Gemini secrets and SITE_KV.

The next CI run passed the corrected Home and heading checks but exposed the
animation-counter self-test sampling Home during its finite startup callbacks.
The counter self-test now uses an isolated document with the same RAF tracker;
all application screen-leak assertions remain unchanged. Deliberately leaving
the probe loop running fails that counter assertion; stopping it passes.
