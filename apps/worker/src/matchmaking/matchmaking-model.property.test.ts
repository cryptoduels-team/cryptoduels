/**
 * Model-based property tests for MatchmakingQueue using fc.commands.
 *
 * The other property tests (matchmaking-invariants.property.test.ts) generate
 * sequences of operations and verify invariants AT THE END. Model-based
 * testing goes one level deeper: it defines an abstract reference model of
 * the queue's expected behavior and executes every command on BOTH the
 * reference model and the real implementation, asserting equivalence after
 * EACH command.
 *
 * Why this matters: the imperative property tests can pass even if a
 * transition is broken, as long as the final state happens to be correct.
 * Model-based testing catches transition-level bugs because each step is
 * compared independently.
 *
 * Reference: fast-check Model-Based Testing
 * https://fast-check.dev/docs/advanced/model-based-testing/
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MatchmakingQueue } from './queue.js';

// ─── Reference model ─────────────────────────────────────────────────

/**
 * Pure in-memory model of the matchmaking queue's externally observable
 * behavior. NO concurrency primitives, NO grace periods (which are time-
 * dependent and not deterministic without fake timers). Captures the core
 * state machine: queue membership, duel membership, partner pairing.
 */
class ModelQueue {
  // address -> queue identifier "tier:game"; absent means not in any queue
  readonly playerQueues = new Map<string, string>();
  // queue identifier -> ordered list of addresses (FIFO)
  readonly queues = new Map<string, string[]>();
  // address -> partner address (only while matched, before clearDuel)
  readonly partners = new Map<string, string>();

  addPlayer(
    addr: string,
    tier: number,
    game: number,
  ): { success: boolean; errorCode?: string } {
    if (this.playerQueues.has(addr)) {
      return { success: false, errorCode: 'ALREADY_IN_QUEUE' };
    }
    if (this.partners.has(addr)) {
      return { success: false, errorCode: 'ALREADY_IN_DUEL' };
    }
    const key = `${tier}:${game}`;
    if (!this.queues.has(key)) this.queues.set(key, []);
    // biome-ignore lint/style/noNonNullAssertion: created above
    this.queues.get(key)!.push(addr);
    this.playerQueues.set(addr, key);
    return { success: true };
  }

  removePlayer(addr: string): boolean {
    const key = this.playerQueues.get(addr);
    if (!key) return false;
    const queue = this.queues.get(key);
    if (queue) {
      const idx = queue.indexOf(addr);
      if (idx >= 0) queue.splice(idx, 1);
      if (queue.length === 0) this.queues.delete(key);
    }
    this.playerQueues.delete(addr);
    return true;
  }

  tryMatch(tier: number, game: number): { p1: string; p2: string } | null {
    const key = `${tier}:${game}`;
    const queue = this.queues.get(key);
    if (!queue || queue.length < 2) return null;
    // biome-ignore lint/style/noNonNullAssertion: length checked above
    const p1 = queue.shift()!;
    // biome-ignore lint/style/noNonNullAssertion: length checked above
    const p2 = queue.shift()!;
    this.playerQueues.delete(p1);
    this.playerQueues.delete(p2);
    this.partners.set(p1, p2);
    this.partners.set(p2, p1);
    if (queue.length === 0) this.queues.delete(key);
    return { p1, p2 };
  }

  clearDuel(addr: string): void {
    if (!this.partners.has(addr)) return;
    const partner = this.partners.get(addr);
    this.partners.delete(addr);
    if (partner) this.partners.delete(partner);
  }

  isInQueue(addr: string): boolean {
    return this.playerQueues.has(addr);
  }

  isInDuel(addr: string): boolean {
    return this.partners.has(addr);
  }

  queueDepth(tier: number, game: number): number {
    return this.queues.get(`${tier}:${game}`)?.length ?? 0;
  }
}

// ─── Commands ─────────────────────────────────────────────────────────

interface SystemPair {
  model: ModelQueue;
  real: MatchmakingQueue;
}

class AddPlayerCommand implements fc.AsyncCommand<ModelQueue, MatchmakingQueue, true> {
  constructor(
    readonly addr: `0x${string}`,
    readonly tier: number,
    readonly game: GameType,
  ) {}

  check = (_m: ModelQueue) => true;

  async run(model: ModelQueue, real: MatchmakingQueue): Promise<void> {
    const realResult = await real.addPlayer(this.addr, this.tier, this.game);
    const modelResult = model.addPlayer(this.addr.toLowerCase(), this.tier, this.game);
    expect(realResult.success).toBe(modelResult.success);
    if (!realResult.success && !modelResult.success) {
      expect(realResult.errorCode).toBe(modelResult.errorCode);
    }
  }

  toString = () => `addPlayer(${this.addr.slice(0, 6)}, ${this.tier}, ${this.game})`;
}

