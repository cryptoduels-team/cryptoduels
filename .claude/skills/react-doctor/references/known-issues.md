# Known issues & gotchas

Issues upstream relevantes para CryptoDuels + workarounds + alternativas. Skill actualizada a `v0.2.11` el 2026-05-29; issues re-verificados hasta esa versión.

> Estados de issues verificados contra upstream `main` el 2026-05-29 (v0.2.11). Las fechas estampadas en cada subsección reflejan la última verificación.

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

### #161 — `--why <file:line>` (cerrado, shipped en v0.1.5) — verificado 2026-05-22

`--why` se añadió como alias público de `--explain` en v0.1.5. Ambos funcionan: `--explain <file:line>` y `--why <file:line>`. El flag reference en SKILL.md ya incluye ambos.

### Dead-code (knip) falla silenciosamente en 0.2.x (open, pendiente de reportar upstream) — verificado 2026-05-29 con @0.2.11

En `0.2.x` (incluido `0.2.11`, confirmado en el re-baseline de 2026-05-29), react-doctor aborta el análisis de dead-code con `✖ Dead-code analysis failed (non-fatal, skipping)` y `Note: dead-code checks failed — score may be incomplete`. **No expone la causa** (traga el error de knip). El score resultante NO contabiliza dead-code, así que sale ligeramente inflado.

**knip standalone SÍ funciona**: `cd apps/web && pnpm dlx knip` corre sin problema y reporta unused files/deps/exports. El bug está en cómo `@react-doctor/core` (refactor de 0.2.0) invoca knip internamente, no en knip.

**Workaround actual**: correr `pnpm dlx knip` aparte para el dead-code (ver tabla "When to run" en SKILL.md). Los hallazgos de knip standalone NO aplican los `ignore.overrides` de `react-doctor.config.json`, así que hay que filtrar manualmente los FP ya conocidos (`src/sw.ts` entry del service worker, `buttonVariants`, `MAX_FEE_BPS`, fixtures de test).

**Estado del score**: el baseline actual es `0 reportable issues` (medido con knip skipped). Cuando el bug upstream se corrija, re-baselinar con knip activo y actualizar `## Score floor` en SKILL.md. Pendiente reportar upstream con versión `0.2.11` y el stack trace del error de knip.

## Issues cerrados relevantes

### #113 — oxlint config references `jsx-a11y/no-noninteractive-element-interactions` (closed) — verificado 2026-05-08

Versión 0.0.26 fallaba con "Score not shown — some checks could not complete" porque la regla hardcodeada `jsx-a11y/no-noninteractive-element-interactions` no existía en el oxlint bundleado. **Resuelto en versiones posteriores**. Si aparece error similar tras actualizar, repórtarlo upstream con la versión exacta y el rule name específico.

## Gotchas operacionales

### 1. Install no-interactivo desde Claude Code / Cursor / Codex

`pnpm dlx react-doctor@latest install` instala **silenciosamente para todos los agentes detectados** cuando se ejecuta desde sesiones agénticas. Desde v0.0.45 usa `agent-install` — soporta 54 agentes incluyendo Claude Code, Cursor, Codex, Amp Code, Gemini CLI, OpenCode, Windsurf.

Si CUALQUIERA de las NON_INTERACTIVE_ENVIRONMENT_VARIABLES está set (`CLAUDECODE`, `CLAUDE_CODE`, `CURSOR_AGENT`, `CODEX_CI`, `OPENCODE`, `AMP_HOME`, `CI`, `GITHUB_ACTIONS`, etc.), los prompts se skippean y se instala para todos los agentes detectados. **No es bug**, es behavior intencional.

**Workaround si solo querés Claude Code**: ejecutar desde terminal raw (fuera de la sesión agéntica), o limpiar a mano post-install (lo que hicimos en commit `9a1de60`):

```bash
rm -rf .agents .continue .factory .mcpjam .neovate .roo
# Conservar solo .claude/skills/react-doctor/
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

### 4. `cacheComponents: true` + dynamic Suspense

CryptoDuels tiene `cacheComponents: true` en `next.config.ts`. La regla `nextjs-no-use-search-params-without-suspense` se vuelve **más estricta** porque PPR con cache requiere boundary explícito. Verifying con scan post-config: la regla sigue flageando los 4 sites originales (`DuelContent`, `LiveDuelContent`, `MatchmakingContent`, `LiveMatchmaking`).

### 5. Telemetry / share URL

react-doctor por defecto sube un report a `https://www.react.doctor/share?p=...` y muestra un link. Para CryptoDuels (privacy + dev velocity):

- En CI / hooks: pasar `--offline` explícitamente.
- En sesiones agénticas con `CLAUDECODE` set: telemetry **sigue activa** (auto-offline solo se dispara con `GITHUB_ACTIONS` / `GITLAB_CI` / `CIRCLECI` / `CI=true`). Si preocupa privacidad, añadir `--offline` al comando default en SKILL.md.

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

**Presets disponibles** (v0.2.0+): `recommended`, `next`, `react-native`, `tanstack-start`, `tanstack-query`, `all`.

**Peer dep**: `eslint-plugin-react-hooks@^6 || ^7` (opcional). La v7 está confirmada en producción (2026). React Compiler rules (`react-hooks-js/*` en CLI findings) llegan de esta dependencia. Si no está instalada, react-doctor la skipea en lugar de crashear (desde v0.0.46). Ver tabla completa de reglas del compilador en `rule-mapping.md`.

## Preguntas frecuentes implícitas

**¿Por qué no soporta `eslint.config.js`?**

oxlint (el motor que react-doctor usa internamente) no puede evaluar JS/TS configs en su `extends`. Solo formatos JSON. Limitation upstream del oxlint, no de react-doctor.

**¿Por qué la primera ejecución da score diferente?**

Si añadís `.eslintrc.json` o `.oxlintrc.json` después del primer scan, `adoptExistingLintConfig: true` (default) merge esas reglas y el score puede bajar (más diagnostics). Para mantener baseline previo, set `adoptExistingLintConfig: false`.

**¿react-doctor reemplaza ESLint?**

No. react-doctor cubre ~152 reglas curadas (incluye reglas de `eslint-plugin-react-hooks` y `jsx-a11y`), pero no es exhaustivo. Reglas custom de proyecto siguen necesitando ESLint o reglas oxlint custom.
