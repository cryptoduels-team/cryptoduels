# Ronin OP Stack L2 Hardfork — Event Listener Implications

> Verificado: 2026-11-17. Block time, finality y chain IDs: https://docs.roninchain.com/developers/network/ (mainnet y Saigon). Boundary blocks: `apps/worker/src/events/constants.ts`. Límite de rango: medido 2026-10-25, ver `packages/shared/src/lib/rpc-log-range.ts`.

## Fechas y bloques clave

| Red | Fecha hardfork | Bloque boundary | Chain ID antes | Chain ID después |
|-----|---------------|-----------------|---------------:|-----------------:|
| Saigon (testnet) | 2026-02-05 | 45.528.550 | 2021 | **202601** |
| Mainnet | 2026-05-12 | 55.577.490 | 2020 | **2020** (sin cambio) |

`resolveHardforkBlock()` elige el boundary por `CHAIN_ID`: `2020` → mainnet, cualquier otro → Saigon. Si añades una red, añade su boundary aquí o el split de `sweepBlocks` partirá del bloque equivocado.

## Métricas post-L2 (números verificados)

| Métrica | Valor | Fuente |
|---|---|---|
| Block time | **~2 s** (mainnet y Saigon) | docs.roninchain.com/developers/network/ |
| Finality | ~12 min (finalize en L1) | misma página |
| `safe` vs head | 5-6 min de lag | `getBlockNumberSafe()` + `listener-safe-block-tag.test.ts` |
| Bloques por minuto | ~30 | derivado del block time |
| Chunk máximo `eth_getLogs` | **200 bloques inclusive** | medido; ver abajo |

Las cifras de "250 ms", "4 bloques/s", "345.600 bloques/día" y el re-tuning `200n → 2000n` que versiones anteriores de esta skill afirmaban **no son correctas** y han sido retiradas. El comentario `block time is 100-200ms` que sobrevive en `apps/worker/src/operator/clients.ts` es residuo; el código que decide estrategia usa `RON_SECONDS_PER_BLOCK = 2`, que es lo que dice la doc.

## Límite de rango: 200 inclusive

Medido 2026-10-25 contra los dos endpoints Saigon que usa el proyecto (Skymavis api-gateway y `saigon-testnet.roninchain.com`):

- 199 bloques de span (200 inclusive): **aceptado**
- 200 bloques de span (201 inclusive): **rechazado** con `-32602 "Invalid params"`

Chainstack documenta la misma regla como práctica general ("Understanding eth_getLogs limitations", modificado 2026-09-27): los rangos están capados y algunos nodos devuelven error, con paginación como respuesta. `-32602` en una query de logs significa "tu rango es demasiado ancho", no "viem está roto".

`MAX_BLOCKS_INCLUSIVE = 200n` en `packages/shared/src/lib/rpc-log-range.ts` es la fuente única. `CHUNK_SIZE` del worker toma `RONIN_MAX_BLOCK_RANGE` (default 200) y aplica el mismo valor pre y post L2.

## Problema del boundary L1↔L2

`eth_getLogs` / `getContractEvents` **no cruzan** el boundary en una sola llamada: los nodos OP Stack sirven bloques L2; el histórico pre-hardfork vive en otro backend.

```
fromBlock < hf ≤ toBlock        → resultado parcial o error
fromBlock < hf, toBlock < hf    → OK (backend pre-L2)
fromBlock ≥ hf, toBlock ≥ hf    → OK (backend L2)
```

`sweepBlocks` lo resuelve sin que el caller lo piense:

```ts
const hf = resolveHardforkBlock();
if (current < hf && end >= hf) end = hf - 1n;
```

**Para CryptoDuels**: el Vault se despliega post-hardfork, así que `VAULT_DEPLOY_BLOCK ≥ hf` y el caso no aparece al escuchar el Vault. Sí aparece si alguna vez lees un contrato pre-L2 (USDC proxy) desde su deploy block: usa `fetchContractEventsChunks` y deja que pagine, o pasa el boundary a mano.

## Finality y reorgs

| Tag | Latencia | Reorg-safe | Uso en este repo |
|---|---|---|---|
| `latest` | head actual | NO | **Es lo que se usa**, con margen de 2 bloques |
| `safe` | 5-6 min detrás | casi | Solo se lee para loggear el lag |
| `finalized` | ~12 min | sí | No se usa |

`getBlockNumberSafe()` devuelve `latest - DEFAULT_CONFIRMATION_MARGIN` (2) y opcionalmente loguea `safe` (`events:poll_sweep_lag`). La decisión está documentada y testeada: esperar `safe` antes de resolver un duelo añadiría 5-6 minutos de latencia por reorg-hypotético en una chain cuyo reorg real es de 1-2 bloques.

La seguridad no viene del bloque, viene de tres capas: receipt gate (`verifyReceiptBatch`), dedup con flag `removed`, y handlers idempotentes por `duelId`. Si algún día se paga algo irreversible desde un evento, el diseño correcto es una cola de confirmación explícita, no cambiar el margen a 900 bloques.

## Provider y stack post-hardfork

- Skynet/Sky Mavis RPC está retirado; la lista vigente de node providers la mantiene Ronin: https://docs.roninchain.com/developers/tools/node-providers
- Stack de nodo propio: `reth + op-node` (o provider gestionado).
- Auth WS por query param: `buildWsUrl()` ya lo hace; ver `custom-ws-transport.md` si el proveedor exige header.

## Checklist de cutover (usar si Ronin cambia de nuevo el modelo de bloques)

- [ ] `client.getChainId()` devuelve el esperado (2020 / 202601) — `verifyChainId()` aborta el boot si no
- [ ] `resolveHardforkBlock()` actualizado con el nuevo boundary
- [ ] `RONIN_MAX_BLOCK_RANGE` re-medido contra el endpoint propio, no copiado de un blog
- [ ] `RON_SECONDS_PER_BLOCK` actualizado en `listener-recovery-strategy.ts` (afecta `chooseRecoveryStrategy`)
- [ ] `EVENTS_POLL_INTERVAL_MS` ≈ block time nuevo
- [ ] Checkpoint Redis existente apunta a un bloque válido del lado nuevo
- [ ] Invariante post-replay: `sum(balances) + sum(escrows) == USDC.balanceOf(vault)`

## Fuentes

- Red Ronin (block time, finality, chain IDs): https://docs.roninchain.com/developers/network/
- Node providers: https://docs.roninchain.com/developers/tools/node-providers
- Límite de `eth_getLogs` (paginar): https://docs.chainstack.com/docs/understanding-eth-getlogs-limitations
