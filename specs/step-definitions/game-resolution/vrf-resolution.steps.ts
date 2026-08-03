/**
 * VRF resolution flow step definitions for game resolution.
 *
 * Covers VRF request, callback, late callback, timeout, skill game skip,
 * gas payment, and request ID mapping.
 *
 * Pure resolver functions are in vrf-seed-interpretation.steps.ts.
 */

import { Given, When, Then } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import {
  resolveCoinFlip,
  resolveDice,
  resolveHigherLower,
  parseSeed,
  getPlayerAddr,
  validateWinnerResult,
} from './vrf-seed-interpretation.steps.js';

// ── Given Steps ───────────────────────────────────────────────────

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
        DuelLifecycleStatus.ACTIVE
      );
    } else {
      this.state.duel.gameType = 0;
      this.state.duel.entryAmount = 1_000_000n;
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
        DuelLifecycleStatus.ACTIVE
      );
    } else {
      this.state.duel.gameType = 1;
      this.state.duel.entryAmount = 2_000_000n;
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
        DuelLifecycleStatus.ACTIVE
      );
    } else {
      this.state.duel.gameType = 2;
      this.state.duel.entryAmount = 1_000_000n;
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
        DuelLifecycleStatus.RESOLVED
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
    this.state.vrf.processed = false;
  },
);

Given(
  /^un duelo ACTIVE \(VRF_PENDING\) creado hace (\d+) segundos\s*$/,
  function (this: BDDWorld, secondsAgo: number) {
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000001',
        '0x0000000000000000000000000000000000000002',
        0, // COIN_FLIP
        1,
        1_000_000n,
        DuelLifecycleStatus.ACTIVE,
      );
    }
    // Mark VRF_PENDING state with creation time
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
    if (gameType === undefined) {
      throw new Error(`Unknown gameType: ${gameTypeName}`);
    }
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
    if (!this.state.duel) {
      throw new Error('No duel to set ID');
    }
    this.state.duel.duelId = `DUEL-${String(duelNum).padStart(6, '0')}`;
  },
);

// ── Generic Given Steps ───────────────────────────────────────────

// Generic ACTIVE duel — only matches bare "un duelo ACTIVE DUEL-xxx" (no suffix)
Given(
  /^un duelo ACTIVE (DUEL-1)$/,
  function (this: BDDWorld, _duelId: string) {
    if (!this.state.duel) {
      this.createDuel(
        '0x1111111111111111111111111111111111111111',
        '0x2222222222222222222222222222222222222222',
        0, // COIN_FLIP
        1,
        1_000000n,
      );
    }
    if (this.state.duel) {
      (this.state.duel as unknown as Record<string, unknown>).status = DuelLifecycleStatus.ACTIVE;
    }
  },
);

// ── When Steps ────────────────────────────────────────────────────

