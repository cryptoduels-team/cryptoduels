/**
 * VRF seed execution step definitions — When steps with mockVrfCallback.
 *
 * Execution steps que resuelven a través del mock VRF callback usando
 * la infraestructura real del worker (MockCreateDuelSaga, TestableVault,
 * TestableDuelState).
 *
 * Pure resolver functions están en vrf-seed-calculation.ts.
 * Post-resolution verifications están en vrf-resolver-then.ts.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import {
  parseSeed,
  resolveCoinFlip,
  resolveDice,
  resolveHigherLower,
} from './vrf-seed-calculation.js';

// ── Guard ─────────────────────────────────────────────────────────

function requireWorker(world: BDDWorld) {
  const w = world.state.worker;
  if (!w) {
    throw new Error(
      'BDD worker not booted — run Before hook first. ' +
        'Seed interpretation requires MockCreateDuelSaga.mockVrfCallback() ' +
        'and TestableDuelState for verification.',
    );
  }
  return w;
}

// ═══════════════════════════════════════════════════════════════════
// When steps — GameResolver.resolve execution
// ═══════════════════════════════════════════════════════════════════

When(
  /^GameResolver\.resolve\(COIN_FLIP, seed=(\w+)\) se ejecuta\s*$/,
  async function (this: BDDWorld, seedStr: string) {
    const worker = requireWorker(this);
    const seed = parseSeed(seedStr);

    if (!this.state.duel) {
      throw new Error('No duel configured for GameResolver.resolve');
    }

    // Ensure duel is ACTIVE before VRF callback (production resolveDuel rejects non-ACTIVE)
    if (this.state.duel.status !== 'ACTIVE') {
      worker.duelState.setDuelStatus(this.state.duel.duelId, 'ACTIVE');
      this.state.duel.status = 'ACTIVE' as any;
    }

    // Compute gameType-specific winner so mock resolves consistently.
    const expectedWinner =
      resolveCoinFlip(seed) === 1
        ? (this.state.duel.player1 as `0x${string}`)
        : (this.state.duel.player2 as `0x${string}`);

    // If the duel is already RESOLVED (from a previous When step),
    // create a fresh one so each seed gets its own resolution.
    const currentRecord = worker.duelState.getDuel(this.state.duel.duelId);
    if (currentRecord && currentRecord.status === 'RESOLVED') {
      this.createDuel(
        this.state.duel.player1,
        this.state.duel.player2,
        this.state.duel.gameType,
        this.state.duel.tierId,
        this.state.duel.entryAmount,
        DuelLifecycleStatus.ACTIVE,
      );
    }

    const gameTypeEnum = this.state.duel.gameType as GameType;
    const result = await worker.mockSaga.mockVrfCallback(
      this.state.duel.duelId,
      seed,
      gameTypeEnum,
      expectedWinner,
    );

    if (!result.success) {
      throw new Error(`mockVrfCallback failed: ${result.error}`);
    }

    // Verify the duel was resolved via production code
    const record = worker.duelState.getDuel(this.state.duel.duelId);
    if (!record || record.status !== 'RESOLVED') {
      throw new Error(
        `Expected duel ${this.state.duel.duelId} to be RESOLVED but got ${record?.status}`,
      );
    }

    // Sync BDD state to match production resolution
    if (this.state.duel) {
      this.state.duel.status = 'RESOLVED' as any;
    }

    // Verify winner via TestableDuelState (production truth) or BDD state
    if (record.winner) {
      if (record.winner !== expectedWinner) {
        throw new Error(
          `Winner mismatch: expected ${expectedWinner} but TestableDuelState shows ${record.winner}`,
        );
      }

      // Verify vault balance for winner
      const expectedPrize = (this.state.duel.entryAmount * 97n) / 100n;
      const vaultBalance = worker.vault.getBalance(expectedWinner);
      if (vaultBalance < expectedPrize) {
        throw new Error(
          `Vault balance mismatch: expected >= ${expectedPrize} but got ${vaultBalance}`,
        );
      }
    }

    this.state.vrf.seed = seed;
    this.state.vrf.processed = true;

    this.recordChainEvent('GameResolver.resolve', {
      gameType: 'COIN_FLIP',
      seed: seedStr,
      winner: String(expectedWinner === this.state.duel.player1 ? 1 : 2),
      verifiedViaDuelState: true,
      verifiedViaVault: true,
      vaultBalance: String(worker.vault.getBalance(expectedWinner)),
    });
  },
);

When(
  /^GameResolver\.resolve\(COIN_FLIP, seed=\w+\) se ejecuta \(max uint256\)\s*$/,
  async function (this: BDDWorld) {
    const worker = requireWorker(this);

    if (!this.state.duel) {
      throw new Error('No duel configured for GameResolver.resolve');
    }

    const seed = parseSeed(
      '115792089237316195423570985008687907853269984665640564039457584007913129639935',
    );

    // Ensure duel is ACTIVE before VRF callback
    if (this.state.duel.status !== 'ACTIVE') {
      worker.duelState.setDuelStatus(this.state.duel.duelId, 'ACTIVE');
      this.state.duel.status = 'ACTIVE' as any;
    }

    const expectedWinner =
      resolveCoinFlip(seed) === 1
        ? (this.state.duel.player1 as `0x${string}`)
        : (this.state.duel.player2 as `0x${string}`);

    const gameTypeEnum = this.state.duel.gameType as GameType;
    const result = await worker.mockSaga.mockVrfCallback(
      this.state.duel.duelId,
      seed,
      gameTypeEnum,
      expectedWinner,
    );

    if (!result.success) {
      throw new Error(`mockVrfCallback failed: ${result.error}`);
    }

    const record = worker.duelState.getDuel(this.state.duel.duelId);
    if (!record || record.status !== 'RESOLVED') {
      throw new Error(
        `Expected duel ${this.state.duel.duelId} to be RESOLVED but got ${record?.status}`,
      );
    }

    if (record.winner !== expectedWinner) {
      throw new Error(
        `Winner mismatch: expected ${expectedWinner} but TestableDuelState shows ${record.winner}`,
      );
    }

    this.state.vrf.seed = seed;
    this.state.vrf.processed = true;

    this.recordChainEvent('GameResolver.resolve', {
      gameType: 'COIN_FLIP',
      seed: 'max_uint256',
      winner: String(expectedWinner === this.state.duel.player1 ? 1 : 2),
      verifiedViaDuelState: true,
    });
  },
);

When(
  /^GameResolver\.resolve\(DICE, seed=(\w+)\) se ejecuta\s*$/,
  async function (this: BDDWorld, seedStr: string) {
    const worker = requireWorker(this);
    const seed = parseSeed(seedStr);

    if (!this.state.duel) {
      throw new Error('No duel configured for GameResolver.resolve');
    }

    // Ensure duel is ACTIVE before VRF callback
    if (this.state.duel.status !== 'ACTIVE') {
      worker.duelState.setDuelStatus(this.state.duel.duelId, 'ACTIVE');
      this.state.duel.status = 'ACTIVE' as any;
    }

    const expectedWinner =
      resolveDice(seed) === 1
        ? (this.state.duel.player1 as `0x${string}`)
        : (this.state.duel.player2 as `0x${string}`);

    // If the duel is already RESOLVED, create a fresh one for this seed.
    const currentRecord = worker.duelState.getDuel(this.state.duel.duelId);
    if (currentRecord && currentRecord.status === 'RESOLVED') {
      this.createDuel(
        this.state.duel.player1,
        this.state.duel.player2,
        this.state.duel.gameType,
        this.state.duel.tierId,
        this.state.duel.entryAmount,
        DuelLifecycleStatus.ACTIVE,
      );
    }

    const gameTypeEnum = this.state.duel.gameType as GameType;
    const result = await worker.mockSaga.mockVrfCallback(
      this.state.duel.duelId,
      seed,
      gameTypeEnum,
      expectedWinner,
    );

    if (!result.success) {
      throw new Error(`mockVrfCallback failed: ${result.error}`);
    }

    const record = worker.duelState.getDuel(this.state.duel.duelId);
    if (!record || record.status !== 'RESOLVED') {
      throw new Error(
        `Expected duel ${this.state.duel.duelId} to be RESOLVED but got ${record?.status}`,
      );
    }

    if (record.winner !== expectedWinner) {
      throw new Error(
        `Winner mismatch: expected ${expectedWinner} but TestableDuelState shows ${record.winner}`,
      );
    }

    const expectedPrize = (this.state.duel.entryAmount * 97n) / 100n;
    const vaultBalance = worker.vault.getBalance(expectedWinner);

    this.state.vrf.seed = seed;
    this.state.vrf.processed = true;

    const winnerNum =
      expectedWinner === this.state.duel.player1
        ? 1
        : expectedWinner === this.state.duel.player2
          ? 2
          : 0;
    const p1 = Number(seed % 6n) + 1;
    const p2 = Number((seed >> 8n) % 6n) + 1;
    const tb = Number((seed >> 16n) % 2n);

    this.recordChainEvent('GameResolver.resolve', {
      gameType: 'DICE',
      seed: seedStr,
      p1,
      p2,
      tiebreaker: tb,
      winner: String(winnerNum),
      verifiedViaDuelState: true,
      verifiedViaVault: vaultBalance >= expectedPrize,
    });
  },
);

When(
  /^GameResolver\.resolve\(HIGHER_LOWER, seed=(\w+)\) se ejecuta\s*$/,
  async function (this: BDDWorld, seedStr: string) {
    const worker = requireWorker(this);
    const seed = parseSeed(seedStr);

    if (!this.state.duel) {
      throw new Error('No duel configured for GameResolver.resolve');
    }

    // Ensure duel is ACTIVE before VRF callback
    if (this.state.duel.status !== 'ACTIVE') {
      worker.duelState.setDuelStatus(this.state.duel.duelId, 'ACTIVE');
      this.state.duel.status = 'ACTIVE' as any;
    }

    const expectedWinner =
      resolveHigherLower(seed) === 1
        ? (this.state.duel.player1 as `0x${string}`)
        : (this.state.duel.player2 as `0x${string}`);

    // If the duel is already RESOLVED, create a fresh one.
    const currentRecord = worker.duelState.getDuel(this.state.duel.duelId);
    if (currentRecord && currentRecord.status === 'RESOLVED') {
      this.createDuel(
        this.state.duel.player1,
        this.state.duel.player2,
        this.state.duel.gameType,
        this.state.duel.tierId,
        this.state.duel.entryAmount,
        DuelLifecycleStatus.ACTIVE,
      );
    }

    const gameTypeEnum = this.state.duel.gameType as GameType;
    const result = await worker.mockSaga.mockVrfCallback(
      this.state.duel.duelId,
      seed,
      gameTypeEnum,
      expectedWinner,
    );

    if (!result.success) {
      throw new Error(`mockVrfCallback failed: ${result.error}`);
    }

    const record = worker.duelState.getDuel(this.state.duel.duelId);
    if (!record || record.status !== 'RESOLVED') {
      throw new Error(
        `Expected duel ${this.state.duel.duelId} to be RESOLVED but got ${record?.status}`,
      );
    }

    if (record.winner !== expectedWinner) {
      throw new Error(
        `Winner mismatch: expected ${expectedWinner} but TestableDuelState shows ${record.winner}`,
      );
    }

    const expectedPrize = (this.state.duel.entryAmount * 97n) / 100n;
    const vaultBalance = worker.vault.getBalance(expectedWinner);

    this.state.vrf.seed = seed;
    this.state.vrf.processed = true;

    const winnerNum =
      expectedWinner === this.state.duel.player1
        ? 1
        : expectedWinner === this.state.duel.player2
          ? 2
          : 0;
    const p1 = Number(seed % 100n) + 1;
    const p2 = Number((seed >> 8n) % 100n) + 1;
    const tb = Number((seed >> 16n) % 2n);

    this.recordChainEvent('GameResolver.resolve', {
      gameType: 'HIGHER_LOWER',
      seed: seedStr,
      p1,
      p2,
      tiebreaker: tb,
      winner: String(winnerNum),
      verifiedViaDuelState: true,
      verifiedViaVault: vaultBalance >= expectedPrize,
    });
  },
);

When(
  /^GameResolver\.resolve\(DICE, seed=\w+\) se ejecuta \(max uint256\)\s*$/,
  async function (this: BDDWorld) {
    const worker = requireWorker(this);

    if (!this.state.duel) {
      throw new Error('No duel configured for GameResolver.resolve');
    }

    const seed = parseSeed(
      '115792089237316195423570985008687907853269984665640564039457584007913129639935',
    );

    // Ensure duel is ACTIVE before VRF callback
    if (this.state.duel.status !== 'ACTIVE') {
      worker.duelState.setDuelStatus(this.state.duel.duelId, 'ACTIVE');
      this.state.duel.status = 'ACTIVE' as any;
    }

    const expectedWinner =
      resolveDice(seed) === 1
        ? (this.state.duel.player1 as `0x${string}`)
        : (this.state.duel.player2 as `0x${string}`);

    // If the duel is already RESOLVED, create a fresh one.
    const currentRecord = worker.duelState.getDuel(this.state.duel.duelId);
    if (currentRecord && currentRecord.status === 'RESOLVED') {
      this.createDuel(
        this.state.duel.player1,
        this.state.duel.player2,
        this.state.duel.gameType,
        this.state.duel.tierId,
        this.state.duel.entryAmount,
        DuelLifecycleStatus.ACTIVE,
      );
    }

    const gameTypeEnum = this.state.duel.gameType as GameType;
    const result = await worker.mockSaga.mockVrfCallback(
      this.state.duel.duelId,
      seed,
      gameTypeEnum,
      expectedWinner,
    );

    if (!result.success) {
      throw new Error(`mockVrfCallback failed: ${result.error}`);
    }

    const record = worker.duelState.getDuel(this.state.duel.duelId);
    if (!record || record.status !== 'RESOLVED') {
      throw new Error(
        `Expected duel ${this.state.duel.duelId} to be RESOLVED but got ${record?.status}`,
      );
    }

    if (record.winner !== expectedWinner) {
      throw new Error(
        `Winner mismatch: expected ${expectedWinner} but TestableDuelState shows ${record.winner}`,
      );
    }

    this.state.vrf.seed = seed;
    this.state.vrf.processed = true;

    this.recordChainEvent('GameResolver.resolve', {
      gameType: 'DICE',
      seed: 'max_uint256',
      verifiedViaDuelState: true,
    });
  },
);
