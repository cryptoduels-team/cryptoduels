# Agentation 3.1.2 — props, annotation schema, MCP server

Sources (primary only):
- Package types: <https://unpkg.com/agentation@3.1.2/dist/index.d.ts> (the published tarball's `.d.ts`)
- Registry metadata: <https://registry.npmjs.org/agentation>
- Release notes 3.1.0: <https://github.com/benjitaylor/agentation/releases/tag/v3.1.0>
- MCP docs: <https://agentation.com/mcp>

## `Agentation` props (was `PageFeedbackToolbarCSSProps`)

Defaults matter more than the list; the two that bite are marked.

| Prop | Type | Notes |
|---|---|---|
| `endpoint` | `string` | Sync server, e.g. `http://localhost:4747`. **Omitted = localStorage only**, no agent sync. |
| `sessionId` | `string` | Join an existing session instead of creating one. |
| `onSessionCreated` | `(id: string) => void` | Fires when a new session is created (endpoint without sessionId). |
| `webhookUrl` | `string` | Webhook receiver for annotation events. |
| `useHashLocation` | `boolean` | Separate feedback/sessions by pathname **+ hash**. Default `false`. |
| `appName` | `string` | Included in copied/submitted feedback. |
| `enableKeyboardShortcuts` | `boolean` | Global shortcuts. **Default `true`**; Enter/Escape in the popup stay available regardless. |
| `identifyingAttributes` | `readonly string[]` | Stable data attributes used in element paths; *replaces* the default list. |
| `copyFormat` | `"markdown" \| "source" \| "classes" \| { attribute: string }` | Formats the **Copy** action only. Send to Agent always gets structured markdown. |
| `onOpenSource` | `(sourceFile: string) => void` | Shows "Open in editor"; the host picks the editor integration. Needs source metadata. |
| `portalContainer` | `HTMLElement \| ShadowRoot \| null` | Mount inside a host modal/popover to share focus and top layer. Default `document.body`. |
| `className` | `string` | Adjust positioning / z-index. |
| `copyToClipboard` | `boolean` | Default `true`. |
| `onAnnotationAdd` / `onAnnotationDelete` / `onAnnotationUpdate` / `onAnnotationsClear` / `onCopy` / `onSubmit` | callbacks | `onSubmit(output, annotations)` fires on "Send to Agent". `onCopy` receives the output even when clipboard access fails. |
| `demoAnnotations`, `demoDelay`, `enableDemoMode` | — | Demo mode for screenshots/docs. |

`copyFormat: { attribute }` pairs with `identifyingAttributes` when you want annotations keyed on your own `data-*` hooks.

## `Annotation` shape (3.1.x)

Core: `id`, `x`, `y`, `comment`, `element`, `elementPath`, `timestamp`.
Extended in 3.1.x — this is what the agent receives, and it is why iframes and shadow DOM work:

- `computedStyles?: string`, `cssClasses?`, `fullPath?`, `nearbyElements?`, `nearbyText?`
- `accessibility?: string` — a11y snapshot of the picked element
- `isMultiSelect?: boolean`, `isFixed?: boolean`
- `reactComponents?: string` — React component stack (Agent Sync)
- `sourceFile?: string`, `attributes?: Record<string, string>`
- `frame?: { path: Array<{ index; id?; url }>; x; y; fixed; boundingBox }` — how a same-origin/nested iframe pick is located
- `kind?: "feedback" | "placement" | "rearrange"` — layout edits are annotations too
- `intent?`, `severity?`, `status?`, `thread?`, `resolvedBy?`, `sessionId?`, `url?`, `_syncedTo?`

`AnnotationIntent` / `AnnotationSeverity` / `AnnotationStatus` are exported from **`agentation-mcp`**, not from `agentation`. Import them from there.

## MCP server (`agentation-mcp` 1.3.2, 2026-09-22)

Same PolyForm Shield 1.0.0 license. Node: `>=20`, 24 LTS recommended (repo runtime).

```bash
pnpm dlx agentation-mcp init      # setup wizard
pnpm dlx agentation-mcp server    # start (HTTP + MCP on stdio)
pnpm dlx agentation-mcp doctor    # check Node, server, client config
```

Flags: `--port <port>` (default 4747), `--mcp-only` (stdio only, no HTTP), `--http-url <url>`, `--host <address>` (loopback by default).

Registering the MCP server does **not** configure the component: the app needs the matching `endpoint`, and the agent must run for the browser to reach it. The doctor checks the server, not that round trip — one note asked for and listed back is the real proof.

### Browser origins

`AGENTATION_CORS_ORIGINS='http://localhost:3000,https://preview.example.com'`. Exact HTTP(S) origins with ports; applies to event streams and errors too. Unset = localhost / `*.localhost` / loopback / private-network / `.local` `.test` `.internal` on any port. `*` allows everything, empty value rejects every browser `Origin`. Requests without `Origin` stay allowed. **This is not authentication.**

### Webhook delivery

Retries network failures, timeouts, HTTP 429 and 5xx, keeping one `X-Agentation-Delivery-Id` so receivers can deduplicate. Best effort and in memory: pending deliveries do **not** survive a restart.

### Nine tools (1.3.x)

`agentation_list_sessions` · `agentation_get_session` · `agentation_get_pending` · `agentation_get_all_pending` · `agentation_acknowledge` · `agentation_resolve` · `agentation_dismiss` · `agentation_reply` · `agentation_watch_annotations`

Looping `agentation_watch_annotations` (batch window default 10 s, max 60 s; timeout default 120 s, max 300 s) is the hands-free pattern: acknowledge → fix → verify in the browser → resolve. That workflow belongs to `agentation-self-driving`; the critique/self-driving modes additionally need the agent-browser skill.