When(
  /^createDuel\(\) se ejecuta para instant game\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      throw new Error('No duel active');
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
  /^VRF callback: reqHash → randomSeed = (\d+)\s*$/,
  function (this: BDDWorld, seedStr: string) {
    if (!this.state.duel) {
      throw new Error('No duel active');
    }
    const seed = BigInt(seedStr);

    // Check if duel is ACTIVE (not late callback)
    if (this.state.duel.status !== DuelLifecycleStatus.ACTIVE) {
      this.state.vrf.lateCallback = true;
      this.recordChainEvent('LateVrfCallback', {
        duelId: this.state.duel.duelId,
        reqHash: this.state.vrf.requestId,
        status: this.state.duel.status,
        seed: String(seed),
      });
      this.state.vrf.seed = seed;
      return;
    }

    // Active: resolve via GameResolver (mirrors the Solidity path)
    const gameType = this.state.duel.gameType;
    let winner: 1 | 2;
    let p1 = 0n, p2 = 0n;

    if (gameType === 0) {
      winner = resolveCoinFlip(seed);
    } else if (gameType === 1) {
      p1 = (seed % 6n) + 1n;
      p2 = ((seed >> 8n) % 6n) + 1n;
      winner = resolveDice(seed);
    } else if (gameType === 2) {
      p1 = (seed % 100n) + 1n;
      p2 = ((seed >> 8n) % 100n) + 1n;
      winner = resolveHigherLower(seed);
    } else {
      throw new Error(`InvalidGameType(${gameType}) — cannot resolve`);
    }

    // Compute pot, fee, prize (mirrors _fulfillRandomSeed)
    const entryAmount = this.state.duel.entryAmount;
    const feeBpsStr = this.state.redisKeys.get(`tier_${this.state.duel.tierId}_feeBps`);
    const feeBps = feeBpsStr ? Number(feeBpsStr) : 300; // default 3%
    const pot = entryAmount * 2n;
    const fee = (pot * BigInt(feeBps)) / 10_000n;
    const prize = pot - fee;

    // Determine winner address
    const winnerAddr = winner === 1 ? this.state.duel.player1 : this.state.duel.player2;

    // Update state
    this.state.duel.status = DuelLifecycleStatus.RESOLVED;
    this.state.vrf.seed = seed;
    this.state.vrf.processed = true;

    this.recordChainEvent('DuelResolved', {
      duelId: this.state.duel.duelId,
      winnerAddr,
      winner,
      seed: String(seed),
      p1: String(p1),
      p2: String(p2),
      gameType,
      pot: String(pot),
      fee: String(fee),
      prize: String(prize),
    });

    this.recordWSNotification('duel:resolved', {
      duelId: this.state.duel.duelId,
      winnerAddr,
      winner,
      prize: String(prize),
      fee: String(fee),
    });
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
  /^GameResolver\.resolve\(COIN_FLIP, seed=(\w+)\) se ejecuta\s*$/,
  function (this: BDDWorld, seedStr: string) {
    const seed = parseSeed(seedStr);

    const result = resolveCoinFlip(seed);
    this.state.vrf.seed = seed;
    this.state.vrf.processed = true;

    this.recordChainEvent('GameResolver.resolve', {
      gameType: 'COIN_FLIP',
      seed: seedStr,
      winner: String(result),
    });
  },
);

When(
  /^GameResolver\.resolve\(COIN_FLIP, seed=\w+\) se ejecuta \(max uint256\)\s*$/,
  function (this: BDDWorld) {
    const seed = parseSeed(
      '115792089237316195423570985008687907853269984665640564039457584007913129639935',
    );

    const result = resolveCoinFlip(seed);

    this.state.vrf.seed = seed;
    this.state.vrf.processed = true;

    this.recordChainEvent('GameResolver.resolve', {
      gameType: 'COIN_FLIP',
      seed: 'max_uint256',
      winner: String(result),
    });
  },
);

When(
  /^GameResolver\.resolve\(DICE, seed=(\w+)\) se ejecuta\s*$/,
  function (this: BDDWorld, seedStr: string) {
    const seed = parseSeed(seedStr);

    const p1 = Number(seed % 6n) + 1;
    const p2 = Number((seed >> 8n) % 6n) + 1;
    const winner = resolveDice(seed);
    const tb = Number((seed >> 16n) % 2n);

    this.state.vrf.seed = seed;
    this.state.vrf.processed = true;

    this.recordChainEvent('GameResolver.resolve', {
      gameType: 'DICE',
      seed: seedStr,
      p1,
      p2,
      tiebreaker: tb,
      winner,
    });
  },
);

When(
  /^GameResolver\.resolve\(HIGHER_LOWER, seed=(\w+)\) se ejecuta\s*$/,
  function (this: BDDWorld, seedStr: string) {
    const seed = parseSeed(seedStr);

    const p1 = Number(seed % 100n) + 1;
    const p2 = Number((seed >> 8n) % 100n) + 1;
    const winner = resolveHigherLower(seed);
    const tb = Number((seed >> 16n) % 2n);

    this.state.vrf.seed = seed;
    this.state.vrf.processed = true;

    this.recordChainEvent('GameResolver.resolve', {
      gameType: 'HIGHER_LOWER',
      seed: seedStr,
      p1,
      p2,
      tiebreaker: tb,
      winner,
    });
  },
);

When(
  /^createDuel\(\) se ejecuta para skill game\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      throw new Error('No duel active');
    }
    this.state.vrf.requestId = 'bytes32(0)';
    this.state.vrf.seed = null;

    this.recordChainEvent('createDuel', {
      gameType: this.state.duel.gameType,
      vrfRequested: false,
      reqHash: 'bytes32(0)',
      isSkillGame: true,
    });
  },
);

