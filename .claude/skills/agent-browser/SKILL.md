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

CLI by Vercel Labs for AI-driven browser control. Rust daemon + direct CDP —
no Node.js, no Playwright overhead. ~93% less context than Playwright MCP.

## Instalación (Windows 11 + pnpm)

pnpm tiene un bug con `PNPM_HOME` en Git Bash en Windows. Instalar via npx
o npm directamente:

```bash
# Opción 1: npx (sin instalación global)
npx agent-browser install    # descarga Chrome for Testing
npx agent-browser snapshot   # funciona sin instalar globalmente

# Opción 2: npm global (funciona en Git Bash)
# NOTA: el hook del proyecto bloquea npm install -g
# Instalar desde PowerShell externo:
#   npm install -g agent-browser
#   agent-browser install

# Opción 3: desde fuente (requiere Rust)
git clone https://github.com/vercel-labs/agent-browser
cd agent-browser && pnpm install && pnpm build && pnpm build:native
pnpm link --global
```

**Gotcha Windows**: El binario nativo (`agent-browser-win32-x64.exe`) existe
en `%APPDATA%\npm\node_modules\agent-browser\bin\` pero Git Bash puede no
resolverlo. Si falla, usar CMD/PowerShell para el primer `agent-browser install`,
luego funciona desde Git Bash.

Integración Claude Code (añadir a `.claude/skills/`):
```bash
# Ya tienes esta skill — no necesitas nada más
```

## Flujo Core (obligatorio memorizarlo)

```
open → snapshot → interact → re-snapshot → interact → ...
```

Refs (`@e1`, `@e2`...) se **invalidan** tras navegación o cambios del DOM.
Siempre re-snapshot antes de usar refs nuevos.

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
agent-browser back / forward / reload
agent-browser close                    # cierra daemon

# Snapshot (accesibility tree + refs)
agent-browser snapshot -i              # interactivos solamente
agent-browser snapshot -s "#selector"  # scope a selector CSS
agent-browser snapshot -i -c -d 3     # compact, profundidad 3

# Interacción
agent-browser click @e1
agent-browser fill @e2 "texto"         # clear + type
agent-browser type @e2 "texto"         # type sin clear
agent-browser press Enter
agent-browser press Control+a
agent-browser scroll down 500
agent-browser hover @e3
agent-browser select @e4 "option"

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

# JavaScript
agent-browser eval 'document.title'
agent-browser eval --stdin <<'EOF'
  JSON.stringify([...document.querySelectorAll('a')].map(a => a.href))
EOF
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

## --auto-connect (Windows: bug conocido)

Descubre Chrome corriendo sin especificar puerto.

```bash
agent-browser --auto-connect open https://cryptoduels.gg
# o via env:
AGENT_BROWSER_AUTO_CONNECT=1 agent-browser snapshot
```

**Bug #835 (Windows 11, v0.20.10)** — RESUELTO en PR #840 (16 Mar 2026):
- Error: `CDP WebSocket connect failed: IO error: ... (os error 10061)`
- Causa: stale `DevToolsActivePort`, errores Windows no incluidos en retry
- Fix: actualizar a versión post-PR #840 (`agent-browser upgrade`)
- Workaround temporal: `agent-browser close` antes de cada sesión

**Alternativa más fiable en Windows**: usar `--cdp` con puerto explícito:

```powershell
# PowerShell — lanzar Chrome con debugging dedicado
$profile = "$env:LOCALAPPDATA\Google\Chrome\User Data\agent-browser-debug"
New-Item -ItemType Directory -Force -Path $profile | Out-Null
& "C:\Program Files\Google\Chrome\Application\chrome.exe" `
  --remote-debugging-port=9222 `
  --remote-allow-origins=* `
  --user-data-dir="$profile" about:blank
```

