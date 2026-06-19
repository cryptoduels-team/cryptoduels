# Animation Robustness & Accessibility — Code Patterns

> Referenced from SKILL.md §Animation Robustness Checklist and §Accessibility Checklist.
> Load only when implementing game animation or accessibility features.

## Error Boundary Pattern

Wrap every `Animation` component in an `ErrorBoundary`. If animation throws (Framer Motion internal error, undefined prop, missing seed data), the player MUST still see their result.

**Required pattern in DuelContent:**
```tsx
<ErrorBoundary fallback={<TextOnlyResult result={result} />}>
  <GameAnimation result={result} onComplete={handleComplete} />
</ErrorBoundary>
```

**`TextOnlyResult`** renders: game icon + "Resultado: [Ganador] gano [amount] USDC". No animation, no 3D, no Framer Motion. Pure HTML+CSS. Always works.

**Anti-pattern:** Letting the animation crash bubble to the route-level error boundary — this loses the entire duel context and forces a full page reload.

## `onError` Prop Pattern

Every `Animation` component MUST accept an `onError` callback prop for non-throwing render failures (e.g., canvas errors, WebGL context lost):

```tsx
interface GameAnimationProps {
  result: GameResult;
  onComplete: () => void;
  onError?: (error: Error) => void; // Fallback to text-only result
}

export function CoinFlipAnimation({ result, onComplete, onError }: GameAnimationProps) {
  const handleAnimationError = (err: unknown) => {
    onError?.(err instanceof Error ? err : new Error(String(err)));
  };
  // ...
}
```

The parent calls `onError` to switch to `TextOnlyResult` showing: `"Resultado: [Winner] gano [amount] USDC"`.

## Page Visibility API Pattern

Background tabs break `requestAnimationFrame` and CSS animation timing. ALL game animations MUST handle `visibilitychange`:

```tsx
useEffect(() => {
  const handleVisibility = () => {
    if (document.hidden) {
      // Pause: cancel RAF, pause Framer Motion timeline
      // Store elapsed time for resume
    } else {
      // Resume: restart from elapsed time
      // OR skip to final state if animation was near completion (>80%)
    }
  };
  document.addEventListener("visibilitychange", handleVisibility);
  return () => document.removeEventListener("visibilitychange", handleVisibility);
}, []);
```

**Rules:**
- Check `document.hidden` before starting any animation sequence
- If page was hidden during VRF wait, skip suspense animation entirely — go straight to result
- If animation was >80% complete when hidden, skip to final state on resume
- NEVER rely on `setTimeout`/`setInterval` for animation timing in game results — they throttle in background tabs

## Mobile Scroll Prevention Pattern

```tsx
<div
  data-game-animation
  style={{ overscrollBehavior: "contain", touchAction: "none" }}
>
  {/* Animation content */}
</div>
```

- `overscroll-behavior: contain` — prevents pull-to-refresh and parent scroll during swipe animations
- `touchAction: none` — prevents browser default touch handling during active animation phase
- Remove `touchAction: none` after animation completes (re-enable scroll for result/CTA area)

## Screen Reader Result Announcement Pattern

Add an `aria-live="assertive"` region that is present in the DOM before the result arrives (not conditionally rendered):

```tsx
{/* Always in DOM, content updates trigger announcement */}
<div aria-live="assertive" className="sr-only" role="status">
  {result && (
    isWinner
      ? `${gameName}: ${resultDisplay}. Ganaste ${prizeAmount} USDC`
      : `${gameName}: ${resultDisplay}. Perdiste`
  )}
</div>
```

**Examples of announced text (Spanish, RAE):**
- "Cara o cruz: Cara. Ganaste 9.60 USDC"
- "Dados: Sacaste 5, rival saco 3. Ganaste 19.30 USDC"
- "Mayor o menor: Tu numero 72, rival 45. Ganaste 4.80 USDC"
- "Cara o cruz: Cruz. Perdiste"

**Rules:**
- Use `aria-live="assertive"` (not `polite`) — game results are time-critical information
- Include game name, specific result values, and outcome with amount
- Text in Spanish (UI language), matching exact game names from the registry
- The `sr-only` class hides visually but remains accessible to screen readers

## Color-Blind Safe Winner/Loser Pattern

Triple redundancy: **icon + text + color**.

```tsx
{/* Winner feedback */}
<div className="flex items-center gap-2 text-status-success">
  <Check weight="bold" aria-hidden="true" />  {/* Phosphor checkmark icon */}
  <span className="font-semibold">Ganaste</span>
  <span>{prizeAmount} USDC</span>
</div>

{/* Loser feedback */}
<div className="flex items-center gap-2 text-status-error">
  <X weight="bold" aria-hidden="true" />  {/* Phosphor X icon */}
  <span className="font-semibold">Perdiste</span>
</div>
```

**Rules:**
- Checkmark icon (`Check` from Phosphor) + "Ganaste" text for winners
- X icon (`X` from Phosphor) + "Perdiste" text for losers
- Color is SUPPLEMENTARY — green/red enhances but is never the sole indicator
- Icons use `aria-hidden="true"` (the adjacent text conveys meaning)
- Minimum contrast ratio 4.5:1 for text against background in both win/loss states

## `prefers-reduced-motion` Pattern

```tsx
// Check CryptoDuels explicit opt-out (NOT prefers-reduced-motion directly — see SKILL.md §6 rule 2)
const skipAnimation = document.documentElement.dataset.reduceMotion === "true";

if (skipAnimation) {
  // Skip all Framer Motion / CSS animation
  // Show result immediately with a gentle opacity fade-in (200ms max)
  // Call onComplete() immediately
}
```

**Rules:**
- Check `document.documentElement.dataset.reduceMotion === 'true'`, NOT `prefers-reduced-motion` directly (Windows system setting fires false positives)
- Result appears with at most a 200ms opacity fade-in — no spinning, no 3D, no suspense
- `onComplete()` fires immediately — no artificial delay
- All game information (who won, amounts) is fully visible without animation

## Focus Management Pattern

```tsx
const ctaRef = useRef<HTMLButtonElement>(null);

const handleAnimationComplete = () => {
  ctaRef.current?.focus();
};

<button ref={ctaRef} onClick={handlePlayAgain}>
  Jugar de nuevo
</button>
```

**Focus target priority:**
1. "Jugar de nuevo" button (if same game type)
2. "Volver al lobby" button (if no rematch available)
3. Result container (as fallback, with `tabIndex={-1}`)

**Rules:**
- Focus MUST move after result is fully rendered (not during animation)
- The focused element MUST be visible in the viewport (scroll if needed)
- Include a visible focus ring (outline) — never `outline: none` on CTAs