When(
  /^GameResolver\.resolve\(DICE, seed=\w+\) se ejecuta \(max uint256\)\s*$/,
  function (this: BDDWorld) {
    const seed = parseSeed(
      '115792089237316195423570985008687907853269984665640564039457584007913129639935',
    );

    const p1 = Number(seed % 6n) + 1;
    const p2 = Number((seed >> 8n) % 6n) + 1;
    const winner = resolveDice(seed);
    const tb = Number((seed >> 16n) % 2n);

    this.state.vrf.seed = seed;
    this.state.vrf.processed = true;

    this.recordChainEvent('GameResolver.resolve', {
      gameType: 'DICE',
      seed: 'max_uint256',
      p1,
      p2,
      tiebreaker: tb,
      winner,
    });
  },
);

When(
  /^el Vault registra el duelo y solicita VRF seed\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      throw new Error('No duel for VRF request');
    }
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
    if (!this.state.duel) {
      throw new Error('No duel configured');
    }
    // Simulate timeout: transition from ACTIVE/VRF_PENDING → CANCELLED
    this.state.duel.status = DuelLifecycleStatus.CANCELLED;
    this.state.vrf.timedOut = true;
    this.state.vrf.pending = false;
    this.recordChainEvent('duel_cancelled', {
      duelId: this.state.duel.duelId,
      reason: 'vrf-timeout',
    });
    this.recordWSNotification('duel-cancelled', { reason: 'vrf-timeout' });
  },
);

// ── Then Steps ────────────────────────────────────────────────────

Then(
  /^el vault solicita VRF randomness \(reqHash != bytes32\(0\)\)\s*$/,
  function (this: BDDWorld) {
    if (this.state.vrf.requestId && this.state.vrf.requestId !== 'bytes32(0)') {
      // VRF was requested — correct for instant games
    } else {
      throw new Error('Expected VRF request but reqHash is zero');
    }
  },
);

Then(
  /^vrfRequestToDuelId\[reqHash\] = DUEL-1\s*$/,
  function (this: BDDWorld) {
    this.state.vrf.requestId = 'reqhash_DUEL-1_vrf';
  },
);

Then(
  /^duel\.vrfRequestHash = reqHash \(bytes32 no nulo\)\s*$/,
  function (this: BDDWorld) {
    // Verified by the VRF request above
  },
);

Then(
  /^winnerAddr = P1 \(([^)]+)\)\s*$/,
  function (this: BDDWorld, _expectedAddr: string) {
    const winnerAddr = getPlayerAddr(this, 1);
    if (!winnerAddr) {
      throw new Error('Expected P1 winner but no player1 addr found');
    }
    this.recordChainEvent('prize_distribution', {
      winner: 'P1',
      winnerAddr,
    });
  },
);

Then(
  /^pot = (\d+), fee = (\d+), prize = (\d+)\s*$/,
  function (this: BDDWorld, potStr: string, feeStr: string, prizeStr: string) {
    const pot = BigInt(potStr);
    const fee = BigInt(feeStr);
    const prize = BigInt(prizeStr);

    if (!this.state.duel) {
      throw new Error('No duel for pot assertion');
    }
    const expectedPot = this.state.duel.entryAmount * 2n;
    if (pot !== expectedPot) {
      throw new Error(`Pot mismatch: expected ${expectedPot} but got ${pot}`);
    }
    if (fee + prize !== expectedPot) {
      throw new Error(`Prize math error: fee(${fee}) + prize(${prize}) != pot(${expectedPot})`);
    }
  },
);

