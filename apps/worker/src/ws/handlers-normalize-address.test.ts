/**
 * Handlers — normalizeAddress import and usage.
 *
 * Verify that handlers.ts imports and uses normalizeAddress
 * from @cryptoduels/shared instead of raw toLowerCase().
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Item 15 — normalizeAddress in handlers (NA)', () => {
  it('NA.1 — handlers.ts imports normalizeAddress from shared', () => {
    const handlersPath = join(__dirname, 'handlers.ts');
    const content = readFileSync(handlersPath, 'utf-8');

    expect(content).toContain('import { normalizeAddress }');
    expect(content).toContain('@cryptoduels/shared/src/validation/normalize-address.js');
  });

  it('NA.2 — handleAuthMessage uses normalizeAddress (not raw toLowerCase)', () => {
    const handlersPath = join(__dirname, 'handlers.ts');
    const content = readFileSync(handlersPath, 'utf-8');

    const lines = content.split('\n');
    // The auth block must normalize the verified address via normalizeAddress
    // (never raw toLowerCase). The refactor hoists the normalized value into a
    // local const (`const address = normalizeAddress(authResult.address)`), so
    // the assertion looks for the normalization call against authResult rather
    // than a specific assignment shape.
    let foundNormalization = false;
    for (const line of lines) {
      if (line.includes('normalizeAddress(authResult.address)')) {
        foundNormalization = true;
        expect(line).not.toMatch(/\.toLowerCase\(\)/);
      }
    }
    expect(foundNormalization).toBe(true);
  });
});
