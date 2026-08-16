---
name: on-chain-event-listener
description: On-chain event subscription for CryptoDuels backend worker on Ronin. viem watchContractEvent via WebSocket, HTTP polling fallback with getLogs, reconnection with missed-block replay, event deduplication (txHash+logIndex), startup state recovery, checkpoint persistence in Redis, and Ronin WS rate limits (10 req/s, 100 subs/day). Triggers on event, listener, watchContractEvent, getLogs, subscribe, DuelCreated, DuelResolved, Deposited, Withdrawn, VRF callback, on-chain, block, logs, WebSocket RPC. Trigger: cuando se implementa escucha de eventos on-chain en el worker
disable_model_invocation: false
allowed_tools:
  - Read
  - Edit
  - Write
  - Glob
  - Grep
  - Bash
---

