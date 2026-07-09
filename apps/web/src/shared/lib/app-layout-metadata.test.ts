import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('(app)/layout.tsx metadata (seo-07)', () => {
  const layoutPath = resolve(__dirname, '../../../app/(app)/layout.tsx');
  const content = readFileSync(layoutPath, 'utf-8');

  it('exports metadata with robots index:false', () => {
    expect(content).toMatch(/robots:\s*\{/);
    expect(content).toMatch(/index:\s*false/);
  });

  it('exports metadata with robots follow:false', () => {
    expect(content).toMatch(/follow:\s*false/);
  });
});
