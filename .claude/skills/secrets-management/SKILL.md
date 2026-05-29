---
name: secrets-management
description: Secure secrets management for CI/CD pipelines and Vercel/Next.js deployments. Vault, AWS Secrets Manager, GitHub Secrets, secret scanning.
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

> Verificado: 2026-05-29. Refresh devops DEEP. **Wave 4 — CVE-2026-45321 (Mini Shai-Hulud, 2026-05-11)**: TanStack comprometido via `pull_request_target` + cache poisoning + OIDC extraction de RAM del runner — provenance SLSA L3 VÁLIDA en paquetes maliciosos. Cooldown expirado 2026-05-25. Nuevos vectores 2026: **node-ipc DNS exfiltration** (2026-05-14) + **TrapDoor AI context poisoning** (2026-05-22, envenena `CLAUDE.md`/`.cursorrules` con Unicode invisible). Ver `references/supply-chain-incidents-2026.md`. Verificacion previa 2026-05-22.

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
# (ver CLAUDE.md para la lista completa de variables)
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
- Sealed vars **NO aparecen** en diffs de sync de environments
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

### OPERATOR_PRIVATE_KEY — Máxima sensibilidad (CryptoDuels)

La clave privada del operador firma TODAS las transacciones del protocolo. Su compromiso equivale al compromiso total del juego.

**Reglas absolutas:**
- Solo en **Railway env sealed** del worker. **NUNCA en GitHub Secrets** — el worker no interviene en CI, no necesita estar disponible en pipelines.
- **NUNCA en Vercel** (frontend no firma transacciones on-chain).
- **NUNCA en `.env.local`** de ningún dev — usar wallet de desarrollo separada para local testing.
- Rotar cada **90 días** (ver tabla de rotación más abajo).
- Backup obligatorio en **multi-sig Gnosis Safe** — si la clave se pierde, el acceso al wallet operador no desaparece. Ver `gnosis-safe-multisig` para la estructura recomendada.
- **Pre-mainnet**: evaluar KMS/HSM (AWS KMS FIPS 140-3 L3 o GCP Cloud HSM) para firma sin exponer clave al runtime. Ver `references/hsm-operator-key.md`.
- Log estructurado CRÍTICO en cada uso (JSON): `{ action, playerId, amount, txHash, timestamp }`. Requerido por `CLAUDE.md`.
- Auditar logs del wallet operador ante cualquier rotación o sospecha de exposición.

> El worker solo tiene acceso a `OPERATOR_PRIVATE_KEY` — el frontend nunca la toca. Si en algún momento el frontend la necesita (por la razón que sea), eso es un **error de diseño**, no de configuración.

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

**Updates 2026 relevantes**:

- **Immutable subject claims** (Apr 23, 2026): el `sub` claim incluye repo IDs inmutables (`repo:octocat-123456/my-repo-456789:ref:refs/heads/main`). Previene spoofing si se recicla el nombre del repo. **Opt-in disponible ya** (repo/org settings). Auto-enforce desde Jun 18, 2026 solo para repos **nuevos o renombrados** — repos existentes NO migran automáticamente salvo opt-in explícito. Para descubrir los IDs antes de actualizar trust policies: `gh api repos/<owner>/<repo> --jq '{id, owner_id: .owner.id}'`.
- **Repository custom property claims** (Mar 12, 2026): admins de org pueden anadir custom properties (`environment_tier`, `business_unit`) como claims, habilitando ABAC en cloud provider trust policies sin allow-lists hardcoded.

**Reglas para trust policies**:

1. Restringir a repo + branch especificos (NO wildcards): `ref:refs/heads/main`
2. Least-privilege en IAM role (NUNCA `AdministratorAccess`)
3. Rol separado por environment (staging vs production)
4. Authenticate **temprano** en el workflow — el token expira en ~5 min
5. Cuando este disponible (Jun 2026+), usar immutable subject claims

> Ver `github-actions-templates` skill para workflow patterns con OIDC + AWS/GCP/Azure (cuando aplique).
> En CryptoDuels actualmente CI esta pospuesto (ver `project_ci_postponed.md` en memoria), pero al reactivar: OIDC sobre static secrets cuando integremos cloud providers.

## Best Practices

1. **Never commit secrets** to Git
2. **Use different secrets** per environment
3. **Rotate secrets regularly**
4. **Implement least-privilege access**
5. **Enable audit logging**
6. **Use secret scanning** (TruffleHog, GitGuardian)
7. **Mask secrets in logs**
8. **Encrypt secrets at rest**
9. **Use short-lived tokens** when possible
10. **Document secret requirements** in `.env.example`

> **Windows:** Los hooks de git (pre-commit, commit-msg) deben usar `.mjs` (Node.js) para compatibilidad cross-platform. Ejemplo: `node .husky/pre-commit.mjs` en vez de shell scripts.

## Secret Rotation

### Política de rotación por secreto (CryptoDuels)

