---
name: agent-browser
description: >
  Browser automation CLI for AI agents via Chrome CDP. Use when running visual
  QA, smoke tests, screenshot verification, responsive testing, or any task
  requiring live browser control. Triggers: agent-browser, ab, screenshot
  annotation, browser automation, visual QA, smoke test, e2e visual check.
scope: root
auto_invoke:
  - "Use agent-browser for browser automation, visual QA, screenshot verification, smoke tests, or responsive testing"
---

# agent-browser

CLI by Vercel Labs for AI-driven browser control. 100% native Rust daemon + direct CDP —
no Node.js, no Playwright overhead. Binary ~7 MB (was 710 MB with Node.js/Playwright).
~93% less context than Playwright MCP.

`npm view agent-browser version` → latest is `0.37.0` (2026-09-08).
Changelog: https://github.com/vercel-labs/agent-browser/releases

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

Integration con Claude Code (añadir a `.opencode/skills/`):
```bash
# Ya tienes esta skill — no necesitas nada más
```

## Flujo Core (obligatorio memorizarlo)

```
open → snapshot → interact → re-snapshot → interact → ...
```

Refs (`@e1`, `@e2`...) se **invalidan** tras navegación o cambios del DOM.
Siempre re-snapshot antes de usar refs nuevos.
> **0.35.1+**: Snapshot diff resetea numeración por diff y invalida refs cross-navegación → https://github.com/vercel-labs/agent-browser/releases/tag/v0.35.1

```bash
agent-browser open https://cryptoduels.gg
agent-browser snapshot -i              # solo elementos interactivos
agent-browser fill @e1 "user@mail.com"
agent-browser click @e2                # botón Submit
agent-browser wait --load networkidle
agent-browser snapshot -i              # re-snapshot post-navegación
```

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
agent-browser snapshot -s "#selector"  # scope a selector CSS
agent-browser snapshot -i -u           # incluye href de links
agent-browser snapshot -i -c -d 3     # compact, profundidad 3

# Interacción
agent-browser click @e1
agent-browser dblclick @e1             # doble click (0.25.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.25.0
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

# El doctor reporta dependencias ffmpeg necesarias
agent-browser doctor
```

Salida: WebM (default) y MP4 documentado. Usa `Page.startScreencast` para motion más suave
y preserva wall-clock timing. Navegación durante grabación limpia refs stale, frame scope,
y estado WebMCP igual que navegación normal.

> **CryptoDuels QA**: útil para grabar sesiones de smoke test (landing → lobby → matchmaking → duelo)
> como evidencia visual reproducible.

## WebMCP (0.36.0+, experimental) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.36.0

Descubre e invoca tools que la página actual expone vía WebMCP (Model Context Protocol sobre web).

```bash
# Habilitado por defecto para Chrome gestionado localmente
agent-browser open https://cryptoduels.gg
# Las respuestas de navegación anuncian WebMCP tools disponibles

# Deshabilitar si no se necesita
agent-browser open --no-webmcp https://cryptoduels.gg
# O via env:
AGENT_BROWSER_NO_WEBMCP=1 agent-browser open https://cryptoduels.gg
```

Características:
- **Frame-aware tool selection**: selecciona tools por frame específico
- **Detached results y cancellation**: resultados independientes del ciclo de vida de la página
- **Opt-in MCP tool profile**: controla qué tools se exponen
- **WebMCP availability output**: respuestas de navegación incluyen metadata de tools permitidos
- **Generation skill**: ayuda a agentes a exponer workflows existentes como page tools validados

> **CryptoDuels**: relevante para QA automatizado donde la página expone actions internas
> (e.g. mock de wallet connection para tests). Deshabilitar con `--no-webmcp` si
> genera ruido en el output.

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

## Conectar al navegador real del usuario (MÉTODO VERIFICADO)

Método probado y funcional. **Nota**: 0.25.5 cambió auto-connect para preferir
DevToolsActivePort websocket path sobre HTTP discovery (más fiable en Windows).
0.23.1 añadió auto-dismissal de `alert()` y `beforeunload` (ya no bloquean el agent).

### Paso 1 — Lanzar Chrome con CDP habilitado

El usuario ejecuta esto en **PowerShell** (no Git Bash):

```powershell
Start-Process "C:\Program Files\Google\Chrome\Application\chrome.exe" -ArgumentList "--remote-debugging-port=9222","--remote-allow-origins=*","--user-data-dir=C:\Users\chris\AppData\Local\Google\Chrome\User Data\agent-browser-debug","http://localhost:3000"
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

