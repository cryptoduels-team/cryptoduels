/**
 * WS Commands When steps — WebSocket message actions.
 *
 * Connects BDD step definitions to production WS handlers via fake sockets.
 * Uses the BDDWorker's same-process services for real handler execution.
 *
 * Steps:
 *   When /se une a la cola$/
 *   When /se separa de la cola$/
 *   When /se realiza un movimiento$/
 *   When /se abandona la partida$/
 *   When /se solicita tablas$/
 *   When /acepta la oferta de bot$/
 *   When /el jugador mueve {move} en el duelo {duelId}$/
 *   When /el jugador se rinde en el duelo {duelId}$/
 *   When /el jugador ofrece tablas en el duelo {duelId}$/
 *   When /el jugador acepta tablas en el duelo {duelId}$/
 *   When /el jugador mueve paddle a {y} en el duelo {duelId}$/
 *   When /el jugador abandona en el duelo {duelId}$/
 *   When /se une a la cola {tier} para {gameType}$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { handleChoose } from '../../../apps/worker/src/ws/commands/choose.js';
import { handleLeaveQueue } from '../../../apps/worker/src/ws/commands/leave-queue.js';
import { handleAcceptBot } from '../../../apps/worker/src/ws/commands/accept-bot.js';
import { handleChessMove } from '../../../apps/worker/src/ws/commands/chess-move.js';
import { handleChessResign } from '../../../apps/worker/src/ws/commands/chess-resign.js';
import { handleChessDrawOffer, handleChessDrawAccept } from '../../../apps/worker/src/ws/commands/chess-draw.js';
import { handlePongPaddleInput } from '../../../apps/worker/src/ws/commands/pong-input.js';
import { handlePongResign } from '../../../apps/worker/src/ws/commands/pong-resign.js';
import { handleJoinQueue } from '../../../apps/worker/src/ws/commands/join-queue.js';
import { createFakeSocket, type FakeSocket } from '../../../apps/worker/tests/bdd-fake-ws.js';
import { buildHandlerDeps } from '../../../apps/worker/tests/bdd-helpers.js';

/** When the player joins a queue via WS. */
When(
  /se une a la cola$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({
      type: 'ws:join_queue',
      payload: { playerId: this.state.player1?.address ?? 'unknown' },
    });
  },
);

/** When the player leaves a queue via WS. */
When(
  /se separa de la cola$/,
  async function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    // Register the fake socket so the session manager knows about it
    const address = this.state.player1?.address ?? ('0x' + '00'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    await handleLeaveQueue(fakeSocket as any, handlerDeps);
  },
);

/** When the player makes a game move via WS. */
When(
  /se realiza un movimiento$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({
      type: 'ws:move',
      payload: {
        playerId: this.state.player1?.address ?? 'unknown',
        move: 'unknown',
      },
    });
  },
);

/** When the player resigns a game via WS. */
When(
  /se abandona la partida$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({
      type: 'ws:resign',
      payload: {
        playerId: this.state.player1?.address ?? 'unknown',
      },
    });
  },
);

/** When the player requests a draw via WS. */
When(
  /se solicita tablas$/,
  function (this: BDDWorld) {
    this.state.wsMessages.push({
      type: 'ws:draw',
      payload: {
        playerId: this.state.player1?.address ?? 'unknown',
      },
    });
  },
);

// ── VRF game choice command (duel:choose) ──────────────────────────────

