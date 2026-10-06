/**
 * OrphanHandler unit tests — manages disconnected players in active chess games.
 *
 * Tests cover: disconnect tracking, reconnect cancellation, grace expiry
 * (single and both players), cancelForGame, and shutdown cleanup.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B, PLAYER_C } from '../__tests__/factories/constants.js';
import { OrphanHandler } from './orphan-handler.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

afterEach(() => {
  vi.useRealTimers();
});

const DUEL_ID = 1n;
const GRACE_MS = 30_000;

function mockManager(opts?: { gameExists?: boolean }) {
  const game = {
    duelId: DUEL_ID,
    whiteAddress: PLAYER_A,
    blackAddress: PLAYER_B,
    status: 'active' as const,
  };

  return {
    activeGameIds: vi.fn().mockReturnValue([DUEL_ID]),
    getGame: vi.fn().mockReturnValue(opts?.gameExists === false ? undefined : game),
    handleResign: vi.fn(),
    handleDrawOffer: vi.fn(),
    handleDrawAccept: vi.fn(),
    game,
  };
}

describe('OrphanHandler', () => {
  let manager: ReturnType<typeof mockManager>;
  let handler: OrphanHandler;

  beforeEach(() => {
    vi.useFakeTimers();
    manager = mockManager();
    handler = new OrphanHandler(
      manager as unknown as import('./game-manager.js').ChessGameManager,
      GRACE_MS,
    );
  });

  it('handleDisconnect starts grace timer for player in active game', async () => {
    handler.handleDisconnect(PLAYER_A);

    // Before grace expires, no resign
    await vi.advanceTimersByTimeAsync(GRACE_MS - 1_000);
    expect(manager.handleResign).not.toHaveBeenCalled();

    // After grace expires, resign triggered
    await vi.advanceTimersByTimeAsync(2_000);
    expect(manager.handleResign).toHaveBeenCalledWith(DUEL_ID, PLAYER_A);
  });

  it('handleDisconnect is no-op for player not in any game', () => {
    manager.activeGameIds.mockReturnValue([DUEL_ID]);
    // getGame returns game but PLAYER_C is not white or black
    manager.getGame.mockReturnValue({
      ...manager.game,
      whiteAddress: PLAYER_A,
      blackAddress: PLAYER_B,
    });

    // PLAYER_C is not in any game
    handler.handleDisconnect(PLAYER_C);

    // No timer should be set; advancing time should trigger nothing
    vi.advanceTimersByTime(GRACE_MS + 1_000);
    expect(manager.handleResign).not.toHaveBeenCalled();
  });

  it('handleDisconnect is idempotent — second call ignored', async () => {
    handler.handleDisconnect(PLAYER_A);
    handler.handleDisconnect(PLAYER_A); // should be ignored

    await vi.advanceTimersByTimeAsync(GRACE_MS + 1_000);

    // Only one resign, not two
    expect(manager.handleResign).toHaveBeenCalledTimes(1);
  });

  it('handleReconnect cancels grace timer', async () => {
    handler.handleDisconnect(PLAYER_A);
    handler.handleReconnect(PLAYER_A);

    await vi.advanceTimersByTimeAsync(GRACE_MS + 1_000);

    expect(manager.handleResign).not.toHaveBeenCalled();
  });

  it('handleReconnect is no-op if player was not disconnected', () => {
    // Should not throw
    expect(() => handler.handleReconnect(PLAYER_A)).not.toThrow();
  });

  it('grace expired with one player disconnected triggers handleResign', async () => {
    handler.handleDisconnect(PLAYER_A);

    await vi.advanceTimersByTimeAsync(GRACE_MS + 1_000);

    expect(manager.handleResign).toHaveBeenCalledWith(DUEL_ID, PLAYER_A);
  });

  it('grace expired with BOTH players disconnected triggers draw', async () => {
    handler.handleDisconnect(PLAYER_A);
    handler.handleDisconnect(PLAYER_B);

    // Advance past grace — first timer fires and detects both disconnected
    await vi.advanceTimersByTimeAsync(GRACE_MS + 1_000);

    // Draw: handleDrawOffer + handleDrawAccept (or auto-accept)
    expect(manager.handleDrawOffer).toHaveBeenCalledWith(DUEL_ID, PLAYER_A);
    // handleResign should NOT have been called for a both-disconnected scenario
    expect(manager.handleResign).not.toHaveBeenCalled();
  });

  it('cancelForGame cancels all timers for specific game', async () => {
    handler.handleDisconnect(PLAYER_A);

    handler.cancelForGame(DUEL_ID);

    await vi.advanceTimersByTimeAsync(GRACE_MS + 1_000);

    expect(manager.handleResign).not.toHaveBeenCalled();
  });

  it('shutdown cancels all timers', async () => {
    handler.handleDisconnect(PLAYER_A);
    handler.handleDisconnect(PLAYER_B);

    handler.shutdown();

    await vi.advanceTimersByTimeAsync(GRACE_MS + 1_000);

    expect(manager.handleResign).not.toHaveBeenCalled();
    expect(manager.handleDrawOffer).not.toHaveBeenCalled();
  });
});
