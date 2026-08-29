import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..', '..');

describe('p-limit wiring', () => {
  it('p-limit is in package.json dependencies', () => {
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
    expect(pkg.dependencies?.['p-limit']).toBeDefined();
  });

  it('tx-limiter.ts imports p-limit', () => {
    const src = readFileSync(resolve(root, 'src/operator/tx-limiter.ts'), 'utf8');
    expect(src).toContain("from 'p-limit'");
  });

  it('tx-limiter.ts exports limitTx and clearTxLimit', () => {
    const src = readFileSync(resolve(root, 'src/operator/tx-limiter.ts'), 'utf8');
    expect(src).toContain('export function limitTx');
    expect(src).toContain('export function clearTxLimit');
  });

  it('bootstrap.ts imports clearTxLimit', () => {
    const src = readFileSync(resolve(root, 'src/bootstrap.ts'), 'utf8');
    expect(src).toContain('clearTxLimit');
  });
});
