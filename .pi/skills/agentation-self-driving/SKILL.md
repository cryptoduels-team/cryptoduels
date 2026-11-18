---
name: agentation-self-driving
description: Autonomous design critique mode using the Agentation annotation toolbar. Use when the user asks to "critique this page," "add design annotations," "review the UI," "self-driving mode," "auto-annotate," or wants an AI agent to autonomously add design feedback annotations to a web page via the browser. Requires the Agentation toolbar to be installed on the target page and agent-browser skill to be available.
allowed-tools: Bash(agent-browser:*)
scope: root
auto_invoke:
  - "Use when the user asks to \"critique this page,\" \"add design annotations,\" \"review the UI,\" \"self-driving mode,\" \"auto-annotate,\" or wants an AI agent to autonomously add design feedback annotations to a web page via the browser"
---

> Verified 2026-11-16: `agentation@3.1.2` is still the latest on npm (published 2026-09-22). Repo pin is `^3.1.2` in `apps/web/package.json` and the lockfile resolves `3.1.2`; no release or advisory since, no breaking change from 3.0.x. Sources: <https://registry.npmjs.org/agentation>, <https://agentation.com/changelog>, <https://github.com/benjitaylor/agentation/security>.

# Agentation Self-Driving Mode

Autonomously critique a web page by adding design annotations via the Agentation toolbar — in a visible headed browser so the user can watch the agent work in real time, like watching a self-driving car navigate.

Upstream calls this **critique mode**: the agent annotates and stops. "Self-driving mode" is the same loop plus reading the source, fixing each annotation and calling `agentation_resolve`. This skill does the annotating half; the fixing half is the ordinary edit loop. Source: <https://agentation.com/mcp>.

## Preconditions (CryptoDuels)

Checked against the repo, not the upstream demo:

| Requirement | Reality in `apps/web` |
|---|---|
| Dev server | `pnpm --filter web dev`. A production build has `NODE_ENV=production`, so no toolbar. |
| Mount point | `apps/web/app/(interactive)/layout.tsx:58` — `{devOverlaysEnabled && <Agentation endpoint={webEnv.NEXT_PUBLIC_AGENTATION_ENDPOINT} />}` |
| Gate | `devOverlaysEnabled = process.env.NODE_ENV === 'development' && !webEnv.NEXT_PUBLIC_E2E`. The toolbar is **absent** when `NEXT_PUBLIC_E2E=true`, which is how Playwright runs — do not critique under the E2E env. |
| Route coverage | Only the `(interactive)` group. `/privacy`, `not-found` and `~offline` sit on the bare root layout and have **no toolbar by design**, so "toolbar not found" there is correct behaviour, not a broken install. |
| Root layout | Do not move it. `apps/web/src/shared/providers/lazy-motion-boundary.test.ts` asserts `app/layout.tsx` imports no client provider including `agentation`; one client component there puts React's hydration runtime back on five static routes. |
| MCP sync | `endpoint` reads `NEXT_PUBLIC_AGENTATION_ENDPOINT` (`apps/web/src/config/env.ts:85`, `apps/web/.env.example:48`). Unset = annotations stay in the toolbar until Copy/Send. |

## Launch — Always Headed

The browser MUST be visible. Never run headless. The user watches you scan, hover, click, and annotate.

**Preflight**: Verify `agent-browser` is available before anything else:

```bash
command -v agent-browser >/dev/null || { echo "ERROR: agent-browser not found. Install the agent-browser skill first."; exit 1; }
```

**Launch**: Try opening directly first. Only close an existing session if the open command fails with a stale session error — this avoids killing a browser someone else is using:

```bash
# Try to open. If it fails (stale session), close first then retry.
agent-browser --headed open <url> 2>&1 || { agent-browser close 2>/dev/null; agent-browser --headed open <url>; }
```

Then verify the Agentation toolbar is present and expand it. **Everything the toolbar draws lives in a shadow root** (3.1.0+), so the checks go through the `<agentation-toolbar>` host element:

