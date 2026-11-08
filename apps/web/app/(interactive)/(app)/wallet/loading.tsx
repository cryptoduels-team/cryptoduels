import { Skeleton } from '@/shared/ui/skeleton';

export default function WalletLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Cargando billetera"
      className="flex w-full flex-col gap-8 px-4 py-10 sm:px-8 lg:flex-row lg:gap-12 lg:px-[60px]"
    >
      <div className="flex w-full flex-col gap-6 lg:w-[756px]">
        <Skeleton className="h-48 w-full rounded-[2rem]" />
        <Skeleton className="h-24 w-full rounded-[2rem]" />
      </div>
      <div className="flex flex-1 flex-col gap-4">
        <Skeleton className="h-8 w-40" />
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton
            // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholder
            key={i}
            className="h-16 w-full rounded-xl"
          />
        ))}
      </div>
    </div>
  );
}
