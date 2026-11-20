import { describe, expect, it } from 'vitest';
import type { MatchResult } from '../../infra/interfaces.js';
import { PENDING_MATCH_TTL_MS } from '../../matchmaking/pending-match.js';
import { proposeCommit } from './propose-commit.js';

const A = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as const;
const B = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as const;

function match(overrides: Partial<MatchResult> = {}): MatchResult {
  return { player1: A, player2: B, tierId: 2, gameType: 3, ...overrides } as MatchResult;
}

function recorder() {
  const sent: Array<{
    address: string;
    message: { type: string; payload: Record<string, unknown> };
  }> = [];
  return {
    sent,
    deps: {
      notifyPlayer: (address: `0x${string}`, message: unknown) => {
        sent.push({
          address,
          message: message as { type: string; payload: Record<string, unknown> },
        });
        return true;
      },
    },
  };
}

describe('proposeCommit — the pairing proposes, never signs', () => {
  it('tells both players to commit and nobody is left waiting silently', () => {
    const { deps, sent } = recorder();
    proposeCommit(match(), deps as never);

    expect(sent).toHaveLength(2);
    expect(sent.map((s) => s.address).sort()).toEqual([A, B].sort());
    expect(sent.every((s) => s.message.type === 'match:commit_required')).toBe(true);
  });

  it('gives the longer-waiting player the creator role (player1 is the older queue entry)', () => {
    const { deps, sent } = recorder();
    proposeCommit(match(), deps as never);

    const toA = sent.find((s) => s.address === A);
    const toB = sent.find((s) => s.address === B);
    expect(toA?.message.payload.role).toBe('creator');
    expect(toB?.message.payload.role).toBe('joiner');
  });

  it('each player is told who their opponent is, so the UI never has to guess', () => {
    const { deps, sent } = recorder();
    proposeCommit(match(), deps as never);

    expect(sent.find((s) => s.address === A)?.message.payload.opponent).toBe(B);
    expect(sent.find((s) => s.address === B)?.message.payload.opponent).toBe(A);
  });

  it('carries both the absolute deadline and the relative alias during the alias window', () => {
    const { deps, sent } = recorder();
    const before = Math.floor(Date.now() / 1000);
    proposeCommit(match(), deps as never);
    const after = Math.floor(Date.now() / 1000);
    const windowSec = PENDING_MATCH_TTL_MS / 1000;

    for (const s of sent) {
      // Pre-L20 clients still read the relative alias: the worker ships both
      // fields for the whole alias window, so neither version renders NaN.
      expect(s.message.payload.expiresInMs).toBe(PENDING_MATCH_TTL_MS);
      // Server-clock absolute deadline (unix seconds): now + commit window.
      const expiresAt = s.message.payload.expiresAt;
      expect(typeof expiresAt).toBe('number');
      expect(Number.isInteger(expiresAt as number)).toBe(true);
      expect(expiresAt).toBeGreaterThanOrEqual(before + windowSec);
      expect(expiresAt).toBeLessThanOrEqual(after + windowSec);
    }
  });

  it('is not a duel: the type is never match:found', () => {
    // Property #7: only a confirmed on-chain DuelCreated may claim a duel exists.
    const { deps, sent } = recorder();
    proposeCommit(match(), deps as never);

    expect(sent.some((s) => s.message.type === 'match:found')).toBe(false);
  });

  it('keeps the concrete game type of the pair, including instant-bucket resolution', () => {
    const { deps, sent } = recorder();
    proposeCommit(match({ gameType: 2 }), deps as never);

    expect(sent.every((s) => s.message.payload.gameType === 2)).toBe(true);
  });

  it('a player whose socket is gone does not stop the other from being told', () => {
    const sent: string[] = [];
    const deps = {
      notifyPlayer: (address: `0x${string}`) => {
        if (address === A) throw new Error('socket closed');
        sent.push(address);
        return true;
      },
    };

    expect(() => proposeCommit(match(), deps as never)).not.toThrow();
    expect(sent).toEqual([B]);
  });
});
