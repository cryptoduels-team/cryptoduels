# Ronin On-Chain Event Subscription

> **2026-05 update — Sky Mavis Skynet sunsetting**: Sky Mavis recomienda migrar el endpoint Skynet `wss://api-gateway.skymavis.com/rpc/socket` a un provider third-party (Chainstack, Tatum, Tenderly, dRPC) **antes de Q1 2026**. El endpoint sigue activo durante la transicion pero esta deprecado. Mantenemos `X-API-Key` en config para compatibilidad. Tambien: Saigon migro a L2 (OP Stack) el 2026-02-05 — chainId **202601** (no 2021). Mainnet planificado Q1-Q2 2026 — confirmar chainId final antes de produccion.

## Ronin WS Endpoints

| Network | URL | Auth | Notes |
|---------|-----|------|-------|
| Mainnet (legacy Skynet, deprecated) | `wss://api-gateway.skymavis.com/rpc/socket` | `X-API-Key` header required | Migrate to dedicated provider before Q1 2026 |
| Mainnet (post-L2, recommended) | Provider-dependent (Chainstack/Tatum/Tenderly/dRPC) | Provider auth | Required for production after Sky Mavis sunset |
| Saigon (testnet, post-L2) | `wss://saigon-testnet.roninchain.com/ws` | No auth required | chainId 202601 (was 2021 pre-feb 2026) |

**Rate limits Skynet** (CLAUDE.md gotchas #8-9):
- HTTP: 100 req/s, 140k/day
- WS: 10 req/s, 100 subs/day
- Production requires dedicated provider for higher limits

---

## Event Subscription with viem

```typescript
import { createPublicClient, webSocket, http } from "viem";
import { ronin, saigon } from "viem/chains";

const chain = process.env.CHAIN_ID === "2020" ? ronin : saigon;

// Primary: WebSocket subscription
const wsClient = createPublicClient({
  chain,
  transport: webSocket(process.env.RONIN_WS_URL!, {
    headers: { "X-API-Key": process.env.RONIN_WS_API_KEY! },
  }),
});

// Fallback: HTTP polling
const httpClient = createPublicClient({
  chain,
  transport: http(process.env.RONIN_RPC_URL!),
});

const VAULT_ADDRESS = process.env.VAULT_ADDRESS as `0x${string}`;
```

---

## Watching Contract Events

```typescript
import { vaultAbi } from "@cryptoduels/shared/abi";

let unwatch: (() => void) | undefined;

function startEventSubscription() {
  unwatch = wsClient.watchContractEvent({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    onLogs: (logs) => {
      for (const log of logs) {
        switch (log.eventName) {
          case "DuelCreated":
            handleDuelCreated(log.args);
            break;
          case "DuelResolved":
            handleDuelResolved(log.args);
            break;
          case "DuelCancelled":
            handleDuelCancelled(log.args);
            break;
        }
      }
    },
    onError: (error) => {
      console.error("[events] WS subscription error:", error.message);
      switchToPolling();
    },
  });
}
```

**Events subscribed:**
- `DuelCreated(uint256 duelId, address player1, address player2, uint8 gameType, uint256 amount)`
- `DuelResolved(uint256 duelId, address winner, uint256 prize)`
- `DuelCancelled(uint256 duelId, address player)`

---

## Polling Fallback

When WS RPC disconnects (rate limits, network issues):

```typescript
let lastProcessedBlock: bigint = 0n;
let pollingTimer: NodeJS.Timeout | undefined;
const POLL_INTERVAL = 3_000; // 3 seconds

function switchToPolling() {
  if (pollingTimer) return; // Already polling
  if (unwatch) { unwatch(); unwatch = undefined; }

  console.log("[events] Switching to HTTP polling fallback");

  pollingTimer = setInterval(async () => {
    try {
      const latestBlock = await httpClient.getBlockNumber();
      if (latestBlock <= lastProcessedBlock) return;

      const logs = await httpClient.getContractEvents({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        fromBlock: lastProcessedBlock + 1n,
        toBlock: latestBlock,
      });

      for (const log of logs) {
        processEvent(log);
      }
      lastProcessedBlock = latestBlock;

      // Attempt to reconnect WS periodically
      tryReconnectWs();
    } catch (err) {
      console.error("[events] Polling error:", (err as Error).message);
    }
  }, POLL_INTERVAL);
}

function tryReconnectWs() {
  try {
    startEventSubscription();
    // If subscription succeeds, stop polling
    if (pollingTimer) { clearInterval(pollingTimer); pollingTimer = undefined; }
    console.log("[events] WS reconnected, polling stopped");
  } catch {
    // WS still down, continue polling
  }
}
```

---

## Replay on Restart

On worker startup, replay events from last processed block to avoid missing any:

```typescript
import { readFileSync, writeFileSync } from "fs";

const CHECKPOINT_FILE = "./data/last-block.txt";

function loadLastBlock(): bigint {
  try {
    return BigInt(readFileSync(CHECKPOINT_FILE, "utf-8").trim());
  } catch {
    return 0n; // First run — will need manual setting or query latest
  }
}

function saveLastBlock(block: bigint): void {
  writeFileSync(CHECKPOINT_FILE, block.toString());
}

async function replayMissedEvents(fromBlock: bigint) {
  const latestBlock = await httpClient.getBlockNumber();
  if (fromBlock >= latestBlock) return;

  console.log(`[events] Replaying events from block ${fromBlock} to ${latestBlock}`);

  const logs = await httpClient.getContractEvents({
    address: VAULT_ADDRESS,
    abi: vaultAbi,
    fromBlock,
    toBlock: latestBlock,
  });

  for (const log of logs) {
    // Process with idempotency checks (see idempotency-patterns skill)
    processEvent(log);
  }

  lastProcessedBlock = latestBlock;
  saveLastBlock(latestBlock);
  console.log(`[events] Replay complete: ${logs.length} events processed`);
}

// Worker startup sequence
async function initEventListener() {
  lastProcessedBlock = loadLastBlock();
  await replayMissedEvents(lastProcessedBlock);
  startEventSubscription();
}
```

---

## Event Processing with notifyPlayers

```typescript
function processEvent(log: ContractEventLog) {
  // Update lastProcessedBlock
  if (log.blockNumber && log.blockNumber > lastProcessedBlock) {
    lastProcessedBlock = log.blockNumber;
    saveLastBlock(lastProcessedBlock);
  }

  switch (log.eventName) {
    case "DuelResolved": {
      const { duelId, winner, prize } = log.args;
      // Update internal state (see state-machine-patterns skill)
      // Notify both players
      const duel = activeDuels.get(duelId);
      if (duel) {
        notifyPlayers(
          [duel.player1, duel.player2],
          {
            type: "duel_resolved",
            duelId: duelId.toString(),
            winner: winner.toLowerCase(),
            prize: prize.toString(), // BigInt → string (CLAUDE.md convention)
          },
        );
      }
      break;
    }
    // ... other events
  }
}
```

**Key rules:**
- BigInt values serialized as strings in WS messages (see CLAUDE.md)
- Process events idempotently — same event may arrive via replay and subscription (see `idempotency-patterns` skill)
- Always update `lastProcessedBlock` and persist checkpoint after processing
