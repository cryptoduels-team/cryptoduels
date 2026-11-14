import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('wagmi', () => ({
  useAccount: vi.fn(() => ({
    address: '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`,
    isConnected: true,
  })),
}));

vi.mock('../../duel-intent/useOpenIntent', () => ({
  useOpenIntent: vi.fn(() => ({ info: null, isExpired: false })),
}));

vi.mock('../../duel-intent/useCancelIntent', () => ({
  useCancelIntent: vi.fn(() => ({ isPending: false, error: null, cancel: vi.fn() })),
}));

vi.mock('@phosphor-icons/react', async () => {
  const actual =
    await vi.importActual<typeof import('@phosphor-icons/react')>('@phosphor-icons/react');
  // Wrap each icon in a React component that renders a span.
  const wrap = (name: string) => {
    const Comp = (p: Record<string, unknown>) =>
      React.createElement('span', { 'data-icon': name, ...p });
    return Comp as typeof actual.WarningCircleIcon;
  };
  return {
    ...actual,
    WarningCircleIcon: wrap('warning'),
    CheckCircleIcon: wrap('check'),
    XCircleIcon: wrap('x'),
  };
});

import { walletWrapper } from '@/test/wallet-context';
import { useCancelIntent } from '../../duel-intent/useCancelIntent';
import { useOpenIntent } from '../../duel-intent/useOpenIntent';
import { PlayerDuelPanel } from './PlayerDuelPanel';

const mockedUseOpenIntent = vi.mocked(useOpenIntent);
const mockedUseCancelIntent = vi.mocked(useCancelIntent);

// ── Helpers ────────────────────────────────────────────────────────────────

function renderPanel(props?: Partial<React.ComponentProps<typeof PlayerDuelPanel>>) {
  const wrapper = walletWrapper({
    address: '0xabc1234567890abcdef1234567890abcdef12345',
    isConnected: true,
  });
  const defaultProps: React.ComponentProps<typeof PlayerDuelPanel> = {
    gameType: 0,
    tierId: 1,
    step: 'idle',
    intentId: undefined,
    error: null,
    vrfFee: 50_000_000_000_000_000n, // 0.05 RON
    onCreate: vi.fn(),
    isBusy: false,
    ...props,
  };

  return render(<PlayerDuelPanel {...defaultProps} />, { wrapper });
}

afterEach(() => {
  vi.clearAllMocks();
});

// ── Tests: idle state (create form) ───────────────────────────────────────

