/**
 * PracticeContent tests — practice mode orchestrator.
 *
 * AC#2: PracticeContextPill (badge "Modo práctica · Sin ranked") visible in all phases.
 * AC#5: Works without wallet connected (synthetic player).
 * AC#8: aria-live="polite" on phase container; focus management.
 *
 * Strategy: mock heavy game components (animations, PracticeChessGame, PracticePongGame)
 * to keep tests fast and focused on the orchestration logic.
 */

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ── Mocks ─────────────────────────────────────────────────────────────────────

const { mockOnRestartRef, mockOnExitRef, mockRouter } = vi.hoisted(() => ({
  mockOnRestartRef: { fn: vi.fn() },
  mockOnExitRef: { fn: vi.fn() },
  mockRouter: { push: vi.fn() },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => ({ get: vi.fn().mockReturnValue(null) }),
  usePathname: () => '/',
}));

// Mock game animations to avoid canvas/timer complexity
vi.mock('@/games/coin-flip/CoinFlipAnimation', () => ({
  CoinFlipAnimation: ({
    onComplete,
  }: {
    result: unknown;
    playerAddress: string;
    onComplete: () => void;
  }) => (
    <div data-testid="coin-flip-animation">
      <button type="button" onClick={onComplete}>
        animation-complete
      </button>
    </div>
  ),
}));

vi.mock('@/games/dice/DiceAnimation', () => ({
  DiceAnimation: ({
    onComplete,
  }: {
    result: unknown;
    playerAddress: string;
    onComplete: () => void;
  }) => (
    <div data-testid="dice-animation">
      <button type="button" onClick={onComplete}>
        animation-complete
      </button>
    </div>
  ),
}));

vi.mock('@/games/higher-lower/HigherLowerAnimation', () => ({
  HigherLowerAnimation: ({
    onComplete,
  }: {
    result: unknown;
    playerAddress: string;
    onComplete: () => void;
  }) => (
    <div data-testid="higher-lower-animation">
      <button type="button" onClick={onComplete}>
        animation-complete
      </button>
    </div>
  ),
}));

// Mock interactive game wrappers
vi.mock('@/practice/ui/PracticeChessGame', () => ({
  PracticeChessGame: ({
    onGameOver,
  }: {
    onGameOver: (result: import('@/practice/types').PracticeResult) => void;
  }) => (
    <div data-testid="practice-chess-game">
      <button
        type="button"
        onClick={() =>
          onGameOver({ outcome: 'win', playerResult: 'Jaque mate', opponentResult: 'Rendido' })
        }
      >
        chess-game-over
      </button>
    </div>
  ),
}));

vi.mock('@/practice/ui/PracticePongGame', () => ({
  PracticePongGame: ({
    onGameOver,
  }: {
    onGameOver: (result: import('@/practice/types').PracticeResult) => void;
  }) => (
    <div data-testid="practice-pong-game">
      <button
        type="button"
        onClick={() => onGameOver({ outcome: 'loss', playerResult: '3', opponentResult: '5' })}
      >
        pong-game-over
      </button>
    </div>
  ),
}));

import { PracticeContent } from '@/practice/ui/PracticeContent';

/** Get a game button from the segmented game selector (tablist). */
function getGameButton(name: string | RegExp): HTMLElement {
  const tablist = screen.getByRole('tablist', { name: /Seleccionar juego/i });
  return within(tablist).getByRole('tab', { name });
}

