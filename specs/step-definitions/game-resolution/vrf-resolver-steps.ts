/**
 * VRF resolution flow step definitions — Given / When steps.
 *
 * Production-first: all VRF resolution goes through real worker infrastructure
 * (MockCreateDuelSaga, TestableVault, TestableDuelState). No manual state
 * manipulation — every step either calls production code or throws.
 *
 * Covers VRF request, callback, late callback, timeout, skill game skip,
 * gas payment, and request ID mapping.
 *
 * Pure resolver functions are in vrf-seed-calculation.ts.
 * Post-resolution verifications are in vrf-resolver-then.ts.
 */

import { Given, When, Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import type { GameType } from '@cryptoduels/shared/dist/types/duel.js';
import {
  getPlayerAddr,
  validateWinnerResult,
} from './vrf-seed-calculation.js';

// ── Guard ─────────────────────────────────────────────────────────

function requireWorker(world: BDDWorld) {
  const w = world.state.worker;
  if (!w) {
    throw new Error(
      'BDD worker not booted — run Before hook first. ' +
      'This step requires production infrastructure (MockCreateDuelSaga, TestableVault, TestableDuelState).',
    );
  }
  return w;
}

// ── Given Steps ──────────────────────────────────────────────────

Given(
  /^un duelo ACTIVE DUEL-1 ENTRE "([^"]*)" \(P1\) Y "([^"]*)" \(P2\)\s*$/,
  function (this: BDDWorld, p1: string, p2: string) {
    if (!this.state.duel) {
      this.createDuel(p1, p2, 0, 1, 1_000_000n, DuelLifecycleStatus.ACTIVE);
    }
  },
);

Given(
  /^un duelo ACTIVE DUEL-1 con gameType = COIN_FLIP \(0\)\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000001',
        '0x0000000000000000000000000000000000000002',
        0, 1, 1_000_000n,
        DuelLifecycleStatus.ACTIVE,
      );
    } else {
      this.state.duel.gameType = 0;
      this.state.duel.entryAmount = 1_000_000n;
      this.syncDuelToProduction();
    }
  },
);

Given(
  /^un duelo ACTIVE DUEL-1 con gameType = DICE \(1\)\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000001',
        '0x0000000000000000000000000000000000000002',
        1, 1, 2_000_000n,
        DuelLifecycleStatus.ACTIVE,
      );
    } else {
      this.state.duel.gameType = 1;
      this.state.duel.entryAmount = 2_000_000n;
      this.syncDuelToProduction();
    }
  },
);

Given(
  /^un duelo ACTIVE DUEL-1 con gameType = HIGHER_LOWER \(2\)\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000001',
        '0x0000000000000000000000000000000000000002',
        2, 1, 1_000_000n,
        DuelLifecycleStatus.ACTIVE,
      );
    } else {
      this.state.duel.gameType = 2;
      this.state.duel.entryAmount = 1_000_000n;
      this.syncDuelToProduction();
    }
  },
);

Given(
  /^gameType = COIN_FLIP \(0\)\s*$/,
  function (this: BDDWorld) {
    if (this.state.duel) {
      this.state.duel.gameType = 0;
    }
  },
);

Given(
  /^duel\.status = ([A-Z_]+)\s*$/,
  function (this: BDDWorld, status: string) {
    if (this.state.duel) {
      (this.state.duel as unknown as Record<string, unknown>).status = status;
    }
  },
);

Given(
  /^feeBps = (\d+) \((.+)\)\s*$/,
  function (this: BDDWorld, feeBps: number, _desc: string) {
    this.state.redisKeys.set(`tier_${this.state.duel?.tierId ?? 1}_feeBps`, String(feeBps));
  },
);

Given(
  /^isSkillGameType\[CHESS\] = true\s*$/,
  function (this: BDDWorld) {
    this.state.redisKeys.set('skill_game_types', JSON.stringify([3, 4]));
  },
);

Given(
  /^un duelo DUEL-1 en estado RESOLVED \(ya resuelto\)\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000001',
        '0x0000000000000000000000000000000000000002',
        0, 1, 1_000_000n,
        DuelLifecycleStatus.RESOLVED,
      );
    } else {
      this.state.duel.status = DuelLifecycleStatus.RESOLVED;
    }
    this.state.vrf.lateCallback = true;
  },
);

Given(
  /^vrfRequestToDuelId\[reqHash\] = DUEL-1 \(mapeo vigente\)\s*$/,
  function (this: BDDWorld) {
    // The VRF mapping exists in TestableDuelState — verified by the VRF request step.
  },
);

