import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DuelResultVerifier } from './DuelResultVerifier';

// ── Mocks ──────────────────────────────────────────────────────────────────
const mockState =
  vi.fn<
    () => {
      kind: string;
      verifiedResult?: { winner: string; prize: bigint; seed: bigint; gameType: number };
    }
  >();
const mockMarkOptimistic = vi.fn();

vi.mock('@/duels/hooks/useDuelResultVerification', () => ({
  useDuelResultVerification: () => ({
    state: mockState(),
    markOptimistic: mockMarkOptimistic,
  }),
}));

// ── Helpers ────────────────────────────────────────────────────────────────
const PLAYER = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' as `0x${string}`;
const OPPONENT = '0xBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' as `0x${string}`;

const VERIFIED_RESULT = {
  winner: PLAYER,
  prize: 1_940_000n, // 1.94 USDC
  seed: 12345n,
  gameType: 0,
};

// ── Tests ──────────────────────────────────────────────────────────────────
describe('DuelResultVerifier', () => {
  describe('pending state', () => {
    it('shows resolving message', () => {
      mockState.mockReturnValue({ kind: 'pending' });
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} />);
      expect(screen.getByText(/resolviendo duelo/i)).toBeInTheDocument();
    });

    it('shows cancel button when onCancelDuel provided', () => {
      mockState.mockReturnValue({ kind: 'pending' });
      const onCancel = vi.fn();
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} onCancelDuel={onCancel} />);
      expect(screen.getByRole('button', { name: /cancelar duelo/i })).toBeInTheDocument();
    });

    it('does NOT show cancel button when onCancelDuel omitted', () => {
      mockState.mockReturnValue({ kind: 'pending' });
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} />);
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });
  });

  describe('optimistic state', () => {
    it('shows provisional result message', () => {
      mockState.mockReturnValue({ kind: 'optimistic' });
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} />);
      expect(screen.getByText(/resultado provisional/i)).toBeInTheDocument();
      expect(screen.getByText(/verificando/i)).toBeInTheDocument();
    });
  });

  describe('verified state', () => {
    it('shows verified badge', () => {
      mockState.mockReturnValue({ kind: 'verified', verifiedResult: VERIFIED_RESULT });
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} />);
      expect(screen.getByText(/verificado on-chain/i)).toBeInTheDocument();
    });

    it('shows prize amount for winner', () => {
      mockState.mockReturnValue({ kind: 'verified', verifiedResult: VERIFIED_RESULT });
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} />);
      expect(screen.getByText(/1\.94/)).toBeInTheDocument();
    });

    it('does NOT show prize for loser', () => {
      mockState.mockReturnValue({ kind: 'verified', verifiedResult: VERIFIED_RESULT });
      render(<DuelResultVerifier duelId={42n} playerAddress={OPPONENT} />);
      expect(screen.queryByText(/1\.94/)).not.toBeInTheDocument();
    });
  });

  describe('mismatch state', () => {
    it('shows discrepancy alert', () => {
      mockState.mockReturnValue({ kind: 'mismatch', verifiedResult: VERIFIED_RESULT });
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} />);
      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText(/discrepancia detectada/i)).toBeInTheDocument();
    });

    it('shows on-chain result prevails message', () => {
      mockState.mockReturnValue({ kind: 'mismatch', verifiedResult: VERIFIED_RESULT });
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} />);
      expect(screen.getByText(/resultado on-chain prevalece/i)).toBeInTheDocument();
    });
  });

  describe('finalized state', () => {
    it('shows finalized badge', () => {
      mockState.mockReturnValue({ kind: 'finalized', verifiedResult: VERIFIED_RESULT });
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} />);
      expect(screen.getByText(/finalizado/i)).toBeInTheDocument();
    });

    it('shows prize for winner in finalized state', () => {
      mockState.mockReturnValue({ kind: 'finalized', verifiedResult: VERIFIED_RESULT });
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} />);
      expect(screen.getByText(/1\.94/)).toBeInTheDocument();
    });
  });

  describe('accessibility', () => {
    it('has role=status on wrapper', () => {
      mockState.mockReturnValue({ kind: 'pending' });
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} />);
      expect(screen.getByRole('status')).toBeInTheDocument();
    });

    it('has role=alert on mismatch', () => {
      mockState.mockReturnValue({ kind: 'mismatch', verifiedResult: VERIFIED_RESULT });
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} />);
      expect(screen.getByRole('alert')).toBeInTheDocument();
    });

    it('has aria-live=polite on wrapper', () => {
      mockState.mockReturnValue({ kind: 'pending' });
      render(<DuelResultVerifier duelId={42n} playerAddress={PLAYER} />);
      expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    });
  });
});
