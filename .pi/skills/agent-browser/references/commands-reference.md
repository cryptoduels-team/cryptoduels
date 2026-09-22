# agent-browser: Referencia Completa de Comandos

## Navegación

```bash
agent-browser open <url>              # aliases: goto, navigate
agent-browser back
agent-browser forward
agent-browser reload
agent-browser close                   # aliases: quit, exit
```

## Snapshot (Árbol de Accesibilidad)

```bash
agent-browser snapshot                # árbol completo
agent-browser snapshot -i             # solo elementos interactivos
agent-browser snapshot -c             # compact (elimina nodos vacíos)
agent-browser snapshot -d <n>         # profundidad máxima n
agent-browser snapshot -s "#selector" # scope a selector CSS
agent-browser snapshot -i -c -d 5    # combinado
agent-browser snapshot -i --json      # salida machine-readable
agent-browser snapshot --delta        # baseline + diff estructural (0.38.0+)
agent-browser snapshot --delta --full # refrescar baseline (0.38.0+)
```

## Interacción con Elementos

```bash
agent-browser click <sel>
agent-browser click <sel> --new-tab
agent-browser click <sel> --human      # human-like movement (0.38.0+)
agent-browser dblclick <sel>
agent-browser focus <sel>
agent-browser type <sel> <text>       # type sin clear
agent-browser fill <sel> <text>       # clear + type
agent-browser press <key>             # alias: key
agent-browser press Control+a         # combinación de teclas
agent-browser keydown <key>
agent-browser keyup <key>
agent-browser keyboard type <text>    # keystrokes reales sin selector
agent-browser keyboard inserttext <text>  # sin key events
agent-browser hover <sel>
agent-browser select <sel> <val>
agent-browser select <sel> "a" "b"   # múltiples opciones
agent-browser check <sel>
agent-browser uncheck <sel>
agent-browser scroll up|down|left|right [px]
agent-browser scroll down 500 --selector "div.content"
agent-browser scrollintoview <sel>    # alias: scrollinto
agent-browser drag <src> <tgt>
agent-browser drag <src> <tgt> --human  # human-like drag (0.38.0+)
agent-browser upload <sel> <files>
```

## Localizadores Semánticos (find)

```bash
agent-browser find role <role> <action> [value]
agent-browser find text <text> <action>
agent-browser find text "Sign In" click --exact
agent-browser find label <label> <action> [value]
agent-browser find placeholder <ph> <action> [value]
agent-browser find alt <text> <action>
agent-browser find title <text> <action>
agent-browser find testid <id> <action> [value]
agent-browser find first <sel> <action> [value]
agent-browser find last <sel> <action> [value]
agent-browser find nth <n> <sel> <action> [value]
```

Actions disponibles: `click`, `fill`, `type`, `hover`, `focus`, `check`, `uncheck`, `text`

Opciones: `--name <name>` (filtrar por accessible name), `--exact` (match exacto)

## Get Info

```bash
agent-browser get text <sel>
agent-browser get html <sel>
agent-browser get value <sel>
agent-browser get attr <sel> <attr>
agent-browser get title
agent-browser get url
agent-browser get cdp-url
agent-browser get count <sel>
agent-browser get box <sel>
agent-browser get styles <sel>
```

## Is / State Check

```bash
agent-browser is visible <sel>
agent-browser is enabled <sel>
agent-browser is checked <sel>
```

## Wait

```bash
agent-browser wait <selector>              # espera visibilidad
agent-browser wait <ms>                    # espera N milisegundos
agent-browser wait --text "Welcome"        # substring match
agent-browser wait --url "**/dash"         # URL pattern
agent-browser wait --load networkidle      # estados: load, domcontentloaded, networkidle
agent-browser wait --fn "window.ready"     # función JS
agent-browser wait "#spinner" --state hidden
```

## Captura

```bash
agent-browser screenshot [path]
agent-browser screenshot --full [path]     # página completa
agent-browser screenshot --annotate [path] # con refs numerados
agent-browser screenshot --if-changed [path]    # skip si unchanged (0.38.0+)
agent-browser screenshot --if-changed --threshold 0.05 [path]  # tolerar 5% diff (0.38.0+)
agent-browser pdf <path>
```

## Tabs y Ventanas

```bash
agent-browser tab                  # listar tabs
agent-browser tab new [url]
agent-browser tab <n>              # cambiar a tab n
agent-browser tab close [n]
agent-browser window new
```

## Frames (iframes)

```bash
agent-browser frame <sel>
agent-browser frame main           # volver al frame principal
```

Los refs de iframe se incluyen automáticamente en snapshot — no es necesario
cambiar manualmente de frame para la mayoría de acciones.

## Dialogs