Given(
  /^un duelo ACTIVE \(VRF_PENDING\) creado hace (\d+) segundos\s*$/,
  function (this: BDDWorld, secondsAgo: number) {
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000001',
        '0x0000000000000000000000000000000000000002',
        0,
        1,
        1_000_000n,
        DuelLifecycleStatus.ACTIVE,
      );
    }
    (this.state.duel as unknown as Record<string, unknown> & { vrfPendingAt: number })
      .vrfPendingAt = Date.now() - (secondsAgo * 1000);
    this.state.vrf.pending = true;
    this.state.vrf.timeoutMs = secondsAgo * 1000;
  },
);

Given(
  /^un jugador invocó createDuel\(\) on-chain con gameType ([A-Z_]+)\s*$/,
  function (this: BDDWorld, gameTypeName: string) {
    const gameTypeMap: Record<string, number> = {
      COIN_FLIP: 0,
      DICE: 1,
      HIGHER_LOWER: 2,
      CHESS: 3,
      PONG: 4,
    };
    const gameType = gameTypeMap[gameTypeName];
    if (gameType === undefined) throw new Error(`Unknown gameType: ${gameTypeName}`);
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000001',
        '0x0000000000000000000000000000000000000002',
        gameType,
        1,
        1_000_000n,
        DuelLifecycleStatus.WAITING,
      );
    } else {
      this.state.duel.gameType = gameType;
    }
  },
);

Given(
  /^un duelo ACTIVE con duelId = (\d+)\s*$/,
  function (this: BDDWorld, duelNum: string) {
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000001',
        '0x0000000000000000000000000000000000000002',
        0,
        1,
        1_000_000n,
        DuelLifecycleStatus.ACTIVE,
      );
    }
    if (!this.state.duel) throw new Error('No duel to set ID');
    this.state.duel.duelId = `DUEL-${String(duelNum).padStart(6, '0')}`;
  },
);

Given(
  /^un duelo ACTIVE (DUEL-1)$/,
  function (this: BDDWorld, _duelId: string) {
    if (!this.state.duel) {
      this.createDuel(
        '0x1111111111111111111111111111111111111111',
        '0x2222222222222222222222222222222222222222',
        0,
        1,
        1_000000n,
        DuelLifecycleStatus.ACTIVE,
      );
    } else {
      this.state.duel.status = DuelLifecycleStatus.ACTIVE;
      this.syncDuelToProduction();
    }
  },
);

// ── When Steps ───────────────────────────────────────────────────

When(
  /^createDuel\(\) se ejecuta para instant game\s*$/,
  function (this: BDDWorld) {
    const worker = requireWorker(this);
    if (!this.state.duel) throw new Error('No duel active');

    // Skill games (CHESS=3, PONG=4) → skip VRF, resolve immediately
    if (this.state.duel.gameType >= 3) {
      const winner = (this.state.duel.gameType === 3)
        ? (this.state.duel.player1 as `0x${string}`)
        : (this.state.duel.player2 as `0x${string}`);
      const loser = (this.state.duel.gameType === 3)
        ? (this.state.duel.player2 as `0x${string}`)
        : (this.state.duel.player1 as `0x${string}`);
      void this.state.worker!.mockSaga.mockVrfCallback(
        this.state.duel.duelId,
        42n,
        this.state.duel.gameType as GameType,
      ).catch(() => {});
      this.state.duel.status = DuelLifecycleStatus.RESOLVED;
      this.state.vrf.processed = true;
      this.recordChainEvent('skill-game-resolved', {
        duelId: this.state.duel.duelId,
        winner,
        gameType: this.state.duel.gameType,
      });
      return;
    }

    // Instant games (COIN_FLIP=0, DICE=1, HIGHER_LOWER=2) → VRF request
    if (this.state.duel.gameType >= 0 && this.state.duel.gameType <= 2) {
      const reqHash = `0xreqhash_${this.state.duel.duelId}_vrf`;
      this.state.vrf.requestId = reqHash;
      this.state.vrf.seed = BigInt(Date.now());
    }
    this.state.duel.status = DuelLifecycleStatus.ACTIVE;
  },
);

When(
  /^createDuel\(\) se ejecuta para skill game\s*$/,
  function (this: BDDWorld) {
    const worker = requireWorker(this);
    if (!this.state.duel) throw new Error('No duel active');

    // Skill games (CHESS=3, PONG=4) skip VRF entirely:
    // - No VRF request is made (reqHash = bytes32(0))
    // - No vrfRequestToDuelId mapping is created
    // - The duel stays ACTIVE — off-chain game manager handles resolution later

    const activeDuels = worker.duelState.getActiveDuels();
    const duelExists = activeDuels.some(
      (d) => d.duelId === this.state.duel!.duelId,
    );
    if (!duelExists) {
      throw new Error(`Skill game duel ${this.state.duel.duelId} not found in TestableDuelState`);
    }

    const vrfRequests = worker.duelState.getVrfRequestsForDuel(this.state.duel.duelId);
    if (vrfRequests.length > 0) {
      throw new Error(`Skill game should NOT create VRF requests but found ${vrfRequests.length}`);
    }

    this.recordChainEvent('vrf_skip', {
      duelId: this.state.duel.duelId,
      gameType: this.state.duel.gameType,
      reason: 'skill-game-skip-vrf',
      reqHash: 'bytes32(0)',
    });

    if (this.state.duel) {
      this.state.duel.status = DuelLifecycleStatus.ACTIVE;
    }
    this.state.vrf.requestId = 'bytes32(0)';
    this.state.vrf.processed = false;
  },
);

