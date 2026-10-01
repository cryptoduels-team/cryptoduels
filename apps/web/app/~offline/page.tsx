import { CloudSlashIcon } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { Button } from '@/shared/ui/button';

/**
 * Offline fallback served by the Serwist service worker for document
 * navigations while the device has no connectivity (see apps/web/src/sw.ts
 * `fallbacks`). Static and server-rendered on purpose: it must render with no
 * network, no client JS and no data fetching.
 */
export default function Offline() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-background px-4 text-foreground">
      <CloudSlashIcon size={48} className="text-muted-foreground" weight="light" />
      <div className="text-center">
        <p className="text-sm font-medium uppercase tracking-widest text-muted-foreground">
          Sin conexión
        </p>
        <h1 className="mt-2 text-2xl font-semibold">No hay conexión a internet</h1>
        <p className="mt-2 max-w-prose text-sm text-muted-foreground">
          Revisa tu red y vuelve a intentarlo. Los duelos en curso se reanudan al reconectar.
        </p>
      </div>
      <Button asChild size="sm">
        <Link href="/">Reintentar</Link>
      </Button>
    </main>
  );
}
