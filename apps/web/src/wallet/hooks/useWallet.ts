'use client';

import { useAccount, useDisconnect } from 'wagmi';
import { usePlayerBalance } from '@/wallet/hooks/usePlayerBalance';

/**
 * Unified wallet hook for the real Web3 provider.
 *
 * Consumes Wagmi's useAccount for connection state and address,
 * and reads the vault balance on-chain via usePlayerBalance.
 *
 * For mock mode, the app uses MockWalletProvider's useWallet instead.
 * The WalletShell component routes to the correct provider.
 */
export function useWalletWeb3() {
  const { address, isConnected, isConnecting } = useAccount();
  const { disconnect } = useDisconnect();
  const { balance, formatted, isLoading: isBalanceLoading } = usePlayerBalance(address);

  return {
    /** Wallet address. Only from useAccount() — NEVER from URL params. */
    address: address ?? null,
    isConnected,
    isConnecting,
    /** Vault balance as formatted display string (e.g. "250.00") */
    balance: formatted,
    /** Vault balance as raw bigint for calculations */
    balanceRaw: balance,
    isBalanceLoading,
    disconnect,
  };
}
