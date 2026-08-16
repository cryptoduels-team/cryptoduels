---
name: turborepo-monorepo
description: Turborepo monorepo configuration for CryptoDuels. turbo.json pipeline setup, workspace dependencies (contracts, apps/web, apps/worker, packages/shared), task caching, --filter for selective builds, --env-mode=loose for Railway env vars, --affected for incremental CI, shared TypeScript types without barrel imports, and split deploy (Vercel for web, Railway for worker). Triggers on turbo.json, Turborepo, monorepo, workspace, --filter, --affected, pnpm workspace, shared types, packages/shared. Trigger: cuando se configura el monorepo o se trabaja con workspaces
disable_model_invocation: false
allowed_tools:
  - Read Edit Write Glob Grep Bash
---

