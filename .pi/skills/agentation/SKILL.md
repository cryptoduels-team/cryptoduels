---
name: agentation
description: Add Agentation visual feedback toolbar to a Next.js project
scope: root
auto_invoke:
  - "Use when relevant: Add Agentation visual feedback toolbar to a Next.js project"
---

# Agentation Setup

Set up the Agentation annotation toolbar for dev-only design feedback in a Next.js project.

**Current version:** latest stable is `3.1.2` (npm registry: <https://registry.npmjs.org/agentation>; package.json pins `^3.0.1`, lockfile resolves `3.0.2`). No breaking changes between 3.0.x and 3.1.x. Source: npm dist-tags `latest: 3.1.2` (2026-09-22).

> Actualizado 2026-11-05: agentation **3.1.2** sigue siendo el latest en npm (2026-09-22, sin release nueva); el proyecto pinna `^3.1.2` [verified] https://registry.npmjs.org/agentation.

## Version History

| Version | Release | Key Changes | Source |
|---------|---------|-------------|--------|
| 3.1.2 | 2026-09-22 | Bug fix: improved annotation matching logic (replaced `Map`+`markerKeys` with `serverIds` map; added `!batch.includes()` guard to prevent duplicate annotations) | npm diff `3.1.1` → `3.1.2` (dist-only, same API surface) |
| 3.1.1 | 2026-09-21 | Patch release | npm |
| 3.1.0 | 2026-09-21 | **iframe support** — element picking inside same-origin iframes, nested frames, open shadow roots, frame navigation; **keyboard shortcuts**; **new programmatic props**: `copyFormat`, `identifyingAttributes`, `portalContainer`, `useHashLocation`, `webhookUrl` | npm registry `3.1.0` dist-tag; package `peerDependencies` (react `>=18.0.0`, react-dom `>=18.0.0`) |
| 3.0.2 | 2026-03-25 | Baseline version in lockfile | npm |

## Steps

1. **Check if already installed**
   - Look for `agentation` in `apps/web/package.json` dependencies or devDependencies
   - If not found, run `pnpm add agentation` (this is a pnpm project)
   - Verify version: `pnpm list agentation` should report `3.0.2` or higher (target ≥ 3.1.2)

2. **Check if already configured**
   - Search for `Agentation` import or `<Agentation` render in `apps/web/app/layout.tsx`
   - If found, report that Agentation is already set up and exit

3. **Add the component to the root layout**

   This project uses Next.js App Router. Add to `apps/web/app/layout.tsx`:

   ```tsx
   import { Agentation } from 'agentation';

   // Inside the body, after children — dev-only guard:
   const devOverlaysEnabled = process.env.NODE_ENV === 'development' && !process.env.CI;
   {devOverlaysEnabled && <Agentation />}
   ```

   **CryptoDuels variant** (with configurable endpoint):

   ```tsx
   import { Agentation } from 'agentation';

   const devOverlaysEnabled = process.env.NODE_ENV === 'development' && !process.env.CI;
   {
     devOverlaysEnabled && (
       <Agentation endpoint={process.env.NEXT_PUBLIC_AGENTATION_ENDPOINT} />
     );
   }
   ```

   > **Note:** The endpoint prop allows pointing to a self-hosted or custom Agentation server. Omit for the default setup.

   **CryptoDuels 3.1.x+ — iframe support for embedded wallet UIs:**

   Agentation 3.1.0 added iframe element picking. If CryptoDuels uses embedded wallet UIs (Tanto Widget, Ronin Stash/Privy) inside iframes, Agentation can now annotate elements inside same-origin iframes and nested frames automatically. No extra config needed — the toolbar discovers frame contents on hover.

4. **Confirm component setup**
   - Verify the import exists and the conditional render is guarded by `NODE_ENV === 'development'`
   - Report to the user the Agentation toolbar component is configured

5. **Recommend MCP server setup**
   - Explain that for real-time annotation syncing with AI agents, set up the MCP server:
     - **Universal (supports 9+ agents including Claude Code, Cursor, Codex, Windsurf, etc.):**
       See [add-mcp](https://github.com/neondatabase/add-mcp) — run `npx add-mcp` and follow the prompts to add `agentation-mcp`
     - **Claude Code only (interactive wizard):**
       Run `agentation-mcp init` after installing the package
   - Tell user to restart their coding agent after MCP setup
   - Explain that annotations sync to the agent automatically once configured

## Notes

- The `NODE_ENV === 'development'` check ensures Agentation only loads in dev (never in production or CI)
- Agentation is compatible with React 18+ (confirmed working on React 19.3.0 in this project)
- The MCP server runs on port **4747** by default (HTTP)
- MCP tools: `agentation_get_all_pending`, `agentation_resolve`, `agentation_watch_annotations`
- Run `agentation-mcp doctor` to verify the MCP server after installing
- In CryptoDuels, Agentation is guarded behind `devOverlaysEnabled` and annotated with a comment about E2E accessibility scan pollution (third-party DOM artifact)
- **3.1.x keyboard shortcuts:** Agentation 3.1.x added keyboard shortcuts for toolbar actions. Refer to the npm package docs for the full shortcut list.
- **3.1.x programmatic props:** New props available for customization — `copyFormat` (annotation text format), `identifyingAttributes` (custom element selectors), `portalContainer` (DOM portal target), `useHashLocation` (history mode), `webhookUrl` (webhook notifications). Not used in CryptoDuels default setup.
- **Peer dependencies:** react `>=18.0.0` (optional), react-dom `>=18.0.0` (optional). Next.js 16.3+ with React 19.3.0 is fully compatible.
