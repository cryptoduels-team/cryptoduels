import { ImageResponse } from 'next/og';
import { BRAND_DARK, BRAND_FG_MUTED, BRAND_WHITE } from './_constants/branding';

export const alt = 'CryptoDuels — Duelos P2P en Ronin';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default async function Image() {
  return new ImageResponse(
    <div
      style={{
        fontSize: 64,
        background: BRAND_DARK,
        color: BRAND_WHITE,
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
      }}
    >
      <div style={{ fontSize: 72, fontWeight: 700 }}>CryptoDuels</div>
      <div style={{ fontSize: 32, color: BRAND_FG_MUTED }}>Duelos P2P en Ronin</div>
    </div>,
    { ...size },
  );
}
