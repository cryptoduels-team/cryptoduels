# Config schema reference

Schema completo de `react-doctor.config.json` extraído de `packages/react-doctor/src/types.ts` upstream (commit `main` 2026-05-08).

## TypeScript shape

```typescript
interface ReactDoctorConfig {
  /** Reglas y archivos a ignorar */
  ignore?: {
    rules?: string[];        // disable rules globally
    files?: string[];        // ignore entire files (glob patterns)
    overrides?: Array<{      // per-file rule disables
      files: string[];       // glob patterns relative to scan root
      rules?: string[];      // rules to disable in those files
    }>;
  };

  /** Behavior overrides (CLI flags equivalentes) */
  lint?: boolean;            // default: true
  deadCode?: boolean;        // default: true
  verbose?: boolean;         // default: false
  diff?: boolean | string;   // false / true / "main" / "<branch>"
  failOn?: "error" | "warning" | "none"; // default: "none"
  customRulesOnly?: boolean; // run ONLY react-doctor/* rules (skip jsx-a11y, react/*, react-hooks-js/*)
  share?: boolean;           // upload to www.react.doctor/share

  /** Design rules — qué components son tratados como text nodes */
  textComponents?: string[]; // e.g. ["Text", "Heading", "Body"] for design-no-three-period-ellipsis

  /**
   * Default: true. Si false → audit mode: ignora todos los
   * `// eslint-disable*`, `// oxlint-disable*`, `// react-doctor-disable*`.
   *
   * File-level ignores (.gitignore, .eslintignore, .oxlintignore,
   * .prettierignore, .gitattributes linguist-vendored/generated)
   * SIEMPRE se respetan independientemente de este flag.
   */
  respectInlineDisables?: boolean;

  /**
   * Default: true. Merge `.oxlintrc.json` o `.eslintrc.json` del scan
   * root (o ancestros hasta `.git` / monorepo root) en el oxlint config
   * generado. Diagnostics de esas reglas cuentan en el score.
   *
   * SOLO funciona con configs JSON. Flat config (`eslint.config.js`),
   * `.eslintrc.{js,cjs}`, y `oxlint.config.ts` son silenciosamente skipped
   * porque oxlint's `extends` no puede evaluar JS/TS.
   *
   * Category-level enables (`"categories": {...}`) NO se respetan —
   * react-doctor desactiva todas las categorías oxlint para mantener
   * el scope curado. Solo rule-level severities pasan.
   */
  adoptExistingLintConfig?: boolean;
}
```

## CryptoDuels: estado actual de configs externos

CryptoDuels NO tiene `eslint.config.js`, `.eslintrc.json` ni `.oxlintrc.json` en ningún workspace. Por tanto:

- `adoptExistingLintConfig: true` (default) **no merge nada externo**.
- El score 74/100 actual proviene **100% del rule set curado de react-doctor**.

Si en el futuro se añade ESLint flat config (`eslint.config.js`), react-doctor seguirá ignorándolo (limitación de oxlint `extends`). Para integrar reglas custom de proyecto, las opciones son:

1. Añadir `.eslintrc.json` (legacy format) con las reglas — automáticamente picked up.
2. Usar el ESLint plugin oficial `react-doctor/eslint-plugin` (v0.1.0+) en `eslint.config.js` (ver `known-issues.md`).
3. Exponer reglas custom como package npm + `extendsPaths` en `ReactDoctorConfig`.

## Inline suppression syntax

Cuando el config-level ignore no escala (FP one-shot), usar comentarios inline. Soportadas desde v0.1.2:

```typescript
// react-doctor-disable-line                    // suprime todas las reglas en esta línea
// react-doctor-disable-line rule-1,rule-2      // solo las listadas
// react-doctor-disable-next-line rule-1        // próxima línea

