/**
 * Cursor (keyset) pagination — opaque base64url-encoded JSON cursor.
 *
 * Unlike offset-based pagination, cursor pagination does NOT shift rows when
 * new items arrive at the head of the list. Two consecutive pages decoded
 * from the same stable snapshot are guaranteed to have zero duplicates and
 * zero gaps.
 *
 * Cursor shape: `{ "b": number, "l": number, "i": string }`
 * - b: blockNumber  (descending sort key)
 * - l: logIndex     (descending sort key)
 * - i: id           (descending sort key)
 *
 * Encoding: JSON → base64url (no padding, RFC 4648 §5).
 * Decoding: base64url → JSON → validation → object or null.
 *
 * @see https://stripe.com/docs/cursors
 * @see https://use-the-index-luke.com/no-offset
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CursorKey {
  /** Block number — descending sort. */
  blockNumber: number;
  /** Log index within block — descending sort. */
  logIndex: number;
  /** Unique item id — descending sort (tie-breaker). */
  id: string;
}

export interface PaginateResult<T> {
  /** Next page of items. */
  items: T[];
  /** Opaque cursor string for the next page, or null if this is the last page. */
  nextCursor: string | null;
}

// ---------------------------------------------------------------------------
// Cursor encoding / decoding
// ---------------------------------------------------------------------------

/**
 * Encode a cursor key into an opaque base64url string.
 */
export function encodeCursor(key: CursorKey): string {
  return btoa(JSON.stringify({ b: key.blockNumber, l: key.logIndex, i: key.id }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Decode a cursor string back into a CursorKey.
 *
 * Returns `null` on any malformed input (never throws):
 * - not a string, empty string
 * - invalid base64url
 * - JSON parse failure
 * - missing / non-numeric blockNumber or logIndex
 * - missing id
 */
export function decodeCursor(str: string | null | undefined): CursorKey | null {
  if (typeof str !== 'string' || str.length === 0) return null;

  try {
    // Restore base64 padding then decode.
    let s = str.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const json = atob(s);
    const obj = JSON.parse(json);

    if (typeof obj !== 'object' || obj === null) return null;
    if (typeof obj.b !== 'number' || typeof obj.l !== 'number') return null;
    if (typeof obj.i !== 'string') return null;
    if (!Number.isFinite(obj.b) || !Number.isFinite(obj.l)) return null;
    if (obj.i.length === 0) return null;

    return { blockNumber: obj.b, logIndex: obj.l, id: obj.i };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Pagination
// ---------------------------------------------------------------------------

/**
 * Paginate a **stably sorted** list (descending by blockNumber → logIndex → id)
 * using keyset pagination.
 *
 * The `cursor` is an opaque base64url string from `encodeCursor`.
 * Pass the `id` of the LAST item from the previous page as `lastId`.
 *
 * Returns `{ items, nextCursor }` where `nextCursor` is `null` when all
 * remaining items fit on the current page.
 *
 * @param items - pre-sorted descending array.
 * @param cursor - previous page's cursor (or null for the first page).
 * @param limit  - page size, clamped to 1…100.
 * @param lastId - (internal) id of the last item on the previous page.
 *                 Not exposed in the public API for callers who pass the
 *                 cursor directly — but used internally for the slice boundary.
 */
export function paginateByCursor<T>(
  items: readonly T[],
  cursor: string | null,
  limit: number,
  _lastId: string | null = null,
): PaginateResult<T> {
  // Clamp limit to [1, 100].
  const clampedLimit = Math.max(1, Math.min(100, limit));

  // Decode cursor — on failure, start from the beginning (first page).
  const key = decodeCursor(cursor);

  // Find the start index: the first item strictly "after" the cursor key
  // (since the list is descending, "after" means SMALLER sort key).
  let startIndex = 0;

  if (key) {
    for (let i = 0; i < items.length; i++) {
      const item = items[i] as unknown as CursorKey;
      if (!hasKeyShape(item)) break;

      // We want items where itemSortCmp > 0 (item is SMALLER than key,
      // so item comes AFTER key in descending order). The first such
      // item is the start of the next page.
      if (itemSortCmp(item, key) > 0) {
        startIndex = i;
        break;
      }
      if (i === items.length - 1) {
        // All items >= key → nothing on next page.
        startIndex = items.length;
        break;
      }
    }
  }

  // Slice the page.
  const pageItems = items.slice(startIndex, startIndex + clampedLimit);

  // nextCursor is set only when the page is full (clampedLimit items),
  // because only then might there be more items to fetch. If the page
  // is shorter, we've consumed the last page → nextCursor = null.
  const isFullPage = pageItems.length === clampedLimit;
  const lastItem = isFullPage ? pageItems[pageItems.length - 1] : null;
  const nextCursor = lastItem && hasKeyShape(lastItem) ? encodeCursor(lastItem) : null;

  return { items: pageItems as unknown as T[], nextCursor };
}

/** Check whether an item has the CursorKey shape. */
function hasKeyShape(item: unknown): item is CursorKey {
  return (
    typeof item === 'object' &&
    item !== null &&
    'blockNumber' in item &&
    'logIndex' in item &&
    'id' in item &&
    typeof (item as CursorKey).blockNumber === 'number' &&
    typeof (item as CursorKey).logIndex === 'number' &&
    typeof (item as CursorKey).id === 'string'
  );
}

/**
 * Compare two keys for descending sort: returns < 0 if a > b (a comes first),
 * 0 if equal, > 0 if a < b (a comes after b).
 */
function itemSortCmp(a: CursorKey, b: CursorKey): number {
  if (a.blockNumber !== b.blockNumber) return b.blockNumber - a.blockNumber;
  if (a.logIndex !== b.logIndex) return b.logIndex - a.logIndex;
  return b.id.localeCompare(a.id);
}