describe('PlayerDuelPanel — idle state', () => {
  it('shows entry amount before signing', () => {
    renderPanel();
    expect(screen.getByText('1.00 USDC')).toBeInTheDocument();
  });

  it('shows Comisión VRF for chance game', () => {
    renderPanel({ gameType: 0 }); // CoinFlip
    expect(screen.getByText(/0\.05 RON/)).toBeInTheDocument();
  });

  it('shows no price when the fee could not be read', () => {
    renderPanel({ gameType: 0, vrfFee: undefined });
    // A guessed number is worse than no number: the player would be quoted a
    // price the chain no longer charges, and that is exactly what a stale
    // hardcoded default did.
    expect(screen.queryByText(/0.05 RON/)).not.toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('shows "0 RON" Comisión VRF for skill game', () => {
    renderPanel({ gameType: 3 }); // Chess
    expect(screen.getByText('0 RON')).toBeInTheDocument();
  });

  it('shows refund if expires', () => {
    renderPanel();
    expect(screen.getByText('1.00 USDC')).toBeInTheDocument();
  });

  it('renders the create button with correct label', () => {
    renderPanel();
    expect(screen.getByRole('button', { name: /crear intención de duelo/i })).toBeInTheDocument();
  });

  it('disables the create button when isBusy', () => {
    renderPanel({ isBusy: true });
    expect(screen.getByRole('button', { name: /crear intención de duelo/i })).toBeDisabled();
  });

  it('calls onCreate when the button is clicked', () => {
    const onCreate = vi.fn();
    renderPanel({ onCreate });
    fireEvent.click(screen.getByRole('button', { name: /crear intención de duelo/i }));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('shows game type and tier badges', () => {
    renderPanel({ gameType: 0, tierId: 3 });
    expect(screen.getByText('Cara o cruz')).toBeInTheDocument();
    expect(screen.getByText('Tier 3')).toBeInTheDocument();
  });

  it('displays error message when present', () => {
    renderPanel({ error: 'No tienes saldo suficiente. Deposita USDC primero.' });
    expect(
      screen.getByText('No tienes saldo suficiente. Deposita USDC primero.'),
    ).toBeInTheDocument();
  });

  it('has accessible role and aria-label', () => {
    renderPanel();
    expect(screen.getByRole('article', { name: /crear intención de duelo/i })).toBeInTheDocument();
  });
});

// ── Tests: waiting state (open intent) ─────────────────────────────────────

describe('PlayerDuelPanel — waiting state', () => {
  it('shows "Esperando rival…" when open', () => {
    mockedUseOpenIntent.mockReturnValue({
      info: {
        intentId: 5n,
        tier: 1,
        gameType: 0,
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
        secondsRemaining: 55,
        open: true,
        expired: false,
      },
      isExpired: false,
    });

    renderPanel({ step: 'open', intentId: 5n });

    expect(screen.getByText('Esperando rival…')).toBeInTheDocument();
  });

  it('shows intent ID', () => {
    mockedUseOpenIntent.mockReturnValue({
      info: {
        intentId: 7n,
        tier: 1,
        gameType: 0,
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
        secondsRemaining: 55,
        open: true,
        expired: false,
      },
      isExpired: false,
    });

    renderPanel({ step: 'open', intentId: 7n });

    expect(screen.getByText(/ID #7/)).toBeInTheDocument();
  });

  it('shows countdown timer display', () => {
    mockedUseOpenIntent.mockReturnValue({
      info: {
        intentId: 1n,
        tier: 1,
        gameType: 0,
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 30n,
        secondsRemaining: 30,
        open: true,
        expired: false,
      },
      isExpired: false,
    });

    renderPanel({ step: 'open', intentId: 1n });

    // Countdown component renders in mm:ss format
    expect(screen.getByText(/0:\d{2}/)).toBeInTheDocument();
  });

  it('cancel button is present and enabled for owner', () => {
    mockedUseOpenIntent.mockReturnValue({
      info: {
        intentId: 3n,
        tier: 1,
        gameType: 0,
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
        secondsRemaining: 55,
        open: true,
        expired: false,
      },
      isExpired: false,
    });

    renderPanel({ step: 'open', intentId: 3n });

    const btn = screen.getByRole('button', { name: /cancel/i });
    expect(btn).toBeInTheDocument();
    expect(btn).toBeEnabled();
  });

  it('cancel button calls cancel when clicked', () => {
    const cancelFn = vi.fn();
    mockedUseCancelIntent.mockReturnValue({
      isPending: false,
      error: null,
      cancel: cancelFn,
    });

    mockedUseOpenIntent.mockReturnValue({
      info: {
        intentId: 3n,
        tier: 1,
        gameType: 0,
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
        secondsRemaining: 55,
        open: true,
        expired: false,
      },
      isExpired: false,
    });

    renderPanel({ step: 'open', intentId: 3n });
    const btn = screen.getByRole('button', { name: /cancel/i });
    fireEvent.click(btn);

    expect(cancelFn).toHaveBeenCalledWith(3n);
  });
});

// ── Tests: expired state ───────────────────────────────────────────────────

describe('PlayerDuelPanel — expired state', () => {
  it('shows "Intent expirado" when intent is expired', () => {
    mockedUseOpenIntent.mockReturnValue({
      info: {
        intentId: 3n,
        tier: 1,
        gameType: 0,
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) - 60n,
        secondsRemaining: 0,
        open: false,
        expired: true,
      },
      isExpired: true,
    });

    renderPanel({ step: 'open', intentId: 3n });

    expect(screen.getByText('Intent expirado')).toBeInTheDocument();
  });
});
