/**
 * PongGameManager — server-authoritative orchestrator for Pong duels.
 *
 * One instance per worker process; coexists with `ChessGameManager` in
 * `apps/worker/src/index.ts`. The 60 Hz physics loop (P2 / `loop.ts`) calls
 * `stepAllGames(dtNs)` every fixed timestep; the manager owns the
 * authoritative state, applies physics from the shared package, drains
 * input queues through the anti-cheat validator, and broadcasts snapshots
 * at half the tick rate (30 Hz).
 *
 * Maps in this class are intentionally hot. We mutate `state` in place and
 * avoid `structuredClone` / spread on the hot path — at 20 concurrent games
 * × 30 Hz × deep clone of the snapshot would dominate CPU in load tests.
 * The snapshot we send on the wire IS a fresh allocation, but the internal
 * state is mutated.
 *
 * Wiring (T18 / P2b): WS handlers will route `pong:paddle_input` to
 * `handleInput`, on-close to `handleDisconnect`, and the on-chain resolver
 * (T17 / P2b) consumes `endGame`. P2a lands the engine without the wiring
 * so production exposure is zero until P2b ships.
 */

import {
  checkPaddleCollision,
  checkScore,
  FIELD_HEIGHT,
  GAME_DURATION_MS,
  interpolatePaddle,
  POINTS_TO_WIN,
  resetBall,
  SERVE_PAUSE_MS,
  SUDDEN_DEATH_MAX_MS,
  updateBall,
} from '@cryptoduels/shared/src/games/pong/physics.js';
import { mulberry32 } from '@cryptoduels/shared/src/games/pong/rng.js';
import type {
  PongInput,
  PongReplayEntry,
  PongStateSnapshot,
} from '@cryptoduels/shared/src/games/pong/types.js';
import {
  GRACE_PERIOD_MS,
  PONG_BACKPRESSURE_THRESHOLD,
  PONG_MAX_CONCURRENT_GAMES,
  SNAPSHOT_EVERY_N_TICKS,
} from '@cryptoduels/shared/src/games/pong/constants.js';
import { WebSocket } from 'ws';
import { logger } from '../../logger.js';
import type { AuthenticatedWebSocket } from '../../ws/types.js';
import { type AntiCheat, createAntiCheat } from './anticheat.js';
import type { PongGame, PongGameState } from './types.js';

export class QueueFullError extends Error {
  constructor() {
    super('pong:max_concurrent_games_reached');
    this.name = 'QueueFullError';
  }
}

export interface CreateGameOptions {
  readonly duelId: bigint;
  readonly seed: number;
  readonly p1Address: `0x${string}`;
  readonly p2Address: `0x${string}`;
  readonly p1Ws: AuthenticatedWebSocket | null;
  readonly p2Ws: AuthenticatedWebSocket | null;
  readonly startedAtNs: bigint;
  readonly isBot?: boolean;
}

export interface GameEndContext {
  readonly game: PongGame;
  readonly winner: 'p1' | 'p2' | null;
  readonly reason: 'points' | 'time' | 'forfeit' | 'sudden_death' | 'draw';
}

/**
 * Callback the resolver (T17 / P2b) plugs in. The manager INVOKES it when a
 * game ends; the resolver computes `replayHash` and calls the on-chain
 * `resolveSkillDuel` / `resolveSkillDuelDraw`. Lives behind a callback so
 * P2a can ship the engine without dragging the on-chain path along.
 */
export type GameEndHandler = (ctx: GameEndContext) => void;

/**
 * Single `setTimeout` handle per disconnected player — when grace expires
 * without a reconnect, the manager auto-forfeits in favour of the present
 * opponent. P2a stores the handle; P2b wires up the actual resolve call.
 */
interface ForfeitTimer {
  duelId: bigint;
  slot: 1 | 2;
  handle: ReturnType<typeof setTimeout>;
}

