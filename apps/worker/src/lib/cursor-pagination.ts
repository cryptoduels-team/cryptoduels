/**
 * Cursor-based pagination for WebSocket queries.
 *
 * Replaces offset-based pagination with opaque cursors. Each page returns
 * a `nextCursor` that encodes the offset + optional filter state. The client
 * sends the cursor back to get the next page.
 *
 * @see .opencode/skills/api-patterns/SKILL.md §Cursor pagination
 */

export interface CursorData {
  readonly offset: number;
  readonly extra?: Record<string, unknown>;
}

export interface PageResult<T> {
  readonly data: readonly T[];
  readonly nextCursor: string | null;
}

/**
 * Encode pagination state into an opaque base64 cursor.
 */
export function encodeCursor(data: CursorData): string {
  return btoa(JSON.stringify(data));
}

/**
 * Decode an opaque cursor back to pagination state.
 * Returns null if the cursor is invalid.
 */
export function decodeCursor(cursor: string): CursorData | null {
  try {
    return JSON.parse(atob(cursor)) as CursorData;
  } catch {
    return null;
  }
}

/**
 * Paginate an array using cursor-based pagination.
 *
 * @param items - Full array of items to paginate
 * @param pageSize - Number of items per page
 * @param cursor - Optional cursor from previous page
 * @returns PageResult with data slice and nextCursor (null if no more pages)
 */
export function paginate<T>(params: {
  readonly items: readonly T[];
  readonly pageSize: number;
  readonly cursor?: string;
}): PageResult<T> {
  const { items, pageSize, cursor } = params;

  const state = cursor ? decodeCursor(cursor) : null;
  const offset = state?.offset ?? 0;
  const extra = state?.extra;

  const start = Math.min(offset, items.length);
  const end = Math.min(start + pageSize, items.length);
  const data = items.slice(start, end);

  const hasMore = end < items.length;
  const nextCursor = hasMore
    ? encodeCursor({ offset: end, extra })
    : null;

  return { data, nextCursor };
}
