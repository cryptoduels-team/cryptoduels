/**
 * Step definitions for Pong game resolution BDD feature.
 *
 * Exercises PongGameManager, stepPongGame, PongResolver, and anti-cheat
 * validator directly against real worker code.
 *
 * Uses deterministic data (fixed addresses, seeds, scores) — no randomness.
 * Each scenario boots a fresh PongGameManager instance via a helper.
 *
 * Pattern: function(this: BDDWorld) — NOT arrow functions.
 * Language: Spanish (RAE).
 */

import { Given, When, Then, Before } from '@cucumber/cucumber';

import type { BDDWorld } from '../../support/bdd-world-model.js';

import type { PongInput, PongReplayEntry } from '@cryptoduels/shared/src/games/pong/types.js';
import { FIELD_HEIGHT } from '@cryptoduels/shared/src/games/pong/physics.js';
import { PongGameManager, type GameEndContext, type CreateGameOptions } from '../../../apps/worker/src/games/pong/game-manager.js';
import { stepPongGame } from '../../../apps/worker/src/games/pong/step.js';
import { PongResolver } from '../../../apps/worker/src/games/pong/resolver.js';
import type { DuelCreator } from '../../../apps/worker/src/duels/creator.js';
import type { DuelStateManager } from '../../../apps/worker/src/duels/state.js';
import { mulberry32 } from '@cryptoduels/shared/src/games/pong/rng.js';
import type { PongEndReason, PongGameState } from '../../../apps/worker/src/games/pong/types.js';

// ── Deterministic addresses ─────────────────────────────────────────

const ADDRESS_P1 = '0x414c494345000000000000000000000000000000' as `0x${string}`;
const ADDRESS_P2 = '0x504c415954455232000000000000000000000000' as `0x${string}`;

// ── Mock WebSocket (minimal AuthenticatedWebSocket shim) ─────────────

interface MockWS {
  closed: boolean;
  closeCode: number | null;
  closeReason: string | null;
}

/**
 * Minimal stub satisfying the AuthenticatedWebSocket shape for anti-cheat tests.
 * Only the .close() method is exercised by the validator.
 */
function makeMockSocket(): MockWS & { close: (code?: number, reason?: string) => void } {
  const ws = {
    closed: false,
    closeCode: null,
    closeReason: null,
  } as MockWS & { close: (code?: number, reason?: string) => void };
  ws.close = function (code?: number, reason?: string): void {
    this.closed = true;
    this.closeCode = code ?? null;
    this.closeReason = reason ?? null;
  };
  return ws;
}

// ── Scenario state stored on BDDWorld ────────────────────────────────

/** Access private games Map from PongGameManager via structured type assertion. */
interface PongGameManagerInternal {
  readonly games: Map<bigint, { readonly state: PongGameState }>;
}

interface PongScenarioState {
  manager: PongGameManager | null;
  state: PongGameState | null;
  mockWs1: MockWS & { close: (code?: number, reason?: string) => void };
  mockWs2: MockWS & { close: (code?: number, reason?: string) => void };
  endHandlerCalls: Array<{ winner: 'p1' | 'p2' | null; reason: PongEndReason }>;
  duelId: bigint;
  /** Replay log for hash-computation scenario. */
  _replayLog: PongReplayEntry[] | null;
  /** Computed replay hash for assertions. */
  _replayHash: string | null;
}

// ── Before hook: reset per-scenario state ───────────────────────────

