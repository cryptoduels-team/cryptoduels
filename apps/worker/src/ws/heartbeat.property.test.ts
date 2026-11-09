/**
 * Property-based invariants for Heartbeat — §1 of `docs/constitutions/WS-SERVER-CONSTITUTION.md`.
 * fast-check 4.7. 1 INV-X / 1 it() block (the dual-branch invariant is asserted in
 * one body because both branches are observed per tick and the SUT path is exercised
 * positionally, not exclusively — see sanity assertion below).
 */

import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { Heartbeat } from './heartbeat.js';
import type { SessionManager } from './sessions.js';
import type { AuthenticatedWebSocket } from './types.js';

// Mirror of HEARTBEAT_INTERVAL_MS in `heartbeat.ts`. Drift breaks the timer advance assertion.
const HEARTBEAT_INTERVAL_MS = 30_000;

interface MockHeartbeatWs {
  isAlive: boolean;
  address: `0x${string}`;
  readyState: number;
  terminate: ReturnType<typeof vi.fn>;
  ping: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
  authenticated: boolean;
  connectedAt: number;
  rateLimitViolations: number;
}

function makeWs(opts: { isAlive: boolean; address: `0x${string}` }): MockHeartbeatWs {
  return {
    isAlive: opts.isAlive,
    address: opts.address,
    // INV-HeartbeatTermination assumes OPEN sockets — non-OPEN handling is
    // covered by HB.6/HB.7/HB.8 in heartbeat.test.ts. Keep this default
    // explicit so the property test exercises the alive/dead branches only.
    readyState: WebSocket.OPEN,
    terminate: vi.fn(),
    // heartbeat.ts calls ws.close(code, reason) for dead sockets before
    // terminating them.  Without this the production code throws and the
    // try/catch suppresses the dead-socket branch, causing only the alive
    // branch to be exercised (assertion `totalActions === aliveFlags.length`
    // fails because one socket was silently skipped).
    close: vi.fn(),
    ping: vi.fn(),
    authenticated: true,
    connectedAt: 0,
    rateLimitViolations: 0,
  };
}

/** Cast helper — Heartbeat consumes only `isAlive`, `address`, `terminate()`, `ping()`. */
function asAuthWs(ws: MockHeartbeatWs): AuthenticatedWebSocket {
  return ws as unknown as AuthenticatedWebSocket;
}

function addressFromSeed(n: number): `0x${string}` {
  return `0x${(n + 1).toString(16).padStart(40, '0')}` as `0x${string}`;
}

function makeSessions(clients: MockHeartbeatWs[]): {
  sm: SessionManager;
  remove: ReturnType<typeof vi.fn>;
} {
  const remove = vi.fn();
  const authWsList = clients.map(asAuthWs);
  const sm = {
    values: () => authWsList[Symbol.iterator](),
    remove,
  } as unknown as SessionManager;
  return { sm, remove };
}

describe('Heartbeat · property-based invariants', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ─── INV-HeartbeatTermination ─────────────────────────────────────────
  //
  // For any pool of N sockets with arbitrary isAlive flags, after exactly one
  // tick of HEARTBEAT_INTERVAL_MS (30s):
  //   - every socket with isAlive=false at tick time → ws.terminate() called once
  //     AND sessions.remove(addr) called once (so the dead session does not linger).
  //   - every socket with isAlive=true at tick time → ws.ping() called once
  //     AND its isAlive flag was flipped to false (so the next tick will terminate
  //     it if no pong returned).
  //   - terminated sockets are NOT also pinged in the same tick.
  //
  // Why it matters: zombie connections (no FIN, no RST, just black-hole route)
  // hold onto the player address and block reconnect. Heartbeat is the only
  // detector — `ws.on('close')` never fires for these. A regression that pings
  // dead sockets or terminates alive ones leaks resources or kicks live players.

  it('INV-HeartbeatTermination — dead → terminate+remove; alive → ping+isAlive=false', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Force mixed branches: shrinking on `fc.array(fc.boolean())` can converge to
        // single-element single-state arrays that exercise only ONE branch. Forcing
        // ≥1 alive AND ≥1 dead per run guarantees BOTH branches run on every iteration,
        // closing the branch-coverage gap a pure boolean array would leave open.
        fc
          .tuple(
            fc.array(fc.constant(true), { minLength: 1, maxLength: 4 }),
            fc.array(fc.constant(false), { minLength: 1, maxLength: 4 }),
          )
          .map(([aliveOnes, deadZeros]) => [...aliveOnes, ...deadZeros]),
        async (aliveFlags) => {
          const sockets = aliveFlags.map((alive, i) =>
            makeWs({ isAlive: alive, address: addressFromSeed(i) }),
          );
          const { sm, remove } = makeSessions(sockets);
          const hb = new Heartbeat(sm);

          hb.start();
          // Exactly one tick — multiple ticks would re-evaluate isAlive after flip
          // and conflate the "alive at tick T" assertion with later state.
          vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS + 1_000); // + term delay so setTimeout terminates

          const expectedDeadCount = aliveFlags.filter((a) => !a).length;
          const expectedAliveCount = aliveFlags.length - expectedDeadCount;

          // Sanity: SUT iterated all sockets (rules out empty-pool vacuous pass
          // and confirms the values() iterator was actually consumed).
          const totalActions = sockets.filter(
            (ws) => ws.terminate.mock.calls.length + ws.ping.mock.calls.length > 0,
          ).length;
          expect(totalActions).toBe(aliveFlags.length);

          // Invariant — dead branch.
          for (let i = 0; i < sockets.length; i++) {
            const ws = sockets[i] as MockHeartbeatWs;
            if (!aliveFlags[i]) {
              expect(ws.terminate).toHaveBeenCalledOnce();
              expect(remove).toHaveBeenCalledWith(ws.address);
              // Dead sockets must NOT also be pinged in the same tick.
              expect(ws.ping).not.toHaveBeenCalled();
            } else {
              // Invariant — alive branch.
              expect(ws.ping).toHaveBeenCalledOnce();
              expect(ws.terminate).not.toHaveBeenCalled();
              // isAlive must flip to false (so next tick can detect missing pong).
              expect(ws.isAlive).toBe(false);
            }
          }

          // Cardinality cross-check on remove() — exactly one call per dead socket.
          expect(remove).toHaveBeenCalledTimes(expectedDeadCount);
          // Cardinality cross-check on ping — exactly one per alive socket.
          const totalPings = sockets.reduce((acc, ws) => acc + ws.ping.mock.calls.length, 0);
          expect(totalPings).toBe(expectedAliveCount);

          hb.stop();
        },
      ),
      { numRuns: 25 },
    );
  });
});
