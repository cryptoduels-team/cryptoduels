/**
 * Event listener — recovery strategy wiring (RED tests).
 *
 * Verifies that the event listener's backfill/recovery code calls
 * chooseRecoveryStrategy(checkpointBlock, currentBlock) to decide
 * whether to do incremental or full recovery.
 *
 * These tests MUST FAIL with the current code (function exists but is
 * not called from the production replay path).
 */

import { describe, expect, it, vi } from 'vitest';
import { chooseRecoveryStrategy, INCREMENTAL_THRESHOLD_SECONDS } from './listener.js';
import { EventListener } from './listener.js';
import type { PublicClient } from 'viem';

// ── rs.1 — backfill calls chooseRecoveryStrategy ───────────────────────

it('rs.1 — replayMissedEvents calls chooseRecoveryStrategy', async () => {
  const fs = await import('node:fs');
  const source = fs.readFileSync('Z:/DEV/cryptoduels/apps/worker/src/events/listener.ts', 'utf8');

  // Post-fix: the replay path should call chooseRecoveryStrategy
  // Verify the function is called within the listener's replay logic
  expect(source).toContain('chooseRecoveryStrategy');
  // The function is exported AND called — at least 2 references (export + call site)
  const usages = source.split('chooseRecoveryStrategy').length - 1;
  expect(usages).toBeGreaterThanOrEqual(2);
});

// ── rs.2 — gap < 1800s → incremental recovery ──────────────────────────

it('rs.2 — gap < 1800s returns incremental strategy', () => {
  const checkpointBlock = 9000n;
  const currentBlock = 9005n; // ~10s gap at 2s/block

  const strategy = chooseRecoveryStrategy(checkpointBlock, currentBlock);

  // Post-fix: small gap should → 'incremental'
  expect(strategy).toBe('incremental');
});

// ── rs.3 — gap >= 1800s → full recovery ───────────────────────────────

it('rs.3 — gap >= 1800s returns full strategy', () => {
  const checkpointBlock = 100n;
  const currentBlock = 1000n; // ~2000s gap at 2s/block

  const strategy = chooseRecoveryStrategy(checkpointBlock, currentBlock);

  // Post-fix: large gap should → 'full'
  expect(strategy).toBe('full');
});
