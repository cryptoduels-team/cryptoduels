# testing-patterns — material de referencia

## 12. Mutation Testing & Property-Based Testing

### Mutation Testing (Stryker)

Mide la calidad de tests midiendo si detectan mutaciones del codigo introducidas artificialmente. A diferencia de code coverage (que mide lineas ejecutadas), mutation testing mide si los tests detectan cambios logicos reales.

**Por que importa**: High coverage sin mutation testing genera false confidence. Un test con `expect(value).toBe(42)` no distingue entre `value === 42` y `value >= 42 && value <= 42` — ambos cubren la misma linea pero detectan mutaciones distintas.

**Cuantos test necesitas**: ≥75% mutation score en logica financiera (Vault, GameResolver). ≥60% en logica de worker (matchmaking, saga). Resto del codebase ≥50% es aceptable.

```bash
# Worker — mutation testing sobre logica critica
cd apps/worker
npx stryker run

# Shared — mutation testing sobre validacion de datos
cd packages/shared
npx stryker run
```

**Configuracion tipica** (`stryker.config.ts`):

```jsonc
{
  "mutator": {
    "plugins": ["@stryker-mutator/vitest-runner"],
    "excludedMutations": ["string", "blockExternalCalls"] // ruido bajo
  },
  "testRunner": {
    "name": "vitest-runner",
    "discoverFiles": false,       // no descubrir tests automaticamente (conflicto con vitest projects)
    "configure": {
      "sequenceconcurrent": true, // runner de tests puede correr en paralelo
      "testIgnorePatterns": ["**/*.e2e.test.ts"] // saltar E2E (lentos, flaky)
    }
  },
  "coverageAnalysis": "perTest",  // medir cobertura por test, no global
  "reporters": ["progress", "clear-text"],
  "thresholds": {
    "high": 75,   // Vault/GameResolver — bloquea merge si < 75%
    "low": 50,     // resto del codebase
    "total": 60    // codebase entero minimo
  }
}
```

**ReglasCryptoDuels**:
- Bug fix sin failing test primero → REJECT (regla GGA)
- Mutation score < 75% en Vault/GameResolver → bloquea merge (regla GGA)
- `it.only` / `test.only` en commits → BLOCKER (regla GGA)
- `test.skip` / `describe.skip` → BLOCKER salvo formato permitido (regla GGA)
- Archivo de test ≤ 800 lineas (regla GGA)

> **Caveat**: mutation testing es costoso (3-10x slowdown). Ejecutar en CI solo en paths criticos no full-repo cada PR. Full mutation analysis cada 2-4 sprintes como gate de calidad. **2026**: usar `--git diff` para diff-scoped mutation testing — solo mutar archivos cambiados, reduciendo tiempo de 10-30min a 1-3min. Ver seccion 14d.

### CRITICAL — Stryker 10.x (10.0.0 BREAKING 2026-08-14 · 10.1.x activo)

El repo corre `@stryker-mutator/core` + `vitest-runner` **^10.1.1** (resuelto 10.1.1, upstream latest 10.1.1).
Lo de 10.0.0 ya está absorbido; lo relevante de 10.1.0 es que **corrige dos formas de mentir del score**:

| Cambio | Versión | Impacto CryptoDuels | Acción |
|--------|---------|---------------------|--------|
| **[BREAKING] Node.js 20 drop** — requiere Node.js 22+ | 10.0.0 | CryptoDuels usa Node 24 → sin impacto | — |
| **[BREAKING] Babel major bump to v8** | 10.0.0 | Interno; no afecta a `vitest-runner` | — |
| `vitest-runner`: reporta fallos de recolección de mutantes en vez de contarlos como *survived* | 10.1.0 | **Crítico para el gate de 75%**: antes un mutante que no se podía instrumentar se contaba como survived y hundía el score por un artefacto | Ninguna: el fix ya está activo |
| `vitest-runner`: deja de seleccionar tests cuyo nombre solo **empieza** por el filtrado | 10.1.0 | Menos mutantes mal cubiertos por falsos positivos de nombre | Revisar `testPatterns` si usas prefijos |
| Timing por fase de mutación (reporter sidecar, opt-in) | 10.1.0 | Diagnosticar qué fase come el tiempo del job de mutation | Opcional |
| `--testFiles`, diff-scoped (`--git diff`) | 10.0.0 | Mutar solo lo cambiado en el PR: 1-3 min en vez de 10-30 | Usar en PRs; full cada 2-4 sprints |

