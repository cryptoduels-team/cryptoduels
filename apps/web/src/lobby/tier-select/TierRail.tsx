'use client';

import type { MockTier } from '@/lobby/data/lobby-types';
import { TierCard } from '@/lobby/tier-select/TierCard';

interface TierRailProps {
  tiers: readonly MockTier[];
  selectedTierId: number | null;
  onSelectTier: (id: number) => void;
  disabledTierIds?: ReadonlySet<number>;
}

export function TierRail({ tiers, selectedTierId, onSelectTier, disabledTierIds }: TierRailProps) {
  return (
    <div
      className="flex w-full gap-2.5 overflow-x-auto"
      role="radiogroup"
      aria-label="Selecciona tu tarifa de entrada"
    >
      {tiers.map((tier) => (
        <div key={tier.id} className="min-w-0 flex-1">
          <TierCard
            tier={tier}
            isSelected={selectedTierId === tier.id}
            onClick={() => onSelectTier(tier.id)}
            disabled={disabledTierIds?.has(tier.id) ?? false}
          />
        </div>
      ))}
    </div>
  );
}
