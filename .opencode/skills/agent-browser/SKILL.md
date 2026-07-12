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

**OBLIGATORIO: instalación global** — `npx agent-browser` lee `.npmrc` del proyecto
y lanza 5 warnings por cada invocación (pnpm keys que npm no entiende). Además,
npx tarda 3-5s por comando vs 0.3s con el binario global.

```powershell
# Instalar desde PowerShell (el hook del proyecto bloquea npm install -g en Git Bash)
npm install -g agent-browser
```

```bash
# En Git Bash / Claude Code: agregar npm global al PATH
export PATH="$PATH:/c/Users/chris/AppData/Roaming/npm"

# Verificar (debe responder en <0.5s sin warnings)
agent-browser --version
```

**NUNCA usar `npx agent-browser`** — siempre `agent-browser` directo.

**Gotcha Windows**: El binario nativo (`agent-browser-win32-x64.exe`) existe
en `%APPDATA%\npm\node_modules\agent-browser\bin\` pero Git Bash puede no
resolverlo. Si falla, usar CMD/PowerShell para el primer `agent-browser install`,
luego funciona desde Git Bash.

Integración Claude Code (añadir a `.opencode/skills/`):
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

## Conectar al navegador real del usuario (MÉTODO VERIFICADO)

Método probado y funcional en Windows 11 (2026-03-28, agent-browser v0.22.3).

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
| `curl .../json/close/{ID}` en pestaña del usuario | Cierra la pestaña PERMANENTEMENTE | NUNCA cerrar pestañas del usuario — solo `agent-browser close` (desconecta el daemon) |
| `open` en pestaña activa del usuario | Navega y pierde lo que el usuario estaba viendo | Usar `eval` / `snapshot` para leer sin navegar |
| `eval` con `const`/`let` sin IIFE | "Identifier already declared" en 2do+ eval | Envolver SIEMPRE en `(function(){ ... })()` |
| `npx agent-browser` | 3-5s overhead + npm warnings por comando | Usar `agent-browser` directo (global) |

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
