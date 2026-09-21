/**
 * Salt generation and persistence for commit-reveal games.
 *
 * Rules:
 * - Salt MUST be 32 bytes (256 bits) from crypto.getRandomValues.
 *   NEVER Math.random() (only ~32 bits effective entropy in V8).
 * - Salt persists in localStorage keyed by duelId.
 * - Salt is cleared after the duel resolves (either by reveal or timeout).
 *
 * Security: With 3 options (Rock/Paper/Scissors) and 256-bit salt,
 * the commitment hash has ~256 bits of entropy. An attacker cannot
 * brute-force the salt to find a matching hash.
 *
 * @see commit-reveal-games/references/rules.yaml §salt-persistence, §salt-entropy-minimum
 */

const STORAGE_PREFIX = 'cr-salt-';

/**
 * Generate a random 32-byte salt.
 * @returns Hex string (64 hex chars + '0x' prefix).
 */
export function generateSalt(): `0x${string}` {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return ('0x' +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')) as `0x${string}`;
}

/**
 * Save a salt to localStorage, keyed by duelId.
 * The key format is `cr-salt-{duelId}`.
 *
 * @param duelId The duel identifier (string).
 * @param salt Hex salt string to persist.
 *
 * NOTE: localStorage is synchronous and web-only. In SSR context,
 * this will throw — callers should guard with `typeof localStorage !== 'undefined'`.
 */
export function saveSalt(duelId: string, salt: string): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(`${STORAGE_PREFIX}${duelId}`, salt);
}

/**
 * Load a previously saved salt from localStorage by duelId.
 *
 * @param duelId The duel identifier (string).
 * @returns The saved hex salt, or null if not found.
 */
export function loadSalt(duelId: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(`${STORAGE_PREFIX}${duelId}`);
}

/**
 * Clear a salt from localStorage after the duel resolves.
 *
 * @param duelId The duel identifier (string).
 */
export function clearSalt(duelId: string): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(`${STORAGE_PREFIX}${duelId}`);
}

/**
 * Clear all commit-reveal salts (e.g., on logout or session reset).
 */
export function clearAllSalts(): void {
  if (typeof localStorage === 'undefined') return;
  const keysToRemove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(STORAGE_PREFIX)) {
      keysToRemove.push(key);
    }
  }
  for (const key of keysToRemove) {
    localStorage.removeItem(key);
  }
}
