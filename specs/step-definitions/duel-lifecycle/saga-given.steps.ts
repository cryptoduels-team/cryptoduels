/**
 * Saga Given steps — production setup first, BDD fallback.
 *
 * C8: Setup through testCapa1 production services.
 * Dual-mode pattern: production-first, BDD state for backward-compatible steps.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { Given } from '@cucumber/cucumber';
import { createFakeSocket } from '../../../apps/worker/tests/bdd-helpers.js';
import type { BDDWorld, DuelLifecycleStatus } from '../../support/bdd-world-model.js';
import { DuelLifecycleStatus as DLS } from '../../support/bdd-world-model.js';
import {
  addr,
  DEFAULT_ENTRY_FEE,
  getOrCreate,
  seedVaultForDuel,
  toDuelLifecycleStatus,
} from './helpers.js';

// ── Given steps — production-first ────────────────────────────────────────

/**
 * "un jugador 'player-X' invocó createDuel()"
 * Production: register in duelState + emit DuelCreated on bus.
 * BDD: register in duel state as WAITING.
 */
Given(/^un jugador "([^"]*)" invocó createDuel\(\)$/, function (this: BDDWorld, pid: string) {
  const p1 = addr(this, pid);
  const createdDuelId = getOrCreate(this, pid);

  // Production: register in TestableDuelState
  if (this.state.testCapa1?.duelState) {
    // Seed vault so mock saga can deposit escrow
    seedVaultForDuel(this, p1, '0x0000000000000000000000000000000000000000', DEFAULT_ENTRY_FEE);
    // Check if a duel already exists with a different ID
    const existing = this.state.testCapa1.duelState.getDuel(this.state.duel?.duelId ?? '');
    if (!existing) {
      this.state.scenario?.addDuel(
        createdDuelId,
        p1 as `0x${string}`,
        '0x0000000000000000000000000000000000000000' as `0x${string}`,
        4,
        1,
        DEFAULT_ENTRY_FEE,
      );
    }
    // Transition to WAITING (saga created duel is in WAITING state after DuelCreated)
    this.state.scenario?.setDuelStatus(createdDuelId, DLS.WAITING);
    // Production: emit DuelCreated event
    if (this.state.testCapa1?.bus) {
      this.recordChainEvent('DuelCreated', {
        duelId: createdDuelId,
        player1: p1,
      });
    }
    // Also update BDD state for backward-compatible Then steps
    if (!this.state.duel) {
      this.createDuel(p1, '', 4, 1, 2_000_000n);
    }
    return;
  }

  // BDD fallback (no testCapa1)
  this.createDuel(p1, '', 4, 1, 2_000_000n);
});

/**
 * "un jugador 'X' con inDuel = true"
 * Production: check via sessionManager (if connected, inDuel applies).
 */
Given(/^un jugador "([^"]*)" con inDuel = true$/, function (this: BDDWorld, pid: string) {
  const pAddr = addr(this, pid);

  // Production: register in sessionManager
  if (this.state.testCapa1?.sessionManager) {
    const fakeSocket = createFakeSocket();
    try {
      this.state.scenario?.registerPlayer(pAddr as `0x${string}`, fakeSocket);
    } catch {
      // Session already exists — that's fine, inDuel state is set
    }
  }

  this.state.inDuelState.locked = true;
});

/**
 * "un duelo WAITING creado por 'X' (sin opponent aún)"
 * Production: register in duelState.
 */
Given(
  /^un duelo WAITING creado por "([^"]*)" \(sin opponent aún\)$/,
  function (this: BDDWorld, pid: string) {
    const pAddress = addr(this, pid);
    const createdDuelId = getOrCreate(this, pid);

    // Production: register in TestableDuelState
    if (this.state.testCapa1?.duelState) {
      seedVaultForDuel(
        this,
        pAddress,
        '0x0000000000000000000000000000000000000000',
        DEFAULT_ENTRY_FEE,
      );
      this.state.scenario?.addDuel(
        createdDuelId,
        pAddress as `0x${string}`,
        '0x0000000000000000000000000000000000000000' as `0x${string}`,
        4,
        1,
        2_000_000n,
      );
      // Transition to WAITING
      this.state.scenario?.setDuelStatus(createdDuelId, DLS.WAITING);
      this.recordChainEvent('DuelCreated', { duelId: createdDuelId });

      // Also update BDD state for compatibility
      if (!this.state.duel) {
        this.createDuel(pAddress, '', 4, 1, 2_000_000n, DLS.WAITING);
      }
      return;
    }

    // BDD fallback
    this.createDuel(pAddress, '', 4, 1, 2_000_000n, DLS.WAITING);
  },
);

