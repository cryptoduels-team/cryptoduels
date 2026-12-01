# EDA Code Examples — CryptoDuels Worker

Full reference implementations. Copy and adapt; do not use as-is without reviewing against the current codebase.

> **Legacy shape**: the bridge and replay snippets below are written against `ethers` (`ethers.Log`, `queryFilter`, `ethers.Contract.on`). The worker has no `ethers` dependency — it uses viem 2.57.16 (`getLogs`, `decodeEventLog`, `watchContractEvent`, `Log`). Read these files for the *structure* (claim → decode → typed event → bus), not for the API; the current bridge lives in `apps/worker/src/events/processor.ts`.

---

## 1. `event-bus.ts`

```typescript
// apps/worker/src/events/event-bus.ts
import { EventEmitter } from 'node:events';
import type { EventMap } from './domain-events';

/**
 * Singleton typed event bus.
 * All domain events flow through this instance.
 * Register handlers once at startup via registerHandlers().
 */
class DomainEventBus extends EventEmitter<EventMap> {
  /** Emit with runtime guard — skipped when dryRun is active (startup replay). */
  private _dryRun = false;

  enableDryRun(): void  { this._dryRun = true; }
  disableDryRun(): void { this._dryRun = false; }

  override emit<K extends keyof EventMap>(
    event: K,
    ...args: EventEmitter.ArgumentMap<EventMap>[K]
  ): boolean {
    if (this._dryRun) return false;
    return super.emit(event, ...args);
  }
}

export const bus = new DomainEventBus();
```

---

## 2. `domain-events.ts`

```typescript
// apps/worker/src/events/domain-events.ts

/** Hex address, lowercase, 0x-prefixed */
type Address = `0x${string}`;

export interface PlayerDepositedEvent {
  player: Address;
  amount: string;        // USDC raw units as string (BigInt serialized)
  newBalance: string;
  blockNumber: number;
  txHash: string;
}

export interface PlayerWithdrawnEvent {
  player: Address;
  amount: string;
  newBalance: string;
  blockNumber: number;
  txHash: string;
}

export interface MatchmakingPairedEvent {
  playerA: Address;
  playerB: Address;
  gameId: string;
  tier: string;          // e.g. "1" | "5" | "10" | "25" | "50" | "100"
  entryAmount: string;   // USDC raw units
  pairedAt: number;      // Date.now()
}

export interface DuelCreatedEvent {
  duelId: string;
  playerA: Address;
  playerB: Address;
  gameId: string;
  entryAmount: string;
  blockNumber: number;
  txHash: string;
}

export interface DuelVrfRequestedEvent {
  duelId: string;
  vrfRequestId: string;
  blockNumber: number;
  txHash: string;
}

export interface DuelResolvedEvent {
  duelId: string;
  winner: Address;
  loser: Address;
  prizeAmount: string;   // net prize after fee
  fee: string;
  gameId: string;
  seed: string;          // VRF seed used
  blockNumber: number;
  txHash: string;
  resolvedAt: number;
}

export interface DuelCancelledEvent {
  duelId: string;
  player: Address;       // who initiated cancel (or operator for timeout)
  reason: 'player_request' | 'timeout' | 'vrf_failure';
  blockNumber: number;
  txHash: string;
}

export interface PlayerConnectedEvent {
  player: Address;
  sessionId: string;
  connectedAt: number;
}

export interface PlayerDisconnectedEvent {
  player: Address;
  sessionId: string;
  disconnectedAt: number;
}

/** EventMap ties event names to their payload types for typed emitter generics. */
export type EventMap = {
  'player:deposited':      [PlayerDepositedEvent];
  'player:withdrawn':      [PlayerWithdrawnEvent];
  'matchmaking:paired':    [MatchmakingPairedEvent];
  'duel:created':          [DuelCreatedEvent];
  'duel:vrf_requested':    [DuelVrfRequestedEvent];
  'duel:resolved':         [DuelResolvedEvent];
  'duel:cancelled':        [DuelCancelledEvent];
  'player:connected':      [PlayerConnectedEvent];
  'player:disconnected':   [PlayerDisconnectedEvent];
};
```

---

## 3. `event-bridge.ts`

