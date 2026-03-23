import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Historial',
};

export default function HistoryPage() {
  return (
    <div className="px-8 pt-8">
      <h1 className="font-display text-4xl font-bold tracking-tighter">
        Historial
      </h1>
      <p className="mt-2 text-text-secondary">Historial de duelos próximamente</p>
    </div>
  );
}
