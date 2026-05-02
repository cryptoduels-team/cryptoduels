# Startup Sequence Diagram — Detailed

Full ASCII diagram of the worker startup sequence. Lazy-loaded from SKILL.md §2.

```
Process starts
      │
      ▼
┌─────────────────────────────┐
│ 1. Validate env vars        │ ← process.exit(1) on missing
└─────────────┬───────────────┘
              │
              ▼
┌─────────────────────────────┐
│ 2. Connect Redis            │ ← retry 3×, 1s apart; fatal if fails
└─────────────┬───────────────┘
              │
              ▼
┌─────────────────────────────┐
│ 3. Connect Ronin RPC        │ ← verify with getBlockNumber(); fatal
└─────────────┬───────────────┘
              │
              ▼
┌─────────────────────────────┐
│ 4. Load checkpoint block    │ ← Redis key: checkpoint:lastBlock
└─────────────┬───────────────┘
              │
      ┌───────┴───────┐
      │               │
  gap < 1000      gap >= 1000
  (short down)   (long down / first boot)
      │               │
      ▼               ▼
Incremental       Full rebuild
replay from       from deploy
checkpoint        block (or 0)
      │               │
      └───────┬───────┘
              │
              ▼
┌─────────────────────────────┐
│ 5. Replay events in chunks  │ ← 200 blocks/chunk, Ronin limit
└─────────────┬───────────────┘
              │
              ▼
┌─────────────────────────────┐
│ 6. Reconstruct duel map     │ ← created - resolved = active
└─────────────┬───────────────┘
              │
              ▼
┌─────────────────────────────┐
│ 7. Recover pending VRF      │ ← readContract for each active duel
└─────────────┬───────────────┘
              │
              ▼
┌─────────────────────────────┐
│ 8. Sync operator nonce      │ ← getTransactionCount pending
└─────────────┬───────────────┘
              │
              ▼
┌─────────────────────────────┐
│ 9. Reconcile queues         │ ← remove in-duel players from queue
└─────────────┬───────────────┘
              │
              ▼
┌─────────────────────────────┐
│ 10. Start WS server         │ ← only now accept connections
└─────────────┬───────────────┘
              │
              ▼
┌─────────────────────────────┐
│ 11. Set state → ready       │ ← /health/ready returns 200
└─────────────────────────────┘
```

**Rule**: Never accept WS connections before step 10. Never skip nonce sync (step 8) — a stale nonce causes all operator txs to fail.
