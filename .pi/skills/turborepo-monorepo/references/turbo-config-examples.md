# CryptoDuels — Turborepo Config Examples

Complete, copy-paste-ready files for the CryptoDuels monorepo.

---

## 1. `turbo.json` (root)

```json
{
  "$schema": "https://turbo.build/schema.json",
  "globalEnv": ["NODE_ENV", "CI"],
  "tasks": {
    "compile": {
      "dependsOn": ["^compile"],
      "outputs": [
        "artifacts/**",
        "typechain-types/**",
        "generated/abis/**",
        "generated/artifacts/**"
      ]
    },
    "build": {
      "dependsOn": ["^build"],
      "outputs": [
        ".next/**",
        "!.next/cache/**",
        "dist/**"
      ],
      "env": [
        "NEXT_PUBLIC_WS_URL",
        "NEXT_PUBLIC_CHAIN_ID",
        "NEXT_PUBLIC_USDC_ADDRESS",
        "NEXT_PUBLIC_VAULT_ADDRESS",
        "SENTRY_DSN",
        "RONIN_RPC_URL",
        "VAULT_ADDRESS",
        "USDC_ADDRESS"
      ]
    },
    "test": {
      "dependsOn": ["^build"],
      "outputs": []
    },
    "test:coverage": {
      "dependsOn": ["^build"],
      "outputs": ["coverage/**"]
    },
    "lint": {},
    "type-check": {
      "dependsOn": ["^build"],
      "outputs": []
    },
    "dev": {
      "cache": false,
      "persistent": true
    }
  }
}
```

> **Nota**: este ejemplo refleja el turbo.json real del repo (verificado 2026-08-04). Schema `turbo.build/schema.json`. Sin `globalDependencies` — las tasks usan `inputs` selectivos con `$TURBO_ROOT$` cuando aplica.

---

## 2. `pnpm-workspace.yaml` (root)

```yaml
packages:
  - "apps/*"
  - "packages/*"
  - "contracts"
```

---

## 3. Root `package.json`

```json
{
  "name": "cryptoduels",
  "version": "0.0.0",
  "private": true,
  "packageManager": "pnpm@12.1.0",
  "scripts": {
    "build": "turbo run build",
    "build:web": "turbo run build --filter=web",
    "build:worker": "turbo run build --filter=worker --env-mode=loose",
    "test": "turbo run test",
    "test:contracts": "turbo run test --filter=@cryptoduels/contracts",
    "lint": "turbo run lint",
    "dev": "turbo run dev --persistent",
    "compile": "turbo run compile",
    "type-check": "turbo run type-check",
    "clean": "turbo run clean && rm -rf node_modules"
  },
  "devDependencies": {
    "turbo": "^2.10.9",
    "typescript": "^5.7.0"
  }
}
```

---

## 4. `packages/shared/package.json`

```json
{
  "name": "@cryptoduels/shared",
  "version": "0.0.0",
  "private": true,
  "description": "Shared types, constants and validation for CryptoDuels",
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts",
    "./types/*": "./src/types/*.ts",
    "./constants/*": "./src/constants/*.ts"
  },
  "scripts": {
    "lint": "eslint src/",
    "type-check": "tsc --noEmit"
  },
  "devDependencies": {
    "typescript": "^5.7.0"
  }
}
```

---

## 5. `packages/shared/tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noEmit": true,
    "declaration": true,
    "isolatedModules": true,
    "skipLibCheck": true
  },
  "include": ["src/**/*.ts"],
  "exclude": ["node_modules"]
}
```

---

## 6. `.github/workflows/ci.yml`

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: true

jobs:
  ci:
    name: Build, Test, Lint
    runs-on: ubuntu-latest

    steps:
      - name: Checkout
        uses: actions/checkout@v4
        with:
          fetch-depth: 0  # Required for --affected change detection

      - name: Setup pnpm
        uses: pnpm/action-setup@v4
        # No `version:` input — resolves pnpm from `packageManager` in package.json.

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: "pnpm"

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Cache Turborepo
        uses: actions/cache@v4
        with:
          path: .turbo
          key: ${{ runner.os }}-turbo-${{ github.sha }}
          restore-keys: |
            ${{ runner.os }}-turbo-

      - name: Build (affected only)
        run: pnpm turbo run build --affected

      - name: Test (affected only)
        run: pnpm turbo run test --affected

      - name: Lint (affected only)
        run: pnpm turbo run lint --affected

      - name: Type check (affected only)
        run: pnpm turbo run type-check --affected
```

