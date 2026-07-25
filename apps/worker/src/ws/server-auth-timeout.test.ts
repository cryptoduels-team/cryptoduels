/**
 * Server — auth timeout 10s.
 *
 * Verify that AUTH_TIMEOUT_MS is 10_000 (10s), not 45_000 (45s).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Item 27 — Auth timeout 10s (AT)', () => {
  it('AT.1 — AUTH_TIMEOUT_MS is 10_000, not 45_000', () => {
    const serverPath = join(__dirname, 'server.ts');
    const content = readFileSync(serverPath, 'utf-8');

    expect(content).toMatch(/AUTH_TIMEOUT_MS\s*=\s*10[_]?000/);
    expect(content).not.toMatch(/AUTH_TIMEOUT_MS\s*=\s*45[_]?000/);
  });

  it('AT.2 — auth timeout comment mentions 10 seconds', () => {
    const serverPath = join(__dirname, 'server.ts');
    const content = readFileSync(serverPath, 'utf-8');

    expect(content).toMatch(/10 seconds/);
  });
});
