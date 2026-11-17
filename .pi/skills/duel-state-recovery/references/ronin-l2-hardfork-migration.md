# Ronin L2 Hardfork (12-may-2026) — Worker Recovery Migration Plan

> Lazy-load: only read this file when planning the L2 cutover or implementing dual-mode recovery.

**Fecha**: 12 mayo 2026, block #55,577,490, ~10h downtime (8am-6pm PT). Migración de Ronin sidechain DPoS a Ethereum L2 vía OP Stack + EigenDA.

## Cambios que afectan recovery

| Aspecto | Pre-L2 (sidechain) | Post-L2 (OP Stack) |
|---|---|---|
| Block time | ~3s | ~2s (mainnet 2020 y Saigon 202601, [network](https://docs.roninchain.com/developers/network/)) |
| Finality | 6s (Shillin fast finality, 22 validators DPoS) | `safe` ~10-30 min (batch a L1), `finalized` ~12-15 min (ZK proof) |
| Reorg model | Shallow reorgs raros | Sequencer reorgs hasta `safe`; cero post-`finalized` |
| Confirmation primitive | `CONFIRMATION_DEPTH = 5` (15s buffer) | Block tag `safe` (~30 min buffer criptoeconómico) |
| RPC node software | `ronin-geth` | `reth` + `op-node` |
| getLogs chunk limit | 200 bloques (verificado) | A confirmar — chunking 200 sigue seguro |
| Throughput | Capacidad limitada | Hasta 1M tx/seg teórico |
| RON inflation | >20% anual | <1% anual (post-fork) |

## Plan de cutover (worker side)

1. **T-7 días**: feature flag `RONIN_L2_MODE: boolean` en env. Default `false`.
2. **T-1 día**: deploy worker con código dual-mode (lee flag al startup).
3. **T-0 (12-may 8am PT)**: Ronin sidechain deja de producir bloques. Worker entra en estado `degraded` (acepta WS pero no operator txs).
4. **T+10h**: Ronin L2 mainnet vivo. Sky Mavis publica state snapshot URL.
5. **Operación manual**:
   - Set `RONIN_L2_MODE=true` en Railway.
   - Trigger restart del worker.
   - Worker arranca → carga checkpoint → detecta `gap > THRESHOLD` (10h) → full rebuild desde `DEPLOY_BLOCK`.
   - **El `DEPLOY_BLOCK` constant sigue siendo válido** — el contrato persiste su address y storage; solo cambia la capa de consenso.
6. **T+24h**: monitorear métricas SLI/SLO (`duel_resolution_latency`, `vrf_callback_time`) — esperar caída por mejor finality. Ojo con los nombres: el registro del worker expone `cryptoduels_duel_resolution_latency_ms`, y `vrf_callback_time` **no está registrada** todavía (ver el catálogo real en la skill `observability-sli-slo`).

## Dual-mode code pattern

```typescript
const isL2 = process.env.RONIN_L2_MODE === 'true';

const safeBlock = isL2
  ? (await client.getBlock({ blockTag: 'safe' })).number
  : (await client.getBlockNumber()) - 5n; // pre-L2: depth-based

const incrementalThresholdSeconds = isL2 ? 1800 : 3600; // L2: 30 min; pre-L2: 1h

// CONFIRMATION_DEPTH legacy (para code path pre-L2)
const CONFIRMATION_DEPTH = 5n;
```

## Pre/post chunking math

**Pre-L2**: 200-block chunks a ~3s/block → 600s = 10 min de chain por chunk. 24h downtime = ~36k bloques = ~180 chunks = 360 RPC requests.

**Post-L2**: 200-block chunks a ~2s/block ([network](https://docs.roninchain.com/developers/network/)) → ~7 min de chain por chunk. 24h downtime = ~43 200 bloques = ~216 chunks; y como el replay hace un solo `getContractEvents` por chunk, son ~216 RPC requests en total (~0.6 req/s sostenido).

**Recomendación post-L2**: mantener `CHUNK_SIZE = 200` y tunear por env (`RONIN_MAX_BLOCK_RANGE`) solo si un proveedor documenta un límite mayor; subirlo sin medir convierte el checkpoint por chunk en un checkpoint más grueso (más replay tras crash). `blockRange`/`iterateLogs` de viem ≥ 2.57.18 hacen el splitting automático ([release](https://github.com/wevm/viem/releases/tag/viem%402.57.18)), pero no son la doc oficial todavía.

## Riesgos del cutover

- **VRF callbacks en flight durante el downtime** → quedan en cola del operator. Tras el reinicio, el worker debe re-emit pending VRF requests (chequear `vrfRequestId != 0` y `status == ACTIVE`).
- **Ronin VRF nativo puede cambiar de address post-L2** — verificar `RONIN.md` antes del cutover.
- **WS clientes recibirán disconnect** — el reconnect handler frontend (`websocket-client-react`) debe reauth con SIWE post-recovery.
- **Operator nonce reset** — el L2 podría inicializar el state con nonces resetados o continuar; verificar `getTransactionCount('pending')` inmediatamente post-cutover.
- **Sourcify endpoint** — confirmar nueva URL post-L2 (puede cambiar el verificador).

## Block tags OP Stack — semántica precisa

| Tag | Provee | Cuándo usarlo en recovery |
|---|---|---|
| `latest` | Última propuesta del sequencer | Solo lectura especulativa, nunca para state crítico |
| `safe` | Batch confirmado en L1 calldata | Default para `toBlock` en replay |
| `finalized` | L1 finalizado + ZK proof verificado en EigenDA | Movimientos de fondos críticos / reconciliación contable |

**Por qué `safe` y no `finalized` para replay**: `finalized` añade ~5 min extra de latencia y los duelos no requieren garantía L1-final (un sequencer reorg revertiría también el batch on-chain). Si el sequencer reorga, el state on-chain del Vault revierte también — el worker simplemente reprocesa los nuevos eventos.

## Referencias externas

- Blog Ronin: https://blog.roninchain.com/p/ronin-is-coming-home-to-ethereum
- Ronin homecoming: https://roninchain.com/blog/posts/ronins-homecoming-to-ethereum
- OP Stack docs: https://docs.optimism.io/
- EigenDA: https://docs.eigenlayer.xyz/eigenda/overview
- Shillin Hardfork (fast finality precedente): https://roninchain.com/blog/posts/introducing-fast-finality-on-ronin
