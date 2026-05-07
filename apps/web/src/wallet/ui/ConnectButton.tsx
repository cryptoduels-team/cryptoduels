'use client';

import { CopySimple, SignOut, Wallet } from '@phosphor-icons/react';
import { TantoConnectButton } from '@sky-mavis/tanto-widget';
import { useAccount, useDisconnect } from 'wagmi';
import { IS_INTEGRATION } from '@/lib/wagmi';
import { copyToClipboard } from '@/shared/lib/clipboard';
import { cn } from '@/shared/lib/cn';
import { truncateAddress } from '@/shared/lib/format';
import { useWallet } from '@/wallet/context/WalletContext';

/**
 * Real wallet connect button using Tanto Widget.
 *
 * When disconnected: renders TantoConnectButton (handles all wallet types).
 * When connected: shows truncated address with copy + disconnect actions.
 *
 * @security Wallet address ONLY from useAccount() — never from URL params.
 */
export function ConnectButton() {
  const { address, isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  const { connect, isConnecting } = useWallet();

  if (!isConnected || !address) {
    // Integration mode: skip Tanto Widget. Direct connect via wagmi injected().
    if (IS_INTEGRATION) {
      return (
        <button
          type="button"
          onClick={() => {
            void connect();
          }}
          disabled={isConnecting}
          className={cn(
            'rounded-full px-5 py-2 font-body text-[13px] font-medium',
            'bg-accent text-accent-foreground',
            'transition-colors hover:bg-accent-hover',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
            isConnecting && 'opacity-50 pointer-events-none',
          )}
        >
          {isConnecting ? 'Conectando…' : 'Conectar billetera'}
        </button>
      );
    }
    return <TantoConnectButton label="Conectar billetera" />;
  }

  return (
    <div className="flex items-center gap-2">
      <div
        className={cn(
          'flex items-center gap-2 rounded-full px-4 py-2',
          'bg-background-elevated border border-border-subtle',
          'font-mono text-[13px] text-foreground/90',
        )}
      >
        <Wallet size={16} weight="light" className="text-accent" aria-hidden="true" />
        <span>{truncateAddress(address)}</span>
        <button
          type="button"
          onClick={() => copyToClipboard(address)}
          className="text-text-muted hover:text-foreground transition-colors"
          aria-label="Copiar dirección"
        >
          <CopySimple size={14} weight="light" />
        </button>
      </div>
      <button
        type="button"
        onClick={() => disconnect()}
        className={cn(
          'flex items-center gap-1.5 rounded-full px-3 py-2',
          'border border-border-subtle text-text-muted',
          'font-body text-[12px] font-medium',
          'transition-colors hover:text-foreground hover:border-border-bright',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
        )}
        aria-label="Desconectar billetera"
      >
        <SignOut size={14} weight="light" aria-hidden="true" />
        Salir
      </button>
    </div>
  );
}