beforeEach(() => {
  mockOnRestartRef.fn.mockReset();
  mockOnExitRef.fn.mockReset();
  mockRouter.push.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

// ── choosing phase (initial) ───────────────────────────────────────────────

describe('PracticeContent — choosing phase', () => {
  it('PC.1 — renders in choosing phase with game selector (segmented tabs)', () => {
    render(<PracticeContent />);
    // Should show game tabs (segmented control, not a list)
    expect(screen.getByRole('tablist', { name: /Seleccionar juego/i })).toBeInTheDocument();
  });

  it('PC.2 — PracticeContextPill badge visible in choosing phase', () => {
    render(<PracticeContent />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Modo práctica');
    expect(screen.getByRole('status')).toHaveTextContent('Sin ranked');
  });

  it('PC.3 — phase container has aria-live="polite" for phase change announcement', () => {
    render(<PracticeContent />);
    const liveRegion = document.querySelector('[aria-live="polite"]');
    expect(liveRegion).not.toBeNull();
  });

  it('PC.4 — works without wallet connected (no wallet prompt shown)', () => {
    render(<PracticeContent />);
    // No wallet connection request
    expect(screen.queryByText(/conectar/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/billetera/i)).not.toBeInTheDocument();
  });
});

// ── selecting a game → playing phase ──────────────────────────────────────

describe('PracticeContent — coin-flip game flow', () => {
  it('PC.5 — selecting coin-flip → shows coin flip animation', async () => {
    render(<PracticeContent />);
    const coinFlipBtn = getGameButton(/Cara o cruz/i);
    fireEvent.click(coinFlipBtn);
    await waitFor(() => {
      expect(screen.getByTestId('coin-flip-animation')).toBeInTheDocument();
    });
  });

  it('PC.6 — badge visible in playing phase (coin-flip)', async () => {
    render(<PracticeContent />);
    fireEvent.click(getGameButton(/Cara o cruz/i));
    await waitFor(() => {
      expect(screen.getByTestId('coin-flip-animation')).toBeInTheDocument();
    });
    expect(screen.getByRole('status')).toHaveTextContent('Modo práctica');
  });

  it('PC.7 — animation complete → shows result screen with "Jugar otra vez"', async () => {
    render(<PracticeContent />);
    fireEvent.click(getGameButton(/Cara o cruz/i));
    await waitFor(() => {
      expect(screen.getByTestId('coin-flip-animation')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText('animation-complete'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Jugar otra vez/i })).toBeInTheDocument();
    });
  });

  it('PC.8 — badge visible in result phase', async () => {
    render(<PracticeContent />);
    fireEvent.click(getGameButton(/Cara o cruz/i));
    await waitFor(() => expect(screen.getByTestId('coin-flip-animation')).toBeInTheDocument());
    fireEvent.click(screen.getByText('animation-complete'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Jugar otra vez/i })).toBeInTheDocument(),
    );
    expect(screen.getByRole('status')).toHaveTextContent('Modo práctica');
  });
});

describe('PracticeContent — dice game flow', () => {
  it('PC.9 — selecting dice → shows dice animation', async () => {
    render(<PracticeContent />);
    fireEvent.click(getGameButton(/Dado/i));
    await waitFor(() => {
      expect(screen.getByTestId('dice-animation')).toBeInTheDocument();
    });
  });
});

describe('PracticeContent — higher-lower game flow', () => {
  it('PC.10 — selecting mayor-o-menor → shows higher-lower animation', async () => {
    render(<PracticeContent />);
    fireEvent.click(getGameButton(/Mayor o menor/i));
    await waitFor(() => {
      expect(screen.getByTestId('higher-lower-animation')).toBeInTheDocument();
    });
  });
});

describe('PracticeContent — chess game flow', () => {
  it('PC.11 — selecting chess → mounts PracticeChessGame', async () => {
    render(<PracticeContent />);
    fireEvent.click(getGameButton(/Ajedrez/i));
    await waitFor(() => {
      expect(screen.getByTestId('practice-chess-game')).toBeInTheDocument();
    });
  });

  it('PC.12 — chess game-over → shows result screen', async () => {
    render(<PracticeContent />);
    fireEvent.click(getGameButton(/Ajedrez/i));
    await waitFor(() => expect(screen.getByTestId('practice-chess-game')).toBeInTheDocument());
    fireEvent.click(screen.getByText('chess-game-over'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Jugar otra vez/i })).toBeInTheDocument(),
    );
  });
});

describe('PracticeContent — pong game flow', () => {
  it('PC.13 — selecting pong → mounts PracticePongGame', async () => {
    render(<PracticeContent />);
    fireEvent.click(getGameButton(/Pong/i));
    await waitFor(() => {
      expect(screen.getByTestId('practice-pong-game')).toBeInTheDocument();
    });
  });

  it('PC.14 — pong game-over → shows result screen', async () => {
    render(<PracticeContent />);
    fireEvent.click(getGameButton(/Pong/i));
    await waitFor(() => expect(screen.getByTestId('practice-pong-game')).toBeInTheDocument());
    fireEvent.click(screen.getByText('pong-game-over'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Jugar otra vez/i })).toBeInTheDocument(),
    );
  });
});

