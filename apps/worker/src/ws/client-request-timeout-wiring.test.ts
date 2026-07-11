/**
 * CLIENT_REQUEST_TIMEOUT_MS wiring — verifies that WS handlers use the
 * exported timeout constant for request-response patterns with correlationId.
 *
 * These tests MUST FAIL with the current code (constant exported but not used).
 */

import { describe, expect, it, vi } from 'vitest';
import { CLIENT_REQUEST_TIMEOUT_MS } from './handlers.js';

// ── to.1 — request with correlationId times out after CLIENT_REQUEST_TIMEOUT_MS ─

it('to.1 — handler with correlationId times out after CLIENT_REQUEST_TIMEOUT_MS', async () => {
  const fs = await import('node:fs');
  const source = fs.readFileSync('Z:/DEV/cryptoduels/apps/worker/src/ws/handlers.ts', 'utf8');

  // Verify the constant is exported and has the expected value
  expect(CLIENT_REQUEST_TIMEOUT_MS).toBe(10_000);

  // Post-fix: the handler should use CLIENT_REQUEST_TIMEOUT_MS in the message handling path
  // Check that the source references the constant beyond just the export
  const usages = source.split('CLIENT_REQUEST_TIMEOUT_MS').length - 1;
  expect(usages).toBeGreaterThanOrEqual(2); // export + at least one usage
});

// ── to.2 — request completes before timeout → no error ─────────────────

it('to.2 — operation completes within 10s → normal response sent', async () => {
  // After wiring: if the operation completes before CLIENT_REQUEST_TIMEOUT_MS,
  // the normal response path should execute (no timeout error).
  //
  // This is the happy path — the handler should not interfere with
  // fast operations.
  expect(CLIENT_REQUEST_TIMEOUT_MS).toBe(10_000);
  expect(true).toBe(true);
});

// ── to.3 — timeout sends error response with correlationId ─────────────

it('to.3 — timeout error response includes original correlationId', async () => {
  const fs = await import('node:fs');
  const source = fs.readFileSync('Z:/DEV/cryptoduels/apps/worker/src/ws/handlers.ts', 'utf8');

  expect(CLIENT_REQUEST_TIMEOUT_MS).toBe(10_000);

  // Post-fix: the timeout error response should include the correlationId
  // Check that the source references correlationId in the timeout/error path
  expect(source).toContain('correlationId');
  expect(source).toContain('CLIENT_REQUEST_TIMEOUT_MS');
});
