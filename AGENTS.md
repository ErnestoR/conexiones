# Agents

Read [CLAUDE.md](./CLAUDE.md): it is the one instruction file of this repo, for every agent, and a map to the rest.

The rules for each part of the code are in [`.claude/rules/`](./.claude/rules/). Claude Code loads them by itself. Any other agent opens the ones that CLAUDE.md names for the files it is about to change; `paths`, at the top of each, says which files those are. The skill in `.claude/skills/verify-conexiones/SKILL.md` is plain Markdown too: read it before you test the site in a browser.
