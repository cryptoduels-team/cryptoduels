import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('wagmi', () => ({
  useAccount: vi.fn(() => ({
    address: '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`,
    isConnected: true,
  })),
}));

vi.mock('@/shared/lib/cn', () => ({
  cn: (...classes: string[]) => classes.filter(Boolean).join(' '),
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

import { walletWrapper } from '@/test/wallet-context';
import { JoinIntentPanel } from './JoinIntentPanel';

// ── Helpers ────────────────────────────────────────────────────────────────

const ADDRESS = '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`;
const OPPONENT = '0x1111111111111111111111111111111111111111' as `0x${string}`;

function renderJoinPanel(overrides?: Partial<React.ComponentProps<typeof JoinIntentPanel>>) {
  const wrapper = walletWrapper({
    address: '0xabc1234567890abcdef1234567890abcdef12345',
    isConnected: true,
  });
  const defaultProps: React.ComponentProps<typeof JoinIntentPanel> = {
    intent: {
      player1: OPPONENT,
      amount: 1_000_000n, // 1 USDC
      expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
      tier: 1,
      gameType: 0, // CoinFlip
      open: true,
    },
    intentId: 7n,
    vrfFee: 50_000_000_000_000_000n, // 0.05 RON
    error: null,
    isBusy: false,
    onJoin: vi.fn(),
    ...overrides,
  };

  return render(<JoinIntentPanel {...defaultProps} />, { wrapper });
}

afterEach(() => {
  vi.clearAllMocks();
  cleanup();
});

// ── Tests ──────────────────────────────────────────────────────────────────

describe('JoinIntentPanel', () => {
  it('shows the intent title with the intent ID', () => {
    renderJoinPanel({ intentId: 42n });
    expect(screen.getByText(/Unirse al duelo #42/)).toBeInTheDocument();
  });

  it('shows the game name', () => {
    renderJoinPanel();
    expect(screen.getByText('Cara o cruz')).toBeInTheDocument();
  });

  it('shows the tier', () => {
    renderJoinPanel({
      intent: {
        player1: OPPONENT,
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
        tier: 3,
        gameType: 0,
        open: true,
      },
    });
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('shows the creator address truncated', () => {
    renderJoinPanel();
    expect(screen.getByText('0x1111…1111')).toBeInTheDocument();
  });

  it('shows the entry amount', () => {
    renderJoinPanel();
    expect(screen.getByText(/1 USDC/)).toBeInTheDocument();
  });

  it('shows "0 RON" for skill game', () => {
    renderJoinPanel({
      intent: {
        player1: OPPONENT,
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
        tier: 1,
        gameType: 3, // Chess
        open: true,
      },
    });
    expect(screen.getByText('0 RON')).toBeInTheDocument();
  });

  it('shows VRF fee for chance game', () => {
    renderJoinPanel();
    // 0.05 RON
    expect(screen.getByText(/0\.05 RON/)).toBeInTheDocument();
  });

  it('shows error message when present', () => {
    renderJoinPanel({ error: 'No puedes unirte a tu propio intent.' });
    expect(screen.getByText('No puedes unirte a tu propio intent.')).toBeInTheDocument();
  });

  it('disables the join button when isBusy', () => {
    renderJoinPanel({ isBusy: true });
    // When busy, the button text changes but is still the join button.
    // Check by aria-label instead.
    expect(screen.getByRole('button', { name: /unirse al duelo/i })).toBeDisabled();
  });

  it('calls onJoin when the button is clicked', () => {
    const onJoin = vi.fn();
    const wrapper = walletWrapper({
      address: '0xabc1234567890abcdef1234567890abcdef12345',
      isConnected: true,
    });
    render(
      <JoinIntentPanel
        intent={{
          player1: OPPONENT,
          amount: 1_000_000n,
          expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
          tier: 1,
          gameType: 0,
          open: true,
        }}
        intentId={7n}
        vrfFee={50_000_000_000_000_000n}
        error={null}
        isBusy={false}
        onJoin={onJoin}
      />,
      { wrapper },
    );
    const buttons = screen.getAllByRole('button');
    // First button is the join button (second is the error retry if present).
    const joinBtn = buttons.find((b) => b.textContent === 'Unirse al duelo');
    expect(joinBtn).toBeDefined();
    if (joinBtn) {
      fireEvent.click(joinBtn);
      expect(onJoin).toHaveBeenCalledTimes(1);
    }
  });

  it('hides the join button for the owner', () => {
    renderJoinPanel({
      intent: {
        player1: ADDRESS,
        amount: 1_000_000n,
        expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
        tier: 1,
        gameType: 0,
        open: true,
      },
    });
    expect(screen.queryByRole('button', { name: /unirse al duelo/ })).not.toBeInTheDocument();
  });

  it('shows "—" for the owner player display', () => {
    const wrapper = walletWrapper({ address: ADDRESS, isConnected: true });
    render(
      <JoinIntentPanel
        intent={{
          player1: ADDRESS,
          amount: 1_000_000n,
          expiresAt: BigInt(Math.floor(Date.now() / 1000)) + 60n,
          tier: 1,
          gameType: 0,
          open: true,
        }}
        intentId={7n}
        vrfFee={50_000_000_000_000_000n}
        error={null}
        isBusy={false}
        onJoin={vi.fn()}
      />,
      { wrapper },
    );
    expect(screen.getByText('—')).toBeInTheDocument();
  });
});