**Notes**:
- `fetch-depth: 0` is mandatory — `--affected` uses full git history.
- `concurrency` cancels stale PR runs automatically.
- The `.turbo` cache is keyed by commit SHA; fallback restores any prior turbo cache.

---

## 7. `apps/web/package.json`

```json
{
  "name": "web",
  "version": "0.0.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "type-check": "tsc --noEmit"
  },
  "dependencies": {
    "@cryptoduels/shared": "workspace:*",
    "next": "^16.2.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "typescript": "^5.7.0",
    "@types/react": "^19.0.0",
    "@types/node": "^22.0.0"
  }
}
```

---

## 8. `apps/worker/package.json`

```json
{
  "name": "worker",
  "version": "0.0.0",
  "private": true,
  "scripts": {
    "dev": "ts-node src/index.ts",
    "build": "tsc",
    "start": "node dist/index.js",
    "lint": "eslint src/",
    "type-check": "tsc --noEmit"
  },
  "dependencies": {
    "@cryptoduels/shared": "workspace:*",
    "ws": "^8.18.0",
    "viem": "^2.x"
  },
  "devDependencies": {
    "typescript": "^5.7.0",
    "@types/node": "^22.0.0",
    "@types/ws": "^8.5.0",
    "ts-node": "^10.9.0"
  }
}
```

---

## 9. `railway.json` (repo root, RAILPACK builder)

Live CryptoDuels config (root `railway.json` — Nixpacks is deprecated):

```json
{
  "$schema": "https://railway.com/railway.schema.json",
  "build": {
    "builder": "RAILPACK",
    "buildCommand": "pnpm install && pnpm --filter worker build",
    "watchPatterns": ["apps/worker/**", "packages/shared/**"]
  }
}
```

RAILPACK resolves the pnpm version from `packageManager` via Mise — no hardcoded pnpm version anywhere.

**Why `--env-mode=loose` (only when building through turbo)**: Railway injects env vars at build time (e.g., `RAILWAY_ENVIRONMENT`, `RAILWAY_GIT_COMMIT_SHA`) that are not declared in `turbo.json`. Strict mode (default) would fail because these undeclared vars are filtered out. Loose mode lets all vars through. The live command above calls the worker's own build script directly, so the flag is not needed unless the build is routed via `turbo run build --filter=worker`.

**Alternative (strict + declared)** — add Railway vars to turbo.json to stay in strict mode:
```json
{
  "tasks": {
    "build": {
      "env": [
        "RONIN_RPC_URL",
        "VAULT_ADDRESS",
        "USDC_ADDRESS",
        "OPERATOR_PRIVATE_KEY",
        "RAILWAY_ENVIRONMENT",
        "RAILWAY_GIT_COMMIT_SHA"
      ]
    }
  }
}
```

---

## 10. `.gitignore` additions for Turborepo

```gitignore
# Turborepo local cache
.turbo

# Build outputs (per workspace)
.next/
dist/
artifacts/
typechain-types/
cache/
coverage/
```

---

## 11. Vercel Project Settings (apps/web)

In Vercel dashboard or `vercel.json`:

```json
{
  "buildCommand": "cd ../.. && turbo run build --filter=web",
  "outputDirectory": "apps/web/.next",
  "installCommand": "pnpm install --frozen-lockfile",
  "framework": "nextjs"
}
```

Or set in Vercel UI:
- **Root Directory**: `apps/web`
- **Build Command**: *(override)* `cd ../.. && turbo run build --filter=web`
- **Install Command**: `pnpm install --frozen-lockfile`

No `--env-mode` needed — Vercel manages env vars natively and they're declared in `turbo.json`.
