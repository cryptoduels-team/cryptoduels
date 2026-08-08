/**
 * bot-consent-wiring — `buildConsentDeps` integration tests.
 *
 * Closes 3 SDD task gaps from PR-B:
 *   - T15: balance re-validation at accept time
 *   - T23: race "human re-joins between offer and accept"
 *   - T14: NEVER-PAUSE invariant — consent state is per-address, does not
 *          block other players' queue actions
 */

import { TIERS } from '@cryptoduels/shared/src/constants/tiers.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, PLAYER_B } from '../__tests__/factories/constants.js';
import type { Config } from '../config.js';
import type { DuelCreator } from '../duels/creator.js';
import type { ISessionManager } from '../infra/interfaces.js';
import type { BotDeps } from './bot.js';
import { acceptBotMatch, cancelAllOffers, hasPendingOffer, offerBotMatch } from './bot-consent.js';
import { buildConsentDeps } from './bot-consent-wiring.js';
import { MatchmakingQueue } from './queue.js';

vi.mock('../logger.js', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const GAME: GameType = 0;
const TIER = 1;
const TIER_AMOUNT = TIERS.find((t) => t.id === TIER)?.entryAmount;

function makeBotDeps(
  overrides: Partial<{
    matchmaking: MatchmakingQueue;
    notifyPlayer: ReturnType<typeof vi.fn>;
    readContract: ReturnType<typeof vi.fn>;
    duelCreator: DuelCreator;
  }> = {},
): BotDeps {
  const matchmaking = overrides.matchmaking ?? new MatchmakingQueue();
  const sessions: ISessionManager = {
    register: vi.fn(),
    remove: vi.fn(),
    get: vi.fn().mockReturnValue(undefined),
    notifyPlayer: overrides.notifyPlayer ?? vi.fn().mockReturnValue(true),
    notifyPlayers: vi.fn(),
    get onlineCount() {
      return 0;
    },
    values: vi.fn().mockReturnValue([].values()),
    entries: vi.fn().mockReturnValue([].entries()),
    closeAll: vi.fn(),
  } as unknown as ISessionManager;

  return {
    matchmaking,
    duelCreator:
      overrides.duelCreator ??
      ({
        createDuel: vi.fn().mockResolvedValue('0xtxhash'),
      } as unknown as DuelCreator),
    sessions,
    publicClient: {
      readContract: overrides.readContract ?? vi.fn().mockResolvedValue(TIER_AMOUNT! * 10n),
    } as unknown as BotDeps['publicClient'],
    config: {
      vaultAddress: '0xVault00000000000000000000000000000000000',
      botAddress: '0xBot00000000000000000000000000000000000000',
      botEnabled: false, // Disable bot pre-checks so executeBotMatch short-circuits clean.
      botConsentTimeoutMs: 10_000,
      botMatchDelayMs: 5_000,
    } as unknown as Config,
    bus: undefined,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cancelAllOffers();
  vi.useRealTimers();
});

describe('bot-consent-wiring · buildConsentDeps', () => {
  // ── T23: race re-join between offer and accept ─────────────────────────
  it('CW.T23 — race re-join: accept removes any current entry then re-adds to offered bucket', async () => {
    const matchmaking = new MatchmakingQueue();
    const deps = makeBotDeps({ matchmaking });
    const consentDeps = buildConsentDeps(deps);

    // Initial: A is in tier 1, game 0 (the offered bucket).
    await matchmaking.addPlayer(PLAYER_A, TIER, GAME);
    await offerBotMatch(PLAYER_A, TIER, GAME, consentDeps);

    // Race: A re-joins a DIFFERENT bucket (tier 2, game 1) during the offer window.
    await matchmaking.addPlayer(PLAYER_A, 2, 1 as GameType);
    expect(await matchmaking.isInQueue(PLAYER_A)).toBe(true);

    // A accepts the original offer.
    await acceptBotMatch(PLAYER_A, consentDeps);

    // The consent path wins: A is now in the OFFERED bucket (tier 1, game 0),
    // not the rogue tier 2/game 1 entry. Verified via getPlayerQueueInfo.
    const info = await matchmaking.getPlayerQueueInfo(PLAYER_A);
    expect(info).toMatchObject({ tierId: TIER, gameType: GAME });
  });

  // ── T15: balance re-validation at accept time ──────────────────────────
  it('CW.T15 — accept fails cleanly when balance dropped below tier entry during offer window', async () => {
    const matchmaking = new MatchmakingQueue();
    // Accept-time re-validation reads vault.balances → returns dust. Offer
    // dispatch itself does not call readContract (no on-chain calls in
    // offerBotMatch), so a single mock resolves all subsequent reads.
    const readContract = vi.fn().mockResolvedValue(0n);
    const notifyPlayer = vi.fn().mockReturnValue(true);

    const deps = makeBotDeps({ matchmaking, readContract, notifyPlayer });
    const consentDeps = buildConsentDeps(deps);

    await matchmaking.addPlayer(PLAYER_A, TIER, GAME);
    await offerBotMatch(PLAYER_A, TIER, GAME, consentDeps);

    notifyPlayer.mockClear();

    await acceptBotMatch(PLAYER_A, consentDeps);

    // Re-validation failed: player is NOT re-added to the queue and
    // receives INSUFFICIENT_BALANCE error.
    expect(await matchmaking.isInQueue(PLAYER_A)).toBe(false);
    const errorCalls = notifyPlayer.mock.calls.filter(
      ([, msg]) => (msg as ServerMessage).type === 'error',
    );
    expect(errorCalls).toHaveLength(1);
    const errorPayload = (errorCalls[0]?.[1] as ServerMessage & { type: 'error' }).payload;
    expect(errorPayload.code).toBe('INSUFFICIENT_BALANCE');
  });

  it('CW.T15 — accept proceeds when balance is sufficient at accept time', async () => {
    const matchmaking = new MatchmakingQueue();
    const readContract = vi.fn().mockResolvedValue(TIER_AMOUNT! * 10n);
    const deps = makeBotDeps({ matchmaking, readContract });
    const consentDeps = buildConsentDeps(deps);

    await matchmaking.addPlayer(PLAYER_A, TIER, GAME);
    await offerBotMatch(PLAYER_A, TIER, GAME, consentDeps);

    await acceptBotMatch(PLAYER_A, consentDeps);

    // Player IS re-added to the offered bucket (executeBotMatch runs with
    // botEnabled=false so it short-circuits after addPlayer succeeds; the
    // key assertion is the player landed back in the queue, not the bot
    // pairing details — those have separate test coverage).
    expect(await matchmaking.isInQueue(PLAYER_A)).toBe(true);
  });

  // ── T14: NEVER-PAUSE — consent state is per-address ────────────────────
  it('CW.T14 — pending offer for player A does not block player B queue actions', async () => {
    const matchmaking = new MatchmakingQueue();
    const deps = makeBotDeps({ matchmaking });
    const consentDeps = buildConsentDeps(deps);

    await matchmaking.addPlayer(PLAYER_A, TIER, GAME);
    await offerBotMatch(PLAYER_A, TIER, GAME, consentDeps);

    expect(hasPendingOffer(PLAYER_A)).toBe(true);
    expect(hasPendingOffer(PLAYER_B)).toBe(false);

    // B can join, query, and leave the queue independently while A's offer is pending.
    const addResult = await matchmaking.addPlayer(PLAYER_B, TIER, GAME);
    expect(addResult.success).toBe(true);
    expect(await matchmaking.isInQueue(PLAYER_B)).toBe(true);

    const removed = await matchmaking.removePlayer(PLAYER_B);
    expect(removed).toBe(true);
    expect(await matchmaking.isInQueue(PLAYER_B)).toBe(false);

    // A's offer state is untouched by B's actions.
    expect(hasPendingOffer(PLAYER_A)).toBe(true);
  });
});
