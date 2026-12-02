<!--
Claude Code reads AGENTS.md on its own only when no CLAUDE.md exists (its default
"Project instructions" setting, claude-md-or-agents-md), so this file imports it.
The import never loads AGENTS.md twice. Keep the instructions in AGENTS.md, which
other coding agents read too: one guide for every agent. This comment is
stripped before Claude reads the file, so it costs no context. Check what loaded
with /context.
-->
@AGENTS.md
