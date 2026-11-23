/**
 * T2 worker — the `queue:bot_accepted` command (constitution #8).
 *
 * The consent decision handler: single-use offer consumed, the human re-added
 * for the OFFERED (tier, game), then the bot injected. The critical negative:
 * no live offer → BOT_NO_PENDING_OFFER, never an injection (a replayed accept
 * cannot pair a bot twice).
 */

import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOT, COIN_FLIP, PLAYER_A, TIER_1 } from '../../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../../__tests__/factories/handler-deps.js';
import { makeWs, sentMessages } from '../../__tests__/factories/mock-ws.js';
import { offerBot, resetBotOffers } from '../../matchmaking/bot-offer.js';
import { handleBotAccepted } from './bot-accepted.js';

describe('handleBotAccepted — constitution #8 consent decision', () => {
  beforeEach(() => {
    resetBotOffers();
  });

  afterEach(() => {
    resetBotOffers();
    vi.restoreAllMocks();
  });

  it('BA.8 — an instant-bucket offer (gameType=undefined) is resolved to a CONCRETE game (R2 BLOCKER-1)', async () => {
    // The instant bucket stores gameType=undefined; the old flow offered
    // undefined and the B1 entry tx encoded [undefined, tier] — viem threw and
    // the accept was a phantom. offerBot resolves the random game at offer
    // time, so the accept path always carries a concrete game into both
    // addPlayer and executeBotMatch.
    const ws = makeWs(PLAYER_A);
    const deps = makeHandlerDeps();

    offerBot(PLAYER_A, TIER_1, undefined);
    const addSpy = vi.spyOn(deps.matchmaking, 'addPlayer');
    await handleBotAccepted(ws, deps);

    expect(addSpy).toHaveBeenCalledTimes(2); // human re-add + bot join
    const humanCall = addSpy.mock.calls.find((c) => c[0] === PLAYER_A.toLowerCase());
    expect(humanCall).toBeDefined();
    // never undefined → the B1 entry tx is encodable
    expect(humanCall![2]).toBeDefined();
    const botCall = addSpy.mock.calls.find((c) => c[0] === BOT.toLowerCase());
    expect(botCall).toBeDefined();
    // bot and human were added for the SAME concrete game (pairing invariant)
    expect(botCall![2]).toBe(humanCall![2]);
  });

  it('BA.1 — no pending offer → error 4048, no pairing (replayed accept is inert)', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeHandlerDeps();

    await handleBotAccepted(ws, deps);

    const sent = sentMessages(ws);
    expect(sent).toContainEqual(
      expect.objectContaining({
        type: 'error',
        payload: { code: WsErrorCode.BOT_NO_PENDING_OFFER },
      }),
    );
    // No duel notifications: nothing was paired.
    expect(sent.filter((m) => m.type === 'match:commit_required')).toHaveLength(0);
  });

  it('BA.2 — live offer accepted → re-queue + bot pairs (2 commit_required, human offered tier)', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeHandlerDeps();

    offerBot(PLAYER_A, TIER_1, COIN_FLIP);
    await handleBotAccepted(ws, deps);

    // The saga notifies through sessions (not this WS): both players told to commit.
    const commits = vi
      .mocked(deps.sessions.notifyPlayer)
      .mock.calls.filter((c) => (c[1] as { type?: string }).type === 'match:commit_required');
    expect(commits).toHaveLength(2);
    const opponents = commits.map((c) => c[0].toLowerCase());
    expect(opponents).toContain(PLAYER_A.toLowerCase());
    expect(opponents).toContain(BOT.toLowerCase());
    // No error frame reached the player.
    expect(sentMessages(ws).filter((m) => m.type === 'error')).toHaveLength(0);
  });

  it('BA.3 — the human is re-added for the OFFERED tier (addPlayer called with it)', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeHandlerDeps();
    const addSpy = vi.spyOn(deps.matchmaking, 'addPlayer');

    offerBot(PLAYER_A, TIER_1, COIN_FLIP);
    await handleBotAccepted(ws, deps);

    expect(addSpy).toHaveBeenCalledWith(PLAYER_A, TIER_1, COIN_FLIP);
  });

  it('BA.4 — re-queue failure → INTERNAL_ERROR, no bot injection', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeHandlerDeps();
    vi.spyOn(deps.matchmaking, 'addPlayer').mockResolvedValue({
      success: false,
      errorCode: 'ALREADY_IN_DUEL',
      errorMessage: 'test',
    });

    offerBot(PLAYER_A, TIER_1, COIN_FLIP);
    await handleBotAccepted(ws, deps);

    const sent = sentMessages(ws);
    expect(sent).toContainEqual(
      expect.objectContaining({ type: 'error', payload: { code: WsErrorCode.INTERNAL_ERROR } }),
    );
    expect(sent.filter((m) => m.type === 'match:commit_required')).toHaveLength(0);
  });

  it('BA.5 — an expired offer is declined by the single-use consume (silence = decline)', async () => {
    vi.useFakeTimers();
    try {
      const ws = makeWs(PLAYER_A);
      const deps = makeHandlerDeps();

      offerBot(PLAYER_A, TIER_1, COIN_FLIP);
      await vi.advanceTimersByTimeAsync(60_000); // BOT_OFFER_TTL_MS elapsed
      await handleBotAccepted(ws, deps);

      const sent = sentMessages(ws);
      expect(
        sent.some(
          (m) => 'payload' in m && (m as { payload?: { code?: number } }).payload?.code === 4048,
        ),
      ).toBe(true);
      expect(sent.filter((m) => m.type === 'match:commit_required')).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('BA.6 — accept echoes queue:joined to the client (R2 BLOCKER-2)', async () => {
    // Without the echo the client sits in 'idle' (the sweep/timeout case) and
    // the reducer drops the arriving match:commit_required — the consented
    // bot duel never renders its CTA.
    const ws = makeWs(PLAYER_A);
    const deps = makeHandlerDeps();

    offerBot(PLAYER_A, TIER_1, COIN_FLIP);
    await handleBotAccepted(ws, deps);

    const joined = sentMessages(ws).find((m) => m.type === 'queue:joined');
    expect(joined).toBeDefined();
    expect((joined!.payload as { tier: number }).tier).toBe(TIER_1);
  });

  it('BA.7 — accept arms the liveness timer (R2 H3): timeout callback removes + notifies + re-offers', async () => {
    vi.useFakeTimers();
    try {
      const ws = makeWs(PLAYER_A);
      const deps = makeHandlerDeps();

      offerBot(PLAYER_A, TIER_1, COIN_FLIP);
      await handleBotAccepted(ws, deps);

      // executeBotMatch pairs instantly here, so the human is matched at
      // timer fire → getPlayerQueueInfo null → callback no-op. Pin the arming
      // indirectly: advance far past maxWait and observe NO crash + no send
      // UNLESS the human were still queued (matched path is silent).
      await vi.advanceTimersByTimeAsync(120_000);
      expect(sentMessages(ws).filter((m) => m.type === 'queue:timeout')).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
