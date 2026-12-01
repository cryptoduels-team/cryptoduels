---
name: agent-browser
description: >
  Browser automation CLI for AI agents via Chrome CDP. Use when running visual
  QA, smoke tests, screenshot verification, responsive testing, or any task
  requiring live browser control. Triggers: agent-browser, ab, screenshot
  annotation, browser automation, visual QA, smoke test, e2e visual check.
scope: root
verified: 2026-12-01
auto_invoke:
  - "Use agent-browser for browser automation, visual QA, screenshot verification, smoke tests, or responsive testing"
---

# agent-browser

CLI by Vercel Labs for AI-driven browser control. 100% native Rust daemon + direct CDP —
no Node.js, no Playwright overhead. Binary ~7 MB (was 710 MB with Node.js/Playwright).
~93% less context than Playwright MCP.

**Requisitos (0.42+)**: Node 22+ mínimo, TypeScript 7. `@agent-browser/eve` requiere eve ≥ 0.84.0.

`agent-browser --version` → latest stable es **0.45.0** (2026-11-25). Changelog: https://github.com/vercel-labs/agent-browser/releases

> **Verifica la versión instalada antes de usar comandos recientes**: `agent-browser --version`.
> En esta máquina el binario que resuelve el PATH puede ser el empaquetado por el harness
> (p.ej. `AppData/Local/pi-node/...`) y no el global de npm; si es viejo, comandos de 0.30+ (`read`,
> `vitals`, `a11y`) no existen. Reinstala con `npm install -g agent-browser` si falta algo.

