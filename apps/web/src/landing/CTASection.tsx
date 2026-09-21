'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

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

      <div className="relative mx-auto max-w-[1400px] px-6">
        <div className="flex flex-col items-center gap-7 text-center">
          <h2
            id="cta-heading"
            className="font-display text-[clamp(2rem,4.5vw,3.5rem)] font-semibold leading-tight tracking-[-0.04em] text-foreground"
          >
            ¿Listo para competir?
          </h2>

          <p className="max-w-md text-lg text-text-muted">
            Conecta tu billetera y juega en menos de 60 segundos.
          </p>

          <button
            type="button"
            onClick={onConnect}
            disabled={isPending}
            className="press-feedback inline-flex h-[60px] items-center justify-center gap-2 rounded-full bg-accent px-10 font-display text-xl font-semibold text-background transition-colors duration-200 hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60 min-h-11 min-w-44"
            style={{ transitionTimingFunction: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)' }}
            aria-busy={isPending}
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
          </button>

          <p className="text-sm text-text-dimmed">
            Construido en Ronin · VRF verificado · Código abierto
          </p>
        </div>
      </div>
    </section>
  );
}