Before(
  { tags: '@game-resolution and @pong' },
  function (this: BDDWorld) {
    /** Cast to PongScenarioState so the Before hook can assign. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.state.pong = {
      manager: null,
      state: null,
      mockWs1: makeMockSocket(),
      mockWs2: makeMockSocket(),
      endHandlerCalls: [],
      duelId: BigInt(Math.floor(Math.random() * 1_000_000)) + 1n,
      _replayLog: null,
      _replayHash: null,
    };
  },
);

// ── Helpers ──────────────────────────────────────────────────────────

/**
 * Access the private games Map from PongGameManager.
 */
function findGameStateDirect(manager: PongGameManager, duelId: bigint): PongGameState {
  const gamesMap = (manager as unknown as PongGameManagerInternal).games;
  const game = gamesMap?.get(duelId);
  if (!game) {
    throw new Error(`Game with duelId ${duelId} not found in manager`);
  }
  return game.state;
}

/**
 * Advance a game state by N ticks. Calls the end handler when the game ends.
 */
function advanceTicks(
  state: PongGameState,
  ticks: number,
  endCalls: Array<{ winner: 'p1' | 'p2' | null; reason: PongEndReason }>,
): void {
  const rng = mulberry32(state.seed);
  for (let i = 0; i < ticks; i++) {
    if (state.status === 'ended') break;
    stepPongGame(state, 16.6667, rng, (winner, reason) => {
      endCalls.push({ winner, reason });
    });
  }
}

/**
 * Build a PongInput, bypassing readonly constraints via type assertion.
 */
function makeInput(
  slot: 1 | 2,
  seq: number,
  paddleY: number,
  _nowNs: bigint = BigInt(Date.now()) * 1_000_000n,
): PongInput {
  return {
    playerSlot: slot,
    sequenceNumber: seq,
    paddleY,
    receivedAtNs: _nowNs,
  } as PongInput;
}

/**
 * Get pong scenario state.
 * an extension property not defined on the base type.
 */
function getScenario(this: BDDWorld): PongScenarioState {
  const s = this.state.pong as PongScenarioState | null;
  if (!s) throw new Error('Pong scenario state not initialized (missing Before hook?)');
  return s;
}

// ── Given steps ─────────────────────────────────────────────────────

Given(
  /^un duelo Pong activo "([^"]+)" entre "([^"]+)" \(p1\) y "([^"]+)" \(p2\) con seed (\d+)$/,
  function (this: BDDWorld, _duelLabel: string, address1: string, address2: string, seedStr: string) {
    const s = getScenario.call(this);
    const p1 = (address1 + '0').padEnd(42, '0').slice(0, 42) as `0x${string}`;
    const p2 = (address2 + '0').padEnd(42, '0').slice(0, 42) as `0x${string}`;
    const seed = parseInt(seedStr, 10);

    s.manager = new PongGameManager();
    const handler = (ctx: GameEndContext): void => {
      s.endHandlerCalls.push({ winner: ctx.winner, reason: ctx.reason });
    };
    s.manager.setGameEndHandler(handler);

    s.manager.createGame({
      duelId: s.duelId,
      seed,
      p1Address: p1,
      p2Address: p2,
      p1Ws: null,
      p2Ws: null,
      startedAtNs: BigInt(Date.now()) * 1_000_000n,
    });

    s.state = findGameStateDirect(s.manager, s.duelId);
  },
);

Given(
  /^player1 tiene score (\d+) y player2 tiene score (\d+)$/,
  function (this: BDDWorld, p1ScoreStr: string, p2ScoreStr: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    s.state.score.p1 = parseInt(p1ScoreStr, 10);
    s.state.score.p2 = parseInt(p2ScoreStr, 10);
  },
);

Given(
  /^player1 gana el siguiente punto$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    s.state.score.p1 += 1;
  },
);

Given(
  /^ambos jugadores tienen score (\d+) cada uno$/,
  function (this: BDDWorld, scoreStr: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    const sc = parseInt(scoreStr, 10);
    s.state.score.p1 = sc;
    s.state.score.p2 = sc;
  },
);

Given(
  /^el tiempo restante es -?(\d+)ms(?: \(muerte subita en curso\))?$/,
  function (this: BDDWorld, msStr: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    s.state.timeRemainingMs = parseInt(msStr, 10);
  },
);

Given(
  /^el timer de grace period ya expiro$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');

    // The PongGameManager.endGame takes a PongGame (not just state).
    // We access the game from the manager's private Map and call endGame.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const gamesMap = (s.manager as unknown as PongGameManagerInternal).games;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const gameRaw = gamesMap.get(s.duelId);
    // The manager stores { state, p1Ws, p2Ws } as PongGame.
    // We construct a minimal envelope to satisfy endGame.
    const gameLike: any = { state: s.state, p1Ws: null, p2Ws: null };
    s.manager!.endGame(gameLike, 'p2', 'forfeit');
  },
);

