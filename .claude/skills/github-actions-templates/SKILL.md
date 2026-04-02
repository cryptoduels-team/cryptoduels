---
name: github-actions-templates
description: >-
  Create production-ready GitHub Actions workflows for automated testing, building, and deploying
  applications. Use when setting up CI/CD with GitHub Actions, automating development workflows,
  or creating reusable workflow templates.
trigger: "cuando configures CI/CD con GitHub Actions, automatices workflows, o crees templates"
scope: shared
auto_invoke:
  - "crear workflows GitHub Actions"
  - "configurar CI/CD automatizado"
  - "crear workflow templates reutilizables"
  - "automatizar testing/build/deploy"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
---

# GitHub Actions Templates

Production-ready GitHub Actions workflow patterns for Next.js + Vitest + Playwright on Vercel.

> Verificado: 2026-04-02. Actions: checkout@v4, setup-node@v4, upload-artifact@v4 (proyecto actual). Latest: checkout@v6, setup-node@v6, upload-artifact@v7, cache@v5. Runner: ubuntu-latest = Ubuntu 24.04. Node 20 EOL abril 2026; runners default Node 24 desde 2026-06-02. **Q1 2026**: 1 vCPU Linux runner GA (container-based, 15min max, barato), macOS 26 GA (Apple Silicon arm64), ARC v0.14 multilabel support, runner pricing reducido hasta -39%, self-hosted min version enforcement v2.329.0 (desde Mar 16).

## Workflows del Proyecto

El proyecto tiene 2 workflows y 1 composite action:

```
.github/
├── actions/
│   └── setup/action.yml    # Composite: Node 20 + npm ci + turbo build prep
└── workflows/
    ├── ci.yml               # Lint → Test → Build + TypeCheck (parallel)
    └── e2e.yml              # Playwright E2E tests
```

### Composite Action (Setup reutilizable)

```yaml
# .github/actions/setup/action.yml
name: 'Setup Node & Dependencies'
inputs:
  node-version:
    default: '20'

runs:
  using: 'composite'
  steps:
    - uses: actions/setup-node@v4
      with:
        node-version: ${{ inputs.node-version }}
        cache: 'npm'
    - run: npm ci
      shell: bash
```

**Patron clave**: Extraer setup comun a composite action para DRY entre workflows.

### CI Workflow (Lint + Test + Build + TypeCheck)

```yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/setup
      - run: npm run lint

  typecheck:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/setup
      - run: npx tsc --noEmit

  test:
    runs-on: ubuntu-latest
    needs: lint
    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/setup
      - run: npm run test -- --run

  build:
    runs-on: ubuntu-latest
    needs: test
    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/setup
      - run: npm run build
```

**Patron**: Lint y TypeCheck corren en paralelo. Test depende de lint. Build depende de test.

### E2E Workflow (Playwright)

```yaml
name: E2E Tests
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  e2e:
    runs-on: ubuntu-latest
    timeout-minutes: 15

    steps:
      - uses: actions/checkout@v4
      - uses: ./.github/actions/setup
      - run: npx playwright install --with-deps chromium
      - run: npm run build
      - name: Start server and wait
        run: |
          npm run start > /tmp/nextjs-server.log 2>&1 &
          for i in $(seq 1 30); do
            HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/api/health 2>/dev/null || echo "000")
            if [ "$HTTP_CODE" = "200" ]; then exit 0; fi
            sleep 3
          done
          exit 1
      - run: npx playwright test
        env:
          CI: true
      - uses: actions/upload-artifact@v4
        if: ${{ !cancelled() }}
        with:
          name: playwright-report
          path: playwright-report/
          retention-days: 14
```

**Patrones clave**:
- **Health check loop**: Espera hasta 90s a que Next.js arranque
- **Artifact upload**: Sube report de Playwright siempre (incluso en fallo)

## Best Practices

| Practica | Ejemplo |
|----------|---------|
| Pin action versions | `@v6` no `@latest` ni `@master` |
| Composite actions para DRY | `.github/actions/setup/action.yml` |
| Cache npm | `cache: 'npm'` en setup-node |
| `needs` para dependencias | `needs: lint` antes de test |
| `timeout-minutes` en E2E | Evita jobs infinitos |
| `if: ${{ !cancelled() }}` | Upload artifacts incluso si falla |
| Health check del server | curl loop antes de E2E |
| Solo chromium en E2E CI | `playwright install --with-deps chromium` (ahorra tiempo) |

## Patrones Adicionales

### Reusable Workflow

```yaml
# .github/workflows/reusable-test.yml
on:
  workflow_call:
    inputs:
      node-version:
        required: false
        type: string
        default: '20'

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v6
      - uses: actions/setup-node@v6
        with:
          node-version: ${{ inputs.node-version }}
          cache: 'npm'
      - run: npm ci
      - run: npm test -- --run
```

### Deployment con Environments

