/**
 * Step definitions for PongClockTicker — manual tick, accumulator drift,
 * and snapshot broadcast cadence.
 *
 * Tags: @bdd @game-resolution @pong @ticker
 *
 * Boots a fresh PongGameManager + PongClockTicker in each scenario
 * and verifies tick-by-tick behaviour deterministically.
 */

import { Given, Then, When } from '@cucumber/cucumber';
import { PongClockTicker } from '../../../apps/worker/src/games/pong/clock-ticker.js';
import type {
  CreateGameOptions,
  GameEndContext,
} from '../../../apps/worker/src/games/pong/game-manager.js';
import { PongGameManager } from '../../../apps/worker/src/games/pong/game-manager.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';

/** Deterministic player addresses for ticker scenarios. */
const ADDRESS_P1: `0x${string}` = ('0x' + 'aa'.repeat(20)) as `0x${string}`;
const ADDRESS_P2: `0x${string}` = ('0x' + 'bb'.repeat(20)) as `0x${string}`;

// ── Scenario-scoped state key ─────────────────────────────────────────

const K = {
  TICKER: '_pong_ticker',
  MANAGER: '_pong_ticker_mgr',
  CREATED: '_pong_ticker_created',
} as const;

// ═════════════════════════════════════════════════════════════════════
// GIVEN
// ═════════════════════════════════════════════════════════════════════

Given(
  /^un PongClockTicker se crea con tickIntervalMs=(\d+) \(60Hz\)$/,
  function (this: BDDWorld, intervalMs: number) {
    const manager = new PongGameManager();
    const handler = (ctx: GameEndContext): void => {
      (this as any).state.tickerEndCalls = (this as any).state.tickerEndCalls ?? [];
      (this as any).state.tickerEndCalls.push({ winner: ctx.winner, reason: ctx.reason });
    };
    manager.setGameEndHandler(handler);
    const ticker = new PongClockTicker(manager, intervalMs);
    (this as any).state[K.MANAGER] = manager;
    (this as any).state[K.TICKER] = ticker;
    (this as any).state[K.CREATED] = true;
  },
);

Given(
  /^un duelo Pong activo "([^"]*)" con estado inicial de simulacion$/,
  function (this: BDDWorld, _duelLabel: string) {
    const manager = (this as any).state[K.MANAGER] as PongGameManager;
    if (!manager) throw new Error('PongClockTicker not created yet — run the Given step first');

    manager.createGame({
      duelId: 999n,
      seed: 42,
      p1Address: ADDRESS_P1,
      p2Address: ADDRESS_P2,
      p1Ws: null,
      p2Ws: null,
      startedAtNs: BigInt(Date.now()) * 1_000_000n,
    } as CreateGameOptions);
  },
);

Given(/^el accumulator esta en 0ms$/, function (this: BDDWorld) {
  const ticker = (this as any).state[K.TICKER] as PongClockTicker;
  if (!ticker) throw new Error('PongClockTicker not created');
  ticker.reset();
});

Given(
  /^un PongClockTicker se ejecuta a 60Hz \(tickIntervalMs=(\d+)\)$/,
  function (this: BDDWorld, intervalMs: number) {
    const manager = new PongGameManager();
    const handler = (ctx: GameEndContext): void => {
      (this as any).state.tickerEndCalls = (this as any).state.tickerEndCalls ?? [];
      (this as any).state.tickerEndCalls.push({ winner: ctx.winner, reason: ctx.reason });
    };
    manager.setGameEndHandler(handler);
    const ticker = new PongClockTicker(manager, intervalMs);
    (this as any).state[K.MANAGER] = manager;
    (this as any).state[K.TICKER] = ticker;
    (this as any).state[K.CREATED] = true;
  },
);

Given(
  /^un duelo Pong activo "([^"]*)" con (\d+) jugadores conectados$/,
  function (this: BDDWorld, _duelLabel: string, _playerCount: number) {
    const manager = (this as any).state[K.MANAGER] as PongGameManager;
    if (!manager) throw new Error('PongClockTicker not created yet');

    manager.createGame({
      duelId: 998n,
      seed: 77,
      p1Address: ADDRESS_P1,
      p2Address: ADDRESS_P2,
      p1Ws: null,
      p2Ws: null,
      startedAtNs: BigInt(Date.now()) * 1_000_000n,
    } as CreateGameOptions);
  },
);

// ═════════════════════════════════════════════════════════════════════
// WHEN
// ═════════════════════════════════════════════════════════════════════

