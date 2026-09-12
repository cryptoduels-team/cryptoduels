# Documentación de CryptoDuels

Índice de `docs/`. Cada archivo aparece exactamente una vez. Generado y
verificado contra el árbol de git el 2026-08-31 (skill `sync-project-docs`).
Las fechas "Última verificación" salen de `git log -1 --format=%cs` o de la
línea `Currency:` del propio documento — nunca inventadas.

Los documentos de código viven en inglés por convención de artefactos; el
corpus histórico de este directorio es bilingüe (español para docs de
producto/operación).

## Núcleo del producto

| Documento | Cubre | Última verificación |
|---|---|---|
| [SPEC.md](SPEC.md) | Especificación general del producto | 2026-08-31 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | High-level, flujo de duelo, componentes, índice de trade-offs | 2026-09-11 |
| [STACK.md](STACK.md) | Stack y dependencias por workspace | 2026-08-31 |
| [ECONOMY.md](ECONOMY.md) | Tiers, fees, distribución, costes | 2026-08-31 |
| [GAMES.md](GAMES.md) | Juegos VRF + skill, plugin system | 2026-08-31 |
| [RONIN.md](RONIN.md) | Ecosistema Ronin (post-L2), SDKs, gas | 2026-08-31 |
| [SECURITY.md](SECURITY.md) | Invariantes, edge cases, checklist auditoría | 2026-08-31 |
| [CONVENTIONS.md](CONVENTIONS.md) | Convenciones de desarrollo | 2026-08-31 |
| [PHASES.md](PHASES.md) | Fases de implementación y roadmap | 2026-08-31 |
| [COMPETITORS.md](COMPETITORS.md) | Estudio de mercado (snapshot 2026-03) | 2026-08-31 |
| [PRE-MAINNET-CHECKLIST.md](PRE-MAINNET-CHECKLIST.md) | Gate de mainnet | 2026-08-31 |

## Seguridad y cumplimiento

| Documento | Cubre | Última verificación |
|---|---|---|
| [security/threat-model.md](security/threat-model.md) | STRIDE sobre las 6 trust boundaries | 2026-08-31 |
| [compliance.md](compliance.md) | Matriz RGPD + CRA (NIS2 excluida) | 2026-08-31 |
| [NOTICE-alfred-dev.md](NOTICE-alfred-dev.md) | Atribución MIT de archivos derivados de alfred-dev | 2026-08-31 |

## Constituciones de dominio (spec ejecutable + property tests)

| Documento | Dominio | Última verificación |
|---|---|---|
| [VAULT-CONSTITUTION.md](VAULT-CONSTITUTION.md) | contracts/vault | 2026-06-20 |
| [RESOLVER-CONSTITUTION.md](RESOLVER-CONSTITUTION.md) | contracts/resolver | 2026-06-20 |
| [SIWE-CONSTITUTION.md](SIWE-CONSTITUTION.md) | worker/auth | 2026-06-20 |
| [SCHEMAS-CONSTITUTION.md](SCHEMAS-CONSTITUTION.md) | shared/schemas | 2026-06-20 |
| [DUELS-CONSTITUTION.md](DUELS-CONSTITUTION.md) | worker/duels | 2026-06-20 |
| [LISTENER-CONSTITUTION.md](LISTENER-CONSTITUTION.md) | worker/listener | 2026-06-20 |
| [PROCESSOR-CONSTITUTION.md](PROCESSOR-CONSTITUTION.md) | worker/processor | 2026-08-31 |
| [MATCHMAKING-CONSTITUTION.md](MATCHMAKING-CONSTITUTION.md) | worker/matchmaking | 2026-06-20 |
| [NONCE-QUEUE-CONSTITUTION.md](NONCE-QUEUE-CONSTITUTION.md) | worker/nonce-queue | 2026-06-20 |
| [WS-SAGA-CONSTITUTION.md](WS-SAGA-CONSTITUTION.md) | worker/ws-saga | 2026-06-20 |
| [INFRA-CONSTITUTION.md](INFRA-CONSTITUTION.md) | worker/infra | 2026-07-12 |
| [WS-SERVER-CONSTITUTION.md](WS-SERVER-CONSTITUTION.md) | worker/ws-server | 2026-07-12 |
| [CHESS-CONSTITUTION.md](CHESS-CONSTITUTION.md) | worker/chess | 2026-07-12 |
| [WALLET-CONSTITUTION.md](WALLET-CONSTITUTION.md) | web/wallet | 2026-05-06 |
| [DUEL-GAMES-CONSTITUTION.md](DUEL-GAMES-CONSTITUTION.md) | web/duel + web/games | 2026-08-31 |
| [MATCHMAKING-WS-CONSTITUTION.md](MATCHMAKING-WS-CONSTITUTION.md) | web/matchmaking + web/ws cliente | 2026-08-31 |
| [AUTH-LOBBY-SHARED-CONSTITUTION.md](AUTH-LOBBY-SHARED-CONSTITUTION.md) | web/auth + web/lobby + web/shared | 2026-08-31 |

