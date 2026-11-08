/**
 * Toast demo page — DEV ONLY.
 * Navigate to /toast-demo to test all Sileo notification variants
 * against the CryptoDuels dark theme and design tokens.
 */
'use client';

import { m } from 'motion/react';
import { notFound } from 'next/navigation';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { toast } from '@/shared/lib/toast';

interface DemoButtonProps {
  onClick: () => void;
  variant: 'accent' | 'danger' | 'warning' | 'usdc' | 'neutral';
  children: React.ReactNode;
}

const VARIANT_CLASSES: Readonly<Record<DemoButtonProps['variant'], string>> = Object.freeze({
  accent: 'bg-accent/20 text-accent hover:bg-accent/30',
  danger: 'bg-danger/20 text-danger hover:bg-danger/30',
  warning: 'bg-warning/20 text-warning hover:bg-warning/30',
  usdc: 'bg-usdc/20 text-usdc hover:bg-usdc/30',
  neutral: 'bg-background-elevated text-text-secondary hover:bg-border-bright',
});

function DemoButton({ onClick, variant, children }: DemoButtonProps) {
  return (
    <m.button
      type="button"
      onClick={onClick}
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 400, damping: 28 }}
      className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${VARIANT_CLASSES[variant]}`}
    >
      {children}
    </m.button>
  );
}

export default function ToastDemoPage() {
  // Dev-only surface, but the E2E mock build must render it: the toast demo
  // exercises the Sileo integration in the audited product surface.
  if (process.env.NODE_ENV !== 'development' && !IS_MOCK_MODE) notFound();
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-background p-8">
      <h1 className="font-display text-2xl font-semibold text-foreground">Toast demo</h1>
      <p className="text-text-secondary">Prueba las notificaciones de Sileo</p>

      <div className="flex flex-wrap justify-center gap-3">
        <DemoButton
          variant="accent"
          onClick={() => toast.success('Victoria', '¡Has ganado el duelo!')}
        >
          Éxito
        </DemoButton>

        <DemoButton
          variant="danger"
          onClick={() => toast.error('Error', 'Saldo USDC insuficiente')}
        >
          Error
        </DemoButton>

        <DemoButton variant="warning" onClick={() => toast.warning('Aviso', 'Tu saldo es bajo')}>
          Aviso
        </DemoButton>

        <DemoButton variant="usdc" onClick={() => toast.info('Info', 'Buscando oponente…')}>
          Info
        </DemoButton>

        <DemoButton
          variant="accent"
          onClick={() =>
            toast.action(
              'Depósito confirmado',
              'Ver en explorer',
              () => window.open('https://app.roninchain.com', '_blank', 'noopener,noreferrer'),
              '0,50 USDC depositados',
            )
          }
        >
          Acción
        </DemoButton>

        <DemoButton
          variant="warning"
          onClick={() => {
            const id = toast.sticky('Conexión perdida', 'Reconectando…');
            setTimeout(() => {
              toast.dismiss(id);
              toast.success('Reconectado', 'Conexión restaurada');
            }, 3000);
          }}
        >
          Sticky (3 s)
        </DemoButton>

        <DemoButton
          variant="usdc"
          onClick={() => {
            const fakePromise = new Promise<void>((resolve) => setTimeout(resolve, 2000));
            toast.txPending(fakePromise, 'Depositando USDC…');
          }}
        >
          Promise (2 s)
        </DemoButton>

        <DemoButton variant="neutral" onClick={() => toast.clear()}>
          Borrar todo
        </DemoButton>
      </div>
    </div>
  );
}