```bash
agent-browser dialog accept [text]
agent-browser dialog dismiss
agent-browser dialog status         # verificar si hay dialog pendiente
```

Los dialogs pendientes generan un campo `warning` en todas las respuestas de comandos.

## Mouse (Coordenadas Absolutas)

```bash
agent-browser mouse move <x> <y>
agent-browser mouse down [left|right|middle]
agent-browser mouse up [button]
agent-browser mouse wheel <dy> [dx]
```

## Teclado (Sin Selector)

```bash
agent-browser keyboard type "texto completo"
agent-browser keyboard inserttext "sin key events"
```

## Clipboard

```bash
agent-browser clipboard read
agent-browser clipboard write "Hello, World!"
agent-browser clipboard copy       # Ctrl+C
agent-browser clipboard paste      # Ctrl+V
```

## Configuración del Browser

```bash
agent-browser set viewport <w> <h> [scale]   # scale=2 para retina
agent-browser set device "iPhone 14"         # preset de dispositivo
agent-browser set device "Pixel 7"
agent-browser set geo <lat> <lng>
agent-browser set offline [on|off]
agent-browser set headers <json>
agent-browser set credentials <u> <p>
agent-browser set media [dark|light]
```

## Cookies y Storage

```bash
agent-browser cookies
agent-browser cookies set <name> <val>
agent-browser cookies clear

agent-browser storage local
agent-browser storage local <key>
agent-browser storage local set <k> <v>
agent-browser storage local clear

agent-browser storage session       # igual para sessionStorage
```

## Network

```bash
agent-browser network requests
agent-browser network requests --filter api
agent-browser network requests --type xhr,fetch
agent-browser network requests --method POST
agent-browser network requests --status 2xx   # también: 200, 400-499
agent-browser network request <requestId>

agent-browser network route <url>
agent-browser network route <url> --abort
agent-browser network route <url> --body <json>
agent-browser network unroute [url]

agent-browser network har start
agent-browser network har stop [output.har]
```

## Grabación

```bash
agent-browser record start ./demo.webm
agent-browser record stop
agent-browser record restart ./take2.webm
agent-browser record start --cursor          # cursor animado + click ripple (0.38.0+)
agent-browser record stop --contact-sheet    # PNG timestamped de cambios visuales (0.38.0+)
agent-browser record start --fps 15          # custom frame rate (1-60)
```

## Download

```bash
agent-browser download @e1 ./file.pdf
agent-browser wait --download ./output.zip
```

## Diff

```bash
agent-browser diff snapshot
agent-browser diff snapshot --baseline before.txt
agent-browser diff snapshot --selector "#main" --compact
agent-browser diff screenshot --baseline before.png
agent-browser diff screenshot --baseline b.png -o diff.png
agent-browser diff screenshot --baseline b.png -t 0.2    # umbral 0-1
agent-browser diff url <url1> <url2>
agent-browser diff url <url1> <url2> --screenshot
agent-browser diff url <url1> <url2> --wait-until networkidle
agent-browser diff url <url1> <url2> --selector "#main"
```

## Debug

```bash
agent-browser trace start [path]
agent-browser trace stop [path]
agent-browser profiler start
agent-browser profiler start --categories "devtools.timeline,v8.execute"
agent-browser profiler stop [path]
agent-browser console
agent-browser console --clear
agent-browser errors
agent-browser errors --clear
agent-browser highlight <sel>
agent-browser inspect             # abre Chrome DevTools
```

## Estado / State

```bash
agent-browser state save <path>
agent-browser state load <path>
agent-browser state list
agent-browser state show <file>
agent-browser state rename <old> <new>
agent-browser state clear [name]
agent-browser state clear --all
agent-browser state clean --older-than <days>
```

## Streaming (Live View)

```bash
agent-browser stream enable [--port 9223]
agent-browser stream status
agent-browser stream disable
```

WebSocket en `ws://localhost:9223` sirve frames JPEG. Acepta eventos de mouse,
teclado y touch via JSON messages.

## Batch (Múltiples Comandos)

```bash
echo '[["open","https://example.com"],["snapshot","-i"],["click","@e1"]]' \
  | agent-browser batch --json

agent-browser batch --bail < commands.json
```

Acepta JSON array de string arrays via stdin. `--bail` para en el primer error.
Recomendado para reducir overhead de startup en secuencias largas.

## Auth Vault

```bash
echo "$PASS" | agent-browser auth save myapp \
  --url https://example.com/login \
  --username user \
  --password-stdin
agent-browser auth login myapp
agent-browser auth login myapp --no-navigate  # fill pre-prepared page, origin-verified (0.38.0+)
```

El LLM nunca ve las credenciales — encriptadas localmente con AES-256-GCM.

## CDP y Conexión

```bash
agent-browser connect 9222
agent-browser --cdp 9222 snapshot
agent-browser --cdp "wss://service.com/cdp?token=..." snapshot
```