Solo funciona si Chrome se lanzó con `--remote-debugging-port`. Si Chrome se abrió
normalmente (doble click), auto-connect no encontrará CDP y fallará.

## Conectar a pestañas reales del usuario

agent-browser se conecta a **UNA sola pestaña**. Cuando usas `open`, navega esa
pestaña — NO abre pestañas nuevas. Si el usuario tiene varias pestañas, agent-browser
toma una (la primera en la lista CDP).

> **0.26.0+**: Tabs tienen IDs estables (`t1`, `t2`, `t3`) y labels memorables.
> El CDP `/json/list` puede mostrar pestañas externas (abiertas por el usuario)
> cuando se usa `--cdp` (0.23.1).

### Listar todas las pestañas

```bash
curl -s http://127.0.0.1:9222/json/list | python3 -c "
import json, sys
tabs = json.load(sys.stdin)
for t in tabs:
    if t.get('type') == 'page':
        print(t['id'][:8] + ' | ' + t['title'][:50] + ' | ' + t['url'][:60])
"
```

Filtrar por `type: "page"` — ignorar iframes, workers, service_workers.

### Cambiar de pestaña

`curl -s http://127.0.0.1:9222/json/activate/{TAB_ID}` activa la pestaña
visualmente, PERO agent-browser sigue conectado a su pestaña original. Para
cambiar realmente:

```bash
# Opción 1: desconectar y reconectar (toma la primera pestaña de la lista)
agent-browser close
agent-browser --cdp 9222 snapshot -i

# Opción 2: navegar la pestaña conectada a la URL deseada
agent-browser --cdp 9222 open "{url_de_la_pestaña_objetivo}"
```

### Leer sin navegar

Usar `eval` y `snapshot` para inspeccionar contenido sin cambiar la página.
**NUNCA** usar `open` en una pestaña que el usuario está usando activamente
salvo que lo pida explícitamente.

```bash
agent-browser --cdp 9222 eval '(function(){ return document.title; })()'
agent-browser --cdp 9222 snapshot -i -c
```

### IIFE obligatorio en eval

Después del primer `eval`, las siguientes llamadas que usen `const`/`let`
fallan con "Identifier already declared". Siempre envolver en IIFE:

```bash
agent-browser --cdp 9222 eval '(function(){ /* tu código */ })()'
agent-browser --cdp 9222 eval '(() => { return document.querySelectorAll("a").length; })()'
```

### Sitios con virtual scroll (X.com, etc.)

X.com usa virtual DOM — solo ~5 tweets en el DOM a la vez. Para leer más:

1. Pedir al usuario que haga scroll manualmente (más fiable)
2. Luego usar `window.scrollTo(0, position)` para recorrer el contenido pre-cargado
3. Selector para tweets: `[data-testid="tweetText"]`
4. Recoger en lotes, deduplicar por primeros 80 caracteres

### Múltiples pestañas con la misma URL

Si el usuario tiene 2 pestañas de `x.com/SomeProfile`, la lista CDP muestra
ambas. Distinguir por título: X.com muestra `"x.com/handle"` vs
`"Full Name (@handle) / X"` dependiendo del estado de la pestaña.

### Workflow práctico completo

