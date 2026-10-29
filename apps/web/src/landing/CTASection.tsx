'use client';

import { ArrowSquareOutIcon } from '@phosphor-icons/react/dist/ssr';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';

import { Button } from '@/shared/ui/button';
import { EyebrowBadge } from '@/shared/ui/EyebrowBadge';

export function CTASection() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function onConnect() {
    startTransition(() => {
      router.push('/lobby');
    });
  }

  return (
    <section
      className="relative overflow-hidden rounded-md bg-ink-950 px-6 py-12"
      aria-labelledby="cta-heading"
    >
      <div className="mx-auto max-w-[1280px]">
        <div className="flex flex-col gap-10 md:flex-row md:items-center md:justify-between">
          <div className="flex max-w-[760px] flex-col gap-3">
            <EyebrowBadge>Temporada 01 · Abierta</EyebrowBadge>
            <h2
              id="cta-heading"
              className="font-display text-[clamp(2rem,4.5vw,3.25rem)] font-bold leading-tight tracking-tight text-foreground"
            >
              La arena está abierta.
            </h2>
            <p className="max-w-[520px] text-base leading-relaxed text-text-dimmed">
              Deposita USDC, elige tu entrada y compite contra otra persona. Sin custodia, sin
              ventaja de casa.
            </p>
          </div>

          <div className="flex flex-col items-end gap-2.5">
            <Button
              type="button"
              size="lg"
              onClick={onConnect}
              disabled={isPending}
              aria-busy={isPending}
              className="gap-2.5 rounded-md px-7 text-base font-semibold"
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
                <>
                  Entrar a la arena
                  <ArrowSquareOutIcon size={15} weight="thin" aria-hidden="true" />
                </>
              )}
            </Button>

            <span className="text-[10px] leading-none text-text-dimmed">
              USDC en Ronin · retiro 24/7
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
