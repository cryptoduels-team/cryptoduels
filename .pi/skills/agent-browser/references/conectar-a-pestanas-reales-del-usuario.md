# agent-browser — material de referencia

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

**Versión de axe-core embebida** — el output cambia entre parches, así que interpreta los conteos
contra la versión correcta:

- **4.14.0** (2026-10-05): activa por defecto `label-content-name-mismatch` (un botón con texto
  visible distinto de su nombre accesible pasa a fallar) y añade tags EN 301 549 v4 a `target-size`;
  runs 20-40% más rápidos. → https://github.com/dequelabs/axe-core/releases/tag/v4.14.0
- **4.14.1** (2026-11-16): corrige el cálculo de `color-contrast` y `target-size` con elementos
  `position: absolute`/`fixed`, y `meta-viewport-scale` reporta `user-scalable`/`maximum-scale`
  inválidos. Afecta a CryptoDuels directamente: los overlays de modal del duelo y la barra inferior
  fija usan posicionamiento absoluto/fijo, así que con 4.14.0 salían falsos positivos de contraste y
  de tamaño de target. → https://github.com/dequelabs/axe-core/releases/tag/v4.14.1

El repo fija `@axe-core/playwright ^4.14.0` en `apps/web/package.json`; `agent-browser a11y` trae su
propia copia, así que el conteo de un `a11y` nativo y el de un test `@axe-core/playwright` pueden
diferir en un parche aunque la página sea la misma.

## Playwright como Alternativa (1.65.1) → https://playwright.dev/docs/getting-started-mcp
→ https://github.com/microsoft/playwright/releases/tag/v1.65.1

Playwright 1.65.1 (latest stable, 2026-11-13) embute MCP server y `playwright-cli` como CLI nativa para coding agents. Project pin del repo: `@playwright/test 1.65.0` en `apps/web/package.json` (un patch por detrás). 1.65.1 es solo bugfixes: clase decorada con campo `static` bajo `useDefineForClassFields: false` y ubicación de tests con columna desfasada bajo Bun 1.4.4. 1.65.0 (2026-11-05) dejó de soportar Node 20 (solo 22/24/26) y sus imágenes Docker pasan a Node 26.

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
# --shuffle (1.64.0) — ejecutar tests en orden aleatorio para detectar flakiness dependiente del orden → https://github.com/microsoft/playwright/releases/tag/v1.64.0
# testProject.default (1.64.0) — mantener un project en config sin ejecutarlo por defecto → https://github.com/microsoft/playwright/releases/tag/v1.64.0
# Better videos (1.64.0) — fps option, style option para decorations, VP9 encoding (mejor calidad, menor CPU) → https://github.com/microsoft/playwright/releases/tag/v1.64.0
# fontSize option deprecated in video style → use --style instead (1.64.0) → https://github.com/microsoft/playwright/releases/tag/v1.64.0
# WebMCP API: page.webmcp y frame.webmcp — acceso a herramientas registradas por la página (1.64.0) → https://github.com/microsoft/playwright/releases/tag/v1.64.0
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
| 0.45.0+ | Engine **Firefox** vía WebDriver BiDi (`--engine firefox`, Firefox 150+), Firefox attach mode, fixes de iframe targeting/snapshots (`frame` cross-origin, `eval`/`console`/`--annotate` dentro del frame), keyboard chords correctos (Alt/Ctrl/Meta sin texto imprimible), fixes de saved flows (host rules, `--limit`) | https://github.com/vercel-labs/agent-browser/releases/tag/v0.45.0 |
| 0.44.0+ | Hardening de seguridad (stream same-origin+loopback, WS Origin==Host, MCP args no se leen como flags, allowlist vacía = error, session locks owner-only), `webmcp invoke`, provider Ladybird, `tab keep live/throttled/frozen`, right/middle-click + modificadores, flags desconocidos rechazados, refs stale `no longer loaded`, stable error codes en form commands | https://github.com/vercel-labs/agent-browser/releases/tag/v0.44.0 |
| 0.43.0+ | Snapshot hints (icono/testid/nombre/fila para controles con nombre vacío o compartido), skill `modern-web-guidance`, binarios nativos por plataforma, `Target closed` en vez de timeout sobre pestaña cerrada, recording con device scale emulado a densidad completa | https://github.com/vercel-labs/agent-browser/releases/tag/v0.43.0 |
| 0.42.0+ | Saved flows experimentales (`open --capture flow`, `flow save`, `flow run`), Node 22 mínimo, la skill core pasa a preferir snapshot sobre screenshot | https://github.com/vercel-labs/agent-browser/releases/tag/v0.42.0 |
| 0.41.2+ | `skills get <name> --ref <ref>` (referencias por partes), Chrome security warnings (`AGENT_BROWSER_NO_VERSION_CHECK=1`) | https://github.com/vercel-labs/agent-browser/releases/tag/v0.41.2 |
| 0.41.0+ | **BREAKING** MCP tool catalog en `@agent-browser/eve` (renombres), rechazo de global flags en tool args, `mcp call <tool> '<json>'`, `@agent-browser/sandbox/mcp-tools.json` | https://github.com/vercel-labs/agent-browser/releases/tag/v0.41.0 |
| 0.40.0+ | **BREAKING** `@agent-browser/eve` exige eve ≥ 0.84.0, `batch --omit-command`, un MCP server por Vercel Sandbox | https://github.com/vercel-labs/agent-browser/releases/tag/v0.40.0 |
| 0.38.1+ | Recording cursor/mouse timing fix (#1869) | https://github.com/vercel-labs/agent-browser/releases/tag/v0.38.1 |
| 0.38.0+ | Conditional screenshots (`--if-changed`, `--threshold`), snapshot deltas (`--delta`), persistent snapshot refs, human-like pointer movement (`--input-mode`, `--human`), recording `--cursor` + `--contact-sheet`, stateful auth vault login (`--no-navigate`), WebMCP catalog updates in responses | https://github.com/vercel-labs/agent-browser/releases/tag/v0.38.0 |
| 0.37.1+ | Windows headless Chrome desktop artifacts fix via private desktop isolation (#1498) | https://github.com/vercel-labs/agent-browser/releases/tag/v0.37.1 |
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
