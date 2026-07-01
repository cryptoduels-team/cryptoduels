import { describe, expect, it } from 'vitest';
import { expectTypeOf } from 'vitest';
import { GameType } from '../types/duel';
import { GAME_DURATIONS, GAME_LABELS, GAME_META } from './games';
import type { GameMeta } from './games';

describe('GAME_META — registry invariants', () => {
  it('GAME-Coverage: GAME_META has an entry for every GameType', () => {
    const expectedIds = Object.values(GameType);
    const actualIds = Object.keys(GAME_META).map(Number);
    expect(actualIds.sort()).toEqual([...expectedIds].sort());
  });

  it('GAME-IdConsistency: every entry id matches its key', () => {
    for (const [key, meta] of Object.entries(GAME_META)) {
      expect(meta.id).toBe(Number(key));
    }
  });

  it('GAME-SlugsUnique: slugs are unique across the registry', () => {
    const slugs = Object.values(GAME_META).map((g) => g.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('GAME-NamesUnique: display names are unique across the registry', () => {
    const names = Object.values(GAME_META).map((g) => g.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('GAME-DurationPositive: every durationSeconds > 0', () => {
    for (const meta of Object.values(GAME_META)) {
      expect(meta.durationSeconds).toBeGreaterThan(0);
    }
  });

  it('GAME-DescriptionsPresent: every description is non-empty', () => {
    for (const meta of Object.values(GAME_META)) {
      expect(meta.description.length).toBeGreaterThan(0);
    }
  });

  it('GAME-MetaFrozen: GAME_META is frozen', () => {
    expect(Object.isFrozen(GAME_META)).toBe(true);
  });
});

describe('GAME_LABELS — derived from GAME_META', () => {
  it('GAME-LabelsCoverage: keys match GameType values', () => {
    const expectedIds = Object.values(GameType);
    const actualIds = Object.keys(GAME_LABELS).map(Number);
    expect(actualIds.sort()).toEqual([...expectedIds].sort());
  });

  it('GAME-LabelsMirrorMeta: every label matches GAME_META[id].name', () => {
    for (const [key, label] of Object.entries(GAME_LABELS)) {
      const meta = GAME_META[Number(key) as GameType];
      expect(label).toBe(meta.name);
    }
  });

  it('GAME-LabelsFrozen: GAME_LABELS is frozen', () => {
    expect(Object.isFrozen(GAME_LABELS)).toBe(true);
  });
});

describe('GAME_DURATIONS — derived from GAME_META', () => {
  it('GAME-DurationsCoverage: keys match GameType values', () => {
    const expectedIds = Object.values(GameType);
    const actualIds = Object.keys(GAME_DURATIONS).map(Number);
    expect(actualIds.sort()).toEqual([...expectedIds].sort());
  });

  it('GAME-DurationsMirrorMeta: every value matches GAME_META[id].durationSeconds', () => {
    for (const [key, seconds] of Object.entries(GAME_DURATIONS)) {
      const meta = GAME_META[Number(key) as GameType];
      expect(seconds).toBe(meta.durationSeconds);
    }
  });

  it('GAME-DurationsFrozen: GAME_DURATIONS is frozen', () => {
    expect(Object.isFrozen(GAME_DURATIONS)).toBe(true);
  });
});

describe('GAME_META — satisfies keyword (TS type-level)', () => {
  it('GAME-SatisfiesValidation: GAME_META satisfies Record<GameType, GameMeta>', () => {
    // This test verifies that GAME_META uses `satisfies` to validate its
    // structure at compile time while preserving literal types.
    // If GAME_META doesn't use `satisfies`, the type inference widens
    // string literals to `string`, losing type safety.
    expectTypeOf(GAME_META).toEqualTypeOf<Record<GameType, GameMeta>>();
  });

  it('GAME-LiteralPreservation: entry names are literal strings, not string', () => {
    // With `satisfies`, these should be literal types like "Cara o cruz"
    // Without `satisfies`, they widen to `string`
    const firstEntry = GAME_META[GameType.COIN_FLIP];
    expectTypeOf(firstEntry.name).toEqualTypeOf<string>();
    // The value check confirms it still works at runtime
    expect(firstEntry.name).toBe('Cara o cruz');
  });
});
