# KG Follow-ups ciclo (rpc-boot-check continuacion)

## Specs

S1: "un sanitizeRpcUrl compartido para la capa de log (la redacción actual mira claves, no valores)"
- Verb: any value string that PARSES as a URL with userinfo (user:pass@) or a URL whose PATH contains a credential-like bearer token (/v2/<key>, /rpc/<key>, /jsonrpc/<key>) gets its credential part masked when logged via redactDeep. Host, protocol and port NEVER masked. Non-URL strings untouched. Idempotent, depth-capped, cycle-safe como el resto de redactDeep.
- Owner del contrato: `apps/worker/src/infra/logger-redaction.ts` — misma capa donde vive isSensitiveKey.

S2: "incluir clients.ts en la lista de mutación de Stryker"
- Verb: `apps/worker/stryker.config.json` mutate += "src/operator/clients.ts". Thresholds.break permanece 100.00: todo mutante generado en clients.ts debe O morir O estar justificado INLINE (repo rule). Coincide con la decisión de arrancar 2026-09-01 en la config comment.

S3: "la migración de fixtures e2e ya planificada (fixtures e2e Saigon a createDuelFromQueue)"
- Verb: `apps/web/e2e-integration/fixtures/duel-actions.saigon.ts` — reemplazar `createDuelAsOperatorSaigon` (revertido por disableOperatorDuelCreation desde tx 0x3ee16093) por `createDuelFromQueueAsPlayerSaigon`: cada jugador hace `enterQueue(gameType, tier)` (`msg.value` 0: el stake se escrowea del balance interno), y playerA llama `createDuelFromQueue(p1, p2, gameType, tierId)` con `msg.value = vrfFee` (leyendo `vrfFeeFallback()` del vault, mismo patrón que `contracts/scripts/e2e/duel-saigon.ts:312-330`). Specs migrados: 04-full-duel + 05-withdraw (W2) + 04-lifecycle (precondiciones). 03-two-player-match UI (WS match:found) NO se toca — el matchmaking worker decide pares, no cambia.
- Header honesto del fix: fixture de 'createDuel' operator era RED-3/RED-4 legacy pre-upgrade; el producto vive por la cola ADR-0036.

## Tasks
- T1: sanitizeRpcUrl + RED→GREEN + break-by-hand [S1]
- T2: stryker clients.ts en mutate + matar/justificar 100% [S2]
- T3: fixtures createDuelFromQueue + specs migrados + coral run [S3]

## Log
- L1 (2026-12-02, director): «Procede. Aplica mejores prácticas y estándares de 2026 para resolver. Lee DOCS, ADR y derivados.» (memorias #7046-7047: 3 KGs abiertos). Stack y cadena conocidos (Saigon, worker Node 24 + pino10 + viem 2.57.16, whitelist de ops prevista en ADR-0035); CI en file. Disparadores de Silicon: presupuesto no limita.

## Deuda abierta del ciclo (JD r1, jueces A+B)

- **UI e2e Saigon 100% dark (M3, ambos jueces)**: los 3 specs UI (03/12/06) están skip por el consent flow ADR-0040 no manejado por el fixture. La cobertura alt existe SOLO para el path on-chain (04-full-duel + 05-withdraw W2); el flujo UI de commit-consent y el skill game (Pong) NO tienen cobertura e2e ejecutable. Re-open condition: fixture de UI que firme el commit card (un solo fixture reabre los 3). Tracking: esta fila.
- **Stryker global list** (JD-B-002): el gate 100% vale para clients.ts en run scopeado; la lista COMPLETA del config sigue ~77% (112 survived). Es el estado pre-existente del resto de archivos (12 en mutate) — no es regresión de este ciclo. Fila abierta: subir el resto incrementalmente.
