# explorer-url-per-chain — el enlace on-chain apunta a la red en la que ocurrió el duelo

Origen: el director reporta que el botón «Ver on-chain» del resultado de un duelo de
azar lleva a `app.roninchain.com` y termina en error. Diagnóstico con navegador real
(Chromium sobre los tres hosts, misma transacción de Saigon `0x2b3fdeee…`):

| Host | Resultado |
|---|---|
| `app.roninchain.com/tx/…` (lo que usaba la app) | explorador de **mainnet**; Cloudflare para bots |
| `explorer.roninchain.com/tx/…` | API responde 404; la página rellena con datos falsos (10 ago 2021) |
| `saigon-explorer.roninchain.com/tx/…` | la transacción real: «called joinDuel … This is a testnet transaction only» |

Los duelos corren en Saigon (cadena 202601) y el enlace apuntaba a mainnet (2020).

## Specs

- **S1 — «dirige a app.roninchain.com, pero finalmente da error».** El enlace debe
  abrir la transacción en el explorador de **la red a la que pertenece el duelo**.
  Aceptación: con cadena 202601 el host es `saigon-explorer.roninchain.com` y la
  página muestra la transacción; con cadena 2020 el host es el de mainnet. La
  documentación oficial de Ronin (12 may 2026) nombra esos dos hosts.

- **S2 — «lo mejor es que funcione de forma bidireccional, aceptando tanto testnet
  como mainnet».** Una sola función decide el host a partir de la cadena; no puede
  existir una URL de explorador sin cadena. Aceptación: la misma función devuelve
  las dos URL correctas y no conoce ningún tercer host.

- **S3 — el mismo error está copiado cuatro veces.** `ResultState.tsx:154`,
  `TransactionList.tsx:12`, `duel-columns.tsx:14` y `VerifyContent.tsx:104`, con dos
  hosts distintos y la comprobación de hash repetida. Aceptación: un único origen
  para la URL y para la validación del hash; los cuatro sitios lo usan.

- **S4 — tres tests fijan el error.** `ResultState.test.tsx:109`,
  `TransactionList.test.tsx` (TL.6) y `duel-columns.test.tsx` afirman
  `https://app.roninchain.com/tx/…` como valor esperado. Aceptación: los tests
  afirman el host de cada cadena por separado, de modo que volver a mainnet en una
  app de Saigon ponga el test en rojo.

- **S5 — `VerifyContent.tsx` no tiene ruta.** Nadie la monta; su único consumidor es
  su propio test. Aceptación: se elimina junto con su test. No se migra una página
  que no se puede visitar.

## Tasks

| ID | Specs | Ruta | Descripción | Commit |
|---|---|---|---|---|
| T1 | S2, S3 | inline | `explorerTxUrl(chainId, txHash)` en `apps/web/src/shared/lib/explorer.ts`, derivada de `viem/chains`, con test de ambas cadenas y de hash inválido | 5dda4d973 |
| T2 | S1, S4 | inline | `ResultState` renderiza `result.txUrl`; `buildDuelResultFromEvent` lo produce con la cadena | 5dda4d973 |
| T3 | S1, S4 | inline | `TransactionList` y `duelColumns` reciben la cadena; tests de ambas cadenas | 5dda4d973 |
| T4 | S5 | inline | borrar `VerifyContent.tsx` y `verify-page.test.tsx` | 5dda4d973 |
| T5 | S1 | inline | evidencia: navegador real sobre el href renderizado con una tx de Saigon | 5dda4d973 |

## Log

- **L1 (director, verbatim):** «opción 2. Imagino que lo mejor es que funcione de
  forma bidireccional, aceptando tanto testnet como mainnet, aparte de lo que
  comentaste.» Con contexto de calidad de producción, escala de decenas de miles de
  jugadores diarios y estándares de 2026.
- **L2 (diagnóstico previo):** el hash es real (viene del log `DuelResolved`), así
  que el fallo es de red, no de dato. `packages/shared/src/constants/addresses.ts`
  guarda por cadena USDC, vault y resolver, pero no el explorador.
- **L3 (decisión):** la cadena entra como dato explícito, nunca leída del entorno
  dentro de un componente presentacional. `docs/testing/TESTING-GUIDELINES.md` T1
  prohíbe `vi.mock('@/contracts/addresses')`; un componente que lee config global
  para construir una URL de red es inverificable por construcción.
- **L4 (decisión):** la URL se deriva de `viem/chains` en vez de repetir los hosts en
  `packages/shared`. viem es la fuente que ya bumpeamos y revisamos cada semana, y
  trae `saigon.blockExplorers.default.url` y `ronin.blockExplorers.default.url`
  correctos. Sin constante nueva que pueda desviarse.
- **L5 (decisión):** cadena desconocida o hash inválido devuelven `undefined` (no hay
  enlace). Un enlace a la red equivocada es peor que ningún enlace: afirma una
  liquidación en una cadena donde no ocurrió.

- **L6 (T9, mutación manual):** al mapear 202601 al host de mainnet, EXP.1a y BDR.1 se ponen rojos; al revertir, verde. Los tres tests son load-bearing.
- **L7 (evidencia en navegador, 2026-11-15):** las dos transacciones reales del duelo 19 abren en `saigon-explorer.roninchain.com` con el hash en la página y el aviso «This is a testnet transaction only». Comando: `npx tsx .tmp/verify-explorer.ts` (script temporal, no commiteado).
- **L8 (auto-crítica):** `duelColumns(CHAIN_ID)` se construía en cada render de `HistoryContent`; se elevó a constante de módulo para no cambiar la identidad del array de columnas. GGA bloqueó el commit por un `pot: _pot` muerto preexistente en el builder; se eliminó en el mismo archivo que ya se tocaba.
- **L9 (hallazgo previo, fuera de alcance):** `pnpm test:hygiene` reporta **16 violaciones nuevas que ya existen en `main`** (medido con y sin este cambio: 16 y 16). No se toca el baseline aquí. Y `NEXT_PUBLIC_CHAIN_ID` acepta cualquier entero: una cadena desconocida deja el enlace sin pintar en vez de romper, pero la validación del enum es deuda aparte.
