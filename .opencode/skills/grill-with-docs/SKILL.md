---
name: grill-with-docs
description: >-
  Relentless interview to sharpen a plan or design, building a stateful domain model
  (CONTEXT.md glossary + ADRs) as you go. Use when specs aren't clear, before starting
  a new feature, or when you need to align with the agent on what to build.
trigger: "cuando las specs no esten claras, antes de empezar un feature nuevo, o necesites alinear con el agente que construir"
scope: root
auto_invoke:
  - "specs no claras"
  - "antes de empezar feature"
  - "alinear con el agente"
  - "grill with docs"
  - "interrogar plan"
  - "domain model"
allowed-tools: Read, Edit, Write, Glob, Grep
---

> Source: Matt Pocock's `mattpocock/skills` repo (165k stars, MIT license).
> Original: `skills/engineering/grill-with-docs/SKILL.md` — a thin wrapper over
> `/grilling` + `/domain-modeling`. This skill inlines both for self-containment.
> Verified: 2026-07-11.

# Grill With Docs — Stateful Interrogation + Domain Model

A relentless interview that sharpens a plan or design before building it. Unlike
`grill-me` (stateless), grill-with-docs is **stateful**: it builds and maintains a
thin layer of local documents that capture the project's domain model.

## Stateful vs Stateless

| Aspect | grill-me | grill-with-docs |
|--------|----------|-----------------|
| State | Stateless — each session starts from zero | Stateful — improves the more you use it |
| Documents | Creates nothing | Creates and maintains CONTEXT.md + ADRs |
| Domain model | No | Yes — sharpens terminology inline |
| Accumulated value | Zero — lost on session close | Compounding — each session enriches the model |
| Use case | Quick alignment, one-off decisions | New feature, architecture, unclear specs |

> Matt Pocock: "/grill-me is stateless. /grill-with-docs is stateful, and improves
> the more you use it (by saving a thin layer of local documents)."

## The Grilling Loop

The engine is a relentless interview. Rules:

### 1. One question at a time

NEVER ask multiple questions at once. It's bewildering. Ask one, wait for the
answer, then ask the next.

### 2. Walk the decision tree

Traverse each branch of the design tree, resolving dependencies one by one. Some
decisions block others — resolve the ones that unblock the most first.

### 3. Recommended answer per question

For each question, provide your **recommended answer**. The user can accept, reject,
or adjust. Don't make them guess — give your best guess based on the codebase.

### 4. Facts vs Decisions

- **Facts** → look them up in the codebase. Don't ask the user what you can find by
  reading the code.
- **Decisions** → belong to the user. Put each one to them and wait for their answer.

### 5. Do not enact the plan

Do NOT start implementing until the user confirms you've reached a **shared
understanding**. Grilling is for alignment, not for building.

## Domain Modeling (The Stateful Layer)

This is the difference from grill-me. During the interrogation, you build and sharpen
the project's domain model in real time.

### File structure

```
/
├── CONTEXT.md          ← glossary (ubiquitous language)
├── docs/
│   └── adr/
│       ├── 0001-slug.md
│       └── 0002-slug.md
└── src/
```

If the repo has multiple bounded contexts, a `CONTEXT-MAP.md` at the root lists them
(see `references/context-format.md`).

Create files **lazily** — only when there's something to write. If no CONTEXT.md
exists, create it when the first term is resolved. If no `docs/adr/` exists, create
it when the first ADR is needed.

### During the session

**Challenge against the glossary**: when the user uses a term that conflicts with
existing CONTEXT.md, call it out immediately. "Your glossary defines 'cancellation'
as X, but you seem to mean Y — which is it?"

**Sharpen fuzzy language**: when the user uses vague or overloaded terms, propose a
precise canonical term. "You're saying 'account' — do you mean the Customer or the
User? Those are different things."

**Discuss concrete scenarios**: when domain relationships are discussed, stress-test
them with specific scenarios. Invent edge cases that force the user to be precise
about boundaries between concepts.

**Cross-reference with code**: when the user states how something works, check whether
the code agrees. If you find a contradiction, surface it: "Your code cancels entire
Orders, but you just said partial cancellation is possible — which is right?"

**Update CONTEXT.md inline**: when a term is resolved, update CONTEXT.md right there.
Don't batch these up — capture them as they happen. Format in
`references/context-format.md`.

CONTEXT.md must be **completely devoid of implementation details**. It is a glossary
and nothing else. Not a spec, not a scratch pad, not a repository for implementation
decisions.

### ADRs — offer sparingly

Only offer to create an ADR when ALL THREE are true:

1. **Hard to reverse** — the cost of changing your mind later is meaningful
2. **Surprising without context** — a future reader will wonder "why did they do it
   this way?"
3. **Real trade-off** — there were genuine alternatives and you picked one for specific
   reasons

If any of the three is missing, skip the ADR. Format in `references/adr-format.md`.

## Workflow: Grill → Specs → Plan

The intended workflow for a new feature or app:

```
1. /grill-with-docs     → define needs (interrogation + domain model)
2. SDD spec / plan mode → create specs from the grill output
3. /sdd-apply           → implement
```

### What the grill produces for the spec

After a grilling session, you have:
- **Resolved decisions** — every branch of the decision tree decided
- **Updated CONTEXT.md** — sharpened terms, ubiquitous language
- **ADRs** — hard-to-reverse architectural decisions documented
- **Identified edge cases** — stress-tested scenarios

These are the direct inputs for the spec. The spec doesn't start from scratch — it
starts with the domain model already sharpened.

### Integration with SDD

If using SDD (Spec-Driven Development), the grill output maps to SDD phases:
- Grilling → feeds `/sdd-explore` and `/sdd-propose` (the "what" and "why")
- CONTEXT.md → feeds the spec's domain language section
- ADRs → feed the design phase (`/sdd-design`)
- Resolved decisions → feed task breakdown (`/sdd-tasks`)

## Anti-Patterns

| Pattern | Why it fails | Correct |
|---------|-------------|---------|
| Multiple questions at once | Bewildering — user doesn't know which to answer | One at a time, wait for feedback |
| Asking what you can read from code | Wastes user's time, introduces noise | Read the code, ask only decisions |
| Implementing during the grill | Breaks the purpose — grill is for alignment | Wait for shared understanding confirmed |
| CONTEXT.md with implementation details | Turns the glossary into a fuzzy spec | Only domain terms, no implementation |
| ADR for everything | Noise — most decisions aren't hard-to-reverse | Only when all 3 criteria are true |
| Not updating CONTEXT.md inline | Resolved terms get lost | Capture each term when it resolves |
| Batching terms for CONTEXT.md | They get forgotten, mixed up | One at a time, inline, in the moment |
| Skipping the grill and going straight to specs | Vague specs, misalignment, rework | Grill first, specs after |

## Decision Tree: When to Use

```
Are the specs clear and complete?
├── Yes → Skip grilling. Go to spec/plan mode.
└── No → Is this a one-off decision or a feature?
    ├── One-off decision → Use grill-me (stateless, no docs)
    └── Feature / architecture → Use grill-with-docs (stateful, builds domain model)
```

## Content Map

| File | Description | When to read |
|------|-------------|-------------|
| `references/context-format.md` | CONTEXT.md format (glossary structure, single vs multi-context) | Before creating/updating CONTEXT.md |
| `references/adr-format.md` | ADR format (template, numbering, when to offer) | Before creating an ADR |
| `references/rules.yaml` | Verifiable contract | Consumed by verify-skills |
