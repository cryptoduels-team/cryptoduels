import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

/**
 * Shared anatomy for the deposit/withdraw summary cards (frame 08/09):
 * a <dl> of label/value rows separated by hairlines. The two flows differ
 * only in their row list, so the row rendering lives here once and the
 * clone gate stays quiet.
 */

export interface SummaryRow {
  label: ReactNode;
  value: string;
}

function SummaryRowLine({ label, value }: SummaryRow) {
  return (
    <div className="flex items-center justify-between">
      <dt className="font-body text-[13px] font-medium text-text-secondary">{label}</dt>
      <dd className="font-mono text-[13px] font-semibold tabular-nums text-foreground">{value}</dd>
    </div>
  );
}

function RowDivider() {
  return <div className="h-px bg-line" aria-hidden="true" />;
}

export function SummaryRows({ rows }: { rows: readonly (SummaryRow | null)[] }) {
  return (
    <>
      {/* The row list is static per render (built inline by the caller); it
          never reorders or grows, so the index is a stable identity. */}
      {rows.map((row, index) =>
        row ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static row list, no reorder/growth
          <div key={index}>
            {index > 0 && <RowDivider />}
            <SummaryRowLine label={row.label} value={row.value} />
          </div>
        ) : null,
      )}
    </>
  );
}

export function SummaryTotal({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="flex items-center justify-between">
      <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-dimmed">
        {label}
      </dt>
      <dd
        className={cn('font-mono text-[20px] font-bold', accent ? 'text-win' : 'text-foreground')}
      >
        {value}
      </dd>
    </div>
  );
}

export function SummaryPanelHead({ label, title }: { label: string; title: string }) {
  return (
    <>
      <dt className="font-body text-[11px] font-semibold uppercase tracking-[0.12em] text-text-dimmed">
        {label}
      </dt>
      <dd className="font-body text-[13px] font-semibold text-foreground">{title}</dd>
    </>
  );
}