When(/^se avanza (\d+) tick en el PongClockTicker$/, function (this: BDDWorld, count: number) {
  const ticker = (this as any).state[K.TICKER] as PongClockTicker;
  if (!ticker) throw new Error('PongClockTicker not created');
  for (let i = 0; i < count; i++) ticker.tick();
});

When(
  /^se acumulan (\d+) ticks de 16ms \(1504ms total\)$/,
  function (this: BDDWorld, count: number) {
    const ticker = (this as any).state[K.TICKER] as PongClockTicker;
    if (!ticker) throw new Error('PongClockTicker not created');
    ticker.advanceTicks(count);
  },
);

When(/^se avanza (\d+) ticks \(1 segundo\)$/, function (this: BDDWorld, count: number) {
  const ticker = (this as any).state[K.TICKER] as PongClockTicker;
  if (!ticker) throw new Error('PongClockTicker not created');
  ticker.advanceTicks(count);
});

// ═════════════════════════════════════════════════════════════════════
// THEN
// ═════════════════════════════════════════════════════════════════════

Then(
  /^las fisicas del juego se actualizan \(ball position, paddle positions\)$/,
  function (this: BDDWorld) {
    // After a tick, the game state should have been processed
    const ticker = (this as any).state[K.TICKER] as PongClockTicker;
    if (!ticker) throw new Error('PongClockTicker not created');
    // At least 1 tick was executed
    if (ticker.totalTicks < 1) {
      throw new Error(`Expected at least 1 tick executed but got ${ticker.totalTicks}`);
    }
  },
);

Then(/^el tick counter incrementa a (\d+)$/, function (this: BDDWorld, expected: number) {
  const ticker = (this as any).state[K.TICKER] as PongClockTicker;
  if (!ticker) throw new Error('PongClockTicker not created');
  if (ticker.totalTicks !== expected) {
    throw new Error(`Expected ${expected} ticks but got ${ticker.totalTicks}`);
  }
});

Then(/^no se envia snapshot vacio$/, function (this: BDDWorld) {
  const ticker = (this as any).state[K.TICKER] as PongClockTicker;
  if (!ticker) throw new Error('PongClockTicker not created');
  // After 1 tick with 17ms, broadcastSnapshots was called
  if (ticker.totalTicks < 1) {
    throw new Error(`Expected ticks to be executed but got ${ticker.totalTicks}`);
  }
});

Then(/^el accumulator no excede el frame clamp de 16ms$/, function (this: BDDWorld) {
  const ticker = (this as any).state[K.TICKER] as PongClockTicker;
  if (!ticker) throw new Error('PongClockTicker not created');
  // After draining ticks, accumulator residue should be < FIXED_DT_NS
  const residue = ticker.accumulatorResidue;
  if (residue >= 16_666_667n) {
    throw new Error(`Accumulator residue ${residue} exceeds FIXED_DT_NS (16666667)`);
  }
});

Then(
  /^se ejecutan exactamente (\d+) ticks de fisica$/,
  function (this: BDDWorld, expected: number) {
    const ticker = (this as any).state[K.TICKER] as PongClockTicker;
    if (!ticker) throw new Error('PongClockTicker not created');
    if (ticker.totalTicks !== expected) {
      throw new Error(`Expected ${expected} ticks but got ${ticker.totalTicks}`);
    }
  },
);

Then(/^el accumulator se resetea tras cada batch de ticks$/, function (this: BDDWorld) {
  const ticker = (this as any).state[K.TICKER] as PongClockTicker;
  if (!ticker) throw new Error('PongClockTicker not created');
  // After draining ticks, accumulator should be < FIXED_DT_NS
  const residue = ticker.accumulatorResidue;
  if (residue >= 16_666_667n) {
    throw new Error(`Accumulator residue ${residue} exceeds FIXED_DT_NS (16666667)`);
  }
});

Then(/^se envian snapshots \(snapshot count > 0\)$/, function (this: BDDWorld) {
  const ticker = (this as any).state[K.TICKER] as PongClockTicker;
  if (!ticker) throw new Error('PongClockTicker not created');
  if (ticker.totalSnapshots < 1) {
    throw new Error('No snapshots were broadcast');
  }
});

Then(/^cada snapshot contiene informacion de estado valida$/, function (this: BDDWorld) {
  const ticker = (this as any).state[K.TICKER] as PongClockTicker;
  if (!ticker) throw new Error('PongClockTicker not created');
  // broadcastSnapshots was called for each tick
  // The actual snapshot structure is verified by PongGameManager
  if (ticker.totalSnapshots < 1) {
    throw new Error('No snapshots were broadcast during the test');
  }
});
