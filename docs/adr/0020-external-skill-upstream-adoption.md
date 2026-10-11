# External skills enter the registry only through the audited upstream gate

We adopt external skill catalogs (currently ECC) as pinned, read-only upstream references and promote individual skills into `.pi/skills/` only after a per-skill audit — never by wholesale import or installer runs.

## Contexto

ECC (`affaan-m/ECC`, MIT, v2.2.3 at the time of writing) aggregates 311 skills, 71 agents, hooks, and a memory layer built primarily for Claude Code. It ships an official Pi-native profile, `pi/core` (132 curated skills, no hooks/network/SaaS — see its `CURATION.md`). CryptoDuels already maintains a curated registry of 128+ stack-specific skills in `.pi/skills/`, synchronized to `AGENTS.md` via `skill-sync` and checked against the codebase via `verify-skills`.

Unrestricted adoption fails for three measurable reasons:

1. **Duplication**: most `pi/core` skills overlap ours with less stack specificity (`redis-patterns`, `clean-architecture`, `deployment-patterns`, `analyze-new-repo`, `write-adr` were all direct overlaps found in the first audit; recorded in `odd/tasks/ecc-upstream-adoption.md`).
2. **Catalog dilution**: Pi selects skills by trigger matching; a bloated catalog degrades selection and burns context.
3. **Supply chain**: every `SKILL.md` is prompt content that reaches the model context — an unreviewed external skill is a prompt-injection surface. The 277k-star count is popularity, not an audit.

Separately, ECC's guided installer (`npx ecc-universal setup`) configures only Claude Code, Codex, and Kimi Code; running it here writes nothing useful for Pi and adds risk.

## Decisión

We will treat external skill catalogs as pinned upstream references and promote skills individually through a mandatory gate:

- **Reference**: clone upstream read-only outside the repo (or as clearly annotated reference material), pinned to a release tag with recorded commit SHA. Never execute upstream installers, hooks, or scripts.
- **Gate** (per skill, before it enters `.pi/skills/`): (a) gap audit — it must cover a real absence in the registry, not duplicate an existing skill; (b) content audit — no runtime network calls, no installer flows, no API keys, no injection patterns; (c) adaptation to the `skill-creator` standard (frontmatter, `> Verificado` date, scope, attribution with upstream origin and license); (d) `skill-sync` + structural validation before commit.
- **Attribution**: promoted skills carry the upstream origin, version pin, and license in the header.
- **Cadence**: re-check the upstream `CURATION.md` on new releases and repeat the gate flow; candidates deferred for missing use cases (e.g., `change-impact`, `contract-first`) are revisited, not auto-imported.

First application: ECC v2.2.3 → 2 skills promoted (`latency-critical-systems`, `agent-harness-construction`), evidence in `odd/tasks/ecc-upstream-adoption.md`.

## Consecuencias

- **Positiva**: continuous access to a large curated upstream catalog without registry pollution; every model-facing external word audited before it can influence agent behavior; clean provenance (origin, version, license) per skill.
- **Negativa**: manual gate cost per skill (audit + adaptation + sync); the local reference clone can drift from upstream until the next review; a skill could pass the gate on content yet still be a bad fit — the gate checks structure and gaps, not future usefulness.
- **Compensación**: we give up installer convenience and bulk-import speed in exchange for registry integrity and prompt-injection containment.

## Alternativas consideradas

- **Full `pi/core` import (132 skills into `.pi/skills/`)**: Rechazada — duplicates the majority of our stack-specific skills and dilutes trigger matching across the catalog.
- **ECC guided installer (`npx ecc-universal`)**: Rechazada — it does not target Pi (Claude Code, Codex, Kimi Code only), and its hooks/agents/memory layer duplicates roles already owned by Gentle-Shell (ODD, delegation, Engram, RDD review).
- **Ignore upstreams entirely**: Rechazada — our registry loses a steady source of gap-filling content; the gate keeps the benefit at bounded cost.
