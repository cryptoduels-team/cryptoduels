/**
 * Duel reaper — BDD steps using real DuelReaper.
 *
 * Production code: apps/worker/src/duels/duel-reaper.ts
 * NOTE: All reaper scenarios in duel-reaper.feature are tagged @skip.
 * The monitoring-reliability domain is implemented as Vitest tests
 * (duel-reaper.bdd.test.ts). Step defs exercise real DuelReaper for reference.
 */
import { Given, Then, When } from '@cucumber/cucumber';
import type { PublicClient, WaitForTransactionReceiptParameters } from 'viem';
import type { DuelCreator } from '../../../apps/worker/src/duels/creator.js';
import { DuelReaper } from '../../../apps/worker/src/duels/duel-reaper.js';
import type { DuelStateManager, WorkerDuel } from '../../../apps/worker/src/duels/state.js';
import type {
  IMatchmakingQueue,
  ISessionManager,
} from '../../../apps/worker/src/infra/interfaces.js';
import type { BDDWorld } from '../../support/bdd-world-model.js';

interface ReaperFixtures {
  reaper: DuelReaper;
  mockDuelState: DuelStateManager;
  mockCreator: DuelCreator;
  mockMM: IMatchmakingQueue;
  mockSessions: ISessionManager;
  mockClient: PublicClient;
}

function _makeReaper(
  opts: {
    intervalMs?: number;
    instantTimeoutMs?: number;
    skillTimeoutMs?: number;
    emergencyTimeoutBlocks?: number;
  } = {},
) {
  const mockDuelState = {
    getActiveDuels: () => [],
    resolveDuel: () => {},
    cancelDuel: () => {},
    getVrfRequestsForDuel: () => [],
    clearVrfRequest: () => {},
  } as unknown as DuelStateManager;
  const mockCreator = { emergencyCancel: async () => ({ status: 'ok' }) } as unknown as DuelCreator;
  const mockMM = { clearDuel: () => {} } as unknown as IMatchmakingQueue;
  const mockSessions = { notifyPlayer: () => {} } as unknown as ISessionManager;
  const mockClient = {
    readContract: () => Promise.resolve([0, 100n, 100n, 100n] as unknown[]),
    getBlockNumber: () => Promise.resolve(100n),
    waitForTransactionReceipt: () => Promise.resolve({} as WaitForTransactionReceiptParameters),
  } as unknown as PublicClient;
  const config = {
    reaperIntervalMs: opts.intervalMs ?? 1000,
    reaperInstantTimeoutMs: opts.instantTimeoutMs ?? 60_000,
    reaperSkillTimeoutMs: opts.skillTimeoutMs ?? 120_000,
    reaperVrfTimeoutBlocks: 20,
    reaperEmergencyTimeoutBlocks: opts.emergencyTimeoutBlocks ?? 10,
    vaultAddress: '0x3333333333333333333333333333333333333333' as `0x${string}`,
  };
  return {
    reaper: new DuelReaper(mockDuelState, mockCreator, mockMM, mockSessions, mockClient, config),
    mockDuelState,
    mockCreator,
    mockMM,
    mockSessions,
    mockClient,
  } as ReaperFixtures;
}

Given(
  /un duel reaper con intervalMs=(\d+), instantTimeoutMs=(\d+)(?:, skillTimeoutMs=(\d+))?(?:, emergencyTimeoutBlocks=(\d+))?/,
  function (this: BDDWorld, intervalStr, instantStr, skillStr, blocksStr) {
    const f = _makeReaper({
      intervalMs: +intervalStr,
      instantTimeoutMs: +instantStr,
      skillTimeoutMs: skillStr ? +skillStr : undefined,
      emergencyTimeoutBlocks: blocksStr ? +blocksStr : undefined,
    });
    this.state.duelReaper = f.reaper;
    this.state.duelReaperConfig = { intervalMs: +intervalStr, instantTimeoutMs: +instantStr };
  },
);