/* react-doctor-disable-line */                 // forma block (también líneas adyacentes)
/* react-doctor-disable-next-line rule-1 */
```

Forma especial JSX (la única legal dentro de JSX):

```tsx
{/* react-doctor-disable-next-line design-no-three-period-ellipsis */}
<span>Loading...</span>
```

**Limitación conocida** (issue [#159](https://github.com/millionco/react-doctor/issues/159) abierto): comentarios `disable-next-line` apilados se shadow entre sí. Workaround: usar comma-separated rules en una sola línea en lugar de múltiples comentarios.

react-doctor también respeta `// eslint-disable-*` y `// oxlint-disable-*` comments (mismo behavior). Preferimos `// react-doctor-disable-*` para que el rationale sea explícito.

## Variables de entorno

react-doctor detecta el entorno y modifica behavior automáticamente. Listas extraídas de `cli.ts:128-146` (NON_INTERACTIVE_ENVIRONMENT_VARIABLES) y `cli.ts:154` (CI_ENVIRONMENT_VARIABLES, subset para auto-offline) upstream `main`@2026-05-08:

### Auto-skip-prompts (non-interactive)

Si CUALQUIERA de estas variables está set, react-doctor NO muestra prompts (instala/scan en modo silencioso):

```
CI, GITHUB_ACTIONS, GITLAB_CI, BUILDKITE, JENKINS_URL, TF_BUILD,
CODEBUILD_BUILD_ID, TEAMCITY_VERSION, BITBUCKET_BUILD_NUMBER,
CIRCLECI, TRAVIS, DRONE, CLAUDECODE, CLAUDE_CODE, CURSOR_AGENT,
CODEX_CI, OPENCODE, AMP_HOME
```

**Implicación para CryptoDuels**: cuando se ejecuta `pnpm dlx react-doctor@latest install` desde Claude Code, las env vars `CLAUDECODE` y/o `CLAUDE_CODE` están set, por lo que el comando es **no-interactivo por diseño**. Instala para todos los agentes detectados sin preguntar. **No es un bug**, es behavior intencional. Si querés interactividad explícita: ejecutar desde terminal raw fuera de Claude Code, o pasar `--no-yes` (si está soportado por la versión).

### Auto-flip de telemetría en CI (CI proper)

Solo este subconjunto **más restrictivo** auto-desactiva telemetría (no telemetry, no share URL):

```
GITHUB_ACTIONS, GITLAB_CI, CIRCLECI, CI=true
```

Otras vars non-interactive (Jenkins, agentic sessions) **siguen mandando telemetry por defecto**. Pasar `--no-telemetry` explícito para evitarlo en agentic sessions de larga duración.

> **Verificado 2026-11-18 sobre el tarball 0.9.23**: el flag `--offline` ya **no existe** (cero ocurrencias en `dist/`), el sustituto es `--no-telemetry` (o `REACT_DOCTOR_NO_TELEMETRY`). Corrección aplicada: cualquier doc o script que siga pasando `--offline` fallará como opción desconocida.

## Ejemplos

### Ejemplo 1 — Suprimir FP de Playwright en e2e fixtures (CryptoDuels actual)

```json
{
  "$schema": "https://www.react.doctor/schema.json",
  "ignore": {
    "overrides": [
      {
        "files": ["e2e-integration/fixtures/two-players.ts"],
        "rules": ["react-hooks/rules-of-hooks"]
      }
    ]
  }
}
```

### Ejemplo 2 — Audit mode (ignorar suppressions inline para PR review)

```json
{
  "respectInlineDisables": false,
  "failOn": "warning"
}
```

Usar en CI antes de un release: muestra TODA suppression que el equipo añadió. Combinar con el flag `--no-respect-inline-disables` (audit mode) para override one-shot — **no existe** un `--respect-inline-disables` positivo: el respeto de suppressions inline es el default.

### Ejemplo 3 — Solo react-doctor curated (ignorar jsx-a11y / react/* base rules)

```json
{
  "customRulesOnly": true
}
```

