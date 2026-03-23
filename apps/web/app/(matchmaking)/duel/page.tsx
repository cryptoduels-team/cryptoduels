import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Duelo — CryptoDuels',
};

/** Stub page — duel resolution screen (Batch 6). */
export default function DuelPage() {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-background">
      <p className="font-display text-[22px] font-semibold text-text-secondary">
        Duelo en progreso...
      </p>
      <p className="font-mono text-[13px] text-text-dimmed mt-2">
        (Pantalla de resolución — próximo batch)
      </p>
    </div>
  );
}
