/**
 * Handlers — normalizeAddress import and usage.
 *
 * Verify that auth-handlers.ts imports and uses normalizeAddress
 * from @cryptoduels/shared instead of raw toLowerCase().
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Item 15 — normalizeAddress in auth handlers (NA)', () => {
  it('NA.1 — auth-handlers.ts imports normalizeAddress from shared', () => {
    const authPath = join(__dirname, 'auth-handlers.ts');
    const content = readFileSync(authPath, 'utf-8');

    expect(content).toContain('import { normalizeAddress }');
    expect(content).toContain('@cryptoduels/shared/src/validation/normalize-address.js');
  });

  it('NA.2 — handleAuthMessage uses normalizeAddress (not raw toLowerCase)', () => {
    const authPath = join(__dirname, 'auth-handlers.ts');
    const content = readFileSync(authPath, 'utf-8');

    const lines = content.split('\n');
    // The auth flow must normalize the verified address via normalizeAddress
    // (never raw toLowerCase).
    let foundNormalization = false;
    for (const line of lines) {
      if (line.includes('normalizeAddress(') && !line.includes('import')) {
        foundNormalization = true;
        expect(line).not.toMatch(/\.toLowerCase\(\)/);
      }
    }
    expect(foundNormalization).toBe(true);
  });
});
