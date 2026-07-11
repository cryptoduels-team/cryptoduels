/**
 * Player session map — Map<address, WebSocket>.
 *
 * 1 session per address. Reconnect closes previous session with 4002.
 * notifyPlayers stringifies once, sends to all (avoids repeated serialization).
 *
 * Per-gameType backpressure (REQ-W11): chess at 2 msg/sec tolerates 64KB of
 * buffered outbound before we even notice; Pong at 30Hz fills it in ~7s of
 * stall — long after the 5s grace window. `markGameType` lets EventProcessor
 * tag a session as currently in a Pong duel; `thresholdFor` returns 8KB
 * (≈1s of buffer) for those sessions so the `ws:broadcast_skipped` warning
 * fires INSIDE the grace window.
 */

import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { PONG_BACKPRESSURE_THRESHOLD } from '@cryptoduels/shared/src/games/pong/constants.js';
import { WebSocket } from 'ws';
import { logger } from '../logger.js';
import { CLOSE_CODES } from './close-codes.js';
import type { AuthenticatedWebSocket } from './types.js';

/** Default outbound buffer threshold for non-Pong gameplay (chess + queue + lobby). */
const DEFAULT_BACKPRESSURE_THRESHOLD = 64 * 1024;

/** Per-address gameType marker used for per-game-type backpressure. */
type GameTypeMarker = 'pong' | 'chess';

export class SessionManager {
  private readonly sessions = new Map<`0x${string}`, AuthenticatedWebSocket>();
  /**
   * Per-address gameType marker — set by EventProcessor when a Pong/Chess
   * duel starts, cleared on SkillDuelResolved/Draw. Absent entry → default
   * threshold applies (lobby, queue, idle, instant games).
   */
  private readonly gameTypes = new Map<`0x${string}`, GameTypeMarker>();

  /** Register a new session. Closes previous session for the same address with 4002. */
  register(address: `0x${string}`, ws: AuthenticatedWebSocket): void {
    const existing = this.sessions.get(address);
    if (existing && existing.readyState === WebSocket.OPEN) {
      logger.info('session:replaced', { address });
      existing.close(CLOSE_CODES.SESSION_REPLACED, 'New session opened');
    }
    this.sessions.set(address, ws);
    // Fresh session — wipe any stale gameType so the new socket starts on the
    // default threshold until the next DuelCreated event re-marks it.
    this.gameTypes.delete(address);
    logger.info('session:registered', { address, online: this.sessions.size });
  }

  /** Remove a session by address */
  remove(address: `0x${string}`): void {
    this.sessions.delete(address);
    // Defense in depth — clear marker even if the SkillDuelResolved event
    // beat us here. Stale 8KB threshold on a lobby session would cause silent
    // skips on legitimate notifications.
    this.gameTypes.delete(address);
    logger.debug('session:removed', { address, online: this.sessions.size });
  }

  /** Get a session by address */
  get(address: `0x${string}`): AuthenticatedWebSocket | undefined {
    return this.sessions.get(address);
  }

  /**
   * Mark a session as currently inside a typed duel (Pong/Chess).
   * @security Pong's 8KB threshold surfaces backpressure inside the 5s
   * disconnect grace window; 64KB would hide it for ~7.6s and the player
   * would be auto-forfeited without log trail.
   */
  markGameType(address: `0x${string}`, type: GameTypeMarker): void {
    this.gameTypes.set(address, type);
    logger.debug('session:game_type_marked', { address, type });
  }

  /** Clear the per-gameType marker after the duel resolves. */
  clearGameType(address: `0x${string}`): void {
    if (this.gameTypes.delete(address)) {
      logger.debug('session:game_type_cleared', { address });
    }
  }

  /** Send a message to a single player. Returns false if not connected or backpressured. */
  notifyPlayer(address: `0x${string}`, payload: ServerMessage): boolean {
    const ws = this.sessions.get(address);
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    const threshold = this.thresholdFor(address);
    if (ws.bufferedAmount > threshold) {
      logger.warn('ws:backpressure', { address, buffered: ws.bufferedAmount, threshold });
      return false;
    }
    ws.send(JSON.stringify(payload));
    return true;
  }

  /**
   * Send the same message to multiple players. Stringifies once.
   *
   * Emits `ws:broadcast_skipped` warn for any registered session that is
   * either non-OPEN or backpressured. Pong's 30 Hz snapshot rate fills the
   * 64 KB outbound buffer in ~27 s — under one heartbeat — so silent skips
   * would otherwise cause permanent desync with no log trail.
   */
  notifyPlayers(addresses: `0x${string}`[], payload: ServerMessage): void {
    const msg = JSON.stringify(payload);
    for (const addr of addresses) {
      const ws = this.sessions.get(addr);
      if (!ws) continue;
      if (ws.readyState !== WebSocket.OPEN) {
        logger.warn('ws:broadcast_skipped', { address: addr, reason: 'not_open' });
        continue;
      }
      const threshold = this.thresholdFor(addr);
      if (ws.bufferedAmount > threshold) {
        logger.warn('ws:broadcast_skipped', {
          address: addr,
          reason: 'backpressure',
          buffered: ws.bufferedAmount,
          threshold,
        });
        continue;
      }
      ws.send(msg);
    }
  }

  /** Number of online sessions */
  get onlineCount(): number {
    return this.sessions.size;
  }

  /** Iterate all sessions — used by heartbeat and shutdown */
  values(): IterableIterator<AuthenticatedWebSocket> {
    return this.sessions.values();
  }

  /** All session entries — used by shutdown drain */
  entries(): IterableIterator<[`0x${string}`, AuthenticatedWebSocket]> {
    return this.sessions.entries();
  }

  /**
   * Close all sessions with a given code.
   * @param drainingSeconds Grace period before force-close (default 30). Currently logged only — full draining behavior is a future enhancement.
   */
  closeAll(code: number, reason: string, drainingSeconds: number = 30): void {
    for (const ws of this.sessions.values()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(code, reason);
      }
    }
    this.sessions.clear();
    this.gameTypes.clear();
    logger.info('session:closed_all', { code, reason, drainingSeconds });
  }

  /**
   * Resolve the buffered-amount cap for a given address. Pong sessions get
   * the tighter 8 KB cap (~1 s of snapshot buffer); everyone else uses the
   * default 64 KB.
   */
  private thresholdFor(address: `0x${string}`): number {
    return this.gameTypes.get(address) === 'pong'
      ? PONG_BACKPRESSURE_THRESHOLD
      : DEFAULT_BACKPRESSURE_THRESHOLD;
  }
}