export class PongGameManager {
  /** Active games keyed by `duelId`. Hot — mutated each tick. */
  private readonly games = new Map<bigint, PongGame>();
  /** Reverse index — `address → duelId`. Used by WS handlers to route inputs without a O(n) scan. */
  private readonly playerToGame = new Map<`0x${string}`, bigint>();
  /** Pending forfeit timers (one per disconnected player). Cleared on reconnect. */
  private readonly forfeitTimers = new Map<bigint, ForfeitTimer>();
  private readonly antiCheat: AntiCheat;
  private onGameEnd: GameEndHandler | null = null;

  constructor(opts?: { antiCheat?: AntiCheat }) {
    this.antiCheat = opts?.antiCheat ?? createAntiCheat();
  }

  /** Wire the on-chain resolver. Called once at startup from `index.ts`. */
  setGameEndHandler(handler: GameEndHandler): void {
    this.onGameEnd = handler;
  }

  /** Number of active games (load gauge). */
  get size(): number {
    return this.games.size;
  }

  /** Read-only lookup helper for WS handlers (T18). */
  getGameByPlayer(address: `0x${string}`): PongGame | undefined {
    const duelId = this.playerToGame.get(address);
    if (duelId === undefined) return undefined;
    return this.games.get(duelId);
  }

  /**
   * Initialise a new Pong game. Throws `QueueFullError` if `PONG_MAX_CONCURRENT_GAMES`
   * is already in flight — the WS handler maps this to `error { code: 'QUEUE_FULL' }`.
   */
  createGame(opts: CreateGameOptions): PongGame {
    if (this.games.size >= PONG_MAX_CONCURRENT_GAMES) {
      throw new QueueFullError();
    }
    if (this.games.has(opts.duelId)) {
      throw new Error(`pong: duel ${opts.duelId} already active`);
    }

    const rng = mulberry32(opts.seed);
    // Initial state — ball waits at center; both paddles centered.
    const state: PongGameState = {
      duelId: opts.duelId,
      seed: opts.seed,
      p1Address: opts.p1Address,
      p2Address: opts.p2Address,
      startedAtNs: opts.startedAtNs,
      isBot: opts.isBot ?? false,
      status: 'active',
      // Centered ball; `serving=true` until first serve resolves.
      ball: { x: 400, y: FIELD_HEIGHT / 2, vx: 0, vy: 0, speed: 300 },
      p1Y: FIELD_HEIGHT / 2,
      p2Y: FIELD_HEIGHT / 2,
      score: { p1: 0, p2: 0 },
      serving: true,
      timeRemainingMs: GAME_DURATION_MS,
      inputQueues: { p1: [], p2: [] },
      lastProcessedSeq: { p1: 0, p2: 0 },
      replayLog: [],
      tick: 0,
      disconnectedSince: null,
      disconnectedSlot: null,
      lastEndReason: null,
    };
    // The PRNG itself is bound at create-time; serves draw from it.
    Object.defineProperty(state, '__rng', { value: rng, enumerable: false });
    // Kick off the first serve immediately so the simulation has motion.
    state.ball = resetBall('right', rng);
    state.serving = false;

    const game: PongGame = { state, p1Ws: opts.p1Ws, p2Ws: opts.p2Ws };
    this.games.set(opts.duelId, game);
    this.playerToGame.set(opts.p1Address, opts.duelId);
    this.playerToGame.set(opts.p2Address, opts.duelId);

    logger.info('pong:game_created', {
      duelId: opts.duelId,
      seed: opts.seed,
      p1: opts.p1Address,
      p2: opts.p2Address,
      isBot: state.isBot,
    });
    return game;
  }

