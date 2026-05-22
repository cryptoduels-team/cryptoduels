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

### Auto-flip --offline (CI proper)

Solo este subconjunto **más restrictivo** auto-flippea `--offline` (no telemetry, no share URL):

```
GITHUB_ACTIONS, GITLAB_CI, CIRCLECI, CI=true
```

Otras vars non-interactive (Jenkins, agentic sessions) **siguen mandando telemetry por defecto**. Pasar `--offline` explícito para evitarlo en agentic sessions de larga duración.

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

Usar en CI antes de un release: muestra TODA suppression que el equipo añadió. Combinar con `--respect-inline-disables=false` flag para overrride one-shot.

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

O con `--fail-on error` para fail solo si hay errores:

```bash
pnpm dlx react-doctor@latest apps/web --fail-on error
```

## CLI flags completo (extraído de `cli.ts` upstream)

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
| `--project <name>` | string | — | Comma-separated workspace projects |
| `--diff [base]` | bool/string | `diff: …` | Solo files changed vs base (default `main`) |
| `--staged` | bool | — | Solo staged files (pre-commit) |
| `--offline` | bool | — | Skip telemetry / share URL upload |
| `--fail-on <level>` | string | `failOn: …` | `error` / `warning` / `none` |
| `--annotations` | bool | — | GitHub Actions annotation format |
| `--explain <file:line>` | string | — | Diagnose por qué una rule fired en una línea específica |
| `--why <file:line>` | string | — | Alias de `--explain` (shipped en v0.1.5, issue #161 cerrado) |
| `--respect-inline-disables` | bool | `respectInlineDisables: …` | Override config (audit mode si false) |
| `-h, --help` | bool | — | Show help |

## Per-surface diagnostic controls (v0.2.0+)

v0.2.0 añadió control granular sobre qué reglas aparecen en cada superficie de reporte. Útil para reducir ruido en PR comments sin afectar el score.

```typescript
interface ReactDoctorConfig {
  // ... campos anteriores ...

  /** Override de severidad por regla o categoría, por superficie */
  surfaces?: {
    cli?: SurfaceConfig;
    prComment?: SurfaceConfig;
    score?: SurfaceConfig;
    ciFailure?: SurfaceConfig;
  };
}

interface SurfaceConfig {
  rules?: Record<string, "error" | "warn" | "off">;
  categories?: Record<string, "error" | "warn" | "off">;
}
```

**Rule-family tags** que se pueden usar como categorías: `design`, `react-native`, `server-action`, `test-noise`, `migration-hint`.

**Comportamiento default en v0.2.0**: las reglas de diseño y Tailwind ya están **demoted** de la superficie `prComment` — no aparecen en PR comments a menos que se configuren explícitamente. Siguen contando en el score CLI.

### Ejemplo: suprimir reglas de diseño en PR comments (ya es el default en v0.2.0)

```json
{
  "$schema": "https://www.react.doctor/schema.json",
  "surfaces": {
    "prComment": {
      "categories": {
        "design": "off"
      }
    }
  }
}
```

### Ejemplo: fallar CI solo en errores, pero incluir warnings en score

```json
{
  "failOn": "error",
  "surfaces": {
    "ciFailure": {
      "categories": {
        "design": "off",
        "migration-hint": "off"
      }
    }
  }
}
```

## Schema URL

react-doctor expone JSON schema en `https://www.react.doctor/schema.json` (referenciado vía `$schema` field). Permite autocomplete + validation en VS Code.