```yaml
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: production
      url: https://cryptoduels.com

    steps:
      - uses: actions/checkout@v6
      # Vercel maneja el deploy automaticamente via GitHub integration
      # Este job sirve para gates de aprobacion manual
```

### Cache de Playwright Browsers

```yaml
- name: Cache Playwright browsers
  uses: actions/cache@v5
  with:
    path: ~/.cache/ms-playwright
    key: playwright-${{ runner.os }}-${{ hashFiles('package-lock.json') }}

- name: Install Playwright (cache miss)
  if: steps.cache.outputs.cache-hit != 'true'
  run: npx playwright install --with-deps chromium
```

## Action Versions (Mar 2026)

| Action | Proyecto usa | Latest | Runtime | Notas |
|--------|-------------|--------|---------|-------|
| `actions/checkout` | @v4 | **@v6** | Node 24 | v5 fue Node 24 inicial; v6 es latest estable |
| `actions/setup-node` | @v4 | **@v6** | Node 24 | Auto-cache npm si `packageManager` en package.json. `always-auth` eliminado |
| `actions/upload-artifact` | @v4 | **@v7** | Node 24 | Soporta upload sin zip (`archive: false`, solo archivos individuales) |
| `actions/download-artifact` | — | **@v8** | Node 24 | Requerido si upload-artifact@v7 con `archive: false` |
| `actions/cache` | @v4 | **@v5** | Node 24 | Backend cache v2 (desde feb 2025). Limite 10GB/repo |

v5+ requiere Actions Runner 2.327.1+. GitHub-hosted runners ya lo tienen (v2.332.0). v4 sigue funcionando pero usa Node 20 (EOL abril 2026).

### Runner Images (Mar 2026)

| Label | OS | Nota |
|-------|-----|------|
| `ubuntu-latest` | Ubuntu 24.04 | Default |
| `ubuntu-22.04` | Ubuntu 22.04 | Disponible |
| `ubuntu-slim` | Ubuntu (container) | 1 vCPU, GA ene 2026, para tareas ligeras |

Runner version actual: v2.332.0. Self-hosted requiere v2.329.0+ desde 2026-03-16.

### Node.js 20 Deprecation Timeline

Node 20 EOL en **abril 2026**. Cronograma de GitHub:

| Fecha | Evento |
|-------|--------|
| Ahora | Runner v2.332.0 soporta Node 20 y 24. Node 20 es default |
| **2026-06-02** | Runners usan **Node 24 por defecto**. Opt-out: `ACTIONS_ALLOW_USE_UNSECURE_NODE_VERSION=true` |
| Otoño 2026 | Node 20 eliminado completamente de runners |

Para probar antes: `FORCE_JAVASCRIPT_ACTIONS_TO_NODE24=true` como env var del workflow. Las actions v4 siguen usando Node 20 internamente — actualizar a v5+/v6+ para Node 24 nativo.

> **Nota**: Node 24 no soporta macOS 13.4- ni ARM32 self-hosted runners.

## Anti-Patterns

| DON'T | DO |
|-------|-----|
| `@latest` o `@master` en actions | Pin con `@v6` (o version major especifica) |
| Run tests without local chain in CI | Use Hardhat in-memory network |
| `npm install` en CI | `npm ci` (deterministic) |
| Instalar todos los browsers Playwright | Solo `chromium` en CI |
| Secrets hardcodeados en workflow | `${{ secrets.NAME }}` |
| Un workflow monolitico | Jobs separados con `needs` |
| Skip health check del server | Curl loop con timeout |

## Vercel Deployment

El proyecto usa **Vercel GitHub Integration** (deploy automatico). No necesita workflow de deploy manual. Vercel detecta pushes a `main` y PRs automaticamente.

Si se necesita deploy manual (ej: organization sin Vercel Pro):

```yaml
- name: Deploy to Vercel
  run: |
    npx vercel pull --yes --environment=production --token=${{ secrets.VERCEL_TOKEN }}
    npx vercel build --prod --token=${{ secrets.VERCEL_TOKEN }}
    npx vercel deploy --prebuilt --prod --token=${{ secrets.VERCEL_TOKEN }}
  env:
    VERCEL_ORG_ID: ${{ secrets.VERCEL_ORG_ID }}
    VERCEL_PROJECT_ID: ${{ secrets.VERCEL_PROJECT_ID }}
```

## Related Skills

| Necesidad | Skill |
|---|---|
| Gestión de secrets en CI (GitHub Secrets, Vercel) | `secrets-management` |
| Estrategias de deploy (canary, rollback, preview) | `deployment-strategies` |
| Performance tests en CI (k6, Lighthouse CI) | `performance-load-testing` |
| Vulnerability scanning en CI (TruffleHog, OWASP) | `vulnerability-scanner` |
| Monorepo Turborepo — turbo run en CI | `turborepo-monorepo` |
| Deploy de contratos (Hardhat test en CI) | `deploy-ronin`, `solidity-testing` |
