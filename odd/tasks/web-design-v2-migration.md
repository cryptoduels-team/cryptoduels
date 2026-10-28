# Aplicar el diseño v2 ("Arena & Ledger") al proyecto real

Feature: `web-design-v2-migration`. Rama: `design/master-system-refactor` (continúa la rama
del canvas: el contrato de diseño ya vive ahí).
Alcance: `apps/web`. El canvas `.pen` no se toca en esta feature.

## Specs

S1 — Petición (verbatim, 2026-10-28): «Procede con lo pendiente hasta completa la migración
del diseño de Pen hacia el proyecto real de CryptoDuels. Una vez más, te insisto en revisar
los docs de Pen.dev para encontrar cómo detallan ellos el hecho de aplicar un diseño que ya
está en su app, a través de CLI/MCP o como proceda. Cuando lo tengas al 1000% sin nada
pendiente, haces commit, push y PR, sin merge»

S2 — La vía oficial de Pen para aplicar un diseño existente al código es su guía de
implementación, no un comando mágico. Leída en `read_skill()`:
`guide/code.md` (flujo de 5 pasos: analizar componentes del frame → crear componente React →
validar → integrar el frame → validación final) y `guide/tailwind.md` (Tailwind v4: valores en
`:root`, fuentes en `@layer base` con `next/font`, clases de Tailwind siempre, nunca estilos
inline). No existe un "export a React": `Export` solo produce PNG/JPEG/WebP/PDF y
`html-tailwind`/`html-css`, y eso es HTML suelto, no componentes del proyecto.

S3 — Conflicto resuelto y registrado: Pen recomienda `:root` y desaconseja `@theme`.
`AGENTS.md:37` exige que todo token viva en `@theme`. No se contradicen: el patrón del repo
—valores en `:root`/`[data-theme]`, mapeo a nombres de Tailwind con `@theme inline`— es
exactamente lo que la advertencia de Pen protege (que un valor que cambia en runtime no se
congele). Se mantiene el patrón del repo.

S4 — Fuente única de los valores: `design/HANDOFF-v2.md` §3 (tokens), §4 (traducción a
Tailwind), §5 (componentes y estados), §9 (accesibilidad). El canvas es la referencia visual;
el handoff es el contrato legible.

S5 — Ningún comportamiento cambia. La migración es de presentación: tokens, tipografía,
clima, radios, movimiento y estructura visual. Rutas, wallet, WebSocket, duelos y lógica
quedan como están.

S6 — `apps/web` no importa ni lee `.pen` (política de `design/README.md`).

S7 — Definición de terminado para poder hacer push y PR: las 19 pantallas del master
expresadas con los tokens y componentes del sistema, clima día en el landing, sin literales
de color v1 en `className`, `lint` y `type-check` verdes, y las pruebas de `web` sin fallos
nuevos respecto de la base.

## Tasks

| ID | Spec | Ruta | Estado |
| --- | --- | --- | --- |
| T1 | S2, S3 | Guía de Pen leída y conflicto `@theme`/`:root` resuelto | done |
| T2 | S4 | Explorar `apps/web`: contrato de tokens, fuentes, rutas y componentes | done |
| T3 | S4 | Portar la paleta v2 a la capa de valores (`:root`) conservando los nombres | pending |
| T4 | S4 | Clima día con `[data-theme="day"]` y `data-theme` en el grupo del landing | pending |
| T5 | S4 | Archivo como display (hoy `layout.tsx` carga Outfit) | pending |
| T6 | S4 | Mapear los ~100 tokens v1 específicos (wallet-*, tx-*, history-*, duel-card-*, game-*) | pending |
| T7 | S5 | Componentes base del sistema en React (botón S/M/L, chips, campos, ticket) | pending |
| T8 | S5 | Pantallas de producto: lobby, matchmaking, duelo, billetera, historial, juegos, práctica | pending |
| T9 | S5 | Landing diurno y vistas móviles | pending |
| T10 | S7 | Verificación: lint, type-check, pruebas de `web`, contraste AA documentado | pending |

## Log

L1 (2026-10-28) — Petición original del director: ver S1.

L2 — Medido antes de tocar nada: 66 archivos usan tokens `accent` (así que renombrar tokens
costaría 66 archivos sin ganar un píxel; se conservan los nombres y se cambian los valores),
6 archivos tienen hex v1 literales, y `base.css` declara ~100 tokens muy específicos
(`wallet-*`, `tx-*`, `history-*`, `duel-card-*`, `opponent-blue`, `game-*`).

L3 — No existe export "a React" en Pen. La guía oficial es un procedimiento por componentes
con verificación visual; el código se escribe a mano siguiendo el diseño. Eso hace que
"1000% sin nada pendiente" sea un trabajo por pantalla, no un comando.