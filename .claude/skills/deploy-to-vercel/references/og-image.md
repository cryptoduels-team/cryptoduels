# OG Image Generation (`@vercel/og`) — CryptoDuels

> Movido desde SKILL.md para mantener el archivo principal ≤500 líneas.

Para generar imágenes dinámicas de Open Graph (social cards, duel previews):

```tsx
// app/api/og/route.tsx  — App Router incluye @vercel/og via next/og, no instalar aparte
import { ImageResponse } from 'next/og';

export const runtime = 'edge'; // Excepción válida: @vercel/og es stateless + Edge-optimized

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const player = searchParams.get('player') ?? 'Player';
  return new ImageResponse(
    <div style={{ display: 'flex', fontSize: 48, background: '#0a0a0a', color: '#fff', padding: 40 }}>
      {player} · CryptoDuels
    </div>,
    { width: 1200, height: 630 }
  );
}
```

- Bundle limit: **500KB** (incluye JSX, fuentes, imágenes).
- Sólo `Noto Sans` incluida por defecto. Fuentes custom vía opción `fonts`.
- Añadir la ruta a `robots.txt` → `Allow: /api/og` para que crawlers de redes sociales accedan.
- Vercel cachea automáticamente las imágenes generadas en CDN (headers correctos inyectados automáticamente).

Cross-ref: skill `seo` (Q2 2026).