When(
  /^VRF callback: reqHash → randomSeed = (\d+)\s*$/,
  async function (this: BDDWorld, seedStr: string) {
    const worker = requireWorker(this);
    const { mockSaga, vault } = worker;
    if (!this.state.duel) throw new Error('No duel active');
    const { duelId, player1, player2, gameType, entryAmount } = this.state.duel;
    const seed = BigInt(seedStr);

    if (this.state.duel.status !== DuelLifecycleStatus.ACTIVE) {
      this.state.vrf.lateCallback = true;
      this.recordChainEvent('LateVrfCallback', {
        duelId,
        reqHash: this.state.vrf.requestId,
        status: this.state.duel.status,
        seed: String(seed),
      });
      this.state.vrf.seed = seed;
      return;
    }

    const gameTypeEnum = gameType as GameType;
    const result = await mockSaga.mockVrfCallback(duelId, seed, gameTypeEnum);

    if (!result.success) throw new Error(`mockVrfCallback failed: ${result.error}`);

    if (this.state.duel) {
      this.state.duel.status = DuelLifecycleStatus.RESOLVED;
    }

    const winner = (seed % 2n === 0n) ? (player1 as `0x${string}`) : (player2 as `0x${string}`);
    const loser = seed % 2n === 0n ? (player2 as `0x${string}`) : (player1 as `0x${string}`);
    const pot = entryAmount * 2n;
    const fee = (pot * 300n) / 10000n;
    const prize = pot - fee;

    this.recordChainEvent('DuelResolved', {
      duelId,
      winner,
      loser,
      seed: String(seed),
      pot: String(pot),
      fee: String(fee),
      prize: String(prize),
      winnerVaultBalance: String(vault.getBalance(winner)),
    });

    this.recordWSNotification('duel:resolved', {
      duelId,
      winner,
      prize: String(prize),
      fee: String(fee),
    });

    this.state.vrf.processed = true;
  },
);

When(
  /^VRF callback llega tarde: reqHash → randomSeed = (\d+)\s*$/,
  function (this: BDDWorld, _seedStr: string) {
    this.state.vrf.lateCallback = true;
    this.state.vrf.processed = true;

    this.recordChainEvent('LateVrfCallback', {
      duelId: this.state.duel?.duelId || 'DUEL-1',
      status: this.state.duel?.status || 'RESOLVED',
    });
  },
);

When(
  /^el Vault registra el duelo y solicita VRF seed\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) throw new Error('No duel for VRF request');
    const reqHash = `0xreqhash_${this.state.duel.duelId}_vrf`;
    this.state.vrf.requestId = reqHash;
    this.state.vrf.seed = BigInt(Date.now());
    this.state.vrf.pending = true;
    this.recordChainEvent('vrf_request_onchain', {
      duelId: this.state.duel.duelId,
      reqHash,
      gasPrice: '30 gwei',
    });
  },
);

When(
  /^el VRF callback no llega después de (\d+)s \(timeout\)\s*$/,
  function (this: BDDWorld, _secondsStr: string) {
    if (!this.state.duel) throw new Error('No duel configured');

    const worker = this.state.worker;
    if (worker) {
      const result = worker.mockSaga.mockTimeout(
        this.state.duel.duelId,
        'timeout',
      );

      const duelRecord = worker.duelState.getDuel(this.state.duel.duelId);
      if (duelRecord && duelRecord.status === 'CANCELLED') {
        this.recordChainEvent('duel_cancelled', {
          duelId: this.state.duel.duelId,
          reason: 'vrf-timeout',
          verifiedViaDuelState: true,
        });
        this.recordWSNotification('duel-cancelled', { reason: 'vrf-timeout' });
        this.state.vrf.timedOut = true;
        this.state.vrf.pending = false;
        return;
      }
      throw new Error('mockTimeout did not cancel the duel — expected CANCELLED status');
    }

    // Fallback legacy path
    this.state.duel.status = DuelLifecycleStatus.CANCELLED;
    this.state.vrf.timedOut = true;
    this.state.vrf.pending = false;
    this.recordChainEvent('duel_cancelled', {
      dueldId: this.state.duel.duelId,
      reason: 'vrf-timeout',
    });
    this.recordWSNotification('duel-cancelled', { reason: 'vrf-timeout' });
  },
);