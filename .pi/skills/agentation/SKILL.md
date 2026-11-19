---
name: agentation
description: Add Agentation visual feedback toolbar to a Next.js project
scope: root
auto_invoke:
  - "Use when relevant: Add Agentation visual feedback toolbar to a Next.js project"
verified: 2026-11-16
---

# Agentation Setup

Set up the Agentation annotation toolbar for dev-only design feedback in CryptoDuels.

**Current version:** latest stable `3.1.2` (2026-09-22) — <https://registry.npmjs.org/agentation>.
**Project pin (verified 2026-11-16):** `apps/web/package.json` → `"agentation": "^3.1.2"`, `pnpm-lock.yaml` resolves `agentation@3.1.2(react-dom@19.3.1(react@19.3.1))(react@19.3.1)`. No drift.

> **License: PolyForm Shield 1.0.0 — NOT Open Source** [verified] <https://registry.npmjs.org/agentation>. It is a **dev/QA dependency only**: guarded by `NODE_ENV === 'development'` in `apps/web/app/(interactive)/layout.tsx`, so it never reaches the production bundle. Do not import it from any module that ships to production, and do not treat it as redistributable.

## Version History

| Version | Release | Key Changes | Source |
|---------|---------|-------------|--------|
| 3.1.2 | 2026-09-22 | Patch: annotation matching (`serverIds` map replaces `Map`+`markerKeys`; `!batch.includes()` guard against duplicates). No API change. | npm dist-only patch |
| 3.1.1 | 2026-09-21 | Patch release | npm |
| 3.1.0 | 2026-09-21 | iframe selection (same-origin, nested frames), open shadow roots, opt-in hash routing (`useHashLocation`), disableable global shortcuts (`enableKeyboardShortcuts`), `copyFormat` / `identifyingAttributes` / `portalContainer` / `onOpenSource` / `appName` / `webhookUrl`, toolbar styles inside Shadow DOM, a11y (keyboard activation, accessible names, focus return) | <https://github.com/benjitaylor/agentation/releases/tag/v3.1.0> |
| 3.0.2 | 2026-03-25 | Previous pin before the 3.1.x upgrade | npm |
| 3.0.1 / 3.0.0 | 2026-03-24 | Initial 3.x line | npm |

No breaking changes between 3.0.x and 3.1.x. Peer deps unchanged and optional: `react >=18.0.0`, `react-dom >=18.0.0`.

## Steps

1. **Check if already installed**
   - `agentation` lives in `apps/web/package.json` `dependencies`.
   - If missing: `pnpm --filter web add agentation` (pnpm workspace — never `npm`/`npx`).
   - Verify: `pnpm --filter web list agentation` → expect `3.1.2`.

2. **Check if already configured**
   - Search `apps/web/app/(interactive)/layout.tsx` for `from 'agentation'`. If present, report it is already set up and exit.

3. **Add the component to the interactive layout**

   It goes in the **route-group layout**, not `apps/web/app/layout.tsx`:

   ```tsx
   import { Agentation } from 'agentation';
   import { webEnv } from '@/config/env.server';

   const devOverlaysEnabled = process.env.NODE_ENV === 'development' && !webEnv.NEXT_PUBLIC_E2E;

   // Render after {children}:
   {devOverlaysEnabled && <Agentation endpoint={webEnv.NEXT_PUBLIC_AGENTATION_ENDPOINT} />}
   ```

   **Do not move it to `app/layout.tsx`.** That layout is deliberately provider-free: one client component there puts React's hydration runtime back on every static route (measured −126 KB gzip / −48 % if it moves). `apps/web/src/shared/providers/lazy-motion-boundary.test.ts` guards that boundary.

   **Why two guards, not `!CI`:** Playwright runs with `NODE_ENV=development`, so `NEXT_PUBLIC_E2E` is the only thing that keeps Agentation's third-party DOM out of the E2E accessibility scans (axe would flag nodes that are not part of the audited product surface).

   `NEXT_PUBLIC_AGENTATION_ENDPOINT` is documented in `apps/web/.env.example` (undefined = local-only, localStorage sync) and asserted in `apps/web/src/config/env.parity.test.ts`. Read it through `webEnv`, never `process.env` directly.

   **Iframes / shadow DOM (3.1.x):** selection now works inside same-origin iframes (nested frames included) and open shadow roots, with no config. Nothing in `apps/web` needs it today — this is a capability to remember, not plumbing to add speculatively.

4. **Confirm component setup**
   - Import present, `devOverlaysEnabled` guard present, rendered after `{children}`.

5. **Recommend MCP server setup** (only when the user wants agent-side sync)
   - `pnpm dlx agentation-mcp init` (wizard) or `pnpm dlx agentation-mcp doctor` to diagnose. Official docs use `npx`; this repo forbids it — `pnpm dlx` only.
   - Claude Code registration (official form: `claude mcp add agentation -- npx -y agentation-mcp server`).
   - The toolbar must point at the same server: `<Agentation endpoint="http://localhost:4747" />`.
   - Node 24 LTS is the repo runtime and the recommended one (Node 22 supported, 20 minimum).
   - Details, tool catalog and CORS: `references/mcp-and-props.md`.

## Notes

- Toolbar surfaces are **desktop only** (per the vendor: "Agentation is currently desktop only") — irrelevant for the mobile PWA, but it means mobile-layout feedback must come from a desktop browser with a responsive viewport.
- Endpoint undefined → annotations stay in `localStorage` (helpers `loadAnnotations`, `saveAnnotations`, `getStorageKey` are exported from the package).
- MCP HTTP server default port **4747**. `--mcp-only` skips HTTP; `--host` binds loopback only by default.
- 9 MCP tools in 1.3.x (the old 3-tool list is stale). Full table in `references/mcp-and-props.md`.
- `AGENTATION_CORS_ORIGINS` gates browser origins for the MCP server. Unset = dev-server origins (localhost, loopback, private network, `.local`/`.test`/`.internal`). It is **not authentication** — on a public host, bind loopback or put it behind auth.
- No security advisories published for `agentation` or `agentation-mcp` as of 2026-11-16 (<https://github.com/benjitaylor/agentation/security>).
- peer deps are optional: react `>=18.0.0`, react-dom `>=18.0.0`. Repo runs React 19.3.1 on Next.js 16.4.5 — compatible.
- Critique / self-driving modes ride on the `agentation-self-driving` skill plus `agent-browser`; this skill only covers installation of the toolbar.
