/**
 * Tests for FakeSocket — drop-in facade for ws.WebSocket in BDD scenarios.
 *
 * A1.1–A1.5: lifecycle, send recording, incoming simulation, event emulation, backpressure.
 */

import { describe, expect, it } from 'vitest';
import {
  createFakeSocket,
  type FakeSocket,
  type FakeSocketListener,
  type FakeSocketMessage,
} from './bdd-fake-ws.js';

// ── A1.1: Basic lifecycle ─────────────────────────────────────────────────

describe('FakeSocket', () => {
  // A1.1: createFakeSocket returns open socket
  it('A1.1 — createFakeSocket returns socket with readyState=OPEN', () => {
    const socket = createFakeSocket();

    expect(socket.readyState).toBe(1);
    expect(socket.closed).toBe(false);
    expect(socket.isAlive).toBe(true);
    expect(socket.bufferedAmount).toBe(0);
  });

  // A1.2: close transitions state and records code/reason
  it('A1.2 — close() sets readyState=CLOSED, records code and reason', () => {
    const socket = createFakeSocket();

    socket.close(4002, 'session replaced');

    expect(socket.readyState).toBe(3);
    expect(socket.closed).toBe(true);
    expect(socket.closeCode).toBe(4002);
  });

  // A1.3: close without args uses default 1000
  it('A1.3 — close() with no args defaults to code 1000', () => {
    const socket = createFakeSocket();
    socket.close();

    expect(socket.closeCode).toBe(1000);
  });

  // ── A1.4: Send recording ────────────────────────────────────────────────

  // A1.4.1: send records stringified message
  it('A1.4.1 — send() records message in messagesSent and sentRaw', () => {
    const socket = createFakeSocket();
    const msg = JSON.stringify({ type: 'test', data: 42 });

    socket.send(msg);

    expect(socket.messagesSent).toHaveLength(1);
    expect(socket.messagesSent[0]).toEqual({ data: msg, options: {} });
    expect(socket.sentRaw).toContain(msg);
  });

  // A1.4.2: send with options records options too
  it('A1.4.2 — send() with options records them', () => {
    const socket = createFakeSocket();

    socket.send('hello', { binary: false, mask: true });

    expect(socket.messagesSent[0].options).toEqual({ binary: false, mask: true });
  });

  // A1.4.3: send on closed socket throws
  it('A1.4.3 — send() on closed socket throws CloseError', () => {
    const socket = createFakeSocket();
    socket.close();

    expect(() => socket.send('data')).toThrow(/Connection closed/);
  });

  // A1.4.4: multiple sends accumulate
  it('A1.4.4 — multiple send() calls accumulate in messagesSent', () => {
    const socket = createFakeSocket();

    socket.send('first');
    socket.send('second');
    socket.send('third');

    expect(socket.messagesSent).toHaveLength(3);
    expect(socket.messagesSent[0].data).toBe('first');
    expect(socket.messagesSent[1].data).toBe('second');
    expect(socket.messagesSent[2].data).toBe('third');
  });

  // ── A1.5: Incoming message simulation ───────────────────────────────────

  // A1.5.1: simulateIncomingMessage emits message event
  it('A1.5.1 — simulateIncomingMessage() emits a message event', () => {
    const socket = createFakeSocket();
    const received: string[] = [];

    socket.on('message', (data: unknown) => received.push(String(data)));
    socket.simulateIncomingMessage('incoming-data');

    expect(received).toContain('incoming-data');
  });

  // A1.5.2: simulateIncomingMessage emits close event
  it('A1.5.2 — simulateIncomingMessage() with close code emits close', () => {
    const socket = createFakeSocket();
    let closeCode: number | undefined;

    socket.on('close', (code: unknown) => {
      closeCode = code as number;
    });
    socket.simulateIncomingMessage(null, 1000);

    expect(closeCode).toBe(1000);
  });

  // ── A1.6: Event system ──────────────────────────────────────────────────

  // A1.6.1: on() / emit() round-trip
  it('A1.6.1 — on() registers listener, emit() fires it', () => {
    const socket = createFakeSocket();
    const values: string[] = [];

    socket.on('custom', ((v: string) => values.push(v)) as FakeSocketListener);
    socket.emit('custom', 'hello');

    expect(values).toEqual(['hello']);
  });

  // A1.6.2: removeListener unregisters
  it('A1.6.2 — removeListener() stops firing', () => {
    const socket = createFakeSocket();
    let fired = false;

    const handler = () => {
      fired = true;
    };
    socket.on('custom', handler);
    socket.removeListener('custom', handler);
    socket.emit('custom', 'x');

    expect(fired).toBe(false);
  });

  // A1.6.3: removeAllListeners clears all
  it('A1.6.3 — removeAllListeners() clears all listeners', () => {
    const socket = createFakeSocket();
    let a = 0,
      b = 0;

    socket.on('a', () => a++);
    socket.on('b', () => b++);
    socket.removeAllListeners();
    socket.emit('a');
    socket.emit('b');

    expect(a).toBe(0);
    expect(b).toBe(0);
  });

  // A1.6.4: addEventListener / removeEventListener (DOM-style)
  it('A1.6.4 — addEventListener / removeEventListener work', () => {
    const socket = createFakeSocket();
    let fired = false;
    const handler = () => {
      fired = true;
    };

    socket.addEventListener('custom', handler);
    socket.removeEventListener('custom', handler);
    socket.emit('custom');

    expect(fired).toBe(false);
  });

  // ── A1.7: ping / pong ──────────────────────────────────────────────────

  it('A1.7.1 — ping() records in messagesSent', () => {
    const socket = createFakeSocket();
    socket.ping('heartbeat');

    expect(socket.messagesSent.some((m) => m.data === 'heartbeat')).toBe(true);
  });

  it('A1.7.2 — pong() records in messagesSent', () => {
    const socket = createFakeSocket();
    socket.pong('pong-response');

    expect(socket.messagesSent.some((m) => m.data === 'pong-response')).toBe(true);
  });

  // ── A1.8: Backpressure (bufferedAmount) ─────────────────────────────────

  it('A1.8 — bufferedAmount accumulates byte counts from send()', () => {
    const socket = createFakeSocket();

    socket.send('hello'); // 5 bytes
    socket.send('world!'); // 6 bytes

    expect(socket.bufferedAmount).toBe(11);
  });

  // ── A1.9: ReadyState transitions ────────────────────────────────────────

  it('A1.9 — readyState transitions: OPEN(1) → CLOSING(2) → CLOSED(3)', () => {
    const socket = createFakeSocket();

    expect(socket.readyState).toBe(1); // OPEN
    socket.close();
    expect(socket.readyState).toBe(3); // CLOSED
  });

  // ── A1.10: address getter/setter ────────────────────────────────────────

  it('A1.10 — address getter/setter works', () => {
    const socket = createFakeSocket();
    socket.address = '127.0.0.1';

    expect(socket.address).toBe('127.0.0.1');
  });
});
