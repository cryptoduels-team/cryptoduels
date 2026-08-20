/**
 * TestableSessionManager — in-memory session map for BDD same-process tests.
 *
 * Wraps the ISessionManager surface using FakeSocket instead of real WebSocket.
 *
 * A2: Infrastructure — TestableSessionManager
 */

import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import type { FakeSocket } from './bdd-fake-ws.js';

// ── Error types ──────────────────────────────────────────────────────────────

export class SessionExistsError extends Error {
  constructor(address: `0x${string}`) {
    super(`Session already registered for ${address}`);
    this.name = 'SessionExistsError';
  }
}

// ── Message record for audit log ────────────────────────────────────────────

export interface SentMessageRecord {
  readonly address: `0x${string}`;
  readonly message: ServerMessage;
}

// ── TestableSessionManager ──────────────────────────────────────────────────

export interface CloseEventRecord {
  readonly address: `0x${string}`;
  readonly code: number;
  readonly reason: string;
}

export class TestableSessionManager {
  private readonly sessions = new Map<string, FakeSocket>();
  readonly messagesSent: SentMessageRecord[] = [];
  readonly closeEvents: CloseEventRecord[] = [];
  private readonly _notificationsByType = new Map<string, number>();

  /** Map exposed for BDD assertions (readonly view). */
  get notificationsByType(): ReadonlyMap<string, number> {
    return this._notificationsByType;
  }

  register(address: `0x${string}`, ws: FakeSocket): void {
    const lower = address.toLowerCase();
    const existing = this.sessions.get(lower);
    if (existing && existing.readyState === 1 /* OPEN */) {
      throw new SessionExistsError(address);
    }
    // Stale closed session can be replaced
    this.sessions.delete(lower);
    this.sessions.set(lower, ws);
  }

  remove(address: `0x${string}`): void {
    this.sessions.delete(address.toLowerCase());
  }

  get(address: `0x${string}`): FakeSocket | undefined {
    return this.sessions.get(address.toLowerCase());
  }

  notifyPlayer(address: `0x${string}`, payload: ServerMessage): boolean {
    const ws = this.sessions.get(address.toLowerCase());
    if (!ws || ws.readyState !== 1) return false;
    ws.send(JSON.stringify(payload));

    // Audit
    this.messagesSent.push({ address, message: payload });
    const type = (payload as { type?: string }).type ?? 'unknown';
    this._notificationsByType.set(type, (this._notificationsByType.get(type) ?? 0) + 1);
    return true;
  }

  notifyPlayers(addresses: `0x${string}`[], payload: ServerMessage): void {
    for (const addr of addresses) {
      this.notifyPlayer(addr, payload);
    }
  }

  get onlineCount(): number {
    return this.sessions.size;
  }

  values(): IterableIterator<FakeSocket> {
    return this.sessions.values();
  }

  entries(): IterableIterator<[`0x${string}`, FakeSocket]> {
    return this.sessions as unknown as IterableIterator<[`0x${string}`, FakeSocket]>;
  }

  closeAll(code: number, reason: string): void {
    for (const ws of this.sessions.values()) {
      if (ws.readyState === 1 /* OPEN */) {
        ws.close(code, reason);
        // Store close event for BDD assertions
        this.closeEvents.push({ address: ws.address as `0x${string}`, code, reason });
      }
    }
    this.sessions.clear();
  }

  /** TTL extension tracking for BDD assertions. */
  private readonly _ttlExtensions = new Map<string, number>();

  extendTTL(address: string, ttlSeconds: number): void {
    this._ttlExtensions.set(address, ttlSeconds);
  }

  get ttlExtensions(): ReadonlyMap<string, number> {
    return this._ttlExtensions;
  }

  /** Logout: close all connections for an address and track the logout. */
  logout(address: `0x${string}`): void {
    const sessionsToRemove: FakeSocket[] = [];
    for (const [key, ws] of this.sessions.entries()) {
      if (key === address.toLowerCase()) {
        if (ws.readyState === 1) {
          ws.close(1000, 'logout');
          this.closeEvents.push({ address: address, code: 1000, reason: 'logout' });
        }
        sessionsToRemove.push(ws);
      }
    }
    for (const ws of sessionsToRemove) {
      this.sessions.delete(ws.address?.toLowerCase() ?? '');
    }
  }

  reset(): void {
    this.sessions.clear();
    this.messagesSent.length = 0;
    this._notificationsByType.clear();
    this._ttlExtensions.clear();
    this.closeEvents.length = 0;
  }
}
