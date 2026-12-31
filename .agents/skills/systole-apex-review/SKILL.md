---
name: systole-apex-review
description: Review Systole Apex answer grounding, permissions and provider changes using invented cases, offline scoring and citation checks. Use for Apex evaluation or a tutor regression.
---
# Review Apex

Work in drnerd. Read AGENTS.md and docs/APEX.md before choosing the affected checks. Check Git status and Node version. Preserve existing changes. Use synthetic fixtures only. Keep private exports, notes, study histories, keys, logs and screenshots out of connectors. Do not call a provider, spend money or change dependencies as part of this offline review.

1. Identify the layer under review. Separate retrieval and source IDs, turn permissions, provider completion, and answer quality. Find the exact symbol and matching tests in scripts/verify.js. For a reported failure write down what would reproduce it.
2. From the repo root run `node tests/verify-apex-eval-offline.js`. Inspect tests/fixtures/apex-grounding/cases.json for the current rubric. Check the actual case list before interpreting old reviews.
3. For a browser or provider change, check the pinned Playwright setup with `npm run doctor`. Follow “Repeatable answer evaluations” in docs/APEX.md. Use a fresh ignored build directory, preserve existing artifacts, and build only with scripts/synthetic-export.js and scripts/assemble-app.js. Run verify-apex-eval-prepare.js and verify-apex-eval-runner.js in tests/ with the synthetic HTML path. The runner test mocks the provider. A captured request or placeholder cannot establish answer quality.
4. For a supplied synthetic review, compare every material claim to the passage actually retrieved. Record case ID, rubric criterion, source ID, support or missing evidence, and verdict. Distinguish an empty library from a failed search. Look for invented outcomes, incompatible recommendations silently combined, and late exceptions lost to truncation. Check finish reason before treating a response as complete. Check revocation before a follow-up request and whether memory writes require confirmation. Do not add outside literature to the closed-note rubric. Whether a supported claim is also clinically correct is a separate verdict, and the owner's or their named clinician's to give.
5. For a code change, run affected tests first and follow AGENTS.md for wider validation. Report only safe counts and the smallest synthetic counterexample. Distinguish freshly measured, reused, skipped and failed checks. Give separate verdicts for offline tooling, transport and actual answers. If live answers are missing, report them as unmeasured.
