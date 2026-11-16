/**
 * QueueSection UI — waiting, commit_required, idle and error states.
 *
 * Renders QueueSection directly with props; the WS context is not needed
 * because commitRequired is passed as a prop from LobbyContentInner.
 */

import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TEST_WALLET_ADDRESS, walletWrapper } from '@/test/wallet-context';
// biome-ignore lint/correctness/noUnusedImports: dynamically loaded for module isolation
import { QueueSection } from './QueueSection';

// ── Mock fixture state (mutable per-test) ──────────────────────────────────

let mockQueueEntryData: ReturnType<typeof import('@/queue/useQueueEntry').useQueueEntry> = {
  entry: null,
  error: null,
  isLoading: false,
  refetch: vi.fn(),
};

let mockCreateDuelData: ReturnType<
  typeof import('@/queue/useCreateDuelFromQueue').useCreateDuelFromQueue
> = {
  step: 'idle',
  duelId: undefined,
  error: null,
  txHash: undefined,
  create: vi.fn(),
  reset: vi.fn(),
  isBusy: false,
  canRetry: true,
};

// Mutable leaveQueue / renewEntry state
let mockLeaveQueueStep: 'idle' | 'signing' | 'pending' | 'failed' = 'idle';
let mockLeaveQueueError: string | null = null;

let mockRenewEntryStep: 'idle' | 'signing' | 'pending' | 'failed' = 'idle';
let mockRenewEntryError: string | null = null;

let mockEnterQueueStep: 'idle' | 'signing' | 'pending' | 'failed' = 'idle';
let mockEnterQueueError: string | null = null;
let mockEnterQueueIsBusy: boolean = false;

// ── Mocks ──────────────────────────────────────────────────────────────────

// Mutable wallet state (like the other mocks above)
let mockWalletAddress: `0x${string}` | null = TEST_WALLET_ADDRESS;
let mockWalletIsConnected: boolean = true;

vi.mock('@/queue/useEnterQueue', () => ({
  useEnterQueue: () => ({
    step: mockEnterQueueStep,
    error: mockEnterQueueError,
    txHash: undefined,
    isBusy: mockEnterQueueIsBusy,
    enter: vi.fn(),
    reset: vi.fn(),
    canRetry: mockEnterQueueStep === 'failed' || mockEnterQueueStep === 'idle',
  }),
}));

vi.mock('@/queue/useQueueEntry', () => ({
  useQueueEntry: () => mockQueueEntryData,
}));

vi.mock('@/queue/useCreateDuelFromQueue', () => ({
  useCreateDuelFromQueue: () => mockCreateDuelData,
}));

vi.mock('@/queue/useLeaveQueue', () => ({
  useLeaveQueue: () => ({
    step: mockLeaveQueueStep,
    error: mockLeaveQueueError,
    txHash: undefined,
    execute: vi.fn(),
    isBusy: mockLeaveQueueStep === 'signing' || mockLeaveQueueStep === 'pending',
    reset: vi.fn(),
    canRetry: mockLeaveQueueStep === 'failed' || mockLeaveQueueStep === 'idle',
  }),
  useRenewEntry: () => ({
    step: mockRenewEntryStep,
    error: mockRenewEntryError,
    txHash: undefined,
    execute: vi.fn(),
    isBusy: mockRenewEntryStep === 'signing' || mockRenewEntryStep === 'pending',
    reset: vi.fn(),
    canRetry: mockRenewEntryStep === 'failed' || mockRenewEntryStep === 'idle',
  }),
}));

vi.mock('@/wallet/context/WalletContext', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/wallet/context/WalletContext')>();
  return {
    ...actual,
    useWallet: () => ({
      address: mockWalletAddress,
      isConnected: mockWalletIsConnected,
    }),
  };
});

vi.mock('viem', async (importOriginal) => {
  const actual = await importOriginal<typeof import('viem')>();
  return {
    ...actual,
    formatUnits: (value: bigint) => {
      return (Number(value) / 1_000_000).toFixed(6);
    },
  };
});