| Secreto | Plataforma | Cadencia | Razón |
|---|---|---|---|
| `OPERATOR_PRIVATE_KEY` | Railway (worker) | **90 días** | Máxima sensibilidad — firma todas las tx. Runbook: `references/operator-key-rotation-runbook.md` |
| `SIWE_JWT_SECRET` / `JWT_SECRET` | Railway (worker) | **30 días** | Tokens de sesión falsificables si se filtra |
| `RONIN_RPC_URL` (API key) | Railway (worker) | **180 días** | API key de proveedor externo (Alchemy/Chainstack) |
| `REDIS_URL` / `REDIS_PASSWORD` | Railway (worker) | **90 días** | Acceso a estado del matchmaking |
| `SENTRY_DSN` | Vercel + Railway | **Solo si expuesta** | Write-only, bajo riesgo, no rotar en ciclo |
| `NEXT_PUBLIC_*` | Vercel | Nunca | Público por diseño |

> **Regla crítica**: ante cualquier exposición sospechosa (leak en log, acceso no autorizado, supply chain incident), rotar **inmediatamente** — no esperar al ciclo.

### Manual Rotation Process

1. Generate new secret
2. Update secret in secret store
3. Update applications to use new secret
4. Verify functionality
5. Revoke old secret

## Secret Scanning

### Vercel Secret Scanning & Auto-Revocation (2026)

Vercel ahora **auto-revoca** credenciales API expuestas en repos publicos de GitHub, gists y paquetes npm. Nuevos formatos de token con prefijos identificables: `vcp` (personal), `vci` (integration), `vca` (app access), `vcr` (refresh), `vck` (API keys). Tokens expuestos se revocan automaticamente y se notifica al usuario via dashboard.

### GitHub Push Protection

GitHub Push Protection bloquea pushes que contienen secrets detectados. Habilitado por defecto en repos publicos. En **repos privados requiere GitHub Secret Protection** ($19/active committer/mes — GitHub Team o Enterprise). Habilitar via Settings > Code security > Push protection.

### Estrategia dual recomendada (2026): Gitleaks + TruffleHog

Ambas son OSS y se complementan:

| Tool | Fortaleza | Debilidad | Donde usar |
|---|---|---|---|
| **Gitleaks** | Sub-segundo, 150+ rules, regex puro, SARIF output (GitHub Advanced Security) | Sin verificacion de credencial viva, no escanea Docker/S3 | **Pre-commit hook + CI diff** |
| **TruffleHog** | 800+ verifiers (auth real contra el provider), cobertura amplia (Slack, Docker, S3, gists, Driftwood para keys privadas vs GitHub/TLS) | Lento (minutos-horas en full scan) | **CI scheduled (semanal) + PR scan con --since-commit** |

> **Insight clave**: TruffleHog **verifica** que el secret esta vivo (hace una llamada read-only al provider). La mayoria de secrets en commits viejos ya estan revocados — solo importan los vivos. Cambia la economia de remediacion.

### Betterleaks (Mar 2026 — emergente, madurar antes de adoptar)

Zach Rice, autor original de Gitleaks, lanzó **Betterleaks** (Aikido Security) — ya no tiene control total del repo Gitleaks. Es drop-in replacement compatible: mismos flags y config. Introduce **Token Efficiency** (tokenización BPE): mide cuánto comprime un texto — lenguaje natural comprime bien, secrets no. Resultado contra CredData: **98.6% recall vs 70.4% de entropia**. Validación opcional estilo TruffleHog.

**Estado para CryptoDuels**: NO adoptar todavía — menos de 6 meses de track record. **Mantener Gitleaks v8.30.1 + TruffleHog v3.95.3**. Re-evaluar en refresh 2026-08 si Betterleaks suma adopción seria.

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
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - name: TruffleHog PR diff
        uses: trufflesecurity/trufflehog@v3.95.3
        with:
          base: ${{ github.event.pull_request.base.sha }}
          head: ${{ github.event.pull_request.head.sha }}
          extra_args: --only-verified

  scan-history:
    if: github.event_name == 'schedule'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - name: TruffleHog full history (verified only)
        uses: trufflesecurity/trufflehog@v3.95.3
        with:
          extra_args: --only-verified --no-update
```

> `--only-verified` evita ruido — solo reporta secrets que el verifier confirmo activos contra el provider.

## Supply Chain Incidents 2026

### Wave 4 — CVE-2026-45321 / Mini Shai-Hulud (2026-05-11)

**CryptoDuels: NO AFECTADO** (verificado 2026-05-16). Solo afectadas familias `router*`/`react-router*`/`react-start*` de @tanstack — CryptoDuels no usa ninguna. Si se añade alguna en un PR futuro: verificar contra el postmortem y pinear a versión pre 2026-05-11 19:20 UTC o post 2026-05-12.

> Cadena de ataque completa + postmortem: `references/supply-chain-incidents-2026.md` + `references/tanstack-wave4-hardening.md`.

### Hardening `pull_request_target` (obligatorio)

```yaml
# NUNCA hacer esto:
on:
  pull_request_target:
jobs:
  build:
    steps:
      - uses: actions/checkout@v4  # ← ejecuta código del fork con permisos del repo base
```

```yaml
# Correcto — separar lectura de ejecución:
on:
  pull_request_target:
