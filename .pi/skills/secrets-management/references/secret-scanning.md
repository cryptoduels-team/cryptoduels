# secrets-management — material de referencia

## Secret Scanning

### Vercel Secret Scanning & Auto-Revocation (2026)

Vercel ahora **auto-revoca** credenciales API expuestas en repos publicos de GitHub, gists y paquetes npm. Nuevos formatos de token con prefijos identificables: `vcp` (personal), `vci` (integration), `vca` (app access), `vcr` (refresh), `vck` (API keys). Tokens expuestos se revocan automaticamente y se notifica al usuario via dashboard.

### GitHub Push Protection (expandido Aug 2026)

GitHub Push Protection bloquea pushes que contienen secrets detectados. Habilitado por defecto en repos publicos.

**Aug 7, 2026 — cobertura expandida automaticamente:**
- Nuevos detectores se aplican como push protection de forma automatizada — ya NO requieren config manual
- Nuevos formatos detectados: **Lovable Labs partner tokens**, tokens expansivos de CI/CD, y patterns adicionales
- El "default coverage" crece sin que el repo owner tenga que activar nada

**Recomendacion para CryptoDuels:**
- Verificar periodicamente en Settings > Code security > Push protection — ver que detectores activos
- Activar en repos privados SIEMPRE (no esperar a que sea publico)
- Si un push es bloqueado, revisar el alert y rotar el secret expuesto

### Escaneo de logs de Actions, on-demand y detector Cloudflare (Nov 2026)

**1. Logs de GitHub Actions (preview, 9-nov-2026).** Al terminar un workflow run, GitHub escanea sus logs buscando provider patterns; la alerta aparece en la lista de secret scanning del repo con enlace al log, corre validity checks de los tipos soportados y sobrevive al borrado del log. Requisitos y límites: solo **Enterprise Cloud** con **GitHub Secret Protection** o **Advanced Security** (incluye data residency en GHE.com, no GHES); off por defecto — se activa en enterprise settings > Policies > Advanced Security, dropdown *All repositories*, y solo aplica a repos con secret scanning habilitado bajo esa licencia. Sin backfill (solo runs posteriores a la activación), y **no** detecta patrones genéricos, patrones custom, secretos detectados por IA ni los ya enmascarados por Actions. Sin notificaciones durante la preview: hay que mirar la lista de alertas a mano.

> Fuente: github.blog/changelog/2026-11-09-secret-scanning-detects-secrets-in-github-actions-workflow-logs

**2. On-demand en la review de seguridad de Copilot (17-nov-2026).** El especialista de security review de Copilot ejecuta los detectores de GitHub junto a su detección LLM (500+ tipos via 150+ partners). Off por defecto: se habilita por repo en Settings > Copilot > Code review > Secret scanning. Superficies: Copilot CLI y app (`/security-review` o delegar al agente `security-review`), Copilot SDK (`session.rpc.tasks.startAgent` con `agentType: "security-review"`, útil para que un agente pida la revisión antes de devolver cambios) y Copilot code review.

> Fuente: github.blog/changelog/2026-11-17-secret-scanning-on-demand-for-developers-and-agents

**3. Detector de Cloudflare service tokens (12-nov-2026).** Tipo `cloudflare_access_service_token`. Los partner secrets encontrados en repos públicos se reportan automáticamente al emisor; los *user secrets* generan alerta en repos públicos y privados. Aquí es N/A mientras no haya Cloudflare Access delante de Vercel ni del worker.

> Fuente: github.blog/changelog/2026-11-12-secret-scanning-adds-a-detector-for-cloudflare

**Checklist si el repo se vuelve público** (hoy `cryptoduels-team/cryptoduels` es privado y ningún workflow usa `pull_request_target`):

1. Evaluar las reglas de *workflow execution protections* en modo evaluación antes del 2026-12-02 y leer qué runs habrían sido bloqueados.
2. Si algún workflow necesita `pull_request_target`, permitirlo por **workflow file targeting** en la Actions event policy — nunca por glob.
3. Recordar por qué existe la regla: `pull_request_target` corre en el contexto del repo base **con acceso a sus secrets**; si ejecuta código del fork, el fork se lleva el pipeline (vector de CVE-2026-45321, ver Wave 4).

> Fuente: github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2 (aplica a repos públicos en Free, Team y Enterprise Cloud; no GHES)