Útil si ya tenés ESLint con `eslint-plugin-jsx-a11y` configurado y no querés duplicación.

### Ejemplo 4 — Threshold de score como gate (no soportado nativamente)

`react-doctor` NO tiene config para `minScore`. Para gate por score:

```bash
# bash gate
score=$(pnpm dlx react-doctor@latest apps/web --score)
test "$score" -ge 74 || { echo "Score $score < 74 baseline"; exit 1; }
```

O con `--blocking error` para fallar solo si hay errores (`--fail-on` es alias deprecado):

```bash
pnpm dlx react-doctor@latest apps/web --blocking error
```

## CLI flags completo (verificado contra el tarball 0.9.23 el 2026-11-18)

Fuente primaria: `dist/cli.js` de `react-doctor@0.9.23` (las descripciones entrecomilladas son las del propio binario) + el SKILL.md que embarca el paquete (`version: 1.2.0`).

| Flag | Tipo | Equivalente config | Descripción |
|------|------|---------------------|-------------|
| `[directory]` | positional | — | Scan target (default: cwd) |
| `-v, --version` | bool | — | Print version |
| `--no-lint` | bool | `lint: false` | Skip linting pass (solo dead code) |
| `--no-dead-code` | bool | `deadCode: false` | Skip knip dead code detection |
| `--verbose` | bool | `verbose: true` | Show every rule + per-file details |
| `--score` | bool | — | Output ONLY numeric score (e.g. `74`) |
| `--json` | bool | — | Single JSON report (silences stdout chatter) |
| `--json-compact` | bool | — | JSON report sin pretty-print |
| `-y, --yes` | bool | — | Skip prompts, scan all workspace projects |
| `--full` | bool | overrides `diff` | Skip prompts + always full scan (overrides `diff: true` en config) |
| `--scope <changed\|contextual\|lines\|full>` | string | — | Qué reporta un scan: introducido vs base, contexto de lo editado, sólo líneas, o todo (default `full`) |
| `--project <name>` | string | — | Comma-separated workspace projects |
| `--diff [base]` | bool/string | `diff: …` | Solo files changed vs base (default `main`) |
| `--staged` | bool | — | Solo staged files (pre-commit) |
| `--include-untracked` | bool | — | Incluye no trackeados (requiere `--staged`/`--diff`) |
| `--blocking <level>` | string | `blocking: …` | `error` (default) / `warning` / `none` — nivel que falla CI |
| `--fail-on <level>` | string | `failOn: …` | **[deprecado]** alias oculto de `--blocking` |
| `--warning-exit-code <2-255>` | number | — | Exit code para warnings no bloqueantes (GitLab `allow_failure`) |
| `--baseline <report.json>` | string | — | Compara contra un scan `--json` guardado y reporta sólo lo nuevo |
| `--explain <file:line>` | string | — | Diagnose por qué una rule fired en una línea específica |
| `--why <file:line>` | string | — | Alias de `--explain` (issue [#161](https://github.com/millionco/react-doctor/issues/161) tracking) |
| `--no-respect-inline-disables` | bool | `respectInlineDisables: false` | Audit mode: neutraliza suppressions inline antes del scan |
| `--no-telemetry` | bool | — | Sin telemetría ni share URL (sustituye al difunto `--offline`) |
| `-h, --help` | bool | — | Show help |

**Flags retirados que siguen apareciendo en docs viejas**: `--offline` (→ `--no-telemetry`), `--include-test-stories` (eliminado; no hay sustituto documentado), `--annotations` (no está en 0.9.23), `--respect-inline-disables` (siempre fue default; sólo existe la forma negativa).

## Schema URL

react-doctor expone JSON schema en `https://react.doctor/schema/config.json` (es la ruta que escribe 0.9.23; el archivo del repo apunta a `https://www.react.doctor/schema.json`). Permite autocomplete + validation en VS Code.
