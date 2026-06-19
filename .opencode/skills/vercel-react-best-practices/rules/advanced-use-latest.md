---
title: useEffectEvent for Stable Callback Refs
impact: MEDIUM
impactDescription: prevents effect re-runs, eliminates stale closures (stable in React 19.2)
tags: advanced, hooks, useEffectEvent, refs, optimization, react-19.2
---

## useEffectEvent for Stable Callback Refs

Access latest values in callbacks without adding them to dependency arrays. Prevents effect re-runs while avoiding stale closures. Stable since React 19.2 (October 2025) — replaces manual `useLatest`/`useRef` patterns.

**Incorrect (effect re-runs on every callback change):**

```tsx
function SearchInput({ onSearch }: { onSearch: (q: string) => void }) {
  const [query, setQuery] = useState('')

  useEffect(() => {
    const timeout = setTimeout(() => onSearch(query), 300)
    return () => clearTimeout(timeout)
  }, [query, onSearch])
}
```

**Correct (using React's useEffectEvent):**

```tsx
import { useEffectEvent } from 'react'

function SearchInput({ onSearch }: { onSearch: (q: string) => void }) {
  const [query, setQuery] = useState('')
  const onSearchEvent = useEffectEvent(onSearch)

  useEffect(() => {
    const timeout = setTimeout(() => onSearchEvent(query), 300)
    return () => clearTimeout(timeout)
  }, [query])
}
```

**Rules:**
- Only use for "event-like" logic inside effects — non-reactive code that reads latest values
- Do NOT pass useEffectEvent as props — breaks guarantees and ESLint restrictions
- Do NOT use to avoid dependencies that SHOULD re-trigger the effect
- The React Compiler automatically excludes useEffectEvent functions from dependency arrays
- Define Effect Events in the same component/hook as the effect that uses them
