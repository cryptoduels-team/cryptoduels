import {
  ArrowDownIcon,
  ArrowSquareOutIcon,
  SwordIcon,
  TrophyIcon,
  WalletIcon,
} from '@phosphor-icons/react/dist/ssr';
import type { ReactNode } from 'react';

interface StepProps {
  number: string;
  icon: ReactNode;
  title: string;
  description: string;
}

function Step({ number, icon, title, description }: StepProps) {
  return (
    <li className="step-item flex flex-1 min-w-0 flex-col items-center gap-2.5">
      {/* Emerald number circle */}
      <div
        role="img"
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent"
        aria-label={`Paso ${number}`}
      >
        <span className="font-display text-[15px] font-bold text-accent-foreground">{number}</span>
      </div>

      {/* Icon */}
      <div className="text-accent" aria-hidden="true">
        {icon}
      </div>

      {/* Text */}
      <p className="font-display text-sm font-semibold text-text-soft">{title}</p>
      <p className="max-w-[140px] text-center text-xs leading-relaxed text-text-dimmed">
        {description}
      </p>
    </li>
  );
}

function StepDivider() {
  return (
    <li className="step-item" aria-hidden="true">
      <div className="hidden h-px w-12 shrink-0 bg-border md:block" />
    </li>
  );
}

export function HowItWorksSection() {
  return (
    <section className="py-24" aria-labelledby="how-heading" id="how-it-works">
      <div className="mx-auto max-w-[1280px] px-6">
        {/* Header */}
        <div className="mb-7">
          <span className="text-[10.5px] font-normal text-accent">02 / El proceso</span>
          <h2
            id="how-heading"
            className="mt-2 font-display text-[clamp(1.5rem,2.5vw,2rem)] font-semibold tracking-[-0.5px] text-foreground"
          >
            De tu wallet al bote, en cuatro pasos.
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-text-dimmed">
            Cada paso deja una transacción. Nada ocurre "detrás del telón".
          </p>
        </div>

        {/* Steps — horizontal on desktop, vertical on mobile */}
        <ol
          className="flex flex-col items-start gap-8 md:flex-row md:items-start md:gap-0"
          aria-label="Pasos para empezar"
        >
          <Step
            number="1"
            icon={<WalletIcon size={20} weight="light" />}
            title="Conecta"
            description="Ronin Wallet o Waypoint. Firmas un mensaje; no cedes tus llaves."
          />
          <StepDivider />
          <Step
            number="2"
            icon={<ArrowDownIcon size={20} weight="light" />}
            title="Deposita USDC"
            description="El saldo entra al vault. Retiras cuando quieras, sin permiso."
          />
          <StepDivider />
          <Step
            number="3"
            icon={<SwordIcon size={20} weight="light" />}
            title="Entra a la cola"
            description="Eliges tier. El matchmaking empareja por FIFO en milisegundos."
          />
          <StepDivider />
          <Step
            number="4"
            icon={<TrophyIcon size={20} weight="light" />}
            title="Cobra el bote"
            description="El VRF resuelve, el contrato paga. El recibo queda en tu historial."
          />
        </ol>

        {/* Contract bar — frame 14: panel with the verified-contract link. No
            hashes shown: they belong to real transactions, not to copy (S5). */}
        <div className="mt-10 flex flex-col items-start gap-3 rounded-md border border-border bg-card px-6 py-5 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-1">
            <span className="font-display text-[9.5px] font-semibold uppercase tracking-[0.14em] text-text-dimmed">
              Contrato verificado
            </span>
            <p className="text-[13px] leading-relaxed text-text-secondary">
              El vault que custodia el bote y el VRF que resuelve, verificados en el explorador.
            </p>
          </div>
          <a
            href="https://github.com/cryptoduels/contracts"
            target="_blank"
            rel="noopener noreferrer"
            className="flex w-fit items-center gap-2 rounded-md border border-border px-4 py-2 text-[13px] font-medium text-foreground underline-offset-2 transition-colors hover:bg-background-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            Ver el contrato
            <ArrowSquareOutIcon size={12} weight="thin" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
