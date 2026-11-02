/**
 * One answer to "is this game skill or chance", for code that runs off chain.
 *
 * WHY THIS EXISTS
 * ---------------
 * The vault has said the answer three different ways over its life: a hardcoded
 * chance whitelist, an admin mapping (`isSkillGameType`), and — since the freeze —
 * a value snapshotted onto each duel (`skillAtMatch`) and each intent
 * (`skillAtCreation`). Four places in the worker and the web app answered it anyway
 * from their own copy of a list: `SKILL_GAME_TYPES = [CHESS, PONG]`, a plain
 * `gameType === 3 || gameType === 4`, and two functions wrapping the first.
 *
 * Those copies and the chain are not the same thing. Measured on Saigon at the time
 * of writing: `isSkillGameType(4)` is false, so pong is a chance game on chain, while
 * every off-chain copy says skill. Nothing errors when they disagree; the worker just
 * takes a different branch than the contract and the duel waits for a resolution that
 * will not come the way the worker expects.
 *
 * ORDER OF PRECEDENCE
 * -------------------
 * 1. The value frozen on the duel or intent, when present. This is what the players
 *    agreed to, and it cannot be changed by an admin afterwards.
 * 2. The live mapping, for objects created before the field existed (snapshot 0).
 *    It costs a call, so callers that already hold the snapshot should pass it.
 * 3. The local list, only as a last resort and only for legacy objects.
 *
 * The local list never overrides the chain. It exists so a legacy duel does not
 * become unreadable if the RPC is down, not as a source of truth.
 */

/** Mirrors the vault's encoding: 0 = not recorded, 1 = chance, 2 = skill. */
export const SKILL_SNAPSHOT_UNSET = 0;
export const SKILL_SNAPSHOT_CHANCE = 1;
export const SKILL_SNAPSHOT_SKILL = 2;

/**
 * Where a classification came from. Callers that log or decide money paths should
 * record this: a decision taken on `fallback` is a guess, and the difference is the
 * whole point of this module.
 */
export type SkillClassificationSource = 'snapshot' | 'mapping' | 'fallback';

export interface SkillClassification {
  readonly isSkill: boolean;
  readonly source: SkillClassificationSource;
}

/**
 * Resolve a classification from a frozen snapshot.
 *
 * @param snapshot The duel's `skillAtMatch` or the intent's `skillAtCreation`.
 * @param mapping  The live `isSkillGameType` answer, or `undefined` when it was not
 *                 fetched. Only consulted when the snapshot is unset.
 * @param fallback The local list, used only when both of the above are missing.
 */
export function classifyFromSnapshot(
  snapshot: number,
  mapping: boolean | undefined,
  fallback: (gameType: number) => boolean,
  gameType: number,
): SkillClassification {
  if (snapshot === SKILL_SNAPSHOT_SKILL) return { isSkill: true, source: 'snapshot' };
  if (snapshot === SKILL_SNAPSHOT_CHANCE) return { isSkill: false, source: 'snapshot' };
  if (mapping !== undefined) return { isSkill: mapping, source: 'mapping' };
  return { isSkill: fallback(gameType), source: 'fallback' };
}

/**
 * Whether a classification needs the chain before it can be trusted.
 *
 * A legacy object is the only case where the answer is not already in hand, so it is
 * the only case worth spending a call on.
 */
export function needsChainLookup(snapshot: number): boolean {
  return snapshot === SKILL_SNAPSHOT_UNSET;
}

/**
 * The local list, kept only for objects created before the freeze.
 *
 * Deliberately not exported as a "source of truth": if you are reaching for this to
 * decide something about a duel you already read from the chain, use the snapshot.
 */
export function isSkillGameFromLocalList(
  gameType: number,
  skillGameTypes: readonly number[],
): boolean {
  return skillGameTypes.includes(gameType);
}

/**
 * A short-lived cache of `isSkillGameType(gameType)` from the chain.
 *
 * The reaper decides a timeout per duel before it reads that duel, so it cannot use
 * the frozen value there. Calling the RPC once per duel would be one call per active
 * duel per tick — at thousands of concurrent duels that is a self-inflicted outage.
 * There are only a handful of game types, so caching by game type collapses it to a
 * handful of calls per TTL.
 *
 * The TTL is long on purpose: reclassifying a game is a deployment-time decision, not
 * a runtime dial, and #1526 made the classification of an existing duel immune to it
 * anyway.
 */
export interface SkillGameTypeSource {
  isSkillGameType(gameType: number): Promise<boolean>;
}

export class SkillGameTypeCache {
  private readonly entries = new Map<number, { value: boolean; readAt: number }>();

  constructor(
    private readonly source: SkillGameTypeSource,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
    private readonly fallback: (gameType: number) => boolean = () => false,
  ) {}

  /**
   * Resolve one game type. On a chain failure the last known value is used if there
   * is one; otherwise the local list. A missing answer must not stall the reaper,
   * which exists precisely for the case where something is already stuck.
   */
  /** The cached answer, or undefined when it is absent or stale. Never awaits. */
  peek(gameType: number): boolean | undefined {
    const cached = this.entries.get(gameType);
    if (cached === undefined) return undefined;
    return this.now() - cached.readAt < this.ttlMs ? cached.value : undefined;
  }

  async resolve(gameType: number): Promise<SkillClassification> {
    const cached = this.entries.get(gameType);
    if (cached !== undefined && this.now() - cached.readAt < this.ttlMs) {
      return { isSkill: cached.value, source: 'mapping' };
    }

    try {
      const value: unknown = await this.source.isSkillGameType(gameType);
      // A source that answers with something other than a boolean is not answering.
      // The chain returns a bool here, so anything else means a mock, a mis-decoded
      // ABI, or a future contract change — and in all three cases guessing `truthy`
      // would silently pick the skill branch for every game.
      if (typeof value !== 'boolean') {
        throw new TypeError(`isSkillGameType returned ${typeof value}, expected boolean`);
      }
      this.entries.set(gameType, { value, readAt: this.now() });
      return { isSkill: value, source: 'mapping' };
    } catch {
      if (cached !== undefined) return { isSkill: cached.value, source: 'mapping' };
      return { isSkill: this.fallback(gameType), source: 'fallback' };
    }
  }
}

/**
 * What the cache already knows about a game type, without awaiting.
 *
 * The reaper resolves one classification per game type before deciding a timeout, and
 * an unconditional `await` there hands control back to the caller mid-tick: a test
 * that inspects the in-flight state sees nothing yet, and a tick that could have been
 * synchronous pays a suspension for a value it already had. Returning the known value
 * synchronously keeps the fast path fast.
 */
export function peekSkillGameType(
  cache: Pick<SkillGameTypeCache, 'resolve'> & { peek?: (gameType: number) => boolean | undefined },
  gameType: number,
): boolean | undefined {
  return cache.peek?.(gameType);
}
