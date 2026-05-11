import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Juegos',
};

export default function GamesPage() {
  return (
    <div className="px-8 pt-8">
      <h1 className="font-display text-4xl font-semibold tracking-tighter">Juegos</h1>
      <p className="mt-2 text-text-secondary">Resolución de duelos próximamente</p>
    </div>
  );
}
