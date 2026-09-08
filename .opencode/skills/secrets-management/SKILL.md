---
name: secrets-management
description: Secure secrets management for CI/CD pipelines and Vercel deployments. Vault, AWS Secrets Manager, GitHub Secrets, secret scanning, CI artifact security.
trigger: "cuando manejes secrets, variables de entorno seguras, Vault, o secret scanning"
scope: shared
auto_invoke:
  - "gestionar secrets CI/CD"
  - "configurar secret scanning"
  - "implementar Vault/GitHub Secrets"
  - "securizar variables de entorno"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# Secrets Management

> Verificado: 2026-09-08. **Wave 4 — CVE-2026-45321 (Mini Shai-Hulud, 2026-05-11)**: 42 paquetes @tanstack/* comprometidos via `pull_request_target` pwn-request + GitHub Actions cache poisoning + extraccion de OIDC token desde `/proc/<pid>/mem` del runner. Publicacion via pipeline LEGITIMO con provenance SLSA Build Level 3 VALIDO — "verificar provenance" ya NO es señal suficiente. Ver seccion completa en Secret Scanning. **Post-Wave 4 cooldown cumplido** (14 dias). Verificacion previa 2026-08-18 (credential revocation by token type, Aug 18). Verificacion previa 2026-08-11 (secret scanning coverage updates, Aug 7). Verificacion previa 2026-08-03 (npm publish-time malware scan, Dependabot cooldown, GitHub Actions holds). Verificacion previa 2026-07-24 (secret scanning REST API, agentic autofix, npm v12 allowScripts:off, Copilot CLI GITHUB_TOKEN, Dependabot cooldown). Verificacion previa 2026-05-02 (Vercel Sensitive policy, Railway sealed, OIDC immutable claims, Betterleaks).

Secure secrets management practices for CI/CD pipelines, Vercel deployments, and Next.js applications.

## Purpose

Implement secure secrets management without hardcoding sensitive information.

## When to Use

- Store API keys and credentials
- Manage database passwords
- Handle TLS certificates
- Rotate secrets automatically
- Implement least-privilege access

## Vercel / Next.js

### Environment Variables

Vercel soporta 3 scopes de env vars:
- **Production**: solo en deploy a produccion
- **Preview**: en deploys de PR/branch
- **Development**: para `vercel dev` local

Configurar via Vercel Dashboard > Project > Settings > Environment Variables.

### Prefijo `NEXT_PUBLIC_`

- Variables con `NEXT_PUBLIC_` se exponen al **client-side** (bundle JS)
- NUNCA usar `NEXT_PUBLIC_` para secrets (API keys privadas, DB URLs, tokens)
- Solo para valores publicos: analytics ID, public API URL, feature flags publicos

### Archivos `.env`

- `.env.local` — secrets locales de desarrollo. **Nunca commitear** (debe estar en `.gitignore`)
- `.env.example` — template con nombres de variables sin valores reales. Commitear como documentacion
- `vercel env pull` — sincroniza env vars del proyecto a `.env.local` para desarrollo local

### Ejemplo estructura

```
# .env.example (commiteado)
DATABASE_URL=
NEXTAUTH_SECRET=
NEXT_PUBLIC_APP_URL=

# .env.local (nunca commitear)
DATABASE_URL=postgresql://user:pass@host/db
NEXTAUTH_SECRET=super-secret-key
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

## Cloud Secrets Managers (comparativa)

| Herramienta | Caracteristicas clave | Mejor para |
|---|---|---|
| **HashiCorp Vault** | Centralized, dynamic secrets, rotation, fine-grained ACL | Multi-cloud, on-prem, enterprise |
| **AWS Secrets Manager** | AWS-native, auto-rotation, RDS integration, CloudFormation | Stack 100% AWS |
| **Azure Key Vault** | Azure IAM, certificates, HSM-backed keys | Stack Azure |
| **Google Secret Manager** | GCP IAM, versionado, replication policies | Stack GCP |

> Para proyectos en Vercel + GitHub: usar **Vercel Environment Variables** + **GitHub Secrets**. No se necesita Vault ni cloud secrets managers.

## Vercel Sensitive Environment Variables (CRITICO post-incidente Apr 2026)

### El incidente Context.ai (Apr 2026)

Un empleado de Context.ai (tercero integrado con Vercel) fue comprometido via **Lumma Stealer malware**, lo que permitio acceso a Google Workspace y de ahi a la cuenta Vercel del empleado. El atacante pudo **enumerar y descifrar** env vars normales (no marcadas como Sensitive). Las variables marcadas como **Sensitive** NO fueron comprometidas — su valor solo se descifra durante el build, no es legible desde dashboard ni API.

> **Leccion**: variables normales en Vercel SE CIFRAN at-rest, pero son LEGIBLES con acceso interno. Sensitive variables son no-legibles incluso con acceso interno.

### Como funcionan las Sensitive Variables

- Disponibles solo para scopes **Production** y **Preview** (NO Development — `vercel env add` falla si combinas dev con prod/preview)
- Una vez marcadas, el valor es **no-legible** — no puedes verlo desde dashboard, CLI ni API
- Para "marcar" una variable existente: hay que **eliminarla y recrearla** con la opcion Sensitive activada
- Aplica tanto a project env vars como a shared env vars

### Team-wide Sensitive policy (recomendado)

Los **usuarios con rol owner** pueden activar una politica a nivel team que hace que TODAS las nuevas env vars en Production y/o Preview sean Sensitive por defecto. Evita el olvido humano (devs creando vars sin marcar Sensitive).

> Para CryptoDuels: activar la politica en Production y Preview en el dashboard del team — Settings > Environment Variables Policy. Asi nuevas variables nacen Sensitive y solo se desmarcan explicitamente para `NEXT_PUBLIC_*`.

### Que marcar como Sensitive en CryptoDuels

| Variable | Por que Sensitive |
|---|---|
| `OPERATOR_PRIVATE_KEY` (worker, Railway) | Controla TODOS los duelos — exposicion = compromiso total |
| `RONIN_RPC_API_KEY` (HTTP) | Acceso a Ronin con quota propia, abuso = bloqueo de operaciones |
| `RONIN_WSS_API_KEY` (WebSocket) | Suscripciones de eventos, abuso = downtime |
| `JWT_SECRET` / `SIWE_SESSION_SECRET` | Falsificacion de sesiones autenticadas |
| `REDIS_URL` (con auth) | Acceso a estado de matchmaking + sesiones |
| `SENTRY_DSN` (worker) | Write-only — riesgo real: flood/DoS al proyecto Sentry, injection de eventos falsos. Sensibilidad BAJA, pero sellar evita el abuso. |
| `WEBHOOK_SIGNING_SECRET` (si aplica) | Falsificar callbacks |

> NO marcar como Sensitive: `NEXT_PUBLIC_*` (ya son publicas), `NEXT_PUBLIC_VAULT_ADDRESS` (on-chain publico), feature flags publicos.

### Migracion del incidente Apr 2026

Si tenias env vars no-Sensitive antes del incidente:
1. **Asume comprometidas** todas las API keys, DB credentials, signing keys, tokens
2. **Rota inmediatamente** en el provider origen (Ronin RPC, Sentry, Redis)
3. **Re-crea como Sensitive** en Vercel (eliminar y volver a anadir)
4. **Audita logs** del provider para uso anomalo

## Vercel Environment Variables (proyecto actual)

### Variables del proyecto

```bash
# Production env vars configuradas en Vercel Dashboard:
# (ver AGENTS.md para la lista completa de variables)
NEXT_PUBLIC_WS_URL=wss://ws.cryptoduels.gg
NEXT_PUBLIC_CHAIN_ID=2020
NEXT_PUBLIC_USDC_ADDRESS=0x0b7007c13325c48911f73a2dad5fa5dcbf808adc
NEXT_PUBLIC_VAULT_ADDRESS=<vault-address>
SENTRY_DSN=<sentry-dsn>
```

## Railway Sealed Variables (worker — CryptoDuels)

El worker corre en Railway. Railway ofrece **sealed variables**: el valor queda oculto en el dashboard tras crearlo.

### Caracteristicas

- Sealing es solo a nivel **dashboard de Railway** — si sincronizas con Vercel u otra plataforma, alli SIGUE siendo legible
- Sealed vars **NO se copian** a PR environments
- Sealed vars **NO se copian** al duplicar environment o servicio
- Sealed vars **NO aparecen** en diffs de sync of environments
- Sealed vars **NO se sincronizan** con integraciones externas

### Gotcha conocido (Mar 2026) + workaround oficial (May 2026)

Reportes de la community confirmados por Railway support: las **reference variables** (variables que apuntan a otras variables) que estan sealed pueden fallar al resolverse — ~90% de las veces. Tambien aplica a sealed shared variables. Sintomas: `TypeError: Cannot read properties of undefined (reading 'searchParams')` o `ECONNREFUSED` cuando la app cae al default local.

**Workaround oficial del support team de Railway** (recomendado):

> Sellar SOLO las partes secret (passwords, API keys) en shared variables, y mantener la URL completa como **reference template `${{ ... }}` UNSEALED**.

Ejemplo concreto para CryptoDuels worker:

```bash
# Shared variables (en project settings):
REDIS_PASSWORD=<sealed>          # Sellado
REDIS_HOST=redis.railway.internal # Sin sellar
REDIS_PORT=6379                  # Sin sellar

# Service variable (en el worker):
REDIS_URL=redis://default:${{shared.REDIS_PASSWORD}}@${{shared.REDIS_HOST}}:${{shared.REDIS_PORT}}
```

Asi la reference resuelve sin caer en el bug de sealed-reference, y el secreto verdadero (la password) sigue protegido.

**Alternativa simple** (si no necesitas compartir): sealed variable directa en el servicio (no reference). Funciona sin issues.

### Que sellar en Railway (worker)

- `OPERATOR_PRIVATE_KEY` — la mas critica, controla todos los duelos
- `RONIN_RPC_API_KEY` (HTTP, RONIN_API_KEY)
- `RONIN_WSS_API_KEY` (WebSocket)
- `JWT_SECRET` / `SIWE_SESSION_SECRET`
- `REDIS_URL` (con auth string)
- `SENTRY_DSN`

### OPERATOR_PRIVATE_KEY — Maxima sensibilidad (CryptoDuels)

La clave privada del operador firma TODAS las transacciones del protocolo. Su compromiso equivale al compromiso total del juego.

**Reglas absolutas:**
- Solo en **Railway env sealed** del worker. **NUNCA en GitHub Secrets** — el worker no interviene en CI, no necesita estar disponible en pipelines.
- **NUNCA en Vercel** (frontend no firma transacciones on-chain).
- **NUNCA en `.env.local`** de ningun dev — usar wallet de desarrollo separada para local testing.
- Rotar cada **90 dias** (ver tabla de rotacion más abajo).
- Backup obligatorio en **multi-sig Gnosis Safe** — si la clave se pierde, el acceso al wallet operador no desaparece. Ver `gnosis-safe-multisig` para la estructura recomendada.
- Log estructurado CRITICO en cada uso (JSON): `{ action, playerId, amount, txHash, timestamp }`. Requerido por `AGENTS.md`.
- Auditar logs del wallet operador ante cualquier rotacion o sospecha de exposicion.

> El worker solo tiene acceso a `OPERATOR_PRIVATE_KEY` — el frontend nunca la toca. Si en algun momento el frontend la necesita (por la razon que sea), eso es un **error de diseno**, no de configuracion.

### Railway — Pin to environment sealed variable

Para variables de Railway que apuntan a URLs de providers, el binding reference es la forma canonical de anclar config:

```bash
# NUNCA hardcodear URLs en .env
# SIEMPRE usar reference variables para routing + sealed para auth:

# Shared (project level):
REDIS_HOST=redis.red-xxx.railway.internal   # sin sellar — hostname

# Service (worker):
REDIS_URL=redis://default:${{shared.REDIS_PASSWORD}}@${{shared.REDIS_HOST}}:${{shared.REDIS_PORT}}
# ^^^^^^^^^^^^^^ reference no sellada ^^^^^^^^^^^^ sellada
```

Esto garantiza que:
- La **direccion** (host+port) es configurable sin re-encrypt
- El **secreto** (password) queda sealed en Railway
- El **binding** (reference) es inmutable hasta que se cambie explicitamente

### Alternativa: Infisical / Doppler (si crece el equipo)

Para mas de 1 dev o mas auditoria, considerar:
- **Infisical** — open source, deployable en Railway con 1 click
- **Doppler** — sync nativo Railway <-> Doppler
- **Railway Secrets** (self-hosted dashboard) — rotacion manual y programada, historial encriptado

> Para CryptoDuels actual (1 dev + AI): sealed variables nativas de Railway son suficientes.

## GitHub Secrets (CI/CD)

### Repository Secrets

```yaml
# En GitHub Actions workflows:
- name: Use GitHub secret
  env:
    DATABASE_URL: ${{ secrets.DATABASE_URL }}
    NEXTAUTH_SECRET: ${{ secrets.NEXTAUTH_SECRET }}
  run: npm run test
```

### Environment Secrets

GitHub soporta environments (production, staging) con protections (approvals, wait timers):

```yaml
deploy:
  runs-on: ubuntu-latest
  environment: production  # Requiere approval si configurado
  steps:
    - name: Deploy
      env:
        PROD_API_KEY: ${{ secrets.PROD_API_KEY }}
      run: npm run deploy
```

### Buenas practicas GitHub Secrets

- Usar **environment secrets** para separar prod/staging/dev
- Habilitar **required reviewers** en environment production
- Rotar secrets cada 90 dias
- No hacer echo de secrets en logs (GitHub los enmascara automaticamente)

### OIDC en lugar de secrets de larga vida (RECOMENDADO 2026)

GitHub Actions OIDC permite emitir tokens de corta duracion (~5 min) firmados por GitHub que el cloud provider valida — **elimina** la necesidad de almacenar long-lived access keys como secrets.

**Updates 2026 relevantes:**

- **Immutable subject claims** (Apr 23, 2026 — auto rollout Jun 18, 2026): el `sub` claim incluye repo IDs inmutables (`repo:octocat-123456/my-repo-456789:ref:refs/heads/main`). Previene spoofing si se recicla el nombre del repo. Repos creados desde Jun 18, 2026 lo usan por defecto.
- **Repository custom property claims** (Mar 12, 2026): admins de org pueden anadir custom properties (`environment_tier`, `business_unit`) como claims, habilitando ABAC en cloud provider trust policies sin allow-lists hardcoded.

**Reglas para trust policies:**

1. Restringir a repo + branch especificos (NO wildcards): `ref:refs/heads/main`
2. Least-privilege en IAM role (NUNCA `AdministratorAccess`)
3. Rol separado por environment (staging vs production)
4. Authenticate **temprano** en el workflow — el token expira en ~5 min
5. Cuando este disponible (Jun 2026+), usar immutable subject claims

> Ver `github-actions-templates` skill para workflow patterns con OIDC + AWS/GCP/Azure (cuando aplique).
> En CryptoDuels actualmente CI esta pospuesto (ver `project_ci_postponed.md` en memoria), pero al reactivar: OIDC sobre static secrets cuando integremos cloud providers.

### GITHUB_TOKEN — Permisos minimos obligatorios (Sep 2026)

Cada workflow debe declarar SOLO los permisos que necesita. El permiso `vulnerability-alerts: read` (Sep 3, 2026) es un patron de minimos privilegios: acceso read-only a Dependabot alerts sin expuesto write ni administration.

```yaml
# Patron recomendado para workflows de CryptoDuels:
permissions:
  contents: read          # Lectura de repo
  vulnerability-alerts: read  # Dependabot alerts (read-only, Sep 2026)
  # NUNCA: issues: write, pull-requests: write a menos que el step lo requiera
```

> Fuente: [GitHub Actions early September 2026 updates](https://github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates/) — Sep 3, 2026.

### Revocacion selectiva por tipo de token (Aug 18, 2026 — NUEVO)

GitHub ahora permite revocar credenciales **por tipo de token** en lugar de todas a la vez:

- **Enterprise**: revocar todos los tokens de un tipo especifico (PAT, SSH keys, OAuth app tokens, GitHub App user access tokens)
- **Organization-level parity**: mismo control ahora disponible a nivel organization (UI + REST API)
- **Auditoria**: todas las acciones se registran en audit log con notificacion por email

**Para incidentes en CryptoDuels:**

Si se detecta compromiso de un PAT de un usuario (o de una cuenta con acceso al repo):

1. **No revocar TODO** — solo revocar el tipo comprometido (PAT) para esa cuenta
2. SSH keys, OAuth tokens y GitHub App tokens quedan intactos
3. Reduces blast radius drasticamente

> Comando manual: GitHub > Settings > Security > Credentials > revoke tokens by type.
> API: organization REST endpoint `POST /orgs/{org}/credential-revocations` (revocacion de tipo unico por organization).

**Regla de incident response:**

| Tipo de compromiso | Revocar | No revocar |
|---|---|---|
| PAT comprometido de un dev | Solo PATs de esa cuenta | SSH keys, OAuth apps, GitHub Apps |
| GitHub App compromised | Solo el GitHub App token | PATs de usuarios, SSH keys |
| OAuth app comprometido | Solo OAuth tokens de esa app | PATs, SSH keys, GitHub Apps |
| Cuenta comprometida (full) | Todo (kill switch) | — |

> Fuente: [Credential revocation and deauthorization by token type](https://github.blog/changelog/2026-08-18-credential-revocation-and-deauthorization-by-token-type/) — Aug 18, 2026.

## Best Practices

1. **Never commit secrets** to Git
2. **Use different secrets** per environment
3. **Rotate secrets regularly**
4. **Implement least-privilege access**
5. **Enable audit logging**
6. **Use secret scanning** (Gitleaks + TruffleHog dual-strategy)
7. **Mask secrets in logs**
8. **Encrypt secrets at rest**
9. **Use short-lived tokens** when possible (OIDC)
10. **Document secret requirements** in `.env.example`
11. **Add custom secret scanning patterns** for service-specific formats (REST API GA Jul 2026)
12. **Run with npm v12 `allowScripts:off`** or pnpm equivalent — lifecycle scripts are a supply chain attack vector

> **Windows:** Los hooks de git (pre-commit, commit-msg) deben usar `.mjs` (Node.js) para compatibilidad cross-platform. Ejemplo: `node .husky/pre-commit.mjs` en vez de shell scripts.

## Secret Rotation

### Politica de rotacion por secreto (CryptoDuels)

| Secreto | Plataforma | Cadencia | Razón |
|---|---|---|---|
| `OPERATOR_PRIVATE_KEY` | Railway (worker) | **90 dias** | Maxima sensibilidad — firma todas las tx |
| `SIWE_JWT_SECRET` / `JWT_SECRET` | Railway (worker) | **30 dias** | Tokens de sesion falsificables si se filtra |
| `RONIN_RPC_URL` (API key) | Railway (worker) | **180 dias** | API key de proveedor externo (Alchemy/Chainstack) |
| `REDIS_URL` / `REDIS_PASSWORD` | Railway (worker) | **90 dias** | Acceso a estado del matchmaking |
| `SENTRY_DSN` | Vercel + Railway | **Solo si expuesta** | Write-only, bajo riesgo, no rotar en ciclo |
| `NEXT_PUBLIC_*` | Vercel | Nunca | Público por diseno |

> **Regla crítica**: ante cualquier exposicion sospechosa (leak en log, acceso no autorizado, supply chain incident), rotar **inmediatamente** — no esperar al ciclo.

### Manual Rotation Process

1. Generate new secret
2. Update secret in secret store
3. Update applications to use new secret
4. Verify functionality
5. Revoke old secret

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

> Verificado: 2026-09-08 — Fuentes: github.blog/changelog/2026-09-03-github-actions-early-september-2026-updates (Sep 3), github.blog/changelog/2026-08-18-credential-revocation-and-deauthorization-by-token-type (Aug 18), github.blog/changelog/2026/08/11-secret-scanning-coverage-updates (Aug 7), github.blog/changelog/2026/08/04-customize-code-scanning-default-setup (Aug 4), github.blog/changelog/2026/07/28-npm-publish-time-malware-scanning (Jul 28), github.blog/changelog/2026/07/28-github-actions-holds-malicious-workflows (Jul 28), trufflesecurity/trufflehog/releases/tag/v3.97.4 (Sep 2026 — AWS Secrets Manager detector, Weights and Biases V2, Jenkins source enumeration), blog.trufflesecurity.com/rubygems-cache-vulnerability (Jul 17), blog.trufflesecurity.com/dockerhub-pat-gitlab-ci-artifact (Jul 17), github.blog/changelog/2026/07/14-dependabot-version-updates-default-cooldown (Jul 14), github.blog/changelog/2026/07/10-agentic-autofix-code-scanning (Jul 10), github.blog/changelog/2026/07/14-code-scanning-ai-security-detections (Jul 14), github.blog/changelog/2026/07/13-create-and-manage-secret-scanning-custom-patterns (Jul 13), github.blog/changelog/2026/07/08-npm-install-security-gat-bypass2fa (Jul 8), github.blog/changelog/2026/07/07-secret-scanning-extended-metadata (Jul 7), github.blog/changelog/2026/07/07-secret-scanning-multipart-validation (Jul 7), github.blog/changelog/2026/07/01-secret-scanning-public-monitoring (Jul 1), github.blog/changelog/2026/07/01-secret-scanning-asana-ibm-messagebird-validators (Jul 1), github.blog/changelog/2026/05/11-mini-shai-hulud (Wave 4), vercel.com/docs/environment-variables/sensitive-environment-variables (Jun 3), docs.github.com/actions/security/using-secrets-in-github-actions. Verificacion previa 2026-09-08 (TruffleHog v3.97.4 bump, vulnerability-alerts:read permission). Verificacion previa 2026-08-25 (credential revocation by token type, Aug 18). Verificacion previa 2026-08-18 (credential revocation by token type, Aug 18). Verificacion previa 2026-08-11 (secret scanning coverage updates, Aug 7). Verificacion previa 2026-08-03 (npm publish-time malware scan, Dependabot cooldown, GitHub Actions holds). Verificacion previa 2026-07-24 (secret scanning REST API, agentic autofix, npm v12 allowScripts:off, Copilot CLI GITHUB_TOKEN, Dependabot cooldown). Verificacion previa 2026-05-02 (Vercel Sensitive policy, Railway sealed, OIDC immutable claims, Betterleaks).