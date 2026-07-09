import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('layout.tsx metadata (seo-06)', () => {
  const layoutPath = resolve(__dirname, '../../../app/layout.tsx');
  const content = readFileSync(layoutPath, 'utf-8');

  it('title uses template object with "%s | CryptoDuels" pattern', () => {
    expect(content).toMatch(/title:\s*\{/);
    expect(content).toContain("template: '%s | CryptoDuels'");
  });

  it('title has a default value for pages without explicit title', () => {
    expect(content).toMatch(/default:\s*['"]/);
  });

  it('metadataBase is set for absolute URL resolution', () => {
    expect(content).toMatch(/metadataBase:\s*new URL\(/);
  });
});