```typescript
// apps/worker/src/events/event-bridge.ts
import type { ethers } from 'ethers';
import { bus } from './event-bus';
import type {
  DuelCreatedEvent,
  DuelResolvedEvent,
  DuelCancelledEvent,
  DuelVrfRequestedEvent,
  PlayerDepositedEvent,
  PlayerWithdrawnEvent,
} from './domain-events';

/**
 * Bridges raw Vault contract events to typed domain events on the bus.
 * All ABI decoding and BigInt→string conversion lives here.
 * The rest of the codebase never touches ethers.Log directly.
 */
export function attachVaultBridge(vaultContract: ethers.Contract): void {
  vaultContract.on(
    'Deposited',
    (player: string, amount: bigint, newBalance: bigint, event: ethers.EventLog) => {
      const e: PlayerDepositedEvent = {
        player:     player.toLowerCase() as `0x${string}`,
        amount:     amount.toString(),
        newBalance: newBalance.toString(),
        blockNumber: event.blockNumber,
        txHash:     event.transactionHash,
      };
      bus.emit('player:deposited', e);
    }
  );

  vaultContract.on(
    'Withdrawn',
    (player: string, amount: bigint, newBalance: bigint, event: ethers.EventLog) => {
      const e: PlayerWithdrawnEvent = {
        player:     player.toLowerCase() as `0x${string}`,
        amount:     amount.toString(),
        newBalance: newBalance.toString(),
        blockNumber: event.blockNumber,
        txHash:     event.transactionHash,
      };
      bus.emit('player:withdrawn', e);
    }
  );

  vaultContract.on(
    'DuelCreated',
    (duelId: bigint, playerA: string, playerB: string, gameId: bigint,
     entryAmount: bigint, event: ethers.EventLog) => {
      const e: DuelCreatedEvent = {
        duelId:      duelId.toString(),
        playerA:     playerA.toLowerCase() as `0x${string}`,
        playerB:     playerB.toLowerCase() as `0x${string}`,
        gameId:      gameId.toString(),
        entryAmount: entryAmount.toString(),
        blockNumber: event.blockNumber,
        txHash:      event.transactionHash,
      };
      bus.emit('duel:created', e);
    }
  );

  vaultContract.on(
    'VRFRequested',
    (duelId: bigint, vrfRequestId: string, event: ethers.EventLog) => {
      const e: DuelVrfRequestedEvent = {
        duelId:      duelId.toString(),
        vrfRequestId,
        blockNumber: event.blockNumber,
        txHash:      event.transactionHash,
      };
      bus.emit('duel:vrf_requested', e);
    }
  );

  vaultContract.on(
    'DuelResolved',
    (duelId: bigint, winner: string, loser: string, prizeAmount: bigint,
     fee: bigint, gameId: bigint, seed: bigint, event: ethers.EventLog) => {
      const e: DuelResolvedEvent = {
        duelId:      duelId.toString(),
        winner:      winner.toLowerCase() as `0x${string}`,
        loser:       loser.toLowerCase() as `0x${string}`,
        prizeAmount: prizeAmount.toString(),
        fee:         fee.toString(),
        gameId:      gameId.toString(),
        seed:        seed.toString(),
        blockNumber: event.blockNumber,
        txHash:      event.transactionHash,
        resolvedAt:  Date.now(),
      };
      bus.emit('duel:resolved', e);
    }
  );

  vaultContract.on(
    'DuelCancelled',
    (duelId: bigint, player: string, reasonCode: bigint, event: ethers.EventLog) => {
      const reasonMap: Record<number, DuelCancelledEvent['reason']> = {
        0: 'player_request',
        1: 'timeout',
        2: 'vrf_failure',
      };
      const e: DuelCancelledEvent = {
        duelId:  duelId.toString(),
        player:  player.toLowerCase() as `0x${string}`,
        reason:  reasonMap[Number(reasonCode)] ?? 'player_request',
        blockNumber: event.blockNumber,
        txHash:  event.transactionHash,
      };
      bus.emit('duel:cancelled', e);
    }
  );
}
```

---

## 4. `handlers/duel-resolved.ts`

```typescript
// apps/worker/src/handlers/duel-resolved.ts
import type { DuelResolvedEvent } from '../events/domain-events';
import type { WsServer }          from '../ws/ws-server';
import type { BalanceCache }      from '../state/balance-cache';
import type { StatsStore }        from '../state/stats-store';
import type { ActiveDuels }       from '../state/active-duels';

/**
 * Factory: inject dependencies at registration time, return handler.
 * Keeps the handler pure and unit-testable without global state.
 */
export function makeOnDuelResolved(deps: {
  ws:          WsServer;
  balances:    BalanceCache;
  stats:       StatsStore;
  activeDuels: ActiveDuels;
}) {
  return async function onDuelResolved(e: DuelResolvedEvent): Promise<void> {
    try {
      // 1. Notify winner
      deps.ws.sendToPlayer(e.winner, {
        type:        'duel:resolved',
        outcome:     'win',
        duelId:      e.duelId,
        prizeAmount: e.prizeAmount,
        seed:        e.seed,
        txHash:      e.txHash,
      });

      // 2. Notify loser
      deps.ws.sendToPlayer(e.loser, {
        type:    'duel:resolved',
        outcome: 'loss',
        duelId:  e.duelId,
        txHash:  e.txHash,
      });

      // 3. Update balance cache (re-read from chain or apply delta)
      await deps.balances.refresh(e.winner);
      await deps.balances.refresh(e.loser);

      // 4. Update stats
      deps.stats.recordWin(e.winner, e.gameId);
      deps.stats.recordLoss(e.loser, e.gameId);

      // 5. Remove from active duels
      deps.activeDuels.delete(e.duelId);
    } catch (err) {
      // Never let a handler crash the worker — log and continue
      console.error('[onDuelResolved] Error processing event', { duelId: e.duelId, err });
    }
  };
}
```