  /**
   * Enqueue a paddle input after anti-cheat validation. Returns `true` if
   * the input was accepted (server will broadcast its effect next snapshot),
   * `false` if dropped or socket closed.
   */
  handleInput(address: `0x${string}`, input: PongInput, ws: AuthenticatedWebSocket): boolean {
    const game = this.getGameByPlayer(address);
    if (!game || game.state.status !== 'active') return false;

    const slot: 1 | 2 = address === game.state.p1Address ? 1 : 2;
    const normalised: PongInput = { ...input, playerSlot: slot };
    const result = this.antiCheat.validateInput(game.state, normalised, ws);

    if (result.kind !== 'accept') return false;

    const queue = slot === 1 ? game.state.inputQueues.p1 : game.state.inputQueues.p2;
    queue.push({
      playerSlot: slot,
      sequenceNumber: result.sequenceNumber,
      paddleY: result.clampedY,
      receivedAtNs: input.receivedAtNs,
    });
    return true;
  }

  /**
   * Mark a player as disconnected — paddle freezes, ball continues, banner
   * broadcasts to the opponent, and a grace timer arms the forfeit path.
   * Called by the WS close handler (T18 / P2b).
   */
  handleDisconnect(address: `0x${string}`, nowNs: bigint): void {
    const game = this.getGameByPlayer(address);
    if (!game || game.state.status !== 'active') return;
    if (game.state.isBot) return; // Bot games skip grace path (REQ-W8).

    const slot: 1 | 2 = address === game.state.p1Address ? 1 : 2;
    game.state.disconnectedSince = nowNs;
    game.state.disconnectedSlot = slot;
    if (slot === 1) game.p1Ws = null;
    else game.p2Ws = null;

    logger.info('pong:opponent_disconnected', {
      duelId: game.state.duelId,
      playerSlot: slot,
    });

    // Arm the forfeit timer — the opponent receives auto-win after grace.
    this.armForfeitTimer(game, slot);
  }

  /**
   * Reattach a reconnecting socket. Clears the grace timer and broadcasts
   * `pong:opponent_reconnected`. The ball state has continued in the
   * meantime — the client will reconcile via the next snapshot.
   */
  handleReconnect(address: `0x${string}`, ws: AuthenticatedWebSocket): void {
    const game = this.getGameByPlayer(address);
    if (!game || game.state.status !== 'active') return;

    const slot: 1 | 2 = address === game.state.p1Address ? 1 : 2;
    game.state.disconnectedSince = null;
    game.state.disconnectedSlot = null;
    if (slot === 1) game.p1Ws = ws;
    else game.p2Ws = ws;

    const pending = this.forfeitTimers.get(game.state.duelId);
    if (pending) {
      clearTimeout(pending.handle);
      this.forfeitTimers.delete(game.state.duelId);
    }

    logger.info('pong:opponent_reconnected', {
      duelId: game.state.duelId,
      playerSlot: slot,
    });
  }

  /**
   * Tick all active games by `dtNs` (fixed step from `loop.ts`).
   * Sequence per game: drain inputs → step physics → check score → check
   * end conditions. Mutates state in place.
   */
  stepAllGames(dtNs: bigint): void {
    const dtMs = Number(dtNs) / 1_000_000;
    for (const game of this.games.values()) {
      if (game.state.status !== 'active') continue;
      this.stepGame(game, dtMs);
    }
  }

