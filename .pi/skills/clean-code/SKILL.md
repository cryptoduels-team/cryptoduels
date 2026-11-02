---
name: clean-code
description: >-
  Pragmatic coding standards - concise, direct, no over-engineering, no unnecessary comments.
  Use when writing new code, reviewing code quality, or refactoring for clarity.
trigger: "cuando escribas codigo nuevo, revises calidad, o refactorices para claridad"
scope: shared
auto_invoke:
  - "escribir codigo limpio"
  - "revisar calidad de codigo"
  - "refactorizar para claridad"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

> Verificado: 2026-10-06. Principios de codigo limpio evergreen. React 19 + Compiler: anti-pattern `useMemo`/`useCallback` manual confirmado. TS 6.0 breaking changes auditados (sin JSDoc deprecation — claim falso eliminado). Biome 2.5.14 = pin del repo, reglas nuevas `noReturnInFinally`/`noSvelteAtDebugTags`/`useValidTestTitle` registradas en rules.yaml. jscpd 5.4 DRY gate + dead-code/semantic scans integrados (package.json `check:dead-code`, `check:semantic`, `check:file-size`; `.github/workflows/dry-gate.yml`). Vigente.

# Clean Code - Pragmatic AI Coding Standards

> Be **concise, direct, and solution-focused**.

---

## Core Principles

| Principle | Rule |
|-----------|------|
| **SRP** | Single Responsibility - each function/class does ONE thing |
| **DRY** | Don't Repeat Yourself - extract duplicates, reuse |
| **KISS** | Keep It Simple - simplest solution that works |
| **YAGNI** | You Aren't Gonna Need It - don't build unused features |
| **Boy Scout** | Leave code cleaner than you found it |

---

## Naming Rules

| Element | Convention |
|---------|------------|
| **Variables** | Reveal intent: `userCount` not `n` |
| **Functions** | Verb + noun: `getUserById()` not `user()` |
| **Booleans** | Question form: `isActive`, `hasPermission`, `canEdit` |
| **Constants** | SCREAMING_SNAKE: `MAX_RETRY_COUNT` |

> **Rule:** If you need a comment to explain a name, rename it.

---

## Function Rules

| Rule | Description |
|------|-------------|
| **Small** | Max 20 lines, ideally 5-10 |
| **One Thing** | Does one thing, does it well |
| **One Level** | One level of abstraction per function |
| **Few Args** | Max 3 arguments, prefer 0-2 |
| **No Side Effects** | Don't mutate inputs unexpectedly |
| **Named args for >2 params** | Destructure an options object: `fn({ userId, role, duelId })` not `fn(userId, role, duelId)` |
| **No boolean flags as params** | Replace `sendEmail(user, true)` with an enum or named option: `sendEmail(user, { notify: 'immediately' })` |

---

## Code Structure

| Pattern | Apply |
|---------|-------|
| **Guard Clauses** | Early returns for edge cases |
| **Flat > Nested** | Avoid deep nesting (max 2 levels) |
| **Composition** | Small functions composed together |
| **Colocation** | Keep related code close |

---

## AI Coding Style

| Situation | Action |
|-----------|--------|
| User asks for feature | Write it directly |
| User reports bug | Fix it, don't explain |
| No clear requirement | Ask, don't assume |

---

## Anti-Patterns (DON'T)

