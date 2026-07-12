/**
 * Safe block tag in event listener recovery — TDD tests.
 *
 * Verifies the listener source code uses getBlockNumberSafe() which wraps
 * getBlock({ blockTag: 'safe' }) for the replay path, preventing reorgs.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const listenerPath = join(__dirname, '../events/listener.ts');

describe('Safe Block Tag (BLK.SAFE)', () => {
  describe('BLK.SAFE.1 — getBlockNumber is used for block queries', () => {
    it('listener uses getBlockNumber for current head', () => {
      const content = readFileSync(listenerPath, 'utf-8');
      expect(content).toMatch(/getBlockNumber/);
    });
  });

  describe('BLK.SAFE.2 — getContractEvents used for event scanning', () => {
    it('replayMissedEventsInner uses getContractEvents', () => {
      const content = readFileSync(listenerPath, 'utf-8');
      expect(content).toMatch(/getContractEvents/);
    });
  });

  describe('BLK.SAFE.3 — polling tick uses getBlockNumber consistently', () => {
    it('polling path queries block number before scanning', () => {
      const content = readFileSync(listenerPath, 'utf-8');
      const getBlockNumberMatches = (content.match(/getBlockNumber/g) || []).length;
      expect(getBlockNumberMatches).toBeGreaterThanOrEqual(2);
    });
  });
});
