/**
 * FakeSocket — drop-in facade for ws.WebSocket used in BDD same-process tests.
 *
 * Records send() calls, simulates incoming messages, and emits events.
 * Backpressure tracking via bufferedAmount.
 *
 * A1: Infrastructure — FakeSocket facade
 */

// ── Types ────────────────────────────────────────────────────────────────────

/** Close states (mirrors ws.WebSocket readyState). */
export const ReadyState = {
  CONNECTING: 0,
  OPEN: 1,
  CLOSING: 2,
  CLOSED: 3,
} as const;

export type ReadyStateValue = (typeof ReadyState)[keyof typeof ReadyState];

export interface FakeSocketListener {
  (...args: unknown[]): void;
}

export interface FakeSocketMessage {
  data: string | Buffer;
  options: Record<string, unknown>;
}

export interface FakeSocketListener {
  (...args: unknown[]): void;
}

/** Error thrown when calling send() on a closed socket. */
export class CloseError extends Error {
  constructor(message = 'Connection closed') {
    super(message);
    this.name = 'CloseError';
  }
}

// ── FakeSocket ───────────────────────────────────────────────────────────────

export class FakeSocket {
  readyState: ReadyStateValue = ReadyState.OPEN;
  closed = false;
  closeCode: number = 1000;
  bufferedAmount = 0;
  isAlive = true;
  address?: string;

  private readonly _listeners = new Map<string, FakeSocketListener[]>();
  readonly messagesSent: FakeSocketMessage[] = [];
  readonly sentRaw: string[] = [];

  // ── send ──────────────────────────────────────────────────────────────

  send(data: string | Buffer, options?: Record<string, unknown>): void {
    if (this.readyState === ReadyState.CLOSED) {
      throw new CloseError('Connection closed');
    }
    const msg: FakeSocketMessage = { data, options: options ?? {} };
    this.messagesSent.push(msg);
    if (typeof data === 'string') {
      this.sentRaw.push(data);
    }
    this.bufferedAmount += Buffer.byteLength(data);
  }

  // ── close ─────────────────────────────────────────────────────────────

  close(code = 1000, reason?: string): void {
    this.readyState = ReadyState.CLOSED;
    this.closed = true;
    this.closeCode = code;
    this.isAlive = false;
    this._emit('close', code, reason);
  }

  // ── ping / pong ───────────────────────────────────────────────────────

  ping(data?: string | Buffer): void {
    if (data) this.send(data);
  }

  pong(data?: string | Buffer): void {
    if (data) this.send(data);
  }

  // ── terminate alias (production calls ws.terminate() on the socket) ──

  terminate(): void {
    this.close(1006, 'Abnormal closure');
  }

  // ── incoming simulation ───────────────────────────────────────────────

  /**
   * Simulate an incoming message from the "client".
   * Pass `null` as data to simulate a close frame.
   */
  simulateIncomingMessage(data: string | Buffer | null, closeCode?: number): void {
    if (data === null && closeCode != null) {
      this._emit('close', closeCode);
      return;
    }
    if (data === null) return;
    this._emit('message', data);
  }

  // ── event system (minimal EventEmitter-like) ──────────────────────────

  on(event: string, listener: FakeSocketListener): this {
    const list = this._listeners.get(event) ?? [];
    list.push(listener);
    this._listeners.set(event, list);
    this._emit('newListener', event, listener);
    return this;
  }

  emit(event: string, ...args: unknown[]): boolean {
    const list = this._listeners.get(event) ?? [];
    for (const fn of list) {
      fn(...args);
    }
    return list.length > 0;
  }

  removeListener(event: string, listener: FakeSocketListener): this {
    const list = this._listeners.get(event);
    if (list) {
      const idx = list.indexOf(listener);
      if (idx !== -1) list.splice(idx, 1);
    }
    return this;
  }

  removeAllListeners(event?: string): this {
    if (event) {
      this._listeners.delete(event);
    } else {
      this._listeners.clear();
    }
    return this;
  }

  // ── DOM-style event listeners (for compatibility) ─────────────────────

  addEventListener(event: string, listener: FakeSocketListener): void {
    this.on(event, listener as FakeSocketListener);
  }

  removeEventListener(event: string, listener: FakeSocketListener): void {
    this.removeListener(event, listener as FakeSocketListener);
  }

  // ── internal ──────────────────────────────────────────────────────────

  private _emit(event: string, ...args: unknown[]): void {
    this.emit(event, ...args);
  }
}

// ── Factory ──────────────────────────────────────────────────────────────────

/** Create a new open FakeSocket. */
export function createFakeSocket(): FakeSocket {
  return new FakeSocket();
}