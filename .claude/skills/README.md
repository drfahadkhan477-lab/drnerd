# Agent skills

The skill folders live in `.agents/skills/`. Codex reads that directory.
Each skill folder under `.claude/skills/` is a symlink to the same folder, so
Claude Code loads the same tree. Edit the files under `.agents/skills/`.
A Windows checkout needs Git symlinks (`git config core.symlinks true`);
without them the Claude Code paths are plain files and those skills do not load.

`systole-apex-task`, `systole-apex-audit`, `systole-apex-retrieval`,
`systole-apex-review`, `systole-ipad-review`, `systole-physiology-review` and
`systole-design-review` are written for this repository.

## Using them on Systole

- Use a synthetic build only. Never point a skill, Lighthouse, or a hosted
  scanner at the private build, `dist/`, or the deployed Pages site: a report
  or screenshot can copy the page, question text included.
- Write evidence and reports to the scratchpad, never into the repository.
- A skill's advice does not override `AGENTS.md`: hover rules stay inside
  `@media (hover:hover)`, CSS newer than the floor needs its listed fallback,
  and a finding becomes a fix only with a check seen to fail.
- `systole-design-review` reads `PRODUCT.md` and `DESIGN.md`, critiques against
  the named rules, and stops. No redesign, new palette or font unless asked.
  The theme, glass and floor suites decide what is correct.
