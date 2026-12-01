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
verified: 2026-12-01
---

# Secrets Management

> Verificado: 2026-12-01. **Dec 2026 additions**: push protection para secretos NO estructurados detectados por IA (public preview, requiere GHAS — N/A en este repo) y suelo `gh >= 2.106.0` (7 GHSAs, incl. GHSA-q2rq-2r2v-2jm5). Verificado: 2026-11-24. **Nov 2026 (late) additions**: secret scanning REST API — `secret_category`, `exclude_secret_types` y dismiss reason "Mitigated" (GHES 3.23); SLSA v1.2 Approved con Source Track (L2/L3); GitHub empuja workflow lockfiles + artifact attestations como mecanismo estándar de fijación de actions (ver `references/secret-scanning.md`). **Nov 2026 additions**: escaneo de secretos en logs de GitHub Actions (preview, 9-nov), secret scanning on-demand en la review de Copilot (17-nov), detector de Cloudflare service tokens (12-nov), `pull_request_target` bloqueado por defecto el 2-dic, incidente de plataforma de Railway (21-oct) con rotación obligatoria de credenciales. Cobertura real por capas en este repo: ver *Cobertura de secret scanning (Nov 2026)*. **Oct 2026 additions**: stateless GitHub App installation tokens (Oct 2), unvalidated npm trusted publishing expiring (Oct 2), secret scanning new detectors: Lovable/Supabase/Pydantic (Oct 5). **Wave 4 — CVE-2026-45321 (Mini Shai-Hulud, 2026-05-11)**: 42 paquetes @tanstack/* comprometidos via `pull_request_target` pwn-request + GitHub Actions cache poisoning + extraccion de OIDC token desde `/proc/<pid>/mem` del runner. Publicacion via pipeline LEGITIMO con provenance SLSA Build Level 3 VALIDO — "verificar provenance" ya NO es señal suficiente. Ver seccion completa en Secret Scanning. **Post-Wave 4 cooldown cumplido** (14 dias). Verificacion previa 2026-09-22 (TruffleHog v3.97.4 bump, vulnerability-alerts:read). Verificacion previa 2026-08-18 (credential revocation by token type, Aug 18). Verificacion previa 2026-08-11 (secret scanning coverage updates, Aug 7). Verificacion previa 2026-08-03 (npm publish-time malware scan, Dependabot cooldown, GitHub Actions holds). Verificacion previa 2026-07-24 (secret scanning REST API, agentic autofix, npm v12 allowScripts:off, Copilot CLI GITHUB_TOKEN, Dependabot cooldown). Verificacion previa 2026-05-02 (Vercel Sensitive policy, Railway sealed, OIDC immutable claims, Betterleaks).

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
| `ERROR_TRACKING_DSN` (opcional) | Write-only — riesgo real: flood/DoS al proveedor de error tracking, injection de eventos falsos. Sensibilidad BAJA, pero sellar evita el abuso. |
| `WEBHOOK_SIGNING_SECRET` (si aplica) | Falsificar callbacks |

> NO marcar como Sensitive: `NEXT_PUBLIC_*` (ya son publicas), `NEXT_PUBLIC_VAULT_ADDRESS` (on-chain publico), feature flags publicos.

### Migracion del incidente Apr 2026

Si tenias env vars no-Sensitive antes del incidente:
1. **Asume comprometidas** todas las API keys, DB credentials, signing keys, tokens
2. **Rota inmediatamente** en el provider origen (Ronin RPC, error tracking provider, Redis)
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
ERROR_TRACKING_DSN=<error-tracking-dsn>  # Opcional: solo si se usa error tracking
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

Fuente: [Railway Docs — Sealed Variables](https://docs.railway.com/reference/variables/sealed) (verificado May 2026 por Railway support team).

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
- `ERROR_TRACKING_DSN` (solo si se usa error tracking)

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

### Incidente de plataforma 2026-10-21 — rotacion obligatoria del worker

Railway sufrio acceso no autorizado a sistemas internos el 21-oct-2026. Lo que recomendo oficialmente a todos los clientes: **revocar y reemplazar las credenciales sensibles guardadas en Railway anteriores al 21-oct**, cerrar el acceso publico a las bases de datos, revisar los audit logs de GitHub y las apps instaladas, y mirar los audit logs del container registry. El 30-oct publico el seguimiento: parches de seguridad automaticos y redeploys tras la regeneracion de credenciales.

> Sealed **no** es inmune: sellar oculta el valor en el dashboard, no lo protege de un compromiso de la plataforma. Un incidente del proveedor rota todos los secretos que ese proveedor almacena.

Orden de rotacion en este repo (el primer paso no es un cambio de env var):

1. **`OPERATOR_PRIVATE_KEY` — es una wallet.** Generar clave nueva y, en el vault: `grantRole(OPERATOR_ROLE, nueva)` + `grantRole(ATTESTOR_ROLE, nueva)` (ambos roles se conceden al operator en `initialize` — `contracts/contracts/CryptoDuelsVaultSkill.sol`), desplegar el worker con la clave nueva sellada, drenar sin duelos a medias (`resilience-patterns`), y **solo despues** `revokeRole` de la direccion vieja. Ambos `grantRole`/`revokeRole` son de `DEFAULT_ADMIN_ROLE`, que en produccion tiene el Safe: la rotacion es una transaccion owner-only con efecto sobre fondos → **confirmacion humana explicita antes de ejecutar** (`AGENTS.md`, irreversible).
2. **`JWT_SECRET` / `SIWE_SESSION_SECRET`** — rotar y aceptar el logout masivo; una sesion firmada con la clave vieja debe dejar de valer.
3. **`RONIN_RPC_API_KEY` / `RONIN_WSS_API_KEY`** — regenerar en el proveedor y actualizar la sealed var del worker.
4. **`REDIS_PASSWORD`** — rotar, cerrar el acceso publico al servicio y aplicar el workaround sealed-reference de la seccion anterior.
5. **Auditar**: logs estructurados del operador (`action`, `playerId`, `amount`, `txHash`, `timestamp`) buscando transacciones no iniciadas, y `getLogs` del vault en la ventana del incidente.

> Fuente: [Railway — October 21 security incident](https://railway.com/changelog/2026-10-23-october-21-security-incident) — Oct 23, 2026; seguimiento de regeneracion de credenciales en [railway.com/changelog](https://railway.com/changelog) — Oct 30, 2026; informe completo del incidente en [Railway blog](https://blog.railway.com/p/incident-report-october-security-incident): ~1.85% de workspaces (~100k) afectados, objetivo declarado: claves de proveedores de AI, builds pausados 20-oct 17:03 → 22-oct 22:49 UTC.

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

### Stateless GitHub App installation tokens (Oct 2, 2026 — ROLLOUT COMPLETE)

The staged rollout of stateless GitHub App installation tokens is complete. All newly minted GitHub App installation tokens are now stateless by default:

- **No server-side storage required** — tokens are generated on-demand via JWT signing with the App's private key
- **Reduced secret surface** — no need to store installation access tokens in GitHub Secrets or any vault
- **Automatic rotation** — tokens expire naturally without revocation infrastructure
- **Backward compatible** — existing installation tokens still work during the transition

**CryptoDuels impact**: If the org uses GitHub Apps (Dependabot, Copilot, custom automation), migrate from storing installation access tokens in GitHub Secrets to the native stateless format. This eliminates a whole class of secrets that can leak or rotate improperly.

> Fuente: [Stateless GitHub App installation tokens rolled out](https://github.blog/changelog/2026-10-02-stateless-github-app-installation-tokens-rolled-out/) — Oct 2, 2026.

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

### npm trusted publishing config expiry (Oct 2, 2026 — BREAKING)

Unvalidated npm trusted publishing configurations now **expire 48 hours after creation**. This limits the risk of trusting a repository or project name that changes. Validated configs (via GitHub Actions OIDC with explicit validation) are exempt.

**CryptoDuels impact**: If any CI workflow uses npm trusted publishing without proper OIDC validation of the `repository` and `package_name`, publishing will fail after 48h. Fix: ensure the workflow's OIDC job request includes the correct `audience`, `repository`, and `package_name` claims so the config validates and persists.

> Fuente: [Unvalidated npm trusted publishing configurations now expire](https://github.blog/changelog/2026-10-02-unvalidated-npm-trusted-publishing-configurations-now-expire/) — Oct 2, 2026.

### npm staged publishing — creating new packages (Oct 2, 2026)

npm staged publishing now supports creating new packages (previously it could only publish to pre-existing ones). Use with a local session or granular access token, including stage-only tokens.

**CryptoDuels impact**: If the monorepo ever publishes npm packages via staged publishing, this now enables creating packages as part of the staging flow. Ensure `contentPolicy` and `DISCLOSURE` are set for dual-use content (see `references/secret-scanning.md`).

> Fuente: [npm staged publishing now supports creating new packages](https://github.blog/changelog/2026-10-02-npm-staged-publishing-now-supports-creating-new-packages/) — Oct 2, 2026.

## Secret Scanning — Oct 2026 Update

### Nuevos detectores automaticos (Oct 5, 2026)

GitHub expanded secret scanning coverage to detect new secret types:
- **Lovable Labs** partner tokens
- **Pydantic Services Inc.** API keys
- **Supabase** service role keys and anon keys

These are now part of GitHub's default secret scanning coverage and are automatically applied as push protection — no config needed. If a push is blocked by one of these detectors, review the alert and rotate the exposed secret.

> Fuente: [Secret scanning adds detectors for Lovable, Supabase, and more](https://github.blog/changelog/2026-10-05-secret-scanning-adds-detectors-for-lovable-supabase-and-more/) — Oct 5, 2026.

## Cobertura de secret scanning (Nov 2026) — que cubre aqui y que no

Tres capacidades nuevas de GitHub, evaluadas contra este repo antes de adoptarlas:

| Capacidad | Disponibilidad | ¿Aplica a CryptoDuels? |
|---|---|---|
| Escaneo de **logs de GitHub Actions** (preview, 9-nov-2026) | Solo Enterprise Cloud con **GitHub Secret Protection** o **Advanced Security** (incluye data residency en GHE.com); off por defecto | **N/A** — repo privado en plan Free/Team. No lo compres para esto: el problema que resuelve se evita con disciplina de logs |
| **Secret scanning on-demand** en la review de seguridad de Copilot (17-nov-2026) | Copilot CLI / app / SDK / code review; **off por defecto**, opt-in por repo en Settings > Copilot > Code review > Secret scanning | **Opcional** — útil justo aqui porque los agentes escriben codigo: `/security-review` sobre el trabajo del agente antes del merge |
| Detector **Cloudflare service token** (`cloudflare_access_service_token`, 12-nov-2026) | Estandar, sin config | **N/A** — no hay Cloudflare Access delante de Vercel ni del worker |

### Limites del escaneo de logs (no confundirlos con cobertura)

Cuando existe la licencia, GitHub escanea los logs al terminar el run y crea alertas (con validacion de los tipos soportados) que sobreviven al borrado del log. Lo que **no** hace en preview: no rellena logs anteriores (sin backfill), no detecta patrones genericos ni custom, no detecta secretos marcados por IA ni los ya enmascarados por Actions, y no emite notificaciones.

> Consecuencia operativa: un `echo "${{ secrets.X }}"` sigue siendo invisible para el escaner. La regla es **no imprimir nunca un secret**, no confiar en el escaner para atraparlo. Fuente: [Secret scanning detects secrets in GitHub Actions workflow logs](https://github.blog/changelog/2026-11-09-secret-scanning-detects-secrets-in-github-actions-workflow-logs/) — Nov 9, 2026; on-demand: [Secret scanning on demand for developers and agents](https://github.blog/changelog/2026-11-17-secret-scanning-on-demand-for-developers-and-agents/) — Nov 17, 2026; Cloudflare: [Secret scanning detects Cloudflare service tokens](https://github.blog/changelog/2026-11-12-secret-scanning-adds-a-detector-for-cloudflare/) — Nov 12, 2026.

### Las tres capas que SI cubren cada cambio en este repo

1. **`hooks-guard` → `secrets-guard`**: deniega en duro `write`/`edit` con private keys, tokens AWS/GitHub/provider, bloques PEM, JWTs, connection strings con credenciales o passwords hardcodeadas. No se negocia ni se rodea. Mapa completo en `docs/HOOKS-INVENTORY.md`.
2. **TruffleHog en los git hooks**: staged en pre-commit y rango empujado en pre-push (`scripts/hooks/pre-push.sh`, fail-closed si falta `.trufflehogignore`).
3. **`gitleaks` programado** cada 4 dias sobre el historial completo (`.github/workflows/secret-scan.yml` + `.gitleaks.toml`). Corre por `schedule`, no por PR: un check verde de "Secret Scan" **no** significa que ese PR se escaneo (ver `docs/runbooks/ci-runners.md`).

### `pull_request_target` bloqueado por defecto (2-dic-2026)

GitHub bloquea `pull_request_target` por defecto en **todos los repos publicos** (Free, Team y Enterprise Cloud; no GHES) salvo que una Actions event policy lo permita explicitamente. Arranca en modo evaluacion, avisa con brownouts y luego aplica en duro.

- Relevancia real aqui: el repo es **privado** (`cryptoduels-team/cryptoduels`) y **ningun workflow usa `pull_request_target`** — hoy es N/A.
- Se vuelve relevante el dia que el repo pase a publico, y es justo el vector de CVE-2026-45321 (ver Wave 4 en `references/secret-scanning.md`). Si algun workflow lo necesita: permitirlo por *workflow file targeting*, nunca en glob.

> Fuente: [pull_request_target blocked by default December 2](https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/) — Nov 2, 2026.

### Push protection para secretos detectados por IA (public preview, Nov 2026)

GitHub extendió push protection a secretos **no estructurados** (p. ej. passwords que ningún patrón detecta): el detector usa **contexto de código** para identificarlos y **bloquea el push**. Está en **public preview** y requiere **GitHub Advanced Security** (genera billing). También cubre las interacciones con el **GitHub MCP server** (solo repos públicos) y ofrece **delegated bypass**: privilegio de bypass/exención por actor.

- **¿Aplica a CryptoDuels?** **N/A** hoy: el repo es privado y el plan (Free/Team) no incluye GHAS. No comprar GHAS por esto: las capas 1–2 de arriba (`hooks-guard` → `secrets-guard` + TruffleHog en pre-commit) cubren la misma amenaza antes del push, sin billing.
- Si se adopta algún día: auditar los **delegated bypass** concedidos — una exención por actor es una vía de fuga permanente de secretos (subtractive: no concederla; si se concede, monitorizar su uso).

> Fuente: [Push protection — GitHub docs](https://docs.github.com/en/code-security/concepts/secret-security/push-protection) — verificado 2026-12-01.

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
| `ERROR_TRACKING_DSN` (opcional) | Vercel + Railway | **Solo si configurada** | Write-only, bajo riesgo, no rotar en ciclo |
| `NEXT_PUBLIC_*` | Vercel | Nunca | Público por diseno |

> **Regla crítica**: ante cualquier exposicion sospechosa (leak en log, acceso no autorizado, supply chain incident), rotar **inmediatamente** — no esperar al ciclo.

> **Compromiso del proveedor de hosting**: si el incidente es del proveedor (Railway, Vercel), el disparador no es "¿use el secreto en ese periodo?" sino "¿estaba almacenado ahi?". Se rotan todos los secretos de esa plataforma, en el orden de la seccion *Incidente de plataforma 2026-10-21*.

> **Tokens de `gh` en CI, scripts y agentes**: fuera del alcance de esta skill. La politica (suelo `gh >= 2.106.0`, tokens OAuth expirantes, nunca cachear `gh auth token`, `GH_TOKEN`/`GITHUB_TOKEN` no se refrescan) vive en la skill `github-pr`. El 2.106.0 corrige 7 GHSAs, entre ellos **GHSA-q2rq-2r2v-2jm5**: `gh skill update` podía instalar un skill de otro repo reutilizando el nombre (vector de supply chain para agentes). Fuente: [gh CLI releases](https://github.com/cli/cli/releases).

### Manual Rotation Process

1. Generate new secret
2. Update secret in secret store
3. Update applications to use new secret
4. Verify functionality
5. Revoke old secret

## Material de referencia

El contenido de profundidad de este documento vive en [`references/secret-scanning.md`](references/secret-scanning.md): Escaneo de logs de Actions, on-demand vía Copilot y detector Cloudflare (Nov 2026, con checklist si el repo pasa a público), Secret Scanning, npm v12 — install-time security defaults (Jul 8, 2026, GA), Wave 4 — CVE-2026-45321 (Mini Shai-Hulud, 2026-05-11), CI Artifacts — Nunca confes en ellos (CRITICO), Supply Chain Security — August 2026 Updates, Pin to Digests — Prevenir Supply Chain Poisoning (2026), npm trusted publishing expiry (Oct 2, 2026), Stateless App tokens (Oct 2, 2026), SLSA v1.2 Approved con Source Track, workflow lockfiles + artifact attestations, `secret_category`/`exclude_secret_types`/dismiss "Mitigated" (GHES 3.23). Related Skills.