class RemovePlayerCommand
  implements fc.AsyncCommand<ModelQueue, MatchmakingQueue, true>
{
  constructor(readonly addr: `0x${string}`) {}

  check = (_m: ModelQueue) => true;

  async run(model: ModelQueue, real: MatchmakingQueue): Promise<void> {
    const realResult = await real.removePlayer(this.addr, false);
    const modelResult = model.removePlayer(this.addr.toLowerCase());
    expect(realResult).toBe(modelResult);
  }

  toString = () => `removePlayer(${this.addr.slice(0, 6)})`;
}

class TryMatchCommand implements fc.AsyncCommand<ModelQueue, MatchmakingQueue, true> {
  constructor(readonly tier: number, readonly game: GameType) {}

  check = (_m: ModelQueue) => true;

  async run(model: ModelQueue, real: MatchmakingQueue): Promise<void> {
    const realResult = await real.tryMatch(this.tier, this.game);
    const modelResult = model.tryMatch(this.tier, this.game);

    if (modelResult === null) {
      expect(realResult).toBeNull();
    } else {
      expect(realResult).not.toBeNull();
      // biome-ignore lint/style/noNonNullAssertion: verified above
      expect(realResult!.player1.toLowerCase()).toBe(modelResult.p1);
      // biome-ignore lint/style/noNonNullAssertion: verified above
      expect(realResult!.player2.toLowerCase()).toBe(modelResult.p2);
    }
  }

  toString = () => `tryMatch(${this.tier}, ${this.game})`;
}

class ClearDuelCommand implements fc.AsyncCommand<ModelQueue, MatchmakingQueue, true> {
  constructor(readonly addr: `0x${string}`) {}

  check = (_m: ModelQueue) => true;

  async run(model: ModelQueue, real: MatchmakingQueue): Promise<void> {
    await real.clearDuel(this.addr);
    model.clearDuel(this.addr.toLowerCase());
    // After clearDuel, both real and model agree on isInDuel for this addr
    expect(await real.isInDuel(this.addr)).toBe(model.isInDuel(this.addr.toLowerCase()));
  }

  toString = () => `clearDuel(${this.addr.slice(0, 6)})`;
}

class CheckObservablesCommand
  implements fc.AsyncCommand<ModelQueue, MatchmakingQueue, true>
{
  constructor(readonly addr: `0x${string}`) {}

  check = (_m: ModelQueue) => true;

  async run(model: ModelQueue, real: MatchmakingQueue): Promise<void> {
    expect(await real.isInQueue(this.addr)).toBe(model.isInQueue(this.addr.toLowerCase()));
    expect(await real.isInDuel(this.addr)).toBe(model.isInDuel(this.addr.toLowerCase()));
  }

  toString = () => `check(${this.addr.slice(0, 6)})`;
}

// ─── Arbitraries ──────────────────────────────────────────────────────

// Use a small fixed pool of addresses so Add/Remove/Match operations
// frequently target the same player — this exposes more transitions.
const ADDR_POOL: `0x${string}`[] = [
  '0x1111111111111111111111111111111111111111',
  '0x2222222222222222222222222222222222222222',
  '0x3333333333333333333333333333333333333333',
  '0x4444444444444444444444444444444444444444',
  '0x5555555555555555555555555555555555555555',
  '0x6666666666666666666666666666666666666666',
];

const arbAddr = fc.constantFrom(...ADDR_POOL);
const arbTier = fc.constantFrom(1, 2, 3);
const arbGame = fc.constantFrom(0, 1, 2) as fc.Arbitrary<GameType>;

const arbCommands: fc.Arbitrary<fc.AsyncCommand<ModelQueue, MatchmakingQueue, true>>[] = [
  fc
    .tuple(arbAddr, arbTier, arbGame)
    .map(([a, t, g]) => new AddPlayerCommand(a, t, g)),
  arbAddr.map((a) => new RemovePlayerCommand(a)),
  fc.tuple(arbTier, arbGame).map(([t, g]) => new TryMatchCommand(t, g)),
  arbAddr.map((a) => new ClearDuelCommand(a)),
  arbAddr.map((a) => new CheckObservablesCommand(a)),
];

// ─── Property test ────────────────────────────────────────────────────

describe('Model-based: MatchmakingQueue equivalent to abstract model after every command', () => {
  it('any random sequence of ops keeps real and model in lockstep', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.commands(arbCommands, { maxCommands: 50 }),
        async (cmds) => {
          const setup: () => SystemPair = () => ({
            model: new ModelQueue(),
            real: new MatchmakingQueue(),
          });
          await fc.asyncModelRun(setup, cmds);
        },
      ),
      { numRuns: 50 },
    );
  });
});
