/**
 * Property-based invariants for GameRegistry — §4 of `docs/constitutions/DUEL-GAMES-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 3 it() blocks.
 *
 * Tests the static configuration registry that maps `gameType` (uint8 from
 * `GameResolver.sol`) to the frontend GamePlugin. Defensive properties:
 *   - registry is frozen at module load (no runtime mutation)
 *   - every plugin's `id` matches its registry key (no key/id drift)
 *   - every registered gameType has a matching icon (no UI gap)
 *
 * @security CRITICAL: a mutable registry could be tampered with via the
 *   browser console (browser DevTools attacker model — defense-in-depth).
 *   Mismatches between key and `plugin.id` would route the wrong game to
 *   the wrong gameType, allowing UI to show e.g. dice when chess resolved.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { GAME_ICONS, getGame, getGameIcon } from './registry';

// gameType range: matches GameResolver.sol uint8 (0..5 currently allocated).
const REGISTERED_GAME_TYPES = [0, 1, 2, 3, 4, 5] as const;
const arbRegisteredGameType = fc.constantFrom(...REGISTERED_GAME_TYPES);

describe('GameRegistry · property-based invariants', () => {
  // ─── INV-GameIconsFrozen ──────────────────────────────────────────────
  //
  // The exposed `GAME_ICONS` object is `Object.freeze`-d at module load —
  // any attempt to add, mutate or delete entries MUST throw in strict mode.
  // The internal REGISTRY is module-private and cannot be probed directly;
  // its frozen-ness is verified indirectly via INV-RegistryGameTypeIsPluginId
  // (a mutated registry would surface as drift in plugin.id).
  //
  // Why it matters: the project convention mandates `Object.freeze` on static
  // registries (gameType, tier config, fee tables) to prevent runtime
  // mutation. The property test is the runtime guard against a regression
  // that swaps `Object.freeze` for a plain object — probing BOTH registered
  // slots AND novel keys (a frozen object rejects both; a sealed object
  // would only reject novel keys, distinguishing the two).

  it('INV-GameIconsFrozen — GAME_ICONS rejects mutation on registered AND novel keys', () => {
    expect(Object.isFrozen(GAME_ICONS)).toBe(true);

    // Probe both registered slots (frozen + sealed both reject) and novel
    // keys (only frozen rejects — distinguishes from sealed-only).
    // Cast to mutable record so the test can attempt mutation (readonly type
    // blocks it at compile time, but the frozen guard is the runtime behavior
    // we're verifying).
    const mutableIcons: Record<number, unknown> = GAME_ICONS as Record<number, unknown>;
    fc.assert(
      fc.property(
        arbRegisteredGameType,
        fc.string({ minLength: 6, maxLength: 12 }),
        (registeredKey, novelKey) => {
          expect(() => {
            mutableIcons[registeredKey] = null;
          }).toThrow();
          // Novel key (non-number — type mismatch, but frozen blocks anyway)
          expect(() => {
            mutableIcons[novelKey as unknown as number] = null;
          }).toThrow();
        },
      ),
      { numRuns: 5 },
    );
  });

  // ─── INV-RegistryGameTypeIsPluginId ───────────────────────────────────
  //
  // For every registered gameType `k`, `getGame(k).id === k`. The registry
  // key is the contract-side authority (uint8 in `DuelResolved.gameType`);
  // the plugin's `id` is the JS-side mirror. Drift between them produces
  // off-by-one bugs where the UI animates the wrong game.
  //
  // Why it matters: `useDuelOnChainResolver` reads `gameType` from the
  // event, then `getGame(gameType)` to pick the plugin's `interpretResult`
  // or `GameComponent`. If id ≠ key, the plugin played would not match
  // the contract's resolution.

  it('INV-RegistryGameTypeIsPluginId — registry key equals plugin.id for every entry', () => {
    fc.assert(
      fc.property(arbRegisteredGameType, (gt) => {
        const plugin = getGame(gt);
        // Registered gameTypes always return a plugin (registry is frozen)
        expect(plugin!.id).toBe(gt);
      }),
      { numRuns: 5 },
    );
  });

  // ─── INV-RegistryIconCoverage ─────────────────────────────────────────
  //
  // Every registered gameType MUST have a matching `GAME_ICONS` entry, and
  // `getGameIcon` falls back to a sensible default for unknown types.
  //
  // Why it matters: a missing icon would render a broken `<undefined />`
  // node — React would throw at render time. The fallback path is the
  // defensive contract for unknown gameTypes (e.g. future contract emits
  // gameType=5 before frontend ships the corresponding plugin).

  it('INV-RegistryIconCoverage — every registered gameType has a matching icon and unknown types fall back', () => {
    fc.assert(
      fc.property(arbRegisteredGameType, (gt) => {
        // Registered types: GAME_ICONS has an entry; getGameIcon returns it.
        const icon = GAME_ICONS[gt] as (...args: unknown[]) => unknown;
        expect(getGameIcon(gt)).toBe(icon);
      }),
      { numRuns: 5 },
    );

    // Unknown gameTypes (out of registry range) fall back to a default icon
    // — getGameIcon must NOT return undefined or crash.
    fc.assert(
      fc.property(fc.integer({ min: 100, max: 1_000 }), (unknownGt) => {
        const icon = getGameIcon(unknownGt) as unknown as { $$typeof?: symbol };
        // The fallback must be a RENDERABLE React component. Phosphor icons are
        // forwardRef, which is an object carrying $$typeof — not a function, so
        // `typeof icon === 'function'` was the wrong probe.
        expect(typeof icon).toBe('object');
        expect(icon).not.toBeNull();
        expect(icon.$$typeof).toBe(Symbol.for('react.forward_ref'));
      }),
      { numRuns: 10 },
    );
  });
});
