/**
 * The worker used to answer "skill or chance" from its own copy of a list, and the
 * chain answers it from the value frozen on the duel. Those disagreed in production:
 * on Saigon `isSkillGameType(4)` is false, so pong is a chance game on chain while
 * `SKILL_GAME_TYPES` says skill. Nothing errored; the worker simply took a different
 * branch than the contract.
 *
 * These tests pin the precedence: the snapshot wins, the mapping is the legacy
 * fallback, and the local list is a last resort that never overrides either.
 */
import { describe, expect, it } from 'vitest';
import {
  classifyFromSnapshot,
  isSkillGameFromLocalList,
  needsChainLookup,
  SKILL_SNAPSHOT_CHANCE,
  SKILL_SNAPSHOT_SKILL,
  SKILL_SNAPSHOT_UNSET,
  SkillGameTypeCache,
} from './skill-classification.js';

const CHESS = 3;
const PONG = 4;
const LOCAL_LIST = [CHESS, PONG];

/** The chain's answer where the divergence was measured: pong is chance on chain. */
const CHAIN_SAYS: Record<number, boolean> = { [CHESS]: true, [PONG]: false };

function fallback(gameType: number): boolean {
  return isSkillGameFromLocalList(gameType, LOCAL_LIST);
}

describe('skill classification — the snapshot wins', () => {
  it('a duel frozen as skill stays skill even when the mapping now says chance', () => {
    const result = classifyFromSnapshot(SKILL_SNAPSHOT_SKILL, false, fallback, CHESS);

    expect(result.isSkill).toBe(true);
    expect(result.source).toBe('snapshot');
  });

  it('a duel frozen as chance stays chance even when the mapping now says skill', () => {
    const result = classifyFromSnapshot(SKILL_SNAPSHOT_CHANCE, true, fallback, PONG);

    expect(result.isSkill).toBe(false);
    expect(result.source).toBe('snapshot');
  });

  it('the local list never overrides a snapshot — this is the bug that was live', () => {
    // Pong is in the local list as skill, and the chain froze the duel as chance.
    const result = classifyFromSnapshot(SKILL_SNAPSHOT_CHANCE, undefined, fallback, PONG);

    expect(result.isSkill).toBe(false);
    expect(result.source).toBe('snapshot');
  });

  it('a snapshot of skill beats a local list that omits the game', () => {
    const result = classifyFromSnapshot(SKILL_SNAPSHOT_SKILL, undefined, fallback, 9);

    expect(result.isSkill).toBe(true);
    expect(result.source).toBe('snapshot');
  });
});

describe('skill classification — legacy objects', () => {
  it('an unset snapshot asks the mapping, and records that it did', () => {
    const result = classifyFromSnapshot(SKILL_SNAPSHOT_UNSET, CHAIN_SAYS[PONG], fallback, PONG);

    expect(result.isSkill).toBe(false);
    expect(result.source).toBe('mapping');
  });

  it('the mapping beats the local list when both answer', () => {
    // Pong is in the list as skill; the chain says otherwise; the chain wins.
    const result = classifyFromSnapshot(SKILL_SNAPSHOT_UNSET, false, fallback, PONG);

    expect(result.isSkill).toBe(false);
    expect(result.source).toBe('mapping');
  });

  it('a legacy duel falls back to the list only when the chain was not asked', () => {
    const result = classifyFromSnapshot(SKILL_SNAPSHOT_UNSET, undefined, fallback, PONG);

    expect(result.isSkill).toBe(true);
    expect(result.source).toBe('fallback');
  });

  it('a legacy object is the only case worth a chain call', () => {
    expect(needsChainLookup(SKILL_SNAPSHOT_UNSET)).toBe(true);
    expect(needsChainLookup(SKILL_SNAPSHOT_CHANCE)).toBe(false);
    expect(needsChainLookup(SKILL_SNAPSHOT_SKILL)).toBe(false);
  });
});

describe('skill classification — the divergence that was measured', () => {
  it('the chain and the local list genuinely disagree about pong', () => {
    const fromChain = classifyFromSnapshot(SKILL_SNAPSHOT_UNSET, CHAIN_SAYS[PONG], fallback, PONG);
    const fromList = { isSkill: fallback(PONG) };

    expect(fromChain.isSkill).not.toBe(fromList.isSkill);
    expect(fromChain.source).toBe('mapping');
  });
});

describe('SkillGameTypeCache — one call per game type, not one per duel', () => {
  function makeSource(answers: Record<number, boolean>) {
    const calls: number[] = [];
    return {
      calls,
      isSkillGameType: async (gameType: number) => {
        calls.push(gameType);
        return answers[gameType] ?? false;
      },
    };
  }

  it('answers from the cache inside the TTL', async () => {
    const source = makeSource({ [PONG]: false });
    const clock = 1_000;
    const cache = new SkillGameTypeCache(source, 60_000, () => clock);

    await cache.resolve(PONG);
    await cache.resolve(PONG);
    await cache.resolve(PONG);

    expect(source.calls).toHaveLength(1);
  });

  it('re-reads after the TTL', async () => {
    const source = makeSource({ [PONG]: false });
    let clock = 1_000;
    const cache = new SkillGameTypeCache(source, 60_000, () => clock);

    await cache.resolve(PONG);
    clock += 60_001;
    await cache.resolve(PONG);

    expect(source.calls).toHaveLength(2);
  });

  it('keeps the chain answer, not the local list, when the chain is reachable', async () => {
    const source = makeSource({ [PONG]: false });
    const cache = new SkillGameTypeCache(source, 60_000, Date.now, () => true);

    const result = await cache.resolve(PONG);

    expect(result.isSkill).toBe(false);
    expect(result.source).toBe('mapping');
  });

  it('falls back to the local list only when the chain fails and nothing was cached', async () => {
    const source = {
      isSkillGameType: async () => {
        throw new Error('rpc down');
      },
    };
    const cache = new SkillGameTypeCache(source, 60_000, Date.now, () => true);

    const result = await cache.resolve(PONG);

    expect(result.isSkill).toBe(true);
    expect(result.source).toBe('fallback');
  });

  it('uses the last known value rather than the list when the chain fails later', async () => {
    let healthy = true;
    const source = {
      isSkillGameType: async () => {
        if (!healthy) throw new Error('rpc down');
        return false;
      },
    };
    let clock = 1_000;
    const cache = new SkillGameTypeCache(
      source,
      60_000,
      () => clock,
      () => true,
    );

    await cache.resolve(PONG);
    healthy = false;
    clock += 60_001;
    const result = await cache.resolve(PONG);

    expect(result.isSkill).toBe(false);
    expect(result.source).toBe('mapping');
  });
});