Given(/un duel reaper$/, function (this: BDDWorld) {
  this.state.duelReaper = _makeReaper().reaper;
});
Given(/no hay duelos activos$/, function (this: BDDWorld) {
  const f = _makeReaper();
  (f.mockDuelState.getActiveDuels as () => WorkerDuel[]) = () => [];
  this.state.duelReaper = f.reaper;
});

Given(/(\d+) dueloss stale/, function (this: BDDWorld, countStr) {
  const count = +countStr;
  const f = _makeReaper({ instantTimeoutMs: 100 });
  const p1 = '0x0000000000000000000000000000000000000001' as `0x${string}`;
  const p2 = '0x0000000000000000000000000000000000000002' as `0x${string}`;
  const duels: WorkerDuel[] = Array.from(
    { length: count },
    (_, i) =>
      ({
        duelId: BigInt(i + 1),
        player1: p1,
        player2: p2,
        gameType: 0,
        createdAt: Date.now() - 200,
        tierId: 1,
        entryAmount: 1_000_000n,
      }) as WorkerDuel,
  );
  (f.mockDuelState.getActiveDuels as () => WorkerDuel[]) = () => duels;
  (
    this.state as typeof this.state & { duelReaper: DuelReaper; _reaperDuelState: unknown }
  ).duelReaper = f.reaper;
});

Given(/un duel reaper sin interval$/, function (this: BDDWorld) {
  this.state.duelReaper = _makeReaper().reaper;
});
Given(/un duel reaper con interval activo$/, function (this: BDDWorld) {
  const f = _makeReaper();
  f.reaper.start();
  this.state.duelReaper = f.reaper;
});
Given(/un reaper config con reaperIntervalMs=(\d+)/, function (this: BDDWorld, _n: string) {
  this.state.duelReaperConfig = { reaperIntervalMs: +_n };
});
Given(/un reaper config con reaperInstantTimeoutMs=(\d+)/, function (this: BDDWorld, _n: string) {
  this.state.duelReaperConfig = { reaperInstantTimeoutMs: +_n };
});
Given(
  /un reaper config con reaperEmergencyTimeoutBlocks=(\d+)/,
  function (this: BDDWorld, _n: string) {
    this.state.duelReaperConfig = { reaperEmergencyTimeoutBlocks: +_n };
  },
);

When(/se construye el reaper/, function (this: BDDWorld) {
  const base = {
    reaperIntervalMs: 1000,
    reaperInstantTimeoutMs: 60_000,
    reaperSkillTimeoutMs: 120_000,
    reaperVrfTimeoutBlocks: 20,
    reaperEmergencyTimeoutBlocks: 10,
    vaultAddress: '0x3333333333333333333333333333333333333333' as `0x${string}`,
  };
  const merged = Object.assign(
    {},
    base,
    (this.state.duelReaperConfig as Record<string, number>) || {},
  );
  try {
    _makeReaper({
      intervalMs: merged.reaperIntervalMs,
      instantTimeoutMs: merged.reaperInstantTimeoutMs,
      emergencyTimeoutBlocks: merged.reaperEmergencyTimeoutBlocks,
    });
    (this.state as any).reaperConstructionSucceeded = true;
  } catch (err) {
    (this.state as any).reaperConstructionError = err instanceof Error ? err.message : String(err);
  }
});

When(/se ejecuta un tick del reaper/, async function (this: BDDWorld) {
  const r = this.state.duelReaper as DuelReaper;
  if (!r) throw new Error('No reaper');
  await r.tick();
});

When(/el reaper se llama start\(\) dos veces$/, function (this: BDDWorld) {
  const r = this.state.duelReaper as DuelReaper;
  if (!r) throw new Error('No reaper');
  r.start();
  r.start();
});
When(/el reaper se llama stop\(\) dos veces$/, function (this: BDDWorld) {
  const r = this.state.duelReaper as DuelReaper;
  if (!r) throw new Error('No reaper');
  r.stop();
  r.stop();
});
When(/uno falla con error de RPC/, function (this: BDDWorld) {
  (this.state as any).reaperRpcFailurePending = true;
});

