# TDD roadmap — CryptoDuels

> Auditoría del estado de TDD por dominio y plan de pulido antes de la implementación real del emparejamiento.
>
> **Fecha:** 2026-05-04
> **Referencia:** `worker/matchmaking` está en nivel A (constitución + property tests + invariantes + mutation testing). Es el patrón a replicar.
> **Objetivo:** llevar todo el proyecto a nivel A antes de pasar de la spec ejecutable a código real.

---

## Niveles de exigencia

| Nivel | Tiene |
|---|---|
| **A** matchmaking-grade | property tests + invariantes nombrados + constitución doc + mutation testing al techo honesto |
| **B+** | mutation + tests amplios + algún anchor (invariantes o constitución) |
| **B** | mutation + tests decentes |
| **C** | tests unitarios mínimos |
| **D** | sin cobertura significativa |

---

## Inventario por dominio

| ✓ | Dominio | Nivel actual | Hueco hasta A |
|---|---|---|---|
| ✅ | `worker/matchmaking` | **A** | — (referencia) |
| ☐ | `worker/processor` | B+ | property + invariantes INV-X ejecutables |
| ✅ | `worker/nonce-queue` | **A** | — (matchmaking-grade: constitución + 7 INV-X property tests + REGRESSION pin #597; mutation testing baseline 80.82% PR #225) |
| ☐ | `worker/listener` | B | constitución + property + invariantes |
| ☐ | `worker/ws-server` | B | constitución + property + invariantes |
| ☐ | `worker/ws-saga` | B | constitución + property + invariantes |
| ☐ | `worker/siwe` | B | property + constitución |
| ☐ | `worker/duels` (creator + reaper + reconcile) | B | constitución + property |
| ☐ | `worker/chess` | C | constitución + property + invariantes + mutation |
| ☐ | `worker/infra` (mutex, breaker, retry, etc.) | C | property en concurrencia/resiliencia |
| ☐ | `contracts/vault` | A− | mutation testing del `.sol` diferido — Vertigo-rs solo Foundry + Gambit sin runner. Cubierto por property tests + storage layout gate (P1.1.a/b/c) |
| ✅ | `contracts/resolver` | **A** | — (matchmaking-grade: constitución + property tests + INV-* + storage layout sentinel; mutation testing `.sol` diferido conscientemente con mismo razonamiento que vault — ver `docs/RESOLVER-CONSTITUTION.md` §12) |
| ☐ | `contracts/deploy` | D | cobertura por integration, no spec TDD |
| ☐ | `shared/schemas` | C | property tests sobre schemas |
| ☐ | `web/wallet` | C | property en flujos de dinero |
| ☐ | `web/duel` + `web/games/*` | C | property en resolvers |
| ☐ | `web/matchmaking` + `web/ws` (cliente) | C | tests boundary cliente |
| ☐ | `web/auth` + `web/lobby` + `web/shared/lib` | C | tests boundary mínimos |

> Los nombres de la columna **Dominio** son agrupaciones lógicas por dominio de negocio (screaming arch), no rutas 1:1. Equivalencias: `worker/processor` → `apps/worker/src/events/processor.ts`; `worker/listener` → `apps/worker/src/events/listener.ts`; `worker/nonce-queue` → `apps/worker/src/operator/nonce-queue.ts`; `worker/ws-server` → `apps/worker/src/ws/server.ts`; `worker/ws-saga` → `apps/worker/src/ws/saga/`; `worker/siwe` → `apps/worker/src/auth/siwe.ts`; `contracts/vault` → `contracts/contracts/CryptoDuelsVault.sol`; `contracts/resolver` → `contracts/contracts/GameResolver.sol`.

---

## Priorización (filtro senior — fondos primero)

### P1 — Custodia directa de fondos

1. `contracts/vault` — es el dinero. Invariantes ya existen, falta formalizar.
2. `contracts/resolver` — determina ganadores. Sin invariantes ni property.
3. `worker/nonce-queue` — coordina TODAS las txs del operator.
4. `worker/ws-saga` — orquesta `match → createDuel → VRF → resolve → payout`.

### P2 — Seguridad de boundaries y auth

5. `worker/siwe` — replay, origin, nonce reuse con property.
6. `worker/duels` — ciclo de vida del duelo (creator + reaper + reconcile).
7. `shared/schemas` — frontera web↔worker.

### P3 — Resiliencia y observabilidad

8. `worker/listener` — reorgs + missed blocks + dedup.
9. `worker/processor` — invariantes ejecutables nombrados (INV-X).
10. `worker/ws-server` — sessions + delivery + heartbeat.
11. `worker/infra/player-mutex` + circuit-breaker + retry.

### P4 — Juegos y UX

12. `worker/chess` + anti-cheat.
13. `web/wallet` — flujos `deposit` / `withdraw`.
14. `web/duel` + `web/games/*` — resolvers cliente.
15. `web/matchmaking` + `web/ws` — cliente.

### P5 — Superficie baja

16. `web/auth` + `web/lobby` + `web/shared/lib`.
17. `contracts/deploy` — cubrir con integration, no spec TDD.

---

## Notas que cambian el plan

- **Contracts es Hardhat, no Foundry.** Property tests con `fast-check` + `chai` sobre contrato deployado en Hardhat Network, no `forge fuzz` ni `forge invariant`.
- **`contracts/vault` ya tiene 5 invariantes** en `contracts/test/invariants/` (`accounting`, `fee-exactness`, `in-duel-consistency`, `multi-tier-escrow`, `vrf-idempotency`). El trabajo aquí es **formalizar** (constitución + nombres `INV-X` + property tests explícitos + mutation), no inventar de cero.
- **`worker/matchmaking` ya está en A.** Sirve como patrón visual de cómo se ve un dominio completo: `MATCHMAKING-CONSTITUTION.md` + 3 archivos `*.property.test.ts` + 23 property tests + 4 `it.todo` para INV-Consent + entry en `stryker.config.json`.

---

## Patrón a replicar (matchmaking-grade)

Para llevar un dominio de su nivel actual a A:

1. **Constitución doc** en `docs/<DOMINIO>-CONSTITUTION.md` — estructura espejo de `MATCHMAKING-CONSTITUTION.md` v2.1: header + glosario + diagrama mermaid + invariantes nombrados + decision log + traceability matrix.
2. **Property tests** con `fast-check` (`*-model.property.test.ts` o equivalente) que generen escenarios automáticamente y verifiquen el comportamiento contra el modelo simulado.
3. **Invariantes ejecutables** nombrados `INV-X` (ej. `INV-FundSafety`, `INV-Consent`, `INV-Idempotency`) — uno por archivo si aplica, o agrupados por dominio cuando sea natural.
4. **Mutation testing** vía Stryker — añadir el archivo al array `mutate` de `stryker.config.json` y empujar el score al techo honesto (sin tests de complacencia, dejar survivors funcionalmente equivalentes documentados).
5. **Sub-spec** si emerge un eje crítico transversal (ej. "fund safety", "session lifecycle", "delivery guarantees") — anclado desde la constitución principal.

---

## Estado y próximo paso

**Estado actual** (2026-05-04 post P1.1.c):
- ✅ **P1.1.a** — `docs/VAULT-CONSTITUTION.md` creado (PR #250)
- ✅ **P1.1.b** — Property tests `fast-check` + INV-* formalizado (PR #252) + cleanup helpers (PR #253) + DUEL_FIELD sentinel (PR #254)
- ✅ **P1.1.c parcial** — Storage layout gate custom (`pnpm storage:check`) + sentinel E2E (`storage-layout.sentinel.test.ts`)
- ⏸ **P1.1.c diferido** — Mutation testing del `.sol`: Vertigo-rs solo Foundry, Gambit sin test runner. Coste/beneficio negativo dado que property tests P1.1.b cubren ~80%. Ver `VAULT-CONSTITUTION.md` §12 para razonamiento completo.

**`contracts/vault` queda en nivel A−** (matchmaking-grade salvo mutation testing del `.sol`, conscientemente diferido).

**Estado actual** (2026-05-05 post P1.2):
- ✅ **P1.2** — `docs/RESOLVER-CONSTITUTION.md` (14 secciones) + `contracts/test/invariants/resolver.property.test.ts` (4 invariantes ejecutables: `INV-Domain`, `INV-Symmetry`, `INV-Tiebreaker`, `INV-DomainGuard`). `contracts/resolver` pasa de C → **A**. Mutation testing del `.sol` diferido con mismo razonamiento que vault.

**Estado actual** (2026-05-05 post P1.3):
- ✅ **P1.3** — `docs/NONCE-QUEUE-CONSTITUTION.md` (14 secciones) + `apps/worker/src/operator/nonce-queue.property.test.ts` (7 invariantes ejecutables con `fast-check` 4.7: `INV-Sequential`, `INV-Conservation`, `INV-Mutex`, `INV-DrainTerminal`, `INV-RetryBound`, `INV-NoSpuriousRetry`, `INV-ReSyncOnFailure` + REGRESSION pin bug #597). `worker/nonce-queue` pasa de B+ → **A**. Mutation baseline 80.82% (PR #225) preservado.

**Próximo paso propuesto:** **P1.4 — `worker/ws-saga`** (B → A): orquesta `match → createDuel → VRF → resolve → payout`. Necesita constitución + property tests sobre el lifecycle saga + invariantes `INV-X` con compensación. Es el último de la fila P1 (custodia directa de fondos).
