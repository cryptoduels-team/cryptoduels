/**
 * Cursor-pagination tests.
 *
 * Coverage:
 * - encodeCursor → base64url JSON round-trips with decodeCursor.
 * - decodeCursor returns null on: undefined, null, empty string,
 *   invalid base64url, non-object JSON, missing fields, non-numeric b/l,
 *   empty id, truncated base64.
 * - paginateByCursor: no duplicates, no gaps across consecutive pages.
 * - Inserting a newer item at the head does NOT shift the next page.
 * - Invalid/corrupt cursor → first page.
 * - limit clamped to [1, 100].
 * - Stable ordering with equal blockNumber.
 * - nextCursor is null on last page.
 */
import { describe, expect, it } from 'vitest';

import { decodeCursor, encodeCursor, paginateByCursor } from './cursor-pagination';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a list of N items descending by blockNumber, logIndex, id. */
function buildItems(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    blockNumber: 20000 - i, // descending
    logIndex: i,
    id: `duel-${i}`,
    data: `item-${i}`,
  }));
}

/** Build items where all share the same blockNumber (tie-breaking test). */
function buildSameBlock(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    blockNumber: 20000,
    logIndex: count - i, // descending logIndex
    id: `duel-${i}`,
    data: `item-${i}`,
  }));
}

// ---------------------------------------------------------------------------
// A: encodeCursor / decodeCursor round-trip
// ---------------------------------------------------------------------------

