# Known issues & gotchas

Issues upstream relevantes para CryptoDuels + workarounds + alternativas. Validado contra `millionco/react-doctor` issues a fecha 2026-05-08 (v0.1.2).

> Estados de issues verificados contra upstream `main` el 2026-05-08. Las fechas estampadas en cada subsección reflejan la última verificación.

## Issues upstream relevantes

### #73 — Monorepo support (closed, completed) — verificado 2026-05-08

`react-doctor` no reconocía el current folder como project en monorepos con **100+ workspace npm packages** y poner `react-doctor.config.json` en cada package era impráctico. **Resuelto en upstream**.

**Impacto en CryptoDuels**: nulo. Tenemos 4 packages (`apps/web`, `apps/worker`, `contracts`, `packages/shared`), muy lejos del threshold original. La estrategia actual de scope `apps/web` con `apps/web/react-doctor.config.json` sigue siendo el approach correcto independientemente del fix upstream.

**Si crece el monorepo significativamente en el futuro**: revalidar el comportamiento contra la versión actual en un scratch repo para confirmar que el fix upstream aplica a nuestro caso.

### #159 — Stacked disable-next-line comments shadow each other (open) — verificado 2026-05-08

```typescript
// react-doctor-disable-next-line rule-A
// react-doctor-disable-next-line rule-B   <-- esta shadow la anterior
function foo() { ... }
```

Solo la última suppression aplica. Workaround:

```typescript
// react-doctor-disable-next-line rule-A,rule-B
function foo() { ... }
```

Comma-separated rules en un solo comentario funciona correctamente.

### #160 — Per-file rule ignore en config (open, PARCIALMENTE soportado) — verificado 2026-05-08

El issue pide formalizar la feature, pero el schema YA tiene `ignore.overrides[]` con `{ files, rules }`. CryptoDuels lo usa para suprimir el FP de Playwright en `e2e-integration/fixtures/two-players.ts` y funciona empíricamente. Probable que el issue tracking sea sobre documentar mejor la feature.

### #161 — `--why <file:line>` (open feature request) — verificado 2026-05-08

Existe `--explain <file:line>` que hace exactamente lo pedido. `--why` se discute como alias más memorable.

## Issues cerrados relevantes

### #113 — oxlint config references `jsx-a11y/no-noninteractive-element-interactions` (closed) — verificado 2026-05-08

Versión 0.0.26 fallaba con "Score not shown — some checks could not complete" porque la regla hardcodeada `jsx-a11y/no-noninteractive-element-interactions` no existía en el oxlint bundleado. **Resuelto en versiones posteriores**. Si aparece error similar tras actualizar, repórtarlo upstream con la versión exacta y el rule name específico.

## Gotchas operacionales

### 1. Install no-interactivo desde Claude Code / Cursor / Codex

`pnpm dlx react-doctor@latest install` v0.1.2 instala **silenciosamente para todos los agentes detectados** cuando se ejecuta desde sesiones agénticas. La razón está en `cli.ts:128-146` upstream `main`@2026-05-08 (la lista NON_INTERACTIVE_ENVIRONMENT_VARIABLES):

```typescript
const NON_INTERACTIVE_ENVIRONMENT_VARIABLES = [
  "CI", "GITHUB_ACTIONS", ...
  "CLAUDECODE", "CLAUDE_CODE",     // Claude Code
  "CURSOR_AGENT",                  // Cursor
  "CODEX_CI", "OPENCODE", "AMP_HOME"
];
```

Si CUALQUIERA está set, los prompts (`prompts.multiselect`) se skippean y se aplica la default selection (`selected: true` para todos los agents detectados). **No es bug**, es behavior intencional para que sesiones agénticas no se cuelguen esperando input.

**Workaround si solo querés Claude Code**: ejecutar desde terminal raw (fuera de la sesión agéntica), o limpiar a mano post-install (lo que hicimos en commit `9a1de60`):

```bash
rm -rf .agents .continue .factory .mcpjam .neovate .roo
# Conservar solo .pi/skills/react-doctor/
```

### 2. Hyphen-aware path comparison (Windows)

