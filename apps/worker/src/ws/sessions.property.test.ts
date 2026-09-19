/**
 * Property-based invariants for SessionManager — §1 of `docs/constitutions/WS-SERVER-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 4 it() blocks (INV-NotifyBackpressureSafety has 2: open+ok, closed-or-backpressured).
 */

import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { CLOSE_CODES } from './close-codes.js';
import { SessionManager } from './sessions.js';
import type { AuthenticatedWebSocket } from './types.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

// Mirror of the threshold constant in `sessions.ts`. Drift breaks INV-NotifyBackpressureSafety.
const BACKPRESSURE_THRESHOLD = 64 * 1024;

// ─── Helpers ──────────────────────────────────────────────────────────────

/** 20-byte hex from a numeric seed — collision-free address domain (skip 0x000…). */
function addressFromSeed(n: number): `0x${string}` {
  // n+1 ensures we never produce the zero address sentinel (arbitrary bootstrap collision guard).
  return `0x${(n + 1).toString(16).padStart(40, '0')}` as `0x${string}`;
}

interface MockSessionWs {
  readyState: number;
  bufferedAmount: number;
  send: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  terminate: ReturnType<typeof vi.fn>;
  ping: ReturnType<typeof vi.fn>;
  isAlive: boolean;
  authenticated: boolean;
  connectedAt: number;
  rateLimitViolations: number;
}

function createMockSessionWs(
  opts: { readyState?: number; bufferedAmount?: number } = {},
): MockSessionWs {
  return {
    readyState: opts.readyState ?? WebSocket.OPEN,
    bufferedAmount: opts.bufferedAmount ?? 0,
    send: vi.fn(),
    close: vi.fn(),
    terminate: vi.fn(),
    ping: vi.fn(),
    isAlive: true,
    authenticated: true,
    connectedAt: Date.now(),
    rateLimitViolations: 0,
  };
}

/** Cast helper — SUT only consumes the structural subset (readyState, bufferedAmount, send, close). */
function asAuthWs(ws: MockSessionWs): AuthenticatedWebSocket {
  return ws as unknown as AuthenticatedWebSocket;
}

const samplePayload = {
  type: 'queue:joined',
  correlationId: 'sample-corr',
  payload: { tier: 1, position: 1 },
} as unknown as ServerMessage;

// ─── INV-SessionUniqueness ────────────────────────────────────────────────
//
// For any sequence of register(addr_i, ws_i) calls, after all calls:
//   - sessions.size === uniqueAddresses(addresses).size
//   - For each address, sessions.get(addr) is the LAST ws registered for that addr
//   - All replaced sockets received close(SESSION_REPLACED) IF their readyState was OPEN
//
// Why it matters: two clients reconnecting with the same wallet must not coexist,
// or notifyPlayer would race between sockets and bot/queue cleanup would target a
// dead session (server.ts:156-158 currentSession === ws guard depends on this).

