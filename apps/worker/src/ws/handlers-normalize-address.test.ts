/**
 * Handlers — normalizeAddress import and usage.
 *
 * Verify that handlers.ts imports and uses normalizeAddress
 * from @cryptoduels/shared instead of raw toLowerCase().
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('Item 15 — normalizeAddress in handlers (NA)', () => {
  it('NA.1 — handlers.ts imports normalizeAddress from shared', () => {
    const handlersPath = join(__dirname, 'handlers.ts');
    const content = readFileSync(handlersPath, 'utf-8');

    expect(content).toContain("import { normalizeAddress }");
    expect(content).toContain(
      '@cryptoduels/shared/src/validation/normalize-address.js',
    );
  });

  it('NA.2 — handleAuthMessage uses normalizeAddress (not raw toLowerCase)', () => {
    const handlersPath = join(__dirname, 'handlers.ts');
    const content = readFileSync(handlersPath, 'utf-8');

    const lines = content.split('\n');
    let foundAddressAssignment = false;
    for (const line of lines) {
      if (line.includes('ws.address =') && line.includes('authResult')) {
        foundAddressAssignment = true;
        expect(line).toMatch(/normalizeAddress/);
        expect(line).not.toMatch(/\.toLowerCase\(\)/);
      }
    }
    expect(foundAddressAssignment).toBe(true);
  });
});
