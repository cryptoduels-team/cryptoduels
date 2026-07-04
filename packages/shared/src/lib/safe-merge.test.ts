import { describe, it, expect } from 'vitest';
import { safeMerge } from './safe-merge.js';

describe('safeMerge', () => {
  it('system fields override user fields with same key', () => {
    const system = { role: 'admin', permissions: ['all'] as const };
    const user = { name: 'alice', role: 'user' as string };
    const merged = safeMerge(system, user);
    expect(merged.role).toBe('admin');
  });

  it('user fields are preserved when they do not conflict', () => {
    const system = { role: 'admin' };
    const user = { name: 'alice', score: 42 };
    const merged = safeMerge(system, user);
    expect(merged.name).toBe('alice');
    expect(merged.score).toBe(42);
  });

  it('returns a single object with both key sets', () => {
    const system = { a: 1 };
    const user = { b: 2 };
    const merged = safeMerge(system, user);
    expect(Object.keys(merged).sort()).toEqual(['a', 'b']);
    expect(merged.a).toBe(1);
    expect(merged.b).toBe(2);
  });
});