```bash
# 1. Presence: the host custom element is in the light DOM; its contents are not
agent-browser eval "document.querySelector('agentation-toolbar') ? 'toolbar found' : 'NOT FOUND'"
# "NOT FOUND": the (interactive) route is not loaded or the dev gate is off — see Preconditions

# 2. State: the launcher button's label flips when the toolbar is active
agent-browser eval "(() => { const r = document.querySelector('agentation-toolbar')?.shadowRoot; if (!r) return 'no shadow root'; if (r.querySelector('button[aria-label=Exit]')) return 'already expanded'; r.querySelector('button[aria-label^=Start]')?.click(); return 'expanding'; })()"

# 3. Verify: take a snapshot and look for toolbar controls
agent-browser snapshot -i
# If expanded: you'll see "Block page interactions" checkbox, color buttons (Purple, Blue, etc.)
# If collapsed: you'll only see the small launcher button — retry step 2
```

"Block page interactions" must be checked (default: on).

> **eval quoting rule**: prefer unquoted attribute values inside eval strings (`[aria-label^=Start]`, `[class*=toolbarContainer]`) so no nested quoting is needed. Do not use double-bang in eval because bash treats it as history expansion. Do not use backslash-escaped inner quotes either, as they break unpredictably across shells.

## Shadow DOM (3.1.0+) — query through the host