## Hooks y tooling

| Documento | Cubre | Última verificación |
|---|---|---|
| [HOOKS-INVENTORY.md](HOOKS-INVENTORY.md) | Estado actual de enforcement hooks | 2026-09-12 |
| [HOOKS-PLAN.md](HOOKS-PLAN.md) | Plan histórico del rebuild (superseded) | 2026-08-31 |

## ADRs — `docs/adr/` (convención `NNNN-slug.md`)

| Documento | Decisión | Fecha |
|---|---|---|
| [adr/0007-bdd-layer-boundary.md](adr/0007-bdd-layer-boundary.md) | BDD layer boundary — real vs mock steps | 2026-08-01 |
| [adr/0008-redis-fail-closed.md](adr/0008-redis-fail-closed.md) | Fail-closed en caída de Redis | 2026-08-06 |
| [adr/0009-effect-adoption.md](adr/0009-effect-adoption.md) | Adopción de effect — capa RPC resiliente | 2026-09-02 |
| [adr/0010-tgrep-code-search.md](adr/0010-tgrep-code-search.md) | tgrep única vía de búsqueda textual de código | 2026-09-10 |

## Runbooks — `docs/runbooks/`

| Documento | Incidente cubre | Última verificación |
|---|---|---|
| [runbooks/operator-wallet-down.md](runbooks/operator-wallet-down.md) | Operator wallet caída/agotada | 2026-08-31 |
| [runbooks/vrf-callback-stuck.md](runbooks/vrf-callback-stuck.md) | Callback VRF atascado | 2026-08-31 |
| [runbooks/mass-cancel.md](runbooks/mass-cancel.md) | Mass cancel / incidente sistémico | 2026-08-31 |
| [runbooks/bot-consent-flip.md](runbooks/bot-consent-flip.md) | Consent flip de bots | 2026-08-04 |
| [runbooks/qa-saigon-railway-setup.md](runbooks/qa-saigon-railway-setup.md) | Setup QA Saigon/Railway | 2026-08-24 |
| [runbooks/vercel-preview-build-cache.md](runbooks/vercel-preview-build-cache.md) | Cache build de Vercel envenenada (stub pnpm) | 2026-09-01 |
| [runbooks/postmortem-2026-08-31-vercel-preview-pnpm-cache.md](runbooks/postmortem-2026-08-31-vercel-preview-pnpm-cache.md) | Postmortem previews Vercel caídos | 2026-09-01 |
| [runbooks/postmortem-template.md](runbooks/postmortem-template.md) | Plantilla de postmortem | 2026-08-31 |

## Templates — `docs/templates/`

| Template | Uso | Última verificación |
|---|---|---|
| [templates/adr.md](templates/adr.md) | Nuevos ADRs (formato 0008, NNNN-slug) | 2026-08-31 |
| [templates/test-plan.md](templates/test-plan.md) | Planes de test por feature/release | 2026-08-31 |
| [templates/threat-model.md](templates/threat-model.md) | Modelos STRIDE | 2026-08-31 |
| [templates/sbom.md](templates/sbom.md) | SBOM CycloneDX por workspace | 2026-08-31 |
| [templates/compliance.md](templates/compliance.md) | Matrices RGPD+CRA | 2026-08-31 |

