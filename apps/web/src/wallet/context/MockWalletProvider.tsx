'use client';

import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';

interface WalletContextValue {
  address: string | null;
  isConnected: boolean;
  balance: string;
  isConnecting: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  openConnectModal: () => void;
  closeConnectModal: () => void;
  isConnectModalOpen: boolean;
}

const WalletContext = createContext<WalletContextValue | null>(null);

const MOCK_ADDRESS = '0x1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9f0e';
const MOCK_BALANCE = '150.00';

export function MockWalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);

  const connect = useCallback(async () => {
    setIsConnecting(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 1500));
    setAddress(MOCK_ADDRESS);
    setIsConnected(true);
    setIsConnecting(false);
    setIsConnectModalOpen(false);
  }, []);

  const disconnect = useCallback(() => {
    setAddress(null);
    setIsConnected(false);
  }, []);

  const openConnectModal = useCallback(() => {
    setIsConnectModalOpen(true);
  }, []);

  const closeConnectModal = useCallback(() => {
    setIsConnectModalOpen(false);
  }, []);

  return (
    <WalletContext.Provider
      value={{
        address,
        isConnected,
        balance: isConnected ? MOCK_BALANCE : '0.00',
        isConnecting,
        connect,
        disconnect,
        openConnectModal,
        closeConnectModal,
        isConnectModalOpen,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet(): WalletContextValue {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error('useWallet must be used inside MockWalletProvider');
  }
  return ctx;
}
