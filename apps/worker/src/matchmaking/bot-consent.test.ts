/**
 * Bot consent flow unit tests — Property #8 (MATCHMAKING-CONSTITUTION).
 *
 * Verifies: offer dispatch + atomic exit, idempotency, accept happy path,
 * decline (explicit + silence timeout), late accept after timeout, inspection
 * API, graceful shutdown.
 */
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import {
  acceptBotMatch,
  type ConsentDeps,
  cancelAllOffers,
  declineBotMatch,
  getPendingOffersCount,
  hasPendingOffer,
  offerBotMatch,
} from './bot-consent.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

// ── Helpers ────────────────────────────────────────────────────────────

const TIER = 1;
const GAME: GameType = 0;
const OFFER_TIMEOUT_MS = 10_000;

/**
 * Concrete shape so tests can read `.mock.calls` after dispatching — the
 * underlying ConsentDeps fields are functions, vi.fn() produces a Mock that
 * is structurally assignable to those signatures. Returning `ConsentDeps`
 * directly would erase the `.mock` surface, so we widen by intersection.
 */
type ConsentDepsWithMocks = ConsentDeps & {
  notifyPlayer: ReturnType<typeof vi.fn>;
  onAccept: ReturnType<typeof vi.fn>;
  removePlayer: ReturnType<typeof vi.fn>;
};

function makeDeps(
  overrides: Partial<{
    notifyPlayer: ReturnType<typeof vi.fn>;
    onAccept: ReturnType<typeof vi.fn>;
    removePlayer: ReturnType<typeof vi.fn>;
  }> = {},
): ConsentDepsWithMocks {
  return {
    notifyPlayer: overrides.notifyPlayer ?? vi.fn().mockReturnValue(true),
    onAccept: overrides.onAccept ?? vi.fn().mockResolvedValue(undefined),
    removePlayer: overrides.removePlayer ?? vi.fn().mockResolvedValue(true),
    timeoutMs: OFFER_TIMEOUT_MS,
  } as ConsentDepsWithMocks;
}

// ── Setup ──────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cancelAllOffers();
  vi.useRealTimers();
});

// ── Tests ──────────────────────────────────────────────────────────────

describe('bot-consent', () => {
  it('BC.1 — offerBotMatch dispatches queue:bot_offered and registers entry', async () => {
    const deps = makeDeps();

    await offerBotMatch(PLAYER_A, TIER, GAME, deps);

    expect(deps.removePlayer).toHaveBeenCalledWith(PLAYER_A);
    expect(deps.notifyPlayer).toHaveBeenCalledTimes(1);
    const [addr, msg] = deps.notifyPlayer.mock.calls[0]!;
    expect(addr).toBe(PLAYER_A);
    expect((msg as ServerMessage).type).toBe('queue:bot_offered');
    expect(hasPendingOffer(PLAYER_A)).toBe(true);
    expect(getPendingOffersCount()).toBe(1);
  });

  it('BC.2 — offerBotMatch is idempotent per address (second call is no-op)', async () => {
    const deps = makeDeps();

    await offerBotMatch(PLAYER_A, TIER, GAME, deps);
    await offerBotMatch(PLAYER_A, TIER, GAME, deps);

    expect(deps.notifyPlayer).toHaveBeenCalledTimes(1);
    expect(deps.removePlayer).toHaveBeenCalledTimes(1);
  });

  it('BC.3 — different addresses get separate offers', async () => {
    const deps = makeDeps();

    await offerBotMatch(PLAYER_A, TIER, GAME, deps);
    await offerBotMatch(PLAYER_B, TIER, GAME, deps);

    expect(hasPendingOffer(PLAYER_A)).toBe(true);
    expect(hasPendingOffer(PLAYER_B)).toBe(true);
    expect(getPendingOffersCount()).toBe(2);
  });

  it('BC.4 — acceptBotMatch invokes onAccept with stored (tier, gameType) and clears entry', async () => {
    const deps = makeDeps();
    await offerBotMatch(PLAYER_A, TIER, GAME, deps);

    await acceptBotMatch(PLAYER_A, deps);

    expect(deps.onAccept).toHaveBeenCalledWith(PLAYER_A, TIER, GAME);
    expect(hasPendingOffer(PLAYER_A)).toBe(false);
  });

  it('BC.5 — acceptBotMatch is a no-op when no offer is pending', async () => {
    const deps = makeDeps();

    await acceptBotMatch(PLAYER_A, deps);

    expect(deps.onAccept).not.toHaveBeenCalled();
  });

  it('BC.6 — declineBotMatch clears entry without emitting any message', async () => {
    const deps = makeDeps();
    await offerBotMatch(PLAYER_A, TIER, GAME, deps);
    deps.notifyPlayer.mockClear();

    declineBotMatch(PLAYER_A);

    expect(hasPendingOffer(PLAYER_A)).toBe(false);
    expect(deps.notifyPlayer).not.toHaveBeenCalled();
  });

  it('BC.7 — silence after timeoutMs fires queue:left with reason silence_timeout cleanup', async () => {
    const deps = makeDeps();
    await offerBotMatch(PLAYER_A, TIER, GAME, deps);
    deps.notifyPlayer.mockClear();

    await vi.advanceTimersByTimeAsync(OFFER_TIMEOUT_MS);

    expect(hasPendingOffer(PLAYER_A)).toBe(false);
    expect(deps.notifyPlayer).toHaveBeenCalledTimes(1);
    const [addr, msg] = deps.notifyPlayer.mock.calls[0]!;
    expect(addr).toBe(PLAYER_A);
    expect((msg as ServerMessage).type).toBe('queue:left');
  });

  it('BC.8 — late accept after silence timeout is no-op (entry already cleared)', async () => {
    const deps = makeDeps();
    await offerBotMatch(PLAYER_A, TIER, GAME, deps);
    await vi.advanceTimersByTimeAsync(OFFER_TIMEOUT_MS);

    await acceptBotMatch(PLAYER_A, deps);

    expect(deps.onAccept).not.toHaveBeenCalled();
  });

  it('BC.9 — cancelAllOffers clears every pending entry without firing callbacks', async () => {
    const deps = makeDeps();
    await offerBotMatch(PLAYER_A, TIER, GAME, deps);
    await offerBotMatch(PLAYER_B, TIER, GAME, deps);
    deps.notifyPlayer.mockClear();

    cancelAllOffers();

    expect(getPendingOffersCount()).toBe(0);

    // Advancing past timeout should not trigger any callback
    await vi.advanceTimersByTimeAsync(OFFER_TIMEOUT_MS * 2);
    expect(deps.notifyPlayer).not.toHaveBeenCalled();
  });

  it('BC.10 — queue:bot_offered payload carries tier, gameType, and timeoutMs', async () => {
    const deps = makeDeps();

    await offerBotMatch(PLAYER_A, 3, 2 as GameType, deps);

    const [, msg] = deps.notifyPlayer.mock.calls[0]!;
    expect(msg).toMatchObject({
      type: 'queue:bot_offered',
      payload: {
        tier: 3,
        gameType: 2,
        timeoutMs: OFFER_TIMEOUT_MS,
      },
    });
  });
});