| DON'T | DO |
|-----------|-------|
| Comment every line | Delete obvious comments |
| Helper for one-liner | Inline the code |
| Factory for 2 objects | Direct instantiation |
| utils.ts with 1 function | Put code where used |
| "First we import..." | Just write code |
| Deep nesting | Guard clauses |
| Magic numbers | Named constants |
| God functions | Split by responsibility |
| `style={{}}` inline con Tailwind disponible | Clases Tailwind (`className`) |
| Sanitizar solo algunos campos free-text en un schema Zod | Aplicar `sanitizedString()` a TODOS los campos free-text del schema para cobertura consistente de defense-in-depth |
| Helper de un solo uso generado por LLM (`getX()` que solo wrappea `obj.x`) | Inline el acceso directo |
| Comentarios narrativos tipo "First we import X, then we call Y" | Borrarlos — el codigo se lee solo; comentar solo el **POR QUÉ**, nunca el **QUÉ** |
| Logica duplicada copy-pasted entre dominios por sugerencia de LLM | Extraer a `packages/shared/` si es transversal o a la utility del dominio |
| `useMemo` / `useCallback` manual en componentes React | Anti-pattern post-React 19 + Compiler. El compilador los inserta en build-time con mayor precisión. Reservar SOLO para integraciones con libs que dependen de referential equality (`react-dnd`, `useEffect` con dep arrays de referencia, `react-hook-form` `watch`) |
| `@ts-ignore` o `@ts-expect-error` sin justificación | Prohibido sin comentario que explique por qué el compilador no puede resolver el tipo y qué alternativa se descartó |

---

## Before Editing ANY File

**Before changing a file, ask yourself:**

| Question | Why |
|----------|-----|
| **What imports this file?** | They might break |
| **What does this file import?** | Interface changes |
| **What tests cover this?** | Tests might fail |
| **Is this a shared component?** | Multiple places affected |

**Quick Check:**
```
File to edit: UserService.ts
└── Who imports this? → UserController.ts, AuthController.ts
└── Do they need changes too? → Check function signatures
```

> **Rule:** Edit the file + all dependent files in the SAME task.
> **Never leave broken imports or missing updates.**

---

## Summary

| Do | Don't |
|----|-------|
| Write code directly | Write tutorials |
| Let code self-document | Add obvious comments |
| Fix bugs immediately | Explain the fix first |
| Inline small things | Create unnecessary files |
| Name things clearly | Use abbreviations |
| Keep functions small | Write 100+ line functions |

> **Remember: The user wants working code, not a programming lesson.**

---

## Self-Check Before Completing

**Before saying "task complete", verify:**

| Check | Question |
|-------|----------|
| **Goal met?** | Did I do exactly what user asked? |
| **Files edited?** | Did I modify all necessary files? |
| **Code works?** | Did I test/verify the change? |
| **No errors?** | Lint and TypeScript pass? |
| **Nothing forgotten?** | Any edge cases missed? |

> **Rule:** If ANY check fails, fix it before completing.

---

**When running a validation script, you MUST:**

1. **Run the script** and capture ALL output
2. **Parse the output** - identify errors, warnings, and passes
3. **Summarize to user** in this format:

```markdown
## Script Results: [script_name.py]

### ERRORS Found (X items)
- [File:Line] Error description 1
- [File:Line] Error description 2

### WARNINGS (Y items)
- [File:Line] Warning description

### PASSED (Z items)
- Check 1 passed
- Check 2 passed

**Should I fix the X errors?**
```

4. **Wait for user confirmation** before fixing
5. **After fixing** → Re-run script to confirm

> **VIOLATION:** Running script and ignoring output = FAILED task.
> **VIOLATION:** Auto-fixing without asking = Not allowed.
> **Rule:** Always READ output -> SUMMARIZE -> ASK -> then fix.

### Anti-patrones
- **NO `{systemField, ...userInput}` en serialización** — Si user input va DESPUÉS de system fields en un object spread, puede overridearlos en runtime (bypass de TypeScript). Siempre: `{...userInput, systemField: value}`. Fix: system fields DESPUÉS del spread.
- **NO hardcodear metricas/trends en dashboards** — Porcentajes como `+12.5%` o `+8.1%` sin fuente de datos real engañan al usuario y violan integridad de datos. Si no hay datos historicos, mostrar etiquetas contextuales ("Pendientes", "Total registrados"), no numeros inventados.

---

## CryptoDuels conventions

Rules specific to this project. They extend (never replace) the general principles above. Source of truth: `AGENTS.md` + `docs/product/CONVENTIONS.md`.

### File and folder rules