  private stepGame(game: PongGame, dtMs: number): void {
    const state = game.state;

    // 1. Drain input queues — apply latest target Y per player, log to replay.
    state.p1Y = this.applyQueuedInput(state, 1, dtMs);
    state.p2Y = this.applyQueuedInput(state, 2, dtMs);

    // 2. Advance physics.
    let ball = updateBall(state.ball, dtMs);

    // 3. Paddle collisions — only one paddle can hit per tick (ball travels < paddle width).
    const left = checkPaddleCollision(ball, state.p1Y, 'left');
    if (left) ball = left;
    else {
      const right = checkPaddleCollision(ball, state.p2Y, 'right');
      if (right) ball = right;
    }

    state.ball = ball;

    // 4. Scoring.
    const scorer = checkScore(ball);
    if (scorer) {
      state.score[scorer] += 1;
      // Re-serve toward the player who was just scored on.
      const towards: 'left' | 'right' = scorer === 'p1' ? 'right' : 'left';
      // Pull the bound PRNG out of the non-enumerable slot we set in createGame.
      const rng = (state as unknown as { __rng: () => number }).__rng;
      state.ball = resetBall(towards, rng);
      state.serving = true;
      logger.info('pong:point_scored', {
        duelId: state.duelId,
        scorer,
        score: state.score,
      });

      // First-to-N win check.
      if (state.score[scorer] >= POINTS_TO_WIN) {
        this.endGame(game, scorer, 'points');
        return;
      }
    }

    // 5. Timer countdown + time/sudden-death end.
    state.timeRemainingMs = Math.max(0, state.timeRemainingMs - dtMs);
    if (state.timeRemainingMs <= 0) {
      if (state.score.p1 !== state.score.p2) {
        const winner: 'p1' | 'p2' = state.score.p1 > state.score.p2 ? 'p1' : 'p2';
        this.endGame(game, winner, 'time');
        return;
      }
      // Tied at clock-out → sudden death; cap at `SUDDEN_DEATH_MAX_MS` past zero.
      if (state.timeRemainingMs <= -SUDDEN_DEATH_MAX_MS) {
        // Hard cap — `resolver.ts` (T17 / P2b) decides the deterministic winner.
        this.endGame(game, null, 'sudden_death');
      }
    }

    state.tick += 1;
  }

  /**
   * Consume the per-player queue, interpolate toward the latest accepted
   * target, and append every accepted intent to the replay log. The
   * anti-cheat validator already clamped each entry; here we only smooth
   * the motion across the fixed timestep.
   *
   * If the queue is empty, the paddle holds its current position (frozen
   * paddle when the player is disconnected — design §4.3).
   */
  private applyQueuedInput(state: PongGameState, slot: 1 | 2, dtMs: number): number {
    const queue = slot === 1 ? state.inputQueues.p1 : state.inputQueues.p2;
    if (queue.length === 0) {
      return slot === 1 ? state.p1Y : state.p2Y;
    }
    const currentY = slot === 1 ? state.p1Y : state.p2Y;
    // Latest target wins (target-Y semantics, design §5.3 — intermediate
    // intents are idempotent under loss). The replay log keeps ALL accepted
    // entries so the on-chain replay hash matches what the validator saw.
    const latest = queue[queue.length - 1];
    if (!latest) return currentY;

    for (const input of queue) {
      state.replayLog.push({
        tick: state.tick,
        playerSlot: input.playerSlot,
        sequenceNumber: input.sequenceNumber,
        paddleY: input.paddleY,
      });
    }
    if (slot === 1) state.lastProcessedSeq.p1 = latest.sequenceNumber;
    else state.lastProcessedSeq.p2 = latest.sequenceNumber;

    queue.length = 0; // Clear in place.
    return interpolatePaddle(currentY, latest.paddleY, dtMs);
  }

  /**
   * Emit `pong:state_snapshot` to both participants of every active game
   * whose tick is on the broadcast cadence. Skips sockets that are not
   * OPEN or whose outbound buffer exceeds `PONG_BACKPRESSURE_THRESHOLD` —
   * the broadcast loop logs the skip so the operator can see the drop.
   */
  broadcastSnapshots(): void {
    for (const game of this.games.values()) {
      if (game.state.status !== 'active') continue;
      if (game.state.tick % SNAPSHOT_EVERY_N_TICKS !== 0) continue;
      const snapshot = this.buildSnapshot(game);
      const payload = JSON.stringify({ type: 'pong:state_snapshot', payload: snapshot });
      this.sendIfOpen(game.p1Ws, payload, game.state.duelId, game.state.p1Address);
      this.sendIfOpen(game.p2Ws, payload, game.state.duelId, game.state.p2Address);
    }
  }

