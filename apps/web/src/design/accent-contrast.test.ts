/**
 * Accent foreground contrast — WCAG 2.2 AA (1.4.3)
 *
 * White text on the emerald accent (#ffffff on #10b981) measured 2.54:1 —
 * below the 4.5:1 AA floor for normal text. The fix is the token itself
 * (docs/product/CONVENTIONS.md §visual: fix in tokens, never a local value):
 * a dark emerald ink (#062b20) holds 6.02:1 on the accent and keeps the hue
 * identity.
 *
 * RED — AF.1 failed until --accent-foreground in apps/web/app/tokens/base.css
 * was migrated from #ffffff (2.54:1) to the AA ink #062b20 (6.02:1); kept as
 * a decision record now that the migration ships.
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

  it('AF.3 — --accent-foreground on --accent-dark holds ≥3:1 or the ink is not consumed there', () => {
    // Graphic-level floor (1.4.11): ink-on-accent-dark computes 4.06:1 — above
    // the non-text floor, below text AA. Current consumers moved their text
    // pairings to bg-accent (Deposit/Withdraw done states, ResultState active),
    // so the surface is graphic-only today. If a TEXT consumer pairs
    // accent-foreground with bg-accent-dark again, this pin must tighten to
    // 4.5:1 and the pairing must move (see odd/tasks/design-slop-fixes.md L3).
    const ink = getToken(css, 'accent-foreground');
    const dark = getToken(css, 'accent-dark');
    expect(ink).not.toBe('');
    expect(dark).not.toBe('');
    expect(contrastRatio(ink, dark)).toBeGreaterThanOrEqual(3);
  });

  it('AF.4/AF.5 — wallet icon inks hold ≥3:1 (1.4.11) on their own brand surface', () => {
    // Guards the S1 regression class: --accent-foreground was repainted on the
    // wallet brand chips (2.28:1 / 2.68:1 before the dedicated icon inks).
    // Graphic objects need 3:1 (WCAG 1.4.11 non-text contrast).
    const brand = (name: string): string => {
      const re = new RegExp(`--${name}:\\s*([^;]+);`);
      return re.exec(css)?.[1]?.trim() ?? '';
    };
    for (const [iconVar, surfaceVar] of [
      ['wallet-ronin-icon', 'wallet-ronin'],
      ['wallet-waypoint-icon', 'wallet-waypoint'],
      ['wallet-walletconnect-icon', 'wallet-walletconnect'],
    ] as const) {
      const icon = brand(iconVar);
      const surface = brand(surfaceVar);
      expect(icon, iconVar).toMatch(/^#/);
      expect(surface, surfaceVar).toMatch(/^#/);
      expect(contrastRatio(icon, surface), `${iconVar} on ${surfaceVar}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('AF.2 — --accent-foreground-muted (alpha) is not pure white and stays parseable', () => {
    // White ink at any alpha on emerald fails AA; the muted variant must
    // follow the ink token, not rgba(255,...). Deliberately deleted from
    // base.css fails this loudly (no vacuous pass on empty match).
    const muted = /--accent-foreground-muted:\s*([^;]+);/.exec(css)?.[1] ?? '';
    expect(muted).not.toBe('');
    expect(muted).not.toContain('255, 255, 255');
    expect(muted).not.toContain('255 255 255');
    expect(muted).not.toContain('#ffffff');
  });
});