describe('PracticeContent — restart and exit', () => {
  it('PC.15 — "Jugar otra vez" → returns to choosing phase', async () => {
    render(<PracticeContent />);
    fireEvent.click(getGameButton(/Cara o cruz/i));
    await waitFor(() => expect(screen.getByTestId('coin-flip-animation')).toBeInTheDocument());
    fireEvent.click(screen.getByText('animation-complete'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Jugar otra vez/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: /Jugar otra vez/i }));
    await waitFor(() => {
      expect(screen.getByRole('list', { name: /Elige un juego/i })).toBeInTheDocument();
    });
  });

  it('PC.16 — rival is never "Oponente" — always "Máquina"', async () => {
    render(<PracticeContent />);
    fireEvent.click(getGameButton(/Cara o cruz/i));
    await waitFor(() => expect(screen.getByTestId('coin-flip-animation')).toBeInTheDocument());
    fireEvent.click(screen.getByText('animation-complete'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Jugar otra vez/i })).toBeInTheDocument(),
    );
    expect(document.body.textContent).toContain('Máquina');
    expect(document.body.textContent).not.toContain('Oponente');
  });
});

describe('PracticeContent — optional initialGameId prop', () => {
  it('PC.17 — initialGameId="coin-flip" skips choosing phase', async () => {
    render(<PracticeContent initialGameId="coin-flip" />);
    await waitFor(() => {
      expect(screen.getByTestId('coin-flip-animation')).toBeInTheDocument();
    });
  });

  it('PC.18 — initialGameId="chess" skips choosing phase, mounts chess game', async () => {
    render(<PracticeContent initialGameId="chess" />);
    await waitFor(() => {
      expect(screen.getByTestId('practice-chess-game')).toBeInTheDocument();
    });
  });
});

// ── WCAG 2.2 focus management — heading focus on phase change ─────────────
// H1 fix: refs were declared but never attached to JSX elements, so focus()
// never fired. These tests verify the REAL focus (document.activeElement),
// not just aria-live presence.

describe('PracticeContent — focus management on phase transitions (H1)', () => {
  it('PC.19 — focus moves to result heading after coin-flip animation completes', async () => {
    render(<PracticeContent />);
    fireEvent.click(getGameButton(/Cara o cruz/i));
    await waitFor(() => expect(screen.getByTestId('coin-flip-animation')).toBeInTheDocument());
    fireEvent.click(screen.getByText('animation-complete'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Jugar otra vez/i })).toBeInTheDocument();
    });
    // The result heading (h2 with outcome text) must receive focus
    // The result heading is the h2 with outcome text (e.g. 'Ganaste', 'Perdiste').
    const resultHeading = screen.getByRole('heading', {
      level: 2,
      name: /Ganaste|Perdiste|Tablas/,
    });
    expect(resultHeading).toHaveFocus();
  });

  it('PC.20 — focus moves to choosing heading when restarting from result phase', async () => {
    render(<PracticeContent />);
    // Go through a full game → result → restart
    fireEvent.click(getGameButton(/Cara o cruz/i));
    await waitFor(() => expect(screen.getByTestId('coin-flip-animation')).toBeInTheDocument());
    fireEvent.click(screen.getByText('animation-complete'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Jugar otra vez/i })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole('button', { name: /Jugar otra vez/i }));
    await waitFor(() =>
      expect(screen.getByRole('list', { name: /Elige un juego/i })).toBeInTheDocument(),
    );
    // After restart, focus must be on the choosing heading (h1)
    const choosingHeading = screen.getByRole('heading', {
      level: 1,
      name: 'Calienta sin arriesgar.',
    });
    expect(choosingHeading).toHaveFocus();
  });
});

// ── Frame 12 composition tests ─────────────────────────────────────────────

