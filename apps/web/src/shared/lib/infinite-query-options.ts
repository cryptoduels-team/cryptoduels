import { type QueryKey } from "@tanstack/react-query";

export interface CursorPage<T> {
  data: T[];
  nextCursor: string | undefined;
}

export function createInfiniteQueryOptions<T>(
  queryKey: QueryKey,
  queryFn: (opts: { pageParam: string | undefined }) => Promise<CursorPage<T>>,
  options?: { staleTime?: number },
) {
  return {
    queryKey,
    queryFn,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage: CursorPage<T>): string | undefined =>
      lastPage.nextCursor ?? undefined,
    ...options,
  };
}

export function flattenPages<T>(pages: CursorPage<T>[]): T[] {
  return pages.flatMap((page) => page.data);
}
