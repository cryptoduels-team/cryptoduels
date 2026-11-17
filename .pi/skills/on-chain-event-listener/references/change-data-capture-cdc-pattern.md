# on-chain-event-listener — material de referencia

> Verificado: 2026-11-17. Block time Ronin ~2 s (https://docs.roninchain.com/developers/network/): los umbrales de lag y latencia de este documento están recalculados a 2 s/bloque. Las secciones 13a-13d son histórico de viem 2.55.x/2.56.x y se mantienen solo como contexto; el pin real del repo es 2.57.16.

## Change Data Capture (CDC) Pattern

What CryptoDuels does with on-chain events IS Change Data Capture (CDC): capturing state changes from the smart contract and propagating them to the worker. This framing helps reason about delivery guarantees, consumer lag, and exactly-once processing.

### The Blockchain as a Change Log

| CDC concept      | Database world       | CryptoDuels equivalent                     |
|------------------|----------------------|--------------------------------------------|
| Source of truth  | Database table       | Vault smart contract state                 |
| Change log       | WAL / binlog         | Blockchain event logs (topics + data)      |
| Change events    | INSERT/UPDATE/DELETE | `Deposited`, `DuelCreated`, `DuelResolved` |
| Capture mechanism| Debezium             | `getLogs` / `watchContractEvent` via viem  |
| Consumer         | Kafka consumer       | Worker event handlers                      |
| Offset           | Consumer offset      | `lastProcessedBlock` (Redis `worker:lastProcessedBlock`) |

Key insight: **we capture changes as events** instead of polling contract state (`readContract`).

### CDC Delivery Guarantees

At-least-once delivery: reorgs can replay events, mode switches (WS->HTTP) create overlap windows. Consumers MUST be idempotent. Deduplication (`txHash:logIndex`) is the path to effectively exactly-once processing.

Reorgs are analogous to **compensating events**: `log.removed === true` signals the consumer must undo the original state change and apply the replacement. Keep projections simple and reversible.

### Downstream Consumers (Fan-Out)

| Consumer | Purpose | Latency |
|----------|---------|---------|
| Internal State (`balanceCache`, `activeDuels`) | Real-time game state | < 1 block (~2s) |
| WebSocket Notifications | Push updates to players | < 1 block |
| Analytics / Stats | Player history, statistics | Best-effort |
| Reconciliation | Verify `sum(balances) == USDC.balanceOf(vault)` | Periodic |

Consumer lag is explicit: `blockLag = currentHead - lastProcessedBlock`. Alert if > 100 blocks (~3.5 min a 2 s/bloque). Always recoverable via checkpoint replay.

### Cross-References

| Skill | Relationship |
|-------|-------------|
| `event-driven-architecture` section 13 | Event Sourcing Pattern |
| `duel-state-recovery` | Replay-from-checkpoint consumer |

## USDC Proxy Upgrade Monitoring

USDC is a proxy contract. If Circle upgrades the implementation, behavior could change (fee-on-transfer, pause semantics, blacklist rules). Monitor these low-frequency events:

- **`Upgraded(address implementation)`** on the USDC proxy contract — if implementation changes, alert immediately (error tracking fatal + operator webhook).
- **`Paused()` / `Unpaused()`** on USDC — enter/exit degraded mode (block new deposits, allow withdrawals).
- **`Blacklisted(address indexed account)`** — detect if any deposited player is affected. If so, flag their account and prevent new duels.

These are rare events. Poll every 100 blocks (~3.3 min on Ronin a 2 s/bloque), not real-time WS subscription:

```ts
// USDC proxy monitoring — separate from main Vault event loop
const USDC_MONITOR_INTERVAL = 100n // blocks

async function monitorUsdcProxy(httpClient: PublicClient, usdcAddress: Address): Promise<void> {
  const events = ['Upgraded', 'Paused', 'Unpaused', 'Blacklisted'] as const
  // Use getLogs with USDC ABI, poll every 100 blocks
  // On Upgraded: errorReport.captureMessage('USDC implementation changed', 'fatal')
  // On Paused: enterDegradedMode('usdc_paused')
  // On Blacklisted: flagPlayer(args.account)
}
```

**Why this matters**: The Munchables exploit showed that proxy upgrades can fundamentally change contract behavior. Monitoring the USDC proxy is cheap insurance against silent behavioral changes.

## 13a. Operator Fee Estimation — Post-Isthmus (viem 2.55.17+)

viem 2.55.17 cambiao la forma de estimar gas para transactions L2 OP Stack (ronin es OP Stack Isthmus). La formula manual que usaba `estimateFeesPerGas` con L1Block params ya no es precisa — se usa la funcion `getOperatorFee()` del Gas Price Oracle.

**Impacto en CryptoDuels**: Si el worker usa gas estimation manual en event handlers (e.g. al responder a un evento `DuelResolved` con una operator tx), la formula antigua puede dar estimaciones incorrectas en Ronin post-Isthmus.

```typescript
import { getOperatorFee, toCoin } from 'viem/op';
import { http, toHex, type PublicClient } from 'viem';

// Nueva forma (viem >= 2.55.17):
const operatorFee = await getOperatorFee(http(client), {
  account: toHex(vaultAddress, { size: 20 }),  // 20 bytes, 0x-prefixed
  request: {
    account: fromAddress,
    value: amount,
    data: '0x...' as `0x${string}`,
  },
});
// Retorna { baseFee, gasLimit, l1Fee } — convertir a RON con `toCoin(l1Fee)`
```

**Fuente**: Fixed Operator Fee estimation — viem 2.55.17 (#4290): https://github.com/wevm/viem/pull/4290

---

## 13b. SIWE RFC 3339 Date-Time Required (viem 2.55.16+)

viem 2.55.16 (`#4990`: https://github.com/wevm/viem/pull/4990) hizo `verifySiweMessage` mas estricto: el campo `time` del mensaje SIWE ahora DEBE ser un string RFC 3339 date-time (ISO 8601). viem rechaza mensajes con timestamp invalido.

**Impacto en CryptoDuels**: Durante WS auth, si el cliente (Tanto Widget, Ronin Wallet) envia el timestamp en formato no-RFC-3339, la autenticacion falla con viem 2.55.16+. Esto puede pasar si un cliente viejo usa formato no-estandar.

**Formato correcto**:
```
"2025-08-11T20:31:00Z"           // ✅ RFC 3339 (recomendado)
"Mon, 11 Aug 2025 20:31:00 GMT"  // ✅ RFC 2822 (también valido)
"2025-08-11T20:31:00"            // ❌ Sin timezone — RECHAZADO
```

**No impacta el worker** (donde se verifica el mensaje del cliente). El problema es si el cliente genera el SIWE message con timestamp invalido — el cliente fallara generando el mensaje, no el worker.

**Fuente**: Required EIP-4361 / RFC 3339 date-time strings — viem 2.55.16: https://github.com/wevm/viem/pull/4990

---

## 13c. Tempo Zone Deposit Bounds — No-Impact for CryptoDuels (viem 2.55.15+)

viem 2.55.15 (`#5002`: https://github.com/wevm/viem/pull/5002) bounded encrypted Zone deposits a el parent-chain portal caller. Tambien, viem 2.55.18 (`#5016`: https://github.com/wevm/viem/pull/5016) renameo Tempo Earn `recoveryRecipient` → `tempoRefundRecipient`.

**Impacto CryptoDuels: NULO** — CryptoDuels no usa Tempo Earn, Tempo Zone, ni funciones de deposit/withdraw a Tempo. Vault contract solo usa USDC ERC-20 en Ronin L2.

**Fuente**: Tempo Zone bounds: https://github.com/wevm/viem/pull/5002 · Tempo rename: https://github.com/wevm/viem/pull/5016

---

## 13d. hexToBigInt/hexToNumber Odd-Length Fix — Defensive Decode (viem 2.56.2+)

viem 2.56.2 (PR #4913: https://github.com/wevm/viem/pull/4913) fixing `hexToBigInt`/`hexToNumber` con hex firmado de longitud impar — antes producía valores erróneos silenciosos en vez de revertir. También `isHash` false positive con hex de 63 chars (PR #5042: https://github.com/wevm/viem/pull/5042).

**Impacto en CryptoDuels**: Durante replay de eventos post-restart o backfill, viem decodifica `log.data` via `hexToBigInt`/`hexToNumber`. Con viem < 2.56.2, un hex de longitud impar en campos `uint256` o `uint128` del Vault ABI (amounts, balances) producía valores incorrectos silenciosos — nunca un error visible. Esto podía causar balances corruptos o prizes incorrectos en el estado reconstruido.

**Acción**: Si se hace replay/backfill de eventos legacy (pre-deploy, o USDC transfer logs con data sin pad), actualizar a viem ≥ 2.56.2. Para CryptoDuelsVault (eventos propios con ABI conocido), el riesgo es bajo porque los amounts siempre tienen hex par (USDC 6 decimales = 8 hex chars), pero es una mejora defensiva gratuita.

**No impacta**: `watchContractEvent` en tiempo real (ya decodifica correctamente por diseño). Solo afecta decodificación de `log.data` crudo en scripts de replay o reconciliación manual.

**Fuente**: hexToBigInt/hexToNumber odd-length fix: https://github.com/wevm/viem/pull/4913 · isHash false positive: https://github.com/wevm/viem/pull/5042

## Mapa de Contenido

| Archivo | Descripción | Cuándo leer |
|---------|-------------|-------------|
| `references/reconnect-strategy.md` | Implementación completa reconnect con exponential backoff + watchdog | Al implementar el watchdog |
| `references/getlogs-polling.md` | Polling loop completo, sliding window, backfill batch | Al implementar backfill o fallback polling |
| `references/custom-ws-transport.md` | Custom transport para X-API-Key en WebSocket header | Si el proveedor requiere header auth en WS |
| `references/ronin-rate-limits.md` | Rate limits detallados Ronin WS/HTTP y estrategia de throttling | Al dimensionar polling intervals |
| `references/post-l2-hardfork.md` | Hardfork 12-may-2026: boundary L1↔L2, retuning chunking/polling, finality tags, checklists | Al planear cutover, debug post-L2, o backfill que cruce 55.577.490 |
| `references/fallback-strategy.md` | Detalles WS↔HTTP↔degraded: replay function, circuit breaker state, métricas alerting, batchSize por época, state machine | Al implementar el fallback completo, debug de mode switching, o configurar alerts |
| viem 2.55.11 withRetry fix | #4949 — no hanging en retry callbacks | https://github.com/wevm/viem/pull/4949 |
| viem 2.55.13 expiring nonces | #4967 — expiring nonces no consumen slots sequenciales | https://github.com/wevm/viem/pull/4967 |
| viem 2.55.15 Tempo Zone deposit bounds | #5002 — no-impact para CryptoDuels | https://github.com/wevm/viem/pull/5002 |
| viem 2.55.16 SIWE RFC 3339 | #4990 — breaks SIWE auth con timestamp invalido | https://github.com/wevm/viem/pull/4990 |
| viem 2.55.17 Operator Fee post-Isthmus | #4290 — getOperatorFee() del Gas Price Oracle | https://github.com/wevm/viem/pull/4290 |
| viem 2.55.18 Tempo Earn rename | #5016 — no-impact para CryptoDuels | https://github.com/wevm/viem/pull/5016 |
| viem 2.55.19 Patch-only | Morph Tachyon, multisig, YNX — todo nulo para Ronin/CryptoDuels | https://github.com/wevm/viem/releases/tag/viem%402.55.19 |
| viem 2.56.2 hexToBigInt odd-length fix | #4913 — hexToBigInt/hexToNumber odd-length silencioso, mejora defensiva replay | https://github.com/wevm/viem/pull/4913 |

