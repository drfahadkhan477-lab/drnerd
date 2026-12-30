# Development skills

Open the trusted repository root in Codex or Claude Code with Node 24 and npm on PATH. Start a fresh session after changing the configuration. Both clients discover skills by description. Use the skill name in a request to select it explicitly.

| Skill | Try this request |
| --- | --- |
| systole-apex-review | Check whether the conflicting-notes case could pass with an unsupported citation. Stay offline. |
| systole-apex-task | Carry out this approved Apex change and hand it over for review. |
| systole-apex-audit | Review PR 906 against its acceptance criteria. Do not edit. |
| systole-apex-retrieval | Reproduce with invented passages how two near copies lose the one that says "not". |
| systole-ipad-review | Check a new CSS selector against the iPad floor and identify the fallback test. |
| systole-physiology-review | Compare one circulation finding against normal and identify the evidence for its expected range. |
| systole-design-review | Critique Home against DESIGN.md named rules. Do not redesign. |

[How Apex work is gated](APEX-WORKFLOW.md) says who uses the three Apex work skills, and when.

The skill folders live under `.agents/skills/`. Codex reads that directory. Each skill folder under `.claude/skills/` is a symlink to the same folder, so Claude Code loads the same tree. Edit `.agents/skills/`. A Windows checkout needs Git symlinks. `.claude/skills/README.md` records how to use the skills on Systole.

Three subagents in `.claude/agents/` take the repetitive parts: `ci-triage` reads a red check's log, `seen-to-fail` proves a check fails on its defect, `merge-refresh` brings master into a PR branch.

## Connections

Use `codex mcp list` in the trusted project or `/mcp` in Claude Code to check the servers. Both clients may ask for project trust or approval. The two local servers use npx and need registry access on first launch. No server is a build or CI dependency.

- Chrome DevTools uses an isolated profile with memory tools enabled, usage statistics off and CrUX lookups off. Debug only synthetic builds. Keep traces and snapshots outside the checkout.
- Browser Compat reads local compatibility data. Check the specific Safari iOS version, then verify against the project's CSS floor tests. Codex starts it through `node scripts/browser-compat-mcp.js`, the same launcher `.mcp.json` uses.
- Context7 looks up public library documentation. Request the version pinned by the project and verify any mismatch.

Send only generic API queries or independently written public research questions to remote servers. Keep study records, notes, bank text, figures, private URLs, credentials and raw logs local. Authentication belongs in the client's account store. No keys belong in either project config.
