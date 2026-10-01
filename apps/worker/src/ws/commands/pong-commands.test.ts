/**
 * Pong command handler tests — pong:paddle_input, pong:resign.
 *
 * Mirrors chess-commands.test.ts style. Mocks PongGameManager and asserts
 * lookup, validation, and routing. Game-end is triggered via endGame in the
 * resign path; paddle input routes through handleInput.
 */

import { findMessageOrFail } from '@cryptoduels/shared/testing/find-message';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { findSent, makeWs, sentMessages } from '../../__tests__/factories/mock-ws.js';
import { logger } from '../../logger.js';
import type { HandlerDeps } from '../handlers.js';
import { handlePongPaddleInput } from './pong-input.js';
import { handlePongResign } from './pong-resign.js';

vi.mock('../../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

const DUEL_ID = '42';

function makePongMocks() {
  return {
    pongManager: {
      handleInput: vi.fn(),
      getGameByPlayer: vi.fn(),
      endGame: vi.fn(),
    },
  };
}

function makeGameState(overrides?: Record<string, unknown>) {
  return {
    state: {
      duelId: 42n,
      p1Address: PLAYER_A,
      p2Address: PLAYER_B,
      status: 'active',
      ...overrides,
    },
  };
}

describe('Pong command handlers', () => {
  let pong: ReturnType<typeof makePongMocks>;
  let deps: HandlerDeps;

  beforeEach(() => {
    pong = makePongMocks();
    deps = makeHandlerDeps({
      pongManager: pong.pongManager as unknown as HandlerDeps['pongManager'],
    });
  });

  describe('handlePongPaddleInput', () => {
    it('PP.1 — routes input to manager.handleInput with player slot derived', async () => {
      const ws = makeWs(PLAYER_A);
      pong.pongManager.getGameByPlayer.mockReturnValue(makeGameState());

      await handlePongPaddleInput(ws, { duelId: DUEL_ID, sequenceNumber: 7, paddleY: 250 }, deps);

      expect(pong.pongManager.handleInput).toHaveBeenCalledTimes(1);
      const call = pong.pongManager.handleInput.mock.calls[0];
      expect(call?.[0]).toBe(PLAYER_A);
      const input = call?.[1] as { sequenceNumber: number; paddleY: number; playerSlot: 1 | 2 };
      expect(input.sequenceNumber).toBe(7);
      expect(input.paddleY).toBe(250);
      expect(input.playerSlot).toBe(1);
    });

    it('PP.2 — derives playerSlot=2 when sender is p2', async () => {
      const ws = makeWs(PLAYER_B);
      pong.pongManager.getGameByPlayer.mockReturnValue(makeGameState());

      await handlePongPaddleInput(ws, { duelId: DUEL_ID, sequenceNumber: 1, paddleY: 100 }, deps);

      const input = pong.pongManager.handleInput.mock.calls[0]?.[1] as { playerSlot: 1 | 2 };
      expect(input.playerSlot).toBe(2);
    });

    it('PP.3 — without pongManager sends INTERNAL_ERROR', async () => {
      const ws = makeWs(PLAYER_A);
      const depsNoPong = makeHandlerDeps({ pongManager: undefined });

      await handlePongPaddleInput(
        ws,
        { duelId: DUEL_ID, sequenceNumber: 1, paddleY: 100 },
        depsNoPong,
      );

      const err = findMessageOrFail(sentMessages(ws), 'error');
      expect(err.payload.code).toBe(WsErrorCode.INTERNAL_ERROR);
    });

    it('PP.4 — game not found silently returns (benign race, no sendError)', async () => {
      const ws = makeWs(PLAYER_A);
      pong.pongManager.getGameByPlayer.mockReturnValue(undefined);

      await handlePongPaddleInput(ws, { duelId: DUEL_ID, sequenceNumber: 1, paddleY: 100 }, deps);

      // No error frame — game removal is benign for paddle input (30 Hz fire-and-forget)
      const err = findSent(ws, 'error');
      expect(err).toBeUndefined();
      expect(logger.debug).toHaveBeenCalledWith(
        'pong:input_game_removed',
        expect.objectContaining({ duelId: DUEL_ID }),
      );
      expect(pong.pongManager.handleInput).not.toHaveBeenCalled();
    });

    it('PP.5 — no ws.address returns silently (defense in depth)', async () => {
      const ws = makeWs({ address: undefined });

      await handlePongPaddleInput(ws, { duelId: DUEL_ID, sequenceNumber: 1, paddleY: 100 }, deps);

      expect(pong.pongManager.handleInput).not.toHaveBeenCalled();
      expect(findSent(ws, 'error')).toBeUndefined();
    });
  });

  describe('handlePongResign', () => {
    it('PR.1 — p1 resign calls manager.endGame(game, "p2", "forfeit")', async () => {
      const ws = makeWs(PLAYER_A);
      const game = makeGameState();
      pong.pongManager.getGameByPlayer.mockReturnValue(game);

      await handlePongResign(ws, { duelId: DUEL_ID }, deps);

      expect(pong.pongManager.endGame).toHaveBeenCalledWith(game, 'p2', 'forfeit');
    });

    it('PR.2 — p2 resign calls manager.endGame(game, "p1", "forfeit")', async () => {
      const ws = makeWs(PLAYER_B);
      const game = makeGameState();
      pong.pongManager.getGameByPlayer.mockReturnValue(game);

      await handlePongResign(ws, { duelId: DUEL_ID }, deps);

      expect(pong.pongManager.endGame).toHaveBeenCalledWith(game, 'p1', 'forfeit');
    });

    it('PR.3 — without pongManager sends INTERNAL_ERROR', async () => {
      const ws = makeWs(PLAYER_A);
      const depsNoPong = makeHandlerDeps({ pongManager: undefined });

      await handlePongResign(ws, { duelId: DUEL_ID }, depsNoPong);

      const err = findMessageOrFail(sentMessages(ws), 'error');
      expect(err.payload.code).toBe(WsErrorCode.INTERNAL_ERROR);
    });

    it('PR.4 — game not found sends PONG_GAME_NOT_FOUND', async () => {
      const ws = makeWs(PLAYER_A);
      pong.pongManager.getGameByPlayer.mockReturnValue(undefined);

      await handlePongResign(ws, { duelId: DUEL_ID }, deps);

      const err = findMessageOrFail(sentMessages(ws), 'error');
      expect(err.payload.code).toBe(WsErrorCode.PONG_GAME_NOT_FOUND);
      expect(pong.pongManager.endGame).not.toHaveBeenCalled();
    });
  });
});