## Flags Globales Completos

| Flag | Env Variable | Descripción |
|------|-------------|-------------|
| `--session <name>` | `AGENT_BROWSER_SESSION` | Sesión aislada |
| `--session-name <name>` | `AGENT_BROWSER_SESSION_NAME` | Auto-save/restore estado |
| `--profile <path>` | `AGENT_BROWSER_PROFILE` | Perfil persistente del browser |
| `--state <path>` | `AGENT_BROWSER_STATE` | Storage state desde JSON |
| `--headed` | `AGENT_BROWSER_HEADED` | Mostrar ventana |
| `--cdp <port\|url>` | — | Conectar vía CDP |
| `--auto-connect` | `AGENT_BROWSER_AUTO_CONNECT` | Auto-descubrir Chrome activo |
| `--executable-path <path>` | `AGENT_BROWSER_EXECUTABLE_PATH` | Binario Chrome custom |
| `--extension <path>` | `AGENT_BROWSER_EXTENSIONS` | Extensión del browser |
| `--args <args>` | `AGENT_BROWSER_ARGS` | Launch args del browser |
| `--user-agent <ua>` | `AGENT_BROWSER_USER_AGENT` | User-Agent custom |
| `--proxy <url>` | `AGENT_BROWSER_PROXY` | Proxy server |
| `--proxy-bypass <hosts>` | `AGENT_BROWSER_PROXY_BYPASS` | Bypass proxy |
| `--ignore-https-errors` | — | Ignorar errores de certificado |
| `--allow-file-access` | — | Acceso a `file://` (Chromium) |
| `-p, --provider <name>` | `AGENT_BROWSER_PROVIDER` | Cloud provider |
| `--json` | — | Salida JSON machine-readable |
| `--annotate` | `AGENT_BROWSER_ANNOTATE` | Screenshot con anotaciones |
| `--screenshot-dir <path>` | `AGENT_BROWSER_SCREENSHOT_DIR` | Directorio screenshots |
| `--screenshot-quality <n>` | `AGENT_BROWSER_SCREENSHOT_QUALITY` | JPEG quality 0-100 |
| `--screenshot-format <fmt>` | `AGENT_BROWSER_SCREENSHOT_FORMAT` | `png` o `jpeg` |
| `--color-scheme <scheme>` | `AGENT_BROWSER_COLOR_SCHEME` | `dark`, `light`, `no-preference` |
| `--download-path <path>` | `AGENT_BROWSER_DOWNLOAD_PATH` | Directorio de descargas |
| `--content-boundaries` | `AGENT_BROWSER_CONTENT_BOUNDARIES` | Envolver output en delimitadores |
| `--max-output <chars>` | `AGENT_BROWSER_MAX_OUTPUT` | Truncar output a N chars |
| `--allowed-domains <list>` | `AGENT_BROWSER_ALLOWED_DOMAINS` | Allowlist de dominios |
| `--action-policy <path>` | `AGENT_BROWSER_ACTION_POLICY` | Policy file JSON |
| `--confirm-actions <list>` | `AGENT_BROWSER_CONFIRM_ACTIONS` | Categorías que requieren confirmación |
| `--input-mode <mode>` | — | Human-like pointer movement (0.38.0+) |
| `--human` | — | Per-action human-like click/drag (0.38.0+) |
| `--engine <name>` | `AGENT_BROWSER_ENGINE` | `chrome` (default) o `lightpanda` |
| `--config <path>` | `AGENT_BROWSER_CONFIG` | Config file custom |
| `--debug` | — | Output de debug |

## Variables de Entorno Adicionales

| Variable | Descripción |
|----------|-------------|
| `AGENT_BROWSER_ENCRYPTION_KEY` | Clave 64-char hex AES-256-GCM para estado |
| `AGENT_BROWSER_STATE_EXPIRE_DAYS` | Auto-eliminar estados > N días (default: 30) |
| `AGENT_BROWSER_DEFAULT_TIMEOUT` | Timeout operaciones en ms (default: 25000) |
| `AGENT_BROWSER_IDLE_TIMEOUT_MS` | Auto-shutdown daemon por inactividad |
| `AGENT_BROWSER_STREAM_PORT` | Puerto WebSocket streaming al startup |

## Config File (agent-browser.json)

```json
{
  "headed": false,
  "screenshotDir": "./qa/screenshots",
  "screenshotFormat": "png",
  "colorScheme": "dark",
  "defaultTimeout": 30000,
  "allowedDomains": "cryptoduels.gg,localhost",
  "maxOutput": 50000
}
```

Prioridad: config global (`~/.agent-browser/config.json`) < `agent-browser.json`
en proyecto < variables de entorno < flags CLI.
