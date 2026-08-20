import { describe, expect, it } from 'vitest';
import { generateShareLink } from './share-link.js';

describe('generateShareLink', () => {
  it('returns a string starting with the origin', () => {
    const link = generateShareLink('game', 'abc123');
    expect(link.startsWith('/share/')).toBe(true);
  });

  it('includes the resource type and id', () => {
    const link = generateShareLink('duel', '0xdead');
    expect(link).toContain('/share/duel/0xdead');
  });

  it('appends a nanoid slug parameter', () => {
    const link = generateShareLink('duel', '0xdead');
    // Format: /share/duel/0xdead?slug=<nanoid>
    expect(link).toMatch(/^\/share\/duel\/0xdead\?slug=[a-zA-Z0-9_-]+$/);
  });

  it('generates different slugs for consecutive calls', () => {
    const a = generateShareLink('duel', '0xaaa');
    const b = generateShareLink('duel', '0xaaa');
    expect(a).not.toBe(b);
  });
});