  private sendIfOpen(
    ws: AuthenticatedWebSocket | null,
    payload: string,
    duelId: bigint,
    address: `0x${string}`,
  ): void {
    if (!ws) return;
    if (ws.readyState !== WebSocket.OPEN) {
      logger.warn('pong:snapshot_skipped', { duelId, address, reason: 'not_open' });
      return;
    }
    if (ws.bufferedAmount > PONG_BACKPRESSURE_THRESHOLD) {
      logger.warn('pong:snapshot_skipped', {
        duelId,
        address,
        reason: 'backpressure',
        buffered: ws.bufferedAmount,
      });
      return;
    }
    ws.send(payload);
  }

  private buildSnapshot(game: PongGame): PongStateSnapshot {
    const s = game.state;
    return {
      duelId: s.duelId.toString(),
      tick: s.tick,
      lastProcessedSequenceNumber: { p1: s.lastProcessedSeq.p1, p2: s.lastProcessedSeq.p2 },
      ball: { x: s.ball.x, y: s.ball.y, vx: s.ball.vx, vy: s.ball.vy },
      p1Y: s.p1Y,
      p2Y: s.p2Y,
      score: { p1: s.score.p1, p2: s.score.p2 },
      timeRemainingMs: s.timeRemainingMs,
      serving: s.serving,
    };
  }

  /**
   * Mark the game ended and invoke the resolver callback (T17 / P2b).
   * The manager itself never calls on-chain — that boundary lives in the
   * callback so this module stays free of operator / RPC concerns.
   */
  endGame(game: PongGame, winner: 'p1' | 'p2' | null, reason: GameEndContext['reason']): void {
    if (game.state.status === 'ended') return;
    game.state.status = 'ended';
    game.state.lastEndReason = reason; // Set BEFORE onGameEnd fires so cache populates with correct reason.
    const pendingForfeit = this.forfeitTimers.get(game.state.duelId);
    if (pendingForfeit) {
      clearTimeout(pendingForfeit.handle);
      this.forfeitTimers.delete(game.state.duelId);
    }
    logger.info('pong:game_ended', {
      duelId: game.state.duelId,
      winner,
      reason,
      score: game.state.score,
    });
    this.onGameEnd?.({ game, winner, reason });
  }

  /**
   * Drop the game and its anti-cheat counters from memory. Called by the
   * resolver after the on-chain settlement lands, or by graceful shutdown.
   */
  removeGame(duelId: bigint): void {
    const game = this.games.get(duelId);
    if (!game) return;
    this.playerToGame.delete(game.state.p1Address);
    this.playerToGame.delete(game.state.p2Address);
    this.games.delete(duelId);
    this.antiCheat.forgetGame(duelId);
    const pending = this.forfeitTimers.get(duelId);
    if (pending) {
      clearTimeout(pending.handle);
      this.forfeitTimers.delete(duelId);
    }
  }

  /**
   * Cancel every game and drain timers. Called from the graceful shutdown
   * sequence so the worker doesn't leave dangling `setTimeout` handles when
   * Railway sends SIGTERM.
   */
  shutdown(): void {
    for (const [duelId, _game] of this.games) {
      const pending = this.forfeitTimers.get(duelId);
      if (pending) clearTimeout(pending.handle);
    }
    this.forfeitTimers.clear();
    this.games.clear();
    this.playerToGame.clear();
  }

  private armForfeitTimer(game: PongGame, disconnectedSlot: 1 | 2): void {
    const existing = this.forfeitTimers.get(game.state.duelId);
    if (existing) clearTimeout(existing.handle);
    const handle = setTimeout(() => {
      this.forfeitTimers.delete(game.state.duelId);
      if (game.state.status !== 'active') return; // Resolved before grace expired.
      const winner: 'p1' | 'p2' = disconnectedSlot === 1 ? 'p2' : 'p1';
      logger.info('pong:forfeit_triggered', {
        duelId: game.state.duelId,
        forfeitedSlot: disconnectedSlot,
        winner,
      });
      this.endGame(game, winner, 'forfeit');
    }, GRACE_PERIOD_MS);
    this.forfeitTimers.set(game.state.duelId, {
      duelId: game.state.duelId,
      slot: disconnectedSlot,
      handle,
    });
  }
}
