---
description: Frontend conventions for Next.js 16 App Router with React 19
paths:
  - "apps/web/**"
---

# Frontend Conventions

- Server Components por defecto. `'use client'` solo cuando necesario.
- Verificar resultado vs evento on-chain. Exact approval USDC (no unlimited).
- `BigInt` -> `string` en JSON serialization.
- Dominio-first: `duels/`, `games/`, `wallet/`, `lobby/`, `auth/` — cada uno autocontenido.
- App Router (`app/`) = route groups minimos que importan de los dominios.
- Accesibilidad obligatoria: HTML semantico, ARIA roles, focus management.
- `min-h-[100dvh]` en vez de `h-screen` (fix iOS Safari viewport bug).
- React Compiler activo (`babel-plugin-react-compiler`). NO usar `useMemo`/`useCallback` manualmente — el compiler optimiza automaticamente. Evitar patrones que rompan las Rules of React (mutacion de estado, efectos en render).
- Icons: `@phosphor-icons/react` (Light). No Lucide, no FontAwesome.
- shadcn/ui customizado — nunca en estado default generico.
- Tailwind CSS v4 pinned (`4.0.7`, NO `^`). NO actualizar sin validar breaking changes en tokens y `@theme` inline.
- Redirect URLs validadas contra allow-list. NEVER redirect a URLs externas sin validar.
- Cero hex literals en componentes. Todo color via token: `bg-background-subtle`, no `bg-[#131316]`. Si falta un token, crearlo en `globals.css` primero.
