import type { ServerMessage } from '@cryptoduels/shared/src/types/message';
import { describe, expect, it } from 'vitest';
import { shouldDeferAck } from '@/ws/state/ack-disposition';
import { type GameState, INITIAL_GAME_STATE } from '@/ws/state/game-state';

const DUEL = '43';
const PRIOR = '42';

function stateIn(matchPhase: GameState['matchPhase'], lastDuelId: string | null = null): GameState {
  return { ...INITIAL_GAME_STATE, matchPhase, lastDuelId };
}

function gameStart(type: 'chess:game_start' | 'pong:game_start', duelId: string): ServerMessage {
  if (type === 'chess:game_start') {
    return {
      type,
      correlationId: 'c1',
      payload: {
        duelId,
        color: 'white',
        opponentAddress: '0x1111111111111111111111111111111111111111',
        timeMs: 600000,
      },
    };
  }
  // Minimal pong:game_start — the classifier only reads `type` + `payload.duelId`.
  return { type, correlationId: 'c1', payload: { duelId } } as unknown as ServerMessage;
}

describe('shouldDeferAck', () => {
  it('AD.1 — APPLIED (next !== prev) is never deferred', () => {
    const prev = stateIn('searching');
    const next = stateIn('matched');
    expect(shouldDeferAck(prev, gameStart('chess:game_start', DUEL), next)).toBe(false);
  });

  it('AD.2 — chess:game_start dropped while pending (too early) → DEFER', () => {
    const prev = stateIn('pending');
    expect(shouldDeferAck(prev, gameStart('chess:game_start', DUEL), prev)).toBe(true);
  });

  it('AD.3 — pong:game_start dropped while searching → DEFER', () => {
    const prev = stateIn('searching');
    expect(shouldDeferAck(prev, gameStart('pong:game_start', DUEL), prev)).toBe(true);
  });

  it('AD.4 — game_start dropped while idle with no prior duel → DEFER', () => {
    const prev = stateIn('idle', null);
    expect(shouldDeferAck(prev, gameStart('chess:game_start', DUEL), prev)).toBe(true);
  });

  it('AD.5 — game_start dropped in a POST-match phase (resolved) is stale → ACK', () => {
    const prev = stateIn('resolved', PRIOR);
    expect(shouldDeferAck(prev, gameStart('chess:game_start', DUEL), prev)).toBe(false);
  });

  it('AD.6 — game_start dropped while matched-for-another-duel is stale → ACK', () => {
    const prev = stateIn('matched');
    expect(shouldDeferAck(prev, gameStart('pong:game_start', DUEL), prev)).toBe(false);
  });

  it('AD.7 — REPLAY: game_start whose duelId is the just-resolved duel → ACK', () => {
    const prev = stateIn('searching', PRIOR);
    expect(shouldDeferAck(prev, gameStart('chess:game_start', PRIOR), prev)).toBe(false);
  });

  it('AD.8 — a non-game_start same-ref drop is ABSORBED → ACK', () => {
    const prev = stateIn('matched');
    const queueJoined: ServerMessage = {
      type: 'queue:joined',
      correlationId: 'c2',
      payload: { tier: 1, position: 1 },
    };
    expect(shouldDeferAck(prev, queueJoined, prev)).toBe(false);
  });

  it('AD.9 — pong:score_update (subscriber-bound, reducer same-ref) → ACK', () => {
    const prev = stateIn('matched');
    const scoreUpdate = {
      type: 'pong:score_update',
      correlationId: 'c3',
      payload: { duelId: DUEL, p1: 1, p2: 0 },
    } as unknown as ServerMessage;
    expect(shouldDeferAck(prev, scoreUpdate, prev)).toBe(false);
  });

  it('AD.10 — malformed game_start (duelId missing) in pre-match is ABSORBED → ACK', () => {
    // A game_start without a valid duelId can never be buffered against a real
    // duel, so deferring it would retry forever. Absorb (ack) instead.
    const prev = stateIn('idle', null);
    const malformed = {
      type: 'chess:game_start',
      correlationId: 'c4',
      payload: {
        color: 'white',
        opponentAddress: '0x1111111111111111111111111111111111111111',
        timeMs: 600000,
      },
    } as unknown as ServerMessage;
    expect(shouldDeferAck(prev, malformed, prev)).toBe(false);
  });

  it('AD.11 — malformed game_start (empty duelId) in pre-match is ABSORBED → ACK', () => {
    const prev = stateIn('searching', null);
    expect(shouldDeferAck(prev, gameStart('pong:game_start', ''), prev)).toBe(false);
  });
});
