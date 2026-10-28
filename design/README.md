# Design assets (Pen / pen.dev)

Design files for CryptoDuels, authored in [pen.dev](https://pen.dev).

| File | Purpose |
| --- | --- |
| `cryptoduels-master.pen` | **Master canvas (v2, "Arena & Ledger")**: design system, component library, every product screen, the public landing and mobile. 23 frames, 34 variables, `themes: { mode: [dark, light] }`. The previous 21-screen master is preserved inside the same document as `99 — Archivo v1 (no editar)`. |
| `HANDOFF-v2.md` | Design rationale, token → Tailwind v4 mapping, per-screen handoff and the scale decisions behind the UI. |
| `design-system.pen` | Original v1.0.0 token reference page. Historical: superseded by `DS1 — Fundamentos`. |
| `cryptoduels.lib.pen` | Original v1 component library. Historical: superseded by `DS2 — Componentes`. |

## Structure of `cryptoduels-master.pen`

| Frame | Contents |
| --- | --- |
| `00 — Cover` | Index and scope of the redesign. |
| `DS1 — Fundamentos` | Color (day/night), typography, spacing, 12-column grid, radii, elevation, motion, accessibility. |
| `DS2 — Componentes` | Buttons and states, fields, chips, tiers, game cards, player pod, Duel Ticket, nav, table, modal, toast, empty state, and `02.11 — Familias de acción` with the primary action as a real component at three sizes (S 36 / M 44 / L 52). |
| `01 — Arena / Lobby` | Tier rail, instant queue, live activity, session stats. |
| `02 — Matchmaking: Searching` | Queue state, rings, cancel, trust strip. |
| `03 — Matchmaking: Match Found` | Ticket with assigned game, escrow, countdown. |
| `04 — Duel: Resolving` | Verifiable steps (tx/VRF/block), seed strip. |
| `05` / `06 — Duel: Win / Lose` | Rolls, receipt, payout, rematch. |
| `07`–`09 — Wallet` | Overview, deposit, withdraw (three money states). |
| `10 — Duel History` | Stats, filters, virtualized table. |
| `11 — Games` | Two families, shared queue explained. |
| `12 — Practice` | Bot setup, board preview, unranked. |
| `13`–`16 — Landing` | Hero, games/process, transparency/economy, FAQ/CTA/footer. |
| `17`–`19 — Mobile` | Lobby, live duel, wallet at 390 × 844. |

The app screens use the **night** climate; the landing uses the **day** climate.
Both share the same type scale, spacing, radii and brand accent.

## Format

`.pen` documents are **plain JSON**. They are human-readable and diffable, so they
are kept under version control. The vendor recommends editing through the app, the
CLI, or the MCP tools: ids, `ref` targets and `descendants` maps are structural, and
a careless manual edit breaks references without any validation error. Read is
fine; hand-editing is not.

## Git policy

The `.pen` documents are **tracked** as of 2026-10-28 (director's decision: the branch
exists so a design refactor can be reverted). They are the source of truth for the
design, so they belong in history. Exports stay out (`.gitignore`:
`design/**/*.png|pdf|svg`, `/design/.atl/`).

Earlier policy (2026-10-18 → 2026-10-28) kept `*.pen` ignored; the README's warning
that "there is no review diff and no restore path" was the reason to change it.

- Nothing in `apps/`, `packages/` or `contracts/` may import or read a `.pen`.
  The design is documentation, not a build input.
- Exports (PNG/PDF/SVG) are scratch output. Never commit them.
- The canvas is exempt from the staged token-budget gate and the F3-G7 LoC gate:
  the editor engine serializes it, and nobody reads 1.9 MB / 52k lines of JSON.
  It is tracked to be reverted, not to be read. See `docs/HOOKS-INVENTORY.md`.
- `HANDOFF-v2.md` is what a reviewer reads: any token, component or rule change
  lands there in the same commit.

## Desktop app and MCP

Open a document in the pen.dev desktop app, then enable the integration in
`Settings (⚙) → MCP`. The app only installs its MCP server for known clients, so Pi
uses a manually registered entry named `pen` in `~/.pi/agent/mcp.json`:

```json
"pen": {
  "args": ["-app", "desktop"],
  "command": "C:\\Users\\<you>\\AppData\\Local\\Programs\\Pen\\resources\\app.asar.unpacked\\out\\mcp-server-windows-x64.exe",
  "lifecycle": "lazy"
}
```

The server talks to the running app over a named pipe, so it only works while the
app is open **with the target document loaded**. Before editing, call
`get_app_state()` and confirm the active document.

### ⚠️ MCP edits are not saved until the app saves

A `filePath` that does not exist is ignored and the **active** document is edited
in memory. Two consequences:

1. Never point the tools at a new path expecting a new file. Open the target in the
   app first, or work in the active document.
2. After a batch of edits, save from the app (`File → Save`, which opens
   *Save .pen file as…*), or the file on disk keeps the previous version. Verify by
   checking the file mtime or parsing the JSON:

   ```bash
   node -e "const d=require('./cryptoduels-master.pen'); console.log(d.children.length, Object.keys(d.variables||{}).length)"
   ```

## Tools

`tools/pen-audit.mjs` measures the token model and proves a refactor changed no pixels:

```bash
node design/tools/pen-audit.mjs report design/cryptoduels-master.pen
node design/tools/pen-audit.mjs fingerprint design/cryptoduels-master.pen > /tmp/before.json
node design/tools/pen-audit.mjs compare /tmp/before.json design/cryptoduels-master.pen
```

`compare` resolves every node's fill, stroke, font and radius under its inherited theme
and fails on any difference. It keys by node id, so it covers edits that keep node ids
(tokens, themes, radii) and not ones that recreate subtrees (component instancing).

## CLI

The command line tool runs the same editor engine headlessly. Node.js 22.19 or later
is required.

```bash
pen version                 # installed CLI version
pen status                  # authentication state
pen login                   # interactive login
```

### Models

The CLI validates `--agent` against a fixed list (`claude`, `codex`, `google`,
`deepseek`, `openrouter`, `xai`, `zai`, `fireworks`, `pen.dev`, ...). The custom NaN
provider is **not** in that list, so select it through a fully qualified model id
instead; the agent is inferred from the id:

```bash
pen --out draft.pen --prompt "Create a lobby screen" --model "pi;nan;qwen3.6"
```

Available NaN model ids (configured in `~/.pencil/models.json`):

- `pi;nan;qwen3.6` — 262k context, preferred for design work
- `pi;nan;glm5.3-flash` — 1M context, cheapest
- `pi;nan;deepseek-v4-flash`, `pi;nan;qwen3.8-flash`, `pi;nan;mimo-v2.6-flash`, `pi;nan;gemma4`

`--agent nan` is rejected; `--model "pi;nan;<id>"` is the only working form.

### Common commands

```bash
# Create a new design from a prompt
pen --out design/draft.pen --prompt "Create a duel result screen" --model "pi;nan;qwen3.6"

# Modify an existing design, importing the component library first
pen --in design/cryptoduels-master.pen --out design/draft.pen \
  --library design/cryptoduels.lib.pen \
  --prompt "Add a wallet balance panel to the lobby screen" --model "pi;nan;qwen3.6"

# Export for a visual check (cannot be combined with --out)
pen --in design/cryptoduels.lib.pen --export "$TMPDIR/lib.png" --export-scale 2

# Interactive shell with direct MCP tool access
pen interactive -i design/cryptoduels-master.pen -o design/draft.pen
```

## Gotchas

- **Writing to an existing output path appends.** The CLI does not replace the
  document; a second run with the same `--out` duplicates every top-level frame.
  Generate into a fresh path and move the file into place.
- `--export` and `--out` are mutually exclusive in the same invocation.
- An export can print an error and still exit with status 0. Always confirm the PNG
  exists and has non-zero dimensions.
- A failed agent run still writes a small placeholder `.pen` (about 96 bytes). Check
  the file size after every run.
- Large single prompts (six screens at once) can exceed the provider request limit
  and fail after several minutes. Generate one or two screens per run.
- `design/*.pen` frames are positioned absolutely on an infinite canvas; new screens
  belong below the current lowest frame, and component masters to the right, so
  exports stay readable. In v2 the archive sits at `x = 20 000`; do not place new
  work there.
- Never bump the `version` field by hand. `cryptoduels-master.pen` was authored as
  `2.9` and was converted to `2.21` on the first save from the app. Declaring `2.21`
  while keeping older children makes pen.dev refuse the document.
- Frames generated by an agent may reference invented variables such as `$bg-card`.
  Those resolve to nothing and the screen renders empty. Resolve them to literal
  values before merging.
- Export with a relative path, or copy the file to a `C:` temp directory first: an
  absolute `Y:\...` path passed through MSYS reaches pen.dev as `/Y:/...` and fails
  to open.