describe('SessionManager · property-based invariants', () => {
  it('INV-SessionUniqueness — at most 1 OPEN session per address; replaces close prior', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Pool of 1-5 distinct addresses, each used 1-4 times (replacements).
        fc.uniqueArray(fc.integer({ min: 0, max: 4 }), { minLength: 1, maxLength: 5 }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 4 }), fc.boolean()), {
          minLength: 1,
          maxLength: 12,
        }),
        async (addrSeeds, ops) => {
          const sm = new SessionManager();
          const lastWsByAddr = new Map<`0x${string}`, MockSessionWs>();
          const replacedOpen: MockSessionWs[] = [];

          for (const [addrIdx, openState] of ops) {
            // Map operation address index into our pool (modular wrap so all ops are valid).
            const addr = addressFromSeed(addrSeeds[addrIdx % addrSeeds.length] as number);
            const ws = createMockSessionWs({
              readyState: openState ? WebSocket.OPEN : WebSocket.CLOSED,
            });
            const prior = lastWsByAddr.get(addr);
            sm.register(addr, asAuthWs(ws));
            if (prior && prior.readyState === WebSocket.OPEN) replacedOpen.push(prior);
            lastWsByAddr.set(addr, ws);
          }

          // Sanity: SUT was actually exercised (avoids vacuous pass).
          expect(sm.onlineCount).toBeGreaterThan(0);

          // Invariant 1: cardinality matches unique addresses observed.
          expect(sm.onlineCount).toBe(lastWsByAddr.size);

          // Invariant 2: each address resolves to its LAST registration.
          for (const [addr, ws] of lastWsByAddr) {
            expect(sm.get(addr)).toBe(ws);
          }

          // Invariant 3: every replaced OPEN socket received SESSION_REPLACED close.
          for (const replaced of replacedOpen) {
            expect(replaced.close).toHaveBeenCalledWith(
              CLOSE_CODES.SESSION_REPLACED,
              'New session opened',
            );
          }
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-NotifyBackpressureSafety (2 it() blocks) ──────────────────────
  //
  // notifyPlayer:
  //   - returns true AND ws.send is called with JSON, IFF readyState===OPEN AND bufferedAmount<=64KB
  //   - returns false AND ws.send is NOT called, IF readyState!==OPEN OR bufferedAmount>64KB
  //
  // Why split: two SUT branches. Single it() asserting both with `if` would hide
  // a regression in either branch (branch-coverage gap anti-pattern). Two it()
  // blocks force each branch to be exercised independently.

  it('INV-NotifyBackpressureSafety — OPEN + buffer<=64KB → send + true', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 4 }),
        fc.integer({ min: 0, max: BACKPRESSURE_THRESHOLD }),
        async (addrSeed, buffer) => {
          const sm = new SessionManager();
          const addr = addressFromSeed(addrSeed);
          const ws = createMockSessionWs({ readyState: WebSocket.OPEN, bufferedAmount: buffer });
          sm.register(addr, asAuthWs(ws));

          const result = sm.notifyPlayer(addr, samplePayload);

          // Sanity: registered ws is what we got.
          expect(sm.get(addr)).toBe(ws);

          // Invariant: success path observable side-effect.
          expect(result).toBe(true);
          expect(ws.send).toHaveBeenCalledOnce();
          expect(ws.send).toHaveBeenCalledWith(JSON.stringify(samplePayload));
        },
      ),
      { numRuns: 20 },
    );
  });

  it('INV-NotifyBackpressureSafety — !OPEN OR buffer>64KB → no send + false', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 4 }),
        fc.oneof(
          // CLOSED with any buffer
          fc.tuple(
            fc.constant(WebSocket.CLOSED),
            fc.integer({ min: 0, max: BACKPRESSURE_THRESHOLD * 2 }),
          ),
          // CLOSING with any buffer
          fc.tuple(
            fc.constant(WebSocket.CLOSING),
            fc.integer({ min: 0, max: BACKPRESSURE_THRESHOLD * 2 }),
          ),
          // OPEN but over threshold
          fc.tuple(
            fc.constant(WebSocket.OPEN),
            fc.integer({ min: BACKPRESSURE_THRESHOLD + 1, max: BACKPRESSURE_THRESHOLD * 4 }),
          ),
        ),
        async (addrSeed, [readyState, buffer]) => {
          const sm = new SessionManager();
          const addr = addressFromSeed(addrSeed);
          const ws = createMockSessionWs({ readyState, bufferedAmount: buffer });
          sm.register(addr, asAuthWs(ws));

          const result = sm.notifyPlayer(addr, samplePayload);

          // Sanity: registration happened (rules out arbitrary that never registered).
          expect(sm.get(addr)).toBe(ws);

          // Invariant: failure path — neither branch sends.
          expect(result).toBe(false);
          expect(ws.send).not.toHaveBeenCalled();
        },
      ),
      { numRuns: 20 },
    );
  });

  // ─── INV-CloseAllDrains ────────────────────────────────────────────────
  //
  // closeAll(code, reason) post-condition: for every OPEN socket pre-close, ws.close was called
  // exactly once with the provided code+reason; CLOSED/CLOSING sockets are NOT touched (only
  // sockets in OPEN state matter — close() on already-closed is a no-op semantically but the
  // SUT skips them); after, sm.onlineCount === 0.
  //
  // Why it matters: graceful shutdown (drainingSeconds=30) drains ALL sessions before exiting.
  // A regression that left sockets open would block process exit and leak handles.

  it('INV-CloseAllDrains — closes every OPEN socket and clears the map', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.integer({ min: 0, max: 9 }), { minLength: 1, maxLength: 10 }),
        // Per-socket readyState. Three-way oneof exercises ALL non-OPEN branches the
        // SUT skips (CLOSED + CLOSING) — backs the inline comment claim above that
        // both are not touched.
        fc.array(
          fc.oneof(
            fc.constant(WebSocket.OPEN),
            fc.constant(WebSocket.CLOSED),
            fc.constant(WebSocket.CLOSING),
          ),
          { minLength: 1, maxLength: 10 },
        ),
        fc.integer({ min: 1000, max: 4999 }),
        async (addrSeeds, readyStates, code) => {
          const sm = new SessionManager();
          const sockets: { ws: MockSessionWs; wasOpen: boolean }[] = [];
          for (let i = 0; i < addrSeeds.length; i++) {
            const readyState = readyStates[i % readyStates.length] ?? WebSocket.OPEN;
            const wasOpen = readyState === WebSocket.OPEN;
            const ws = createMockSessionWs({ readyState });
            sm.register(addressFromSeed(addrSeeds[i] as number), asAuthWs(ws));
            sockets.push({ ws, wasOpen });
          }

          const sizeBefore = sm.onlineCount;
          // Sanity: registrations actually happened.
          expect(sizeBefore).toBe(addrSeeds.length);

          sm.closeAll(code, 'shutdown-property');

          // Invariant 1: map drained to zero.
          expect(sm.onlineCount).toBe(0);

          // Invariant 2: every previously-OPEN socket got close() with code+reason.
          for (const { ws, wasOpen } of sockets) {
            if (wasOpen) {
              expect(ws.close).toHaveBeenCalledWith(code, 'shutdown-property');
            } else {
              expect(ws.close).not.toHaveBeenCalled();
            }
          }
        },
      ),
      { numRuns: 20 },
    );
  });
});