```bash
# 1. Listar pestañas para encontrar la que el usuario quiere
curl -s http://127.0.0.1:9222/json/list | python3 -c "
import json, sys
tabs = json.load(sys.stdin)
for t in tabs:
    if t.get('type') == 'page':
        print(t['id'][:8] + ' | ' + t['title'][:50] + ' | ' + t['url'][:60])
"

# 2. Si agent-browser está en la pestaña equivocada, desconectar y reconectar
agent-browser close
agent-browser --cdp 9222 open "{url_de_la_pestaña_objetivo}"

# 3. Leer sin tocar
agent-browser --cdp 9222 eval '(function(){ return document.title; })()'
agent-browser --cdp 9222 snapshot -i -c
```

## Viewport y Dispositivos

```bash
agent-browser set viewport 1920 1080        # desktop
agent-browser set viewport 1280 720
agent-browser set viewport 390 844          # iPhone 14 manual
agent-browser set device "iPhone 14"        # preset completo
agent-browser set device "Pixel 7"
agent-browser set media dark                # dark mode
agent-browser set media light
```

## Sesiones y Estado

```bash
# Sesión aislada (sin persistencia entre reinicios)
agent-browser --session agent1 open <url>
agent-browser session list

# Sesión persistente (guarda cookies + localStorage) — con --restore → https://github.com/vercel-labs/agent-browser/releases/tag/v0.31.0
agent-browser --session myapp --restore open <url>
# --restore auto-save/restore estado de sesión (0.31.0+ improved lifecycle)
# Session-to-tab binding (0.34.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.34.0
agent-browser --session myapp --pin-tab --restore open <url>  # --pin-tab hace binding estricto
# --pin-tab: si el tab se cierra externamente, retorna `tab_gone` en vez de adoptar otro tab

# Sesión con persistencia legacy (nombrada)
agent-browser --session-name qa-session open <url>
# Se restaura automáticamente en próximas ejecuciones

# Autosave periódico mientras el browser está abierto (0.31.2+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.31.2
# AGENT_BROWSER_AUTOSAVE_INTERVAL_MS=30000 (default 30s, 0 = solo al close)

# Estado manual
agent-browser state save ./auth.json
agent-browser state load ./auth.json
agent-browser state list              # listar archivos de estado
agent-browser state show ./auth.json  # resumen de estado
agent-browser state clean --older-than 7  # borrar estados antiguos
```

### Importar auth desde Chrome real (recomendado 0.24.0+)

Usar Chrome profile reuse (`--profile`) para reutilizar login existente:

```bash
agent-browser --profile Default open https://app.example.com
# Copia el perfil Chrome a un dir temporal (snapshot, no modifica original)

# O importar auth desde Chrome en ejecución:
agent-browser --auto-connect state save ./my-auth.json
agent-browser --state ./my-auth.json open https://app.example.com/dashboard
```

### Estado encryption (0.31+)

```bash
# 64-char hex key AES-256-GCM
export AGENT_BROWSER_ENCRYPTION_KEY=<64-char-hex-key>
# Los archivos de estado se encriptan automáticamente al guardar
```

## Diff y Comparación Visual

```bash
# Screenshot baseline → cambio → comparar
agent-browser screenshot --baseline before.png
# ... hacer cambios ...
agent-browser diff screenshot --baseline before.png -t 0.05

# Comparar dos URLs (producción vs staging)
agent-browser diff url https://cryptoduels.gg https://staging.cryptoduels.gg --screenshot
agent-browser diff url https://v1.com https://v2.com --wait-until networkidle --selector "#main"

# Snapshot diff (DOM estructural)
agent-browser diff snapshot --baseline before.txt --selector "#app"
agent-browser diff snapshot --selector "#main" --compact
```

## Variables de Entorno Clave

