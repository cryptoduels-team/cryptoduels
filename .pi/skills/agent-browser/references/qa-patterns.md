# agent-browser: QA Patterns para CryptoDuels

## Setup Inicial (una sola vez por sesión)

```bash
# Configurar directorio de screenshots
export AGENT_BROWSER_SCREENSHOT_DIR="./qa/screenshots"
export AGENT_BROWSER_DEFAULT_TIMEOUT=30000

# Crear directorios si no existen
mkdir -p ./qa/screenshots/baseline ./qa/screenshots/current ./qa/diff

# Instalar Chrome for Testing (solo la primera vez)
agent-browser install

# Verificar conexión
agent-browser open http://localhost:3000 && agent-browser get title
```

## 1. Smoke Test: Flujo Completo CryptoDuels

### Landing Page

```bash
agent-browser open https://cryptoduels.gg
agent-browser wait --load networkidle
agent-browser screenshot --annotate ./qa/screenshots/current/landing.png

# Verificar elementos críticos
agent-browser wait --text "Duels"
agent-browser is visible "header"  # nav presente
agent-browser get title            # debe contener "CryptoDuels"

# Verificar CTA principal
agent-browser find role button click --name "Jugar ahora" --exact
# o snapshot y usar ref:
agent-browser snapshot -i
# Observar refs → agent-browser click @eN (el botón CTA)
```

### Conexión de Wallet (verificación visual, no interacción)

```bash
agent-browser wait --url "**/lobby" --load networkidle
agent-browser screenshot ./qa/screenshots/current/wallet-connect.png
agent-browser snapshot -i          # verificar que aparece el widget de wallet
agent-browser is visible "[data-testid='wallet-button']"  # si existe testid
```

### Pantalla de Lobby / Selección de Juego

```bash
agent-browser wait --load networkidle
agent-browser screenshot --annotate ./qa/screenshots/current/lobby.png

# Verificar tiers de juego
agent-browser wait --text "Cara o Cruz"
agent-browser wait --text "Dados"
agent-browser wait --text "Higher/Lower"

# Verificar que los tiers de USDC son visibles
agent-browser get text "main"       # buscar amounts USDC en el contenido
```

### Estado Post-Conexión (si hay wallet disponible)

```bash
agent-browser screenshot --annotate ./qa/screenshots/current/post-connect.png
agent-browser snapshot -i -s "#app"
```

## 2. Responsive Testing

### Desktop (1920×1080)

```bash
agent-browser set viewport 1920 1080
agent-browser open https://cryptoduels.gg
agent-browser wait --load networkidle
agent-browser screenshot --full ./qa/screenshots/current/desktop-full.png
```

### Laptop (1280×720)

```bash
agent-browser set viewport 1280 720
agent-browser reload
agent-browser wait --load networkidle
agent-browser screenshot --full ./qa/screenshots/current/laptop.png
```

### Tablet (768×1024)

```bash
agent-browser set viewport 768 1024
agent-browser reload
agent-browser wait --load networkidle
agent-browser screenshot ./qa/screenshots/current/tablet.png
# Verificar que no hay overflow horizontal
agent-browser eval 'document.body.scrollWidth > window.innerWidth'
# Debe devolver false
```

### Mobile (390×844 — iPhone 14)

```bash
agent-browser set device "iPhone 14"
agent-browser reload
agent-browser wait --load networkidle
agent-browser screenshot ./qa/screenshots/current/mobile-iphone14.png

# Verificar altura mínima (min-h-[100dvh] pattern del proyecto)
agent-browser eval 'document.querySelector("main")?.style.minHeight'
```

### Todos los viewports en secuencia (batch)

```bash
for viewport in "1920 1080" "1280 720" "768 1024" "390 844"; do
  w=$(echo $viewport | cut -d' ' -f1)
  h=$(echo $viewport | cut -d' ' -f2)
  agent-browser set viewport $w $h
  agent-browser reload
  agent-browser wait --load networkidle
  agent-browser screenshot --full "./qa/screenshots/current/${w}x${h}.png"
done
```

## 3. Dark Mode

```bash
agent-browser set media dark
agent-browser open https://cryptoduels.gg
agent-browser wait --load networkidle
agent-browser screenshot ./qa/screenshots/current/dark-mode.png

# Verificar que el color scheme se aplica correctamente
agent-browser eval 'window.matchMedia("(prefers-color-scheme: dark)").matches'
```

## 4. Verificación de Accesibilidad

```bash
agent-browser open https://cryptoduels.gg
agent-browser wait --load networkidle

# Snapshot con árbol completo de accesibilidad
agent-browser snapshot > ./qa/a11y-snapshot.txt

# Verificar que elementos tienen roles semánticos
agent-browser find role navigation text  # <nav> presente
agent-browser find role main text        # <main> presente
agent-browser find role banner text      # <header> presente

# Verificar imágenes con alt text
agent-browser eval '
  [...document.querySelectorAll("img")]
    .filter(img => !img.alt)
    .map(img => img.src)
' --stdin

# Verificar links con texto descriptivo
agent-browser find role link text

# Focus management: tab navigation
agent-browser press Tab
agent-browser screenshot ./qa/screenshots/current/focus-1.png
agent-browser press Tab
agent-browser screenshot ./qa/screenshots/current/focus-2.png
```

## 5. Comparación Visual Producción vs Staging