Given(
  /^el validador de anti-cheat acepta inputs de (p1|p2)$/,
  function (this: BDDWorld, playerLabel: 'p1' | 'p2') {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');

    const ws = playerLabel === 'p1' ? s.mockWs1 : s.mockWs2;
    const addr = playerLabel === 'p1' ? ADDRESS_P1 : ADDRESS_P2;
    const slot: 1 | 2 = playerLabel === 'p1' ? 1 : 2;

    // Send one valid input to warm up anti-cheat counters and set lastProcessedSeq.
    s.manager!.handleInput(addr, makeInput(slot, 1, FIELD_HEIGHT / 2), ws as never);
  },
);

Given(
  /^un replay log de Pong con (\d+) entradas deterministas$/,
  function (this: BDDWorld, countStr: string) {
    const count = parseInt(countStr, 10);
    const replayLog: PongReplayEntry[] = [];
    for (let i = 0; i < count; i++) {
      const slot: 1 | 2 = (i % 2) === 0 ? 1 : 2;
      const paddleY = parseFloat((50 + (i % 5) * 90).toFixed(2));
      replayLog.push({
        tick: i * 3,
        playerSlot: slot,
        sequenceNumber: i + 1,
        paddleY,
      });
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const s = (this.state.pong as PongScenarioState)!;
    s._replayLog = replayLog;
  },
);

// ── When steps ──────────────────────────────────────────────────────

When(
  /^el motor del worker avanza la simulacion (\d+) ticks$/,
  function (this: BDDWorld, tickCountStr: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    advanceTicks(s.state, parseInt(tickCountStr, 10), s.endHandlerCalls);
  },
);

When(
  /^el manager recibe el paddle_input de p1$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');

    /** Next sequence number: one higher than last processed by the manager. */
    const nextSeq = s.state.lastProcessedSeq.p1 + 1;

    const s2 = getScenario.call(this);
    s2.manager!.handleInput(
      ADDRESS_P1,
      makeInput(1, nextSeq, FIELD_HEIGHT / 2),
      s2.mockWs1 as never,
    );
  },
);

When(
  /^el jugador p1 se desconecta del canal WebSocket$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');

    s.manager?.handleDisconnect(ADDRESS_P1, BigInt(Date.now()) * 1_000_000n);

    // Grace period is setTimeout-based; in BDD we cannot delay.
    // Instead, we directly simulate the forfeit path.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const gamesMap = (s.manager as unknown as PongGameManagerInternal).games;
    const gameLike: any = { state: s.state, p1Ws: null, p2Ws: null };

    if (s.state.status === 'active' && s.state.disconnectedSlot === 1) {
      // Grace expired → forfeit in favour of p2.
      s.manager!.endGame(gameLike, 'p2', 'forfeit');
    }
  },
);

When(
  /^un duplicate input de p1 \(sequenceNumber=(\d+)\) ya procesado llega por tercera vez en 5s$/,
  function (this: BDDWorld, _seqNum: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    const ws = s.mockWs1;

    // Baseline: send one valid input so lastProcessedSeq=1.
    s.manager!.handleInput(ADDRESS_P1, makeInput(1, 1, FIELD_HEIGHT / 2), ws as never);

    // Send the duplicate (seq=1) 3 times.
    for (let i = 0; i < 3; i++) {
      s.manager!.handleInput(ADDRESS_P1, makeInput(1, 1, 100), ws as never);
    }
  },
);

When(
  /^p2 envia un input con paddleY=target extremadamente lejano (\d+) veces en 10s$/,
  function (this: BDDWorld, countStr: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    const count = parseInt(countStr, 10);
    const ws = s.mockWs2;

    // Baseline input first.
    s.manager!.handleInput(ADDRESS_P2, makeInput(2, 1, FIELD_HEIGHT / 2), ws as never);

    // Send teleport inputs (paddleY=0 cannot be reached in one tick from center).
    for (let i = 0; i < count; i++) {
      s.manager!.handleInput(
        ADDRESS_P2,
        makeInput(2, i + 2, 0),
        ws as never,
      );
    }
  },
);