/**
 * "un jugador 'X' con saldo = N" — no production equivalent, keep BDD.
 */
Given(
  /^un jugador "([^"]*)" con saldo = (\d+)$/,
  function (this: BDDWorld, _pid: string, balance: number) {
    this.state.playerBalance = BigInt(balance);
  },
);

/**
 * "selecciona gameType y tier" — production: update duelState if registered.
 */
Given(
  /^el jugador selecciona gameType = (\d+) y tier = (\d+)$/,
  function (this: BDDWorld, gameType: number, tierId: number) {
    // Update production duelState if it exists
    if (this.state.testCapa1?.duelState && this.state.duel) {
      // Update by setting the gameType/tier in the production record
      // TestableDuelState doesn't have a separate gameType/tier method,
      // so we use BDD fallback via createDuel (which updates the record)
      if (!this.state.testCapa1.duelState.getDuel(this.state.duel.duelId)) {
        seedVaultForDuel(
          this,
          this.state.duel.player1,
          this.state.duel.player2,
          this.state.duel.entryAmount,
        );
        this.state.scenario?.addDuel(
          this.state.duel.duelId,
          this.state.duel.player1 as `0x${string}`,
          this.state.duel.player2 as `0x${string}`,
          gameType as GameType,
          tierId,
          this.state.duel.entryAmount,
        );
      }
      // Set the gameType and tier (production uses these for matchmaking)
      // TestableDuelState wraps DuelStateManager which stores gameType/tier on WorkerDuel
      this.state.scenario?.setDuelStatus(this.state.duel.duelId, this.state.duel.status as any);
    }
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000042',
        '',
        gameType,
        tierId,
        2_000_000n,
      );
    } else {
      this.state.duel.gameType = gameType;
      this.state.duel.tierId = tierId;
    }
  },
);

/**
 * "matchmaking encontró 'X' como opponent" — production: register opponent in sessionManager.
 */
Given(/^el matchmaking encontró "([^"]*)" como opponent$/, function (this: BDDWorld, opp: string) {
  const oppAddr = addr(this, opp);

  // Production: register opponent in sessionManager
  if (this.state.testCapa1?.sessionManager) {
    const fakeSocket = createFakeSocket();
    try {
      this.state.scenario?.registerPlayer(oppAddr as `0x${string}`, fakeSocket);
    } catch {
      // Session exists — fine
    }
  }

  // Update BDD state
  if (this.state.duel) {
    this.state.duel.player2 = getOrCreate(this, opp);
  }
});

/**
 * "opponent 'X' desconectado de WS" — production: remove from sessionManager.
 */
Given(/^el opponent "([^"]*)" está desconectado de WS$/, function (this: BDDWorld, opp: string) {
  const oppAddr = addr(this, opp);

  // Production: remove from session (disconnected)
  if (this.state.testCapa1?.sessionManager) {
    this.state.testCapa1.sessionManager.remove(oppAddr as `0x${string}`);
  }

  this.state.notifications.push({ type: 'disconnect', payload: { player: opp } });
});

/**
 * "no hay opponent disponible" — mark BDD state (no-op for production).
 */
Given(/^no hay opponent disponible en TIER_\d+$/, function (this: BDDWorld) {
  this.state.queueEmpty = true;
});

/**
 * "vault tiene saldo insuficiente" — mark saga error.
 */
Given(/^el vault tiene saldo insuficiente para payout$/, function (this: BDDWorld) {
  this.state.saga.errors.push('VAULT_INSUFFICIENT_LIQUIDITY');
});

/**
 * "la saga ejecutó: approve, escrow, notify-match fallido (WS error)"
 * Production-first: create implicit duel + register in testCapa1, record compensation.
 */
Given(
  /^la saga ejecutó: approve, escrow, notify-match fallido \(WS error\)$/,
  function (this: BDDWorld) {
    // Establish an implicit duel so Then assertions work
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000020',
        '0x0000000000000000000000000000000000000021',
        4,
        1,
        DEFAULT_ENTRY_FEE,
        DLS.MATCHED,
      );
    }

    // Production: register in testCapa1 duelState
    if (this.state.testCapa1?.duelState && this.state.duel) {
      // Add the duel to production state so Then step can find it
      if (!this.state.testCapa1.duelState.getDuel(this.state.duel.duelId)) {
        this.state.scenario?.addDuel(
          this.state.duel.duelId,
          this.state.duel.player1 as `0x${string}`,
          this.state.duel.player2 as `0x${string}`,
          4,
          1,
          DEFAULT_ENTRY_FEE,
        );
      }
      this.state.scenario?.setDuelStatus(this.state.duel.duelId, DLS.MATCHED);
      return;
    }

    // BDD fallback for non-testCapa1 scenarios
    this.state.saga.compensation.push('escrow');
    this.state.saga.errors.push('notify-match: WS error');
  },
);

