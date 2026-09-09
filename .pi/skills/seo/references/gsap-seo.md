# GSAP ScrollTrigger and SEO

## Content visibility for crawlers

Problem: GSAP animations start elements at opacity:0 or translateY(100px). Googlebot may not scroll.

Solution: SSR renders full content visible. GSAP animates AFTER hydration.

```tsx
'use client';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
gsap.registerPlugin(ScrollTrigger);

export function HeroSection() {
  const container = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    gsap.from('.hero-text', { opacity: 0, y: 50, duration: 1, scrollTrigger: { trigger: '.hero-text', start: 'top 80%' } });
  }, { scope: container });
  return <div ref={container}><h1 className="hero-text">Duelos P2P en Ronin</h1></div>;
}
```

For matchMedia setup, context cleanup, SSR safety: see gsap-core and gsap-scrolltrigger skills.