describe('PracticeContent — frame 12 composition (PC)', () => {
  it('PC.21 — renders a two-column row (preview + config panel)', () => {
    render(<PracticeContent />);

    // Two panels: Preview (fixed width) and Config (fill)
    const preview = document.querySelector('[aria-label="Vista previa"]');
    const config = document.querySelector('[aria-label="Configuración"]');
    expect(preview).not.toBeNull();
    expect(config).not.toBeNull();
  });

  it('PC.22 — preview panel is fixed-width, config panel is fill', () => {
    render(<PracticeContent />);

    const preview = document.querySelector('section[aria-label="Vista previa"]');
    const config = document.querySelector('section[aria-label="Configuración"]');

    // Preview has a fixed width class
    expect(preview?.className).toContain('w-[780px]');
    // Config uses flex-1 (fills remaining space)
    expect(config).toHaveClass('flex-1');
  });

  it('PC.23 — bottom strip shows three facts', () => {
    render(<PracticeContent />);

    // The bottom strip contains the three facts. These texts also appear in
    // the choosing-phase guarantees list, so we expect them at least twice
    // (except "El bot no usa asistencia externa" which is in the bottom strip
    // only — the guarantees list uses "El bot no recibe asistencia externa").
    expect(screen.getAllByText('Sin USDC en juego').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Mismo motor que ranked').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('El bot no usa asistencia externa').length).toBeGreaterThanOrEqual(
      1,
    );

    // Verify the bottom strip specifically has them (via the container div)
    const bottomStrip = document.querySelector('[class*="border-t border-border"]');
    expect(bottomStrip?.textContent).toContain('Sin USDC en juego');
    expect(bottomStrip?.textContent).toContain('Mismo motor que ranked');
    expect(bottomStrip?.textContent).toContain('El bot no usa asistencia externa');
  });

  it('PC.24 — config panel shows configuration UI in choosing phase', () => {
    render(<PracticeContent />);

    const configPanel = document.querySelector('section[aria-label="Configuración"]');
    expect(configPanel).not.toBeNull();

    // Title
    expect(configPanel?.querySelector('h2')?.textContent).toContain('Configura tu práctica');

    // Segmented game selector present
    expect(configPanel).toHaveTextContent('Juego');
    expect(screen.getByText('Juego')).toBeInTheDocument();

    // Difficulty toggles present (3 buttons with labels)
    expect(configPanel).toHaveTextContent('Dificultad del bot');
    expect(screen.getByText('Fácil')).toBeInTheDocument();
    expect(screen.getByText('Medio')).toBeInTheDocument();
    expect(screen.getByText('Difícil')).toBeInTheDocument();
    expect(screen.getByText('ELO 900')).toBeInTheDocument();
    expect(screen.getByText('ELO 1400')).toBeInTheDocument();
    expect(screen.getByText('ELO 1900')).toBeInTheDocument();

    // Stats present
    expect(configPanel).toHaveTextContent('Rendimiento contra este bot');
    expect(configPanel).toHaveTextContent('Partidas');
    expect(configPanel).toHaveTextContent('Ganadas');
    expect(configPanel).toHaveTextContent('Racha actual');
    expect(configPanel).toHaveTextContent('Empezar práctica');
    expect(configPanel).toHaveTextContent(
      'Sin bote, sin comisión, sin historial. El bot no recibe asistencia externa.',
    );
  });

  it('PC.25 — game selection buttons contain zero monetary vocabulary', () => {
    render(<PracticeContent />);

    // The game selection buttons in PracticeChoosingState must never contain
    // money terminology. The guarantees list below them is allowed to state
    // practice-mode facts.
    const gameList = screen.getByRole('list', { name: /Elige un juego/i });
    expect(gameList).not.toBeNull();

    const forbidden = [/apuesta/i, /casino/i, /premio/i, /comisión/i, /USDC/i];
    for (const pattern of forbidden) {
      expect(gameList?.textContent).not.toMatch(pattern);
    }
  });

  it('PC.26 — frame 12: eyebrow "PRÁCTICA · SIN USDC" and chip "NO CUENTA PARA RANKED" present', () => {
    render(<PracticeContent />);

    expect(screen.getByText('PRÁCTICA · SIN USDC')).toBeInTheDocument();
    expect(screen.getByText('NO CUENTA PARA RANKED')).toBeInTheDocument();
  });

  it('PC.27 — frame 12: board label "Tablero de práctica · sin reloj" present', () => {
    render(<PracticeContent />);

    // Label appears in the preview panel; query once.
    expect(screen.getAllByText('Tablero de práctica · sin reloj').length).toBeGreaterThanOrEqual(1);
  });

  it('PC.28 — frame 12: choosing phase has h1, sub, and guarantees', () => {
    render(<PracticeContent />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Calienta sin arriesgar.' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('El mismo motor, sin bote y sin afectar tu historial competitivo.'),
    ).toBeInTheDocument();
  });
});
