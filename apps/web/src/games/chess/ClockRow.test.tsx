/**
 * ClockRow tests — compact single-clock row with danger/warning thresholds and
 * fractional-second display under 10s.
 *
 * Thresholds:
 *   isDanger  ⇔ timeMs <= 5000
 *   isWarning ⇔ 5000 < timeMs < 10000
 *   normal    ⇔ timeMs >= 10000
 *
 * Display:
 *   totalSeconds <  10 → "M:SS.t"  (with tenths)
 *   totalSeconds >= 10 → "M:SS"
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ClockRow } from '@/games/chess/ClockRow';

describe('ClockRow — render contract', () => {
  it('CR.1 — renders aria-label "label: display" and the label text in uppercase', () => {
    render(<ClockRow label="Oponente" timeMs={60_000} isActive />);
    // 60000ms → 60s → "1:00"
    expect(screen.getByLabelText('Oponente: 1:00')).toBeInTheDocument();
    expect(screen.getByText('Oponente')).toBeInTheDocument();
  });
});

describe('ClockRow — display formatting', () => {
  it('CR.2 — totalSeconds >= 10: "M:SS" with no fractional', () => {
    render(<ClockRow label="P" timeMs={15_500} isActive={false} />);
    // 15.5s → "0:15" (floor seconds, no tenths)
    expect(screen.getByText('0:15')).toBeInTheDocument();
  });

  it('CR.3 — totalSeconds < 10: "M:SS.t" with tenths', () => {
    render(<ClockRow label="P" timeMs={9_300} isActive={false} />);
    // 9.3s → "0:09.3"
    expect(screen.getByText('0:09.3')).toBeInTheDocument();
  });

  it('CR.4 — timeMs=0 clamps to "0:00.0"', () => {
    render(<ClockRow label="P" timeMs={0} isActive={false} />);
    expect(screen.getByText('0:00.0')).toBeInTheDocument();
  });

  it('CR.5 — negative timeMs clamps to 0 (Math.max guard)', () => {
    render(<ClockRow label="P" timeMs={-1000} isActive={false} />);
    expect(screen.getByText('0:00.0')).toBeInTheDocument();
  });
});

describe('ClockRow — color states', () => {
  it('CR.6 — timeMs > 10000: text-text-primary', () => {
    render(<ClockRow label="P" timeMs={30_000} isActive={false} />);
    const display = screen.getByText('0:30');
    expect(display.className).toContain('text-text-primary');
  });

  it('CR.7 — 5000 < timeMs < 10000: text-warning', () => {
    render(<ClockRow label="P" timeMs={7_000} isActive={false} />);
    const display = screen.getByText('0:07.0');
    expect(display.className).toContain('text-warning');
  });

  it('CR.8 — timeMs <= 5000: text-danger', () => {
    render(<ClockRow label="P" timeMs={4_000} isActive={false} />);
    const display = screen.getByText('0:04.0');
    expect(display.className).toContain('text-danger');
  });
});

describe('ClockRow — active border state', () => {
  it('CR.9 — isActive=true: border-accent (no opacity-50)', () => {
    const { container } = render(<ClockRow label="P" timeMs={60_000} isActive />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('border-accent');
    expect(wrapper.className).not.toContain('opacity-50');
  });

  it('CR.10 — isActive=false: border-border-default + opacity-50', () => {
    const { container } = render(<ClockRow label="P" timeMs={60_000} isActive={false} />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('border-border-default');
    expect(wrapper.className).toContain('opacity-50');
  });
});