---

## 5. `commands/join-queue.ts`

```typescript
// apps/worker/src/events/commands/join-queue.ts
import type { Queue }      from '../state/queue';
import type { ActiveDuels } from '../state/active-duels';
import { bus }             from '../events/event-bus';

type Address = `0x${string}`;

interface JoinQueueParams {
  player:      Address;
  gameId:      string;
  tier:        string;
  entryAmount: string;
}

/**
 * Command: add player to matchmaking queue.
 * Mutates queue state. May emit matchmaking:paired if a match is found.
 * Returns void — callers do not query state through commands.
 */
export function joinQueue(
  queue: Queue,
  activeDuels: ActiveDuels,
  params: JoinQueueParams
): void {
  const { player, gameId, tier } = params;

  // Guard: already in a duel
  if (activeDuels.hasPlayer(player)) {
    throw new Error(`Player ${player} already in an active duel`);
  }

  // Guard: already in queue
  if (queue.isQueued(player)) {
    throw new Error(`Player ${player} already in queue`);
  }

  queue.add(player, gameId, tier, params.entryAmount);

  // Check for a match
  const opponent = queue.findOpponent(player, gameId, tier);
  if (opponent) {
    queue.remove(player);
    queue.remove(opponent);
    bus.emit('matchmaking:paired', {
      playerA:     player,
      playerB:     opponent,
      gameId,
      tier,
      entryAmount: params.entryAmount,
      pairedAt:    Date.now(),
    });
  }
}
```

---

## 6. `queries/get-player-balance.ts`

```typescript
// apps/worker/src/queries/get-player-balance.ts
import type { BalanceCache } from '../state/balance-cache';

type Address = `0x${string}`;

/**
 * Query: read player balance from in-memory cache.
 * No state mutation. No event emission. Safe to call from WS handlers.
 * Returns 0n if player has no cached balance (not yet deposited).
 */
export function getPlayerBalance(
  cache: BalanceCache,
  player: Address
): bigint {
  return cache.get(player) ?? 0n;
}

/**
 * Query: get all players with non-zero balance.
 * Returns a readonly snapshot — do NOT mutate the returned map.
 */
export function getAllBalances(
  cache: BalanceCache
): ReadonlyMap<Address, bigint> {
  return cache.snapshot();
}
```

---

## 7. `startup-replay.ts`