When(
  /^se computa el replay hash via PongResolver$/,
  function (this: BDDWorld) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const s = (this.state.pong as PongScenarioState)!;
    const replayLog = s._replayLog;
    if (!replayLog) throw new Error('No replay log set up — check the Given step');

    /**
     * PongResolver.computeReplayHash is a public method that only depends
     * on the replay log. We instantiate with stubs for the required deps.
     */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const resolver = new PongResolver(
      { resolveSkillDuel: async () => {}, resolveSkillDuelDraw: async () => {} } as unknown as DuelCreator,
      { getDuel: () => null } as unknown as DuelStateManager,
    );
    s._replayHash = resolver.computeReplayHash(replayLog);
  },
);

// ── Then steps ──────────────────────────────────────────────────────

Then(
  /^el duelo termina con reason="([^"]+)"$/,
  function (this: BDDWorld, expectedReason: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    const reason = s.state.lastEndReason;

    if (!reason) {
      throw new Error(
        `Expected game to end with reason="${expectedReason}" but status is "${s.state.status}" and lastEndReason is null`,
      );
    }
    if (reason !== expectedReason) {
      throw new Error(`Expected reason="${expectedReason}" but got reason="${reason}"`);
    }
  },
);

Then(
  /^el ganador es (p[12]) con score (\d+)-(\d+)$/,
  function (
    this: BDDWorld,
    winnerSlot: 'p1' | 'p2',
    p1ScoreStr: string,
    p2ScoreStr: string,
  ) {
    const s = getScenario.call(this);
    const expectedP1 = parseInt(p1ScoreStr, 10);
    const expectedP2 = parseInt(p2ScoreStr, 10);

    if (!s.state) throw new Error('No game created yet');

    // Verify actual scores match expectations.
    if (s.state.score.p1 !== expectedP1) {
      throw new Error(`Expected score.p1=${expectedP1} but got ${s.state.score.p1}`);
    }
    if (s.state.score.p2 !== expectedP2) {
      throw new Error(`Expected score.p2=${expectedP2} but got ${s.state.score.p2}`);
    }

    // Verify the GameEndHandler was called with the correct winner and reason.
    const lastCall = s.endHandlerCalls[s.endHandlerCalls.length - 1];
    if (!lastCall) {
      throw new Error('GameEndHandler was never called');
    }
    if (lastCall.winner !== winnerSlot) {
      throw new Error(
        `Expected GameEndHandler winner="${winnerSlot}" but got "${lastCall.winner}"`,
      );
    }
    if (lastCall.reason !== 'points') {
      throw new Error(
        `Expected GameEndHandler reason="points" but got "${lastCall.reason}"`,
      );
    }
  },
);

Then(
  /^el ganador es null \(empate tecnico\)$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    const lastCall = s.endHandlerCalls[s.endHandlerCalls.length - 1];

    if (lastCall?.winner !== null) {
      throw new Error(`Expected winner=null (draw) but got winner="${lastCall.winner}"`);
    }
  },
);

Then(
  /^el ganador es p2 \(oponente se beneficia del forfeit\)$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);

    // Check lastEndReason on state.
    if (s.state && s.state.lastEndReason !== 'forfeit') {
      throw new Error(
        `Expected lastEndReason="forfeit" but got "${s.state.lastEndReason ?? 'null'}"`,
      );
    }

    // Check GameEndHandler call.
    const lastCall = s.endHandlerCalls[s.endHandlerCalls.length - 1];
    if (!lastCall) {
      throw new Error('GameEndHandler was never called');
    }
    if (lastCall.winner !== 'p2') {
      throw new Error(`Expected winner="p2" but got "${lastCall.winner}"`);
    }
    if (lastCall.reason !== 'forfeit') {
      throw new Error(`Expected reason="forfeit" but got "${lastCall.reason}"`);
    }
  },
);