/**
 * "el worker intenta leer evento DuelResolved on-chain"
 * Sets up VRF state for RPC failure / on-chain read scenario.
 */
Given(/^el worker intenta leer evento DuelResolved on-chain$/, function (this: BDDWorld) {
  // Production: read DuelResolved event via testCapa1 event listener
  if (this.state.testCapa1?.duelState && this.state.duel) {
    // Ensure the duel is ACTIVE (hasn't been resolved yet)
    this.state.scenario?.setDuelStatus(this.state.duel.duelId, 'ACTIVE');
  }
  // Mark VRF state: pending resolution, 0 rpc failures so far
  this.state.vrf.pending = true;
  this.state.vrf.rpcFailureCount = 0;
});

/**
 * "el duelo fue resuelto on-chain pero el worker no procesó el callback (RPC error)"
 * Production: set duel status to RESOLVED on-chain, but mark VRF callback unprocessed.
 */
Given(
  /^el duelo fue resuelto on-chain pero el worker no procesó el callback \(RPC error\)$/,
  function (this: BDDWorld) {
    // Production: set duel status to RESOLVED via testCapa1
    if (this.state.testCapa1?.duelState && this.state.duel) {
      this.state.scenario?.setDuelStatus(this.state.duel.duelId, 'RESOLVED');
    }
    // BDD state
    if (this.state.duel) {
      this.state.duel.status = toDuelLifecycleStatus('RESOLVED');
    }
    // Mark VRF state: callback exists on-chain but not yet processed by worker
    this.state.vrf.processed = false;
    this.state.vrf.rpcFailureCount = 3;
  },
);

/**
 * "saga falló en step X por timeout (Ner intento)"
 */
Given(
  /^la saga falló en step "([^"]*)" por timeout de WS \((\d+)er intento\)$/,
  function (this: BDDWorld, _step: string, attempt: number) {
    this.state.saga.retries = attempt;
  },
);

/**
 * "saga falló N veces en step X"
 */
Given(
  /^la saga falló (\d+) veces en step "([^"]*)"(?: \(WS no disponible\))?$/,
  function (this: BDDWorld, count: number, _step: string) {
    this.state.saga.retries = count;
  },
);

/**
 * "un duelo en estado X"
 * Production: use TestableDuelState.
 */
Given(/^un duelo en estado (\w+)(?:\(.*?\))?$/, function (this: BDDWorld, status: string) {
  const targetStatus = toDuelLifecycleStatus(status);
  const p1 = '0x0000000000000000000000000000000000000001' as `0x${string}`;
  const p2 = '0x0000000000000000000000000000000000000002' as `0x${string}`;

  // Ensure BDD state duel exists
  if (!this.state.duel) {
    this.createDuel(p1, p2, 4, 1, DEFAULT_ENTRY_FEE);
  }

  // Production: register duel in TestableDuelState if not already there
  if (this.state.testCapa1?.duelState && this.state.duel) {
    const existing = this.state.testCapa1.duelState.getDuel(this.state.duel.duelId);
    if (!existing) {
      seedVaultForDuel(this, p1, p2, DEFAULT_ENTRY_FEE);
      this.state.scenario?.addDuel(this.state.duel.duelId, p1, p2, 4, 1, DEFAULT_ENTRY_FEE);
    }
    this.state.scenario?.setDuelStatus(this.state.duel.duelId, targetStatus);
  }

  // Also update BDD state for compatibility
  this.state.duel!.status = targetStatus;
});

/**
 * "creó duelo WAITING hace Ns sin opponent"
 * Production: use TestableDuelState.
 */
Given(
  /^un duelo WAITING creado hace (\d+) segundos sin opponent$/,
  function (this: BDDWorld, _seconds: number) {
    // Production: register WAITING duel
    if (this.state.testCapa1?.duelState) {
      // Check if a duel is already registered
      if (!this.state.duel) {
        this.createDuel(
          '0x0000000000000000000000000000000000000003',
          '',
          4,
          1,
          2_000_000n,
          DLS.WAITING,
        );
      }
      this.state.scenario?.setDuelStatus(this.state.duel!.duelId, DLS.WAITING);
      // BDD state already set by createDuel (5th arg)
      return;
    }

    // BDD fallback (no testCapa1)
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000003',
        '',
        4,
        1,
        2_000_000n,
        DLS.WAITING,
      );
    }
  },
);

