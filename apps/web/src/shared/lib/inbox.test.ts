import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mock sessionStorage
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('sessionStorage', {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      store.delete(key);
    }),
    get length() {
      return store.size;
    },
    clear: vi.fn(() => {
      store.clear();
    }),
    key: vi.fn((_i: number) => null),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const { checkAndMark, clear, size } = await import('./inbox');

describe('Inbox (sessionStorage LRU)', () => {
  it('returns false for a new key (not a duplicate)', () => {
    expect(checkAndMark('msg-001')).toBe(false);
  });

  it('returns true for a duplicate key', () => {
    checkAndMark('msg-001');
    expect(checkAndMark('msg-001')).toBe(true);
  });

  it('tracks size correctly', () => {
    expect(size()).toBe(0);
    checkAndMark('msg-001');
    expect(size()).toBe(1);
    checkAndMark('msg-002');
    expect(size()).toBe(2);
  });

  it('evicts oldest entries when over MAX_SIZE (1000)', () => {
    // Insert 1000 entries
    for (let i = 0; i < 1000; i++) {
      checkAndMark(`msg-${i}`);
    }
    expect(size()).toBe(1000);

    // Insert one more — should evict the oldest (msg-0)
    checkAndMark('msg-overflow');
    expect(size()).toBe(1000);

    // msg-0 should now be unknown (evicted)
    expect(checkAndMark('msg-0')).toBe(false);

    // msg-1 should also be gone
    expect(checkAndMark('msg-1')).toBe(false);

    // msg-999 should still be known
    expect(checkAndMark('msg-999')).toBe(true);

    // msg-overflow should be known
    expect(checkAndMark('msg-overflow')).toBe(true);
  });

  it('clear() empties the inbox', () => {
    checkAndMark('msg-001');
    checkAndMark('msg-002');
    expect(size()).toBe(2);
    clear();
    expect(size()).toBe(0);
  });

  it('updates timestamp on duplicate check (moves to end)', () => {
    checkAndMark('msg-a');
    checkAndMark('msg-b');
    checkAndMark('msg-c');

    // Insert 998 more to reach 1000
    for (let i = 0; i < 997; i++) {
      checkAndMark(`filler-${i}`);
    }
    expect(size()).toBe(1000);

    // Re-check msg-a — should move it to the end (newest)
    // Now msg-b should be oldest
    checkAndMark('msg-a');
    expect(size()).toBe(1000);

    // msg-b should be evicted next (it's now the oldest)
    checkAndMark('overflow-2');
    expect(size()).toBe(1000);
    expect(checkAndMark('msg-b')).toBe(false); // evicted

    // msg-a should still be there (just re-checked)
    expect(checkAndMark('msg-a')).toBe(true); // duplicate (re-checked + moved)
  });

  it('handles empty sessionStorage gracefully', () => {
    store.set('ws:inbox', 'invalid-json');
    // Should not throw
    expect(checkAndMark('msg-001')).toBe(false);
    expect(size()).toBe(1);
  });
});
