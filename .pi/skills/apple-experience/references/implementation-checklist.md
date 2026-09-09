# Implementation Checklist

Complete checklist — moved from SKILL.md Section 8.

## Pre-Ship Checklist

- [ ] All motion uses spring physics (no ease-in-out, no linear except spinners)
- [ ] Imports use "motion/react" — NOT "framer-motion"
- [ ] `$MotionConfig$` `reducedMotion="user"` at app root (layout.tsx or provider)
- [ ] Interactive elements have whileTap={{ scale: 0.97 }} press feedback
- [ ] Hover exit is slower than hover enter (asymmetric timing)
- [ ] Typography hierarchy uses weight/size, not color
- [ ] ONE accent color marks interactivity
- [ ] Section padding is minimum py-16
- [ ] Shadows are layered (2-3 levels)
- [ ] Dark mode uses elevated surfaces
- [ ] prefers-reduced-motion respected (per-component + site-wide)
- [ ] prefers-reduced-transparency graduated fallback
- [ ] Liquid Glass text contrast verified at 4.5:1
- [ ] Modals/sheets use background-scale pattern
- [ ] Loading states appear immediately
- [ ] Content never jumps (skeleton placeholders)
- [ ] Primary action is visually dominant
- [ ] Max 5-7 competing elements per viewport
- [ ] Elements enter FROM somewhere, exit TO somewhere
- [ ] Animations are interruptible