import { type QueryKey } from "@tanstack/react-query";

export interface CursorPage<T> {
  data: T[];
  nextCursor: string | undefined;
}

export interface InfiniteQueryOptions<T> {
  staleTime?: number;
  initialPageParam?: string;
  maxPages?: number;
  getPreviousPageParam?: (firstPage: CursorPage<T>) => string | undefined;
}

export function createInfiniteQueryOptions<T>(
  queryKey: QueryKey,
  queryFn: (opts: { pageParam: string | undefined }) => Promise<CursorPage<T>>,
  options?: InfiniteQueryOptions<T>,
) {
  const {
    staleTime,
    initialPageParam = undefined,
    maxPages,
    getPreviousPageParam,
  } = options ?? {};

  return {
    queryKey,
    queryFn,
    initialPageParam: initialPageParam as string | undefined,
    getNextPageParam: (lastPage: CursorPage<T>): string | undefined =>
      lastPage.nextCursor ?? undefined,
    ...(getPreviousPageParam !== undefined && { getPreviousPageParam }),
    ...(staleTime !== undefined && { staleTime }),
    ...(maxPages !== undefined && { maxPages }),
  };
}

export function flattenPages<T>(pages: CursorPage<T>[]): T[] {
  return pages.flatMap((page) => page.data);
}

export function hasMorePages<T>(page: CursorPage<T>): boolean {
  return Boolean(page.nextCursor);
}

export function getTotalCount<T>(pages: readonly CursorPage<T>[]): number {
  return pages.reduce((total, page) => total + page.data.length, 0);
}