| Rule | Detail |
|------|--------|
| **Max 400 lines per file** | Production source only: `apps/*/src/`, `packages/*/src/`, contract sources (`contracts/contracts/`). NOT gated: tests and specs (`*.test.ts`/`*.spec.ts` capped at 800), BDD files under `specs/`, test-infra (`apps/worker/tests/`, `apps/worker/test-support/`), scripts (`contracts/scripts/`, `scripts/`), `.d.ts`/generated. Skill documents (SKILL.md): 500 LoC (see learn/skill-creator). Meta/pipeline skills: exempt. Plain prose (.md/.mdx): not gated. Rationale: the cap protects maintainability of shipped code paths; test glue, mocks and linear scripts lose readability when split. |
| **No generic root folders** | `components/`, `services/`, `utils/` at package root are banned — put code inside its domain (`duels/`, `wallet/`, `games/`, etc.) |
| **Screaming Architecture** | Folder name reveals business domain, not technical layer |

### Import rules

| Rule | Detail |
|------|--------|
| **No barrel imports** | NEVER `import { X } from './index'` — import from the source file directly. Barrels kill tree-shaking. |
| **Explicit imports** | Every import names the exact file (`../duel/useDuel` not `../duel`) |

### TypeScript rules

| Rule | Detail |
|------|--------|
| **`any` is banned** | Use specific types or `unknown` |
| **`unknown` with narrowing** | Acceptable for external data (API responses, `catch` clauses) — narrow with type guard before use |
| **`BigInt` → `string` in JSON** | Never serialize `BigInt` directly; call `.toString()` first |
| **Explicit type exports** | In `packages/shared/`, always `export type { Foo }` — no value exports |
| **`import type` para tipos** | Biome 2.5.x `useImportType` activo — `import type { Foo }` cuando solo se usa como tipo, evita imports en runtime. Obligatorio en todo el stack (shared, worker, frontend). |
| **JSDoc en TS 6.0** | `@param`, `@returns` NO están deprecados — ese rumor es falso (no aparece en el announcement de TS 6.0). JSDoc sigue funcionando normalmente. Usar preferiblemente type annotations inline de TypeScript siempre que sea posible para claridad, pero no por deprecacion. |
| **Biome 2.5.x** | Pin repo = 2.5.14 (2026-09-16). Reglas nuevas: `noReturnInFinally`, `noSvelteAtDebugTags`, `useValidTestTitle`. `source.fixAll` fix de rendimiento cuadrático. No breaking changes en reglas de clean code. |

### Language rules

| Rule | Detail |
|------|--------|
| **Code in English** | All identifiers, comments, and variable names in English |
| **UI copy in Spanish (España RAE)** | All user-visible strings, labels, and error messages in Spanish. Variante: España (tú/vosotros), norma RAE. **No voseo** (vos/che son rioplatense — prohibido en UI). No mezclar inglés en el copy. |
| **Sentence case in UI** | Solo mayúscula en la primera palabra: `Resultado del duelo`, no `Resultado Del Duelo`. |
| **No emojis** | Prohibited in UI, code, alt text, and output — use Phosphor icons or SVG |

### Bug fix discipline

**Bug fix order is non-negotiable:**

1. Write a test that reproduces the failure (it must fail before the fix)
2. Fix the code
3. Confirm the test passes
4. Commit fix + test together

Never fix a bug without a failing test first.

### Performance discipline

- Do not guess performance, bundle size, or load times — measure first.
- Add instrumentation before optimizing.
- Validate at small scale before rolling a change to the whole project.

### Accessibility (frontend)

- Semantic HTML is mandatory: `<nav>`, `<main>`, `<section>`, `<button>` — never `<div onClick>`.
- ARIA roles only when semantic HTML is insufficient.
- Focus management required in modals, drawers, and multi-step flows.
- Minimum contrast WCAG AA (4.5:1 normal text, 3:1 large text).

### Shared package constraints

`packages/shared/` contains only types, constants, and cross-cutting validation. Never put business logic or runtime dependencies here.

### Related skills

| Concern | Skill |
|---------|-------|
| Folder/module structure | `clean-architecture` |
| Boundary validation (Zod, parse-don't-validate) | `data-validation-patterns` |
| Response format, no truncation | `output-skill` |

