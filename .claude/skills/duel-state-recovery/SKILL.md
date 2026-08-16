---
name: duel-state-recovery
description: Worker state recovery for CryptoDuels on restart, crash, or deploy. Covers checkpoint persistence (Redis), on-chain event replay with viem getLogs (Ronin 200-block chunking, reorg handling), in-memory state reconstruction (active duels, pending VRF, matchmaking queues), VRF callback recovery, queue reconciliation, startup sequence with health gates, incremental vs full recovery strategies, and error handling during recovery. Triggers on worker restart, state recovery, checkpoint, bootstrap, replay, reconcile, startup sequence, getLogs backfill, pending VRF, queue sync. Trigger: cuando el worker reinicia, crashea o se despliega y necesita reconstruir estado
disable_model_invocation: false
allowed_tools:
  - Read Edit Write Glob Grep Bash
---

