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

/** Shared critical-notification core for the `duel:cancelled` wire type —
 *  both cancellation and expiration (ADR-0021) ride this message; consumers
 *  differentiate by `payload.reason`. Extracted so the trackCritical /
 *  notifyPlayers fallback lives in exactly one place. */
function notifyTerminalDuel(
  player1: `0x${string}`,
  player2: `0x${string}`,
  payload: CancelledPayload,
  deps: NotifyResolvedDeps,
): void {
  if (deps.deliveryManager) {
    deps.deliveryManager.trackCritical(player1, {
      type: 'duel:cancelled' as const,
      correlationId: generateUlidBranded(),
      payload,
    });
    deps.deliveryManager.trackCritical(player2, {
      type: 'duel:cancelled' as const,
      correlationId: generateUlidBranded(),
      payload,
    });
  } else {
    deps.sessions.notifyPlayers([player1, player2], {
      type: 'duel:cancelled',
      correlationId: generateUlidBranded(),
      payload,
    });
  }
}

/** Critical message: `duel:cancelled` to both players with per-player correlationId. */
export function notifyDuelCancelled(
  player1: `0x${string}`,
  player2: `0x${string}`,
  payload: CancelledPayload,
  deps: NotifyResolvedDeps,
): void {
  notifyTerminalDuel(player1, player2, payload, deps);
}

export interface ExpiredPayload {
  readonly duelId: string;
  readonly reason: string;
}

/** Critical message: `duel:expired` to both players with per-player correlationId.
 *
 * Reuses the same `duel:cancelled` wire type — no new WS protocol message.
 * Consumers differentiate by payload.reason === 'expired'.
 */
export function notifyDuelExpired(
  player1: `0x${string}`,
  player2: `0x${string}`,
  payload: ExpiredPayload,
  deps: NotifyResolvedDeps,
): void {
  notifyTerminalDuel(player1, player2, payload, deps);
}
