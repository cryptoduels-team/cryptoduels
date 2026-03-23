import { DuelTableRow } from '@/history/ui/DuelTableRow';
import type { DuelRecord } from '@/history/data/types';

const COLUMN_HEADERS = [
  { key: 'game',     label: 'JUEGO',     width: '240px' },
  { key: 'opponent', label: 'OPONENTE',  width: '240px' },
  { key: 'result',   label: 'RESULTADO', width: '140px' },
  { key: 'amount',   label: 'IMPORTE',   width: '180px' },
  { key: 'date',     label: 'FECHA',     width: '140px' },
  { key: 'verify',   label: 'VERIFICAR', width: '100px' },
] as const;

interface DuelTableProps {
  duels: DuelRecord[];
}

export function DuelTable({ duels }: DuelTableProps) {
  return (
    <div
      className="overflow-hidden rounded-2xl border border-history-table-border bg-history-table-bg"
      role="region"
      aria-label="Tabla de duelos"
    >
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-history-table-border">
            {COLUMN_HEADERS.map((col) => (
              <th
                key={col.key}
                scope="col"
                className="px-5 py-[10px] text-left"
                style={{ width: col.width }}
              >
                <span className="font-body text-[11px] font-semibold uppercase tracking-[0.08em] text-text-dimmed">
                  {col.label}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {duels.map((duel, index) => (
            <DuelTableRow
              key={duel.id}
              duel={duel}
              isAlt={index % 2 === 1}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
