---
name: agentation
description: Add Agentation visual feedback toolbar to a Next.js project
scope: root
auto_invoke:
  - "Use when relevant: Add Agentation visual feedback toolbar to a Next.js project"
---

# Agentation Setup

Set up the Agentation annotation toolbar for dev-only design feedback in a Next.js project.

**Current version:** latest stable is `3.1.1` (npm registry: <https://registry.npmjs.org/agentation>; package.json pins `^3.0.1`, lockfile resolves `3.0.2`). No breaking changes between 3.0.x and 3.1.x.

## Steps

1. **Check if already installed**
   - Look for `agentation` in `apps/web/package.json` dependencies or devDependencies
   - If not found, run `pnpm add agentation` (this is a pnpm project)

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
