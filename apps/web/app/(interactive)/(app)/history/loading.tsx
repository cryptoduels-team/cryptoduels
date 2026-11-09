import { Skeleton } from '@/shared/ui/skeleton';

export default function HistoryLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Cargando historial"
      className="flex flex-col gap-6 px-4 py-10 sm:px-8 lg:px-[60px]"
    >
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-10 w-full max-w-md" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton
            // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholder
            key={i}
            className="h-14 w-full rounded-xl"
          />
        ))}
      </div>
    </div>
  );
}
