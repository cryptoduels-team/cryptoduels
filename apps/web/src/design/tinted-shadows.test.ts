/**
 * Tinted shadows — Apple design contract (hevd-04)
 *
 * Brand-tinted shadows use the emerald accent hue (~162 oklch) instead of
 * pure black rgba(0,0,0,...). Every shadow token must contain a non-zero
 * chroma channel.
 *
 * RED — these tests describe the DESIRED state. They FAIL until the
 * shadow tokens in apps/web/app/tokens/base.css are migrated from
 * black to brand-tinted oklch.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Tinted shadows', () => {
  function getShadowValue(token: string): string {
    // Read base.css and extract the value for the given --shadow-* token.
    const cssPath = resolve(__dirname, '../../app/tokens/base.css');
    const css = readFileSync(cssPath, 'utf-8');

    // Parse CSS — handle multi-line values (shadows span multiple lines with
    // continuation at end of line).
    const tokenRegex = new RegExp(
      // Match token name and capture everything until the next semicolon,
      // handling multi-line values (shadows span multiple lines).
      `--${token}\\s*:\\s*([\\s\\S]*?)(?=;|--[a-zA-Z]|\\})`,
      'g',
    );
    const match = tokenRegex.exec(css);
    if (!match) {
      return '';
    }
    // Collapse whitespace and extract first line value (before any comment).
    const raw = match[1].replace(/\n/g, ' ').trim();
    return raw.split('//')[0].trim();
  }

  it('TS.1 — --shadow-sm must NOT contain pure black rgba', () => {
    const value = getShadowValue('shadow-sm');
    expect(value).toBeTruthy();
    expect(value).not.toMatch(/rgba\(0,\s*0,\s*0,/);
  });

  it('TS.2 — --shadow-md must NOT contain pure black rgba', () => {
    const value = getShadowValue('shadow-md');
    expect(value).toBeTruthy();
    expect(value).not.toMatch(/rgba\(0,\s*0,\s*0,/);
  });

  it('TS.3 — --shadow-lg must NOT contain pure black rgba', () => {
    const value = getShadowValue('shadow-lg');
    expect(value).toBeTruthy();
    expect(value).not.toMatch(/rgba\(0,\s*0,\s*0,/);
  });

  it('TS.4 — --shadow-hover must NOT contain pure black rgba', () => {
    const value = getShadowValue('shadow-hover');
    expect(value).toBeTruthy();
    expect(value).not.toMatch(/rgba\(0,\s*0,\s*0,/);
  });

  it('TS.5 — shadow rgba values must use emerald-tinted hue (chroma > 0)', () => {
    const shadowSm = getShadowValue('shadow-sm');
    // After migration, shadows should use oklch or hsl with green tint,
    // or rgba with non-zero G channel (emerald = green-dominant).
    // Pure black has R=G=B=0; tinted shadows have G > 0.
    const rgbaMatches = shadowSm.match(/rgba\((\d+),\s*(\d+),\s*(\d+)/g);
    if (rgbaMatches) {
      for (const match of rgbaMatches) {
        const nums = match.match(/\d+/g)?.map(Number);
        if (nums && nums.length >= 3) {
          // NOT all shadows are pure gray/black.
          // Assertion: at least one RGB component is non-zero in G or B.
          expect(
            nums[0] === nums[1] && nums[1] === nums[2],
          ).not.toBe(true, 'shadow must not be pure gray/black');
        }
      }
    }
  });
});