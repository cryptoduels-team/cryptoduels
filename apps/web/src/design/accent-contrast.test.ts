/**
 * Accent foreground contrast — WCAG 2.2 AA (1.4.3)
 *
 * White text on the emerald accent (#ffffff on #10b981) measured 2.54:1 —
 * below the 4.5:1 AA floor for normal text. The fix is the token itself
 * (docs/product/CONVENTIONS.md §visual: fix in tokens, never a local value):
 * a dark emerald ink (#062b20) holds 6.02:1 on the accent and keeps the hue
 * identity.
 *
 * RED — fails until --accent-foreground in apps/web/app/tokens/base.css is
 * migrated from #ffffff to the AA ink.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function relativeLuminance(hex: string): number {
  const c = hex.replace('#', '');
  const channels = [c.slice(0, 2), c.slice(2, 4), c.slice(4, 6)].map((x) => parseInt(x, 16) / 255);
  const [r, g, b] = channels.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(fg: string, bg: string): number {
  const [l1, l2] = [relativeLuminance(fg), relativeLuminance(bg)].sort((a, b) => b - a);
  return (l1! + 0.05) / (l2! + 0.05);
}

function getToken(css: string, name: string): string {
  const re = new RegExp(`--${name}\\s*:\\s*(#[0-9a-fA-F]{6})`);
  const match = re.exec(css);
  return match?.[1] ?? '';
}

describe('Accent foreground contrast (WCAG 2.2 AA)', () => {
  const cssPath = resolve(__dirname, '../../app/tokens/base.css');
  const css = readFileSync(cssPath, 'utf-8');

  it('AF.1 — --accent-foreground on --accent holds ≥4.5:1', () => {
    const fg = getToken(css, 'accent-foreground');
    const bg = getToken(css, 'accent');
    expect(fg).not.toBe('');
    expect(bg).not.toBe('');
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('AF.2 — --accent-foreground-muted (alpha) is not pure white', () => {
    // White ink at any alpha on emerald fails AA; the muted variant must
    // follow the ink token, not rgba(255,...).
    const muted = /--accent-foreground-muted:\s*([^;]+);/.exec(css)?.[1] ?? '';
    expect(muted).not.toContain('255, 255, 255');
  });
});
