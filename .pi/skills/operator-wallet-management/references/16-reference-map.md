# operator-wallet-management — material de referencia

## 16. Reference Map

| Skill | When to use |
|---|---|
| [`deploy-ronin`](../deploy-ronin/SKILL.md) | Deploy / upgrade contracts, Saigon testnet, Sourcify |
| [`defi-security`](../defi-security/SKILL.md) | Audit operator permissions, reentrancy, withdrawal patterns |
| [`solidity-ronin`](../solidity-ronin/SKILL.md) | `setOperator()`, Vault contract patterns, UUPS |
| [`ws-protocol`](../ws-protocol/SKILL.md) | WebSocket matchmaking queue that feeds operator queue |
| [`secrets-management`](../secrets-management/SKILL.md) | Railway sealed vars, KMS integration, key rotation ops |
| [`resilience-patterns`](../resilience-patterns/SKILL.md) | Retry policies, circuit breaker for RPC errors |
| [`concurrency-patterns`](../concurrency-patterns/SKILL.md) | Mutex for nonce assignment in multi-worker scenarios |

**Code examples:** [`references/operator-examples.md`](./references/operator-examples.md)
**Nonce queue deep dive:** [`references/nonce-queue.md`](./references/nonce-queue.md)
**Balance monitoring:** [`references/balance-monitoring.md`](./references/balance-monitoring.md)
**Security playbooks (compromise + on-chain limits):** [`references/security-playbooks.md`](./references/security-playbooks.md)

---

## 17. Ronin L2 (OP Stack) — Estado Post-Hardfork

**Hardfork completado: 12 mayo 2026, block 55,577,490.** Ronin es ahora Ethereum L2 con OP Stack. Cambios confirmados que afectan al operator:

| Aspecto | Pre-L2 | Post-L2 (confirmado) | Impacto operator |
|---|---|---|---|
| Block time | ~3s | **100-200ms** | `pollingInterval: 250` en `waitForTransactionReceipt` (§ 5) |
| Base fee | Treasury-bound | Igual (treasury preservado, NO burn) | Sin cambio en cálculo gas |
| Priority fee floor | 20 gwei HARD | **20 gwei HARD (se mantiene)** | `defaultPriorityFee: parseGwei('20')` correcto |
| Gas API tiers | slow/standard/fast | **medium/high** | Usar `suggestion.medium` (§ 4) |
| Inflación RON | >20% anual | **<1% anual** | Presupuestar reservas RON igual; costo a largo plazo baja |
| `getTransactionCount` | Sidechain | Sequencer (L2 mempool) | Sin cambio funcional para nonce sync |
| Skynet RPC | Disponible | **SUNSET** | Migrar a Alchemy / Chainstack / Dwellir / QuickNode |
| `eth_getLogs` cross-block | Soportado | **NO cruzar block 55,577,490** | Queries de eventos deben estar acotadas a pre o post-fork |
| WS subscriptions | 100/día | Por confirmar | Mantener `setInterval` para balance polling (§ 9) |

### 17.1 Cambios Aplicados (ya en producción)

- `pollingInterval` reducido a 250ms en toda la codebase worker
- Gas Suggestion API actualizada a tiers `medium`/`high` en lugar de `standard`
- RPC provider migrado de Skynet → third-party (configurar `RONIN_RPC_URL`)
- `maxDuelsPerBlock` a revisar: con bloques de 200ms, `5/block` equivale a ~25 tx/s; pasar a sliding window de 5s o elevar a 30/block (§ 15)

### 17.2 Gotcha: eth_getLogs Cross-Fork

`eth_getLogs` NO puede cruzar el bloque 55,577,490 en una sola llamada — el bloque frontera separa el backend L1 del L2. Queries de eventos on-chain (reconciliación de nonce histórica, auditoría de duelos) deben partirse en dos rangos: `[fromBlock, 55_577_489]` y `[55_577_490, 'latest']`.

Ver `deploy-ronin` skill § L2 hardfork para contexto completo de migración.