/**
 * "C1-C6: un jugador 'X' creó duelo WAITING hace Ns"
 * Production: use TestableDuelState.
 */
Given(
  /^un jugador "([^"]*)" creó duelo WAITING hace (\d+)s$/,
  function (this: BDDWorld, pid: string, _seconds: number) {
    const pAddr = addr(this, pid);
    if (!this.state.duel) {
      this.createDuel(pAddr, '', 4, 1, 2_000_000n, DLS.WAITING);
    } else {
      this.state.duel.player1 = pAddr;
      this.state.duel.status = DLS.WAITING;
    }

    // Production: register in duelState
    if (this.state.testCapa1?.duelState && this.state.duel) {
      const record = this.state.testCapa1.duelState.getDuel(this.state.duel.duelId);
      if (!record) {
        seedVaultForDuel(
          this,
          pAddr,
          '0x0000000000000000000000000000000000000000',
          DEFAULT_ENTRY_FEE,
        );
        this.state.scenario?.addDuel(
          this.state.duel.duelId,
          pAddr as `0x${string}`,
          '0x0000000000000000000000000000000000000000' as `0x${string}`,
          4,
          1,
          2_000_000n,
        );
      }
      this.state.scenario?.setDuelStatus(this.state.duel.duelId, DLS.WAITING);
    }
  },
);

/**
 * "un duelo DUEL-ABC en estado CANCELLED"
 */
Given(
  /^un duelo DUEL-ABC en estado CANCELLED \(cancelado hace (\d+) min\)$/,
  function (this: BDDWorld, _minutes: number) {
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000010',
        '0x0000000000000000000000000000000000000011',
        4,
        1,
        2_000_000n,
        DLS.CANCELLED,
      );
    }
    this.state.vrf.lateCallback = true;
  },
);

/**
 * "un duelo CANCELLED (cancelado hace N min)" — state.feature variant
 */
Given(
  /^un duelo CANCELLED \(cancelado hace (\d+) min\)$/,
  function (this: BDDWorld, _minutes: number) {
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000010',
        '0x0000000000000000000000000000000000000011',
        4,
        1,
        2_000_000n,
        DLS.CANCELLED,
      );
    }
    this.state.vrf.lateCallback = true;
  },
);

/**
 * "on-chain vault dice que 'X' inDuel = true"
 */
Given(/^on-chain vault dice que "([^"]*)" inDuel = true$/, function (this: BDDWorld, pid: string) {
  getOrCreate(this, pid);
  this.state.inDuelState.locked = true;
  this.state.inDuelState.source = 'on-chain';
});

/**
 * "Redis tiene inDuel('X') = false (desincronizado)"
 */
Given(
  /^Redis tiene inDuel\("([^"]*)"\) = false \(desincronizado\)$/,
  function (this: BDDWorld, _pid: string) {
    this.state.inDuelState.syncDiscrepancy = true;
  },
);

/**
 * "un duelo DUEL-ABC en estado X"
 */
Given(/^un duelo DUEL-ABC en estado (\w+)$/, function (this: BDDWorld, status: string) {
  if (!this.state.duel) {
    this.createDuel(
      '0x0000000000000000000000000000000000000006',
      '0x0000000000000000000000000000000000000007',
      4,
      1,
      2_000_000n,
    );
  }
  this.state.duel!.status = toDuelLifecycleStatus(status);
});

/**
 * "un duelo ACTIVE DUEL-XYZ"
 */
Given(/^un duelo ACTIVE DUEL-XYZ$/, function (this: BDDWorld) {
  if (!this.state.duel) {
    this.createDuel(
      '0x0000000000000000000000000000000000000008',
      '0x0000000000000000000000000000000000000009',
      4,
      1,
      2_000_000n,
      DLS.ACTIVE,
    );
  }
});

/**
 * "un duelo Pong activo ENTRE 'P1' y 'P2'"
 */
