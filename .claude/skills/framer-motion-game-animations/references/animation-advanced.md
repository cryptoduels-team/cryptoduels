# Animation Advanced — Implementation Details

## Page Visibility / Background Tab Handling

### Background tab behavior (why this matters)

| Mechanism | Background behavior |
|-----------|-------------------|
| `requestAnimationFrame` | **STOPS completely** — zero callbacks fire |
| `setTimeout` / `setInterval` | Throttled to max 1 call per 10s after ~10s hidden |
| WebSocket messages | **Still arrive** — tabs with active WS are exempt from throttling |

**Core desync bug for CryptoDuels**: WS delivers VRF result, state machine advances to `'result'`, but rAF is frozen so the suspense animation hasn't progressed. Player returns to a stuck/glitched screen.

**Use `visibilitychange`, NOT `blur`/`focus`**. `blur` fires on DevTools click, window switch — the page is still visible but animations would pause.

---

### Option A — `usePageInView` (Motion 12.19+, recommended for simple cases)

```tsx
import { usePageInView, useAnimate } from 'motion/react';

function SuspenseLoop({ target }: { target: string }) {
  const { isInView } = usePageInView();
  const [scope, animate] = useAnimate();
  const controlsRef = useRef<any>(null);

  useEffect(() => {
    controlsRef.current = animate(target, { rotateY: [0, 360] }, {
      duration: 0.35, repeat: Infinity, ease: 'linear'
    });
  }, []);

  useEffect(() => {
    if (!isInView) {
      controlsRef.current?.stop();
    } else {
      // Simple resume — re-trigger the loop
      controlsRef.current = animate(target, { rotateY: [0, 360] }, {
        duration: 0.35, repeat: Infinity, ease: 'linear'
      });
    }
  }, [isInView]);

  return <div ref={scope} />;
}
```

Sufficient for: pause loop when hidden, resume when visible. Does NOT handle VRF-while-hidden or progress-jump scenarios.

---

### Option B — Manual `visibilitychange` (required for CryptoDuels VRF flows)

Four rules for correctness:

1. **On hide**: stop suspense controls, stash `wasAnimating` flag
2. **On show**: if progress > 0.8, jump to final state (no replay); otherwise resume
3. **On mount**: never assume visible — middle-click opens in background tab. Check state first
4. **VRF result while hidden**: WS still delivers. Skip animation entirely, set `phase = 'feedback'` directly

```tsx
'use client';

import { useEffect, useRef, useCallback } from 'react';
import { useAnimate } from 'motion/react';
import type { DuelResult } from '@cryptoduels/shared';

export function useVrfVisibility(onResult: (r: DuelResult) => Promise<void>) {
  const [scope, animate] = useAnimate();
  const controlsRef = useRef<any>(null);
  const wasAnimatingRef = useRef(false);
  const progressRef = useRef(0); // 0–1, updated per animation frame
  const vrfQueueRef = useRef<DuelResult | null>(null);

  // Start suspense loop — only if visible
  const startSuspense = useCallback(() => {
    if (document.visibilityState === 'hidden') return; // mount in background
    controlsRef.current = animate(
      '#coin-body',
      { rotateY: [0, 360] },
      { duration: 0.35, repeat: Infinity, ease: 'linear',
        onUpdate: (p) => { progressRef.current = p; } }
    );
  }, [animate]);

  useEffect(() => {
    startSuspense();
    return () => controlsRef.current?.stop?.();
  }, [startSuspense]);

  // Visibility handler
  useEffect(() => {
    const handler = () => {
      if (document.visibilityState === 'hidden') {
        wasAnimatingRef.current = true;
        controlsRef.current?.stop?.();
      } else {
        if (vrfQueueRef.current) {
          // VRF arrived while hidden — skip to feedback
          onResult(vrfQueueRef.current);
          vrfQueueRef.current = null;
        } else if (wasAnimatingRef.current) {
          if (progressRef.current > 0.8) {
            // Nearly done — jump to final without replaying
            animate('#coin-body', { rotateY: 360 }, { duration: 0 });
          } else {
            startSuspense();
          }
          wasAnimatingRef.current = false;
        }
      }
    };
    document.addEventListener('visibilitychange', handler);
    return () => document.removeEventListener('visibilitychange', handler);
  }, [animate, startSuspense, onResult]);

  // Called when WebSocket delivers VRF result
  const handleResult = useCallback((result: DuelResult) => {
    if (document.visibilityState === 'hidden') {
      // Queue it — handler will pick it up on tab return
      vrfQueueRef.current = result;
      return;
    }
    controlsRef.current?.stop?.();
    onResult(result);
  }, [onResult]);

  return { scope, handleResult };
}
```

---

## Color-Blind Safe Feedback

Winner/loser visual feedback MUST NOT rely solely on color. ~8% of males have color vision deficiency.

**Required:** green glow + checkmark icon + "Won" text / red glow + X icon + "Lost" text.

```tsx
import { CheckCircle, XCircle } from '@phosphor-icons/react';
import { cn } from '@/lib/utils';

<div className={cn("flex items-center gap-2", isWin ? "text-emerald-400" : "text-rose-400")}>
  {isWin ? <CheckCircle weight="bold" /> : <XCircle weight="bold" />}
  <span className="font-semibold">{isWin ? 'Won' : 'Lost'}</span>
</div>
```

**Anti-pattern:** Using only `bg-emerald-500/20` vs `bg-rose-500/20` glow with no icon or text label.

---

## Animation Frame Budget

Target: 16ms per frame (60fps) on mid-range devices. For high-refresh displays: 8ms (120fps).

**Budget allocation per frame:**
- CSS 3D transforms (coin flip, dice): ~4ms
- Framer Motion layout calculations: ~2ms
- React reconciliation: ~2ms
- Remaining headroom: ~8ms

**Degradation ladder when budget exceeded (via `PerformanceObserver` or frame drop detection):**
1. Reduce particle effects / glow layers
2. Disable `box-shadow` animations (use `opacity` instead — compositor-only)
3. Fall back to 2D animation (no `preserve-3d`)
4. Last resort: skip animation entirely, show instant result

**Detection snippet:**
```ts
const observer = new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) {
    if (entry.duration > 50) { // Dropped more than 3 frames
      setAnimationQuality('low');
    }
  }
});
observer.observe({ entryTypes: ['longtask'] });
```