| Variable | Valor | Uso |
|----------|-------|-----|
| `AGENT_BROWSER_AUTO_CONNECT` | `1` | Auto-conectar Chrome activo |
| `AGENT_BROWSER_HEADED` | `1` | Mostrar ventana del browser |
| `AGENT_BROWSER_DEFAULT_TIMEOUT` | `30000` | Timeout ms (default: 25000) |
| `AGENT_BROWSER_IDLE_TIMEOUT_MS` | `3600000` | Default 1h auto-shutdown por inactividad (0.33.1+). `0` = siempre persistente. Solo afecta headless/cloud, nunca headed real del usuario → https://github.com/vercel-labs/agent-browser/releases/tag/v0.33.1 |
| `AGENT_BROWSER_COLOR_SCHEME` | `dark` | Forzar dark mode |
| `AGENT_BROWSER_ANNOTATE` | `1` | Siempre --annotate en screenshots |
| `AGENT_BROWSER_SCREENSHOT_DIR` | `./qa/screenshots` | Directorio screenshots |
| `AGENT_BROWSER_ALLOWED_DOMAINS` | `cryptoduels.gg,localhost` | Allowlist de dominios |
| `AGENT_BROWSER_MAX_OUTPUT` | `50000` | Limitar output (previene flood) |
| `AGENT_BROWSER_NO_AUTO_DIALOG` | `1` | Desactivar auto-dismiss de alert/beforeunload |
| `AGENT_BROWSER_ENCRYPTION_KEY` | `<hex>` | AES-256-GCM para estado de sesión |
| `AGENT_BROWSER_AUTOSAVE_INTERVAL_MS` | `30000` | Autosave periódico (0 = solo al close) |
| `AGENT_BROWSER_WEBGPU` | `1` | Habilitar WebGPU (0.31.2+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.31.2 |
| `AGENT_BROWSER_CONTENT_BOUNDARIES` | `1` | Delimitadores de output para LLM |
| `AGENT_BROWSER_ENABLE` | `react-devtools` | Init scripts integrados (0.27.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.27.0 |
| `AGENT_BROWSER_STATE_EXPIRE_DAYS` | `30` | Auto-borrar estados antiguos |
| `AGENT_BROWSER_STREAM_QUALITY` | `20` | Calidad de codificación del stream (1-100, default = viewport quality 80). Reduce bandwidth sin perder frames (0.33.2+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.33.2 |
| `AGENT_BROWSER_STREAM_MAX_WIDTH` | `-` | Ancho máximo del stream, default = viewport |
| `AGENT_BROWSER_STREAM_MAX_HEIGHT` | `-` | Altura máxima del stream, default = viewport |
| `AGENT_BROWSER_NO_WEBMCP` | `1` | Deshabilitar WebMCP (0.36.0+, experimental) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.36.0 |
| `AGENT_BROWSER_CA_CERT` | `<path>` | CA cert PEM/DER para Chromium local (Linux, 0.35.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.35.0 |

## --pin-tab: Session-to-Tab Binding (0.34.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.34.0

Named sessions connected through `--cdp` or `--auto-connect` now remember their CDP target across commands and daemon restarts. Use `--pin-tab` to make the binding strict so a tab closed externally returns a stable `tab_gone` error instead of silently adopting a neighboring tab.

```bash
# Pin session to tab — stable CDP target across restarts
agent-browser --session qa --pin-tab --cdp 9222 open https://cryptoduels.gg
# On next command, re-attaches to same CDP target
agent-browser --session qa snapshot -i
```

JSON output includes `data.targetId` and optional sanitized `data.lastUrl`. This prevents the parallel session tab-hijacking bug fixed in 0.34.0.

> **Recovery data**: JSON output includes `data.targetId` and `data.lastUrl`; batch exposes recovery data under `result` for all sessions in parallel, not just pinned ones.

## Remote Agent Browser (0.34.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.34.0

Provider guide for running agent-browser remotely (Vercel infrastructure). Covers authentication, disposable sessions, stable sessions, custom VCR images, snapshots, live-view URLs, and connecting via `--provider`. Useful for headless CI/CD, multi-user shared Chrome instances, and sandboxed environments.

## Variables de Stream (0.33.2+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.33.2

El stream server ahora soporta encoding configurable y per-client config:

```bash
# Calidad de streaming (afecta bandwidth, no frame rate)
AGENT_BROWSER_STREAM_QUALITY=20       # 20 = ~9-25 KB/frame vs 54 KB a quality 80
AGENT_BROWSER_STREAM_MAX_WIDTH=640    # Downscaled a 640px ancho
AGENT_BROWSER_STREAM_MAX_HEIGHT=360   # Downscaled a 360px alto

# Per-client config (en connection URL del stream)
?maxFps=10&pacing=ack    # Cap 10 FPS + ack pacing opt-in
```

`metadata.timestamp` ahora muestra epoch milliseconds reales (antes siempre 0). Frame delivery es latest-wins: solo se envía el frame más nuevo, los intermedios se skippean.

## Seguridad (0.24.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.24.0

agent-browser incluye features de seguridad para despliegues de agentes AI:

| Feature | Flag / Env | Uso |
|---------|------------|-----|
| **Domain allowlist** | `--allowed-domains` | Restringir navegación a dominios confiables; bloquea WebRTC, sub-resources, WS |
| **Content boundaries** | `--content-boundaries` | Envolver output de página en delimitadores para LLM safety |
| **Output length limits** | `--max-output` | Prevenir context flooding |
| **Action policy** | `--action-policy <path>` | Gatear acciones destructivas con archivo JSON |
| **Action confirmation** | `--confirm-actions eval,download` | Requerir aprobación para acciones sensibles |
| **Auth vault** | `auth save/login` | Almacenar credenciales encriptadas localmente |
| **Plugin system** | `plugin add/run` | Extender con plugins out-of-process, capability-scoped |

> **WebRTC containment**: Cuando `--allowed-domains` está activo, las conexiones peer
> WebRTC (STUN, TURN, DNS) se deshabilitan para prevenir bypass de HTTP interception.
> **0.32.0+**: Security hardening — domain allowlists bloquean WebRTC bypasses → https://github.com/vercel-labs/agent-browser/releases/tag/v0.32.0
> **0.32.2+**: Eve extension actualizada a 0.25.1 (mejor interception coverage) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.32.2
> **0.35.2+**: Dashboard origin validation hardening — DNS rebinding defense, form/header smuggling, cross-origin request protection, HTTPS allowlisting con token auth → https://github.com/vercel-labs/agent-browser/releases/tag/v0.35.2

## QA Patterns para CryptoDuels

- Smoke test landing → lobby → matchmaking → duelo
- Responsive testing (mobile/tablet/desktop) → https://playwright.dev/docs/test-components
- Verificación de accesibilidad — `agent-browser a11y` (0.33.0+, axe-core WCAG)
- Comparación visual producción vs staging

### WCAG Accessibility Audit (0.33.0+) → https://github.com/vercel-labs/agent-browser/releases/tag/v0.33.0

Nuevo comando nativo con axe-core — reemplaza auditorías manuales:

```bash
# Audit completo WCAG AA
agent-browser a11y https://cryptoduels.gg

# WCAG AAA + tags específicos
agent-browser a11y https://cryptoduels.gg --tags wcag-aa,wcag-aaa

# Scope a sección específica
agent-browser a11y https://cryptoduels.gg/duel/123 --selector "#duel-content"

# Incluir iframes (widgets, embeds)
agent-browser a11y https://cryptoduels.gg --iframes

# JSON para parsing programático (CI/CD)
agent-browser a11y https://cryptoduels.gg --json > a11y-report.json
```

## Playwright como Alternativa (1.63.0) → https://playwright.dev/docs/getting-started-mcp
→ https://github.com/microsoft/playwright/releases/tag/v1.63.0

Playwright 1.63.0 embute MCP server y `playwright-cli` como CLI nativa para coding agents.

```bash
# Playwright MCP (bundles con Playwright 1.62.0+)
npx playwright mcp                        # lanza MCP server

# Playwright CLI (bundles con Playwright 1.62.0+) → https://playwright.dev/docs/getting-started-cli
npm install -g @playwright/cli@latest
playwright-cli open https://cryptoduels.gg
playwright-cli snapshot
playwright-cli screenshot
playwright-cli install --skills           # instalar skills para Claude Code / Copilot

# Playwright API features relevantes para QA → https://playwright.dev
# browser.bind() (1.59.0) — expone browser para conectar multiples clients → https://playwright.dev/docs/api/class-browser#browser-bind
# screencast (1.59.0) — video recording, action annotations, agentic receipts → https://playwright.dev/docs/api/class-page#page-screencast
# locator.drop() (1.60.0) — drag-and-drop para testing upload zones → https://playwright.dev/docs/api/class-locator#locator-drop
# test.abort() (1.60.0) — abortar test desde fixture → https://playwright.dev/docs/api/class-test#test-abort
# AbortSignal (1.62.0) — cancelar operaciones y assertions → https://playwright.dev/docs/api/class-timeoutoptions#signal
# WebP screenshots (1.62.0) — compresión lossless/lossy en screenshots → https://playwright.dev/docs/api/class-page#page-screenshot
# Component testing stories (1.62.0) — mount stories por ID → https://playwright.dev/docs/test-components
# Test locks (1.63.0) — tests con resource compartido se ejecutan secuencialmente → https://playwright.dev/docs/test-parallel#test-locks
# frameLocator() cross-frame (1.63.0) — localizar en cualquier frame sin selector → https://playwright.dev/docs/api/class-page#page-frame-locator
# locator.visible() (1.63.0) — reemplaza :visible CSS pseudo-class → https://playwright.dev/docs/api/class-locator#locator-visible
# ariaSnapshotJSON() (1.63.0) — snapshot aria como JSON en vez de YAML → https://playwright.dev/docs/api/class-locator#locator-aria-snapshot-json
# Perfetto reporter (1.63.0) — trace timeline para Perfetto UI → https://playwright.dev/docs/test-reporters#perfetto-reporter
```

## Anti-Patrones

| Anti-patrón | Por qué falla | Corrección |
|-------------|---------------|------------|
| Reutilizar `@e1` tras navegación | Refs se invalidan post-navegación | Re-snapshot siempre |
| `agent-browser wait 5000` | Frágil, lento | `wait --load networkidle` |
| JS complejo inline | Shell quoting rompe el script | `eval --stdin` con heredoc |
| Ignorar `dialog status` | Dialogs bloquean todos los comandos | Check antes de actuar |
| No cerrar daemon | Leaked processes, estado sucio | `agent-browser close` al final |
| `--auto-connect` en Windows <PR#840 | Bug OS error 10061 | Actualizar (0.25.5+ fija CDP discovery) |
| Usar `npm install -g` en este proyecto | Hook lo bloquea | PowerShell externo o npx |
| `curl .../json/close/{ID}` en pestaña del usuario | Cierra la pestaña PERMANENTEMENTE | NUNCA cerrar pestañas del usuario — solo `agent-browser close` |
| `open` en pestaña activa del usuario | Navega y pierde lo que el usuario estaba viendo | Usar `eval` / `snapshot` para leer sin navegar |
| `eval` con `const`/`let` sin IIFE | "Identifier already declared" en 2do+ eval | Envolver SIEMPRE en `(function(){ ... })()` |
| `npx agent-browser` | Warnings por npm + overhead | Usar `agent-browser` directo (global) |
| Usar `tab 2` para cambiar de pestaña | 0.26.0+ usa IDs estables `t1`, `t2` (enteros puros rechazados) | `agent-browser tab t2` |
| Esperar alert() manualmente | 0.23.1+ acepta alert/beforeunload AUTOMATICAMENTE | No es necesario manejarlos |
| Ignorar `--ignore-https-errors` en dev | TLS errors en self-signed certs (0.24.1+ fija flag) | Usar `--ignore-https-errors` |
| No usar `--pin-tab` en sesiones compartidas | 0.34.0+ sessions en paralelo pueden secuestrar tabs | Named sessions con `--cdp` siempre usar `--pin-tab` |
| No configurar `AGENT_BROWSER_IDLE_TIMEOUT_MS=0` | 0.33.1+ default 1h auto-shutdown; sin este flag integrations sin `close()` leak Chrome | Si el daemon debe persistir indefinidamente, set `0` |

## Mapa de Contenido

| Archivo | Descripción | Cuándo leer |
|---------|-------------|-------------|
| `references/commands-reference.md` | Catálogo completo de todos los comandos | Buscar un comando específico |
| `references/qa-patterns.md` | Workflows QA para CryptoDuels | Antes de ejecutar smoke tests |

## Mapa de Decisiones: agent-browser vs Playwright

```
¿Necesito controlar el browser?
├── Sí: ¿es tarea repetitiva/determinista con selectores estables?
│   └── Sí → Playwright directo (más fiable, ~100% success rate, scripts programáticos)
│   └── No → agent-browser (resiliente a cambios de UI, token-efficient, CDP directo)
├── Sí: ¿necesito screencast/video receipts para evidencias de agente?
│   └── Sí → Playwright screencast API (1.59.0+, https://playwright.dev/docs/api/class-page#page-screencast)
├── Sí: ¿necesito component testing con stories y galleries?
│   └── Sí → Playwright component testing (1.62.0+, https://playwright.dev/docs/test-components)
├── Sí: ¿necesito inspección profunda (performance, heap, Lighthouse)?
│   └── Sí → Chrome DevTools MCP (consume ~17k tokens)
└── No → No necesito agent-browser
```

## Referencia de Cambios por Versión

| Versión | Cambio clave |
|---------|-------------|
| 0.37.0+ | Video recording 30fps (`record start/restart`, `--fps 1-60`, WebM/MP4), WebMCP availability output, session setup inheritance for new tabs (headers, credentials, UA, locale, timezone, geolocation, routes, init scripts) | https://github.com/vercel-labs/agent-browser/releases/tag/v0.37.0 |
| 0.36.0+ | Experimental WebMCP support — discover/invoke page tools, frame-aware selection, opt-in tool profile, generation skill | https://github.com/vercel-labs/agent-browser/releases/tag/v0.36.0 |
| 0.35.2+ | Dashboard origin validation hardening — DNS rebinding defense, form/header smuggling, cross-origin protection, HTTPS allowlisting + token auth | https://github.com/vercel-labs/agent-browser/releases/tag/v0.35.2 |
| 0.35.1+ | Windows ARM64 native launcher fix (prefer ARM64, fallback x64 emulation), stream URL tracking, snapshot diff refs reset per diff | https://github.com/vercel-labs/agent-browser/releases/tag/v0.35.1 |
| 0.35.0+ | Private proxy CA trust for locally launched Chromium on Linux (`--ca-cert <path>`) | https://github.com/vercel-labs/agent-browser/releases/tag/v0.35.0 |
| 0.34.0+ | Persistent session-to-tab binding for shared Chrome sessions (`--pin-tab`), parallel sessions stop tab hijacking, Remote Agent Browser provider guide (Vercel auth, disposable/stable sessions, custom VCR images), doctor Windows version detection fix | https://github.com/vercel-labs/agent-browser/releases/tag/v0.34.0 |
| 0.33.2+ | Stream server improvements: input priority, per-client maxfps/pacing config, configurable stream quality (`AGENT_BROWSER_STREAM_QUALITY`, `AGENT_BROWSER_STREAM_MAX_WIDTH/HEIGHT`), latest-wins frame delivery, keyboard input fix over stream, click latency fix behind mouse movement | https://github.com/vercel-labs/agent-browser/releases/tag/v0.33.2 |
| 0.33.1+ | **Default idle timeout 1 hour** (`AGENT_BROWSER_IDLE_TIMEOUT_MS=0` to disable), tab recovery for Memory Saver-discarded tabs, a11y selector errors report clean CSS selector errors | https://github.com/vercel-labs/agent-browser/releases/tag/v0.33.1 |
| 0.33.0+ | `agent-browser a11y` — axe-core WCAG audits, tag filtering, selector scoping, iframe-aware, MCP tool | https://github.com/vercel-labs/agent-browser/releases/tag/v0.33.0 |
| 0.32.4+ | `find role` improved (implicit ARIA roles, case-insensitive substring), element-not-found preserves locator detail | https://github.com/vercel-labs/agent-browser/releases/tag/v0.32.4 |
| 0.32.3+ | HAR response body capture configurable, derive-client skill (API client gen from HAR) | https://github.com/vercel-labs/agent-browser/releases/tag/v0.32.3 |
| 0.32.2+ | Eve extension 0.25.1 | https://github.com/vercel-labs/agent-browser/releases/tag/v0.32.2 |
| 0.32.0+ | Security hardening — domain allowlist WebRTC bypass blocking, eve extension | https://github.com/vercel-labs/agent-browser/releases/tag/v0.32.0 |
| 0.31.2+ | WebGPU launch preset, autosave periódico | https://github.com/vercel-labs/agent-browser/releases/tag/v0.31.2 |
| 0.31.0+ | restore workflow, stable session IDs, autosave | https://github.com/vercel-labs/agent-browser/releases/tag/v0.31.0 |
| 0.30.0+ | URL wait glob patterns (`**/lobby`) | https://github.com/vercel-labs/agent-browser/releases/tag/v0.30.0 |
| 0.30.0+ | `agent-browser read` command (texto agent-amigable) | https://github.com/vercel-labs/agent-browser/releases/tag/v0.30.0 |
| 0.29.0+ | `keyboard type`/`inserttext` sin selector, sandbox package | https://github.com/vercel-labs/agent-browser/releases/tag/v0.29.0 |
| 0.28.0+ | MCP server, plugin system | https://github.com/vercel-labs/agent-browser/releases/tag/v0.28.0 |
| 0.27.3+ | Windows ARM64 fallback a x64 | https://github.com/vercel-labs/agent-browser/releases/tag/v0.27.3 |
| 0.27.2+ | Click reliability fix, frame-scoped selectors, warmup 150ms→1ms | https://github.com/vercel-labs/agent-browser/releases/tag/v0.27.2 |
| 0.27.0+ | React introspection, Web Vitals, SPA pushstate, init scripts | https://github.com/vercel-labs/agent-browser/releases/tag/v0.27.0 |
| 0.26.0+ | Stable tab IDs (t1/t2), `--state` bug fix, doctor command, session restore | https://github.com/vercel-labs/agent-browser/releases/tag/v0.26.0 |
| 0.25.5+ | auto-connect CDP websocket path fix | https://github.com/vercel-labs/agent-browser/releases/tag/v0.25.5 |
| 0.25.0+ | AI chat command, `snapshot --urls`, getByRole rewrite, clipboard | https://github.com/vercel-labs/agent-browser/releases/tag/v0.25.0 |
| 0.24.1+ | `--ignore-https-errors` fix, Chrome profile reuse | https://github.com/vercel-labs/agent-browser/releases/tag/v0.24.1 |
| 0.24.0+ | Network route filtering, session cleanup, security features | https://github.com/vercel-labs/agent-browser/releases/tag/v0.24.0 |
| 0.23.4+ | Daemon hang fix (Linux) | https://github.com/vercel-labs/agent-browser/releases/tag/v0.23.4 |
| 0.23.1+ | Auto-dismiss alert/beforeunload, external tabs in CDP mode | https://github.com/vercel-labs/agent-browser/releases/tag/v0.23.1 |
| 0.23.0+ | Observability dashboard, `close --all` | https://github.com/vercel-labs/agent-browser/releases/tag/v0.23.0 |
| 0.22.3+ | Re-apply download behavior, zombie Chrome detection | https://github.com/vercel-labs/agent-browser/releases/tag/v0.22.3 |
| 0.22.0+ | Breaking: snapshot `-C` deprecated, interactivos por defecto; network routes, iframes | https://github.com/vercel-labs/agent-browser/releases/tag/v0.22.0 |
| 0.20.0+ | 100% native Rust (no Node.js), install ~7 MB, warmup ~1 ms | https://github.com/vercel-labs/agent-browser/releases/tag/v0.20.0 |