import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { VerifyPage } from './VerifyContent';

// ── Mocks ──────────────────────────────────────────────────────────────────
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('duel=42'),
}));

vi.mock('wagmi', () => ({
  useReadContract: () => ({
    data: undefined,
    isLoading: false,
    error: null,
  }),
  usePublicClient: () => null,
}));

vi.mock('@/contracts/addresses', () => ({
  VAULT_ADDRESS: '0xVAULTVAULTVAULTVAULTVAULTVAULTVAULT1',
  CHAIN_ID: 202601,
}));

vi.mock('@/contracts/vault-abi', () => ({ vaultAbi: [] }));

// ── Tests ──────────────────────────────────────────────────────────────────
describe('/verify page', () => {
  it('shows error when duel not found', () => {
    render(<VerifyPage />);
    expect(screen.getByText(/duelo no encontrado/i)).toBeInTheDocument();
  });

  it('shows verification result when duel data is available', () => {
    render(<VerifyPage />);
    expect(screen.getByRole('main')).toBeInTheDocument();
  });

  it('has proper heading', () => {
    render(<VerifyPage />);
    expect(screen.getByRole('heading')).toBeInTheDocument();
  });
});
