/**
 * USDCAmount tests — formatted USDC amount with optional sign + size + variant.
 * Covers:
 *   - amount + USDC label rendered
 *   - 3 sizes (sm/md/lg) wire correct typography classes
 *   - 3 variants (neutral/positive/negative) wire correct color classes
 *   - showSign + variant combinations (the prefix logic):
 *       - showSign=false → no prefix even if variant=positive
 *       - showSign=true + neutral → no prefix
 *       - showSign=true + positive → "+"
 *       - showSign=true + negative → "-"
 *   - className passthrough on outer wrapper
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { USDCAmount } from '@/shared/ui/USDCAmount';

describe('USDCAmount — render contract', () => {
  it('UA.1 — renders the amount text and USDC label', () => {
    render(<USDCAmount amount="100.00" />);
    expect(screen.getByText('100.00')).toBeInTheDocument();
    expect(screen.getByText('USDC')).toBeInTheDocument();
  });

  it.each([
    ['sm', 'text-[12px]'],
    ['md', 'text-[13px]'],
    ['lg', 'text-[22px]'],
  ])('UA.2 — size=%s applies %s typography class to the amount span', (size, expectedClass) => {
    render(<USDCAmount amount="100.00" size={size as 'sm'} />);
    expect(screen.getByText('100.00')).toHaveClass(expectedClass);
  });

  it.each([
    ['neutral', 'text-foreground'],
    ['positive', 'text-accent'],
    ['negative', 'text-danger'],
  ])('UA.3 — variant=%s applies %s color class', (variant, expectedClass) => {
    render(<USDCAmount amount="100.00" variant={variant as 'positive'} />);
    expect(screen.getByText('100.00')).toHaveClass(expectedClass);
  });
});

describe('USDCAmount — sign prefix logic', () => {
  it('UA.4 — showSign=false (default): no prefix even if variant=positive', () => {
    render(<USDCAmount amount="100.00" variant="positive" />);
    // The displayed value should be exactly "100.00" — no "+".
    expect(screen.getByText('100.00')).toBeInTheDocument();
    expect(screen.queryByText('+100.00')).not.toBeInTheDocument();
  });

  it('UA.5 — showSign=true + variant=neutral: NO prefix', () => {
    render(<USDCAmount amount="100.00" showSign variant="neutral" />);
    expect(screen.getByText('100.00')).toBeInTheDocument();
    expect(screen.queryByText('+100.00')).not.toBeInTheDocument();
    expect(screen.queryByText('-100.00')).not.toBeInTheDocument();
  });

  it('UA.6 — showSign=true + variant=positive: "+" prefix', () => {
    render(<USDCAmount amount="100.00" showSign variant="positive" />);
    expect(screen.getByText('+100.00')).toBeInTheDocument();
  });

  it('UA.7 — showSign=true + variant=negative: "-" prefix', () => {
    render(<USDCAmount amount="100.00" showSign variant="negative" />);
    expect(screen.getByText('-100.00')).toBeInTheDocument();
  });
});

describe('USDCAmount — className passthrough', () => {
  it('UA.8 — className prop is merged onto the outer wrapper span', () => {
    const { container } = render(<USDCAmount amount="100.00" className="extra-x" />);
    // Outer wrapper is the first child of the render container.
    const wrapper = container.firstChild as HTMLElement;
    expect(wrapper).toHaveClass('extra-x');
    expect(wrapper).toHaveClass('font-mono');
  });
});

describe('USDCAmount — tickerVariant', () => {
  it('UA.9 — tickerVariant="inline" (default): ticker uses text-text-muted', () => {
    render(<USDCAmount amount="100.00" />);
    expect(screen.getByText('USDC')).toHaveClass('text-text-muted');
  });

  it('UA.10 — tickerVariant="brand": ticker uses text-usdc', () => {
    render(<USDCAmount amount="100.00" tickerVariant="brand" />);
    expect(screen.getByText('USDC')).toHaveClass('text-usdc');
  });

  it('UA.11 — tickerVariant does not affect the amount variant', () => {
    render(<USDCAmount amount="100.00" variant="positive" tickerVariant="brand" />);
    expect(screen.getByText('100.00')).toHaveClass('text-accent');
    expect(screen.getByText('USDC')).toHaveClass('text-usdc');
  });
});