## BDD — roadmap y auditoría (`docs/bdd-roadmap/`, `docs/bdd-audit/`)

| Documento | Contenido | Última verificación |
|---|---|---|
| [bdd-roadmap/00-overview.md](bdd-roadmap/00-overview.md) | Visión general del roadmap BDD | 2026-08-20 |
| [bdd-roadmap/CONTEXT.md](bdd-roadmap/CONTEXT.md) | Contexto del dominio BDD | 2026-08-06 |
| [bdd-roadmap/00-infrastructure.md](bdd-roadmap/00-infrastructure.md) | Fase 0 — infraestructura | 2026-08-16 |
| [bdd-roadmap/01-auth-wallet.md](bdd-roadmap/01-auth-wallet.md) | Fase 1 — auth + wallet | 2026-08-16 |
| [bdd-roadmap/02-duel-lifecycle.md](bdd-roadmap/02-duel-lifecycle.md) | Fase 2 — ciclo de duelo | 2026-08-02 |
| [bdd-roadmap/03-matchmaking-engine.md](bdd-roadmap/03-matchmaking-engine.md) | Fase 3 — matchmaking | 2026-08-16 |
| [bdd-roadmap/04-game-resolution.md](bdd-roadmap/04-game-resolution.md) | Fase 4 — resolución de juegos | 2026-08-06 |
| [bdd-roadmap/05-ws-protocol.md](bdd-roadmap/05-ws-protocol.md) | Fase 5 — protocolo WS | 2026-08-10 |
| [bdd-roadmap/06-blockchain-events.md](bdd-roadmap/06-blockchain-events.md) | Fase 6 — eventos on-chain | 2026-08-16 |
| [bdd-roadmap/07-monitoring-reliability.md](bdd-roadmap/07-monitoring-reliability.md) | Fase 7 — monitoring | 2026-08-16 |
| [bdd-roadmap/REPORT-2026-08-18.md](bdd-roadmap/REPORT-2026-08-18.md) | Reporte de avance | 2026-08-20 |
| [bdd-audit/duel-lifecycle-audit-report.md](bdd-audit/duel-lifecycle-audit-report.md) | Auditoría duel-lifecycle | 2026-08-20 |

## Narrativas y desgloses (histórico)

| Documento | Contenido | Última verificación |
|---|---|---|
| [narrativas/bdd-ws-protocol-puntos-1-2.md](narrativas/bdd-ws-protocol-puntos-1-2.md) | Narrativa BDD WS protocol | 2026-08-06 |
| [narrativas/review-pr957-dashboard.md](narrativas/review-pr957-dashboard.md) | Dashboard review PR #957 | 2026-08-06 |
| [narrativas/review-pr957-narrativa.md](narrativas/review-pr957-narrativa.md) | Narrativa review PR #957 | 2026-08-06 |
| [desglose/pnpm-overrides-migration.md](desglose/pnpm-overrides-migration.md) | Migración pnpm overrides | 2026-08-03 |

## Stale / a vigilar

- Constituciones de worker/contracts sin re-verificar desde 2026-06/07
  (12 docs en la tabla de arriba con fecha < 2026-08): el código ha evolucionado
  (p. ej. roles AccessControl, pong). Re-verificar en el próximo ciclo de
  hardening que les corresponda.
- [COMPETITORS.md](COMPETITORS.md): datos de mercado de terceros son snapshot
  2026-03-27 — requieren re-verificación externa antes de decidir con ellos.

## Reglas del índice

- Documento nuevo bajo `docs/` → añadir su fila aquí (skill `sync-project-docs`).
- Los markers `> Currency: verified against codebase YYYY-MM-DD.` near the top
  are refreshed by the same skill or by `docs(chore)` cycles.
- `AGENTS.md` (raíz y zonas) NO vive aquí: lo gestiona la skill `skill-sync`.
