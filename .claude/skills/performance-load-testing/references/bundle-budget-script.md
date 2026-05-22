# Bundle Budget Script — CryptoDuels

> Script CI para verificar que ninguna ruta Next.js supere su presupuesto de JS.
> Se ejecuta tras `pnpm --filter web build` y sale con código 1 si hay violaciones.

## Script completo

```javascript
// apps/web/scripts/check-bundle-size.mjs
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const BUDGETS = {
  'app/page':           200_000,  // landing (GSAP scrolltelling)
  'app/lobby/page':     250_000,  // lobby (WS + tanstack-query)
  'app/duel/[id]/page': 300_000,  // duelo (chess.js + framer-motion)
  '_app':               150_000,  // shared chunks (React 19, viem)
}

const manifest = JSON.parse(readFileSync('apps/web/.next/build-manifest.json', 'utf8'))
let violations = 0

for (const [route, maxSize] of Object.entries(BUDGETS)) {
  const files = manifest.pages[`/${route}`] || []
  const totalSize = files.reduce((sum, f) => {
    try { return sum + statSync(join('apps/web/.next', f)).size } catch { return sum }
  }, 0)
  if (totalSize > maxSize) {
    console.error(`BUDGET: ${route} = ${(totalSize/1024).toFixed(0)}KB > ${(maxSize/1024).toFixed(0)}KB`)
    violations++
  } else {
    console.log(`OK: ${route} = ${(totalSize/1024).toFixed(0)}KB / ${(maxSize/1024).toFixed(0)}KB`)
  }
}

process.exit(violations > 0 ? 1 : 0)
```

## Ejecución

```bash
# Tras build
pnpm --filter web build
node apps/web/scripts/check-bundle-size.mjs
```

## Integración CI

```yaml
bundle-check:
  if: github.event_name == 'pull_request'
  runs-on: ubuntu-latest
  steps:
    - uses: actions/checkout@v4
    - uses: pnpm/action-setup@v4
      with: { version: 9.15.0 }
    - uses: actions/setup-node@v4
      with: { node-version: '22', cache: 'pnpm' }
    - run: pnpm install --frozen-lockfile
    - run: pnpm --filter web build
    - run: node apps/web/scripts/check-bundle-size.mjs
```

## Notas

- Lee `build-manifest.json` — contiene la lista de chunks por ruta generados por Next.js
- Mide tamaño raw (sin comprimir). Gzip en producción será ~30-40% menor
- Turbopack Bundle Analyzer (Next 16.1+) ofrece mejor UI para investigar, pero el script es el que pone la barrera en CI
- Si una ruta supera el budget, abrir analyzer: `ANALYZE=true pnpm --filter web build`
