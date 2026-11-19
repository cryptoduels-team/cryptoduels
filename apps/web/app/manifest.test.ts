/**
 * app/manifest.ts — the manifest route is the single source for the PWA
 * manifest (the static `public/manifest.json` was deleted as a duplicate).
 *
 * This test pins the install-critical shape so a later edit cannot quietly
 * drop the display mode, the brand colors or the icon declaration.
 */
import { describe, expect, it } from 'vitest';
import { BRAND_DARK } from './_constants/branding';
import manifest from './manifest';

describe('app manifest', () => {
  it('MF.1 — pins the returned manifest shape', () => {
    expect(manifest()).toEqual({
      name: 'CryptoDuels — Duelos P2P en Ronin',
      short_name: 'CryptoDuels',
      description: 'Duelos 1v1 P2P con USDC en Ronin. Resultados verificados on-chain por VRF.',
      start_url: '/',
      display: 'standalone',
      background_color: BRAND_DARK,
      theme_color: BRAND_DARK,
      icons: [],
    });
  });

  it('MF.2 — theme and background stay on the brand dark color and icons is an array', () => {
    const m = manifest();
    expect(m.theme_color).toBe(BRAND_DARK);
    expect(m.background_color).toBe(BRAND_DARK);
    expect(Array.isArray(m.icons)).toBe(true);
  });
});
