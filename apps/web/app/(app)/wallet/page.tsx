import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Wallet',
};

export default function WalletPage() {
  return (
    <div className="px-8 pt-8">
      <h1 className="font-display text-4xl font-bold tracking-tighter">
        Wallet
      </h1>
      <p className="mt-2 text-text-secondary">Depósito y retiro próximamente</p>
    </div>
  );
}