**0.45.0** — Nuevo engine **Firefox** vía WebDriver BiDi (`--engine firefox` o `AGENT_BROWSER_ENGINE=firefox`, Firefox 150+): snapshots y refs `@eN` a través de shadow roots abiertos/cerrados, iframes anidados y cross-origin, `find`, right/middle-click + modificadores, `frame` resuelve iframes por selector o `@ref` (incl. cross-origin anónimos), `eval`/`console`/`screenshot --annotate` funcionan dentro del frame seleccionado, y attach mode a una Firefox ya corriendo (`--cdp` / `connect`, detach sin cerrar el browser). Fixes de keyboard chords (Alt/Ctrl/Meta ya no emiten texto imprimible) y de saved flows (host rules case-insensitive, `--limit` solo formatea filas retenidas). → https://github.com/vercel-labs/agent-browser/releases/tag/v0.45.0
**0.44.0** — Hardening de seguridad: el stream server exige same-origin + loopback Host, el WebSocket exige Origin==Host, los argumentos MCP ya no se leen como flags globales (fix de la inyección #2681), allowlist vacía es error (fail-closed) y los session locks son owner-only. Nuevo: `webmcp invoke`, provider Ladybird, control de tabs en background. Comportamientos: **flags desconocidos se rechazan** (los comandos con flags antiguos fallan a la vista en vez de ignorarlas), refs post-navegación fallan con `no longer loaded` y `fill` valida precondiciones (fallo explícito si el elemento no es editable). → https://github.com/vercel-labs/agent-browser/releases/tag/v0.44.0
**0.43.0** — Snapshot hints para controles con nombre accesible vacío/compartido, skill `modern-web-guidance`, binarios nativos por plataforma, comando sobre pestaña cerrada falla con `Target closed` en vez de timeout, recording con device scale emulado captura a densidad completa. → https://github.com/vercel-labs/agent-browser/releases/tag/v0.43.0
**0.42.0** — Saved flows (exp), Node 22 mínimo + drop `engines.pnpm`, repo en TypeScript 7, la skill core pasa a preferir snapshot sobre screenshot. → https://github.com/vercel-labs/agent-browser/releases/tag/v0.42.0
**0.41.2** — `skills get <name> --ref <ref>`, Chrome security warnings (`AGENT_BROWSER_NO_VERSION_CHECK=1`), fixes de sesión y `open` bare. → https://github.com/vercel-labs/agent-browser/releases/tag/v0.41.2
**0.41.0** — BREAKING: el MCP tool catalog reemplaza las 21 tools a mano de `@agent-browser/eve` (ver tabla abajo). → https://github.com/vercel-labs/agent-browser/releases/tag/v0.41.0
**0.40.0** — BREAKING: `@agent-browser/eve` exige eve ≥ 0.84.0; `batch --omit-command`; un MCP server por Vercel Sandbox. → https://github.com/vercel-labs/agent-browser/releases/tag/v0.40.0
**0.39.0** — Obscura engine experimental, CLI HTTPS private CA trust, selector-scoped snapshot fix, auto-connect Chrome 144+ wait, daemon SIGTERM responsiveness.
**0.38.2** — Auth vault duplicate controls fix, chat mode WebMCP priority, Kernel profiles, Chrome stderr freeze, Browser Use Cloud V4, Vercel Sandbox shared memory.
**0.38.1** — Recording cursor/mouse timing fix (#1869).

## Instalación (Windows 11 + pnpm)

**OBLIGATORIO: instalación global** — `npx agent-browser` lee `.npmrc` del proyecto
y lanza warnings por cada invocación (pnpm keys que npm no entiende). Además,
npx tarda ~150ms por comando vs ~1ms con el binario global (0.27.2+).

```powershell
# Instalar desde PowerShell (el hook del proyecto bloquea npm install -g en Git Bash)
npm install -g agent-browser
agent-browser install  # Descargar Chrome (primera vez)
```

```bash
# En Git Bash / Claude Code: agregar npm global al PATH
export PATH="$PATH:/c/Users/chris/AppData/Roaming/npm"

# Verificar (debe responder en <0.5s sin warnings)
agent-browser --version
agent-browser doctor  # Diagnóstico del entorno (0.26.0+)
```

**NUNCA usar `npx agent-browser`** — siempre `agent-browser` directo.

**Gotcha Windows**: El binario nativo (`agent-browser-win32-x64.exe`) existe
en `%APPDATA%\npm\` pero Git Bash puede no resolverlo. Si falla, usar
CMD/PowerShell para el primer `agent-browser install`, luego funciona desde
Git Bash.

**Windows ARM64**: 0.35.1+ prefiere ejecutable ARM64 nativo cuando existe,
con fallback a x64 vía emulación Windows → https://github.com/vercel-labs/agent-browser/releases/tag/v0.35.1
(0.27.3+ ya hacía fallback a x64 cuando no había ARM64).

**Upgrade**: `agent-browser upgrade` detecta el método de instalación y actualiza.

Integration con Claude Code (añadir a `.pi/skills/`):
```bash
# Ya tienes esta skill — no necesitas nada más
```

## Skills del CLI: la referencia versionada (0.41.2+)

El propio CLI sirve documentación alineada con la versión instalada. **Es la fuente de verdad
para flags y comandos concretos** — este documento y sus references solo capturan lo que
CryptoDuels necesita saber de antemano.

```bash
agent-browser skills                        # lista de skills disponibles
agent-browser skills get core               # loop, refs, forms, screenshots, comandos
agent-browser skills get core --ref commands      # referencia completa de comandos/flags
agent-browser skills get core --ref snapshot-refs # cómo se asignan e invalidan refs
agent-browser skills get dogfood            # testing exploratorio con reporte + capturas
agent-browser skills get modern-web-guidance # 0.43.0: guidance de Chrome aplicada y verificada
```

→ https://agent-browser.dev/skills

**Por qué importa en CryptoDuels**: el catálogo de comandos de agent-browser cambia varias veces
por release (0.40–0.43 renombraron tools, añadieron hints y cambiaron flows). Pedir el comando al
CLI instalado evita ejecutar una sintaxis que ya no existe contra el Chrome de QA.

## Flujo Core (obligatorio memorizarlo)

```
open → snapshot → interact → re-snapshot → interact → ...
```

Refs (`@e1`, `@e2`...) se **invalidan** tras navegación. Sobreviven a cambios same-document (React
re-render, actualización de estado) desde 0.38.0. Siempre re-snapshot tras navegar antes de usar refs
nuevos. Desde 0.44.0 un ref post-navegación falla con un error claro `no longer loaded` en vez de
actuar contra un elemento stale, y `fill` valida precondiciones (fallo explícito si el elemento no
es editable): ambos fallan a la vista. → https://github.com/vercel-labs/agent-browser/releases/tag/v0.44.0
> Fuente: https://raw.githubusercontent.com/vercel-labs/agent-browser/main/skill-data/core/references/snapshot-refs.md
> **0.35.1+**: Snapshot diff resetea numeración por diff y invalida refs cross-navegación → https://github.com/vercel-labs/agent-browser/releases/tag/v0.35.1

```bash
agent-browser open https://cryptoduels.gg
agent-browser snapshot -i              # solo elementos interactivos
agent-browser fill @e1 "user@mail.com"
agent-browser click @e2                # botón Submit
agent-browser wait --load networkidle
agent-browser snapshot -i              # re-snapshot post-navegación
```

**Sesión propia por tarea** (el default es un browser compartido con el resto de agentes de la
máquina, y persiste entre conversaciones):

```bash
agent-browser session id --scope worktree --prefix task   # nombre estable por worktree
agent-browser --session task-xxxx open https://cryptoduels.gg
agent-browser --session task-xxxx snapshot -i              # repite --session en CADA comando
```

En un monorepo con varios agentes QA en paralelo sobre `apps/web`, sin `--session` dos agentes
pisan la misma pestaña y navegan fuera de lo que el otro estaba mirando.

→ https://raw.githubusercontent.com/vercel-labs/agent-browser/main/skill-data/core/SKILL.md

**Preferir snapshot sobre screenshot** (guía oficial desde 0.42.0): captura solo cuando el usuario
la pida o cuando el DOM no pueda representar el contenido — canvas, WebGL, animaciones GSAP/Framer.
Nunca uses un screenshot para comprobar si un elemento existe o si la página cargó: `wait` +
re-snapshot. En CryptoDuels eso deja el screenshot para la landing animada y la animación del
duelo, y el snapshot para lobby, matchmaking y estados de wallet.
→ https://github.com/vercel-labs/agent-browser/releases/tag/v0.42.0

## Comandos Esenciales

```bash
# Navegación
agent-browser open <url>               # aliases: goto, navigate
agent-browser open                     # Solo lanza browser (sin navegación)
agent-browser back / forward / reload
agent-browser pushstate <url>          # SPA client-side nav, sin page load
agent-browser close                    # cierra browser (aliases: quit, exit)
agent-browser close --all              # cierra TODAS las sesiones

# Accessibility (0.33.0+) — axe-core WCAG audits nativos → https://github.com/vercel-labs/agent-browser/releases/tag/v0.33.0
agent-browser a11y https://cryptoduels.gg
agent-browser a11y https://cryptoduels.gg --tags wcag-aa,wcag-aaa
agent-browser a11y https://cryptoduels.gg --selector "#main"
agent-browser a11y https://cryptoduels.gg --iframes
agent-browser a11y https://cryptoduels.gg --json

# Snapshot (accesibility tree + refs)
agent-browser snapshot -i              # interactivos solamente (>0.22.0)
agent-browser snapshot -s "#selector"  # scope a selector CSS (0.39.0+ fix: shadow root content ya no se pierde, wrappers ignorados no se duplican → https://github.com/vercel-labs/agent-browser/releases/tag/v0.39.0)
agent-browser snapshot -i -u           # incluye href de links
agent-browser snapshot -i -c -d 3     # compact, profundidad 3

# Interacción
agent-browser click @e1
agent-browser dblclick @e1             # doble click (0.25.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.25.0
agent-browser click @e1 --button right --modifiers ctrl  # right/middle-click + modificadores (0.44.0+; 0.45.0 añade chords correctos) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.44.0
agent-browser fill @e2 "texto"         # clear + type
agent-browser type @e2 "texto"         # type sin clear
agent-browser press Enter
agent-browser press Control+a
agent-browser scroll down 500
agent-browser hover @e3
agent-browser select @e4 "option"
agent-browser keyboard type "texto"    # type sin selector, keystrokes reales (0.29.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.29.0
agent-browser keyboard inserttext "texto"  # insert sin eventos key (0.29.0+)

# getByRole mejorado (0.32.4+) — matches implicit ARIA roles + browser-computed accessible names, substring case-insensitive → https://github.com/vercel-labs/agent-browser/releases/tag/v0.32.4
agent-browser find role button "Conectar"
agent-browser find role link "Cómo funciona"
# Element-not-found errors ahora preservan locator detail (0.32.4+)

# Captura
agent-browser screenshot page.png
agent-browser screenshot --full page.png
agent-browser screenshot --annotate    # con refs numerados
agent-browser pdf output.pdf

# Wait (preferir siempre sobre wait <ms>)
agent-browser wait @e1                 # espera visibilidad
agent-browser wait --load networkidle
agent-browser wait --text "Bienvenido"
agent-browser wait --url "**/lobby"
agent-browser wait "#spinner" --state hidden
agent-browser wait --fn "window.appReady === true"

# Get info
agent-browser get text @e1
agent-browser get url
agent-browser get title
agent-browser get cdp-url              # URL WebSocket del CDP activo
agent-browser get attr @e1 href
agent-browser get box @e1
agent-browser get styles @e1

# JavaScript
agent-browser eval 'document.title'
agent-browser eval --stdin <<'EOF'
  JSON.stringify([...document.querySelectorAll('a')].map(a => a.href))
EOF

# Read (0.30.0+) — lectura de texto agent-amigable → https://github.com/vercel-labs/agent-browser/releases/tag/v0.30.0
agent-browser read                     # lee DOM de pestaña activa
agent-browser read https://example.com # fetch URL (sin Chrome)
agent-browser read https://example.com --filter auth
agent-browser read https://example.com --outline

# Dialogs
agent-browser dialog status            # verificar si hay dialog abierto
# alert() y beforeunload se aceptan AUTOMATICAMENTE por defecto (0.23.1+)
# Desactivar: --no-auto-dialog o AGENT_BROWSER_NO_AUTO_DIALOG=1
```

## Breaking Changes: Tool Catalog MCP (0.41.0)

0.41.0 migró los tools de `@agent-browser/eve` al MCP tool catalog. Los tools se renombraron:

| Anterior (CLI) | Ahora (MCP tool) | Notas |
|---|---|---|
| `navigate` | `open` | open ya era el alias principal |
| `evaluate` | `eval` | |
| `press_key` | `press` | |
| `select_option` | `select` | |
| `set_checked` | `check` / `uncheck` | |
| `get` | `get_text` | Solo para text |
| `tabs` | `tab_*` | tab list, tab open, etc. |
| `wait_for` | `wait_*` | |

**Importante**: tool arguments ya NO pueden setear global flags (`--human`, `--input-mode`, etc.).
Solo flags globales se pasan por CLI/env. Los tools del MCP catalog son stateless por acción.
El motivo es de seguridad: el CLI lee flags globales en cualquier posición, así que un selector o
un `extraArgs` podía colar su propio `--allowed-domains` y saltarse la allowlist del server.

| Versión | Requisito |
|---|---|
| 0.40.0 | `@agent-browser/eve` exige eve ≥ 0.84.0 |
| 0.41.0 | tool catalog + rechazo de global flags en tool args |
| 0.42.0 | Node 22 mínimo, TypeScript 7 (repo del CLI) |

Para ver el catálogo completo generado: `@agent-browser/sandbox/mcp-tools.json`.
→ https://github.com/vercel-labs/agent-browser/releases/tag/v0.41.0

## New: Saved Flows (0.42+, experimental)

Graba una tarea una vez y reejecútala. Útil para smoke tests recurrentes de `apps/web`.
Un run intenta HTTP directo, luego la misma request desde la página, luego replay de los comandos
grabados, y guarda el tier que funcionó. Solo envía requests a direcciones públicas.

```bash
# Grabar: abrir la sesión con captura de flow, hacer la tarea, guardar
agent-browser open --capture flow https://cryptoduels.gg
agent-browser flow save lobby-smoke --param email=<email que tecleaste>

# Reejecutar
agent-browser flow run lobby-smoke --param email=qa@cryptoduels.gg
agent-browser flow run lobby-smoke --where state=open --fields duelId,status --limit 5
```

Los flows **no guardan cookies ni tokens**, así que no sustituyen un SIWE real: sirven para el
tramo público (landing → lobby → lista de tiers), no para el duelo autenticado.
Un run que falla o cuya respuesta ya no tiene la forma grabada queda `unverified` → sigue por UI.

→ https://github.com/vercel-labs/agent-browser/releases/tag/v0.42.0

## Chrome Security Warnings (0.41.2+)

agent-browser muestra alertas cuando la release estable de Chrome lista CVEs corregidos.
No bloquea comandos ni requiere acción manual — el LLM ve las warnings en las respuestas.
Silenciar el check: `AGENT_BROWSER_NO_VERSION_CHECK=1`.
→ https://github.com/vercel-labs/agent-browser/releases/tag/v0.41.2

## `mcp call` sin session (0.41.0+)

Ejecutar un tool MCP sin una sesión de browser activa.

```bash
agent-browser mcp call <tool> '<json>'
```

→ https://github.com/vercel-labs/agent-browser/releases/tag/v0.41.0

## Snapshot Hints (0.43.0) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.43.0

Un control con nombre accesible **vacío** o **compartido con otro ref del mismo snapshot** recibe un
`hint` leído del DOM, después de su ref:

```
- link [ref=e1] hint="img:cart"
- button [ref=e2] hint="icon:icon-trash; in:Blue mug"
- button [ref=e3] hint="icon:fa-heart; in:Blue mug"
- button [ref=e4] hint="img:pencil; id:edit-btn; in:Blue mug"
- textbox "Email" [ref=e5] hint="name:login-email"
```

El hint lista icono, archivo de imagen, `data-testid`, `name`/`id` y el texto de la fila o item más
cercano. Viene activo en todos los modos de snapshot (también en el texto de `--json`).

**Un hint NO es el nombre accesible**: `find role <role> --name` y la recuperación de refs stale lo
ignoran. Actúa por ref. Los refs de iframe nunca llevan hint.

```bash
agent-browser snapshot -i
# - button hint="icon:ph-wallet"            ← botón de wallet solo-icono
# - button "Jugar" hint="in:Tier 5 USDC"    ← filas repetidas del lobby
agent-browser click @e7
```

**CryptoDuels**: resuelve el caso clásico del lobby móvil, donde cada fila de tier tiene el mismo
botón "Jugar" y la única diferencia está en la fila; y el botón de wallet, que suele ser un icono
Phosphor sin texto. Antes había que scope con `-s` o adivinar por orden — el hint elimina ese paso.

Fuente: https://raw.githubusercontent.com/vercel-labs/agent-browser/main/skill-data/core/references/snapshot-refs.md

## --annotate: Screenshot con Refs Visuales

Superpone etiquetas `[N]` numeradas sobre elementos interactivos. Los refs
`@eN` quedan cacheados para uso inmediato.

```bash
agent-browser screenshot --annotate ./landing.png
# Salida:
# [1] @e1 button "Conectar wallet"
# [2] @e2 link "Cómo funciona"
# [3] @e3 button "Jugar ahora"

agent-browser click @e1     # usa ref cacheado — no necesita re-snapshot
```

Útil para: razonamiento visual sobre layout, verificar que elementos esperados
existen en posición correcta, comparar antes/después de un cambio de UI.

**Solo funciona con Chrome/Chromium CDP. No funciona con Safari/WebDriver.**

## React Introspection (0.27.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.27.0

Primera clase con React DevTools. Requiere `--enable react-devtools` al lanzar.

```bash
# Lanzar con React DevTools hook instalado
agent-browser open --enable react-devtools https://cryptoduels.gg

# Explorar árbol de componentes
agent-browser react tree

# Inspeccionar fiber individual (props, hooks, state, source)
agent-browser react inspect <fiberId>

# Perfilado de renders (mount/re-render counts, change details)
agent-browser react renders start
agent-browser react renders stop --json

# Clasificación de Suspense boundaries
agent-browser react suspense [--only-dynamic] [--json]
```

Funciona con cualquier app React: Next.js, Remix, Vite+React, CRA, TanStack Start,
React Native Web, etc.

## Web Vitals (0.27.0+)

```bash
agent-browser vitals https://cryptoduels.gg [--json]
# LCP, CLS, TTFB, FCP, INP + resumen de hydration React
```

## SPA Navigation (0.27.0+)

```bash
agent-browser pushstate /duel/123
# Navegación client-side sin full page load. Detecta window.next.router.push
# en Next.js, fallback a history.pushState + popstate.
```

## Network Inspection (0.22.0+)

```bash
# Ver requests trackeados
agent-browser network requests
agent-browser network requests --type xhr,fetch
agent-browser network requests --method POST
agent-browser network requests --status 2xx

# Detalle de una request individual
agent-browser network request <requestId>

# Interceptar / mock requests
agent-browser network route "**/api/duels" --abort
agent-browser network route "**/api/auth" --body '{"user":{"id":1}}'

# HAR capture + derive-client (0.32.3+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.32.3
agent-browser network har start
agent-browser network har start --content text  # embed text response bodies
agent-browser network har start --content mode  # configurable modes
agent-browser network har stop output.har
agent-browser derive-client output.har  # genera API clients desde HAR
```

## Clipboard (0.19.0+)

```bash
agent-browser clipboard read
agent-browser clipboard write "Hello, World!"
agent-browser clipboard copy      # Ctrl+C
agent-browser clipboard paste     # Ctrl+V
```

## Video Recording (0.37.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.37.0

Grabación de video de mayor calidad para evidencias de agente o QA visual.

```bash
agent-browser record start                 # graba página activa a 30fps (default)
agent-browser record start --fps 15        # custom frame rate (1-60)
agent-browser record restart               # reinicia grabación en nueva toma
agent-browser record stop                  # detiene y guarda (WebM por defecto)

# Grabación con presentación (0.38.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.38.0
agent-browser record start --cursor         # renderiza cursor animado + click ripple
agent-browser record stop --contact-sheet   # genera PNG timestamped de cambios visuales
```

> **0.43.0**: las grabaciones con device scale emulado capturan a densidad completa — cambia a
> screenshots cuando el frame del screencast viene por debajo de la escala de la página (#2572).
> Antes, una evidencia de viewport móvil salía borrosa y no servía para comparar layout.
> → https://github.com/vercel-labs/agent-browser/releases/tag/v0.43.0

Salida: WebM (default) y MP4 documentado. Usa `Page.startScreencast` para motion más suave
y preserva wall-clock timing. Navegación durante grabación limpia refs stale, frame scope,
y estado WebMCP igual que navegación normal.

> **0.38.1**: Fixed recording cursor and mouse movement timing — cursor rendering stays
> synchronized with page content during drags and timed mouse moves (#1869).
> **0.37.1**: Fixed Windows headless Chrome desktop artifacts via private desktop isolation (#1498).

> **CryptoDuels QA**: útil para grabar sesiones de smoke test (landing → lobby → matchmaking → duelo)
> como evidencia visual reproducible.

## Screenshot Conditional (0.38.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.38.0

Skip screenshots when unchanged, saving tokens. Screenshot history is scoped per tab/mode.

```bash
# Skip save when unchanged from previous capture
agent-browser screenshot --if-changed ./page.png
# No output image path if unchanged

# Tolerar pequeñas diferencias de píxeles (0-1)
agent-browser screenshot --if-changed --threshold 0.05 ./page.png
```

## Snapshot Deltas (0.38.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.38.0

Automatic structural diff: full baseline followed by unchanged revision or compact changes.

```bash
# First call establishes baseline
agent-browser snapshot --delta
# Returns full tree

# Subsequent calls: unchanged or compact diff
agent-browser snapshot --delta
# Returns "unchanged" or structural changes only

# Refresh the baseline
agent-browser snapshot --delta --full
```

## Persistent Snapshot Refs (0.38.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.38.0

Refs survive same-document DOM changes. Replaced elements and navigated pages/iframes
invalidate refs without recycling identifiers.

```bash
agent-browser snapshot -i
# @e1 for a div. If the div content changes (React update), @e1 still works.
agent-browser click @e1  # survives DOM mutation, same page
```

## Human-like Pointer Movement (0.38.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.38.0

Session-level input mode with reproducible curved mouse paths. Per-action `--human`
for clicks and drags.

```bash
# Session: all future actions use human-like movement
agent-browser open --input-mode https://cryptoduels.gg
# Or per-action:
agent-browser click @e1 --human
agent-browser drag @e1 @e2 --human
# Mouse move follows curved, human-reproducible paths
```

## Stateful Auth Vault Login (0.38.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.38.0

`auth login --no-navigate` fills an already-prepared login page after verifying origin.

```bash
# Open login page, let user/agent prepare it
agent-browser open https://app.example.com/login
agent-browser snapshot -i

# Fill credentials from auth vault, origin-verified
agent-browser auth login --no-navigate
```

## WebMCP / MCP Tool Catalog (0.36.0+ / 0.41.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.36.0

WebMCP descubre tools expuestas por la página. **0.41.0+**: el MCP tool catalog (`@agent-browser/eve`)
reemplaza las tools escritas a mano, las tools se renombraron y tool args ya no pueden setear
global flags.

### WebMCP (página expone tools)

```bash
# Habilitado por defecto para Chrome gestionado localmente
agent-browser open https://cryptoduels.gg
# Las respuestas de navegación anuncian WebMCP tools disponibles

# 0.38.0+: WebMCP catalog updates appear in browser responses automatically
# Catalog changes broadcast concise summaries; full schemas still opt-in

# Deshabilitar si no se necesita
agent-browser open --no-webmcp https://cryptoduels.gg
# O via env:
AGENT_BROWSER_NO_WEBMCP=1 agent-browser open https://cryptoduels.gg
```

Características WebMCP:
- **Frame-aware tool selection**: selecciona tools por frame específico
- **Detached results y cancellation**: resultados independientes del ciclo de vida de la página
- **Opt-in MCP tool profile**: controla qué tools se exponen
- **WebMCP availability output**: respuestas de navegación incluyen metadata de tools permitidos
- **Generation skill**: ayuda a agentes a exponer workflows existentes como page tools validados

> **CryptoDuels**: relevante para QA automatizado donde la página expone actions internas
> (e.g. mock de wallet connection para tests). Deshabilitar con `--no-webmcp` si
> genera ruido en el output.

**0.44.0+**: `agent-browser webmcp invoke <tool> [args]` ejecuta un tool WebMCP expuesto
por la página directamente por CLI. → https://github.com/vercel-labs/agent-browser/releases/tag/v0.44.0

### MCP Tool Catalog (0.41.0+, `@agent-browser/eve`)

Tools del MCP catalog (reemplazan a WebMCP para browser control). Catalog generado
en `@agent-browser/sandbox/mcp-tools.json`.

- Tools renombrados respecto a versiones anteriores
- Tool arguments son stateless (no set global flags)
- Requiere eve ≥ 0.84.0
- Para ver herramientas disponibles: `agent-browser mcp list`

## Tabs (0.26.0+ — IDs estables) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.26.0

Tabs tienen IDs estables tipo `t1`, `t2`, `t3` que no cambian. También se pueden
asignar labels memorables.

```bash
agent-browser tab                          # listar tabs
agent-browser tab new [url]                # nueva pestaña
agent-browser tab new --label docs [url]   # con label memorable
agent-browser tab t1                       # cambiar a tab por id
agent-browser tab docs                     # cambiar por label
agent-browser tab close t1                 # cerrar tab
agent-browser tab close docs               # cerrar por label
```

> **IMPORTANTE**: IDs son strings con prefijo `t`. No se aceptan enteros puros
> (`tab 2` da error). Labels nunca se auto-generan ni se reescriben.
> **0.37.0+**: Nuevas pestañas (`tab new` o clicks en página) heredan headers, credentials,
> user agent, locale, timezone, geolocation, offline mode, routes, color scheme e init scripts
> de la sesión activa antes de la primera navegación → https://github.com/vercel-labs/agent-browser/releases/tag/v0.37.0

## Doctor (0.26.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.26.0

```bash
agent-browser doctor                   # diagnóstico del entorno
agent-browser doctor --fix             # reparaciones opt-in (reinstalar Chrome, limpiar estado)
agent-browser doctor --offline --quick # sin probes de red, sin test de lanzamiento
agent-browser doctor --json            # salida estructurada
```

Verifica: ambiente, Chrome, estado del daemon, archivos de config, providers,
red, y lanza un test headless. Limpia archivos stale de daemon automáticamente.

> **0.34.0**: `agent-browser doctor` ya no se cuelga en Chrome version detection en Windows — lee la tabla de recursos del ejecutable sin lanzar Chrome. En otras plataformas, el subprocess de version se acota con deadline + kill + reap.

## Obscura Engine (0.39.0+, experimental) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.39.0

Alternativa experimental a Chrome/Chromium. Se lanza y limpia localmente como Chrome,
con soporte CLI y MCP. Tiene lagunas de accesibilidad y renderizado conocidas.

```bash
# Lanzar con motor Obscura (en vez de Chrome)
agent-browser open --engine obscura https://cryptoduels.gg
# Ver docs: agent-browser docs obscura
```

**Recomendación CryptoDuels**: Usar Chrome (default) para QA visual y smoke tests.
Obscura puede servir para pruebas funcionales donde la renderización pixel-perfect
no es crítica, pero no reemplaza Chrome para verificación visual o a11y audits.

**Firefox (0.45.0+, estable)** — `agent-browser open --engine firefox https://cryptoduels.gg`.
Segundo navegador de verdad sin extraer Chrome. En CryptoDuels entra por dos casos:
(1) widgets de wallet (TantoEmbeddedWidget) y modales de Ronin que el usuario abre en
Firefox: los fixes de `frame` cross-origin y de `screenshot --annotate` dentro de iframes
del 0.45.0 cubren ese tramo, que antes era inabordable; (2) verificación rápida de que una
región visual no depende del rendering de Blink. No reemplaza Chrome para a11y audits
(`a11y` sigue siendo axe-core sobre Chrome ni el default de la skill).
→ https://github.com/vercel-labs/agent-browser/releases/tag/v0.45.0

## Private CA Trust for CLI HTTPS (0.39.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.39.0

Certificados CA privados para requests HTTPS desde CLI (read, install, upgrade, doctor).
Certificate verification **nunca se desactiva**.

```bash
# CA PEM explícito
agent-browser read --ca-cert /path/to/ca.pem https://intranet.internal

# Trust store del SO (0.39.0+)
agent-browser read --use-system-ca https://corp.example.com

# Env var fallback
SSL_CERT_FILE=/path/to/ca.pem agent-browser read https://intranet.internal
```

Aplica a `read`, `install`, `upgrade` y `doctor` en TODAS las plataformas.

## Conectar al navegador real del usuario (MÉTODO VERIFICADO)

Método probado y funcional. **Nota**: 0.25.5 cambió auto-connect para preferir
DevToolsActivePort websocket path sobre HTTP discovery (más fiable en Windows).
0.23.1 añadió auto-dismissal de `alert()` y `beforeunload` (ya no bloquean el agent).

### Paso 1 — Lanzar Chrome con CDP habilitado

El usuario ejecuta esto en **PowerShell** (no Git Bash):

```powershell
Start-Process "C:\Program Files\Google\Chrome\Application\chrome.exe" -ArgumentList "--remote-debugging-port=9222","--remote-allow-origins=*","--user-data-dir=%LOCALAPPDATA%\Google\Chrome\User Data\agent-browser-debug","http://localhost:3000"
```

Esto abre una instancia de Chrome separada (perfil dedicado, no toca el Chrome normal)
con CDP activo en puerto 9222. El usuario ve y controla el mismo navegador.

### Paso 2 — Verificar que el puerto está activo

```powershell
netstat -ano | findstr 9222
# Debe mostrar: TCP 127.0.0.1:9222 ... LISTENING
```

### Paso 3 — Conectar agent-browser desde Git Bash / Claude Code

```bash
agent-browser --cdp 9222 get url                    # verificar conexión
agent-browser --cdp 9222 open http://localhost:3000  # navegar
agent-browser --cdp 9222 snapshot -i                 # snapshot interactivos
agent-browser --cdp 9222 click @e1                   # interactuar
agent-browser --cdp 9222 screenshot page.png         # captura
```

Todos los comandos requieren `--cdp 9222`. El usuario ve cada acción en tiempo real
en su Chrome.

> **0.23.1+**: Pestañas externas (abiertas por otro CDP client) aparecen en `tab list`.
> **0.22.1+**: Query params en `--cdp` URLs se preservan (antes se perdían).
> **0.26.0+**: Stale daemon tras upgrade se detecta y auto-reinicia (.version sidecar).

### Troubleshooting

| Problema | Causa | Solución |
|----------|-------|----------|
| `Target closed: CDP session <id> detached` | La pestaña se cerró mientras el comando corría (p.ej. `window.close()`) — desde 0.43.0 falla al instante en vez de esperar al timeout | `agent-browser tab` y volver a una pestaña viva; re-snapshot |
| `Timeout connecting to CDP at 127.0.0.1:9222` | Chrome no se lanzó con `--remote-debugging-port` | Cerrar Chrome y relanzar con el comando de Paso 1 |
| `Port 9222 not found` en netstat | El flag no se aplicó (comando truncado) | Copiar el comando completo en una línea, usar `Start-Process` |
| `& "C:\Program..."` no funciona en Git Bash | Sintaxis PowerShell | Usar PowerShell, no Git Bash, para lanzar Chrome |
| Chrome abre pero sin CDP | `--user-data-dir` apunta a perfil existente con Chrome ya abierto | Cerrar TODAS las instancias de Chrome antes de lanzar |

### --auto-connect (alternativa)

Descubre Chrome corriendo sin especificar puerto. Menos fiable en Windows.

```bash
agent-browser --auto-connect open https://cryptoduels.gg
# o via env:
AGENT_BROWSER_AUTO_CONNECT=1 agent-browser snapshot
```

**0.39.0**: Ahora espera hasta 30s mientras Chrome 144+ muestra el prompt de
remote-debugging, evitando prompts repetidos o el error "No running Chrome
instance found" → https://github.com/vercel-labs/agent-browser/releases/tag/v0.39.0

Solo funciona si Chrome se lanzó con `--remote-debugging-port`. Si Chrome se abrió
normalmente (doble click), auto-connect no encontrará CDP y fallará.

## Material de referencia

El contenido de profundidad de este documento vive en [`references/conectar-a-pestanas-reales-del-usuario.md`](references/conectar-a-pestanas-reales-del-usuario.md): Conectar a pestañas reales del usuario, Viewport y Dispositivos, Sesiones y Estado, Diff y Comparación Visual, Variables de Entorno Clave, --pin-tab: Session-to-Tab Binding (0.34.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.34.0, Remote Agent Browser (0.34.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.34.0, Variables de Stream (0.33.2+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.33.2, Seguridad (0.24.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.24.0, QA Patterns para CryptoDuels, Playwright como Alternativa (1.65.1) → https://playwright.dev/docs/getting-started-mcp, Anti-Patrones, Mapa de Contenido, Mapa de Decisiones: agent-browser vs Playwright, Referencia de Cambios por Versión.
