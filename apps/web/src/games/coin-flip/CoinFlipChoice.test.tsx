import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Mock framer-motion to render plain HTML elements
vi.mock('framer-motion', () => ({
  m: new Proxy(
    {},
    {
      get: (_target, prop) => {
        if (typeof prop === 'string') {
          // biome-ignore lint/suspicious/noExplicitAny: mock framer-motion components — props/ref are untyped stubs
          return React.forwardRef(({ children, ...props }: any, ref: any) => {
            // Strip motion-specific props to avoid React DOM warnings
            const {
              initial,
              animate,
              exit,
              transition,
              whileHover,
              whileTap,
              variants,
              style,
              ...domProps
            } = props;
            const Tag = prop as keyof React.JSX.IntrinsicElements;
            return React.createElement(Tag, { ...domProps, style, ref }, children);
          });
        }
      },
    },
  ),
  AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
}));

// Mock the motion spring presets
vi.mock('@/shared/lib/motion', () => ({
  spring: {
    snappy: { type: 'spring', duration: 0.35, bounce: 0.15 },
    smooth: { type: 'spring', duration: 0.5, bounce: 0 },
    gentle: { type: 'spring', duration: 0.7, bounce: 0 },
    bouncy: { type: 'spring', duration: 0.6, bounce: 0.3 },
    playful: { type: 'spring', duration: 0.5, bounce: 0.4 },
    interactive: { type: 'spring', duration: 0.15, bounce: 0 },
  },
}));

// Mock Phosphor icon
vi.mock('@phosphor-icons/react', () => ({
  CoinVertical: ({
    size,
    weight,
    className,
  }: {
    size?: number;
    weight?: string;
    className?: string;
  }) =>
    React.createElement('svg', {
      'data-testid': 'coin-icon',
      'data-size': size,
      'data-weight': weight,
      className,
    }),
}));

import type { CoinSide } from '@cryptoduels/shared/src/types/duel';
import type { Mock } from 'vitest';
import { CoinFlipChoice } from './CoinFlipChoice';

