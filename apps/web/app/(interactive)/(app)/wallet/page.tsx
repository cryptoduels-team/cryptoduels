import type { Metadata } from 'next';
import { WalletOverview } from '@/wallet/balance/WalletOverview';

export const metadata: Metadata = {
  title: 'Cartera',
  description: 'Gestiona tu saldo de USDC, depósitos y retiros.',
};

export default function WalletPage() {
  // No server-side prefetch here: the client wallet flow reads on-chain via
  // wagmi, which keys its wallet reads per-address internally (NOT via the
  // query-keys factory — queryKeys.wallet.balance has zero production
  // consumers), so a two-segment `['wallet', 'balance']` prefetch would
  // hydrate nothing. The QueryClient comes from the root QueryProvider.
  return <WalletOverview />;
}
