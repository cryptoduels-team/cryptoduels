/**
 * Toast demo page — DEV ONLY.
 * Navigate to /toast-demo to test all Sileo notification variants
 * against the CryptoDuels dark theme and design tokens.
 */
'use client';

import { notFound } from 'next/navigation';
import { toast } from '@/shared/lib/toast';

export default function ToastDemoPage() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-background p-8">
      <h1 className="font-display text-2xl font-bold text-foreground">Toast demo</h1>
      <p className="text-text-secondary">Prueba las notificaciones de Sileo</p>

      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={() => toast.success('Victoria', '¡Has ganado el duelo!')}
          className="rounded-lg bg-accent/20 px-4 py-2 text-sm font-medium text-accent transition-colors hover:bg-accent/30"
        >
          Success
        </button>

        <button
          type="button"
          onClick={() => toast.error('Error', 'Saldo USDC insuficiente')}
          className="rounded-lg bg-danger/20 px-4 py-2 text-sm font-medium text-danger transition-colors hover:bg-danger/30"
        >
          Error
        </button>

        <button
          type="button"
          onClick={() => toast.warning('Aviso', 'Tu saldo es bajo')}
          className="rounded-lg bg-warning/20 px-4 py-2 text-sm font-medium text-warning transition-colors hover:bg-warning/30"
        >
          Warning
        </button>

        <button
          type="button"
          onClick={() => toast.info('Info', 'Buscando oponente...')}
          className="rounded-lg bg-usdc/20 px-4 py-2 text-sm font-medium text-usdc transition-colors hover:bg-usdc/30"
        >
          Info
        </button>

        <button
          type="button"
          onClick={() =>
            toast.action(
              'Depósito confirmado',
              'Ver en explorer',
              () => window.open('https://app.roninchain.com', '_blank'),
              '0,50 USDC depositados',
            )
          }
          className="rounded-lg bg-accent/20 px-4 py-2 text-sm font-medium text-accent transition-colors hover:bg-accent/30"
        >
          Action
        </button>

        <button
          type="button"
          onClick={() => {
            const id = toast.sticky('Conexión perdida', 'Reconectando...');
            setTimeout(() => {
              toast.dismiss(id);
              toast.success('Reconectado', 'Conexión restaurada');
            }, 3000);
          }}
          className="rounded-lg bg-warning/20 px-4 py-2 text-sm font-medium text-warning transition-colors hover:bg-warning/30"
        >
          Sticky (3 s)
        </button>

        <button
          type="button"
          onClick={() => {
            const fakePromise = new Promise<void>((resolve) => setTimeout(resolve, 2000));
            toast.txPending(fakePromise, 'Depositando USDC...');
          }}
          className="rounded-lg bg-usdc/20 px-4 py-2 text-sm font-medium text-usdc transition-colors hover:bg-usdc/30"
        >
          Promise (2 s)
        </button>

        <button
          type="button"
          onClick={() => toast.clear()}
          className="rounded-lg bg-background-elevated px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-border-bright"
        >
          Borrar todo
        </button>
      </div>
    </div>
  );
}
