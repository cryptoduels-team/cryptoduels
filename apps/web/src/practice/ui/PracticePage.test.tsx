/**
 * PracticePage tests — smoke test for the route component.
 *
 * NOTE: Vitest includes only src/**. The actual route file lives at
 * app/(app)/practica/page.tsx. This smoke test imports from practice/ui/
 * to verify the page component renders PracticeContent correctly.
 * It tests the same integration surface without requiring app-router context.
 *
 * AC#2: Title/heading contains "Modo práctica".
 * AC#5: Renders without wallet connected.
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => ({ get: vi.fn().mockReturnValue(null) }),
  usePathname: () => '/',
}));

// Mock heavy subcomponents to keep smoke test fast
vi.mock('@/practice/ui/PracticeChessGame', () => ({
  PracticeChessGame: () => <div data-testid="practice-chess-stub" />,
}));

vi.mock('@/practice/ui/PracticePongGame', () => ({
  PracticePongGame: () => <div data-testid="practice-pong-stub" />,
}));

vi.mock('@/games/coin-flip/CoinFlipAnimation', () => ({
  CoinFlipAnimation: () => <div data-testid="coin-anim-stub" />,
}));

vi.mock('@/games/dice/DiceAnimation', () => ({
  DiceAnimation: () => <div data-testid="dice-anim-stub" />,
}));

vi.mock('@/games/higher-lower/HigherLowerAnimation', () => ({
  HigherLowerAnimation: () => <div data-testid="hl-anim-stub" />,
}));

import { PracticeContent } from '@/practice/ui/PracticeContent';

describe('PracticePage smoke tests', () => {
  it('PP.1 — renders without crashing (no wallet required)', () => {
    render(<PracticeContent />);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('PP.2 — heading says cooldown without risk', () => {
    render(<PracticeContent />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Calienta sin arriesgar.' }),
    ).toBeInTheDocument();
  });

  it('PP.2b — states the three promises without naming the asset', () => {
    render(<PracticeContent />);

    const guarantees = screen.getByRole('list', { name: 'Garantías de la práctica' });
    expect(guarantees).toHaveTextContent('Sin USDC en juego');
    expect(guarantees).toHaveTextContent('Mismo motor que ranked');
    expect(guarantees).toHaveTextContent(
      'Sin bote, sin comisión, sin historial. El bot no recibe asistencia externa.',
    );
  });

  it('PP.3 — badge "Modo práctica · Sin ranked" present', () => {
    render(<PracticeContent />);
    expect(screen.getByRole('status')).toHaveTextContent('Modo práctica');
    expect(screen.getByRole('status')).toHaveTextContent('Sin ranked');
  });

  it('PP.4 — no wallet connection prompt shown', () => {
    render(<PracticeContent />);
    expect(screen.queryByText(/conectar/i)).not.toBeInTheDocument();
  });
});
