# Sprint Journal — cryptoduels
**Fecha**: 26/06/2026

## Resumen
- **Commits hoy**: 4 (excluyendo el sprint journal propio)
- **Archivos tocados (últimos 5 commits)**: .atl/.skill-registry.cache.json, .atl/skill-registry.md, .audit-allowlist.json, .deepsec/pnpm-lock.yaml, .opencode/skills/enforce-skills/SKILL.md, .opencode/skills/enforce-skills/references/agnostic-design.md, .opencode/skills/enterprise-review/SKILL.md, .opencode/skills/enterprise-review/references/auto-fix-policy.md, .opencode/skills/enterprise-review/references/quality-gates.md, .opencode/skills/enterprise-review/references/rollback-protocol.md, CLAUDE.md, HOOKS-INVENTORY.md, SPRINT-JOURNAL-2026-06-25.md, TDD-ROADMAP.md, apps/web/package.json, apps/web/proxy.ts, apps/web/src/security/trusted-types.ts, apps/web/src/shared/hooks/useOnActivation.ts, apps/web/tsconfig.json, apps/worker/package.json, apps/worker/src/health/server.ts, apps/worker/src/index.ts, apps/worker/src/matchmaking/pause-controller.test.ts, apps/worker/src/matchmaking/pause-controller.ts, apps/worker/src/operator/balance-monitor.test.ts, apps/worker/src/operator/balance-monitor.ts, apps/worker/src/ws/commands/join-queue.ts, apps/worker/src/ws/handlers.ts, package.json, packages/shared/package.json, packages/shared/src/types/index.ts, packages/shared/src/types/watchdog.ts, pnpm-lock.yaml

## Commits

#### Features
- `4c17451` — feat(worker): autonomous watchdog — balance monitor + pause controller
  - OperatorBalanceMonitor: 60s RON balance poll con 4 niveles + debounce
  - MatchmakingPauseController: pausa/reanudo multi-motivo vía Set
  - HealthServer: /readyz reporta estado de pausa de matchmaking
  - WS commands: JOIN_QUEUE rechazado cuando matchmaking está pausado
  - batchCancel revertido (DuelReaper ya gestiona duels atascados)
  - 28 tests TDD, 0 regresiones

#### Fixes
- `9bc521f` — fix(frontend): restore Vercel build — TS 6.0 DOM type removals
  - TS 6.0 eliminó TrustedTypePolicy y document.prerendering de lib.dom.d.ts
  - Añadido 'trusted-types' al array de types
  - Ajustados types de política de dompurify
  - Corregido ESM interop y acceso bracket a prerendering

#### Chores
- `4deaa6d` — Merge branch 'chore/security-hardening-fixes' into main
  - Eliminación de CLAUDE.md, HOOKS-INVENTORY.md, TDD-ROADMAP.md
  - Añadido .audit-allowlist.json (tracking FP enterprise-review)
  - Regeneración de pnpm-lock.yaml post-merge conflict resolution
- `34a947a` — chore: remove CLAUDE.md, HOOKS-INVENTORY.md, TDD-ROADMAP.md — migrate to OpenCode context
  - Eliminado CLAUDE.md (superseded por AGENTS.md + GGA-rules.md)
  - Eliminado HOOKS-INVENTORY.md (hooks migrados a .opencode/skills/)
  - Eliminado TDD-ROADMAP.md (absorbido en SDD workflow)
  - Añadido .audit-allowlist.json
  - Limpieza de docs de enterprise-review y enforce-skills

## Work in Progress
- **Branches remotos activos detectados** (sin fusionar):
  - `chore/e2e-full-flow-verification`
  - `chore/f2-p1-3-mark-done`
  - `chore/f3-g2-skip-todo-policy`
  - `chore/f3-g3-shared-coverage`
  - `chore/f3-g4-docs-drift`
  - `chore/fase-2-correct-p1-status`
  - `chore/fase-2-doc-drift-fix`
  - `chore/harden-enforce-skills-pipeline`
  - `chore/listener-mutation-round-2`
  - `chore/matchmaking-tdd-polish`
  - `chore/matchmaking-tdd-polish-r2`
  - `chore/migration-plan-opencode-nan`
  - `chore/opencode-harden-shared-skills`
  - `chore/post-training-skills-audit`
  - `chore/security-hardening-fixes` (ya fusionada)
  - `dependabot/...` (3 branches de dependencias)
  - `docs/path-b-engram-1099-update`
  - `docs/processor-constitution`
  - `feature/enforce-skills-v2-agnostic`
  - `feature/f2-p0-red5-withdraw`
  - `feature/f2-p1-1-vault-mutation-campaign`
  - `feature/f2-p1-2-resolver-campaign`
  - `feature/f2-p1-pre-mainnet-campaign`
  - `feature/f3-g2b-skip-policy-hook`
  - `feature/gga-security-bunker`
  - `feature/hooks-alto-valor`
  - `feature/hooks-medio-valor`
  - `feature/hooks-rebuild`
  - `feature/hooks-tier1-tier2-orphans`
  - `feature/pong-p3-client`
  - `feature/pre-commit-hook-storage-drift`
  - `fix/listener-reconnect-stuck`
  - `fix/storage-layout-baseline-ast-drift`
- Repositorio limpio (sin cambios sin confirmar locales).

## Observaciones
- Actividad significativa en las últimas 24 horas.
- **Hit destacado**: Implementación del autonomous watchdog en worker (balance monitor + pause controller) con cobertura TDD completa.
- **Breaking fix crítico**: Corrección de build de Vercel por cambios en TS 6.0 (DOM types removidos).
- **Migración documentacional**: Eliminación de CLAUDE.md, HOOKS-INVENTORY.md, TDD-ROADMAP.md; migración a OpenCode context.
- Alto volumen de branches remotos (30+) sugiere actividad paralela intensa en features, chores y fixes.
