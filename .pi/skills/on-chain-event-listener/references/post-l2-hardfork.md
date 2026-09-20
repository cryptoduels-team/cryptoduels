# Ronin OP Stack L2 Hardfork — Event Listener Implications

> Verificado: 2026-05-01. Fuente: blog.roninchain.com (Ronin's Homecoming), docs.chainstack.com/docs/ronin-tooling, Conduit/EigenDA partnerships.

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

## Block Time Cambia 12× (no 15×)

| Métrica | Pre-L2 (sidechain) | Post-L2 (OP Stack) |
|---------|-------------------|---------------------|
| Block time | ~3 s | ~250 ms (4 bloques/s) |
| Bloques/min | 20 | 240 |
| Bloques/hora | 1.200 | 14.400 |
| Bloques/día | 28.800 | 345.600 |

Fuente oficial Ronin: "12x faster transactions" (250ms confirmado por OP Stack default; algunos reportes de 100-200ms en testnet).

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

**Por qué `POLL_INTERVAL_MS = 1_000`**: pollar más rápido (250ms) saturaría 100 req/s con varios consumidores. 1s = 4 bloques por ciclo, ~3.600 polls/día = ~7.200 req/día → 5% del budget HTTP. Aceptable.

**Por qué `WATCHDOG_INTERVAL_MS = 10_000`**: post-L2, 10s sin bloque = 40 bloques perdidos = clara señal de WS muerta. Pre-L2 esto era 3 bloques (zona ambigua); post-L2 es inequívoco.

## Reorgs en OP Stack

OP Stack tiene **finalidad determinística más rápida** que sidechain Ronin pre-L2, pero **reorgs siguen siendo posibles** mientras los bloques no llegan a `safe` o `finalized`:

| Tag | Latencia post-L2 | Reorg-safe |
|-----|-----------------|-----------|
| `latest` | ~250 ms | NO — puede reorg |
| `safe` | ~12 s (sequencer commitment) | Casi seguro |
| `finalized` | ~12 min (L1 finalization) | Sí, definitivo |

**Recomendación CryptoDuels**: para handlers críticos (`Deposited`, `Withdrawn`), procesar a `latest` para UX inmediato pero **marcar como "tentativo"** hasta que el bloque alcance `safe`. Resolver `DuelResolved` SIEMPRE espera `safe` antes de pagar (la VRF callback ya implica ≥1 bloque de delay, es trivial añadir 2-3 más).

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

**Para self-hosted RPC nodes**: actualizar a Ronin Geth `v1.2.2` (`ghcr.io/ronin-chain/ronin:1.2.2-fb7fc1f`) **antes** del bloque 55.577.490, luego migrar stack a `reth + op-node` con state snapshot oficial post-hardfork.

## Checklist Pre-Hardfork (worker)

- [ ] Confirmar RPC provider tiene soporte L2 day-1 (Chainstack/Alchemy/Dwellir)
- [ ] Backup de checkpoint (`last-block.json` o Redis key) con timestamp
- [ ] `.env` listo con nuevo `RONIN_RPC_URL` y `RONIN_WS_URL` post-L2 (puede cambiar el host)
- [ ] Code path para boundary detection: `if (currentHead < L2_BOUNDARY) ...`
- [ ] Testear backfill cross-boundary en Saigon (ya hardforked desde feb)
- [ ] Error tracking alert: si bloque 55.577.490 se acerca y worker sigue con consts pre-L2 → warn
- [ ] Operator wallet: confirmar EIP-1559 sigue activo post-L2 (lo está — OP Stack es EIP-1559)

## Checklist Post-Hardfork (T+1h)

- [ ] Confirmar `client.getChainId()` sigue devolviendo 2020 (mainnet) o 202601 (Saigon)
- [ ] Validar que watchContractEvent recibe ~1 log/s (si volumen bajo, usar `watchBlocks` para confirmar liveness)
- [ ] Activar nuevas constantes (`POLL_INTERVAL_MS = 1_000`, etc.) — feature flag recomendado
- [ ] Verificar `safe`/`finalized` block tags devuelven valores razonables (`safe` ≈ head - 50, `finalized` ≈ head - 3000)
- [ ] Reconciliación: `sum(balances) + sum(escrows) == USDC.balanceOf(vault)` invariante intacto

## Recursos

- [Ronin Homecoming announcement](https://blog.roninchain.com/p/ronins-homecoming-to-ethereum)
- [Saigon migration post-mortem](https://blog.roninchain.com/p/ronins-saigon-testnet-is-migrating)
- [Chainstack Ronin tooling](https://docs.chainstack.com/docs/ronin-tooling)
- [BlockchainGamerBiz coverage](https://www.blockchaingamer.biz/news/40030/ronin-hardfork-ethereum-l2-q2-2026/)
