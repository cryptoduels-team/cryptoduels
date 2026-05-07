/**
 * Pagination display math — pure function shared by the `Pagination`
 * component and any caller that needs to render "Mostrando X–Y de N" text
 * plus button-disabled states.
 *
 * Edge cases this function explicitly handles (each covered by a test):
 *   - `totalItems === 0`: returns `start: 0, end: 0` instead of the silent
 *     `1–0 de 0` bug the inline `Pagination` math produced.
 *   - `currentPage > totalPages`: clamps to the last page (stale page index
 *     after a filter change).
 *   - `currentPage < 1`: clamps to 1 (defensive — invalid input never
 *     produces NaN/negative offsets).
 *
 * Rationale for clamping silently: the caller is the UI, which keeps an
 * internal page state. Throwing on invalid input would break the page;
 * clamping guarantees a renderable window every time, and the React state
 * machine self-corrects on the next interaction.
 */
export interface PaginationDisplayInput {
  currentPage: number;
  pageSize: number;
  totalItems: number;
}

export interface PaginationDisplay {
  start: number;
  end: number;
  totalPages: number;
  canGoPrev: boolean;
  canGoNext: boolean;
}

export function computePaginationDisplay(input: PaginationDisplayInput): PaginationDisplay {
  // Defensive: if any caller ever passes a non-positive `pageSize`, the
  // division below would produce Infinity/NaN. Clamp at 1 so the math always
  // yields a renderable window. Today the caller passes a constant `8`, so
  // this is purely guard-rail.
  const pageSize = Math.max(1, input.pageSize);
  const totalItems = Math.max(0, input.totalItems);
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(Math.max(1, input.currentPage), totalPages);

  if (totalItems === 0) {
    return {
      start: 0,
      end: 0,
      totalPages,
      canGoPrev: false,
      canGoNext: false,
    };
  }

  const start = (currentPage - 1) * pageSize + 1;
  const end = Math.min(currentPage * pageSize, totalItems);

  return {
    start,
    end,
    totalPages,
    canGoPrev: currentPage > 1,
    canGoNext: currentPage < totalPages,
  };
}
