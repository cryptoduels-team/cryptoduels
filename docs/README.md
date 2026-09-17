# Documentación de CryptoDuels

Índice de `docs/`. Cada archivo aparece exactamente una vez. Generado y
verificado contra el árbol de git el 2026-09-16 (skill `sync-project-docs`,
auditoría de la sección de documentos). Las fechas "Última verificación"
salen de `git log -1 --format=%cs` o de la línea `Currency:` del propio
documento — nunca inventadas.

Los documentos de código viven en inglés por convención de artefactos; el
corpus histórico de este directorio es bilingüe (español para docs de
producto/operación).

## Núcleo del producto

| Documento | Cubre | Última verificación |
|---|---|---|
| [SPEC.md](SPEC.md) | Índice fino de la documentación del producto | 2026-09-16 |
| [ARCHITECTURE.md](ARCHITECTURE.md) | High-level, flujo de duelo, componentes, índice de trade-offs | 2026-09-11 |
| [STACK.md](STACK.md) | Stack y dependencias por workspace | 2026-08-31 |
| [ECONOMY.md](ECONOMY.md) | Tiers, fees, distribución, costes | 2026-08-31 |
| [GAMES.md](GAMES.md) | Juegos VRF + skill, plugin system | 2026-08-31 |
| [RONIN.md](RONIN.md) | Ecosistema Ronin (post-L2), SDKs, gas | 2026-08-31 |
| [SECURITY.md](SECURITY.md) | Invariantes, edge cases, checklist auditoría | 2026-08-31 |
| [CONVENTIONS.md](CONVENTIONS.md) | Convenciones de desarrollo | 2026-08-31 |
| [PHASES.md](PHASES.md) | Fases de implementación y roadmap | 2026-09-16 |
| [COMPETITORS.md](COMPETITORS.md) | Estudio de mercado (snapshot histórico 2026-03) | 2026-09-16 |
| [PRE-MAINNET-CHECKLIST.md](PRE-MAINNET-CHECKLIST.md) | Gate de mainnet | 2026-08-31 |

## Diagramas de flujo — `docs/diagrams/` (Screaming Architecture, HTML autocontenido)

| Documento | Cubre | Última verificación |
|---|---|---|
| [diagrams/README.html](diagrams/README.html) | Índice navegable de los 9 diagramas | 2026-09-16 |
| [diagrams/01-system-architecture.html](diagrams/01-system-architecture.html) | Arquitectura de sistema (4 capas + actores) | 2026-09-16 |
| [diagrams/02-money-flow.html](diagrams/02-money-flow.html) | Flujo de dinero: depósito, escrow, payout, retiro | 2026-09-16 |
| [diagrams/03-duel-lifecycle.html](diagrams/03-duel-lifecycle.html) | Ciclo de vida del duelo (VRF y skill) | 2026-09-16 |
| [diagrams/04-matchmaking.html](diagrams/04-matchmaking.html) | Cola → pareo → saga → notificación | 2026-09-16 |
| [diagrams/05-auth.html](diagrams/05-auth.html) | Autenticación SIWE + Stash/JWKS | 2026-09-16 |
| [diagrams/06-ws-protocol.html](diagrams/06-ws-protocol.html) | Conexión WS: auth, heartbeat, notificaciones, reconexión | 2026-09-16 |
| [diagrams/07-game-resolution.html](diagrams/07-game-resolution.html) | Resolución por tipo de juego (VRF vs skill) | 2026-09-16 |
| [diagrams/08-operations.html](diagrams/08-operations.html) | Operaciones: operator wallet, VRF stuck, mass-cancel | 2026-09-16 |
| [diagrams/09-deploy-ci.html](diagrams/09-deploy-ci.html) | Topología de deploy y CI | 2026-09-16 |

## Seguridad y cumplimiento

| Documento | Cubre | Última verificación |
|---|---|---|
| [security/threat-model.md](security/threat-model.md) | STRIDE sobre las 6 trust boundaries | 2026-08-31 |
| [compliance.md](compliance.md) | Matriz RGPD + CRA (NIS2 excluida) | 2026-08-31 |
| [dependencies.md](dependencies.md) | Inventario y admisión de dependencias (evaluate-dependency) | 2026-08-31 |
| [NOTICE-alfred-dev.md](NOTICE-alfred-dev.md) | Atribución MIT de archivos derivados de alfred-dev | 2026-08-31 |

## Constituciones de dominio (spec ejecutable + property tests)