### Estrategia dual recomendada (2026): Gitleaks + TruffleHog

Ambas son OSS y se complementan:

| Tool | Fortaleza | Debilidad | Donde usar |
|---|---|---|---|
| **Gitleaks** | Sub-segundo, 150+ rules, regex puro, SARIF output (GitHub Advanced Security) | Sin verificacion de credencial viva, no escanea Docker/S3 | **Pre-commit hook + CI diff** |
| **TruffleHog** | 800+ verifiers (auth real contra el provider), cobertura amplia (Slack, Docker, S3, gists, Driftwood para keys privadas vs GitHub/TLS) | Lento (minutos-horas en full scan) | **CI scheduled (semanal) + PR scan con --since-commit** |

> **Insight clave**: TruffleHog **verifica** que el secret esta vivo (hace una llamada read-only al provider). La mayoria de secrets en commits viejos ya estan revocados — solo importan los vivos. Cambia la economia de remediacion.

> **TruffleHog v3.97.2+** (Sep 2026): nuevo detector **AWS Secrets Manager** como source type — valida credenciales AWS directamente contra el servicio. Tambien: Weights and Biases V2, Jenkins source enumeration, retry git clone on secondary rate limit. Actualizar de v3.88.0 a v3.97.4 en workflows CI.

### Betterleaks (May 2026 — emergente, NO production aun)

El **creador original de Gitleaks** lanzo **Betterleaks** como nuevo scanner OSS, sponsorizado por Aikido (security startup). Promete:
- Deteccion mas rapida que Gitleaks
- Validacion flexible (estilo TruffleHog pero opcional)
- Workflows AI-agent-ready (para asistentes de codigo que generan secrets accidentalmente)

**Estado para CryptoDuels**: NO adoptar todavia — recien lanzado, sin track record. **Mantener Gitleaks + TruffleHog**. Re-evaluar en refresh de 2026-08 si Betterleaks suma adopcion seria y la API se estabiliza. La senal a vigilar: si los ataques via codigo generado por AI (secrets hardcoded por LLMs en PRs) crecen, su nicho cobra sentido.

### Pre-commit Hook (Gitleaks — speed)

```bash
#!/usr/bin/env node
// .husky/pre-commit.mjs (Windows-friendly, ver nota Husky abajo)
import { execSync } from "node:child_process";

try {
  execSync("gitleaks protect --staged --redact --verbose", { stdio: "inherit" });
} catch {
  console.error("Secret detected! Commit blocked.");
  process.exit(1);
}
```

`.gitleaks.toml` minimo:

```toml
[extend]
useDefault = true

[allowlist]
description = "Test fixtures and examples"
paths = ['''.*\.example$''', '''docs/.*''']
```

### CI/CD Secret Scanning (TruffleHog — verificacion)

```yaml
# .github/workflows/secret-scan.yml
name: secret-scan
on:
  pull_request:
  schedule:
    - cron: '0 6 * * 1'  # Lunes 06:00 UTC — full history scan

jobs:
  scan-pr:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7.0.1
        with: { fetch-depth: 0 }
      - name: TruffleHog PR diff
        uses: trufflesecurity/trufflehog@v3.97.4
        with:
          base: ${{ github.event.pull_request.base.sha }}
          head: ${{ github.event.pull_request.head.sha }}
          extra_args: --only-verified

  scan-history:
    if: github.event_name == 'schedule'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7.0.1
        with: { fetch-depth: 0 }
      - name: TruffleHog full history (verified only)
        uses: trufflesecurity/trufflehog@v3.97.4
        with:
          extra_args: --only-verified --no-update
```

> `--only-verified` evita ruido — solo reporta secrets que el verifier confirmo activos contra el provider.

### Secret scanning extended metadata + multipart validation (Jul 7, 2026)

GitHub now surfaces enriched metadata for supported secret types: owner, creation/expiry dates, project context — surfacing across alert list filters, webhooks, and REST API. Some secret types now use **multipart validators** that combine key credentials with supplementary metadata (e.g., Alibaba Cloud key + host pair, Databricks token + workspace URL, Azure key + endpoint). Use `--extended-metadata` with TruffleHog for deeper validation against supported providers.

### Secret scanning custom patterns via REST API (Jul 13, 2026, GA)

GitHub now exposes full CRUD for secret scanning custom patterns via REST API at repo, org, and enterprise levels:

