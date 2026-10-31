'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { Button } from '@/shared/ui/button';

export function CTASection() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function onConnect() {
    startTransition(() => {
      router.push('/lobby');
    });
  }

  return (
    <section className="relative overflow-hidden py-32" aria-labelledby="cta-heading">
      {/* Background glow */}
      <div
        className="pointer-events-none absolute left-1/2 top-[-100px] size-[700px] -translate-x-1/2 rounded-full"
        style={{
          background: 'radial-gradient(circle, var(--accent-glow-strong) 0%, transparent 70%)',
        }}
        aria-hidden="true"
      />

      <div className="relative mx-auto max-w-[1280px] px-6">
        <div className="flex flex-col items-center gap-7 text-center">
          <h2
            id="cta-heading"
            className="font-display text-[clamp(2rem,4.5vw,3.5rem)] font-semibold leading-tight tracking-[-0.04em] text-foreground"
          >
            ¿Listo para competir?
          </h2>

          <p className="max-w-md text-lg text-text-muted">
            Deposita USDC, elige tu entrada y compite contra otra persona. Sin custodia, sin ventaja
            de casa.
          </p>

          <Button
            type="button"
            size="lg"
            onClick={onConnect}
            disabled={isPending}
            aria-busy={isPending}
            className="gap-2 px-10 text-lg font-semibold"
          >
            {isPending ? (
              <>
                <svg
                  className="size-5 animate-spin"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path
                    d="M4 12a8 8 0 018-8"
                    stroke="currentColor"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                </svg>
                Conectando...
              </>
            ) : (
              'Conectar billetera'
            )}
          </Button>

          <p className="text-sm text-text-dimmed">
            Construido en Ronin · VRF verificado · código abierto
          </p>
        </div>
      </div>
    </section>
  );
}