```typescript
// apps/worker/src/events/startup-replay.ts
import type { ethers }    from 'ethers';
import type { ActiveDuels } from '../state/active-duels';
import type { BalanceCache } from '../state/balance-cache';
import { bus }            from './event-bus';
import { attachVaultBridge } from './event-bridge';

interface CheckpointStore {
  getLastBlock(): Promise<number>;
  saveLastBlock(block: number): Promise<void>;
}

/**
 * Event sourcing lite: replay on-chain events from last checkpoint.
 * Reconstructs activeDuels and balanceCache before the worker goes live.
 *
 * IMPORTANT: bus.enableDryRun() suppresses WS notifications during replay.
 * Real-time listener is attached AFTER replay completes.
 */
export async function replayFromCheckpoint(
  vaultContract: ethers.Contract,
  provider: ethers.Provider,
  checkpoint: CheckpointStore,
  state: { activeDuels: ActiveDuels; balances: BalanceCache }
): Promise<void> {
  const fromBlock  = await checkpoint.getLastBlock();
  const toBlock    = await provider.getBlockNumber();

  if (fromBlock >= toBlock) {
    console.info('[replay] No new blocks since last checkpoint');
    return;
  }

  console.info(`[replay] Replaying blocks ${fromBlock} → ${toBlock}`);

  // Suppress WS notifications during replay
  bus.enableDryRun();

  try {
    // Fetch all relevant logs in one batch (respect Ronin 100/s limit — chunk if needed)
    const events = ['Deposited', 'Withdrawn', 'DuelCreated', 'VRFRequested',
                    'DuelResolved', 'DuelCancelled'];
    const filters = events.map(name => vaultContract.filters[name]());

    // Ethers v6: queryFilter with block range
    const allLogs: ethers.EventLog[] = [];
    for (const filter of filters) {
      const logs = await vaultContract.queryFilter(filter, fromBlock, toBlock) as ethers.EventLog[];
      allLogs.push(...logs);
    }

    // Sort chronologically
    allLogs.sort((a, b) =>
      a.blockNumber !== b.blockNumber
        ? a.blockNumber - b.blockNumber
        : a.index - b.index
    );

    console.info(`[replay] Processing ${allLogs.length} logs`);

    for (const log of allLogs) {
      // Apply each log to in-memory state directly (bridge is already attached,
      // but dryRun suppresses WS side effects)
      applyLogToState(log, vaultContract.interface, state);
    }

    await checkpoint.saveLastBlock(toBlock);
    console.info(`[replay] Checkpoint updated to block ${toBlock}`);
  } finally {
    // Always re-enable live emissions regardless of errors
    bus.disableDryRun();
  }
}

/** Apply a single decoded log to in-memory state. No WS, no external calls. */
function applyLogToState(
  log: ethers.EventLog,
  iface: ethers.Interface,
  state: { activeDuels: ActiveDuels; balances: BalanceCache }
): void {
  const parsed = iface.parseLog(log);
  if (!parsed) return;

  switch (parsed.name) {
    case 'Deposited': {
      const [player, , newBalance] = parsed.args;
      state.balances.set(player.toLowerCase(), newBalance);
      break;
    }
    case 'Withdrawn': {
      const [player, , newBalance] = parsed.args;
      state.balances.set(player.toLowerCase(), newBalance);
      break;
    }
    case 'DuelCreated': {
      const [duelId, playerA, playerB, gameId, entryAmount] = parsed.args;
      state.activeDuels.add({
        id:          duelId.toString(),
        playerA:     playerA.toLowerCase(),
        playerB:     playerB.toLowerCase(),
        gameId:      gameId.toString(),
        entryAmount: entryAmount.toString(),
        status:      'PENDING',
      });
      break;
    }
    case 'VRFRequested': {
      const [duelId, vrfRequestId] = parsed.args;
      state.activeDuels.updateStatus(duelId.toString(), 'VRF_PENDING', vrfRequestId);
      break;
    }
    case 'DuelResolved': {
      const [duelId, winner, , prizeAmount, fee] = parsed.args;
      state.activeDuels.delete(duelId.toString());
      // Balance update handled by on-chain balance — refresh will be done live
      break;
    }
    case 'DuelCancelled': {
      const [duelId] = parsed.args;
      state.activeDuels.delete(duelId.toString());
      break;
    }
  }
}
```

---

## 8. `register-handlers.ts` (startup wiring)

```typescript
// apps/worker/src/events/register-handlers.ts
import { bus }                    from './event-bus';
import { makeOnDuelResolved }     from '../handlers/duel-resolved';
import { makeOnDuelCreated }      from '../handlers/duel-created';
import { makeOnDuelCancelled }    from '../handlers/duel-cancelled';
import { makeOnDuelVrfRequested } from '../handlers/duel-vrf-requested';
import { makeOnPlayerDeposited }  from '../handlers/player-deposited';
import { makeOnPlayerWithdrawn }  from '../handlers/player-withdrawn';
import { makeOnMatchmakingPaired } from '../handlers/matchmaking-paired';
import type { WsServer }          from '../ws/ws-server';
import type { BalanceCache }      from '../state/balance-cache';
import type { ActiveDuels }       from '../state/active-duels';
import type { StatsStore }        from '../state/stats-store';
import type { OperatorQueue }     from '../operator/operator-queue';

interface Deps {
  ws:          WsServer;
  balances:    BalanceCache;
  activeDuels: ActiveDuels;
  stats:       StatsStore;
  operator:    OperatorQueue;
}

/**
 * Register all domain event handlers on the bus.
 * Call ONCE at worker startup, AFTER replayFromCheckpoint().
 */
export function registerHandlers(deps: Deps): void {
  bus.on('duel:resolved',      makeOnDuelResolved(deps));
  bus.on('duel:created',       makeOnDuelCreated(deps));
  bus.on('duel:cancelled',     makeOnDuelCancelled(deps));
  bus.on('duel:vrf_requested', makeOnDuelVrfRequested(deps));
  bus.on('player:deposited',   makeOnPlayerDeposited(deps));
  bus.on('player:withdrawn',   makeOnPlayerWithdrawn(deps));
  bus.on('matchmaking:paired', makeOnMatchmakingPaired(deps));
}
```
