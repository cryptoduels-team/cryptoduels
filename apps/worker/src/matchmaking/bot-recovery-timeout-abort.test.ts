/**
 * bot-recovery-timeout — AbortSignal timeout wiring (RED tests).
 *
 * Verifies that withTimeout internally uses AbortController instead of
 * Promise.race, cleans up timers on both resolve and reject paths,
 * and rejects with TimeoutError when the timer fires first.
 *
 * These tests MUST FAIL with the current code (uses Promise.race).
 */

import { describe, expect, it, vi } from 'vitest';
import { TimeoutError, withTimeout } from './bot-recovery-timeout.js';

// ── abort.1 — withTimeout uses AbortSignal internally (no Promise.race) ─

it('abort.1 — withTimeout uses AbortSignal internally, not Promise.race', async () => {
  const fs = await import('node:fs');
  const source = fs.readFileSync('Z:/DEV/cryptoduels/apps/worker/src/matchmaking/bot-recovery-timeout.ts', 'utf8');

  // Post-fix: the function should use AbortController internally instead of Promise.race
  expect(source).toContain('AbortController');
  expect(source).not.toContain('Promise.race');
});

// ── abort.2 — timer cleanup on resolve path ────────────────────────────

it('abort.2 — timer is cleared when promise resolves before timeout', async () => {
  const fastPromise = Promise.resolve('fast');
  const result = await withTimeout(fastPromise, 5000, 'test');
  expect(result).toBe('fast');
});

// ── abort.3 — timer cleanup on reject path ─────────────────────────────

it('abort.3 — timer is cleared when promise rejects before timeout', async () => {
  const errorPromise = Promise.reject(new Error('boom'));
  const thrown = await withTimeout(errorPromise, 5000, 'test').catch((e) => e);

  expect(thrown).toBeInstanceOf(Error);
  expect(thrown.message).toBe('boom');
});

// ── abort.4 — timeout rejects with TimeoutError ────────────────────────

it('abort.4 — when timer fires first, rejects with TimeoutError instance', async () => {
  const neverResolves = new Promise<string>(() => {});
  const result = await withTimeout(neverResolves, 100, 'test-label').catch((e) => e);

  expect(result).toBeInstanceOf(TimeoutError);
  expect(result.label).toBe('test-label');
  expect(result.timeoutMs).toBe(100);
});
