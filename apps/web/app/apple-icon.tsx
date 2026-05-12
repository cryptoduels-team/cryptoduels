import { ImageResponse } from 'next/og';
import { BRAND_ACCENT, BRAND_DARK } from './_constants/branding';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  return new ImageResponse(
    // Same Edge-runtime restriction as `app/icon.tsx`: Satori only honors the
    // `style` prop; Tailwind classes and CSS custom properties are not
    // available here.
    // react-doctor-disable-next-line react-doctor/no-inline-exhaustive-style
    <div
      style={{
        fontSize: 120,
        background: BRAND_DARK,
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: BRAND_ACCENT,
        borderRadius: '40px',
        fontWeight: 700,
      }}
    >
      C
    </div>,
    { ...size },
  );
}
