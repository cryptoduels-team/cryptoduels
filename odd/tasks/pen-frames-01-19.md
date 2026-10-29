# Pen frames 01–19 replication

Replicar en `apps/web` la composición real de los frames 01–19 de `design/cryptoduels-master.pen`, usando el MCP de Pen como fuente de especificación. No es una migración de tokens: es reconstruir estructura, jerarquía y geometría.

## Specs

- **S1.** La fuente de verdad es el frame. Para cada pantalla se lee su árbol con el MCP (`Print(Get(<id>, {depth: N}))`) y se implementa esa composición: regiones, orden, `layout`, `gap`, `padding`, alturas y tokens por rol. Un token copiado sin la estructura no cuenta como frame hecho.
- **S2.** Los frames 01–16 son de producto/público a 1440 × 900; 17–19 son móviles a 390 × 844. Los frames 17–19 usan las mismas rutas con breakpoint `< 640`.
- **S3.** Clima: pantallas de producto en noche (por defecto), landing en día. Un frame no cambia el clima de otro.
- **S4.** Copy en español de España, sentence case, vocabulario de duelo (nunca apuesta/casino). Los textos salen del frame, no se inventan.
- **S5.** Los datos que no existen se omiten o valen cero; nunca se inventa una cifra (§6.7 del handoff). El escrow se cuenta doble, como el contrato.
- **S6.** Un frame se da por hecho sólo cuando su geometría medida en la app coincide con la del frame: mismas regiones, mismas alturas y anchos dentro de tolerancia, mismo orden. La comparación es numérica sobre el DOM, no impresionista.
- **S7.** Nada de `apps/web` lee el `.pen`. La extracción es una herramienta de desarrollo, no una dependencia de build.
- **S8.** Se respeta lo que ya existe: si el elemento ya está en el código, se actualiza, no se duplica. Los invariantes de `AGENTS.md` siguen mandando (sin `useMemo`, sin hex literals, `min-h-[100dvh]`, tokens `@theme`).
- **S9.** Cada pantalla reconstruida conserva su comportamiento: no se rompen flujos de dinero, matchmaking, VRF ni autenticación. Los tests existentes siguen pasando.

## Tasks

| ID | Frame | Ruta | Estado |
|---|---|---|---|
| T1 | 01 Arena / Lobby | `/(app)/lobby` | pendiente |
| T2 | 02 Matchmaking: Searching | `/(matchmaking)/matchmaking` | pendiente |
| T3 | 03 Matchmaking: Match Found | `/(matchmaking)/matchmaking` | pendiente |
| T4 | 04 Duel: Resolving | `/(matchmaking)/duel` | pendiente |
| T5 | 05 Duel: Win | `/(matchmaking)/duel` | pendiente |
| T6 | 06 Duel: Lose | `/(matchmaking)/duel` | pendiente |
| T7 | 07 Wallet: Overview | `/(app)/wallet` | pendiente |
| T8 | 08 Wallet: Deposit | `/(app)/wallet/deposit` | pendiente |
| T9 | 09 Wallet: Withdraw | `/(app)/wallet/withdraw` | pendiente |
| T10 | 10 Duel History | `/(app)/history` | pendiente |
| T11 | 11 Games | `/(app)/games` | pendiente |
| T12 | 12 Practice | `/(app)/practica` | pendiente |
| T13 | 13 Landing: Hero | `/` | pendiente |
| T14 | 14 Landing: Juegos y proceso | `/` | pendiente |
| T15 | 15 Landing: Transparencia | `/` | pendiente |
| T16 | 16 Landing: FAQ y cierre | `/` | pendiente |
| T17 | 17 Mobile: Lobby | `/(app)/lobby` `< 640` | pendiente |
| T18 | 18 Mobile: Duelo en vivo | `/(matchmaking)/duel` `< 640` | pendiente |
| T19 | 19 Mobile: Billetera | `/(app)/wallet` `< 640` | pendiente |

## Log

**L1.** «Procede, sí. Pero tienes el MCP de Pen, deberías poder ayudarte con eso. Tienes que replicar desde el frame 1 hasta el 19 (del 17 al 19 es para móviles), en design/cryptoduels-master.pen»

**L2.** Corrección del director sobre el trabajo anterior: «estoy viendo el resultado del PR 1568 y es una basura. Hablamos en todo momento de hacer un rediseño de CryptoDuels para COPIAR el diseño del Pen Master ubicado en design, y lo que has hecho principalmente es adaptar esos colores, pero no has cambiado la UI. No has aplicado lo que hay en el archivo cryptoduels-master.pen». Causa raíz aceptada: se leyó el `.pen` como fuente de tokens y se declaró la paridad sin comparar nunca la app contra la geometría del frame.