| Documento | Dominio | Última verificación |
|---|---|---|
| [VAULT-CONSTITUTION.md](VAULT-CONSTITUTION.md) | contracts/vault | 2026-09-16 (partial) |
| [RESOLVER-CONSTITUTION.md](RESOLVER-CONSTITUTION.md) | contracts/resolver | 2026-09-16 (partial) |
| [SIWE-CONSTITUTION.md](SIWE-CONSTITUTION.md) | worker/auth | 2026-09-16 (partial) |
| [SCHEMAS-CONSTITUTION.md](SCHEMAS-CONSTITUTION.md) | shared/schemas | 2026-09-16 (partial) |
| [DUELS-CONSTITUTION.md](DUELS-CONSTITUTION.md) | worker/duels | 2026-09-16 (partial) |
| [LISTENER-CONSTITUTION.md](LISTENER-CONSTITUTION.md) | worker/listener | 2026-09-16 (partial) |
| [PROCESSOR-CONSTITUTION.md](PROCESSOR-CONSTITUTION.md) | worker/processor | 2026-09-16 (partial) |
| [MATCHMAKING-CONSTITUTION.md](MATCHMAKING-CONSTITUTION.md) | worker/matchmaking | 2026-09-16 (partial) |
| [NONCE-QUEUE-CONSTITUTION.md](NONCE-QUEUE-CONSTITUTION.md) | worker/nonce-queue | 2026-09-16 (partial) |
| [WS-SAGA-CONSTITUTION.md](WS-SAGA-CONSTITUTION.md) | worker/ws-saga | 2026-09-16 |
| [INFRA-CONSTITUTION.md](INFRA-CONSTITUTION.md) | worker/infra | 2026-09-16 (partial — rework pendiente) |
| [WS-SERVER-CONSTITUTION.md](WS-SERVER-CONSTITUTION.md) | worker/ws-server | 2026-09-16 |
| [CHESS-CONSTITUTION.md](CHESS-CONSTITUTION.md) | worker/chess | 2026-09-16 (partial) |
| [WALLET-CONSTITUTION.md](WALLET-CONSTITUTION.md) | web/wallet | 2026-09-16 |
| [DUEL-GAMES-CONSTITUTION.md](DUEL-GAMES-CONSTITUTION.md) | web/duel + web/games | 2026-09-16 |
| [MATCHMAKING-WS-CONSTITUTION.md](MATCHMAKING-WS-CONSTITUTION.md) | web/matchmaking + web/ws cliente | 2026-09-16 |
| [AUTH-LOBBY-SHARED-CONSTITUTION.md](AUTH-LOBBY-SHARED-CONSTITUTION.md) | web/auth + web/lobby + web/shared | 2026-09-16 |

## Hooks y tooling

| Documento | Cubre | Última verificación |
|---|---|---|
| [HOOKS-INVENTORY.md](HOOKS-INVENTORY.md) | Estado actual de enforcement hooks | 2026-09-12 |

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
| [runbooks/vercel-preview-build-cache.md](runbooks/vercel-preview-build-cache.md) | Cache build de Vercel envenenada (stub pnpm) | 2026-09-16 |
| [runbooks/postmortem-template.md](runbooks/postmortem-template.md) | Plantilla de postmortem | 2026-08-31 |

## Templates — `docs/templates/`

| Template | Uso | Última verificación |
|---|---|---|
| [templates/adr.md](templates/adr.md) | Nuevos ADRs (formato 0008, NNNN-slug) | 2026-08-31 |
| [templates/test-plan.md](templates/test-plan.md) | Planes de test por feature/release | 2026-08-31 |
| [templates/threat-model.md](templates/threat-model.md) | Modelos STRIDE | 2026-08-31 |
| [templates/sbom.md](templates/sbom.md) | SBOM CycloneDX por workspace | 2026-08-31 |
| [templates/compliance.md](templates/compliance.md) | Matrices RGPD+CRA | 2026-08-31 |

## Stale / a vigilar

- INFRA-CONSTITUTION.md: las rutas de SUTs se corrigieron
  a la migración Effect-TS (`effect-circuit-breaker.ts`, `effect-retry.ts`), pero
  el documento requiere un rework mayor para describir las APIs/INV-X actuales —
  deuda registrada en Engram (tech-debt/docs/infra-constitution-effect-rework).
- Constituciones marcadas "(partial)": verificadas contra código el 2026-09-16
  con caveats — el detalle exacto de lo verificado y lo pendiente vive en la
  línea `Currency:` de cada documento.
- COMPETITORS.md: snapshot de mercado 2026-03 — llevan la
  advertencia en el propio documento; re-verificar antes de decidir con ellos.

## Reglas del índice

- Documento nuevo bajo `docs/` → añadir su fila aquí (skill `sync-project-docs`).
- Los markers `> Currency: verified against codebase YYYY-MM-DD.` near the top
  are refreshed by the same skill or by `docs(chore)` cycles.
- Página HTML nueva bajo `docs/diagrams/` → fila en la sección "Diagramas de
  flujo" + enlace en `diagrams/README.html`.
- `AGENTS.md` (raíz y zonas) NO vive aquí: lo gestiona la skill `skill-sync`.
