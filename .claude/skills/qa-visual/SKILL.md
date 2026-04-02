---
name: qa-visual
description: Visual QA testing using agent-browser — smoke checks, responsive, a11y, Web3 UI verification
version: 1.0.0
trigger: "cuando hagas QA visual, smoke testing, o verificacion de UI antes de ship"
scope: frontend
auto_invoke:
  - "verificar UI antes de ship"
  - "smoke test de paginas"
  - "QA visual del frontend"
allowed-tools: Bash, Read, Glob, Grep, Agent, TodoWrite
metadata:
  filePattern: null
  bashPattern:
    - "agent-browser"
    - "qa-visual"
  priority: 70
cross-references:
  - enterprise-review
  - ship
  - agent-browser
  - agent-browser-verify
---

> Verificado: 2026-04-02. Playwright 1.58: visual regression testing estable en Browser Mode, Timeline/Speedboard tab. agent-browser sigue como herramienta preferida para QA visual en CryptoDuels (CLAUDE.md).

# QA Visual

Visual QA testing skill using `agent-browser` CLI for automated browser-based verification.

## Tiers

| Tier | Scope | Duration | Trigger |
|------|-------|----------|---------|
| Quick | Smoke: page loads, console clean, key UI visible | 1-2 min | `/qa-visual quick` or auto after dev server |
| Standard | Quick + responsive + a11y + interactions | 5-10 min | `/qa-visual` (default) |
| Exhaustive | All pages + edge states + error states + full a11y | 15-20 min | `/qa-visual exhaustive` |

## Prerequisites

- Dev server running (do NOT auto-start — verify with user)
- `agent-browser` CLI available
- For Web3 checks: app must have mock/demo mode (wallet extensions cannot be automated)

## Phase 1: Initialize

1. Confirm dev server URL with user (default: `http://localhost:3000`)
2. `agent-browser open {url}`
3. Verify page loads without crash

## Phase 2: Orient

1. Take initial snapshot
2. Check browser console for errors/warnings
3. Identify all navigable links/routes
4. Detect framework (Next.js version, React)
5. Note: record baseline state for comparison

## Phase 3: Explore (per page)

For each discovered page:

### Visual Check

- Layout renders correctly (no overflow, no hidden content)
- Typography hierarchy clear (headings, body, mono for code/IDs)
- Dark mode renders correctly (if applicable)
- No broken images or missing assets

### Interactive Check

- Buttons/links respond to clicks
- Forms accept input, show validation
- Modals/sheets open and close
- Navigation works between pages

### Console Check

- No uncaught errors
- No React hydration mismatches
- No 404 resource loads
- Warnings categorized (critical vs informational)

### Responsive Check (Standard+)

- Mobile (375px): layout stacks, nav collapses
- Tablet (768px): appropriate breakpoints
- Desktop (1280px): full layout
- Check `min-h-[100dvh]` usage (not `h-screen`)

### A11y Check (Standard+)

- Semantic HTML (headings, nav, main, footer)
- ARIA roles on interactive elements
- Focus management (tab order, focus rings)
- Color contrast (text readable in both themes)
- Skip links present

## Phase 4: Web3 Checks (CryptoDuels-specific)

These checks are visual only — cannot interact with actual wallet extensions:

| Check | What to verify |
|-------|---------------|
| Wallet button | "Conectar Wallet" button visible and styled |
| USDC formatting | Amounts show proper decimal precision (6 decimals) |
| Tier display | Duel tiers render with correct entry fee labels |
| Animations | Framer Motion animations trigger (not stuck) |
| Icons | Phosphor icons render (not Lucide, not FontAwesome) |
| Toasts | Sileo toast system present (not Sonner, not react-hot-toast) |
| Viewport | `min-h-[100dvh]` used (not `h-screen`) |
| Language | UI text in Spanish, code identifiers in English |
| Terminology | "Duel/Challenge/Entry Fee/Prize Pool" — NEVER "bet/gamble/wager/casino" |

## Phase 5: Health Score

Calculate weighted score:

| Category | Weight | Scoring |
|----------|--------|---------|
| Console Errors | 15% | 100 = clean, -20 per error, -5 per warning |
| Broken Links | 10% | 100 = all work, -25 per broken |
| Visual Integrity | 10% | 100 = pixel-perfect, -10 per layout issue |
| Functionality | 20% | 100 = all interactions work, -15 per failure |
| UX Flow | 15% | 100 = intuitive nav, -10 per confusing path |
| Performance | 10% | 100 = instant, -5 per slow load (>2s) |
| Content | 5% | 100 = no typos/wrong text, -10 per issue |
| Accessibility | 15% | 100 = full a11y, -10 per violation |

### Score Interpretation

| Score | Status | Action |
|-------|--------|--------|
| 90-100 | EXCELLENT | Ship-ready |
| 75-89 | GOOD | Minor fixes recommended |
| 50-74 | NEEDS WORK | Fix before shipping |
| <50 | BLOCKED | Critical issues must be resolved |

## Phase 6: Fix Loop (Standard + Exhaustive only)

For each issue found:

1. **Locate** — Identify the source file and line
2. **Classify** — Use Fix-First table from `enterprise-review`:
   - AUTO-FIX: apply silently
   - ASK: report to user
3. **Fix** — Apply the fix
4. **Verify** — Wait for HMR, re-check in browser
5. **Loop** — Next issue until all AUTO-FIX items resolved

## Phase 7: Report

### Quick Tier Report

```
QA Visual: Quick Smoke — {URL}
Score: {N}/100 ({STATUS})
Console: {N errors, N warnings}
Pages checked: {list}
Issues: {count} ({count} auto-fixed)
```

### Standard/Exhaustive Report

```
+====================================================================+
|                      QA VISUAL REPORT                               |
+====================================================================+
| URL: {url}          | Tier: {tier}        | Date: {date}           |
| Score: {N}/100      | Status: {STATUS}    | Duration: {time}       |
+--------------------------------------------------------------------+
| Category          | Score | Issues                                  |
|-------------------|-------|-----------------------------------------|
| Console           | {N}   | {summary}                               |
| Links             | {N}   | {summary}                               |
| Visual            | {N}   | {summary}                               |
| Functionality     | {N}   | {summary}                               |
| UX                | {N}   | {summary}                               |
| Performance       | {N}   | {summary}                               |
| Content           | {N}   | {summary}                               |
| Accessibility     | {N}   | {summary}                               |
+--------------------------------------------------------------------+
| Web3 Checks       | {PASS/WARN}                                    |
+--------------------------------------------------------------------+
| Auto-fixed: {N}   | Reported: {N}       | Remaining: {N}          |
+====================================================================+
```

## Limitations

- **Cannot interact with wallet extensions** (MetaMask, Ronin Wallet) — visual checks only
- **Cannot test WebSocket connections** — mock data or static state only
- **Requires headed mode** for visual verification (`--headed` flag)
- **Cannot bypass auth walls** unless app has demo/mock mode
- **HMR verification** depends on dev server responsiveness

## Integration

- **enterprise-review**: QA Visual runs AFTER code review, BEFORE ship
- **ship**: Ship pipeline checks QA Visual results if available
- **Fix-First**: Shares the same classification table as enterprise-review