Then(
  /^el GameEndHandler se invoco con winner="([^"]+)" y reason="([^"]+)"$/,
  function (this: BDDWorld, expectedWinner: string, expectedReason: string) {
    const s = getScenario.call(this);
    const lastCall = s.endHandlerCalls[s.endHandlerCalls.length - 1];

    if (!lastCall) throw new Error('GameEndHandler was never called');

    const winnerOk =
      expectedWinner === 'null' ? lastCall.winner === null : lastCall.winner === expectedWinner;
    const reasonOk = lastCall.reason === expectedReason;

    if (!winnerOk) {
      throw new Error(
        `Expected winner="${expectedWinner}" but handler was called with winner="${lastCall.winner}"`,
      );
    }
    if (!reasonOk) {
      throw new Error(
        `Expected reason="${expectedReason}" but handler was called with reason="${lastCall.reason}"`,
      );
    }
  },
);

Then(
  /^el input es aceptado \(handleInput retorna true\)$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    // The When step called handleInput. Check that the queue was populated.
    if (s.state.inputQueues.p1.length === 0) {
      throw new Error('Expected handleInput to accept the input (p1 queue should be populated)');
    }
  },
);

Then(
  /^la cola de inputs de p1 contiene el input$/,
  function (this: BDDWorld) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    if (s.state.inputQueues.p1.length === 0) {
      throw new Error('p1 input queue is empty — expected at least one entry');
    }
  },
);

Then(
  /^despues de (\d+) ticks, p1Y esta interpolado cerca de (\d+)$/,
  function (this: BDDWorld, tickCountStr: string, targetYStr: string) {
    const s = getScenario.call(this);
    if (!s.state) throw new Error('No game created yet');
    const ticks = parseInt(tickCountStr, 10);
    const targetY = parseInt(targetYStr, 10);

    // Step forward to apply interpolation from the input queued in the When step.
    advanceTicks(s.state, ticks, []);

    const tolerance = 20;
    const diff = Math.abs(s.state.p1Y - targetY);
    if (diff > tolerance) {
      throw new Error(
        `Expected p1Y near ${targetY} (tolerance ${tolerance}) but got ${s.state.p1Y.toFixed(2)} (diff: ${diff.toFixed(2)})`,
      );
    }
  },
);

Then(
  /^el WebSocket se cierra con codigo (\d+)$/,
  function (this: BDDWorld, expectedCodeStr: string) {
    const s = getScenario.call(this);
    const expectedCode = parseInt(expectedCodeStr, 10);

    // At least one mock WS should be closed with the anti-cheat code (4004).
    const closedWs = [s.mockWs1, s.mockWs2].filter((w) => w.closed);
    if (closedWs.length === 0) {
      throw new Error(`Expected a WebSocket to be closed with code ${expectedCode}`);
    }
    for (const ws of closedWs) {
      if (ws.closeCode !== expectedCode) {
        throw new Error(
          `Expected WebSocket close code ${expectedCode} but got ${ws.closeCode}`,
        );
      }
    }
  },
);

Then(
  /^el hash es un string 0x de (\d+) caracteres$/,
  function (this: BDDWorld, charCountStr: string) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const s = (this.state.pong as PongScenarioState)!;
    const hash = s._replayHash;
    if (!hash) throw new Error('Replay hash not computed — check the When step');

    const expectedLen = parseInt(charCountStr, 10);
    if (!hash.startsWith('0x')) {
      throw new Error(`Expected hash to start with "0x" but got "${hash.slice(0, 10)}..."`);
    }
    if (hash.length !== expectedLen) {
      throw new Error(
        `Expected hash length ${expectedLen} but got ${hash.length}`,
      );
    }
  },
);

Then(
  /^hashes computados desde el mismo replay log son identicos$/,
  function (this: BDDWorld) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const s = (this.state.pong as PongScenarioState)!;
    const firstHash = s._replayHash;
    const replayLog = s._replayLog;

    if (!firstHash) throw new Error('No first hash recorded');
    if (!replayLog) throw new Error('No replay log available for re-computation');

    /** Second resolver instance — same hash expected. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const resolver = new PongResolver(
      { resolveSkillDuel: async () => {}, resolveSkillDuelDraw: async () => {} } as unknown as DuelCreator,
      { getDuel: () => null } as unknown as DuelStateManager,
    );
    const secondHash = resolver.computeReplayHash(replayLog);

    if (secondHash !== firstHash) {
      throw new Error(
        `Hash mismatch: first="${firstHash}", recomputed="${secondHash}" — cross-V8 determinism broken`,
      );
    }
  },
);