3.1.0 moved the toolbar, popup, markers and hover highlights into a shadow root attached to `<agentation-toolbar>` ("Toolbar styles render inside Shadow DOM", <https://agentation.com/changelog#v3.1.0>). Verified against the published 3.1.2 bundle:

- The real toolbar node carries both `data-feedback-toolbar` and `data-agentation-toolbar`, but it is inside the shadow tree. A light-DOM `[data-feedback-toolbar]` can also be a help tooltip that portals into `document.body` while it is visible — so `document.querySelector(['data-feedback-toolbar'])` is a false negative most of the time and a false positive occasionally. Never use it as the presence check.
- `document.querySelectorAll('[data-annotation-marker]')` returns 0 even with annotations on the page.
- The expanded/collapsed class sits on the inner `[class*=toolbarContainer]` node, not on `[data-feedback-toolbar]`.
- A marker being submitted is rendered with `[data-annotation-pending]` instead of `[data-annotation-marker]`, so a count taken mid-submit reads one short.
- The annotation dialog carries `[data-annotation-popup]`; its comment box still defaults to placeholder "What should change?" and its submit button still reads "Add".

Every read inside the toolbar goes through the host:

```bash
agent-browser eval "document.querySelector('agentation-toolbar').shadowRoot.querySelectorAll('[data-annotation-marker]').length"
```

If a snapshot does not surface the dialog's textbox or `Add` button (snapshot shadow coverage is version dependent — selector-scoped snapshots lost shadow content until 0.39.0, <https://github.com/vercel-labs/agent-browser/releases/tag/v0.39.0>), fall back to: locate the node's rect via shadow eval, coordinate-click it, then `agent-browser keyboard type "..."` (keystrokes with no selector, 0.29.0+). The binary installed in this environment is **0.27.0**, so that fallback needs an upgrade to ≥0.29.0 first — on 0.27.0 the selector-less form is not available.

## Critical: How to Create Annotations

**Standard element clicks (`click @ref`) do NOT trigger annotation dialogs.** The Agentation overlay intercepts pointer events at the coordinate level. Use coordinate-based mouse events — this also makes the interaction visible in the browser as the cursor moves across the page.

> **`@ref` compatibility**: Only `click`, `fill`, `type`, `hover`, `focus`, `check`, `select`, `drag` support `@ref` syntax. The commands `scrollintoview`, `get box`, and `eval` do NOT — they expect CSS selectors. Use `eval` with `querySelector` for scrolling and position lookup.

```bash
# 1. Take interactive snapshot — identify target element and build a CSS selector
agent-browser snapshot -i
# Example: snapshot shows  heading "Point at bugs." [ref=e10]
# Derive a CSS selector: 'h1', or more specific: 'h1:first-of-type'

# 2. Scroll the element into view via eval (NOT scrollintoview @ref — that breaks)
agent-browser eval "document.querySelector('h1').scrollIntoView({block:'center'})"

# 3. Get its bounding box via eval (NOT get box @ref — that also breaks)
agent-browser eval "((r) => r.x+','+r.y+','+r.width+','+r.height)(document.querySelector('h1').getBoundingClientRect())"
# Returns: "383,245,200,40"  (parse these as x,y,width,height)

# 4. Move cursor to element center, then click
#    centerX = x + width/2,  centerY = y + height/2
agent-browser mouse move <centerX> <centerY>
agent-browser mouse down left
agent-browser mouse up left

# 5. Get the annotation dialog refs — read the FULL snapshot output
#    Dialog refs appear at the BOTTOM of the list, don't truncate with head/tail
agent-browser snapshot -i
# Look for: textbox "What should change?" and "Cancel" / "Add" buttons

# 6. Type critique — fill and click DO support @ref
agent-browser fill @<textboxRef> "Your critique here"

# 7. Submit (Add button enables after text is filled)
agent-browser click @<addRef>
```

If no dialog appears after clicking, the toolbar may have collapsed. Re-expand (only if collapsed) and retry — same shadow-aware check as the launch step:

```bash
agent-browser eval "(() => { const r = document.querySelector('agentation-toolbar')?.shadowRoot; if (!r) return 'no shadow root'; if (r.querySelector('button[aria-label=Exit]')) return 'already expanded'; r.querySelector('button[aria-label^=Start]')?.click(); return 'expanding'; })()"
```

Snapshot line → CSS selector mapping, and when to widen a selector: `references/agent-browser-pitfalls.md`.

## The Loop

Work top-to-bottom through the page. For each annotation:

1. Scroll to the target area via eval (`scrollIntoView`)
2. Pick a specific element — heading, paragraph, button, section container
3. Get its bounding box via eval (`getBoundingClientRect`)
4. Execute the coordinate-click sequence (`mouse move` → `mouse down` → `mouse up`)
5. Read the **full** snapshot output to find dialog refs at the bottom
6. Write the critique (`fill @ref`) and submit (`click @ref`)
7. Verify the annotation was added (see below)
8. Move to the next area

### Verifying annotations

After submitting each annotation, confirm the count increased:

```bash
agent-browser eval "document.querySelector('agentation-toolbar').shadowRoot.querySelectorAll('[data-annotation-marker]').length"
# Should return the expected count (1 after first, 2 after second, etc.)
# A plain document.querySelectorAll returns 0 — the markers live in the shadow root
```

If the count didn't increase, the submission failed silently — re-snapshot and check if the dialog is still open.

Aim for 5-8 annotations per page unless told otherwise.

## What to Critique

| Area | What to look for |
|------|-----------------|
| **Hero / above the fold** | Headline hierarchy, CTA placement, visual grouping |
| **Navigation** | Label styling, category grouping, visual weight |
| **Demo / illustrations** | Clarity, depth, animation readability |
| **Content sections** | Spacing rhythm, callout treatments, typography hierarchy |
| **Key taglines** | Whether resonant lines get enough visual emphasis |
| **CTAs and footer** | Conversion weight, visual separation, final actions |

### CryptoDuels critique targets

Same loop, but judged against this repo's rules — a finding that asks for the opposite of them is noise:

- **Spanish (RAE) UI copy.** Every annotation is written in Spanish: imperative, no anglicisms ("Entrar en cola", not "Join queue"). Flag English leftovers and `tú`/`usted` mixing.
- **Tokens only.** Colours, radii and spacing must come from `@theme` tokens. "Use #3b82f6" is not a finding; "use the accent token" is. Zero hex literals is the invariant.
- **Viewport height.** `min-h-[100dvh]` on full-height game surfaces, never `h-screen` (mobile browser chrome).
- **Fund paths stay legible.** Depot/retiro and duel stakes are the highest-stakes screens: annotation on hierarchy, amount formatting (`formatUnits`, USDC 6 decimals), and the two-step approve flow.
- **Do not propose `useMemo`/`useCallback`.** React Compiler is active in `apps/web`; a memoisation suggestion is rejected at review.

## Critique Style

2-3 sentences max per annotation:

- **Specific and actionable**: "Stack the install command below the subheading at 16px" not "fix the layout"
- **1-2 concrete alternatives**: Reference CSS values, layout patterns, or design systems
- **Name the principle**: Visual hierarchy, Gestalt grouping, whitespace, emphasis, conversion design
- **Reference comparable products**: "Like how Stripe/Linear/Vercel handles this"

Bad: "This section needs work"
Good: "This bullet list reads like docs, not a showcase. Use a 3-column card grid with icons — similar to Stripe's guidelines pattern. Creates visual rhythm and scannability."

## Install

Nothing to install: this skill already lives at `.pi/skills/agentation-self-driving/` and the runtime discovers it there. The upstream `ln -s "$(pwd)/skills/agentation-self-driving" ~/.claude/skills/...` step exists for Claude Code installs and does not apply here (<https://agentation.com/mcp>). What must exist is the `agentation` devDependency (pinned `^3.1.2` in `apps/web/package.json`) and the `agent-browser` binary.

## Troubleshooting

Symptom → fix list: `references/troubleshooting.md`. The first check is always the Preconditions table above — "toolbar not found" on `/privacy`, `not-found` or `~offline` is correct behaviour, and `NEXT_PUBLIC_E2E=true` hides the toolbar on purpose.

## agent-browser Pitfalls

The silent breakers — stale session on `--headed open`, `scrollintoview @ref`, `get box @ref`, `@ref` on overlay clicks, truncated snapshots, double-bang and escaped quotes in `eval`, light-DOM toolbar queries: `references/agent-browser-pitfalls.md`.

**Rule of thumb**: `@ref` works for interaction commands (`click`, `fill`, `type`, `hover`). For everything else (`eval`, `get`, `scrollintoview`), use CSS selectors via `querySelector` in an eval.

## Agentation 3.1.x — New Features

Latest stable: **3.1.2** (npm: <https://registry.npmjs.org/agentation>). No breaking changes from 3.0.x. Full catalogue — same-origin iframes, keyboard shortcuts, programmatic props, annotation metadata, 3.1.1/3.1.2 patches: `references/agentation-3.1-features.md`.

**Also affects the loop** — global shortcuts are on by default. Coordinate clicks never fire them, stray keystrokes do: never send a bare `keyboard type` while the page (not the dialog) holds focus, because `L` opens layout mode and the next coordinate click places a layout box instead of an annotation. Focus the comment box first.

### License — source-available, not Open Source

`agentation@3.1.2` and `agentation-mcp@1.3.2` both ship under **PolyForm Shield 1.0.0** (<https://registry.npmjs.org/agentation>, <https://registry.npmjs.org/agentation-mcp>). Treat it as dev-only tooling: keep it out of shipped production behaviour, do not vendor or redistribute it, and treat any proposal to copy its code into `apps/web` as an ADR-level decision, not a refactor.

## Two-Session Workflow (MCP)

With MCP connected (toolbar shows "MCP Connected"), annotations auto-send to any listening agent. This enables:

- **Session 1** (this skill): watches the page, adds critique annotations in the visible browser
- **Session 2**: runs `agentation_watch_annotations` in a loop, receives the batch, then `agentation_acknowledge` → fix → verify in the browser → `agentation_resolve`

Start the server (this repo never uses `npx`; `pnpm dlx` runs it without touching the workspace):

```bash
pnpm dlx agentation-mcp server            # HTTP on 4747 + MCP over stdio
pnpm dlx agentation-mcp doctor            # Node, server, client config
pnpm dlx agentation-mcp server --port 4747 --mcp-only --http-url http://127.0.0.1:4747
pnpm dlx agentation-mcp server --host 0.0.0.0   # browsers on another machine
```

Point the toolbar at it with `NEXT_PUBLIC_AGENTATION_ENDPOINT=http://127.0.0.1:4747` — the `endpoint` prop is already wired in `apps/web` (see Preconditions). Leave `AGENTATION_CORS_ORIGINS` unset in dev; the default already covers localhost origins, and `*` is not authentication.

Nine tools reach the agent: `agentation_list_sessions`, `agentation_get_session`, `agentation_get_pending`, `agentation_get_all_pending`, `agentation_acknowledge`, `agentation_resolve`, `agentation_dismiss`, `agentation_reply`, `agentation_watch_annotations`. Resolve only after verifying the fix; leave questions unresolved and answer with `agentation_reply`.

`agentation-mcp` requires Node ≥ 20 (engine field) and the docs recommend Node 24, which is this repo's runtime. State persists to SQLite at `~/.agentation/store.db` unless `AGENTATION_STORE=memory`. Sources: <https://agentation.com/mcp>, <https://registry.npmjs.org/agentation-mcp>.

> **Embedded pages** (CryptoDuels): only **same-origin** frames can be inspected — "Cross-origin contents cannot be inspected. You can still select the iframe element itself" (<https://agentation.com/api>). Wallet embeds (Tanto Widget, Ronin Stash) must be checked for origin before assuming they are annotatable: if the frame is cross-origin, the whole iframe is the only selectable target, so critique the host page's frame placement instead. For annotatable same-origin embeds, `portalContainer` scopes the toolbar to the embed's focus boundary and `enableKeyboardShortcuts={false}` avoids shortcut collisions with the host page.
