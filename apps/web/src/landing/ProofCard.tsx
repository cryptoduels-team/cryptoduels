/**
 * ProofCard — static illustration of a duel receipt / proof card for the
 * landing transparency section (frame 15).
 *
 * Mock values (hashes, block number) look like design mockups. Never wire
 * to live values.
 */

import { ArrowSquareOutIcon, CheckCircleIcon } from '@phosphor-icons/react/dist/ssr';

interface ProofRowProps {
  label: string;
  value: string;
}

function ProofRow({ label, value }: ProofRowProps) {
  return (
    <div className="flex items-center justify-between border-b border-line px-6 py-[11px]">
      <span className="text-[8.5px] font-normal uppercase tracking-wider text-text-muted">
        {label}
      </span>
      <span className="text-[10.5px] font-normal tabular-nums text-text-secondary">{value}</span>
    </div>
  );
}

/**
 * Verification proof card — dark card showing contract, transaction, VRF seed,
 * block, and result details. Part of frame 15 (landing: transparencia).
 */
export function ProofCard() {
  return (
    <div
      className="flex w-full flex-col rounded-2xl border border-black/20 bg-ink-950"
      aria-hidden="true"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 pb-[18px] pt-[22px]">
        <div className="flex flex-col gap-[3px]">
          <span className="text-[9px] font-normal uppercase tracking-wider text-text-muted">
            RECIBO DE DUELO · #1F4A
          </span>
          <span className="text-[16px] font-semibold leading-tight text-text-primary">
            Dados · tier $5
          </span>
        </div>
        <span className="flex h-6 items-center gap-1.5 rounded-full bg-[#3DDC97]/10 px-2.5">
          <CheckCircleIcon size={11} weight="fill" className="text-win" aria-hidden="true" />
          <span className="text-[8.5px] font-normal text-win uppercase">VERIFICADO</span>
        </span>
      </div>

      {/* Proof rows */}
      <ProofRow label="CONTRATO" value="0x4c11…8e02" />
      <ProofRow label="TRANSACCIÓN" value="0x7f3a…a91c" />
      <ProofRow label="SOLICITUD VRF" value="0x91af…02bd" />
      <ProofRow label="SEMILLA" value="0x8f2a…7b3d" />
      <ProofRow label="BLOQUE" value="42.118.910" />

      {/* Result row */}
      <div className="flex items-center justify-between bg-[#3DDC97]/5 px-6 py-[18px]">
        <div className="flex flex-col gap-[3px]">
          <span className="text-[8.5px] font-normal uppercase tracking-wider text-text-muted">
            RESULTADO
          </span>
          <span className="text-[11.5px] font-normal text-text-primary">
            kaito.ron 5 — 3 sin-nombre
          </span>
        </div>
        <div className="flex flex-col items-end gap-[3px]">
          <span className="text-[8.5px] font-normal uppercase tracking-wider text-text-muted">
            PAGO AL GANADOR
          </span>
          <span className="text-[15px] font-medium leading-none text-win">+9,60 USDC</span>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-center gap-2 px-6 pb-[18px] pt-[14px]">
        <span className="text-[10.5px] font-normal text-text-dimmed">
          Comprobar en el explorador de Ronin
        </span>
        <ArrowSquareOutIcon
          size={11}
          weight="thin"
          className="text-text-dimmed"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
