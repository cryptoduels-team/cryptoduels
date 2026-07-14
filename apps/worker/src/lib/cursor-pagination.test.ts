import { describe, it, expect } from 'vitest';
import { encodeCursor, decodeCursor, paginate, type PageResult } from './cursor-pagination.js';

describe('encodeCursor / decodeCursor', () => {
  it('round-trips a cursor with offset and extra data', () => {
    const cursor = encodeCursor({ offset: 20, extra: { gameType: 'coin_flip' } });
    const decoded = decodeCursor(cursor)!;
    expect(decoded.offset).toBe(20);
    expect(decoded.extra).toEqual({ gameType: 'coin_flip' });
  });

  it('round-trips with no extra data', () => {
    const cursor = encodeCursor({ offset: 0 });
    const decoded = decodeCursor(cursor)!;
    expect(decoded.offset).toBe(0);
    expect(decoded.extra).toBeUndefined();
  });

  it('returns null for invalid cursor', () => {
    expect(decodeCursor('not-a-cursor')).toBeNull();
    expect(decodeCursor('')).toBeNull();
  });
});

describe('paginate', () => {
  const items = Array.from({ length: 50 }, (_, i) => ({ id: i, name: `item-${i}` }));

  it('returns first page with nextCursor', () => {
    const result = paginate({ items, pageSize: 10 });
    expect(result.data).toHaveLength(10);
    expect(result.data[0].id).toBe(0);
    expect(result.data[9].id).toBe(9);
    expect(result.nextCursor).toBeTruthy();
  });

  it('returns middle page via cursor', () => {
    const cursor = encodeCursor({ offset: 20 });
    const result = paginate({ items, pageSize: 10, cursor });
    expect(result.data).toHaveLength(10);
    expect(result.data[0].id).toBe(20);
    expect(result.data[9].id).toBe(29);
    expect(result.nextCursor).toBeTruthy();
  });

  it('returns last page with no nextCursor', () => {
    const cursor = encodeCursor({ offset: 45 });
    const result = paginate({ items, pageSize: 10, cursor });
    expect(result.data).toHaveLength(5);
    expect(result.data[0].id).toBe(45);
    expect(result.nextCursor).toBeNull();
  });

  it('returns empty array when offset exceeds items', () => {
    const cursor = encodeCursor({ offset: 100 });
    const result = paginate({ items, pageSize: 10, cursor });
    expect(result.data).toHaveLength(0);
    expect(result.nextCursor).toBeNull();
  });

  it('passes extra data through to next cursor', () => {
    const cursor = encodeCursor({ offset: 10, extra: { gameType: 'dice' } });
    const result = paginate({ items, pageSize: 10, cursor });
    // The next cursor should contain the extra data from the request
    if (result.nextCursor) {
      const next = decodeCursor(result.nextCursor);
      expect(next?.extra).toEqual({ gameType: 'dice' });
    }
  });
});
