# Claude Code setup (do once, on the account where you use Claude Code)

I can't see what is installed on your account, so check each item.

1. Open the repo folder and start Claude Code. Run `/init` only if there is no `CLAUDE.md`. Ours already exists.
2. Run `/plugin` and `/mcp` to see what you have. Look for:
   - **frontend-design** skill or plugin (design quality)
   - **Playwright MCP** (lets Claude Code open the running app and take screenshots)
   - **Context7 MCP** (current library docs)
   - **GitHub MCP** or the `gh` CLI (issues, branches, PRs)
3. Install React Bits components by copying only the 3-4 you need, not the whole repo. Follow the install instructions on reactbits.dev for each component.
4. Run `gh auth login` so Claude Code can create issues and PRs.
5. Start every sprint in a **fresh session** and begin with: "Read CLAUDE.md and docs/design-brief.md, then wait for the story."

## Prompt format for every story

```
## Context
JamSphere (see CLAUDE.md). Sprint X, story SX-Y.

## User story
As a [visitor], I want [what], so that [why].

## Acceptance criteria
- [ ] Specific, testable condition
- [ ] Tests written and passing

## Constraints
- Files or areas to touch: ...
- Do not: add dependencies without asking, change the place schema, ...

## Out of scope
- ...

## Process
Propose a short plan first and wait for my approval. After coding, run the tests,
then summarise what changed and explain the key logic so I can learn it.
```
