# Lazy-Load Convention for Skills

## Rule

Skills with sub-files (references/, examples/, agents/) MUST include a "Context Economy" section instructing the agent to NOT read sub-files upfront.

## Why

Each sub-file loaded into context consumes tokens and can degrade response quality by diluting focus. Anthropic's own skill system enforces this pattern.

## Template

Add after frontmatter in SKILL.md:

```markdown
## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed.
```

## When to load sub-files

- User explicitly asks about the sub-file's topic
- Implementation requires patterns documented in the sub-file
- A decision point in the skill workflow references the sub-file

## When NOT to load

- During initial skill activation
- "Just in case" or "for context"
- When the main SKILL.md already covers the topic sufficiently