```bash
# List custom patterns
curl -L -H "Authorization: Bearer $GITHUB_TOKEN" \
  "https://api.github.com/repos/{owner}/{repo}/secret-scanning/custom-patterns"

# Create a pattern
curl -L -X POST -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/{owner}/{repo}/secret-scanning/custom-patterns" \
  -d '{
    "pattern": "cryptoduels-api-[a-zA-Z0-9]{32}",
    "name": "CryptoDuels API key",
    "secret-type": "cryptoduels-api-key",
    "url": "https://docs.cryptoduels.gg/api-keys",
    "scope": "repository"
  }'

# Update a pattern
curl -L -X PATCH -H "Authorization: Bearer $GITHUB_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/{owner}/{repo}/secret-scanning/custom-patterns/{pattern_id}" \
  -d '{"pattern": "...", "name": "Updated name"}'

# Delete a pattern
curl -L -X DELETE -H "Authorization: Bearer $GITHUB_TOKEN" \
  "https://api.github.com/repos/{owner}/{repo}/secret-scanning/custom-patterns/{pattern_id}"
```

Dry runs and publish steps remain UI-only. Useful for CryptoDuels: add custom patterns for `OPERATOR_PRIVATE_KEY`, Railway sealed variable names, and any service-specific API key format that Gitleaks/TruffleHog default rules miss.

**Updates GHES 3.23 / cloud (release notes, Nov 2026):**

- `exclude_secret_types` — excluir tipos de secret del alcance de un patrón custom (evita dobles alertas cuando el patrón solapa un detector estándar).
- Campo `secret_category` en las alertas vía REST API — agrupa la alerta por categoría, útil para filtrar triage en scripts.
- Nuev reason de dismiss: **"Mitigated"** — ahora se distingue entre "no es un secret", "ya rotado" y "mitigado" (el valor sigue vivo pero el riesgo queda cubierto por otro control). Útil para el caso "rotado inmediatamente, alerta histórica queda".
- Nuevos detectores por proveedor: APIclub, Mistral, PostHog, Resend, VolcEngine. **N/A para CryptoDuels** — ninguno de esos proveedores está en el stack; solo relevante si alguno aparece en `docs/dependencies.md`.
- Detección IA de secretos no estructurados air-gapped (preview GHES) — **N/A**: repo privado en plan Free/Team, y el control que sí cubre aquí es el de siempre: **no imprimir nunca un secret** (ver *Cobertura de secret scanning* en SKILL.md).

