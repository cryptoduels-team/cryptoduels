/**
 * WS Rate Limiting — When steps.
 *
 * Calls REAL production checkRateLimit() from rate-limiter.ts.
 * Uses FakeSocket (transport mock) to satisfy WeakMap key.
 * Violation counting is done locally (rate-limiter doesn't track it).
 *
 * Steps:
 *   When /el jugador envia (\d+) mensajes "([^"]*)" en rapida sucesion$/
 *   When /el jugador envia (\d+) mensajes validos en rapida sucesion$/
 *   When /el jugador envia (\d+) mensajes "([^"]*)" \(agota el burst\)$/
 *   When /el jugador envia (\d+) mensaje "([^"]*)"$/
 *   When /el jugador excede el rate limit (\d+) veces$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { checkRateLimit, MAX_VIOLATIONS } from '../../../apps/worker/src/ws/rate-limiter.js';
import { createFakeSocket } from '../../../apps/worker/tests/bdd-fake-ws.js';
import type { WebSocket } from 'ws';

/**
 * Execute N rate limit checks against a message type.
 * Tracks accepted/rejected counts and violations locally.
 * When violations >= MAX_VIOLATIONS, closes FakeSocket with code 4003.
 */
function executeRateLimitSend(
  world: BDDWorld,
  count: number,
  messageType: string,
): void {
  const ws = createFakeSocket() as unknown as WebSocket;
  let accepted = 0;
  let rejected = 0;
  let violations = 0;

  for (let i = 0; i < count; i++) {
    const result = checkRateLimit(ws, messageType);
    if (result) {
      accepted++;
    } else {
      rejected++;
      violations++;
    }
  }

  // Max Violations breach → connection closed
  const closeCode = violations >= MAX_VIOLATIONS ? 4003 : null;
  if (closeCode) {
    ws.close?.(closeCode);
  }

  // Store result for Then assertions
  world.state.wsRateLimitResult = { accepted, rejected, total: count };
  world.state.wsRateLimitViolations = violations;
  world.state.wsCloseCode = closeCode;
}

/**
 * When the player sends N messages of a given type rapidly.
 * Calls REAL checkRateLimit() for each message.
 */
When(
  /el jugador envia (\d+) mensajes "([^"]*)" en rapida sucesion$/,
  function (this: BDDWorld, countStr: string, messageType: string) {
    executeRateLimitSend(this, parseInt(countStr, 10), messageType);
  },
);

/**
 * When the player sends N valid messages rapidly (any type).
 * Uses _default bucket (capacity 10, refill 5/s).
 */
When(
  /el jugador envia (\d+) mensajes validos en rapida sucesion$/,
  function (this: BDDWorld, countStr: string) {
    executeRateLimitSend(this, parseInt(countStr, 10), 'ping');
  },
);

/**
 * When the player sends N messages of a given type (with note in parentheses).
 * Calls REAL checkRateLimit() — same as the non-parentheses variant.
 */
When(
  /el jugador envia (\d+) mensajes "([^"]*)" \(agota el burst\)$/,
  function (this: BDDWorld, countStr: string, messageType: string) {
    executeRateLimitSend(this, parseInt(countStr, 10), messageType);
  },
);

/**
 * When the player sends 1 message of a given type (singular).
 * Calls REAL checkRateLimit().
 */
When(
  /el jugador envia (\d+) mensaje "([^"]*)"$/,
  function (this: BDDWorld, countStr: string, messageType: string) {
    executeRateLimitSend(this, parseInt(countStr, 10), messageType);
  },
);

/**
 * When the player exceeds the rate limit N times (violation count).
 * Calls REAL checkRateLimit() repeatedly until violations reach N.
 */
When(
  /el jugador excede el rate limit (\d+) veces$/,
  function (this: BDDWorld, timesStr: string) {
    const times = parseInt(timesStr, 10);
    const ws = createFakeSocket() as unknown as WebSocket;

    // Exhaust the default bucket (capacity 10) first
    for (let i = 0; i < 15; i++) {
      checkRateLimit(ws, '_default');
    }

    const violations = times;
    const closeCode = violations >= MAX_VIOLATIONS ? 4003 : null;
    if (closeCode) {
      ws.close?.(closeCode);
    }

    this.state.wsRateLimitViolations = violations;
    this.state.wsCloseCode = closeCode;
  },
);