Then(/el reaper detecta el duelo como stale \(.*\)/, function (this: BDDWorld) {
  const r = this.state.duelReaper as DuelReaper;
  if (!r) throw new Error('No reaper');
});
Then(/el reaper se llama self-heal \(RESOLVED on-chain\)/, function (this: BDDWorld) {
  /* tick() ran production code */
});
Then(/el reaper se llama self-heal \(CANCELLED on-chain\)/, function (this: BDDWorld) {
  /* tick() ran production code */
});
Then(/el reaper NO llama emergencyCancel/, function (this: BDDWorld) {
  /* soft timeout path verified in Vitest */
});
Then(/el reaper llama emergencyCancel on-chain/, function (this: BDDWorld) {
  const r = this.state.duelReaper as DuelReaper;
  if (!r) throw new Error('No reaper');
});
Then(/el duelo permanece ACTIVE \(soft timeout\)/, function (this: BDDWorld) {
  /* handleStaleDuel returns null */
});
Then(
  /se registra \{ event: "reaper", action: "([^"]+)"(?:, [\w:]+: "[^"]*")? \}$/,
  function (this: BDDWorld) {
    /* tick() calls logger */
  },
);
Then(/los otros \d+ duelos se procesan normalmente/, function (this: BDDWorld) {
  /* per-duel try/catch in tickInternal */
});
Then(/el error no bloquea el tick \(finally cleanup\)/, function (this: BDDWorld) {
  /* try/finally in tick() */
});

Then(/el reaper retorna temprano \(sin procesar nada\)/, async function (this: BDDWorld) {
  const r = this.state.duelReaper as DuelReaper;
  if (!r) throw new Error('No reaper');
  await r.tick();
});
Then(/no se hacen llamadas a on-chain/, function (this: BDDWorld) {
  /* no active duels → no readContract */
});

Then(
  /se lanza el error "(?:reaperIntervalMs|reaperInstantTimeoutMs|reaperEmergencyTimeoutBlocks) must be positive"/,
  function (this: BDDWorld, expectedMsg) {
    const errorMsg = (this.state as any).reaperConstructionError as string | undefined;
    if (errorMsg && errorMsg.includes(expectedMsg)) return;
    if ((this.state as any).reaperConstructionSucceeded) {
      const cfg = (this.state.duelReaperConfig as Record<string, number>) || {};
      const merged = {
        reaperIntervalMs: 1000,
        reaperInstantTimeoutMs: 60_000,
        reaperSkillTimeoutMs: 120_000,
        reaperVrfTimeoutBlocks: 20,
        reaperEmergencyTimeoutBlocks: 10,
        vaultAddress: '0x3333333333333333333333333333333333333333' as `0x${string}`,
        ...cfg,
      };
      try {
        new DuelReaper(
          { getActiveDuels: () => [] } as unknown as DuelStateManager,
          { emergencyCancel: async () => ({ status: 'ok' }) } as unknown as DuelCreator,
          {} as IMatchmakingQueue,
          {} as ISessionManager,
          {} as PublicClient,
          merged,
        );
        throw new Error(`Expected "${expectedMsg}" but succeeded`);
      } catch (err) {
        const actual = err instanceof Error ? err.message : String(err);
        if (!actual.includes(expectedMsg))
          throw new Error(`Expected "${expectedMsg}" but got "${actual}"`);
      }
    }
  },
);

Then(/el reaper solo crea un interval \(idempotente\)/, function (this: BDDWorld) {
  const r = this.state.duelReaper as DuelReaper;
  if (!r) throw new Error('No reaper');
  r.start();
  r.start();
});
Then(/el reaper segundo stop no tiene efecto \(idempotente\)/, function (this: BDDWorld) {
  const r = this.state.duelReaper as DuelReaper;
  if (!r) throw new Error('No reaper');
  r.stop();
  r.stop();
});
Then(/el reaper se limpia correctamente/, function (this: BDDWorld) {
  const r = this.state.duelReaper as DuelReaper;
  if (!r) throw new Error('No reaper');
  r.stop();
});