/** When the player makes a choice (CARA/CRUZ) via WS. */
When(
  /elige (CARA|CRUZ)/,
  function (this: BDDWorld) {
    const choice = RegExp.$1.toUpperCase();
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    // Register the fake socket so the handler can read the address
    const address = this.state.player1?.address ?? ('0x' + '00'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    handleChoose(fakeSocket as any, {
      duelId: this.state.duelState?.id ?? 'DUEL-000001',
      choice,
    });
  },
);

// ── Bot accept command (queue:bot_accepted) ─────────────────────────────

/** When the player accepts the bot offer via WS. */
When(
  /acepta la oferta de bot$/,
  async function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    // Register the fake socket so the handler can read the address
    const address = this.state.player1?.address ?? ('0x' + '00'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    await handleAcceptBot(fakeSocket as any, handlerDeps);
  },
);

// ── Chess commands (T19 → T21) ───────────────────────────────────────────────

/** When the player makes a chess move in a duel. */
When(
  /el jugador mueve (.*) en el duelo "([^"]*)"$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }
    const move = RegExp.$1;
    const duelId = RegExp.$2;

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    const address = this.state.player1?.address ?? ('0x' + '00'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    try {
      handleChessMove(fakeSocket as any, { duelId, move, fen: '' }, handlerDeps);
    } catch (err) {
      // Record error in state for Then assertions
      this.state.wsMessages.push({
        type: 'chess:error',
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  },
);

/** When the player resigns a chess game. */
When(
  /el jugador se rinde en el duelo "([^"]*)"$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }
    const duelId = RegExp.$1;

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    const address = this.state.player1?.address ?? ('0x' + '00'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    try {
      handleChessResign(fakeSocket as any, { duelId }, handlerDeps);
    } catch (err) {
      this.state.wsMessages.push({
        type: 'chess:error',
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  },
);

/** When the player offers a draw in a chess game. */
When(
  /el jugador ofrece tablas en el duelo "([^"]*)"$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }
    const duelId = RegExp.$1;

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    const address = this.state.player1?.address ?? ('0x' + '00'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    try {
      handleChessDrawOffer(fakeSocket as any, { duelId }, handlerDeps);
    } catch (err) {
      this.state.wsMessages.push({
        type: 'chess:error',
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  },
);

/** When the player accepts a draw offer in a chess game. */
When(
  /el jugador acepta tablas en el duelo "([^"]*)"$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }
    const duelId = RegExp.$1;

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    const address = this.state.player1?.address ?? ('0x' + '00'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    try {
      handleChessDrawAccept(fakeSocket as any, { duelId }, handlerDeps);
    } catch (err) {
      this.state.wsMessages.push({
        type: 'chess:error',
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  },
);

// ── Chess cross-player commands (P1/P2 specific) ─────────────────────

/** When P1 (white) resigns a chess game via WS handler. */
When(
  /el jugador P1 se rinde/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }

    const duelId = (this.state.chessGameState.duelId?.toString?.()) ?? '';
    if (!duelId) {
      throw new Error('No active chess game duelId — expected a "un duelo Chess activo" Given step');
    }

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    // P1 = white = player1 address
    const address = this.state.player1?.address ?? ('0x' + 'aa'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    try {
      handleChessResign(fakeSocket as any, { duelId }, handlerDeps);
    } catch (err) {
      this.state.wsMessages.push({
        type: 'chess:error',
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  },
);

/** When P1 (white) offers a draw in a chess game. */
When(
  /P1 envia draw_offer/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }

    const duelId = (this.state.chessGameState.duelId?.toString?.()) ?? '';
    if (!duelId) {
      throw new Error('No active chess game duelId — expected a "un duelo Chess activo" Given step');
    }

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    // P1 = white = player1 address
    const address = this.state.player1?.address ?? ('0x' + 'aa'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    try {
      handleChessDrawOffer(fakeSocket as any, { duelId }, handlerDeps);
    } catch (err) {
      this.state.wsMessages.push({
        type: 'chess:error',
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  },
);

/** When P2 (black) accepts a draw offer in a chess game. */
When(
  /P2 acepta el draw_offer \(draw_accept\)/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }

    const duelId = (this.state.chessGameState.duelId?.toString?.()) ?? '';
    if (!duelId) {
      throw new Error('No active chess game duelId — expected a "un duelo Chess activo" Given step');
    }

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    // P2 = black = player2 address
    const address = this.state.player2?.address ?? ('0x' + 'bb'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    try {
      handleChessDrawAccept(fakeSocket as any, { duelId }, handlerDeps);
    } catch (err) {
      this.state.wsMessages.push({
        type: 'chess:error',
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  },
);

/**
 * When P2 rejects a draw offer — no production handler exists.
 * The game remains active; only state verification is needed.
 */
When(
  /P2 rechaza el draw_offer \(draw_reject\)/,
  function (this: BDDWorld) {
    // No production handler for draw reject. The game state should
    // remain active (verified in Then steps).
    // The chessManager still has the draw offer recorded.
    const cs = this.state as Record<string, unknown>;
    cs._drawRejected = true;
  },
);

/** When P2 (black) offers a draw in a chess game. */
When(
  /P2 envia draw_offer/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }

    const duelId = (this.state.chessGameState.duelId?.toString?.()) ?? '';
    if (!duelId) {
      throw new Error('No active chess game duelId — expected a "un duelo Chess activo" Given step');
    }

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    // P2 = black = player2 address
    const address = this.state.player2?.address ?? ('0x' + 'bb'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    try {
      handleChessDrawOffer(fakeSocket as any, { duelId }, handlerDeps);
    } catch (err) {
      this.state.wsMessages.push({
        type: 'chess:error',
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  },
);

/**
 * When P1 (white) tries to accept P2's draw offer (cross-accept).
 * Should fail because only the offerer can accept.
 */
When(
  /P1 intenta aceptar el draw_offer \(draw_accept\)/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }

    const duelId = (this.state.chessGameState.duelId?.toString?.()) ?? '';
    if (!duelId) {
      throw new Error('No active chess game duelId — expected a "un duelo Chess activo" Given step');
    }

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    // P1 = white = player1 address (trying to accept P2's offer)
    const address = this.state.player1?.address ?? ('0x' + 'aa'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    try {
      handleChessDrawAccept(fakeSocket as any, { duelId }, handlerDeps);
      // If no error, store that the accept succeeded (unexpected)
      this.state.wsMessages.push({
        type: 'chess:draw_accept',
        payload: { duelId, accepted: true },
      });
    } catch (err) {
      // Expected: no_draw_offer error because P2 offered, not P1
      this.state.wsMessages.push({
        type: 'chess:error',
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  },
);

/** When P1 (white) resigns first in a chess game. */
When(
  /P1 se rinde primero/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }

    const duelId = (this.state.chessGameState.duelId?.toString?.()) ?? '';
    if (!duelId) {
      throw new Error('No active chess game duelId — expected a "un duelo Chess activo" Given step');
    }

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    // P1 = white = player1 address
    const address = this.state.player1?.address ?? ('0x' + 'aa'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    try {
      handleChessResign(fakeSocket as any, { duelId }, handlerDeps);
    } catch (err) {
      this.state.wsMessages.push({
        type: 'chess:error',
        payload: { error: err instanceof Error ? err.message : String(err) },
      });
    }
  },
);

/**
 * When P2 (black) resigns second (after P1 already resigned).
 * Should be ignored since the game is already ended.
 */
When(
  /P2 se rinde segundos \(despues de P1\)/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }

    const duelId = (this.state.chessGameState.duelId?.toString?.()) ?? '';
    if (!duelId) {
      throw new Error('No active chess game duelId — expected a "un duelo Chess activo" Given step');
    }

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    // P2 = black = player2 address
    const address = this.state.player2?.address ?? ('0x' + 'bb'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    try {
      handleChessResign(fakeSocket as any, { duelId }, handlerDeps);
      // If no error, the game is still active (unexpected)
    } catch (err) {
      // Expected: game_not_active error since P1 already resigned
      // This is fine — the second resign is ignored.
    }
  },
);

// ── Pong commands (T19 → T20) ────────────────────────────────────────────────

/** When the player moves paddle in a Pong game. */
When(
  /el jugador mueve paddle a (\d+) en el duelo "([^"]*)"$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }
    const paddleY = parseInt(RegExp.$1, 10);
    const duelId = RegExp.$2;
    // Use a mock sequence number (50+ increments the previous one)
    const lastSeq = (this as any).state.pongPaddleSeqCounter ?? 0;
    (this as any).state.pongPaddleSeqCounter = lastSeq + 50;

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    const address = this.state.player1?.address ?? ('0x' + '00'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    const nowNs = BigInt(Date.now()) * 1_000_000n;
    (async () => {
      try {
        await handlePongPaddleInput(fakeSocket as any, { duelId, sequenceNumber: lastSeq + 50, paddleY }, handlerDeps);
      } catch (err) {
        this.state.wsMessages.push({
          type: 'pong:error',
          payload: { error: err instanceof Error ? err.message : String(err) },
        });
      }
    })();
  },
);

/** When the player resigns in a Pong game. */
When(
  /el jugador abandona en el duelo "([^"]*)"$/,
  function (this: BDDWorld) {
    const worker = this.state.worker;
    if (!worker) {
      throw new Error('BDD worker not booted');
    }
    const duelId = RegExp.$1;

    const fakeSocket = createFakeSocket();
    const handlerDeps = buildHandlerDeps(worker);

    const address = this.state.player1?.address ?? ('0x' + '00'.repeat(20)) as `0x${string}`;
    handlerDeps.sessions.register(address, fakeSocket as any);

    (async () => {
      try {
        await handlePongResign(fakeSocket as any, { duelId }, handlerDeps);
      } catch (err) {
        this.state.wsMessages.push({
          type: 'pong:error',
          payload: { error: err instanceof Error ? err.message : String(err) },
        });
      }
    })();
  },
);

// ── Queue join with explicit tier/gameType ──────────────────────────────────

/** When the player joins a queue with explicit tier and game type. */
When(
  /se une a la cola "([^"]*)" para "([^"]*)"$/,
  function (this: BDDWorld) {
    // Legacy step — keep it for existing scenarios
    this.state.wsMessages.push({
      type: 'ws:join_queue',
      payload: { playerId: this.state.player1?.address ?? 'unknown' },
    });
  },
);