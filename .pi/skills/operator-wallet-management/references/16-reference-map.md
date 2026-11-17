# operator-wallet-management — material de referencia

## 16. Reference Map

| Skill | When to use |
|---|---|
| [`deploy-ronin`](../deploy-ronin/SKILL.md) | Deploy / upgrade contracts, Saigon testnet, Sourcify |
| [`defi-security`](../defi-security/SKILL.md) | Audit operator permissions, reentrancy, withdrawal patterns |
| [`solidity-ronin`](../solidity-ronin/SKILL.md) | `OPERATOR_ROLE` grants, Vault contract patterns, UUPS |
| [`gnosis-safe-multisig`](../gnosis-safe-multisig/SKILL.md) | `DEFAULT_ADMIN_ROLE` holder: `pause()`, `grantRole`/`revokeRole`, `disableOperatorDuelCreation()` |
| [`ws-protocol`](../ws-protocol/SKILL.md) | WebSocket matchmaking queue that feeds the operator queue |
| [`secrets-management`](../secrets-management/SKILL.md) | Railway sealed vars, KMS integration, key rotation ops |
| [`resilience-patterns`](../resilience-patterns/SKILL.md) | Retry policies, circuit breaker, graceful shutdown drain |
| [`concurrency-patterns`](../concurrency-patterns/SKILL.md) | Fencing / mutex when a second worker touches the same EOA |
| [`duel-state-recovery`](../duel-state-recovery/SKILL.md) | What happens to in-flight duels when the worker restarts |

**Code examples:** [`references/operator-examples.md`](./references/operator-examples.md)
**Queue internals + gap recovery:** [`references/nonce-queue.md`](./references/nonce-queue.md)
**Balance monitoring:** [`references/balance-monitoring.md`](./references/balance-monitoring.md)
**Security playbooks (compromise + on-chain limits):** [`references/security-playbooks.md`](./references/security-playbooks.md)

---

## 17. Ronin L2 (OP Stack) — Estado Post-Hardfork

**Hardfork completado: 12 mayo 2026.** Ronin es una L2 OP Stack. Bloque del fork: `55_577_490` mainnet / `45_528_550` Saigon (`apps/worker/src/events/constants.ts`).

| Aspecto | Valor verificado | Impacto operator |
|---|---|---|
| **Block time** | **~2 s** — [doc oficial](https://docs.roninchain.com/developers/network/), coincide con `RON_SECONDS_PER_BLOCK = 2` y con `150s @ 2s` en el contrato admin | Latencia de receipt ≥ 1 bloque ≈ 2 s. `pollingInterval` de 250 ms son ~8 consultas por bloque |
| **Finalidad** | ~12 minutos para finalizar en L1 (misma doc) | Un receipt con 1 confirmación **no** es finalidad. Vale para UI y estado en memoria; no lo trates como liquidación irreversible para decisiones de dinero |
| Base fee | Treasury-bound (sin burn) | Igual que pre-L2: `estimateFeesPerGas()` basta |
| Priority fee floor | 20 gwei | `fees.defaultPriorityFee` + `enforceOperatorGasCaps` (§ 4) |
| `getTransactionCount` | Sequencer / mempool de la L2 | Incluye txs pendientes con `blockTag: 'pending'` — es lo que usa `NonceQueue.sync()` |
| RPC providers | [Lista oficial](https://docs.roninchain.com/developers/tools/node-providers): Conduit (core/preferred), Alchemy, Chainstack, dRPC, Moralis (sin WS), Tatum, Tenderly | Skynet ya no aparece; Dwellir/QuickNode no están en la lista. No hay cifra pública de rate limit: dimensiona contra tu plan |
| `eth_getLogs` | 200 bloques inclusivos (`MAX_BLOCKS_INCLUSIVE = 200n`, medido 2026-10-25) | `CHUNK_SIZE = RONIN_MAX_BLOCK_RANGE ?? 200`, override pre/post por env |

### 17.1 Qué NO cambió con el fork en esta zona

- Nonce sync: `getTransactionCount({ blockTag: 'pending' })` sigue siendo la fuente de verdad (§ 3).
- Gas: EIP-1559 con `estimateFeesPerGas()`; no hay API de sugerencia propia (la de `api.roninchain.com` da 404 desde 2026-11-17).
- Cancel tx: nativa a self, 21 000 gas, sin `estimateGas`.

### 17.2 Gotcha: `eth_getLogs` y el bloque del fork

`resolveHardforkBlock()` (mainnet `55_577_490`, Saigon `45_528_550`) y `sweepBlocks` parten cualquier rango que cruce el fork. La skill **no** necesita partir queries a mano: usa el mismo `sweepBlocks` / `MAX_BLOCKS_INCLUSIVE` que el listener (`packages/shared/src/lib/rpc-log-range.ts`). Un rango de 201 bloques inclusivos se rechaza con `-32602`, y eso se ve como "el evento nunca ocurrió".

Ver `on-chain-event-listener` y `duel-state-recovery` para el replay y el checkpoint; aquí solo importa porque la **reconciliación de nonces** y las auditorías de tx consultan eventos.
