# Apple Experience — Anti-Patterns

| Anti-pattern | Rule |
|---|---|
| **Gratuitous animation** | No value? Remove it. Parallax, floating particles, auto-loops = GPU burn. |
| **Jarring transitions** | Never jump. Skeleton placeholders for exact space before content loads. |
| **Cognitive overload** | > 5-7 competing elements = design failure. |
| **Generic components** | Context-specific padding, weight, emphasis. |
| **`linear` transitions** | Springs for every interactive state. |
| **`prefers-reduced-motion` ignored** | Every spring MUST have opacity-only fallback. |
| **`isValidProp` missing (Motion 13)** | Custom props leak to DOM → React warnings, visual bugs. |