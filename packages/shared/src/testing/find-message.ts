import type { ServerMessage } from '../types/message.js';

/**
 * Find a `ServerMessage` of the given discriminant `type` in `messages` or throw with
 * a useful diagnostic that lists the message types that WERE seen.
 *
 * Returns the message narrowed to the specific discriminated-union variant, so callers
 * get full type-safety on `payload`/`correlationId` without manual guards.
 *
 * Use this in test assertions where the message MUST exist. For tests that assert the
 * absence of a message, use a plain `messages.find(...)` and check for `undefined`.
 *
 * @example
 *   const joined = findMessageOrFail(sent, 'queue:joined');
 *   expect(joined.payload.tier).toBe(TIER_1); // payload is fully typed
 *
 * @param messages - The collection of messages to search.
 * @param type - The discriminant `type` literal to match.
 * @throws {Error} If no message of the given `type` is found. Error message lists the
 *                 types that were seen, so the test failure is self-explanatory.
 * @returns The matched message, narrowed to the specific variant.
 */
export function findMessageOrFail<T extends ServerMessage['type']>(
  messages: readonly ServerMessage[],
  type: T,
): Extract<ServerMessage, { type: T }> {
  const found = messages.find((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
  if (!found) {
    const seen = messages.map((m) => m.type).join(', ') || '(none)';
    throw new Error(`Expected message of type "${type}" not found. Saw: [${seen}]`);
  }
  return found;
}
