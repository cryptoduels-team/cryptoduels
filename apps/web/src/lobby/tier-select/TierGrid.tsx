import type { MockTier } from '@/lobby/data/lobby-types';
import { TierCard } from '@/lobby/tier-select/TierCard';

interface TierGridProps {
  tiers: readonly MockTier[];
  selectedTierId: number | null;
  onSelectTier: (id: number) => void;
  disabledTierIds?: ReadonlySet<number>;
}

export function TierGrid({
  tiers,
  selectedTierId,
  onSelectTier,
  disabledTierIds,
}: TierGridProps) {
  return (
    <div
      className="grid grid-cols-2 gap-2.5"
      role="radiogroup"
      aria-orientation="horizontal"
      aria-label="Selecciona tu tarifa de entrada"
    >
      {tiers.map((tier) => (
        <TierCard
          key={tier.id}
          tier={tier}
          isSelected={selectedTierId === tier.id}
          onClick={() => onSelectTier(tier.id)}
          disabled={disabledTierIds?.has(tier.id) ?? false}
        />
      ))}
    </div>
  );
}
