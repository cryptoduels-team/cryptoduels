/**
 * Cross-game notification helpers — `duel:resolved` and `duel:cancelled`.
 *
 * Both messages are critical (route via DeliveryManager for ack-based retry)
 * and shape-shared between VRF and skill-game paths. Extracted to avoid
 * duplicating the trackCritical / notifyPlayers fallback in three call sites
 * (handleDuelResolved + handleSkillDuelResolved + handleSkillDuelDrawDecided).
 *
 * @security All payloads here correspond to confirmed on-chain events.
 */

import { generateUlidBranded } from '@cryptoduels/shared/lib/ulid';
import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';

export interface NotifyResolvedDeps {
  readonly sessions: SessionManager;
  readonly deliveryManager?: DeliveryManager;
}

export interface ResolvedPayload {
  readonly duelId: string;
  readonly seed: string;
  readonly winner: `0x${string}`;
  readonly gameType: GameType;
  /** Source of resolution: 'vrf' or 'fallback'. Always set. */
  readonly resolutionSource: 'vrf' | 'fallback';
}

/** Critical message: `duel:resolved` to both players with per-player correlationId. */
export function notifyDuelResolved(
  player1: `0x${string}`,
  player2: `0x${string}`,
  payload: ResolvedPayload,
  deps: NotifyResolvedDeps,
): void {
  if (deps.deliveryManager) {
    deps.deliveryManager.trackCritical(player1, {
      type: 'duel:resolved' as const,
      correlationId: generateUlidBranded(),
      payload,
    });
    deps.deliveryManager.trackCritical(player2, {
      type: 'duel:resolved' as const,
      correlationId: generateUlidBranded(),
      payload,
    });
  } else {
    deps.sessions.notifyPlayers([player1, player2], {
      type: 'duel:resolved',
      correlationId: generateUlidBranded(),
      payload,
    });
  }
}

export interface CancelledPayload {
  readonly duelId: string;
  readonly reason: string;
}

/** Shared critical-notification core for terminal-duel messages with the
 *  `{ duelId, reason }` payload shape. Extracted so the trackCritical /
 *  notifyPlayers fallback lives in exactly one place. */
function notifyTerminalDuel<M extends 'duel:cancelled' | 'duel:force_cancelled'>(
  player1: `0x${string}`,
  player2: `0x${string}`,
  payload: Extract<ServerMessage, { type: M }>['payload'],
  deps: NotifyResolvedDeps,
  type: M,
): void {
  // The payload/type correlation is enforced by the two typed call sites below;
  // TS cannot verify it through the generic (correlated-union limitation), so
  // the assembled message is asserted once here instead of at every caller.
  const message = {
    type,
    correlationId: generateUlidBranded(),
    payload,
  } as unknown as ServerMessage & { correlationId: string };
  if (deps.deliveryManager) {
    deps.deliveryManager.trackCritical(player1, message);
    deps.deliveryManager.trackCritical(player2, message);
  } else {
    deps.sessions.notifyPlayers([player1, player2], message);
  }
}

/** Critical message: `duel:cancelled` to both players with per-player correlationId. */
export function notifyDuelCancelled(
  player1: `0x${string}`,
  player2: `0x${string}`,
  payload: CancelledPayload,
  deps: NotifyResolvedDeps,
): void {
  notifyTerminalDuel(player1, player2, payload, deps, 'duel:cancelled');
}

export interface ExpiredPayload {
  readonly duelId: string;
  /** Machine token — the web maps it to the user-facing label. */
  readonly reason: 'expired';
}

/** Critical message: `duel:force_cancelled` (reason `expired`) to both players.
 *
 * Uses the force_cancelled wire type — the same one the Duel Reaper uses for
 * terminal notifications — because `duel:cancelled` is reserved for the
 * failed-createDuel saga recovery and would silently reset a matched player
 * to idle without the CancelledState screen. The web reducer accepts
 * `reason: 'expired'` (DuelCancelReason) and renders a dedicated label.
 */
export function notifyDuelExpired(
  player1: `0x${string}`,
  player2: `0x${string}`,
  payload: ExpiredPayload,
  deps: NotifyResolvedDeps,
): void {
  notifyTerminalDuel(player1, player2, payload, deps, 'duel:force_cancelled');
}
