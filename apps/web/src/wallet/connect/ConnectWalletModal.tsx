'use client';

import {
  KeyIcon,
  LinkIcon,
  QuestionIcon,
  ShieldCheckIcon,
  XIcon,
} from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import Link from 'next/link';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useState } from 'react';
import { cn } from '@/shared/lib/cn';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';
import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/shared/ui/dialog';
import { WalletOption } from '@/wallet/connect/WalletOption';

interface ConnectWalletModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConnect: () => Promise<void>;
  isConnecting: boolean;
}

export function ConnectWalletModal({
  open,
  onOpenChange,
  onConnect,
  isConnecting,
}: ConnectWalletModalProps) {
  const [connectError, setConnectError] = useState<string | null>(null);

  async function handleWalletClick() {
    setConnectError(null);
    try {
      await onConnect();
      onOpenChange(false);
    } catch (err) {
      console.error(
        JSON.stringify({
          action: 'wallet_connect_failed',
          error: err instanceof Error ? err.message : String(err),
          timestamp: Date.now(),
        }),
      );
      setConnectError('No se pudo conectar la wallet. Por favor intenta de nuevo.');
    }
  }

  if (!open) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal forceMount>
        {/* Custom overlay: dark + emerald radial glow */}
        <DialogOverlay
          className={cn(
            'fixed inset-0 z-50',
            'bg-[var(--modal-overlay)]',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0',
            'flex items-center justify-center',
          )}
        >
          {/* Emerald glow behind modal */}
          <div
            className="pointer-events-none absolute inset-0"
            aria-hidden="true"
            style={{ background: 'var(--modal-glow)' }}
          />
        </DialogOverlay>

        {/* Modal — double-bezel card */}
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 -translate-x-1/2 -translate-y-1/2',
            'w-full max-w-[448px] px-4',
            'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
            'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95',
            'duration-[var(--motion-interaction)]',
            'outline-none',
          )}
        >
          {/* Outer bezel */}
          <div
            className="rounded-[24px] border border-[var(--border-subtle)] p-2"
            style={{ backgroundColor: 'var(--modal-outer)' }}
          >
            {/* Inner card */}
            <div
              className="flex flex-col gap-5 rounded-[18px] px-7 pt-7 pb-6"
              style={{ backgroundColor: 'var(--modal-inner)' }}
            >
              {/* Header row: close button */}
              <div className="flex items-center justify-end">
                <m.button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  disabled={isConnecting}
                  whileHover={isConnecting ? undefined : { scale: 1.05 }}
                  whileTap={isConnecting ? undefined : { scale: 0.92 }}
                  transition={{
                    duration: motionDurationS.interaction,
                    ease: motionEase.interaction,
                  }}
                  className={cn(
                    'flex size-8 items-center justify-center rounded-full',
                    'bg-[var(--background-elevated)] text-text-muted',
                    'hover:text-foreground transition-colors',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]',
                    isConnecting && 'opacity-50 pointer-events-none',
                  )}
                  aria-label="Cerrar"
                >
                  <XIcon size={14} weight="light" aria-hidden="true" />
                </m.button>
              </div>

              {/* Logo + heading */}
              <div className="flex flex-col items-center gap-5 text-center">
                {/* CryptoDuels logo mark */}
                <div className="flex items-center gap-2">
                  <div
                    className="size-[22px] rounded-[6px]"
                    style={{
                      background:
                        'linear-gradient(135deg, var(--accent) 0%, var(--accent-dark) 100%)',
                    }}
                    aria-hidden="true"
                  />
                  <span className="font-display text-[14px] font-bold text-foreground tracking-[-0.3px]">
                    CryptoDuels
                  </span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <DialogTitle className="font-display text-[24px] font-bold text-foreground tracking-[-0.5px]">
                    Conectar billetera
                  </DialogTitle>
                  <DialogDescription className="font-body text-[14px] text-text-muted">
                    Elige cómo conectarte
                  </DialogDescription>
                </div>
              </div>

              {/* Wallet options */}
              <fieldset
                className="flex flex-col gap-3 border-0 p-0 m-0"
                aria-label="Opciones de billetera"
              >
                <WalletOption
                  name="Ronin Wallet"
                  description="Extensión de navegador"
                  icon={
                    <ShieldCheckIcon size={20} weight="light" className="text-accent-foreground" />
                  }
                  iconBg="var(--wallet-ronin)"
                  onClick={handleWalletClick}
                  disabled={isConnecting}
                />
                <WalletOption
                  name="Ronin Waypoint"
                  description="Email o red social — sin extensión"
                  icon={<KeyIcon size={20} weight="light" className="text-accent-foreground" />}
                  iconBg="var(--wallet-waypoint)"
                  badge="NUEVO"
                  onClick={handleWalletClick}
                  disabled={isConnecting}
                />
                <WalletOption
                  name="WalletConnect"
                  description="Escanear código QR"
                  icon={
                    <LinkIcon size={20} weight="light" color="var(--wallet-walletconnect-icon)" />
                  }
                  iconBg="var(--wallet-walletconnect)"
                  muted
                  onClick={handleWalletClick}
                  disabled={isConnecting}
                />
              </fieldset>

              {/* Connection error */}
              {connectError && (
                <p role="alert" className="text-center font-body text-[13px] text-red-400">
                  {connectError}
                </p>
              )}

              {/* Divider */}
              <div className="h-px bg-[var(--border-subtle)]" aria-hidden="true" />

              {/* Footer */}
              <div className="flex flex-col items-center gap-2 text-center">
                <p className="font-body text-[12px] text-text-dimmed">
                  Al conectar, aceptas nuestros{' '}
                  <Link
                    href="/terms"
                    className="text-text-muted underline-offset-2 hover:text-foreground hover:underline transition-colors"
                  >
                    Términos de servicio
                  </Link>
                </p>
                {/* Was `/help/wallet`, a route that never existed — the link 404'd
                    on the first screen a new player sees. Point at the official
                    Ronin wallet documentation instead: it is public, canonical
                    and answers the question the label asks. */}
                <Link
                  href="https://docs.roninchain.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-body text-[12px] text-accent hover:text-accent-hover transition-colors"
                >
                  <QuestionIcon size={14} weight="light" aria-hidden="true" />
                  ¿Qué es una billetera?
                </Link>
              </div>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
