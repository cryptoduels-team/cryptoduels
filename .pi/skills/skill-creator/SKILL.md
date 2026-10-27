---
name: skill-creator
description: >
  Creates new AI agent skills following the CryptoDuels standard.
  Trigger: When user asks to create a new skill, document patterns for AI, or add agent instructions.
trigger: "crear skill nueva, documentar patron para IA, agregar instrucciones de agente"
scope: root
auto_invoke:
  - "crear nueva skill"
  - "documentar patron repetitivo"
  - "agregar instrucciones de agente"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash, WebFetch, WebSearch
---

# Skill Creator — CryptoDuels Standard

## When to Create a Skill

Create when:
- A pattern is used repeatedly and AI needs guidance
- Project-specific conventions differ from generic best practices
- Complex workflows need step-by-step instructions

Don't create when:
- Documentation already exists (create a reference instead)
- Pattern is trivial or self-explanatory
- It's a one-off task

## Skill Structure

```
.pi/skills/{skill-name}/
├── SKILL.md              # Required — main skill file
├── assets/               # Optional — templates, schemas, examples
├── references/           # Optional — extracted docs, long examples
└── templates/            # Optional — code templates
```

## SKILL.md Template

```yaml
---
name: {skill-name}
description: >
  {One-line description}.
  Trigger: {When AI should load this skill}.
trigger: "{keywords that activate this skill}"
scope: {root|contracts|frontend|backend|shared}
auto_invoke:
  - "{action that triggers this skill}"
  - "{another action}"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# {Skill Name}

> Verificado: {YYYY-MM-DD}

## When to Use
{Bullet points}

## Critical Patterns
{The most important rules — what AI MUST know}

## Code Examples
{Minimal, focused examples with correct/incorrect pairs}

## Anti-Patterns
- **Delegar un edit a SKILL.md sin verificar bytes y tablas después** — los workers que editan con PowerShell pueden introducir BOM (EF BB BF, rompe el parseo de frontmatter YAML), duplicar texto existente en vez de fusionarlo, y producir tablas con más celdas que columnas. Tras CUALQUIER edit delegado a una skill: verificar primeros bytes (deben ser `2D 2D 2D` = `---`), validar cada tabla celda a celda, y grep de referencias cruzadas. Origen: ciclos PR #1112 (R2) y #1117 (R1).

## Commands
```bash
{Common commands}
```
```

## Naming Conventions

| Type | Pattern | Examples |
|------|---------|----------|
| Generic | `{technology}` | `typescript-expert`, `monitoring-observability` |
| CryptoDuels domain | `{component}` | `solidity-ronin`, `ws-protocol` |
| Testing | `{tech}-testing` | `solidity-testing`, `e2e-testing-patterns` |
| Meta-skill | `{action}-{target}` | `skill-creator`, `verify-skills` |

## Content Guidelines

DO:
- Start with the most critical patterns
- Use tables for decision trees
- Keep code examples minimal (correct vs incorrect)
- Include `> Verificado: YYYY-MM-DD` after frontmatter
- Keep under 500 lines (move excess to references/)

DON'T:
- Duplicate content from existing docs
- Include lengthy explanations (link to docs)
- Add troubleshooting sections (keep focused)
- Exceed 500 lines in SKILL.md

## After Creating

1. Add the skill to `.pi/skills/update-skills/groups.yaml`
2. Run `pnpm run validate:skills` — it fails on orphans and phantoms. AGENTS.md is hand-curated and lists no skills
3. Test by asking the agent about a topic the skill covers

## Checklist

- [ ] Skill doesn't already exist (check `.pi/skills/`)
- [ ] Pattern is reusable (not one-off)
- [ ] Name follows conventions
- [ ] Frontmatter complete (name, description, trigger, scope, auto_invoke)
- [ ] `> Verificado:` date present
- [ ] Under 500 lines
- [ ] Added to `groups.yaml`, and `pnpm run validate:skills` passes
