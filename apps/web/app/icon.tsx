import { ImageResponse } from 'next/og';
import { BRAND_ACCENT, BRAND_DARK } from './_constants/branding';

export const size = { width: 32, height: 32 };
export const contentType = 'image/png';

export default function Icon() {
  return new ImageResponse(
    // `next/og` runs on the Edge runtime via Satori, which renders a small
    // subset of CSS — only the `style` prop is supported. Tailwind classes
    // and CSS custom properties (var(--accent)) do NOT resolve in this
    // pipeline, so all visual properties live here as inline literals.
    // react-doctor-disable-next-line react-doctor/no-inline-exhaustive-style
    <div
      style={{
        fontSize: 24,
        background: BRAND_DARK,
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: BRAND_ACCENT,
        borderRadius: '6px',
        fontWeight: 700,
      }}
    >
      C
    </div>,
    { ...size },
  );
}
