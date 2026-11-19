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
      ┌───────┴──────────────┐
      │                      │
  gap < 1800s            gap >= 1800s
  (wall-clock time,    (long down / first boot)
   NOT block count)
      │                      │
      ▼                      ▼
Incremental              Full rebuild
replay from              from deploy
checkpoint               block
      │                      │
      └──────────┬───────────┘
                 │
                 ▼ (split at hardfork block if range spans pre/post-fork)
┌─────────────────────────────────────────────────────┐
│ 5. Replay events in chunks (hardfork-split aware)   │
│    Pre-fork: 200 blocks/chunk (Ronin geth legacy)   │
│    Post-fork: 200 blocks/chunk (default; env-tunable) │
│    Split point: mainnet #55,577,490 / Saigon #45,528,550 │
└─────────────┬───────────────────────────────────────┘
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
│ 11. Set state → ready       │ ← /readyz returns 200
└─────────────────────────────┘
```

**Rule**: Never accept WS connections before step 10. Never skip nonce sync (step 8) — a stale nonce causes all operator txs to fail.

**Post-L2 notes** (12-may-2026 onwards):
- Step 4 threshold: `gapSeconds < 1800` (30 min wall-clock), NOT block count — 2s/block oficiales
- Step 5 uses `latest - 2` as `toBlock` ceiling, NOT `safe` (`safe` lags head 5-6 min; it is read only for the lag log)
- Step 5 chunk size: 200 blocks both sides of the fork (`CHUNK_SIZE`, override per segment with `RONIN_MAX_BLOCK_RANGE_*`). `sweepBlocks` cuts any chunk that would cross the fork
- Skynet is no longer listed among Ronin providers — configure `RONIN_RPC_HTTP` / `RONIN_RPC_WS` with Chainstack / dRPC / Alchemy / Moralis / Tenderly
