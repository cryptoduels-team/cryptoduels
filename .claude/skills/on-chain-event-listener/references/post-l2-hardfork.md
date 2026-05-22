# Ronin OP Stack L2 Hardfork — Event Listener Implications

> Verificado: 2026-05-22. Hardfork completado 2026-05-12. Fuente: blog.roninchain.com (Ronin's Homecoming), docs.chainstack.com/docs/ronin-tooling, crypto.news/ronin-l2-hard-fork-completes, docs.optimism.io/transactions/statuses.

## Fechas y Bloques Clave

| Red | Fecha hardfork | Bloque boundary | Chain ID antes | Chain ID después |
|-----|---------------|-----------------|---------------:|-----------------:|
| Saigon (testnet) | 2026-02-05 23:58:55 UTC | 45.528.550 | 2021 | **202601** |
| Mainnet | **2026-05-12** (~10h downtime, 8am-6pm PT) | 55.577.490 | 2020 | **2020** (sin cambio) |

**Nota crítica para el worker**: si hay un checkpoint persistido que apunta a un bloque pre-hardfork, el primer backfill al reiniciar post-hardfork puede romper. Ver "L1↔L2 Boundary Problem".

## L1↔L2 Boundary Problem (CRÍTICO)

`eth_getLogs` (y por extensión viem `getLogs`/`watchContractEvent` con polling) **NO PUEDE cruzar el boundary block en una sola llamada**. Los nodos OP Stack sirven solo bloques L2; los bloques L1 están en backend separado (snapshot histórico).

### Implicaciones

```
fromBlock < boundary  ≤ toBlock   →  ERROR o resultado incompleto
fromBlock < boundary  AND toBlock < boundary  →  OK (L1 backend)
fromBlock ≥ boundary AND toBlock ≥ boundary   →  OK (L2 backend)
```

### Estrategia de Backfill Post-Hardfork

```ts
// Constantes de boundary (env-driven para flexibilidad por red)
const RONIN_MAINNET_L2_BOUNDARY = 55_577_490n
const RONIN_SAIGON_L2_BOUNDARY  = 45_528_550n

async function backfillSafeAcrossHardfork(
  client: PublicClient,
  contracts: Contract[],
  fromBlock: bigint,
  toBlock: bigint,
  boundary: bigint,
): Promise<void> {
  if (toBlock < boundary) {
    // Todo pre-L2 — usar backend L1 (puede requerir RPC dedicado a snapshot histórico)
    return backfillRange(client, contracts, fromBlock, toBlock, 200n)
  }

  if (fromBlock >= boundary) {
    // Todo post-L2 — chunking más agresivo (ver "Post-L2 Chunking")
    return backfillRange(client, contracts, fromBlock, toBlock, 2000n)
  }

  // Cruza boundary — split forzoso en dos pasadas
  logger.warn({ fromBlock, boundary, toBlock }, 'Backfill crosses L1→L2 boundary')
  await backfillRange(client, contracts, fromBlock,    boundary - 1n, 200n)
  await backfillRange(client, contracts, boundary,     toBlock,       2000n)
}
```

**Para CryptoDuels (deploy post-hardfork)**: el Vault se desplegará en L2, así que `VAULT_DEPLOY_BLOCK ≥ boundary` siempre. El boundary problem solo aplica si se lee un contrato externo desplegado pre-hardfork (ej. USDC proxy, que existe pre-L2). Para esos casos, snapshot the deploy block en post-L2 si solo importan eventos futuros.

## Block Time: 15-30× más rápido (post-L2 activo)

| Métrica | Pre-L2 (sidechain, histórico) | Post-L2 (OP Stack, ACTIVO) |
|---------|-------------------------------|---------------------------|
| Block time | ~3 s | **100-200 ms** (~5-10 bloques/s) |
| Bloques/min | 20 | 300-600 |
| Bloques/hora | 1.200 | 18.000-36.000 |
| Bloques/día | 28.800 | 432.000-864.000 |

Fuente oficial Ronin: "15-30x faster transactions". Target: **100-200ms** (Ronin anuncia 100-200ms; 250ms es el default OP Stack genérico). Saigon post-fork ya corre en este rango.

### Re-evaluación de Constantes

**Antes (pre-L2):**
```ts
const GETLOGS_BATCH_SIZE = 200n      // ~10 min de historia por batch
const POLL_INTERVAL_MS = 4_000        // 1-2 bloques nuevos por ciclo
const WATCHDOG_INTERVAL_MS = 60_000   // 60s sin bloque = WS muerta
```

**Post-L2 (recomendado):**
```ts
const GETLOGS_BATCH_SIZE = 2000n      // ~8 min de historia (similar cobertura temporal)
const POLL_INTERVAL_MS = 1_000        // 4 bloques nuevos por ciclo (no más, rate limit)
const WATCHDOG_INTERVAL_MS = 10_000   // 10s sin bloque = WS muerta (40 bloques de margen)
```

**Por qué no chunking más grande**: el límite real no es bloques por request — es eventos por response. Si Vault emite 1 evento cada 50 bloques (~12s post-L2), 2000 bloques = ~40 eventos = response manageable. Chunks > 5000n pueden timeout en RPCs públicos. Si tu RPC dedicado lo soporta, hasta 10000n es estándar OP Stack.

**Por qué `POLL_INTERVAL_MS = 1_000`**: pollar más rápido (100-200ms) saturaría el budget con varios consumidores. 1s = 5-10 bloques por ciclo con 100-200ms block time, ~86.400 req/día → ~2.9% del budget Chainstack free tier. Aceptable.

**Por qué `WATCHDOG_INTERVAL_MS = 10_000`**: post-L2, 10s sin bloque = 50-100 bloques perdidos = clara señal de WS muerta. Pre-L2 esto era 3 bloques (zona ambigua); post-L2 es inequívoco.

## Reorgs en OP Stack

OP Stack tiene **finalidad determinística más rápida** que sidechain Ronin pre-L2, pero **reorgs siguen siendo posibles** mientras los bloques no llegan a `safe` o `finalized`:

| Tag | Latencia post-L2 | Reorg-safe |
|-----|-----------------|-----------|
| `latest` / `unsafe` | 100-200 ms | NO — puede reorg |
| `safe` | **pocos minutos** (tras batch L1) | Casi seguro |
| `finalized` | **~15 min** (L1 finality, ~2 épocas Ethereum) | Sí, definitivo |

Fuente: [OP Stack docs — Transaction statuses](https://docs.optimism.io/app-developers/transactions/statuses). El `safe` anterior al hardfork se estimaba en ~12s (sidechain); post-L2 el tiempo real depende del batch submission interval de Conduit/Sequencer → puede ser 1-5 min.

**Recomendación CryptoDuels**: para handlers críticos (`Deposited`, `Withdrawn`), procesar a `latest` para UX inmediato pero **marcar como "tentativo"** hasta que el bloque alcance `safe`. Resolver `DuelResolved` SIEMPRE espera `safe` antes de pagar (la VRF callback ya implica ≥1 bloque de delay).

```ts
// Patrón "two-phase confirmation"
async function processWithFinality(log: Log) {
  await applyOptimistic(log)  // UX inmediato

  const safeBlock = await client.getBlock({ blockTag: 'safe' })
  if (log.blockNumber! <= safeBlock.number) {
    await markConfirmed(log)
  } else {
    // Encolar para reverificar cuando safe alcance este bloque
    pendingConfirmation.add(log)
  }
}
```

## RPC Provider Migración Post-Hardfork

Sky Mavis sunsetting Skynet — confirmado en Ronin homecoming announcement. Stack post-L2:

| Proveedor | Soporte L2 confirmado | Fecha confirmada | Notas |
|-----------|----------------------|------------------|-------|
| Chainstack | ✅ | Day-1 launch | Free tier + paid; mejores límites de getLogs en paid |
| Dwellir | ✅ | Day-1 launch | Globally distributed |
| Alchemy | ✅ | Day-1 launch | Best DX, archive nodes |
| QuickNode | ✅ | Day-1 launch | WS subscriptions premium |
| dRPC | ✅ | Day-1 launch | Multi-region |

**Para self-hosted RPC nodes**: migrar stack a `reth + op-node` con state snapshot post-hardfork. Ronin Geth `v1.2.2` era el paso previo — ya ejecutado si el node sigue en producción.

## Checklist Pre-Hardfork (worker) — COMPLETADO 2026-05-12

- [x] Confirmar RPC provider tiene soporte L2 day-1 (Chainstack/Alchemy/Dwellir)
- [x] Backup de checkpoint (`last-block.json` o Redis key) con timestamp
- [x] `.env` listo con nuevo `RONIN_RPC_URL` y `RONIN_WS_URL` post-L2
- [x] Code path para boundary detection: `if (currentHead < L2_BOUNDARY) ...`
- [x] Testear backfill cross-boundary en Saigon (hardforked 2026-02-05)
- [x] Operator wallet: EIP-1559 sigue activo post-L2 (confirmado — OP Stack es EIP-1559)

## Checklist Post-Hardfork (worker) — VERIFICAR si aún pendiente

- [ ] Confirmar `client.getChainId()` sigue devolviendo 2020 (mainnet) o 202601 (Saigon)
- [ ] Activar nuevas constantes (`POLL_INTERVAL_MS = 1_000`, `GETLOGS_BATCH_SIZE = 2000n`)
- [ ] Verificar `safe`/`finalized` block tags — `safe` lag real (pocos min), `finalized` (~15 min)
- [ ] `RONIN_MAX_BLOCK_RANGE` en `listener.ts` aún es `200n` — actualizar a `2000n` con paid RPC
- [ ] `log.removed` handling en `processor.ts` — pendiente implementar para reorgs post-L2
- [ ] Reconciliación: `sum(balances) + sum(escrows) == USDC.balanceOf(vault)` invariante intacto

## Recursos

- [Ronin Homecoming announcement](https://blog.roninchain.com/p/ronins-homecoming-to-ethereum)
- [Ronin L2 hard fork completes](https://crypto.news/ronin-l2-hard-fork-completes-as-gaming-chain-returns/)
- [Chainstack Ronin tooling + eth_getLogs](https://docs.chainstack.com/reference/ronin-getlogs)
- [OP Stack Transaction statuses](https://docs.optimism.io/app-developers/transactions/statuses)