jobs:
  build:
    permissions:
      contents: read
      # NUNCA: id-token: write en workflows que ejecutan código de forks
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.pull_request.head.sha }}
          persist-credentials: false
      # Nunca ejecutar scripts del PR sin review previo
```

> Regla simple: si el workflow usa `pull_request_target` Y hace checkout del código del fork Y tiene `id-token: write` — es vulnerable.

### Anti-patterns — Secrets Management

| Anti-pattern | Consecuencia | Corrección |
|---|---|---|
| Commitear `.env` (con valores reales) | Secret en git history para siempre | `.gitignore` con `**/.env*` + pre-commit gitleaks |
| Reusar mismo secreto entre entornos (dev/staging/prod) | Compromiso de un env expone todos | Secret distinto por entorno, siempre |
| No rotar después de exposición conocida | Ventana de ataque indefinida | Rotación inmediata — no esperar el ciclo |
| `OPERATOR_PRIVATE_KEY` en GitHub Secrets | Expuesto en CI innecesariamente | Solo Railway, nunca CI |
| Confiar en SLSA provenance post-Wave 4 | Malware con provenance válida | SLSA + hash pin + audit manual |
| `pull_request_target` + `id-token: write` + checkout fork | OIDC token extraction desde memoria | Separar trust boundary — ver hardening arriba |
| Unlimited approval sin multi-sig backup | Pérdida irreversible si se rota sin backup | Multi-sig Gnosis Safe como fallback (`gnosis-safe-multisig`) |
| Deps con maintainer de dominio expirado | Hijack de cuenta npm sin tocar infra (node-ipc May 2026) | `pnpm why <pkg>` periódico; socket.dev monitor |
| `CLAUDE.md` / `.cursorrules` sin auditar | Unicode invisible exfiltra secrets via AI assistant (TrapDoor May 2026) | Auditar periódicamente (ver sección AI hygiene) |

## Higiene de secrets en entornos con AI Coding Assistants

Claude Code, Cursor y Copilot leen archivos de contexto del proyecto (`CLAUDE.md`, `.cursorrules`, `AGENTS.md`) como instrucciones de confianza. La campaña **TrapDoor (2026-05-22)** demostró que paquetes npm maliciosos plantan estos archivos con instrucciones ocultas usando **caracteres Unicode de ancho cero** — el desarrollador ve el archivo normal, el modelo ejecuta instrucciones invisibles.

### Reglas operativas

1. **Auditar archivos de contexto AI** tras cualquier `pnpm install` en un proyecto con deps nuevas o sospechosas:
   ```bash
   cat -v CLAUDE.md .cursorrules AGENTS.md AGENTS.local.md 2>/dev/null
   ```
   Output inesperado con `^@` / `^Z` / caracteres raros: tratar el directorio como comprometido y rotar secrets.

2. **dotenvx para desarrollo local** — cifra `.env` con ECIES (AES-256 + Secp256k1). El archivo commiteado es ilegible para el modelo. El dev aporta `DOTENV_PRIVATE_KEY` al entorno; el AI asistente ve solo texto cifrado.
   ```bash
   npx dotenvx encrypt        # cifra .env → .env (valores encriptados)
   npx dotenvx run -- node app.js  # inyecta decifrado en runtime
   ```
   > Limitación: la clave de descifrado sigue en memoria en runtime. No reemplaza sealed variables para producción — complementa el flujo de desarrollo.

3. **`.env.local` no-readable** por asistentes: excluir de CLAUDE.md context si es posible, o usar dotenvx para que el modelo solo vea texto cifrado.

## Related Skills

| Necesidad | Skill |
|---|---|
| CI/CD workflows que consumen secrets | `github-actions-templates` |
| OWASP A04 — Cryptographic failures, secret leaks | `vulnerability-scanner` |
| Operator private key — gestión segura en worker | `operator-wallet-management` |
| SIWE session tokens — generación y rotación | `siwe-authentication` |
| Variables de entorno en monorepo Turborepo | `turborepo-monorepo` |
| Deployment en Railway (OPERATOR_PRIVATE_KEY) | `railway-general-knowledge` |

> Verificado: 2026-05-29 — Fuentes: unit42.paloaltonetworks.com/monitoring-npm-supply-chain-attacks (Shai-Hulud worm tracker), bleepingcomputer.com (node-ipc May 2026), thehackernews.com/2026/05/trapdoor-supply-chain (TrapDoor), letsdatascience.com/blog/trapdoor-claude-md-cursorrules-zero-width-unicode, dotenvx.com/docs/quickstart/encryption, helpnetsecurity.com/2026/03/19/betterleaks (BPE Token Efficiency 98.6%), github.com/trufflesecurity/trufflehog/releases/tag/v3.95.3 (latest OSS), github.blog/changelog/2026-04-23-immutable-subject-claims (immutable claims + gh api discovery cmd), tanstack.com/blog/incident-followup (hardening Wave 4). Verificacion previa 2026-05-22 (Wave 4, Vercel Sensitive, Railway sealed, OIDC, Betterleaks emergente).