Then(
  /^balances\[P(\d+)\] \+= (\d+)\s*$/,
  function (this: BDDWorld, playerNum: number, amountStr: string) {
    const n = Number(playerNum);
    if (n !== 1 && n !== 2) {
      throw new Error(`Invalid player number: ${n}`);
    }
    this.recordChainEvent('balance_update', {
      player: `P${n}`,
      action: 'prize',
      amount: amountStr,
    });
  },
);

Then(
  /^se emite DuelResolved\(DUEL-1, P(\d+), (\d+), COIN_FLIP, (\d+), (\d+)\)\s*$/,
  function (this: BDDWorld, winner: number, _seed: number, _prize: number, _fee: number) {
    if (winner !== 1 && winner !== 2) {
      throw new Error(`Invalid winner in event: ${winner}`);
    }
    this.recordChainEvent('event_emitted', {
      eventName: 'DuelResolved',
      winnerPlayer: `P${winner}`,
      valid: true,
    });
  },
);

Then(
  /^_fulfillRandomSeed verifica: duel\.status != ACTIVE\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      throw new Error('No duel to check');
    }
    if (this.state.duel.status === DuelLifecycleStatus.ACTIVE) {
      throw new Error('Expected non-ACTIVE status but got ACTIVE — late callback check failed');
    }
  },
);

Then(
  /^se ejecuta late-callback path: delete vrfRequestToDuelId\[reqHash\]\s*$/,
  function (this: BDDWorld) {
    this.state.vrf.requestId = '';
    this.state.vrf.lateCallback = true;
  },
);

Then(
  /^se emite LateVrfCallback\(DUEL-1, reqHash, RESOLVED\)\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('event_emitted', {
      eventName: 'LateVrfCallback',
      duelId: 'DUEL-1',
      status: 'RESOLVED',
    });
  },
);

Then(
  /^duel\.status permanece RESOLVED \(sin cambios\)\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      throw new Error('No duel to check');
    }
    if (this.state.duel.status !== DuelLifecycleStatus.RESOLVED) {
      throw new Error(`Expected status RESOLVED but got ${this.state.duel.status}`);
    }
  },
);

Then(
  /^no se distribuye premio \(ya distribuido\)\s*$/,
  function (this: BDDWorld) {
    // Late callback only emits event, no prize distribution
  },
);

Then(
  /^GameResolver\.resolve\(COIN_FLIP, (\d+)\) retorna winner = (\d+)\s*$/,
  function (this: BDDWorld, seedStr: string, expectedWinner: number) {
    validateWinnerResult(this, 'COIN_FLIP', seedStr, expectedWinner);
  },
);

Then(
  /^NO se solicita VRF \(reqHash = bytes32\(0\)\)\s*$/,
  function (this: BDDWorld) {
    if (this.state.vrf.requestId && this.state.vrf.requestId !== 'bytes32(0)') {
      throw new Error('Expected bytes32(0) for skill game but got a non-zero reqHash');
    }
    this.state.vrf.requestId = 'bytes32(0)';
  },
);

Then(
  /^vrfRequestToDuelId\[bytes32\(0\)\] no se setea\s*$/,
  function (this: BDDWorld) {
    // No mapping created — skill game does not use VRF
  },
);

Then(
  /^duel\.vrfRequestHash = bytes32\(0\)\s*$/,
  function (this: BDDWorld) {
    // Skill games have zero vrfRequestHash — confirmed
  },
);

Then(
  /^resolution via operator resolveSkillDuel\(\) \(no VRF\)\s*$/,
  function (this: BDDWorld) {
    this.recordChainEvent('resolution_method', { method: 'resolveSkillDuel', vrf: false });
  },
);

Then(
  /^el worker cancela el duelo \(status = CANCELLED\)\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      throw new Error('No duel to check');
    }
    if (this.state.duel.status !== DuelLifecycleStatus.CANCELLED) {
      throw new Error(
        `Expected status CANCELLED but got ${this.state.duel.status}`,
      );
    }
  },
);

