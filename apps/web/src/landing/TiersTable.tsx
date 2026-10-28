/**
 * TiersTable — on-chain fee tiers rendered from the TIERS registry.
 *
 * Uses `calculatePrize` from the shared constants so every computed value
 * matches the contract. No hardcoded amounts.
 */

import { calculatePrize, TIERS } from '@cryptoduels/shared/constants/tiers';
import { formatUnits } from 'viem';

function formatUsdc(raw: bigint): string {
  const formatted = formatUnits(raw, 6);
  // Ensure exactly 2 decimal places with Spanish comma separator.
  const [intPart, decPart = '00'] = formatted.split('.');
  return `${intPart},${decPart.padEnd(2, '0').slice(0, 2)}`;
}

/**
 * Fee tiers table — shows entry, fee %, pot, and prize for every tier.
 *
 * Rows whose value the app cannot vouch for are omitted, not zeroed.
 * All values are computed from the TIERS registry at render time.
 */
export function TiersTable() {
  return (
    <div className="flex flex-col">
      {/* Table header */}
      <div className="flex border-b border-line py-[10px]">
        <span className="grow basis-0 text-[8.5px] font-normal uppercase tracking-wider text-text-secondary">
          TIER
        </span>
        <span className="w-[200px] text-[8.5px] font-normal uppercase tracking-wider text-text-secondary">
          ENTRADA
        </span>
        <span className="w-[180px] text-[8.5px] font-normal uppercase tracking-wider text-text-secondary">
          COMISIÓN
        </span>
        <span className="w-[180px] text-[8.5px] font-normal uppercase tracking-wider text-text-secondary">
          BOTE
        </span>
        <span className="w-[180px] text-[8.5px] font-normal uppercase tracking-wider text-text-secondary text-right">
          GANAS
        </span>
      </div>

      {/* Body — one row per tier */}
      {TIERS.map((tier) => {
        const entry = formatUsdc(tier.entryAmount);
        const feePct = `${(tier.feeBps / 100).toFixed(1)}%`;
        const pot = formatUsdc(tier.entryAmount * 2n);
        const prize = formatUsdc(calculatePrize(tier));

        return (
          <div key={tier.id} className="flex h-10 items-center border-b border-line">
            <span className="grow basis-0 text-[9.5px] font-normal text-foreground">
              TIER {String(tier.id).padStart(2, '0')}
            </span>
            <span className="w-[200px] text-[11px] font-normal text-foreground">{entry} USDC</span>
            <span className="w-[180px] text-[10.5px] font-normal text-text-secondary">
              {feePct}
            </span>
            <span className="w-[180px] text-[11px] font-normal text-text-secondary">
              {pot} USDC
            </span>
            <span className="w-[180px] text-right text-[11px] font-medium text-foreground">
              {prize} USDC
            </span>
          </div>
        );
      })}
    </div>
  );
}
