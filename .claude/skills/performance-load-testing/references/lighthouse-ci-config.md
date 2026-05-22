# Lighthouse CI — Configuración CryptoDuels

> lhci 0.15.1 + Lighthouse 12.6.1. Lighthouse 13 requiere Node 22.19+, no soportado aún por @lhci/cli.
> PWA category eliminada en Lighthouse 12 (mayo 2024) — no añadirla a asserts.

## Setup

```bash
pnpm add -D -w @lhci/cli@0.15.1
```

## Configuración completa

```javascript
// apps/web/lighthouserc.cjs — landing + lobby de CryptoDuels
module.exports = {
  ci: {
    collect: {
      startServerCommand: 'pnpm --filter web start',
      startServerReadyPattern: 'Ready',
      startServerReadyTimeout: 30000,
      url: ['http://localhost:3000/', 'http://localhost:3000/lobby'],
      numberOfRuns: 3,  // toma mediana, reduce varianza
      settings: { preset: 'desktop' },
    },
    assert: {
      assertions: {
        'largest-contentful-paint':       ['error', { maxNumericValue: 2500 }],
        'cumulative-layout-shift':        ['error', { maxNumericValue: 0.1 }],
        'total-blocking-time':            ['error', { maxNumericValue: 200 }],  // proxy lab para INP
        'interactive':                    ['error', { maxNumericValue: 3800 }],
        'categories:performance':         ['error', { minScore: 0.9 }],
        'categories:accessibility':       ['warn',  { minScore: 0.9 }],
        'resource-summary:script:size':   ['error', { maxNumericValue: 500000 }],
        'resource-summary:total:size':    ['error', { maxNumericValue: 2000000 }],
      },
    },
    upload: { target: 'temporary-public-storage' },
  },
}
```

## Comandos

```bash
# Build + run completo (collect + assert + upload)
pnpm --filter web build && npx lhci autorun

# Solo collect (sin asserts)
npx lhci collect

# Solo assert (contra resultados previos)
npx lhci assert

# Actualizar baseline
npx lhci upload
```

## Notas de configuración

- `numberOfRuns: 3` — toma la mediana de 3 ejecuciones, reduce varianza de medición en lab
- `preset: 'desktop'` — CryptoDuels tiene usuarios mayoritariamente desktop. Cambiar a `'mobile'` para mobile-first
- `target: 'temporary-public-storage'` — sube resultados a almacenamiento público temporal de Grafana; sin coste
- Para persistir resultados entre PRs: usar `target: 'lhci'` con servidor LHCI propio, o `target: 'filesystem'` y commitear los JSON

## Integración CI (extracto)

```yaml
# En .github/workflows/performance.yml
lighthouse:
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
    - run: npx lhci autorun
      env:
        LHCI_GITHUB_APP_TOKEN: ${{ secrets.LHCI_GITHUB_APP_TOKEN }}
```
