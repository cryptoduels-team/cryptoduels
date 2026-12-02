# KG Follow-ups ciclo (rpc-boot-check continuacion)

## Specs

S1: "un sanitizeRpcUrl compartido para la capa de log (la redacción actual mira claves, no valores)"
- Verb: any value string that PARSES as a URL with userinfo (user:pass@) or a URL whose PATH contains a credential-like bearer token (/v2/<key>, /rpc/<key>, /jsonrpc/<key>) gets its credential part masked when logged via redactDeep. Host, protocol and port NEVER masked. Non-URL strings untouched. Idempotent, depth-capped, cycle-safe como el resto de redactDeep.
- Owner del contrato: `apps/worker/src/infra/logger-redaction.ts` — misma capa donde vive isSensitiveKey.

S2: "incluir clients.ts en la lista de mutación de Stryker"
- Verb: `apps/worker/stryker.config.json` mutate += "src/operator/clients.ts". Thresholds.break era 100.00 (2026-09-01; SUPERSEDED 2026-12-02 → 76, ver debt row): todo mutante generado en clients.ts debe O morir O estar justificado INLINE (repo rule). Coincide con la decisión de arrancar 2026-09-01 en la config comment.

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
- **Stryker global list** (JD-B-002): el gate 100% vale para clients.ts en run scopeado; MEDICIÓN ACTUAL (2026-12-02, archivo /tmp/stryker-global.log — no reproducible del árbol): 79.06 sobre 1280 mutantes, break 76

## Deuda abierta del ciclo deuda-abierta (jueces R1, 2026-12-02)

- **Stryker per-file floor (H1-T2, jueces A+B)**: thresholds.break bajado a 76 con la medición global real (79.06: 1012K/88S/180NoC sobre 1280 mutantes — /tmp/stryker-global.log, no reproducible del árbol, re-correr). Stryker 10 NO tiene thresholds per-file: la única protección real de clients.ts al 100 es la corrida SCOPEADA (--mutate "src/operator/clients.ts"), que es cómo se verificó su 100.00 — re-verificar al tocarlo. Follow-up concreto: script muscular tipo knip-gate (mutation-floor.mjs) que corra por archivo y falle si el score baja del piso grabado. Nunca bajar el piso de un archivo verificado. Medición scopeada duel-reaper.ts (2026-12-02): 92.59 (50K/26I/3S/1NoC sobre 80) — los 3 survivors restantes (:81 ArrowFunction, :148 LogicalOperator, :222 ConditionalExpression) son deuda heredada, no drift de este ciclo.
- **UI e2e commit-consent (acto del ciclo)**: fixture commit-signing (DuelCreated on-chain gate + fallback signer gated on live pairing + ambos contextos en el dump), specularia phase-split + S5 polling + beforeEach leaveQueue. Los 3 specs siguen skip(true) con evidencia de 8 corridas (v11–v19; v15 no arrancó por puerto 3000). Clases de fallo observadas: (a) el SEGUNDO jugador nunca encola en la ventana de 30s del tier-1 (v16-v19: receipt confirma y queue:joined llega por WS, pero el sweep saca al jugador antes de que el gate S5 re-habilite el retry), (b) el nav-hole a /duel (v13/v14: el duelo se creaba y la UI no navegaba). Reabrir con presupuesto propio para ws-delivery-resilience.
- **KG-4 gate endurecido (jueces R1)**: las formas bare y en JSDoc-body FALLAN el gate (Stryker solo matchea un comment value que empiece por "Stryker"; una directiva así suprime nada y el gate la rechaza); block comments escaneados; lista de mutators desde el instrumenter instalado sin superset (require/Symbol filtrados).
- **Bot-offer parity en el stack e2e (ciclo PR #1814)**: BOT_ENABLED=false por defecto en el env e2e → el worker local ofrece timeout sin bot. Fix esperado en el ciclo: PRIVATE_KEY_BOT opcional en secrets, env con BOT_*, funding bot (RON+USDC) en global-setup, y el spec 07 valida el card de consent (constitution #8: offer → accept → match). CERRAR esta fila al obtener el flujo verde.