```bash
pnpm up @stryker-mutator/core@^10.1.1 @stryker-mutator/vitest-runner@^10.1.1
pnpm --filter worker test:mutation --testFiles "src/**/*.test.ts"
```

> **Fuentes**: [Stryker 10.1.0](https://github.com/stryker-mutator/stryker-js/releases/tag/v10.1.0) (mutant collection failures, name-prefix filtering, timing diagnostics), [Stryker 10.0.0](https://github.com/stryker-mutator/stryker-js/releases/tag/v10.0.0) (Node 20 drop #6002, Babel v8 #6104, empty-expression-mutator #6012, mutant filtering #6010, --testFiles #5713).

### Property-Based Testing (fast-check)

Genera automaticamente miles de inputs aleatorios para verificar propiedades invariantes. Revela ~35% mas defects conductuales que code coverage solo (fuente: gabogil.com/2026/05/09/embracing-property-based-testing-for-more-robust-code/).

> **Cita verificada**: PBT detecta defects que tests example-based no cubren porque genera inputs en espacios de busqueda que humanos no consideran (boundary cases, edge inputs de BigInt).

**Integracion con Biome (2026-09)**: Biome 2.5.12 corrige `noMisplacedAssertion` para `@fast-check/vitest` — `test.prop(...)(...)` ahora se trata con el mismo layout que `test.each`/`test.for` (PR #11492). Sin esta correccion, Biome marcaba `test.prop()` como misplaced assertion. CryptoDuels usa `@biomejs/biome@2.6.6`, muy por encima de 2.5.12: el fix esta activo.

> **Fuente**: [Biome 2.5.12](https://github.com/biomejs/biome/releases/tag/@biomejs/biome@2.5.12)

**Cuando usar PBT**:

| Contexto | Propiedad a verificar | Tool |
|----------|----------------------|------|
| Formatters / transformers | `f(g(x)) === x` (idempotencia) | `fc.property(fc.integer(), fc.property(...))` |
| Bus logic / validation | `isValid(input) → !hasErrors(input)` | `fc.assert(fc.property(...))` |
| USDC / precision math | `parseUnits(formatUnits(x)) === x` (6 decimals) | `fc.bigInt(0n, MAX_UINT256)` |
| Matchmaking / state | `transition(s, event) → invariant holds` | `fc.property(fc.stateful(...))` |
| Fee distribution | `sum(fees) === total - prize` | Generar amounts y verificar exactitud |

**Ejemplo: invariant de precision USDC**:

```typescript
import fc from 'fast-check'
import { parseUnits, formatUnits } from 'viem'

describe('USDC precision roundtrip', () => {
  it('parseUnits(formatUnits(x)) === x for 6 decimals', () => {
    fc.assert(
      fc.property(fc.bigInt(0n, 100_000_000_000_000n), (raw) => {
        const formatted = formatUnits(raw, 6)
        const reparsed = parseUnits(formatted, 6)
        expect(reparsed).toBe(raw)
      })
    )
  })
})
```

#### fast-check 4.10 — Plugin API y deprecaciones (pin `^4.10.2`, activo)

4.10.0 introduce una **Plugin API** y depreca el ciclo de vida pasado por parámetros. Lo que aún funciona
pero está deprecado (y conviene migrar antes de fast-check 5):

| Deprecado (parámetro) | Sustituto (plugin) |
|---|---|
| `reporter` / `asyncReporter` | Plugin + `onAllRunsComplete` |
| `timeout` / `interruptAfterTimeLimit` (parámetro) | Plugin `timeout` / `interruptAfterTimeLimit` |
| `onFinished`, `beforeRun` | Plugins `beforeEach` / `afterEach` |
| `onPropertyFailure`, `afterFailure` | Plugin `afterEach` |
| `pathBuilder` | Plugins `beforeEach` / `afterEach` |

Los plugins se pueden configurar globalmente. Para `apps/worker` (PBT de fees/seed→outcome) el cambio es de
mecánica, no de propiedades: las `fc.assert(fc.property(...))` siguen igual.

> **Fuente**: [fast-check v4.10.0](https://github.com/dubzzz/fast-check/releases/tag/v4.10.0) ("Introduce a plugin API", "Deprecate life-cycle methods", "Deprecate `reporter` and `asyncReporter` from parameters").

## 13. AI-assisted test generation (con caveats)

LLM como **acelerador del primer draft**, NUNCA como autor final. Sirve para boilerplate de factories, enumerar edge cases en pure functions, y convertir tests entre frameworks. NO confiar para: mocks de módulos completos (`vi.mock` inventa shapes), lógica de negocio compleja (invariantes de USDC/VRF/mutex), tests de seguridad, o snapshots auto-generados (captura el bug, no el comportamiento).

> **2026:** estudios reportan 70-95% de fracaso al escalar AI-testing a producción por flakiness y false positives (fuente: Imperialis — [imperialis.tech/post/why-ai-assisted-testing-fails](https://imperialis.tech/)). Trata cada test generado como código de un junior — necesita review.

### AI code mutation gate (obligatorio 2026)

> **2026 rule**: mutation testing threshold para AI-generated code: **>80%** mutation score obligatorio. AI genera código que pasa tests pero carece de alineación con la intención — mutation testing rompe esa ilusión cambiando lógica mientras tests siguen pasando, exponiendo hallucinations que coverage solo no detecta. Fuente: [imperialis.tech](https://imperialis.tech/)

**Procedimiento cuando AI escribe una feature:**
1. AI escribe implementación + tests (draft)
2. Humano ejecuta mutation testing: `npx stryker run`
3. **SI mutation score < 80% → REJECT**, AI code rewrite obligatorio
4. **SI mutation score ≥ 80% → aceptado** (con review humano)

### PBT como verificación de código AI

Si un test example-based no revela bugs en código AI, pero una propiedad lo hace → el AI no entendió el requisito real. La propiedad ES la especificación. Fuente: [youngju.dev/blog/property-based-testing-practical](https://youngju.dev/blog/property-based-testing-practical)

### Test pyramid 2026 — 2 capas nuevas

La pirámide clásica ahora tiene 2 capas adicionales (2026):

| Capa | Qué | Cuándo | Herramienta |
|------|-----|--------|-------------|
| **Contract testing** | Fronteras entre servicios | Pre-deploy | Zod schemas compartidos |
| **Mutation testing** | Calidad de tests | Nightly CI | Stryker 10.0+ |

Esto eleva la pirámide de 3 a 5 capas. Fuente: [fwctecnologia.com/blog/test-driven-development-tdd-guide-2026](https://fwctecnologia.com/blog/test-driven-development-tdd-guide-2026)

## 14b. Biome Testing Lint (pin: `@biomejs/biome@2.6.6` → upstream latest **2.6.8**)

### Biome 2.6.x — Reglas de testing que pasaron de nursery a stable (2.6.2)

> Biome 2.6.2 movió 59 reglas de nursery a stable. Las reglas de testing que afectan a CryptoDuels: [2.6.2](https://github.com/biomejs/biome/releases), [2.6.3](https://github.com/biomejs/biome/releases).
> **Pin 2.6.6 — estas reglas YA están activas en este repo** (2.6.6 > 2.6.2). Los rangos 2.6.5–2.6.8 solo añaden reglas **nursery** (inactivas por defecto), sin breaking.

| Regla (stable en 2.6.2) | Detecta | Impacto CryptoDuels |
|--------------------------|---------|---------------------|
| `useExpect` | Reconoce `expect.element()` en Vitest Browser Mode | Mejora detección de assertions en tests E2E con Browser Mode |
| `noIdenticalTestTitle` | Tests con mismo título en mismo describe | Evita tests duplicados silenciosos |
| `noConditionalExpect` | Assertions dentro de condicionales (`if`) | Detecta tests que no ejecutan assertions en todos los paths |
| `noUnusedExpectingValues` | Valores de assertion no usados en cadena | `expect(value)` sin toBe/etc — probablemente error |
| `useValidTestTitle` | Títulos de test con caracteres inválidos | Limpia títulos de tests |
| `noTestPrefix` | Prefijos innecesarios como `test_` o `it_` | Títulos de test consistentes (CryptoDuels usa solo `it`/`test`) |
| `useConsistentTestIt` | Mezcla de `it` y `test` | Unificar estilo (projecto usa `it`) |
| `noSkippedTests` | `test.skip` sin comentario | Bloquea skips sin explicación (regla GGA) |
| `noFocusedTests` | `test.only` o `it.only` | Bloquea focused tests (regla GGA — ya bloquea en commit) |
| `noDuplicateTitle` | Títulos duplicados en describe | Evita tests que se ejecutan una sola vez |

### Biome 2.6.3 — Nueva regla nursery

| Regla (nursery en 2.6.3) | Detecta | Impacto |
|--------------------------|---------|---------|
| `noPlaywrightNthMethods` (NEW) | Uso de `nth(0)` y similares de Playwright | Preferir `getByRole`/`getByLabel`/`getByTestId`: un `nth()` es un selector posicional acoplado al orden del DOM. Fuente: [2.6.3](https://github.com/biomejs/biome/releases) |

> **Nota**: `noPlaywrightNthMethods` es nursery (no activa por defecto) en 2.6.3+. Es preventiva: el repo la usa
> en `apps/web/e2e/helpers.ts` y `apps/web/e2e/pages/duel-lobby.ts`.
> *Corrección*: la versión anterior de esta skill justificaba la regla diciendo que "Playwright 1.65 rompió los
> métodos nth". Las notas de release de Playwright 1.63–1.65 no lo mencionan; la justificación correcta es de
> robustez de selectores, no una ruptura.

### Reglas anteriores (siguen en nursery — 2.5.x)

| Regla | Detecta | Impacto |
|-------|---------|---------|
| `noTailwindArbitraryValue` | Clases arbitrarias (`bg-[#ff0000]`) en tests | CryptoDuels: CERO hex literals en tests |
| `noUnusedImports` | Imports no usados en tests | Evita ruido en CI |
| `useSortedClasses` | Clases Tailwind desordenadas | Snapshots frágiles |
| `noConsoleLog` | `console.log` residual | Regla GGA: solo structured logging JSON |
| **`useNamedLayer`** (NEW v2.5.9) | Capas CSS anónimas `@layer { }` | Obliga nombrar capas para predictibilidad |
| **`useTailwindShorthandClasses`** (NEW v2.5.9) | `w-4 h-4` → sugiere `size-4` | Concisión en tests de componentes |
| **`noUnsafeTypeAssertion`** (NEW v2.5.9) | Type assertions `as Type` inseguras | Tests con `as unknown as` son anti-pattern |
| **`noMisplacedAssertion`** (FIX v2.5.12) | `test.prop(...)(... )` de `@fast-check/vitest` — trata como `test.each`/`test.for` (PR #11492) | PBT con fast-check: Biome ya no marca `test.prop()` como assertion misplaced |

Biome es el linter/formatter de uso general para CryptoDuels, pero tiene reglas nursery relevantes para testing.

### Reglas nursery para tests (2026)

| Regla | Detecta | Impacto |
|-------|---------|---------|
| `noTailwindArbitraryValue` | Clases arbitrarias (`bg-[#ff0000]`) en tests | CryptoDuels: CERO hex literals en tests |
| `noUnusedImports` | Imports no usados en tests | Evita ruido en CI |
| `useSortedClasses` | Clases Tailwind desordenadas | Snapshots frágiles |
| `noConsoleLog` | `console.log` residual | Regla GGA: solo structured logging JSON |
| **`useNamedLayer` (NEW v2.5.9)** | Capas CSS anónimas `@layer { }` | Obliga nombrar capas para predictibilidad |
| **`useTailwindShorthandClasses` (NEW v2.5.9)** | `w-4 h-4` → sugiere `size-4` | Concisión en tests de componentes |
| **`noUnsafeTypeAssertion` (NEW v2.5.9)** | Type assertions `as Type` inseguras | Tests con `as unknown as` son anti-pattern |
| **`useExpect` (NEW v2.5.8)** | Reconoce `expect.element()` en Vitest Browser Mode | Mejora detección de assertions |
| **`noMisplacedAssertion` (FIX v2.5.12)** | `test.prop(...)(...)` de `@fast-check/vitest` — trata como `test.each`/`test.for` (PR #11492) | PBT con fast-check: Biome ya no marca `test.prop()` como assertion misplaced |

### Configuracion Biome para tests

```jsonc
{
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2
  },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true,
      "nursery": {
        "noTailwindArbitraryValue": "error",  // CryptoDuels: cero hex en tests
        "noUnusedImports": "error",
        "useSortedClasses": "warn"            // snapshots deterministic
      }
    }
  },
  "files": { "includes": ["**/*.ts", "**/*.tsx", "**/tests/**/*", "{vitest,biome,playwright}.config.*"] }
}
```

### Integracion con CI

```bash
# Lint + format en un solo paso — rápido (< 1s para codebase mediano)
npx @biomejs/biome check --write .

# Solo verificar (CI check-only)
npx @biomejs/biome check . --diagnostic-level=warn
```

**Regla GGA para tests**: Biome `check` pasa OBLIGATORIAMENTE antes de cada commit de tests. Un test que no pasa Biome es un test que no se puede mergeear — sin excepciones. Esto es mas estricto que el codigo de produccion porque los tests son la documentacion ejecutable.

> **2026 trend**: Biome 2.5+ tiene velocidad ~10x superior a ESLint+Prettier combinados, y es un solo binario. Para monorepo CryptoDuels, ejecutar Biome en el workspace root con `files.includes` apropiado es sufficiente — no necesita config por sub-package. **Fuentes**: [Biome 2.5.12](https://github.com/biomejs/biome/releases/tag/@biomejs/biome@2.5.12) — `noMisplacedAssertion` fix para `@fast-check/vitest` `test.prop()` #11492, `noFloatingPromises` cyclic modules fix #11555, formatter `declare` order fix #11518, nursery `useFlatMathMinMax` #11508, nursery `noThisOutsideOfClass` #11585. [Biome 2.5.10](https://github.com/biomejs/biome/releases/tag/%40biomejs%2Fbiome%402.5.10) — test lint perf improvement #11441, LSP memory leak fix #11409 (patch). [Biome 2.5.9](https://github.com/biomejs/biome/releases/tag/@biomejs/biome@2.5.9) — `useNamedLayer` #11377, `useTailwindShorthandClasses` #10312, `noUnsafeTypeAssertion` #11221, `useExpect` Browser Mode #11333, CSS parser recovery #11321, Tailwind container variants #11343, `compilerOptions.paths` resolution #11367.

## 14c. Tailwind 4.3.x — Updates & Deprecations

| Version | Feature/Change | Impacto para tests |
|---------|---------------|-------------------|
| **4.3.0** | `@container-size` utility | Tests de componentes dependientes de size |
| **4.3.0** | `scrollbar-*`, `scrollbar-gutter-*`, `zoom-*`, `tab-*` | Nuevas clases para tests de componentes |
| **4.3.0** | `@variant` stacked/compound (`@variant hover:focus {}`) | Tests de combinaciones de estados |
| **4.3.0** | Deprecacion de `start-*` / `end-*` --> `inset-s-*` / `inset-e-*` | Actualizar tests si usan start/end |
| **4.3.1** | `--silent` CLI, `@apply` con CSS mixins | Mejora DX en CI |
| **4.3.2** | `auto-rows-*`, `auto-cols-*` bare values | Tests de grid layouts |
| **4.3.3** | Hex colors case-insensitive: `bg-[#fff]`/`bg-[#FFF]` --> `bg-white` | Canonical en tests |

> **Fuentes**: [Tailwind 4.3.0](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.0), [4.3.1](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.1), [4.3.2](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.2), [4.3.3](https://github.com/tailwindlabs/tailwindcss/releases/tag/v4.3.3).

## 14d. jsdom 30 → 31 — engines y rupturas

El repo resuelve **jsdom 30.1.3** (`apps/web/package.json: "jsdom": "30.1.3"`). Upstream latest es **31.0.1**.
jsdom 30 ya exigía Node >= 22.22.2; 31 estrecha los engines a `^22.22.2 || ^24.15.0 || >=26`
(verificado en el manifest de npm de 31.0.1). El repo corre Node 24.

**Qué rompe jsdom 31.0.0** ([release](https://github.com/jsdom/jsdom/releases/tag/v31.0.0)):

| Ruptura | Consecuencia en `apps/web` | Acción si se hace bump |
|---------|----------------------------|----------------------|
| CSS parsing, selector matching y computed styles reescritos (cascade layers, nesting, `@scope`, `@property`, `::part`, adopted stylesheets) | `getComputedStyle()` y serializaciones **pueden diferir** de 30.x | Pasar la suite completa de componentes, no solo los tests tocados |
| Backend de canvas pasa de `canvas` a `@napi-rs/canvas` (v1.0.13+) | Tests que dibujan o leen imágenes pueden cambiar bytes | Instalar el nuevo backend si algún test lo usa |
| `JSDOM.fromURL()` / `JSDOM.fromFile()` pueden devolver documentos **parcialmente parseados** | Un helper que asumía DOM completo puede leer nodos ausentes | Esperar `DOMContentLoaded` (o `load`), comprobando `document.readyState` |
| `load` ahora solo dispara en `window` | Listeners en `document` dejan de recibirlo | Usar `window.addEventListener('load', ...)` |
| Errores XML tras parsing asíncrono van al virtual console como `xml-parsing` | Ruido nuevo en tests que loguean el virtual console | Filtrar en el harness |

**Impacto en CryptoDuels**:

| Escenario | Afectado | Acción |
|-----------|----------|--------|
| `apps/web` tests con `environment: jsdom` (RTL render) | SÍ | Node >= 22.22.2 (hoy 24) y pasar la suite tras el bump |
| `apps/worker` tests (Node env) | NO — no usa jsdom | Nada |
| `packages/shared` tests | NO — sin DOM | Nada |

**Recomendación**: no es urgente (30.1.3 es estable), pero es la única dep de test con un major por delante que
toca DOM: tratarlo como migración de una PR propia, con la suite de componentes en verde antes y después.

> **Fuentes**: [jsdom v30.1.3](https://github.com/jsdom/jsdom/releases/tag/v30.1.3), [jsdom v31.0.0](https://github.com/jsdom/jsdom/releases/tag/v31.0.0), [engines de 31.0.1](https://registry.npmjs.org/jsdom/31.0.1).

## 14e. Mutation Testing Trends (2026)

Mutation testing ya no es solo para equipos grandes — 2026 trends relevantes para CryptoDuels:

### Diff-scoped mutation testing (Stryker)

En lugar de mutar TODO el codebase, Stryker 10+ soporta mutar solo los archivos cambiados en un PR. Esto reduce el tiempo de 10-30 min a 1-3 min.

```bash
# Diff-scoped: solo la diff actual — ideal para CI de cada PR
cd apps/worker
npx stryker run --git diff "origin/main"
```

### Mutation score jako feature flag

Estrategia 2026: habilitar mutation testing como feature flag. Se activa progresivamente por modulo, no todo junto:

| Fase | Modulos | Mutation score target |
|------|---------|----------------------|
| 1 (mes 1-2) | Vault, GameResolver, fee calc | ≥ 75% |
| 2 (mes 3-4) | Matchmaking, saga, SIWE auth | ≥ 60% |
| 3 (mes 5-6) | Resto del codebase | ≥ 50% |

### Integration con CI flow

```yaml
# .github/workflows/mutation-testing.yml (pseudocode)
jobs:
  mutation-diff:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0  # necesario para git diff
      - name: Run stryker on changed files only
        working-directory: apps/worker
        run: npx stryker run --git diff "${{ github.base_ref }}"
```

**Fuente**: [Stryker 10.0.0 diff-scoped](https://github.com/stryker-mutator/stryker-js/pull/5713), [fingerprint detection](https://github.com/stryker-mutator/stryker-js/issues/5947).

### Vitest v4→v5 BREAKING CHANGES (histórico — ya migrado; pin actual `^5.1.0`)

Se conserva como referencia de migración: el repo ya está en 5.1.0, así que estas reglas describen el
comportamiento vigente, no trabajo pendiente.

| Breaking | Impacto CryptoDuels | Action |
|----------|---------------------|--------|
| **Async assertions must be awaited** | `expect(promise).resolves.toHaveProperty(...)` sin await --> FAIL | Agregar `await` a assertions async |
| **`clearMocks: true` por defecto** | Suites con mocks acumulados fallan | `clearMocks: false` en vitest.config.ts si se necesita |
| **Inline projects extend root config** | `projects[]` hereda configuracion raiz automaticamente | Verificar proyectos inline no hereden config no deseada |
| **Reporters output to `.vitest` dir** | JSON/JUnit reports van a `.vitest/` | Actualizar paths en CI si se consumen reportes |
| **`toHaveTextContent` strict** | Comportamiento cambia a estricto | Usar `toMatchTextContent` si se necesita flexibilidad |
| **Temporal support** | `vi.useFakeTimers()` mockea `Temporal.now` | Verificar tests que usan Temporal |
| **`--repeats` CLI** | Repetir tests N veces para debug de flaky tests | `vitest run --repeats 3` para debugging |
| **`vi.when()`** | Mock condicional | Reemplaza cadenas de `mockReturnValue` |
| **`@vitest/runner` inlined** | Se elimina paquete separado, se integra en core | Actualizar imports si se usa `@vitest/runner` directamente |
| **`expect.schemaMatching`** | Matching con Zod en assertions | Util para contract testing con Zod |

```bash
# Ya aplicado: el repo corre vitest 5.1.0. Solo para una migración v4→v5 desde cero:
pnpm up vitest@^5.1.0
# clearMocks es true por defecto en v5; poner clearMocks: false solo si necesitas mocks acumulados
```

> **Fuentes**: [Vitest 5.0](https://github.com/vitest-dev/vitest/releases/tag/v5.0.0), [v5.1.0](https://github.com/vitest-dev/vitest/releases/tag/v5.1.0), `vi.when()` PR #10174, Temporal PR #10654, `--repeats` PR #10504, `toHaveTextContent` strict PR #10473, `@vitest/runner` inlined PR #10613, `clearMocks` default PR #10511.

Para patrones especificos del worker (pool:forks, viem mocking, ioredis-mock), ver skill `vitest-worker-testing`. Para tests React, skill `react-component-testing`.


## 14f. Playwright 1.65 — cambios activos (pin `1.65.0` en `apps/web`)

> El pin es **1.65.0** y resuelve 1.65.0: lo de las notas de 1.65 **ya corre** en `apps/web/e2e` y
> `apps/web/e2e-integration`. Solo se documenta lo verificado en las notas de release.
> Fuente: [v1.65.0](https://github.com/microsoft/playwright/releases/tag/v1.65.0).

### Ruptura confirmada: firma de `skip`/`fixme`/`fail`/`slow`

`test.skip()`, `test.fixme()`, `test.fail()` y `test.slow()` aceptan **solo una descripción**; se registra como
anotación del test. La forma con callback ya no es válida:

```typescript
// ANTES (válido en <=1.64) — ya no
test.skip('sin stack Saigon', () => { /* ... */ })

// AHORA (1.65)
test.skip('sin stack Saigon')
```

En el repo la forma usada ya es de una línea (`test.slow()`, `test.skip(...)`) en
`apps/web/e2e-integration/*.integration.spec.ts` → **sin migración pendiente**.

### Features nuevas (opt-in)

| Feature | Uso en CryptoDuels |
|---|---|
| Reporter `failures` + `onlyFailures` en HTML/JSON/JUnit | `reporter: [['failures'], ['html', { onlyFailures: true }]]` — CI del money-path sin ruido de progreso |
| Test lock `-exclusive-` (`test('...', { lock: '-exclusive-' }, ...)`) | El test que reinicia el stack corre solo cuando no hay otros; el resto sigue en paralelo |
| Runner bajo Bun (`bunx --bun playwright test`) | Fuera de alcance: el repo usa pnpm + Node 24 |
| Nuevas APIs (`cdpSession.send()` con `timeout`/`signal`, `testRun.mode()`, `PLAYWRIGHT_TRANSFORM_CACHE_DIR`) | Solo si aparece la necesidad |

### Reglas GGA aplicables

- `test.only` / `test.skip` en commits → BLOCKER (regla GGA)
- `nth(` en E2E → preferir `getByRole`/`getByLabel`/`getByTestId` (Biome `noPlaywrightNthMethods`, nursery)
- Playwright solo donde el dinero o el auth es visible (`docs/testing/TESTING-GUIDELINES.md` §4)

> **Lo que NO está aquí, a propósito**: la versión anterior de esta sección afirmaba 7 breaking changes
> (atributo `inert` reescrito, RFC 6265 en cookies, formato nuevo de aria snapshots, `-exclusive-` como bloqueo
> de `test.only`). Ninguna aparece en las notas de release de 1.63, 1.64 ni 1.65. Eran plausibles, no estaban
> verificadas: se eliminaron. Los snapshots visuales ya están estabilizados por config
> (`toHaveScreenshot: { animations: 'disabled' }`), que es el riesgo real de este repo.

> **Fuentes**: [Playwright v1.65.0](https://github.com/microsoft/playwright/releases/tag/v1.65.0), [v1.65.1](https://github.com/microsoft/playwright/releases/tag/v1.65.1) (patch: clases decoradas con `useDefineForClassFields: false`), [Biome 2.6.3](https://github.com/biomejs/biome/releases) — `noPlaywrightNthMethods` (nursery).

## 15. Resources

- [Vitest Docs](https://vitest.dev) + sec. 14 para breaking changes V5
- [Vitest Test Context / `test.extend`](https://vitest.dev/guide/test-context)
- [Stryker Mutation Testing](https://stryker-mutator.io) — docs para vitest-runner, config, mutation score thresholds, diff-scoped (v10.1.1 = pin del repo)
- [fast-check](https://github.com/dubzzz/fast-check) — property-based testing, stateful testing, generators, vitest adapter (v4.10.2 = pin del repo; Plugin API desde 4.10.0)
- [Playwright Docs](https://playwright.dev) — ver skill `e2e-testing-patterns` y `playwright-best-practices` (v1.65.0 = pin del repo)
- [Biome Docs](https://biomejs.dev) — linter/formatter, nursery rules, JS/TS speed (~10x ESLint+Prettier) (pin `2.6.6`, latest 2.6.8)
- [jsdom](https://github.com/jsdom/jsdom) — DOM environment para Vitest (pin 30.1.3; latest 31.0.1 con rupturas CSS/canvas/parsing)
- [Imperialis — AI testing failures](https://imperialis.tech/) — 2026 studies on AI-assisted testing 70-95% failure rate at scale
- [fwctecnologia — TDD guide 2026](https://fwctecnologia.com/blog/test-driven-development-tdd-guide-2026) — 5-layer pyramid (contract + mutation)
- [gabogil — PBT benefits](https://gabogil.com/2026/05/09/embracing-property-based-testing-for-more-robust-code/) — PBT detects ~35% more behavioral defects than coverage alone

## Cross-References por capa

| Skill | Capa | Relacion | Cuando leer |
|-------|------|----------|-------------|
| `vitest-worker-testing` | Worker | Real WS instances + ws-test-harness PR-A/B/C, `--pool=forks` | Tests de integración del worker (Q2) |
| `solidity-testing` | Contratos | Hardhat 3 + node:assert/strict, loadFixture, coverage | Tests Solidity (Q2) |
| `contract-invariant-testing` | Contratos | Invariant testing, property-based para el vault | Verificar `sum(balances)+sum(escrows)==USDC.balanceOf` |
| `react-component-testing` | Frontend | RTL React 19, userEvent, render Server Components | Tests de componentes (Q2) |
| `e2e-testing-patterns` | E2E | Flujos completos connect→deposit→duel→withdraw en Saigon | Tests E2E (Q2) |
| `playwright-best-practices` | E2E | Config, fixtures Playwright, parallelism, traces | Setup E2E (Q2) |
| `test-driven-development` | Proceso | Ciclo red-green-refactor, Iron Law, property-based fast-check 4.10.2, mutation testing Stryker 10.0+ | TDD y propiedades (Q3) |
| `verification-before-completion` | Proceso | Tests != runtime. Checklist pre-merge con Saigon | Antes de mergear cualquier cambio |
| `data-validation-patterns` | Shared | Validacion de inputs USDC, BigInt, direcciones Ronin | Tests de validacion de datos |
| `concurrency-patterns` | Worker | Tests de race conditions, mutex, nonce queue | Tests del worker concurrente |
| `dependency-injection-node` | Worker/Web | Container swap en tests de servicios | Inyeccion de dependencias para testeo |
| `tailwind-v4-shadcn` | Frontend | CSS vars, @theme inline, dark mode — afecta tests con snapshots de clases | Tests de componentes con Tailwind (Q2) |