describe('encodeCursor / decodeCursor', () => {
  it('round-trips correctly', () => {
    const key = { blockNumber: 10000, logIndex: 42, id: 'duel-abc' };
    const encoded = encodeCursor(key);
    const decoded = decodeCursor(encoded);
    expect(decoded).toEqual(key);
  });

  it('produces base64url (no + or / or =)', () => {
    const encoded = encodeCursor({ blockNumber: 1, logIndex: 0, id: 'a' });
    expect(encoded).not.toMatch(/[+/=]/);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('round-trips large numbers', () => {
    const key = { blockNumber: 999999999, logIndex: 9999, id: 'duel-x' };
    const decoded = decodeCursor(encodeCursor(key));
    expect(decoded).toEqual(key);
  });
});

// ---------------------------------------------------------------------------
// B: decodeCursor — null on malformed input
// ---------------------------------------------------------------------------

describe('decodeCursor malformation', () => {
  it('returns null for undefined', () => {
    expect(decodeCursor(undefined)).toBeNull();
  });

  it('returns null for null', () => {
    expect(decodeCursor(null)).toBeNull();
  });

  it('returns null for empty string', () => {
    expect(decodeCursor('')).toBeNull();
  });

  it('returns null for invalid base64url (bad chars)', () => {
    expect(decodeCursor('!!!')).toBeNull();
  });

  it('returns null for truncated base64url', () => {
    expect(decodeCursor('dXNlcmlhbA')).toBeNull(); // missing padding
  });

  it('returns null for valid base64url but non-object JSON', () => {
    // JSON.parse('42') → 42, not an object.
    const encoded = btoa('42').replace(/\+/g, '-').replace(/\//g, '_');
    expect(decodeCursor(encoded)).toBeNull();
  });

  it('returns null for JSON object missing required fields', () => {
    const partial = btoa(JSON.stringify({ blockNumber: 1 }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    expect(decodeCursor(partial)).toBeNull();
  });

  it('returns null when blockNumber is not a number (string)', () => {
    const malformed = btoa(JSON.stringify({ b: 'abc', l: 1, i: 'x' }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    expect(decodeCursor(malformed)).toBeNull();
  });

  it('returns null when logIndex is not a number (string)', () => {
    const malformed = btoa(JSON.stringify({ b: 1, l: 'abc', i: 'x' }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    expect(decodeCursor(malformed)).toBeNull();
  });

  it('returns null when id is missing', () => {
    const malformed = btoa(JSON.stringify({ b: 1, l: 1 }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    expect(decodeCursor(malformed)).toBeNull();
  });

  it('returns null when id is empty string', () => {
    const malformed = btoa(JSON.stringify({ b: 1, l: 1, i: '' }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    expect(decodeCursor(malformed)).toBeNull();
  });

  it('returns null when blockNumber is null', () => {
    const malformed = btoa(JSON.stringify({ b: null, l: 1, i: 'x' }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    expect(decodeCursor(malformed)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// C: paginateByCursor — no duplicates, no gaps
// ---------------------------------------------------------------------------

describe('paginateByCursor invariants', () => {
  it('C-1: no duplicates across consecutive pages', () => {
    const items = buildItems(20);
    const limit = 5;

    let cursor: string | null = null;
    const allIds: string[] = [];

    do {
      const result: { items: typeof items; nextCursor: string | null } = paginateByCursor(
        items,
        cursor,
        limit,
      );
      for (const item of result.items) {
        allIds.push((item as unknown as { id: string }).id);
      }
      cursor = result.nextCursor;
    } while (cursor);

    // Every id appears exactly once.
    const unique = new Set(allIds);
    expect(unique.size).toBe(allIds.length);
    expect(unique.size).toBe(items.length);
  });

  it('C-2: no gaps across consecutive pages', () => {
    const items = buildItems(15);
    const limit = 5;

    const allData: string[] = [];
    let cursor: string | null = null;

    do {
      const result: { items: typeof items; nextCursor: string | null } = paginateByCursor(
        items,
        cursor,
        limit,
      );
      for (const item of result.items) {
        allData.push((item as unknown as { data: string }).data);
      }
      cursor = result.nextCursor;
    } while (cursor);

    // All items should be present in order.
    expect(allData).toEqual(items.map((it) => (it as unknown as { data: string }).data));
  });

  // -----------------------------------------------------------------------
  // D: Inserting newer item at head does NOT shift next page
  // -----------------------------------------------------------------------

  it('D-1: inserting newer item at head does not shift next page', () => {
    const items = buildItems(10);
    const limit = 3;

    // First page: items 0, 1, 2.
    const r1: { items: typeof items; nextCursor: string | null } = paginateByCursor(
      items,
      null,
      limit,
    );
    expect(r1.items.map((it) => (it as unknown as { data: string }).data)).toEqual([
      'item-0',
      'item-1',
      'item-2',
    ]);

    // Second page from cursor.
    const r2: { items: typeof items; nextCursor: string | null } = paginateByCursor(
      items,
      r1.nextCursor,
      limit,
    );
    expect(r2.items.map((it) => (it as unknown as { data: string }).data)).toEqual([
      'item-3',
      'item-4',
      'item-5',
    ]);

    // Now insert a new item at the HEAD (block 20010, ahead of all).
    const newItem = {
      blockNumber: 20010,
      logIndex: 999,
      id: 'duel-new',
      data: 'item-new',
    };
    const updatedItems = [newItem, ...items];

    // Get second page again — should be the SAME items as before.
    const r2After: { items: typeof updatedItems; nextCursor: string | null } = paginateByCursor(
      updatedItems,
      r1.nextCursor,
      limit,
    );
    expect(r2After.items.map((it) => (it as unknown as { data: string }).data)).toEqual([
      'item-3',
      'item-4',
      'item-5',
    ]);

    // First page now includes the new item.
    const r1After: { items: typeof updatedItems; nextCursor: string | null } = paginateByCursor(
      updatedItems,
      null,
      limit,
    );
    expect(r1After.items.map((it) => (it as unknown as { data: string }).data)).toEqual([
      'item-new',
      'item-0',
      'item-1',
    ]);
  });

  // -----------------------------------------------------------------------
  // E: Invalid / corrupt cursor → first page
  // -----------------------------------------------------------------------

  it('E-1: invalid cursor returns first page', () => {
    const items = buildItems(10);
    const limit = 3;

    const result: { items: typeof items; nextCursor: string | null } = paginateByCursor(
      items,
      'INVALID_CURS0R!!',
      limit,
    );
    expect(result.items.map((it) => (it as unknown as { data: string }).data)).toEqual([
      'item-0',
      'item-1',
      'item-2',
    ]);
    expect(result.nextCursor).not.toBeNull();
  });

  it('E-2: null cursor returns first page', () => {
    const items = buildItems(10);
    const limit = 3;

    const result: { items: typeof items; nextCursor: string | null } = paginateByCursor(
      items,
      null,
      limit,
    );
    expect(result.items.map((it) => (it as unknown as { data: string }).data)).toEqual([
      'item-0',
      'item-1',
      'item-2',
    ]);
  });

  // -----------------------------------------------------------------------
  // F: limit clamping [1, 100]
  // -----------------------------------------------------------------------

  it('F-1: limit < 1 clamps to 1', () => {
    const items = buildItems(10);

    const result1: { items: typeof items; nextCursor: string | null } = paginateByCursor(
      items,
      null,
      -5,
    );
    expect(result1.items.length).toBe(1);

    const result2: { items: typeof items; nextCursor: string | null } = paginateByCursor(
      items,
      null,
      0,
    );
    expect(result2.items.length).toBe(1);
  });

  it('F-2: limit > 100 clamps to 100', () => {
    const items = buildItems(200);

    const result: { items: typeof items; nextCursor: string | null } = paginateByCursor(
      items,
      null,
      999,
    );
    expect(result.items.length).toBe(100);
  });

  it('F-3: valid limit is respected', () => {
    const items = buildItems(50);

    const result: { items: typeof items; nextCursor: string | null } = paginateByCursor(
      items,
      null,
      10,
    );
    expect(result.items.length).toBe(10);
    expect(result.nextCursor).not.toBeNull();
  });

  // -----------------------------------------------------------------------
  // G: nextCursor is null on last page
  // -----------------------------------------------------------------------

  it('G-1: nextCursor is null when remaining items fit on page', () => {
    const items = buildItems(5);
    const limit = 10;

    const result: { items: typeof items; nextCursor: string | null } = paginateByCursor(
      items,
      null,
      limit,
    );
    expect(result.nextCursor).toBeNull();
  });

  it('G-2: cursor after last page is null', () => {
    const items = buildItems(5);
    const limit = 2;

    let cursor: string | null = null;
    let prevPage: typeof items | null = null;

    do {
      const result: { items: typeof items; nextCursor: string | null } = paginateByCursor(
        items,
        cursor,
        limit,
      );
      prevPage = result.items;
      cursor = result.nextCursor;
    } while (cursor);

    // The last page should have 1 item (5 % 2 = 1).
    expect(prevPage).toHaveLength(1);
  });

  // -----------------------------------------------------------------------
  // H: stable ordering with equal blockNumber
  // -----------------------------------------------------------------------

  it('H-1: stable sort with equal blockNumber uses logIndex then id', () => {
    const items = buildSameBlock(10);

    const r1 = paginateByCursor(items, null, 5);
    // First 5 items should be the top 5 by descending logIndex (4,5,6,7,8).
    expect(r1.items.map((it) => (it as unknown as { data: string }).data)).toEqual([
      'item-0',
      'item-1',
      'item-2',
      'item-3',
      'item-4',
    ]);

    const r2 = paginateByCursor(items, null, 5);
    const r3 = paginateByCursor(items, r2.nextCursor, 5);
    expect(r3.items.map((it) => (it as unknown as { data: string }).data)).toEqual([
      'item-5',
      'item-6',
      'item-7',
      'item-8',
      'item-9',
    ]);
  });

  // -----------------------------------------------------------------------
  // I: empty input
  // -----------------------------------------------------------------------

  it('I-1: empty items array returns empty page + null cursor', () => {
    const result: { items: unknown[]; nextCursor: string | null } = paginateByCursor([], null, 5);
    expect(result.items).toEqual([]);
    expect(result.nextCursor).toBeNull();
  });

  // -----------------------------------------------------------------------
  // J: nextCursor encodes correctly for pagination
  // -----------------------------------------------------------------------

  it('J-1: nextCursor can be decoded and used for next page', () => {
    const items = buildItems(20);
    const limit = 5;

    const r1: { items: typeof items; nextCursor: string | null } = paginateByCursor(
      items,
      null,
      limit,
    );
    expect(r1.nextCursor).not.toBeNull();
    if (r1.nextCursor) {
      const decoded = decodeCursor(r1.nextCursor);
      expect(decoded).not.toBeNull();
      expect(decoded!.id).toBe('duel-4'); // last item of first page
    }

    const r2: { items: typeof items; nextCursor: string | null } = paginateByCursor(
      items,
      r1.nextCursor,
      limit,
    );
    // Should continue from item-5 onwards.
    expect(r2.items.map((it) => (it as unknown as { data: string }).data)).toEqual([
      'item-5',
      'item-6',
      'item-7',
      'item-8',
      'item-9',
    ]);
  });
});