```bash
# Baseline de producción
agent-browser open https://cryptoduels.gg
agent-browser wait --load networkidle
agent-browser screenshot ./qa/screenshots/baseline/landing-prod.png

# Comparar con staging
agent-browser diff url \
  https://cryptoduels.gg \
  https://staging.cryptoduels.gg \
  --screenshot \
  --wait-until networkidle \
  --selector "#app"

# Diff por sección
agent-browser diff url \
  https://cryptoduels.gg \
  https://staging.cryptoduels.gg \
  --selector "header" \
  --screenshot

agent-browser diff url \
  https://cryptoduels.gg \
  https://staging.cryptoduels.gg \
  --selector "footer" \
  --screenshot
```

## 6. Verificación de Errores de Consola

```bash
agent-browser open https://cryptoduels.gg
agent-browser wait --load networkidle

# Revisar errores
agent-browser errors

# Revisar consola completa
agent-browser console

# Después de interacciones
agent-browser click @e1
agent-browser errors  # verificar que no se generaron errores
```

## 7. Network: Verificar Requests Críticos

```bash
agent-browser open https://cryptoduels.gg
agent-browser wait --load networkidle

# Ver todos los requests
agent-browser network requests

# Filtrar solo XHR/Fetch
agent-browser network requests --type xhr,fetch

# Buscar errores HTTP
agent-browser network requests --status 400-599

# Verificar que WS conecta
agent-browser network requests --type websocket

# HAR completo para análisis
agent-browser network har start
agent-browser open https://cryptoduels.gg
agent-browser wait --load networkidle
agent-browser network har stop ./qa/network-capture.har
```

## 8. Baseline → Cambio → Verificar (Workflow Completo)

```bash
# 1. Capturar baseline ANTES del cambio
agent-browser open https://localhost:3000
agent-browser wait --load networkidle
agent-browser screenshot --full ./qa/screenshots/baseline/before.png
agent-browser snapshot > ./qa/snapshots/before.txt

# 2. Hacer el cambio en el código (no es parte de agent-browser)

# 3. Verificar después del cambio
agent-browser reload
agent-browser wait --load networkidle

# Diff visual
agent-browser diff screenshot \
  --baseline ./qa/screenshots/baseline/before.png \
  -t 0.05   # 5% de umbral de diferencia permitida

# Diff estructural (DOM)
agent-browser diff snapshot --baseline ./qa/snapshots/before.txt

# Screenshot del estado actual
agent-browser screenshot --full ./qa/screenshots/current/after.png
```

## 9. Test de Carga de Página (Core Web Vitals Manual)

```bash
# No reemplaza Lighthouse, pero es una verificación rápida

agent-browser open https://cryptoduels.gg
agent-browser wait --load networkidle

# Medir tiempo de carga aproximado
agent-browser eval '
  const nav = performance.getEntriesByType("navigation")[0];
  JSON.stringify({
    ttfb: Math.round(nav.responseStart - nav.requestStart),
    domReady: Math.round(nav.domContentLoadedEventEnd - nav.startTime),
    loadComplete: Math.round(nav.loadEventEnd - nav.startTime)
  })
'

# Verificar LCP element
agent-browser eval '
  new Promise(resolve => {
    new PerformanceObserver(list => {
      const entries = list.getEntries();
      resolve(entries[entries.length-1]?.element?.tagName);
    }).observe({type: "largest-contentful-paint", buffered: true});
    setTimeout(() => resolve("timeout"), 3000);
  })
'
```

## 10. Workflow para CI/QA Automatizado

```bash
#!/bin/bash
# qa-smoke.sh — ejecutar desde el pipeline de QA

set -e

BASE_URL="${1:-https://localhost:3000}"
SCREENSHOT_DIR="./qa/screenshots/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$SCREENSHOT_DIR"

echo "=== CryptoDuels Smoke Test ==="
echo "URL: $BASE_URL"

# Landing
agent-browser open "$BASE_URL"
agent-browser wait --load networkidle
agent-browser screenshot "$SCREENSHOT_DIR/01-landing.png"
echo "[OK] Landing"

# Verificar título
TITLE=$(agent-browser get title)
echo "[OK] Title: $TITLE"

# Verificar no errores JS
ERRORS=$(agent-browser errors)
if [ -n "$ERRORS" ]; then
  echo "[WARN] Console errors detected:"
  echo "$ERRORS"
fi

# Responsive check
for viewport in "1920 1080" "390 844"; do
  w=$(echo $viewport | cut -d' ' -f1)
  h=$(echo $viewport | cut -d' ' -f2)
  agent-browser set viewport $w $h
  agent-browser reload
  agent-browser wait --load networkidle
  agent-browser screenshot "$SCREENSHOT_DIR/${w}x${h}.png"
  echo "[OK] Viewport ${w}x${h}"
done

# Dark mode
agent-browser set media dark
agent-browser set viewport 1280 720
agent-browser reload
agent-browser wait --load networkidle
agent-browser screenshot "$SCREENSHOT_DIR/dark-mode.png"
echo "[OK] Dark mode"

# Cleanup
agent-browser close

echo "=== Smoke test completado: $SCREENSHOT_DIR ==="
```

## Notas de Limitaciones

- **Sin wallet real**: No es posible probar el flujo completo de wallet sin una
  wallet configurada. Usar `--session-name` con estado pre-autenticado si es necesario.
- **VRF/on-chain**: Los resultados de duelos requieren testnet. Verificar visualmente
  que la UI maneja correctamente los estados "esperando VRF" y "resultado".
- **agent-browser no es Lighthouse**: Para métricas de performance profundas
  (LCP preciso, INP, CLS), usar Lighthouse CLI o la skill `core-web-vitals`.
- **Contratos en testnet Saigon**: Los smoke tests de integración completa
  requieren el worker corriendo con configuración de testnet.
