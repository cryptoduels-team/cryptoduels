# Animation Advanced — Implementation Details

## Page Visibility / Background Tab Handling

Full implementation pattern for pausing/resuming animations when the browser tab is hidden:

```tsx
useEffect(() => {
  const handleVisibility = () => {
    if (document.hidden) {
      // Pause: stop suspense timers, freeze animation state
      controls.stop();
    } else {
      // Resume: restart from current state, don't replay from beginning
      controls.start(currentPhase);
    }
  };
  document.addEventListener('visibilitychange', handleVisibility);
  return () => document.removeEventListener('visibilitychange', handleVisibility);
}, [controls, currentPhase]);
```

**Why it matters:** When the tab goes to background, `requestAnimationFrame` stops but `setTimeout`/`setInterval` may still fire at reduced rate. This causes animation desync — the suspense timer completes but the visual animation hasn't progressed. The player returns to see the result but missed the reveal.

**Anti-pattern:** Ignoring `visibilitychange` and assuming the animation always runs in the foreground.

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