El output de react-doctor en Windows usa `\` (e.g. `e2e-integration\fixtures\two-players.ts`), pero los `files` patterns en `react-doctor.config.json` deben usar `/` (forward slash). Path matching internamente normaliza, pero al escribir patterns:

```json
{ "files": ["e2e-integration/fixtures/two-players.ts"] }   // ✓ correcto
{ "files": ["e2e-integration\\fixtures\\two-players.ts"] } // ✗ falla en macOS/Linux
```

### 3. dlx download cada ejecución

`pnpm dlx react-doctor@latest` descarga el package en cada run (≈50 packages, ~5s). Esto añade overhead a hooks pre-commit / CI.

**Workarounds posibles** (no implementados en CryptoDuels):

- Añadir como devDep a `apps/web/package.json`: `pnpm add -D -w react-doctor` (workspace level). `pnpm exec react-doctor` cero overhead.
- Trade-off: ata version del binary al lockfile, requiere PRs para upgrades.
- Decisión actual: `dlx` por ahora, evaluar después de varios ciclos de uso.

### 4. Suspense alrededor de `useSearchParams()`

`apps/web/next.config.mjs` activa **`reactCompiler: true`** (no hay `cacheComponents: true`: verificado 2026-11-18, el flag no existe en el config). La regla `nextjs-no-use-search-params-without-suspense` sigue siendo la que importa y flageaba 4 sites (`DuelContent`, `LiveDuelContent`, `MatchmakingContent`, `LiveMatchmaking`). Si algún día se activa `cacheComponents`, el boundary pasa a ser obligatorio también para datos cacheados y la regla se vuelve más estricta — pero hoy no es el caso.

### 5. Telemetry / share URL

react-doctor por defecto sube un report a `https://www.react.doctor/share?p=...` y muestra un link. Para CryptoDuels (privacy + dev velocity):

- En CI / hooks: pasar `--no-telemetry` explícitamente (`--offline` ya no existe).
- En sesiones agénticas con `CLAUDECODE` set: telemetry **sigue activa** (el auto-apagado solo se dispara con `GITHUB_ACTIONS` / `GITLAB_CI` / `CIRCLECI` / `CI=true`). Si preocupa privacidad, añadir `--no-telemetry` al comando default en SKILL.md.

## Alternativa: ESLint plugin (v0.1.0+)

Desde v0.1.0 (changelog), react-doctor expone sus reglas como ESLint plugin nativo:

```javascript
// eslint.config.js (flat config)
import reactDoctor from "react-doctor/eslint-plugin";

export default [
  reactDoctor.configs.recommended,
  reactDoctor.configs.next,                  // Next.js preset
  reactDoctor.configs["tanstack-query"],     // TanStack Query preset
  // reactDoctor.configs.all,                // todas las reglas
];
```

**Ventajas vs CLI dlx**:

- ✅ Diagnostics inline en VS Code / Cursor / IDE (red squiggles en tiempo real)
- ✅ Pre-commit hook nativo via lint-staged
- ✅ Cero overhead de descarga (eslint ya está local)
- ✅ Integración con `eslint --fix` para reglas auto-fixables

**Tradeoffs vs CLI**:

- ❌ NO incluye dead-code detection (knip) — eso solo CLI
- ❌ NO incluye scoring 0-100 — solo diagnostics
- ❌ Requiere setup ESLint flat config (CryptoDuels NO lo tiene actualmente)
- ❌ Plugin namespace `react-doctor/*` colide con CLI plugin namespace si usás ambos

**Decisión arquitectural pendiente**: ¿migrar a ESLint plugin?

| Pro | Contra |
|-----|--------|
| Inline IDE feedback (game changer DX) | Setup inicial: añadir eslint, eslint-plugin, configurar flat config |
| Pre-commit instantáneo | Pierde scoring (que hoy es nuestro gate) |
| Ya integrado en lint-staged si tuviéramos ESLint | Si CI sigue corriendo CLI, hay duplicación |

**Recomendación**: mantener CLI por ahora (ya funciona, score es nuestro gate). Considerar ESLint plugin como **siguiente paso** cuando el ESLint config se introduzca por otra razón (CryptoDuels eventualmente necesitará linting custom). En ese momento, evaluar si ESLint plugin reemplaza al CLI o coexisten (CLI para CI score, plugin para DX).

## Preguntas frecuentes implícitas

**¿Por qué no soporta `eslint.config.js`?**

oxlint (el motor que react-doctor usa internamente) no puede evaluar JS/TS configs en su `extends`. Solo formatos JSON. Limitation upstream del oxlint, no de react-doctor.

**¿Por qué la primera ejecución da score diferente?**

Si añadís `.eslintrc.json` o `.oxlintrc.json` después del primer scan, `adoptExistingLintConfig: true` (default) merge esas reglas y el score puede bajar (más diagnostics). Para mantener baseline previo, set `adoptExistingLintConfig: false`.

**¿react-doctor reemplaza ESLint?**

No. react-doctor cubre ~152 reglas curadas (incluye reglas de `eslint-plugin-react-hooks` y `jsx-a11y`), pero no es exhaustivo. Reglas custom de proyecto siguen necesitando ESLint o reglas oxlint custom.