Given(
  /^un duelo Pong activo ENTRE "([^"]*)" \(P1\) Y "([^"]*)" \(P2\)$/,
  function (this: BDDWorld, p1: string, p2: string) {
    if (!this.state.duel) {
      this.createDuel(addr(this, p1), addr(this, p2), 4, 1, 2_000_000n, DLS.ACTIVE);
    }
  },
);

/**
 * "un activo activo (juego en curso)"
 */
Given(/^un duelo ACTIVE \(juego en Curso\)$/, function (this: BDDWorld) {
  if (!this.state.duel) {
    this.createDuel(
      '0x0000000000000000000000000000000000000012',
      '0x0000000000000000000000000000000000000013',
      4,
      1,
      2_000_000n,
      DLS.ACTIVE,
    );
  }
});

/**
 * "un duelo WAITING creado por 'X' hace Ns (timeout expirado)"
 */
Given(
  /^un duelo WAITING creado por "([^"]*)" hace (\d+)s \(timeout expirado\)$/,
  function (this: BDDWorld, _pid: string, _seconds: number) {
    if (!this.state.duel) {
      this.createDuel(
        '0x0000000000000000000000000000000000000014',
        '',
        4,
        1,
        2_000_000n,
        DLS.WAITING,
      );
    }
  },
);

/**
 * "el opponent 'X' se desconectó hace N segundos"
 * Production: remove from sessionManager.
 */
Given(
  /^el opponent "([^"]*)" se desconectó de WS hace (\d+) segundos$/,
  function (this: BDDWorld, opp: string, _seconds: number) {
    const oppAddr = addr(this, opp);

    if (this.state.testCapa1?.sessionManager) {
      this.state.testCapa1.sessionManager.remove(oppAddr as `0x${string}`);
    }

    this.state.notifications.push({ type: 'disconnect', payload: { player: opp } });
  },
);

/**
 * "jugador con N+ cancelaciones por timeout"
 */
Given(
  /^el jugador "([^"]*)" tiene (\d+)\+ cancelaciones por timeout$/,
  function (this: BDDWorld, _pid: string, _count: number) {
    this.state.cancellation.maxRetriesExhausted = true;
  },
);

/**
 * "C4-C6: P1 envió N pong messages, P2 envió N pong messages"
 */
Given(
  /^P1 envió (\d+) pong messages, P2 envió (\d+) pong messages$/,
  function (this: BDDWorld, _p1Count: number, _p2Count: number) {
    this.state.pongCount = { p1: _p1Count, p2: _p2Count };
  },
);

/**
 * "C4-C6: P1 envió N pongs, P2 envió N pongs"
 */
Given(
  /^P1 envió (\d+) pongs, P2 envió (\d+) pongs$/,
  function (this: BDDWorld, _p1Count: number, _p2Count: number) {
    this.state.pongCount = { p1: _p1Count, p2: _p2Count };
  },
);

/**
 * "C4-C6: ambos enviaron el mismo número de pongs (ej: N-N)"
 */
Given(
  /^ambos enviaron el mismo número de pongs \(ej: (\d+)-(\d+)\)$/,
  function (this: BDDWorld, _p1Count: number, _p2Count: number) {
    this.state.pongCount = { p1: _p1Count, p2: _p2Count };
  },
);

/**
 * JSON-like duel definition — "el duelo { duelId: ..., player1: ..., ... }"
 * Maps to BDD state + testCapa1 duelState.
 */
Given(
  /^el duelo \{ duelId: "([^"]+)", player1: "([^"]+)", player2: "([^"]+)", gameType: (\d+), tierId: (\d+), entryAmount: (\d+) \}$/,
  function (
    this: BDDWorld,
    duelId: string,
    p1: string,
    p2: string,
    _gt: number,
    _tier: number,
    amount: number,
  ) {
    const p1Addr = addr(this, p1);
    const p2Addr = addr(this, p2);
    this.createDuel(
      p1Addr as `0x${string}`,
      p2Addr as `0x${string}`,
      Number(_gt) as GameType,
      Number(_tier),
      BigInt(amount),
      DLS.WAITING,
    );
    if (this.state.testCapa1?.duelState) {
      seedVaultForDuel(this, p1Addr, p2Addr, BigInt(amount));
      this.state.scenario?.addDuel(
        String(duelId),
        p1Addr as `0x${string}`,
        p2Addr as `0x${string}`,
        Number(_gt) as GameType,
        Number(_tier),
        BigInt(amount),
      );
    }
  },
);

/**
 * "el VRF seed se consumió on-chain"
 */
Given(/^el VRF seed se consumió on-chain$/, function (this: BDDWorld) {
  if (this.state.testCapa1?.duelState && this.state.duel) {
    this.state.scenario?.setDuelStatus(this.state.duel.duelId, 'ACTIVE');
  }
  this.recordChainEvent('vrf', { action: 'seed-consumed' });
});