```bash
# Git Bash — conectar al puerto explícito
agent-browser --cdp 9222 snapshot
agent-browser --cdp 9222 open https://localhost:3000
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

# Sesión persistente (guarda cookies + localStorage)
agent-browser --session-name qa-session open <url>
# Se restaura automáticamente en próximas ejecuciones

# Estado manual
agent-browser state save ./auth.json
agent-browser state load ./auth.json
```

## Diff y Comparación Visual

```bash
# Screenshot baseline → cambio → comparar
agent-browser screenshot --baseline before.png
# ... hacer cambios ...
agent-browser diff screenshot --baseline before.png -t 0.05

# Comparar dos URLs (producción vs staging)
agent-browser diff url https://cryptoduels.gg https://staging.cryptoduels.gg --screenshot

# Snapshot diff (DOM estructural)
agent-browser diff snapshot --baseline before.txt --selector "#app"
```

## Variables de Entorno Clave

| Variable | Valor | Uso |
|----------|-------|-----|
| `AGENT_BROWSER_AUTO_CONNECT` | `1` | Auto-conectar Chrome activo |
| `AGENT_BROWSER_HEADED` | `1` | Mostrar ventana del browser |
| `AGENT_BROWSER_DEFAULT_TIMEOUT` | `30000` | Timeout ms (default: 25000) |
| `AGENT_BROWSER_IDLE_TIMEOUT_MS` | `60000` | Auto-shutdown por inactividad |
| `AGENT_BROWSER_COLOR_SCHEME` | `dark` | Forzar dark mode |
| `AGENT_BROWSER_ANNOTATE` | `1` | Siempre --annotate en screenshots |
| `AGENT_BROWSER_SCREENSHOT_DIR` | `./qa/screenshots` | Directorio screenshots |
| `AGENT_BROWSER_ALLOWED_DOMAINS` | `cryptoduels.gg,localhost` | Allowlist de dominios |
| `AGENT_BROWSER_MAX_OUTPUT` | `50000` | Limitar output (previene flood) |

## QA Patterns para CryptoDuels

Ver `references/qa-patterns.md` para workflows completos de:
- Smoke test landing → lobby → matchmaking → duelo
- Responsive testing (mobile/tablet/desktop)
- Verificación de accesibilidad
- Comparación visual producción vs staging

## Anti-Patrones

| Anti-patrón | Por qué falla | Corrección |
|-------------|---------------|------------|
| Reutilizar `@e1` tras navegación | Refs se invalidan post-navegación | Re-snapshot siempre |
| `agent-browser wait 5000` | Frágil, lento | `wait --load networkidle` |
| JS complejo inline | Shell quoting rompe el script | `eval --stdin` con heredoc |
| Ignorar `dialog status` | Dialogs bloquean todos los comandos | Check antes de actuar |
| No cerrar daemon | Leaked processes, estado sucio | `agent-browser close` al final |
| `--auto-connect` en Windows <PR#840 | Bug OS error 10061 | Actualizar o usar `--cdp 9222` |
| Usar `npm install -g` en este proyecto | Hook lo bloquea | PowerShell externo o npx |

## Árbol de Decisión: ¿Cuándo usar agent-browser vs alternativas?

```
¿Necesito controlar el browser?
├── Sí: ¿es tarea repetitiva/determinista con selectores estables?
│   └── Sí → Playwright directo (más fiable, ~100% success rate)
│   └── No → agent-browser (resiliente a cambios de UI)
├── Sí: ¿necesito inspección profunda (performance, heap, Lighthouse)?
│   └── Sí → Chrome DevTools MCP (--aunque consume ~17k tokens)
└── No → No necesito agent-browser
```

## Mapa de Contenido

| Archivo | Descripción | Cuándo leer |
|---------|-------------|-------------|
| `references/commands-reference.md` | Catálogo completo de todos los comandos | Buscar un comando específico |
| `references/qa-patterns.md` | Workflows QA para CryptoDuels | Antes de ejecutar smoke tests |
