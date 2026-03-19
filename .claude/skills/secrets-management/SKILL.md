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

## Vercel Environment Variables (proyecto actual)

### Scopes

Vercel soporta 3 scopes de env vars:
- **Production**: solo en deploy a produccion
- **Preview**: en deploys de PR/branch
- **Development**: para `vercel dev` local

Configurar via Vercel Dashboard > Project > Settings > Environment Variables.

### Variables del proyecto

```bash
# Production env vars configuradas en Vercel Dashboard:
# Cada proyecto define sus propias variables segun stack.
# Ejemplo generico:
API_SECRET=<secret-aleatorio>          # openssl rand -base64 32
NEXT_PUBLIC_APP_URL=https://cryptoduels.com
```

### Prefijo `NEXT_PUBLIC_`

- Variables con `NEXT_PUBLIC_` se exponen al **client-side** (bundle JS)
- NUNCA usar `NEXT_PUBLIC_` para secrets (API keys privadas, DB URLs, tokens)
- Solo para valores publicos: analytics ID, public API URL, feature flags publicos

### Archivos `.env`

- `.env.local` — secrets locales de desarrollo. **Nunca commitear** (debe estar en `.gitignore`)
- `.env.example` — template con nombres de variables sin valores reales. Commitear como documentacion
- `vercel env pull` — sincroniza env vars del proyecto a `.env.local` para desarrollo local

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

### Pre-commit Hook (TruffleHog)

TruffleHog detecta 700+ tipos de credenciales con verificacion de validez (no solo regex).

```bash
#!/bin/bash
# .git/hooks/pre-commit

# Check for secrets with TruffleHog
docker run --rm -v "$(pwd):/repo" \
  trufflesecurity/trufflehog:latest \
  filesystem --directory=/repo

if [ $? -ne 0 ]; then
  echo "Secret detected! Commit blocked."
  exit 1
fi
```

### CI/CD Secret Scanning

```yaml
secret-scan:
  runs-on: ubuntu-latest
  steps:
    - uses: actions/checkout@v4
    - name: TruffleHog scan
      uses: trufflesecurity/trufflehog@v3.88.0
      with:
        extra_args: --only-verified
```

> Verificado: 2026-03-18 — Fuentes: vercel.com/changelog (token formats + secret scanning), strongdm.com (JIT secrets trend 2026)
