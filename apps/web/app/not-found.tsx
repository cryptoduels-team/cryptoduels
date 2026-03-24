import { SwordIcon } from '@phosphor-icons/react/dist/ssr';
import Link from 'next/link';
import { Button } from '@/shared/ui/button';

export default function NotFound() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-background px-4 text-foreground">
      <SwordIcon size={48} className="text-muted-foreground" weight="light" />
      <div className="text-center">
        <p className="text-sm font-medium uppercase tracking-widest text-muted-foreground">404</p>
        <h1 className="mt-2 text-2xl font-semibold">Página no encontrada</h1>
      </div>
      <Button asChild size="sm">
        <Link href="/">Volver al inicio</Link>
      </Button>
    </main>
  );
}