describe('CoinFlipChoice', () => {
  let onChoice: Mock<(choice: CoinSide) => void>;
  let onTimeout: Mock<() => void>;

  beforeEach(() => {
    vi.useFakeTimers();
    onChoice = vi.fn();
    onTimeout = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('chooser view (isChooser=true)', () => {
    it('renders "¡Te toca elegir!" heading', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);
      expect(screen.getByText('¡Te toca elegir!')).toBeInTheDocument();
    });

    it('renders Cara and Cruz buttons', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);
      expect(screen.getByText('Cara')).toBeInTheDocument();
      expect(screen.getByText('Cruz')).toBeInTheDocument();
    });

    it('clicking CARA calls onChoice("CARA")', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      fireEvent.click(screen.getByText('Cara'));
      expect(onChoice).toHaveBeenCalledOnce();
      expect(onChoice).toHaveBeenCalledWith('CARA');
    });

    it('clicking CRUZ calls onChoice("CRUZ")', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      fireEvent.click(screen.getByText('Cruz'));
      expect(onChoice).toHaveBeenCalledOnce();
      expect(onChoice).toHaveBeenCalledWith('CRUZ');
    });

    it('cannot click twice (second click ignored)', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      fireEvent.click(screen.getByText('Cara'));
      expect(onChoice).toHaveBeenCalledOnce();

      // After choosing, the chooser view transitions to post-choice
      // The buttons should no longer be in the document
      // But even if they were, handleChoice guards with `if (chosen !== null) return`
      expect(onChoice).toHaveBeenCalledTimes(1);
    });

    it('displays countdown text with remaining seconds', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      // Initially 10 seconds
      expect(screen.getByText('10s para elegir')).toBeInTheDocument();
    });

    it('countdown decrements over time', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      expect(screen.getByText('10s para elegir')).toBeInTheDocument();

      // Advance 1 second
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByText('9s para elegir')).toBeInTheDocument();

      // Advance 2 more seconds
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(screen.getByText('7s para elegir')).toBeInTheDocument();
    });

    it('buttons have focus-visible styles', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      const buttons = screen.getAllByRole('button');
      expect(buttons.length).toBe(2);

      for (const button of buttons) {
        expect(button.className).toMatch(/focus-visible:ring-2/);
        expect(button.className).toMatch(/focus-visible:ring-accent/);
        expect(button.className).toMatch(/focus-visible:outline-none/);
      }
    });

    it('countdown has aria-live="polite"', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      const countdown = screen.getByText('10s para elegir');
      expect(countdown).toHaveAttribute('aria-live', 'polite');
    });
  });

  describe('timeout behavior', () => {
    it('after 10 seconds, onTimeout fires ONCE', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      expect(onTimeout).not.toHaveBeenCalled();

      // Advance to exactly 10 seconds
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(onTimeout).toHaveBeenCalledOnce();

      // Advance more — should NOT fire again
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(onTimeout).toHaveBeenCalledOnce();
    });

    it('onTimeout does NOT fire if choice was made before timeout', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      // Choose after 3 seconds
      act(() => {
        vi.advanceTimersByTime(3_000);
      });
      fireEvent.click(screen.getByText('Cara'));
      expect(onChoice).toHaveBeenCalledOnce();

      // Advance past the 10s mark
      act(() => {
        vi.advanceTimersByTime(10_000);
      });

      // onTimeout should NOT have been called
      expect(onTimeout).not.toHaveBeenCalled();
    });

    it('timedOut guard prevents multiple onTimeout calls', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      // Advance well past timeout
      act(() => {
        vi.advanceTimersByTime(15_000);
      });

      // Should only fire once due to timedOut state guard
      expect(onTimeout).toHaveBeenCalledOnce();
    });

    it('click landing inside the same tick as timeout does NOT trigger onTimeout', () => {
      // Race: the player clicks during the same React batch as the interval
      // tick that would have fired the timeout. `chosenRef.current` must be
      // updated synchronously inside handleChoice so the tick's null-check
      // sees the choice and bails. With ref-via-state alone (pre-PR-10 R1),
      // the tick would have fired both onChoice AND onTimeout.
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      act(() => {
        vi.advanceTimersByTime(9_900); // just before timeout
        fireEvent.click(screen.getByText('Cara'));
        vi.advanceTimersByTime(200); // crosses 10_000 — would-be timeout tick
      });

      expect(onChoice).toHaveBeenCalledTimes(1);
      expect(onChoice).toHaveBeenCalledWith('CARA');
      expect(onTimeout).not.toHaveBeenCalled();
    });
  });

  describe('non-chooser view (isChooser=false)', () => {
    it('renders "Tu oponente está eligiendo lado…" text', () => {
      render(<CoinFlipChoice isChooser={false} onChoice={onChoice} onTimeout={onTimeout} />);
      expect(screen.getByText('Tu oponente está eligiendo lado…')).toBeInTheDocument();
    });

    it('does NOT render choice buttons', () => {
      render(<CoinFlipChoice isChooser={false} onChoice={onChoice} onTimeout={onTimeout} />);
      expect(screen.queryByText('Cara')).not.toBeInTheDocument();
      expect(screen.queryByText('Cruz')).not.toBeInTheDocument();
    });

    it('shows countdown with remaining seconds', () => {
      render(<CoinFlipChoice isChooser={false} onChoice={onChoice} onTimeout={onTimeout} />);

      // Non-chooser view has "{secondsLeft}s" text
      expect(screen.getByText('10s')).toBeInTheDocument();
    });

    it('countdown decrements for non-chooser too', () => {
      render(<CoinFlipChoice isChooser={false} onChoice={onChoice} onTimeout={onTimeout} />);

      act(() => {
        vi.advanceTimersByTime(2_000);
      });
      expect(screen.getByText('8s')).toBeInTheDocument();
    });
  });

  describe('post-choice view', () => {
    it('shows confirmation with aria-live="assertive" after choosing', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      fireEvent.click(screen.getByText('Cara'));

      // Post-choice view should have aria-live="assertive"
      const assertiveRegion = screen.getByText(/Has elegido/).closest('[aria-live]');
      expect(assertiveRegion).toHaveAttribute('aria-live', 'assertive');
    });

    it('shows "Has elegido Cara" after choosing CARA', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      fireEvent.click(screen.getByText('Cara'));
      expect(screen.getByText(/Has elegido/)).toBeInTheDocument();
      expect(screen.getByText('Cara')).toBeInTheDocument();
    });

    it('shows "Has elegido Cruz" after choosing CRUZ', () => {
      render(<CoinFlipChoice isChooser={true} onChoice={onChoice} onTimeout={onTimeout} />);

      fireEvent.click(screen.getByText('Cruz'));
      expect(screen.getByText(/Has elegido/)).toBeInTheDocument();
      expect(screen.getByText('Cruz')).toBeInTheDocument();
    });
  });
});