> Fuente: [GHES 3.23 release notes — Secret scanning](https://docs.github.com/en/enterprise-server@3.23/admin/release-notes).

### Agentic autofix for code scanning alerts (Jul 10, 2026 — public preview)

GitHub Copilot can now assign code scanning alerts and autonomously generate, validate, and submit a fix via PR:

1. Assign alert → `copilot-swe-agent[bot]` explores affected files
2. Generates proposed fix
3. Re-runs CodeQL to validate fix closes alert
4. Opens draft PR with fix summary + validation steps

**Requirements**: GitHub Code Security/Advanced Security + Copilot license with cloud agent enabled. Consumes **AI Credits** + GitHub Actions minutes. Replace free "Generate Fix" button with "Assign to Copilot" for any code scanning alert.

For CryptoDuels: can be used on CI-integrated code scanning alerts (e.g., Secretlint misconfig, CSP misconfiguration alerts). Cost-controlled per-alert — not bulk-triggered.

### Code scanning AI security detections on PRs (Jul 14, 2026 — public preview)

Code scanning now surfaces AI-powered security detections on pull requests for languages/frameworks beyond CodeQL's built-in support. Detections are labeled with `AI` in PR checks. Informational only — do not block merges. Requires Enterprise policy approval + CodeQL default analysis enabled.

**For CryptoDuels**: enable on `apps/web/` (TSX/Tailwind CSP patterns) and `apps/worker/` (Node.js security patterns) as a supplementary scanning layer alongside Gitleaks/TruffleHog.

### Customize code scanning default setup at scale (Aug 4, 2026)

GitHub permite customizar el code scanning default a escala (org/enterprise level):
- Configurar code scanning defaults via **Organization Security Config** sin necesitar el repo owner
- Habilitar/deshabilitar analyzers por tipo de lenguaje en toda la org
- Configurar default code scanning queries via **Security events** settings
- Ideal para orgs con muchos repos que necesitan security scanning consistente

**Para CryptoDuels**: si se multiplica el numero de repos publicos, usar Organization Security Config para mantener code scanning habilitado consistentemente sin depender de cada repo owner para habilitarlo manualmente.

## npm v12 — install-time security defaults (Jul 8, 2026, GA)

npm v12 GA turns on strict install-time security defaults — critical for CI pipelines where dependency scripts run automatically:

| Default | Old behavior | New behavior |
|---------|-------------|-------------|
| `allowScripts` | runs on install | **off** — lifecycle scripts (`preinstall`, `install`, `postinstall`) and implicit `node-gyp` blocked |
| `--allow-git` | resolves git deps | **`none`** — git dependencies must be explicitly allowed |
| `--allow-remote` | resolves remote URLs | **`none`** — remote URL dependencies blocked |

**Migration for CryptoDuels (pnpm workspace)**:

pnpm is our package manager — it has its own `ignore-scripts` configuration, which provides comparable protection by default. However, if the monorepo ever migrates or if anyone uses npm within workspaces:

```bash
# Check which packages have lifecycle scripts
npm ls --all 2>/dev/null | grep -i "postinstall\|install\|preinstall"

# Approve specific scripts explicitly
npm approve-scripts --allow-scripts-pending

# The resulting allowlist goes in package.json
```

**2FA-bypass GAT deprecation** (Jul 8, 2026 — rollout Aug 2026 for account changes; Jan 2027 for publishing):

npm granular access tokens with 2FA-bypass **will stop skipping 2FA** for account/organization/package management, and **will lose direct publishing** — publishing surface reduced to read + staged publish requiring human 2FA approval.

**CryptoDuels impact**: if using 2FA-bypass tokens for CI publishing (e.g., npm publish via CI), migrate to **trusted publishing (OIDC)** or **staged publishing** with human approval.

## Wave 4 — CVE-2026-45321 (Mini Shai-Hulud, 2026-05-11)

### Cadena de ataque (nuevo vector — OIDC extraction)

El ataque de TeamPCP del 11 de mayo de 2026 es cualitativamente diferente de las oleadas anteriores. **No robo credenciales npm** — las uso sin necesidad.

1. **Pwn Request via `pull_request_target`**: el atacante abrio un PR desde un fork. El workflow `pull_request_target` ejecuto codigo del fork (error de configuracion clasico). Ese codigo **enveneno la cache de GitHub Actions** con un pnpm store malicioso.
2. **Cache poisoning cross-boundary**: cuando maintainers legitimos hicieron merge a `main`, el workflow de release **resto la cache envenenada**.
3. **OIDC token extraction desde memoria del runner**: los binarios controlados por el atacante leyeron `/proc/<pid>/mem` del proceso Actions y extrajeron el token OIDC **de la RAM del runner en ejecucion**. Con ese token publicaron directamente los paquetes maliciosos usando la identidad OIDC legitima de TanStack.

> **El dato que lo cambia todo**: los 84 paquetes maliciosos tienen **SLSA Build Level 3 provenance VALIDO**. `npm audit signatures` pasa. La provenance sola ya NO es señal de confianza.

### Impacto en CryptoDuels

**Status: NO AFECTADO** (verificado 2026-05-16 contra GHSA-g7cv-rxg3-hmpx).

Las familias `@tanstack/*` instaladas en el proyecto son TODAS confirmadas CLEAN por el advisory:

| Paquete | Familia | Status |
|---------|---------|--------|
| `@tanstack/react-query` | `query*` | CLEAN |
| `@tanstack/react-query-devtools` | `query*` | CLEAN |
| `@tanstack/react-table` | `table*` | CLEAN |
| `@tanstack/react-virtual` | `virtual*` | CLEAN |

Solo afectadas las familias **`router*` / `react-router*` / `react-start*` / `solid-router*` / `vue-router*`** — CryptoDuels no usa ninguna. Confirmado via `grep "react-router\|react-start\|@tanstack/router" pnpm-lock.yaml` → 0 matches (sin dependencias directas ni transitivas).

Si en un futuro PR se anade alguna dependencia router/start de TanStack: bloquear hasta verificar contra el postmortem oficial (https://tanstack.com/blog/npm-supply-chain-compromise-postmortem) y pinear a version publicada **antes** del 2026-05-11 19:20 UTC o **despues** del 2026-05-12.

### Hardening `pull_request_target` (obligatorio)

```yaml
# NUNCA hacer esto:
on:
  pull_request_target:
jobs:
  build:
    steps:
      - uses: actions/checkout@v7.0.1  # → ejecuta codigo del fork con permisos del repo base
```

```yaml
# Correcto — separar lectura de ejecucion:
on:
  pull_request_target:
jobs:
  build:
    permissions:
      contents: read
      # NUNCA: id-token: write en workflows que ejecutan codigo de forks
    steps:
- uses: actions/checkout@v7.0.1
          with:
            ref: ${{ github.event.pull_request.head.sha }}
            persist-credentials: false
      # Nunca ejecutar scripts del PR sin review previo
```

> Regla simple: si el workflow usa `pull_request_target` Y hace checkout del código del fork Y tiene `id-token: write` — es vulnerable.

### Cooldown post-Wave 4

**14 dias** (expiro 2026-05-25). El cooldown ya no es obligatorio — los workflows deshabilitados pueden reintroducirse. **Pero el hardening de `pull_request_target` sigue vigente**: si algun workflow usa `pull_request_target` + `id-token: write` + checkout del fork, es vulnerable.

### Anti-patterns — Secrets Management

| Anti-pattern | Consecuencia | Correccion |
|---|---|---|
| Commitear `.env` (con valores reales) | Secret en git history para siempre | `.gitignore` con `**/.env*` + pre-commit gitleaks |
| Reusar mismo secreto entre entornos (dev/staging/prod) | Compromiso de un env expone todos | Secret distinto por entorno, siempre |
| No rotar después de exposicion conocida | Ventana de ataque indefinida | Rotacion inmediata — no esperar el ciclo |
| `OPERATOR_PRIVATE_KEY` en GitHub Secrets | Expuesto en CI innecesariamente | Solo Railway, nunca CI |
| Confiar en SLSA provenance post-Wave 4 | Malware con provenance valida | SLSA + hash pin + audit manual |
| `pull_request_target` + `id-token: write` + checkout fork | OIDC token extraction desde memoria | Separar trust boundary — ver hardening arriba |
| Unlimited approval sin multi-sig backup | Perdida irreversible si se rota sin backup | Multi-sig Gnosis Safe como fallback (`gnosis-safe-multisig`) |
| npm v12 `allowScripts` default on + postinstall hook | Dependency supply chain compromise en CI | `--allow-scripts=package:cmd` + `npm approve-scripts` review |
| 2FA-bypass GAT para CI publishing | Sep 2026: pierde capacidad de account mgmt; Jan 2027: pierde publish directo | Trusted publishing OIDC o staged publishing |

## CI Artifacts — Nunca confes en ellos (CRITICO)

### El caso Toradex (Jul 17, 2026)

Una empresa llamada Toradex tuvo un **Docker Hub PAT leakado via GitLab CI artifacts**. El token estaba en un script de deploy que se ejecuta en GitLab CI, y el **artifacts del pipeline fue descargable publicamente**. El masking de GitLab (que oculta secretos en logs visibles del pipeline) — **NO se aplica a artifacts descargables**.

### La regla (aplicable a GitHub Actions TAMBIEN)

> **El masking de secretos aplica solo a logs en vivo del pipeline. NO a artifacts descargables.**

GitHub Actions, GitLab CI, CircleCI, Jenkins — todos tienen logs con masking activado. Pero los artifacts generados por el workflow (tarballs, logs como archivo descargable, build outputs, test reports) estan disponibles para cualquier persona con acceso al repo.

### Reglas para CryptoDuels

1. **NUNCA** hacer artifacts descargables de logs que contengan env vars o logs con secrets (Gitleaks/TruffleHog output)
2. **Limitar scope de GitHub Secrets** en `workflow_dispatch` y `pull_request` events (por defecto `read`, NUNCA `write` a menos que el step lo requiera explicitamente)
3. **Escaneo de artifacts**: `trufflehog filesystem .github/artifacts --only-verified` antes de publicar
4. **NUNCA** hacer artifacts de `.env` files, `.env.backup`, `dump.env` o logs con valores revelados
5. **Eliminar automaticamente artifacts** despues de CI (no guardarlos en el repo indefinidamente)

### Extended Metadata Triaging (May 2026 — GitHub)

GitHub ahora expone owner, creation/expiry dates, y project context para tipos de secret soportados directamente en alerts. **Prioridad de triage antes de rotar:**

1. Secret **expirado** — no rotar, solo eliminar del alert
2. Secret **creado hace < 30 dias** — prioridad ALTA, rotar dentro de 24h
3. Secret sin expiry + usado en CI — prioridad media (solo lectura probablemente)
4. Secret usado en artifact descargable — prioridad CRITICA, rotar inmediatamente

> `--extended-metadata` de TruffleHog (desde Jul 7, 2026) expone los mismos datos que GitHub: owner, creation/expiry, project context

## Supply Chain Security — August 2026 Updates

> **SLSA v1.2 — Approved, con Source Track (L2/L3)**: la spec v1.2 pasó a estado Approved y su Source Track cubre los niveles L2/L3 (verificación del origen del código junto a la del build). No cambia la lección de Wave 4: un build con provenance válida L3 puede ser malware — SLSA sigue siendo señal necesaria, no suficiente.
> Fuente: [SLSA v1.2 — What's new](https://slsa.dev/spec/v1.2/whats-new).

### npm publish-time malware scanning (Jul 28, 2026 — en progreso)

npm ahora escanea paquetes **antes de que estén disponibles para instalacion**. Nueva capa de seguridad post-Wave 4:

- Empaques se escanean automaticamente al publicar — delay típico **~5 min**, hasta **~15 min** en picos
- Durante el escaneo: `npm deprecate` y `npm unpublish` NO funcionan hasta que el paquete esté disponible
- `npm dist-tag` si funciona mientras el escaneo está pendiente
- Si un paquete es bloqueado: el publicador recibe notificacion con opcion de apelacion
- Acciones severas posibles contra las cuentas de mantenedores

**Requerimiento de metadata dual-use** (Jul 28, 2026):
- Nuevo campo `contentPolicy` en `package.json` para declarar contenido de uso dual (seguridad-relevante que puede parecer malware)
- Archivo obligatorio `DISCLOSURE` en la raiz del paquete — texto libre describiendo funcionalidad dual y uso legitimo
- **2FA-enforced publishing**: paquetes dual-use requieren 2FA (OIDC, interactive session, o staged publishing)
- La declaracion es persistente — no se puede remover en versiones posteriores

> Para CryptoDuels: si en el futuro publicamos paquetes npm, verificar que no se marquen como dual-use. Nuestro caso es una plataforma web, no publish de paquetes npm, pero la regla aplica a cualquier dependencias que instalamos.

### GitHub Actions — holds for malicious workflows (Jul 28, 2026)

GitHub Actions ahora **retiene workflows potencialmente maliciosos para aprobacion manual**. Diferente de `pull_request_target` hardening:

- GitHub detecta automaticamente patrones sospechosos en workflows (dependencias nuevas de paquetes comprometidos, scripts que acceden a secrets, comandos de C2)
- El workflow se **retiene** hasta que un maintainer lo apruebe manualmente
- No es un bloqueo — es un hold que requiere accion humana
- Reduce la ventana de ataque de supply chain via CI

> Para CryptoDuels: si un workflow falla con "held for approval", revisar el motivo en el dashboard de Actions y aprobar/rechazar manualmente.

### Dependabot default package cooldown (Jul 14, 2026)

Dependabot ahora aplica **cooldown automatico** a actualizaciones de paquetes vulnerables a supply chain:

- Cuando un paquete tiene un advisory de supply chain activo, Dependabot **no crea PRs de actualizacion** hasta que el cooldown expire
- Previene que Dependabot actualice a versiones que aún pueden estar comprometidas
- El cooldown es configurable por tipo de dependencia

> Para CryptoDuels: si Dependabot deja de crear PRs de actualizacion, verificar si hay un cooldown activo por supply chain advisory.

### Anti-patterns actualizados — Supply Chain (Aug 2026)

| Anti-pattern | Consecuencia | Correccion |
|---|---|---|
| npm malware scan pending + `npm deprecate` | Comandos fallan hasta que el paquete esté disponible | Esperar el delay (~5-15 min) o verificar status en npm dashboard |
| Ignorar "held for approval" en GitHub Actions | Workflow no se ejecuta — CI roto | Revisar y aprobar/rechazar manualmente en Actions dashboard |
| Dependabot PRs de actualizacion detenidos | No se actualizan dependencias vulnerables | Verificar cooldown activo por supply chain advisory |
| Publicar paquetes npm sin `contentPolicy` (dual-use) | Publicacion bloqueada por npm T&S | Declarar `contentPolicy` + `DISCLOSURE` + 2FA-enforced publishing |
| `pull_request_target` + `id-token: write` + checkout fork | OIDC token extraction desde memoria (Wave 4) | Separar trust boundary — ver hardening arriba |
| npm v12 `allowScripts` default on + postinstall hook | Dependency supply chain compromise en CI | `--allow-scripts=package:cmd` + `npm approve-scripts` review |
| 2FA-bypass GAT para CI publishing | Sep 2026: pierde account mgmt; Jan 2027: pierde publish directo | Trusted publishing OIDC o staged publishing |

## Pin to Digests — Prevenir Supply Chain Poisoning (2026)

> **"Pin to digests, no tags."** Canonicalizacion de references es la unica forma 100% de prevenir supply chain poisoning via dependency updates.

### Workflow lockfiles + artifact attestations (mecanismo estándar de GitHub, 2026)

GitHub documenta ahora dos mecanismos como el estándar de fijación en Actions: **workflow lockfiles** (fijar las actions que usa cada workflow por hash, análogo al lockfile de dependencias) y **artifact attestations** (attestación de los artifacts generados). Para este repo — donde hoy la fijación real es mínima porque la CI solo corre gitleaks por schedule — es la vía correcta cuando la CI se reactive: fijar `actions/checkout` y `trufflesecurity/trufflehog` por lockfile en vez de tags sueltos, y verificar la attestation de cualquier artifact antes de consumirlo (complemento, no sustituto, de *CI Artifacts — Nunca confíes en ellos* arriba).

> Fuente: [GitHub Docs — Secure your workflows](https://docs.github.com/en/actions/how-tos/secure-your-work).

### Por que los tags son inseguros

Los tags de Docker, npm, y otros providers son **moviles** — un attacker puede rebasar el tag `v3.97.4` de un paquete compromised. Un digest `sha256:<hash>` es **inmutable** — una vez publicado, el mismo hash no puede cambiar.

### Docker (actions/checkout, trufflehog, etc.)

```yaml
# NO hacer esto — tag movable:
- uses: trufflesecurity/trufflehog@v3.97.4

# Hacer esto — digest inmutable:
- uses: actions/checkout@v7.0.1
  with:
    repo-token: ${{ secrets.GITHUB_TOKEN }}
- run: docker pull sha256:f7b5790b1f8e... # verify digest before use
```

### npm (pnpm workspace de CryptoDuels)

pnpm tiene **fingerprint-lockfile** por defecto — los locks de paquetes ya son inmutables una vez generados. Pero al **verificar** un paquete antes de instalar:

```bash
# Verificar hash de npm package antes de instalar
pnpm add --lockfile-only <package>
# Luego verificar en pnpm-lock.yaml que el hash de integrity no cambió

# O verificar con npm directly:
npm pack <package>@<version> --dry-run && shasum -a 256 <package.tgz>
```

### Para CryptoDuels (checklist post-merge de cambios de accion):

Despues de un `pnpm up` o update de dependencias en `devDependencies`:

| Verificacion | Comando |
|---|---|
| Integrity hashes inmutables en pnpm-lock.yaml | `diff pnpm-lock.yaml.old pnpm-lock.yaml` — verificar `integrity` no cambio |
| Nuevo paquete tiene `dist.integrity` con `sha512` | `cat pnpm-lock.yaml \| grep -A2 "integrity: sha512"` |
| No se aadieron scripts en postinstall | `grep -B5 "postinstall" pnpm-lock.yaml` |

## Related Skills

| Necesidad | Skill |
|---|---|
| CI/CD workflows que consumen secrets | `github-actions-templates` |
| OWASP A04 — Cryptographic failures, secret leaks | `vulnerability-scanner` |
| Operator private key — gestion segura en worker | `operator-wallet-management` |
| SIWE session tokens — generacion y rotacion | `siwe-authentication` |
| Variables de entorno en monorepo Turborepo | `turborepo-monorepo` |
| Deployment en Railway (OPERATOR_PRIVATE_KEY) | `railway-general-knowledge` |

> Verificado: 2026-11-24 — Fuentes Nov 2026 (late): docs.github.com/en/enterprise-server@3.23/admin/release-notes (secret_category, exclude_secret_types, dismiss Mitigated, detectores APIclub/Mistral/PostHog/Resend/VolcEngine), slsa.dev/spec/v1.2/whats-new (SLSA v1.2 Approved, Source Track), docs.github.com/en/actions/how-tos/secure-your-work (workflow lockfiles + artifact attestations), blog.railway.com/p/incident-report-october-security-incident (escala del incidente Oct 21). Fuentes Nov 2026: github.blog/changelog/2026-11-09-secret-scanning-detects-secrets-in-github-actions-workflow-logs, github.blog/changelog/2026-11-17-secret-scanning-on-demand-for-developers-and-agents, github.blog/changelog/2026-11-12-secret-scanning-adds-a-detector-for-cloudflare, github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2, railway.com/changelog/2026-10-23-october-21-security-incident. Fuentes Oct 2026: github.blog/changelog/2026-10-05-secret-scanning-adds-detectors-for-lovable-supabase-and-more (Oct 5), github.blog/changelog/2026-10-02-stateless-github-app-installation-tokens-rolled-out (Oct 2), github.blog/changelog/2026-10-02-unvalidated-npm-trusted-publishing-configurations-now-expire (Oct 2), github.blog/changelog/2026-10-02-npm-staged-publishing-now-supports-creating-new-packages (Oct 2), github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates (Sep 3), github.blog/changelog/2026-08-18-credential-revocation-and-deauthorization-by-token-type (Aug 18), github.blog/changelog/2026/08/11-secret-scanning-coverage-updates (Aug 7), github.blog/changelog/2026/08/04-customize-code-scanning-default-setup (Aug 4), github.blog/changelog/2026/07/28-npm-publish-time-malware-scanning (Jul 28), github.blog/changelog/2026/07/28-github-actions-holds-malicious-workflows (Jul 28), trufflesecurity/trufflehog/releases/tag/v3.97.4 (Sep 2026 — AWS Secrets Manager detector, Weights and Biases V2, Jenkins source enumeration), blog.trufflesecurity.com/rubygems-cache-vulnerability (Jul 17), blog.trufflesecurity.com/dockerhub-pat-gitlab-ci-artifact (Jul 17), github.blog/changelog/2026/07/14-dependabot-version-updates-default-cooldown (Jul 14), github.blog/changelog/2026/07/10-agentic-autofix-code-scanning (Jul 10), github.blog/changelog/2026/07/14-code-scanning-ai-security-detections (Jul 14), github.blog/changelog/2026/07/13-create-and-manage-secret-scanning-custom-patterns (Jul 13), github.blog/changelog/2026/07/08-npm-install-security-gat-bypass2fa (Jul 8), github.blog/changelog/2026/07/07-secret-scanning-extended-metadata (Jul 7), github.blog/changelog/2026/07/07-secret-scanning-multipart-validation (Jul 7), github.blog/changelog/2026/07/01-secret-scanning-public-monitoring (Jul 1), github.blog/changelog/2026/07/01-secret-scanning-asana-ibm-messagebird-validators (Jul 1), github.blog/changelog/2026/05/11-mini-shai-hulud (Wave 4), vercel.com/docs/environment-variables/sensitive-environment-variables (Jun 3), docs.github.com/actions/security/using-secrets-in-github-actions. Verificacion previa 2026-09-22 (secret scanning push protection auto-expansion, Oct 5). Verificacion previa 2026-09-08 (TruffleHog v3.97.4 bump, vulnerability-alerts:read permission). Verificacion previa 2026-08-25 (credential revocation by token type, Aug 18). Verificacion previa 2026-08-18 (credential revocation by token type, Aug 18). Verificacion previa 2026-08-11 (secret scanning coverage updates, Aug 7). Verificacion previa 2026-08-03 (npm publish-time malware scan, Dependabot cooldown, GitHub Actions holds). Verificacion previa 2026-07-24 (secret scanning REST API, agentic autofix, npm v12 allowScripts:off, Copilot CLI GITHUB_TOKEN, Dependabot cooldown). Verificacion previa 2026-05-02 (Vercel Sensitive policy, Railway sealed, OIDC immutable claims, Betterleaks).
