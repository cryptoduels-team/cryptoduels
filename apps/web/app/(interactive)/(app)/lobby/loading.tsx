import { Skeleton } from '@/shared/ui/skeleton';

export default function LobbyLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Cargando lobby"
      className="flex w-full flex-col gap-6 px-4 py-[40px] sm:px-8 lg:flex-row lg:gap-12 lg:px-[60px]"
    >
      <div className="flex w-full shrink-0 flex-col gap-7 lg:w-[760px]">
        <Skeleton className="h-10 w-48" />
        <div className="flex flex-col gap-3.5">
          <Skeleton className="h-24 w-full rounded-[2rem]" />
          <Skeleton className="h-24 w-full rounded-[2rem]" />
          <Skeleton className="h-24 w-full rounded-[2rem]" />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-6">
        <Skeleton className="h-8 w-40" />
        <div className="grid grid-cols-2 gap-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton
              // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholder
              key={i}
              className="h-24 rounded-[24px]"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
