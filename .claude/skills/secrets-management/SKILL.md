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

> Verificado: 2026-05-02. Refresh devops mensual. Vercel: team-wide Sensitive policy (owner role) confirmada (docs Feb 27, 2026). Railway: workaround oficial del support team para sealed + reference vars (sellar solo el secreto, mantener URL como reference unsealed). Secret scanning: TruffleHog ya en 800+ verifiers (antes 700+); aparece **Betterleaks** (nuevo scanner del creador de Gitleaks, sponsor Aikido, AI-agent-ready) — competidor emergente, no reemplazo. Vercel April 2026 security incident (Context.ai breach, Lumma Stealer): Sensitive env vars NO comprometidas, las normales SI. GitHub Actions OIDC: immutable subject claims (Apr 23, 2026, auto rollout Jun 18) y repository custom properties claims (Mar 12, 2026). Verificacion previa 2026-04-02.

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
| `SENTRY_DSN` (worker) | Inyectar eventos falsos en monitoring |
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

- **Immutable subject claims** (Apr 23, 2026 — auto rollout Jun 18, 2026): el `sub` claim incluye repo IDs inmutables (`repo:octocat-123456/my-repo-456789:ref:refs/heads/main`). Previene spoofing si se recicla el nombre del repo. Repos creados desde Jun 18, 2026 lo usan por defecto.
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

GitHub Push Protection bloquea pushes que contienen secrets detectados. Habilitado por defecto en repos publicos. Recomendado habilitarlo tambien en repos privados via Settings > Code security > Push protection.

### Estrategia dual recomendada (2026): Gitleaks + TruffleHog

Ambas son OSS y se complementan:

| Tool | Fortaleza | Debilidad | Donde usar |
|---|---|---|---|
| **Gitleaks** | Sub-segundo, 150+ rules, regex puro, SARIF output (GitHub Advanced Security) | Sin verificacion de credencial viva, no escanea Docker/S3 | **Pre-commit hook + CI diff** |
| **TruffleHog** | 800+ verifiers (auth real contra el provider), cobertura amplia (Slack, Docker, S3, gists, Driftwood para keys privadas vs GitHub/TLS) | Lento (minutos-horas en full scan) | **CI scheduled (semanal) + PR scan con --since-commit** |

> **Insight clave**: TruffleHog **verifica** que el secret esta vivo (hace una llamada read-only al provider). La mayoria de secrets en commits viejos ya estan revocados — solo importan los vivos. Cambia la economia de remediacion.

### Betterleaks (May 2026 — emergente, NO production aun)

El **creador original de Gitleaks** lanzo **Betterleaks** como nuevo scanner OSS, sponsorizado por Aikido (security startup). Promete:
- Deteccion mas rapida que Gitleaks
- Validacion flexible (estilo TruffleHog pero opcional)
- Workflows AI-agent-ready (para asistentes de codigo que generan secrets accidentalmente)

**Estado para CryptoDuels**: NO adoptar todavia — recien lanzado, sin track record. **Mantener Gitleaks + TruffleHog**. Re-evaluar en refresh de 2026-08 si Betterleaks suma adopcion seria y la API se estabiliza. La señal a vigilar: si los ataques via codigo generado por AI (secrets hardcoded por LLMs en PRs) crecen, su nicho cobra sentido.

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
        uses: trufflesecurity/trufflehog@v3.88.0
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
        uses: trufflesecurity/trufflehog@v3.88.0
        with:
          extra_args: --only-verified --no-update
```

> `--only-verified` evita ruido — solo reporta secrets que el verifier confirmo activos contra el provider.

## Related Skills

| Necesidad | Skill |
|---|---|
| CI/CD workflows que consumen secrets | `github-actions-templates` |
| OWASP A04 — Cryptographic failures, secret leaks | `vulnerability-scanner` |
| Operator private key — gestión segura en worker | `operator-wallet-management` |
| SIWE session tokens — generación y rotación | `siwe-authentication` |
| Variables de entorno en monorepo Turborepo | `turborepo-monorepo` |
| Deployment en Railway (OPERATOR_PRIVATE_KEY) | `railway-general-knowledge` |

> Verificado: 2026-05-02 — Fuentes: vercel.com/docs/environment-variables/sensitive-environment-variables (team-wide policy, docs Feb 27, 2026), docs.railway.com/variables + station.railway.com (workaround oficial sealed-reference May 2026), github.com/trufflesecurity/trufflehog (800+ verifiers), thenewstack.io/betterleaks-open-source-secret-scanner (Aikido sponsor, AI-agent-ready), gitleaks.io, cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html. Verificacion previa 2026-04-02 (Vercel April 2026 security incident, immutable subject claims Apr 23, custom property claims Mar 12).
