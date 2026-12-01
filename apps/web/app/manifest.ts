import type { MetadataRoute } from 'next';
import { BRAND_DARK } from './_constants/branding';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'CryptoDuels — Duelos P2P en Ronin',
    short_name: 'CryptoDuels',
    description: 'Duelos 1v1 P2P con USDC en Ronin. Resultados verificados on-chain por VRF.',
    // The product's home screen is /lobby (the deleted static manifest pinned it).
    start_url: '/lobby',
    display: 'standalone',
    background_color: BRAND_DARK,
    theme_color: BRAND_DARK,
    icons: [],
  };
}
