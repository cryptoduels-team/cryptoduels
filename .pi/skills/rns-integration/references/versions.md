# rns-integration — evidencia de versiones (verificado 2026-11-24)

Fuente de cada claim de versión que SKILL.md usa. Si algo aquí cambia, se actualiza
aquí y en `.pi/skills/rns-integration/references/rules.yaml`, no en SKILL.md.

## Contratos y RNS

- Direcciones RNS confirmadas contra la página oficial de deployments:
  https://docs.skymavis.com/ronin/rns/reference/deployments — mismas que pre-L2.
- Tarball del paquete publicado (cuerpos de `useRnsName.mjs` / `useRnsAddress.mjs`
  y tabla `RNS_PUBLIC_RESOLVER_ADDRESS` / `RNS_UNIFIED_ADDRESS`):
  https://registry.npmjs.org/@sky-mavis/tanto-widget/-/tanto-widget-0.0.5.tgz

## @sky-mavis/tanto-widget

- npm `latest` = **0.0.5**
  (https://registry.npmjs.org/-/package/%40sky-mavis%2Ftanto-widget/dist-tags).
  Los hooks `useRnsName` / `useRnsAddress`, `TantoEmbeddedWidget` y `useTantoModal`
  **sí** se exportan en el 0.0.5 publicado en npm
  (https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget).
- **0.0.6 existe solo como release de GitHub** (6 feb 2026) y **no está publicado en npm** (404 en registry):
  https://github.com/skymavis/tanto-kit/releases/tag/tanto-widget/0.0.6 ·
  https://registry.npmjs.org/@sky-mavis/tanto-widget/0.0.6 ·
  el único commit entre 0.0.5 y 0.0.6 es "fix: change saigon chainId (#72)" — el chainId de
  Saigon (202601) se corrigió; no hay feature nueva:
  https://github.com/skymavis/tanto-kit/compare/tanto-widget/0.0.5...tanto-widget/0.0.6
- El proyecto fija `@sky-mavis/tanto-widget: ^0.0.5` (`apps/web/package.json`); npm `latest`
  es 0.0.5, así que el pin ya está al día y el 0.0.5 publicado expone todo lo que la skill
  documenta (hooks RNS, multi-injected discovery, `TantoEmbeddedWidget`). La diferencia del
  0.0.6 no publicado solo afecta la tabla de chainIds interna del widget en Saigon. Pre-1.0:
  revisar changelog en cada bump.

## viem

- El proyecto fija la versión exacta **`2.57.16`** (sin caret) en `package.json` raíz y
  en `apps/web/package.json`.
- Latest v2 = **2.58.0** (2026-11-17):
  https://github.com/wevm/viem/releases/tag/viem@2.58.0 · el patch más nuevo de la rama
  2.57 es 2.57.20 (https://registry.npmjs.org/viem).
- 2.58.0 (minor, sin breaking en lo que usamos): rendimiento en ABI encode/decode, event
  logs, RLP, utilidades hex/data, formatters, request batching, IPC, `multicall` y
  preparación de transacciones. Dos cambios de memoria pesan más:
  - `withCache` y el cache de red EIP-1559 de `prepareTransactionRequest` quedan
    acotados; antes crecían una entrada por cliente (fuga lenta en una pestaña de juego
    abierta horas).
  - `decodeAbiParameters` limita el total de `bytes`/`string` a 32× el tamaño del input
    (`AbiDecodingSizeLimitExceededError`) desde 2.57.18 — aplica al `string` que devuelve
    `name()` (https://github.com/wevm/viem/releases/tag/viem@2.57.18).

## Frontend

- wagmi `^2`; latest v2 = 2.19.5 (https://registry.npmjs.org/wagmi).
- TanStack Query `^5.107.1`. Desde 5.102 los métodos imperativos de cache están
  deprecados (detalle en SKILL.md §3).

## Wallet / migración

- Ronin Waypoint deprecated → Ronin Stash (Privy). Plazo 30 sep 2026 **ya vencido** a
  fecha de esta verificación (https://x.com/TheRoninRadio/status/2091194686388232668):
  planifica como si todos los usuarios de Waypoint estuvieran migrados. Detalle
  operativo en `.pi/skills/ronin-waypoint-integration/`.
