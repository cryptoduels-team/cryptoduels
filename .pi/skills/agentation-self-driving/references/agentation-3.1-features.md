# agentation 3.1.x — feature catalogue (moved out of SKILL.md)

Detail behind the SKILL.md pointer. Everything here is upstream fact, not self-driving procedure: the workflow stays in `SKILL.md`.

Latest stable: **3.1.2** (npm: <https://registry.npmjs.org/agentation>). No breaking changes from 3.0.x.

## Iframe support (3.1.0+)

Same-origin iframes now support element picking, nested frames, open shadow roots, and frame navigation. Saved single-element markers track their child document and hide while outside the frame's viewport.

**Self-driving impact**: When annotating pages with iframes, the agent can select and annotate elements inside same-origin iframes using the same coordinate-click workflow. Cross-origin frames remain a security boundary — only the frame element itself is selectable, not its contents.

## Keyboard shortcuts

Agentation ships with global keyboard shortcuts enabled by default (`enableKeyboardShortcuts` prop): single keys, `P` freeze animations, `L` layout/design mode, `H` toggle markers. The self-driving workflow uses coordinate-based mouse events, so shortcuts never fire from clicks — but they do fire from stray keystrokes. Never send a bare `keyboard type` while the page (not the dialog) holds focus: `L` opens layout mode and the next coordinate click places a layout box instead of an annotation. Focus the comment box first.

## New programmatic props

| Prop | Default | Relevance to self-driving |
|------|---------|--------------------------|
| `copyFormat` | `"markdown"` | Changes Copy output format; Send still receives structured markdown |
| `identifyingAttributes` | `["data-testid", "data-test", "data-qa", "data-cy", "data-component"]` | Custom attributes for element identification; replaces defaults |
| `enableKeyboardShortcuts` | `true` | Global shortcuts; self-driving uses mouse clicks only |
| `portalContainer` | `document.body` | Place toolbar inside a host modal/popover boundary |
| `useHashLocation` | `false` | Separate notes by URL hash fragment |
| `webhookUrl` | - | Receive annotation events over HTTP instead of MCP — the fallback when the agent cannot reach the page's backend |
| `appName` | - | Identifies the app in copied/submitted feedback |
| `onOpenSource` | - | "Open in editor" callback; receives `path:line:column` when a trustworthy source location exists |

## Enhanced annotation metadata

Annotations now include additional fields when available: `computedStyles`, `accessibility`, `isMultiSelect`, `isFixed`, and `reactComponents` (via Agent Sync). When Agentation is connected to MCP, these enrich the structured output sent to the listening agent. The published `Annotation` type also carries `kind` (`feedback` | `placement` | `rearrange`), `boundingBox`, `attributes`, `nearbyText`, `selectedText` and `sourceFile` (`path:line:column`).

## 3.1.1 / 3.1.2 (patches)

- **MCP `--host` + `AGENTATION_HOST`** — bind a named interface so a browser on another machine can reach the server; the bundled stdio tools follow the same bound address (3.1.2). Default port stays 4747, loopback only.
- **`agentation-mcp doctor`** — checks Node, the local server connection and the client config, and verifies SQLite persistence works on the running Node version.
- **CORS defaults** — with `AGENTATION_CORS_ORIGINS` unset the server answers dev-server origins only (localhost, `*.localhost`, loopback/private-network, `.local`/`.test`/`.internal`, any port). The docs are explicit that this is **not authentication**.
- **Copy/Send shape change** — 3.1.0 states that element names now prefer short visible text and paths include identifying attributes, and that "integrations that parse these strings should expect the new shapes". Not a semver break, but anything scraping copied output must be re-read rather than trusted.

Sources: <https://agentation.com/changelog>, <https://agentation.com/api>, <https://github.com/benjitaylor/agentation/releases/tag/v3.1.0>.
