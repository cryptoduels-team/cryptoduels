/**
 * Bot consent flow — Property #8 (MATCHMAKING-CONSTITUTION).
 *
 * When a player waits in queue past the bot-match delay and no human opponent
 * arrives, the server OFFERS a bot match (`queue:bot_offered`) and waits for
 * the player's explicit acceptance (`queue:bot_accepted`) before executing the
 * bot pairing. Declining (`queue:leave`) or silence past `timeoutMs` clears
 * the offer cleanly.
 *
 * This is the constitutional replacement for the legacy auto-inject path —
 * the project facilitates duels, not casino-style forced opponents.
 *
 * Pattern mirrors queue-timeout.ts: module-level Map<address, ConsentEntry>,
 * setTimeout with .unref() to avoid blocking shutdown, idempotent public API.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { logger } from '../logger.js';

// ── Types ──────────────────────────────────────────────────────────────

/**
 * Callbacks the consent module needs from the worker layer. Injected at the
 * call site so the module is testable without mocking the full bot machinery.
 */
export interface ConsentDeps {
  /** Send a typed message to a specific player. Returns true if delivered. */
  readonly notifyPlayer: (address: string, message: ServerMessage) => boolean;
  /**
   * Called when the player accepts the offer. Worker wires this to the bot
   * pairing executor (re-add player to bucket → executeBotMatch).
   */
  readonly onAccept: (address: string, tierId: number, gameType: GameType) => Promise<void>;
  /** Atomic exit from the matchmaking queue at offer-dispatch time. */
  readonly removePlayer: (address: string) => Promise<boolean>;
  /** Time window the player has to accept before silent decline (ms). */
  readonly timeoutMs: number;
}

interface ConsentEntry {
  readonly timer: ReturnType<typeof setTimeout>;
  readonly tierId: number;
  readonly gameType: GameType;
}

// ── State ──────────────────────────────────────────────────────────────

const pendingOffers = new Map<string, ConsentEntry>();

// ── Inspection API ─────────────────────────────────────────────────────

/** Check whether the address has a pending bot offer. */
export function hasPendingOffer(address: string): boolean {
  return pendingOffers.has(address);
}

/** Count of pending offers — useful for leak detection in tests. */
export function getPendingOffersCount(): number {
  return pendingOffers.size;
}

// ── Core API ───────────────────────────────────────────────────────────

/**
 * Dispatch a bot offer to the player. Atomically removes them from the
 * matchmaking queue (preventing concurrent human pairing during the offer
 * window), sends `queue:bot_offered`, and arms the silence timer.
 *
 * Idempotent per address: a second call while an offer is pending is a no-op.
 */
export async function offerBotMatch(
  humanAddress: string,
  tierId: number,
  gameType: GameType,
  deps: ConsentDeps,
): Promise<void> {
  if (pendingOffers.has(humanAddress)) return;

  await deps.removePlayer(humanAddress);

  deps.notifyPlayer(humanAddress, {
    type: 'queue:bot_offered',
    payload: { tier: tierId, gameType, timeoutMs: deps.timeoutMs },
  });

  const timer = setTimeout(() => {
    onSilenceTimeout(humanAddress, deps);
  }, deps.timeoutMs);
  if (timer.unref) timer.unref();

  pendingOffers.set(humanAddress, { timer, tierId, gameType });
  logger.debug('bot_consent:offered', { address: humanAddress, tierId, gameType });
}

/**
 * Accept the pending offer: clear the silence timer and invoke `onAccept` so
 * the worker re-adds the player and executes the bot pairing. No-op when no
 * offer is pending (handles double-click + late accept after timeout).
 */
export async function acceptBotMatch(address: string, deps: ConsentDeps): Promise<void> {
  const entry = pendingOffers.get(address);
  if (!entry) return;

  clearTimeout(entry.timer);
  pendingOffers.delete(address);
  logger.info('bot_consent:accepted', {
    address,
    tierId: entry.tierId,
    gameType: entry.gameType,
  });

  await deps.onAccept(address, entry.tierId, entry.gameType);
}

/**
 * Decline the pending offer explicitly (via `queue:leave`). Clears the entry
 * and the silence timer. No message emitted here — the caller (leave-queue
 * handler) sends `queue:left` as part of its normal flow.
 */
export function declineBotMatch(address: string): void {
  const entry = pendingOffers.get(address);
  if (!entry) return;

  clearTimeout(entry.timer);
  pendingOffers.delete(address);
  logger.info('bot_consent:declined', {
    address,
    reason: 'declined',
    tierId: entry.tierId,
    gameType: entry.gameType,
  });
}

/** Cancel every pending offer (graceful shutdown). */
export function cancelAllOffers(): void {
  for (const entry of pendingOffers.values()) clearTimeout(entry.timer);
  pendingOffers.clear();
}

// ── Internal ───────────────────────────────────────────────────────────

/**
 * Silence timeout fired — clear the entry and notify the client with
 * `queue:left` (uniform wire message vs explicit decline; the reason is
 * differentiated only in the structured log per the proposal).
 */
function onSilenceTimeout(humanAddress: string, deps: ConsentDeps): void {
  const entry = pendingOffers.get(humanAddress);
  if (!entry) return;

  pendingOffers.delete(humanAddress);
  logger.info('bot_consent:declined', {
    address: humanAddress,
    reason: 'silence_timeout',
    tierId: entry.tierId,
    gameType: entry.gameType,
  });

  deps.notifyPlayer(humanAddress, {
    type: 'queue:left',
    payload: { tier: entry.tierId, gameType: entry.gameType },
  });
}