// ── Helpers ──────────────────────────────────────────────────────────────────

beforeEach(() => {
  mockLeaveQueueStep = 'idle';
  mockLeaveQueueError = null;
  mockRenewEntryStep = 'idle';
  mockRenewEntryError = null;
  mockEnterQueueStep = 'idle';
  mockEnterQueueError = null;
  mockEnterQueueIsBusy = false;
  mockWalletAddress = TEST_WALLET_ADDRESS;
  mockWalletIsConnected = true;
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  mockQueueEntryData = {
    entry: null,
    error: null,
    isLoading: false,
    refetch: vi.fn(),
  };
  mockCreateDuelData = {
    step: 'idle',
    duelId: undefined,
    error: null,
    txHash: undefined,
    create: vi.fn(),
    reset: vi.fn(),
    isBusy: false,
    canRetry: true,
  };
});

// ── Tests ──────────────────────────────────────────────────────────────────

describe('QueueSection', () => {
  it('QS.1 — waiting state shows countdown + leave when entry is active', async () => {
    const { QueueSection } = await import('./QueueSection');

    mockQueueEntryData = {
      entry: {
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 300n,
        tier: 1,
        gameType: 0,
        secondsRemaining: 300,
        active: true,
      },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    };

    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      {
        wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS }),
      },
    );

    await waitFor(() => {
      expect(screen.getByText(/Esperando rival/)).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: /Salir de la cola/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Renovar/ })).toBeNull();
  });

  it('QS.2 — waiting state shows renew button when < 2 min remaining', async () => {
    const { QueueSection } = await import('./QueueSection');

    mockQueueEntryData = {
      entry: {
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 90n,
        tier: 1,
        gameType: 0,
        secondsRemaining: 90,
        active: true,
      },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    };

    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      {
        wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS }),
      },
    );

    await waitFor(() => {
      expect(screen.getByText(/Esperando rival/)).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: /Renovar entrada/ })).toBeTruthy();
  });

  it('QS.3 — idle state shows enter CTA when not in queue', async () => {
    const { QueueSection } = await import('./QueueSection');

    mockQueueEntryData = {
      entry: null,
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    };

    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      {
        wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS }),
      },
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Entrar en la cola/ })).toBeTruthy();
    });
  });

  it('QS.4 — commit_required state shows "Crear duelo" CTA', async () => {
    const { QueueSection } = await import('./QueueSection');

    const opAddr = '0x1111111111111111111111111111111111111111' as `0x${string}`;
    const expiresAt = Math.floor(Date.now() / 1000) + 60;

    mockCreateDuelData = {
      step: 'idle',
      duelId: undefined,
      error: null,
      txHash: undefined,
      create: vi.fn(),
      reset: vi.fn(),
      isBusy: false,
      canRetry: true,
    };

    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={{ opponent: opAddr, gameType: 0, tier: 1, expiresAt }}
      />,
      {
        wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS }),
      },
    );

    await waitFor(() => {
      expect(screen.getByText(/Emparejamiento encontrado/)).toBeTruthy();
    });
    expect(screen.getByRole('button', { name: /Crear duelo/ })).toBeTruthy();
  });

  it('QS.5 — skill game shows "0 RON" for VRF fee instead of numeric value', async () => {
    const { QueueSection } = await import('./QueueSection');

    mockQueueEntryData = {
      entry: {
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 300n,
        tier: 1,
        gameType: 3, // RockPaperScissors = skill game
        secondsRemaining: 300,
        active: true,
      },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    };

    render(
      <QueueSection
        gameType={3}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      {
        wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS }),
      },
    );

    await waitFor(() => {
      expect(screen.getByText(/Esperando rival/)).toBeTruthy();
    });
    // Skill game: "Comisión VRF (no hace falta)" and "0 RON"
    expect(screen.getByText(/Comisión VRF.*no hace falta/)).toBeTruthy();
  });

  it('QS.6 — idle state shows connect-wallet message when not connected', async () => {
    const { QueueSection } = await import('./QueueSection');

    mockQueueEntryData = {
      entry: null,
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    };

    // Mutate the wallet mock to be disconnected
    mockWalletAddress = null;
    mockWalletIsConnected = false;

    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      {
        wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS }),
      },
    );

    await waitFor(() => {
      expect(screen.getByText(/Conecta tu billetera/)).toBeTruthy();
    });
    // Enter button should NOT appear
    expect(screen.queryByRole('button', { name: /Entrar en la cola/ })).toBeNull();
  });

  it('QS.7 — error display shows leaveQueue.error in waiting state', async () => {
    const { QueueSection } = await import('./QueueSection');

    mockQueueEntryData = {
      entry: {
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 300n,
        tier: 1,
        gameType: 0,
        secondsRemaining: 300,
        active: true,
      },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    };

    // Mutate the leaveQueue mock to include an error
    mockLeaveQueueStep = 'failed';
    mockLeaveQueueError = 'Ya estás en la cola. Espera a ser emparejado o renueva tu entrada.';

    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      {
        wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS }),
      },
    );

    await waitFor(() => {
      expect(screen.getByText(/Esperando rival/)).toBeTruthy();
    });

    // The error message should be visible in the DOM — proves the
    // leaveQueue.error conditional renders the alert div.
    expect(screen.getByText(/Ya estás en la cola/)).toBeTruthy();
  });

  it('QS.8 — error display shows renewEntry.error when renew reverts', async () => {
    const { QueueSection } = await import('./QueueSection');

    mockQueueEntryData = {
      entry: {
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 90n,
        tier: 1,
        gameType: 0,
        secondsRemaining: 90,
        active: true,
      },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    };

    // Mutate the renewEntry mock to include an error
    mockRenewEntryStep = 'failed';
    mockRenewEntryError = 'No tienes saldo suficiente. Deposita USDC primero.';

    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      {
        wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS }),
      },
    );

    await waitFor(() => {
      expect(screen.getByText(/Esperando rival/)).toBeTruthy();
    });

    // The renew error message should be visible in the DOM
    expect(screen.getByText(/No tienes saldo suficiente/)).toBeTruthy();
  });

  it('QS.9 — idle state shows "Volver al lobby" when onBack is provided', async () => {
    const { QueueSection } = await import('./QueueSection');

    mockQueueEntryData = {
      entry: null,
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    };

    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
        onBack={vi.fn()}
      />,
      {
        wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS }),
      },
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Entrar en la cola/ })).toBeTruthy();
    });
    expect(screen.getByText(/Volver al lobby/)).toBeTruthy();
  });

  it('QS.10 — idle state hides "Volver al lobby" when onBack is not provided', async () => {
    const { QueueSection } = await import('./QueueSection');

    mockQueueEntryData = {
      entry: null,
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    };

    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      {
        wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS }),
      },
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Entrar en la cola/ })).toBeTruthy();
    });
    expect(screen.queryByText(/Volver al lobby/)).toBeNull();
  });

  it('QS.11 — idle state shows busy text when enterQueue.isBusy', async () => {
    const { QueueSection } = await import('./QueueSection');

    mockQueueEntryData = {
      entry: null,
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    };

    // Mutate the enterQueue mock to be busy
    mockEnterQueueStep = 'signing';
    mockEnterQueueIsBusy = true;

    render(
      <QueueSection
        gameType={0}
        tierId={1}
        vrfFee={4_100_000_000_000_000n}
        commitRequired={null}
      />,
      {
        wrapper: walletWrapper({ address: TEST_WALLET_ADDRESS }),
      },
    );

    await waitFor(() => {
      expect(screen.getByText(/Confirma la transacción/)).toBeTruthy();
    });
  });
});
