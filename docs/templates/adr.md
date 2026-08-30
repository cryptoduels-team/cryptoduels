<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# <Declarative title of the decision>

<One-line summary of what was decided.>

## Context

<What problem or constraint forced a decision? Include current state,
stakeholders, and any numbers that make the tension concrete. Keep it
factual — reference files, ADRs, or incidents by path.>

## Decision

<The decision itself, stated affirmatively ("We will ..."). Name the
technology, pattern, or process chosen and where it applies.>

## Consequences

- **Positive**: <benefits the decision buys>
- **Negative**: <costs, risks, or limitations accepted>
- **Trade-off**: <what was sacrificed for what, in one sentence>

## Alternatives Considered

- **<Alternative A>**: Rejected — <reason>.
- **<Alternative B>**: Rejected — <reason>.
- **<Alternative C>**: Future option — <why deferred>.

---

File conventions (mandatory):

- Save as `docs/adr/NNNN-slug.md` — four-digit sequential number, kebab-case
  slug (e.g. `0009-operator-wallet-rotation.md`). Never three digits.
- H1 is the declarative title only — no "ADR-NNNN:" prefix.
- Reference other ADRs as `ADR-NNNN` (four digits).
- An ADR records a decision; superseding one means writing a new ADR that
  cites the old one, not editing history in place.
