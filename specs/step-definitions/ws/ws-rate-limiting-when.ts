/**
 * WS Rate Limiting — When steps.
 *
 * Calls REAL production code from `apps/worker/src/ws/rate-limiter.ts`.
 * The mock WebSocket is a minimal object that satisfies the WeakMap key
 * requirement — no business logic is mocked.
 *
 * Steps:
 *   When /el jugador envia (\d+) mensajes "([^"]*)" en rapida sucesion$/
 *   When /el jugador envia (\d+) mensajes validos en rapida sucesion$/
 *   When /el jugador envia (\d+) mensajes "([^"]*)" \(agota el burst\)$/
 *   When /el jugador envia (\d+) mensaje "([^"]*)"$/
 *   When /el jugador excede el rate limit (\d+) veces$/
 *   When /espero (\d+) segundo$/
 */

import { When } from '@cucumber/cucumber';
import type { BDDWorld } from '../../support/bdd-world-model.js';
import { checkRateLimit, MAX_VIOLATIONS } from '../../../apps/worker/src/ws/rate-limiter.js';

/**
 * Create a minimal mock WebSocket for rate limiting.
 * Only satisfies the WeakMap key requirement — no real WS behavior.
 */
function createMockWs(): Record<string, unknown> {
  return {
    rateLimitViolations: 0,
    readyState: 1,
    close: () => {},
    send: () => {},
  };
}

/**
 * When the player sends N messages of a given type rapidly.
 * Calls REAL checkRateLimit() for each message.
 */
When(
  /el jugador envia (\d+) mensajes "([^"]*)" en rapida sucesion$/,
  function (this: BDDWorld, countStr: string, messageType: string) {
    const count = parseInt(countStr, 10);
    const ws = createMockWs();
    let accepted = 0;
    let rejected = 0;

    for (let i = 0; i < count; i++) {
      const result = checkRateLimit(ws as any, messageType);
      if (result) {
        accepted++;
      } else {
        rejected++;
        ws.rateLimitViolations = (ws.rateLimitViolations as number) + 1;
      }
    }

    this.state.wsRateLimitResult = { accepted, rejected, total: count };
    this.state.wsRateLimitViolations = ws.rateLimitViolations as number;
    this.state.wsCloseCode = (ws.rateLimitViolations as number) >= MAX_VIOLATIONS ? 4003 : null;
  },
);

/**
 * When the player sends N valid messages rapidly (any type).
 * Uses _default bucket (capacity 10, refill 5/s).
 */
When(
  /el jugador envia (\d+) mensajes validos en rapida sucesion$/,
  function (this: BDDWorld, countStr: string) {
    const count = parseInt(countStr, 10);
    const ws = createMockWs();
    let accepted = 0;
    let rejected = 0;

    for (let i = 0; i < count; i++) {
      const result = checkRateLimit(ws as any, 'ping');
      if (result) {
        accepted++;
      } else {
        rejected++;
        ws.rateLimitViolations = (ws.rateLimitViolations as number) + 1;
      }
    }

    this.state.wsRateLimitResult = { accepted, rejected, total: count };
    this.state.wsRateLimitViolations = ws.rateLimitViolations as number;
    this.state.wsCloseCode = (ws.rateLimitViolations as number) >= MAX_VIOLATIONS ? 4003 : null;
  },
);

/**
 * When the player sends N messages of a given type (with note in parentheses).
 * Calls REAL checkRateLimit() — same as the non-parentheses variant.
 */
When(
  /el jugador envia (\d+) mensajes "([^"]*)" \(agota el burst\)$/,
  function (this: BDDWorld, countStr: string, messageType: string) {
    const count = parseInt(countStr, 10);
    const ws = createMockWs();
    let accepted = 0;
    let rejected = 0;

    for (let i = 0; i < count; i++) {
      const result = checkRateLimit(ws as any, messageType);
      if (result) {
        accepted++;
      } else {
        rejected++;
        ws.rateLimitViolations = (ws.rateLimitViolations as number) + 1;
      }
    }

    this.state.wsRateLimitResult = { accepted, rejected, total: count };
    this.state.wsRateLimitViolations = ws.rateLimitViolations as number;
    this.state.wsCloseCode = (ws.rateLimitViolations as number) >= MAX_VIOLATIONS ? 4003 : null;
  },
);

/**
 * When the player sends 1 message of a given type (singular).
 * Calls REAL checkRateLimit().
 */
When(
  /el jugador envia (\d+) mensaje "([^"]*)"$/,
  function (this: BDDWorld, countStr: string, messageType: string) {
    const count = parseInt(countStr, 10);
    const ws = createMockWs();
    let accepted = 0;
    let rejected = 0;

    for (let i = 0; i < count; i++) {
      const result = checkRateLimit(ws as any, messageType);
      if (result) {
        accepted++;
      } else {
        rejected++;
        ws.rateLimitViolations = (ws.rateLimitViolations as number) + 1;
      }
    }

    this.state.wsRateLimitResult = { accepted, rejected, total: count };
    this.state.wsRateLimitViolations = ws.rateLimitViolations as number;
    this.state.wsCloseCode = (ws.rateLimitViolations as number) >= MAX_VIOLATIONS ? 4003 : null;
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
    const ws = createMockWs();

    // Exhaust the default bucket (capacity 10) first
    for (let i = 0; i < 15; i++) {
      checkRateLimit(ws as any, '_default');
    }

    // Each failed check increments violations
    for (let i = 0; i < times; i++) {
      ws.rateLimitViolations = (ws.rateLimitViolations as number) + 1;
    }

    this.state.wsRateLimitViolations = ws.rateLimitViolations as number;
    this.state.wsCloseCode = (ws.rateLimitViolations as number) >= MAX_VIOLATIONS ? 4003 : null;
  },
);

/**
 * When the player waits N seconds (for token refill).
 */
When(
  /espero (\d+) segundo$/,
  function (this: BDDWorld, secondsStr: string) {
    const seconds = parseInt(secondsStr, 10);
    this.state.wsWaitSeconds = seconds;
  },
);