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

> Verificado: 2026-12-01. Principios de codigo limpio evergreen. React 19 + Compiler: anti-pattern `useMemo`/`useCallback` manual confirmado.
> TypeScript 7.0.2 = pin en `package.json`, `apps/worker`, `contracts`, `packages/shared`; `apps/web` fija `"typescript": "npm:@typescript/typescript6@6.0.2"` porque TS 7.0 **no publica API de compilador** y el tooling que la necesita tiene que quedarse en 6.0 via alias (fuente: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/). JSDoc sigue vigente: ni deprecado ni roto.
> Biome 2.6.6 = pin del repo (`biome.json` `$schema`), 2.6.9 = ultimo patch (2026-11-24) (fuente: https://github.com/biomejs/biome/releases). Gates: jscpd 5.4.3 (`test:dry`, `check:semantic`), knip 6.44.1 (`check:dead-code` — jscpd ya no cubre dead-code), `check:file-size`. Vigente.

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
| **`import type` para tipos** | `useImportType: "error"` en `biome.json` (Biome 2.6.6) — `import type { Foo }` cuando solo se usa como tipo, evita el import en runtime. Obligatorio en todo el stack (shared, worker, frontend). |
| **Dual TypeScript: 7.0.2 y 6.0.2** | `apps/web` NO esta desactualizado por descuido: TS 7.0 no trae API de compilador (la nueva API llega en 7.1), asi que las herramientas que necesitan acceso programatico al compilador — el caso documentado es typescript-eslint — siguen en 6.0 via el paquete de compatibilidad `@typescript/typescript6`, que ademas expone el binario `tsc6` para convivir con el `tsc` de 7.0. No "arregles" ese pin a 7.x en `apps/web` sin comprobar ESLint: rompe el tooling que importa la API. El resto del monorepo usa 7.0.2. |
| **JSDoc sigue vigente** | `@param`, `@returns` NO estan deprecados en TS 7.0 — el announcement no menciona deprecacion de JSDoc; lo que reescribio es el soporte de archivos `.js`, que ahora se analiza de forma mas consistente con los `.ts`. Preferir type annotations inline por claridad, no por deprecacion. |
| **Biome 2.6.6 (pin)** | `$schema` = `2.6.6/schema.json`, 2.6.9 es el ultimo patch. Sin breaking changes en reglas de clean code entre 2.6.6 y 2.6.9: todo lo anadido son reglas `nursery` opt-in (ver tabla siguiente) y fixes. |

### Biome 2.6.6 → 2.6.9: reglas que si aplican aqui

Son `nursery`, o sea **no activas** con el pin actual: citarlas como "ya lo pilla Biome" es falso. La columna dice cuando existen.

| Regla | Que detecta | Por que importa en CryptoDuels |
|-------|-------------|-------------------------------|
| `useTanstackQueryStableQueryClient` (2.6.6) | `new QueryClient()` dentro de un componente o hook | Cache vacia en cada render en `apps/web`. El `QueryClient` va en el provider del modulo, una sola vez. |
| `noMapSpread` (2.6.6) | Spread de objeto/array en el valor devuelto por `map`/`flatMap` | Copia un objeto entero por item: en el hot path del worker (lista de jugadores, mensajes WS) es O(n) de allocations. |
| `noMismatchedMapKey` (2.6.6) | `has(k1)` seguido de `get(k2)`/`set(k2)` | Copy-paste en los mapas de sesion y de colas: compruebas una key y escribes otra. |
| `noMissingThrow` (2.6.6) | `new Error(...)` creado y nunca lanzado | Fallo silencioso: el error se construye, se descarta y la operacion continua. En paths con fondos, el rechazo previsto no frena nada. |
| `noConstantComparisons` (2.6.6) | Condiciones AND/OR que nunca pueden ser true/false | Guards de tier/monto que jamas se cumplen. |
| `noMisusedSpread` (2.6.8) | Spreads que producen resultados inesperados con info de tipos: promise/funcion/Map/clase/instancia hacia un objeto o atributo JSX | Misma familia que el anti-patron `{...userInput, systemField}` de arriba: lo que esparces no tiene las propiedades que crees. Requiere bump a 2.6.8. |
| `useAtomicUpdates` (2.6.7) | Asignacion en `async`/generator que puede partir de un valor viejo porque la funcion pauso en `await`/`yield` tras leerlo | Estado del worker (balance, nonce, cola) escrito despues de un `await` sin mutex. Es la version lint de `concurrency-patterns`. Requiere bump a 2.6.8. |
| `noDisabledAttribute` (2.6.7) | `disabled` nativo en botones y controles de formulario | Un control `disabled` no se alcanza con Tab: en las pantallas de duelo y wallet el estado "no se puede jugar" debe ser `aria-disabled` + guard en el handler, no `disabled`. Cruza con `accessibility`. |
| `noBufferConstructor` (2.6.8) | `Buffer()` y `new Buffer()` | Node 24 en `apps/worker`: `Buffer.from()` / `Buffer.alloc()`. Los constructores estan deprecados por Node. |
| `noUselessNestedTernary` (2.6.9) | Ternarios anidados en vez de early return/funcion nombrada | Version lint de la regla "Flat > Nested, max 2 niveles" de arriba: ternario dentro de ternario en `apps/web` (estado de resultado del duelo) o worker (eleccion de respuesta WS). Requiere bump a 2.6.9. |
| `useConsistentBooleanName` (2.6.9) | Booleanos sin prefijo de pregunta (`is`, `has`, `can`, `should`) | Version lint de la regla de naming "Booleans: question form" de arriba: un `active` o `loading` suelto en props de componentes o estado de sesion es el caso mas probable en `apps/web`. Requiere bump a 2.6.9. |
| `useGlobalRegexInReplaceAll` (2.6.7) | Regex sin flag `g` pasado a `replaceAll()` | **Lanza `TypeError` en runtime**, no es ruido de lint: crash directo al sanitizar texto de usuario. |
| `useCalledWith` / `useExpectToHaveBeenCalledTimes` / `useSpyOn` (2.6.8) | `toHaveBeenCalled()` sin argumentos; longitud de `mock.calls` comparada con `toHaveLength`; propiedad sobrescrita con `vi.fn()` | Aserciones que pasan sin comprobar nada. `useSpyOn` no prohibe las factorias `vi.fn()` de modulo que ya usa el worker: apunta a pisar una propiedad de un objeto (`obj.metodo = vi.fn()`), donde `vi.spyOn` conserva el original y se puede restaurar. |

Nota de version: 2.6.8 corrige la inferencia de tipos interseccion como `string & "a"`, que se resolvia a `never`; eso cambia el output de las reglas type-aware `useExhaustiveSwitchCases` y `noFloatingPromises`. Fuente de todo el bloque: `packages/@biomejs/biome/CHANGELOG.md` (https://github.com/biomejs/biome/blob/main/packages/%40biomejs/biome/CHANGELOG.md).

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
| Mutex, locks, read-then-await-then-write | `concurrency-patterns` |
| Response format, no truncation | `output-skill` |

