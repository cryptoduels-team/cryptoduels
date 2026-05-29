# Smooth Scroll: Lenis vs ScrollSmoother

Both integrate with GSAP ScrollTrigger but have different tradeoffs.

## Comparison

| | Lenis | ScrollSmoother |
|---|---|---|
| Package | `lenis` + `lenis/react` | `gsap/ScrollSmoother` |
| Size | ~3 kB | Bundled with GSAP |
| Wrapper divs | Not required | Requires `#smooth-wrapper` + `#smooth-content` |
| App Router compat | Yes — React component | Yes — `'use client'` wrapper |
| ScrollTrigger proxy | Handled via RAF tick | Built-in, automatic |
| Maintenance | Active (Darkroom Engineering) | Active (Webflow/GreenSock) |
| Free | Yes | Yes (post-Webflow) |

**2026 recommendation:** Lenis is the community-default for Next.js App Router. No wrapper div structure needed, easier to colocate with React component tree. ScrollSmoother remains valid — use it when you prefer all-GSAP tooling.

> **Deprecated:** `@studio-freight/react-lenis` and `@studio-freight/hamo` — use `lenis` and `lenis/react` instead. Replace `smoothTouch` with `syncTouch: true` (renamed in Lenis 1.x).

## Lenis + ScrollTrigger Setup (Next.js App Router)

```bash
pnpm add lenis
```

```tsx
// components/smooth-scroll-provider.tsx
'use client';
import { useEffect } from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

export function SmoothScrollProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const lenis = new Lenis({
      duration: 1.2,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      syncTouch: true, // replaces deprecated smoothTouch
    });

    // Sync Lenis scroll position with ScrollTrigger
    lenis.on('scroll', ScrollTrigger.update);

    // Drive Lenis inside GSAP's RAF loop for frame-perfect sync
    // CRITICAL: avoids 1–2 frame desync when running separate RAF loops
    gsap.ticker.add((time) => {
      lenis.raf(time * 1000); // GSAP ticker uses seconds, Lenis expects ms
    });

    gsap.ticker.lagSmoothing(0);

    return () => {
      lenis.destroy();
    };
  }, []);

  return <>{children}</>;
}
```

> **Why `gsap.ticker` instead of `requestAnimationFrame`?** Lenis and ScrollTrigger run on separate RAF loops by default — Lenis updates `window.scrollY` on its tick, but ScrollTrigger reads it on the *next* tick, causing a 1–2 frame lag visible as jitter. Driving both through `gsap.ticker` guarantees they read/write scroll in the same frame.

```tsx
// app/landing/layout.tsx
import { SmoothScrollProvider } from '@/components/smooth-scroll-provider';

export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return <SmoothScrollProvider>{children}</SmoothScrollProvider>;
}
```

Key difference from ScrollSmoother: **no wrapper divs needed** — components stay in normal React tree. ScrollTrigger's `start`/`end` calculations work as usual because Lenis feeds scroll events directly into `ScrollTrigger.update`.

## When to Keep ScrollSmoother

- Already integrated and working — no need to migrate
- Need `data-speed` / `data-lag` HTML attributes for per-element parallax speed
- Prefer single dependency (all-GSAP tooling)

ScrollSmoother is free post-Webflow. `normalizeScroll: true` in ScrollSmoother is equivalent to Lenis's scroll normalization.
