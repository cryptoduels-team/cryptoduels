# Wide Event Schema — CryptoDuels

Schema completo para eventos críticos que mueven fondos. Cada operación emite
**exactamente un** wide event al completar (finally block), con `tx.hash` cuando
la transacción está confirmada.

## Schema de referencia

```typescript
const wideEvent = {
  // Standard
  timestamp: '2026-05-22T...',  // ISO 8601, siempre presente
  request_id: ctx.requestId,    // HTTP: x-request-id header
  connection_id: ctx.connectionId, // WS: del store AsyncLocalStorage
  trace_id: ctx.traceId,        // OTel correlation (si disponible)
  duration_ms: 142,

  // Action — el campo que dispara queries y dashboards
  action: 'duel_resolve',       // enum: deposit | withdraw | duel_create |
                                //       duel_resolve | operator_tx | fee_collect
  outcome: 'success',           // success | error | reverted

  // Player
  player: {
    id: '0xabc...',             // wallet address (high cardinality)
    rns: 'alice.ron',           // si está resuelto (opcional)
  },

  // Money — USDC siempre como string (BigInt no es JSON-safe)
  amount_usdc: '5000000',       // 5.000000 USDC en raw 6-decimal units
  amount_usdc_display: '5.00',  // human-readable

  // Duel context (cuando aplica)
  duel: {
    id: 1234,
    game_type: 'coin_flip',
    tier_id: 2,
    opponent: '0xdef...',
    winner: '0xabc...',
  },

  // On-chain (cuando aplica — tx confirmada)
  tx: {
    hash: '0x...',
    block_number: 12345678,
    gas_used: '85000',          // string — BigInt-safe
    nonce: 142,
  },

  // VRF (para duel_resolve)
  vrf: {
    request_id: '0x...',
    seed: '0x...',
    callback_latency_ms: 8400,
  },

  // Errors (solo si outcome !== 'success')
  error: {
    code: 'INSUFFICIENT_BALANCE',
    message: '...',
    revert_reason: '0x08c379a0...',
  },
};
```

## Mapping CLAUDE.md → Schema

| Campo CLAUDE.md | Campo en schema | Tipo |
|-----------------|-----------------|------|
| `action` | `action` | string enum |
| `playerId` | `player.id` | string (wallet address) |
| `amount` | `amount_usdc` | string (BigInt→string) |
| `txHash` | `tx.hash` | string |
| `timestamp` | `timestamp` | ISO 8601 string |
| `correlationId` | `request_id` / `connection_id` | string |

> `correlationId` en CLAUDE.md mapea a `request_id` (HTTP) o `connection_id`
> (WS). Son la misma semántica — identifica la unidad de trabajo que originó la operación.

## Invariante

Cada operación que mueve fondos o cambia estado on-chain emite exactamente un
wide event al final, con `tx.hash` cuando está confirmada. Es la audit trail
off-chain que cruza con eventos on-chain (`emit Deposited/Withdrawn/DuelResolved`).
