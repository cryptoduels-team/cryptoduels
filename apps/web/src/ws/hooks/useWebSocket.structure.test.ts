import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Structural tests — verify the file split meets GGA limits and module boundaries.
// These tests are RED before the split and GREEN after.

describe('useWebSocket structure (GGA compliance)', () => {
  it('useWebSocket.ts does not exceed 400 lines (GGA limit)', () => {
    const content = readFileSync(resolve(__dirname, 'useWebSocket.ts'), 'utf-8');
    const lines = content.split('\n');
    const lineCount = lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;
    expect(lineCount).toBeLessThanOrEqual(400);
  });

  it('ws-siwe-auth.ts module exists in ws/lib/', () => {
    const modulePath = resolve(__dirname, '..', 'lib', 'ws-siwe-auth.ts');
    expect(existsSync(modulePath)).toBe(true);
  });

  it('connection-store.ts module exists alongside useWebSocket.ts', () => {
    const modulePath = resolve(__dirname, 'connection-store.ts');
    expect(existsSync(modulePath)).toBe(true);
  });
});
