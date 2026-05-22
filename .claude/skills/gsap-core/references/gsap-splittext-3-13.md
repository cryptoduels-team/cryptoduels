# SplitText 3.13 — Complete Rewrite Reference

Released: April 29, 2025. SplitText was rewritten from scratch. 50% smaller file.
Source: https://gsap.com/blog/3-13/ | https://webflow.com/blog/gsap-splittext-rewrite

## New Features

| Feature | Description |
|---|---|
| **Accessibility** | `aria-label` added to split parent; `aria-hidden` on generated chars/words/lines |
| **`autoSplit: true`** | `ResizeObserver` + `document.fonts` listener auto-reverts and re-splits on resize (debounced 200ms) or font load |
| **`onSplit()` callback** | Runs after each split (initial or auto-resplit) — re-apply GSAP tweens here |
| **`deepSlice`** | Properly handles inline elements (`<span>`, `<strong>`, `<a>`) split across lines |
| **Masking** | Built-in mask/clip reveal support — no manual CSS wrapper needed |
| **`propIndex`** | Sets incremental CSS variables on each generated element: `propIndex: "--word"` → `--word: 1`, `--word: 2`, … |
| **`smartWrap`** | Prevents orphaned single characters on a new line when splitting chars only |
| **`wordDelimiter`** | Custom delimiter, including RegExp |
| **`prepareText()`** | Hook to normalize text before splitting (emoji, special chars) |
| **`onRevert()` callback** | Fires when `.revert()` is called |
| **Standalone mode** | SplitText can run without GSAP core (layout/CSS use case) |
| **Improved emoji/foreign char** | Better Unicode support |

## Breaking Changes

| Change | Migration |
|---|---|
| `position: "absolute"` removed | Remove explicit `position: "absolute"` from your SplitText config. Elements are now `position: relative` by default. |
| Class-name counter resets per element | If you used `wordsClass: "word++"` on multi-target calls, class numbers now restart at 1 for each element. Update any CSS selectors that relied on global increments. |
| `lineThreshold` removed | Delete from config — new algorithm handles line detection automatically |
| Function-based `specialChars` removed | Use array form only: `specialChars: [":", "—"]` |

## Usage with GSAP timelines (recommended pattern)

```javascript
import { SplitText } from "gsap/SplitText";
gsap.registerPlugin(SplitText);

const split = new SplitText(".hero-title", {
  type: "words,chars",
  autoSplit: true,
  onSplit(self) {
    // Re-create timeline after each re-split (font load, resize)
    tl.kill();
    tl = gsap.timeline();
    tl.from(self.chars, { autoAlpha: 0, y: 20, stagger: 0.03, duration: 0.6 });
  },
});
```

## Notes for CryptoDuels landing page

- Use `autoSplit: true` on hero headings — the landing is responsive and fonts load asynchronously.
- The `masking` feature is useful for "sliding in from below" reveal effects without extra wrapper divs.
- If using `propIndex` with Tailwind v4 CSS variables, name the variable to avoid collision: `propIndex: "--char-index"`.
