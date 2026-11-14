import { cleanup, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockSearchParamGet = vi.fn();
const mockRouterPush = vi.fn();

vi.mock('next/navigation', () => ({
  useSearchParams: () => ({ get: mockSearchParamGet }),
  useRouter: () => ({ push: mockRouterPush }),
}));

const mockReadContract = vi.fn();
// vrfFeeFallback now goes through wagmi's query layer (fresh on focus).
interface FeeReadResult {
  data?: bigint;
  isError?: boolean;
  refetch?: () => void;
}
const mockUseReadContract = vi.fn<(args?: unknown) => FeeReadResult>(() => ({
  data: 10_000_000_000_000_000n,
}));
vi.mock('wagmi', () => ({
  useAccount: vi.fn(() => ({
    address: '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`,
    isConnected: true,
  })),
  usePublicClient: vi.fn(() => ({
    readContract: mockReadContract,
  })),
  useReadContract: (args?: unknown) => mockUseReadContract(args),
  useWriteContract: vi.fn(() => ({})),
}));

vi.mock('@/contracts/addresses', () => ({
  CHAIN_ID: 202601,
  VAULT_ADDRESS: '0xc36fb6069f7104447553415d73b25eb9ffde3cac',
}));

vi.mock('@/lobby/ui/PlayerDuelPanel', () => ({
  PlayerDuelPanel: vi.fn((props: Record<string, unknown>) =>
    React.createElement('article', { 'data-testid': 'player-duel-panel', ...props }),
  ),
}));

vi.mock('@/lobby/data/lobby-types', () => ({
  MOCK_TIERS: [{ id: 1, amount: '1.00', label: 'Tier 1' }],
}));

vi.mock('@phosphor-icons/react', async () => {
  const actual =
    await vi.importActual<typeof import('@phosphor-icons/react')>('@phosphor-icons/react');
  const wrap = (name: string) => {
    const Comp = (p: Record<string, unknown>) =>
      React.createElement('span', { 'data-icon': name, ...p });
    return Comp as typeof actual.InfoIcon;
  };
  return { ...actual, InfoIcon: wrap('info') };
});

const mockJoinJoin = vi.fn();
const mockJoinReset = vi.fn();
vi.mock('../useJoinIntent', () => ({
  useJoinIntent: vi.fn(() => ({
    step: 'idle',
    duelId: undefined,
    expiresAt: undefined,
    error: null,
    join: mockJoinJoin,
    reset: mockJoinReset,
    isBusy: false,
    canRetry: true,
  })),
}));

vi.mock('../useCreateDuelIntent', () => ({
  useCreateDuelIntent: vi.fn(() => ({
    step: 'idle',
    intentId: undefined,
    expiresAt: undefined,
    error: null,
    create: vi.fn(),
    reset: vi.fn(),
    isBusy: false,
    canRetry: true,
  })),
}));

vi.mock('../useOpenIntent', () => ({
  useOpenIntent: vi.fn(() => ({ info: null, isExpired: false })),
}));

import { walletWrapper } from '@/test/wallet-context';
import { useCreateDuelIntent } from '../useCreateDuelIntent';
import { DuelIntentSection } from './DuelIntentSection';

const _mockedUseCreateDuelIntent = vi.mocked(useCreateDuelIntent);

afterEach(() => {
  vi.clearAllMocks();
  cleanup();
});

// ── Tests ──────────────────────────────────────────────────────────────────

describe('DuelIntentSection', () => {
  it('renders the create panel with no query param', async () => {
    mockSearchParamGet.mockReturnValue(null);

    render(<DuelIntentSection />, {
      wrapper: walletWrapper({ address: '0xabc1234567890abcdef1234567890abcdef12345' }),
    });

    // The vrfFee read effect runs and the create panel renders.
    await waitFor(() => {
      expect(screen.getByTestId('player-duel-panel')).toBeInTheDocument();
    });
  });

  it('pins the freshness config that keeps the fee from going stale', async () => {
    mockSearchParamGet.mockReturnValue(null);
    render(<DuelIntentSection />, {
      wrapper: walletWrapper({ address: '0xabc1234567890abcdef1234567890abcdef12345' }),
    });
    await waitFor(() => {
      expect(mockUseReadContract).toHaveBeenCalled();
    });
    const options = mockUseReadContract.mock.calls[0]?.[0] as unknown as {
      query?: { refetchOnWindowFocus?: unknown; staleTime?: number };
    };
    // The app-wide default is refetchOnWindowFocus: false, so this option IS the
    // fix. Without an assertion here, deleting it keeps every test green and
    // brings back a tab quoting yesterday's price.
    expect(options.query?.refetchOnWindowFocus).toBe('always');
    expect(options.query?.staleTime).toBeTypeOf('number');
  });

  it('shows a message and a retry when the fee cannot be read', async () => {
    mockSearchParamGet.mockReturnValue(null);
    mockUseReadContract.mockReturnValueOnce({ data: undefined, isError: true, refetch: vi.fn() });
    render(<DuelIntentSection />, {
      wrapper: walletWrapper({ address: '0xabc1234567890abcdef1234567890abcdef12345' }),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/comisión de azar/i);
    expect(screen.getByRole('button', { name: /reintentar/i })).toBeInTheDocument();
  });

  it('renders the join panel with ?intent=7', async () => {
    mockSearchParamGet.mockImplementation((key: string) => (key === 'intent' ? '7' : null));

    // Mock the intent read to return valid intent data.
    mockReadContract.mockResolvedValueOnce([
      '0x1111111111111111111111111111111111111111', // player1
      1_000_000n, // amount
      BigInt(Math.floor(Date.now() / 1000)) + 60n, // expiresAt
      1, // tier
      0, // gameType
      true, // open
    ]);

    render(<DuelIntentSection />, {
      wrapper: walletWrapper({ address: '0xabc1234567890abcdef1234567890abcdef12345' }),
    });

    // Wait for the intent read to resolve and the JoinIntentPanel to render.
    await waitFor(
      () => {
        expect(screen.getByRole('button', { name: /unirse al duelo/i })).toBeInTheDocument();
      },
      { timeout: 3000 },
    );
  });

  it('hides the join button when the connected player is the intent owner', async () => {
    mockSearchParamGet.mockImplementation((key: string) => (key === 'intent' ? '7' : null));

    // Mock the intent read returning the connected player as player1.
    const MY_ADDR = '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`;
    mockReadContract.mockResolvedValueOnce([
      MY_ADDR, // player1 == connected address
      1_000_000n,
      BigInt(Math.floor(Date.now() / 1000)) + 60n,
      1,
      0,
      true,
    ]);

    render(<DuelIntentSection />, { wrapper: walletWrapper({ address: MY_ADDR }) });

    await waitFor(
      () => {
        // The "own intent" error message should appear instead of the join button.
        expect(screen.getByText('No puedes unirte a tu propio intent.')).toBeInTheDocument();
      },
      { timeout: 3000 },
    );

    // Confirm the join button is NOT present.
    expect(screen.queryByRole('button', { name: /unirse al duelo/i })).not.toBeInTheDocument();
  });

  it('shows the expired message without a join button', async () => {
    mockSearchParamGet.mockImplementation((key: string) => (key === 'intent' ? '7' : null));

    // Mock an expired intent (expiresAt in the past).
    mockReadContract.mockResolvedValueOnce([
      '0x1111111111111111111111111111111111111111',
      1_000_000n,
      BigInt(Math.floor(Date.now() / 1000)) - 10n, // expired
      1,
      0,
      true,
    ]);

    render(<DuelIntentSection />, {
      wrapper: walletWrapper({ address: '0xabc1234567890abcdef1234567890abcdef12345' }),
    });

    await waitFor(
      () => {
        expect(screen.getByText(/Este intent ya expir/)).toBeInTheDocument();
      },
      { timeout: 3000 },
    );

    // No join button should be present.
    expect(screen.queryByRole('button', { name: /unirse al duelo/i })).not.toBeInTheDocument();
  });
});