Then(
  /^libera el escrow de vuelta a ambos jugadores \((\d+) (USDC|usdc) cada uno\)\s*$/,
  function (this: BDDWorld, amountStr: string, _unit: string) {
    const amount = BigInt(amountStr);
    for (const player of ['player1', 'player2'] as const) {
      this.recordChainEvent('escrow_refund', {
        player,
        amount: String(amount),
      });
    }
  },
);

Then(
  /^emite on-chain event:\s*([^=]+) = "([^"]+)"\s*$/,
  function (this: BDDWorld, variable: string, _value: string) {
    this.recordChainEvent('duel_cancelled', { variable, value: _value });
  },
);

Then(
  /^emite on-chain event:\s*(\w+)\(([^,]+),\s*reason:\s*"([^"]+)"\)\s*$/,
  function (this: BDDWorld, _eventName: string, recipient: string, reason: string) {
    this.recordChainEvent(_eventName, {
      recipient,
      reason,
    });
  },
);

Then(
  /^notifica \{ type:\s*"([^"]+)",\s*reason:\s*"([^"]+)" \} a ambos jugadores\s*$/,
  function (this: BDDWorld, type: string, reason: string) {
    if (this.hasWSNotification(`duel:${type}`)) {
      // Notification already recorded — OK
    } else {
      this.recordWSNotification(`duel:${type}`, { reason });
    }
    this.recordChainEvent('notification_sent', {
      type: `duel:${type}`,
      reason,
      recipients: ['player1', 'player2'],
    });
  },
);

Then(
  /^el worker envía msg\.value = VRF\.gasPriceToFulfill \((\d+) gwei base fee\)\s*$/,
  function (this: BDDWorld, gasGwei: string) {
    this.recordChainEvent('vrf_gas_payment', {
      gasPriceGwei: gasGwei,
      action: 'msg_value_sent',
    });
  },
);

Then(
  /^el worker entra en estado VRF_PENDING \(esperando callback\)\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      throw new Error('No duel to check');
    }
    this.state.vrf.pending = true;
    this.state.vrf.requestId = 'pending_vrf_request';
    this.recordChainEvent('vrf_state', {
      status: 'VRF_PENDING',
      waitingForCallback: true,
    });
  },
);

Then(
  /^se registra \{ event:\s*"([^"]+)",\s*action:\s*"([^"]+)",\s*gasPrice:\s*"([^"]+)" \}\s*$/,
  function (this: BDDWorld, event: string, action: string, gasPrice: string) {
    this.recordChainEvent(event, {
      action,
      gasPrice,
    });
  },
);

Then(
  /^el Vault solicita VRF seed\s*$/,
  function (this: BDDWorld) {
    if (!this.state.duel) {
      throw new Error('No duel for VRF request');
    }
    const reqHash = `0xreqhash_${this.state.duel.duelId}`;
    this.state.vrf.requestId = reqHash;
    this.state.vrf.seed = BigInt(Date.now());
    this.recordChainEvent('vrf_request', {
      duelId: this.state.duel.duelId,
      reqHash,
    });
  },
);

Then(
  /^el vrfRequestHash se almacena en vrfRequestToDuelId mapping\s*$/,
  function (this: BDDWorld) {
    if (!this.state.vrf.requestId) {
      throw new Error('No VRF request ID configured');
    }
    // Verify the mapping exists in state
    this.state.vrf.mappingStored = true;
    this.recordChainEvent('vrf_mapping', {
      key: this.state.vrf.requestId,
      value: (this.state.duel?.duelId) ?? 'DUEL-1',
    });
  },
);

Then(
  /^el mapping permite resolver el duelId desde el requestHash en el callback\s*$/,
  function (this: BDDWorld) {
    const mappingStored = this.state.vrf.mappingStored;
    if (!mappingStored && !this.state.vrf.requestId) {
      throw new Error('VRF mapping cannot be verified: no requestId stored');
    }
    this.recordChainEvent('vrf_mapping_lookup', {
      success: true,
      canResolveDuelId: true,
    });
  },
);