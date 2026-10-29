# Pen frames 0–19 visual parity

Paridad **visual prácticamente exacta** de los frames 0–19 de
`design/cryptoduels-master.pen` en `apps/web`: comparación real (visión) de la UI
desplegada contra el diseño, con el MCP de Pen como fuente de especificación, y
arreglo de las divergencias con los mejores estándares de diseño del proyecto.

## Specs

- **S1.** «el resultado de la migración de UI del anterior diseño de CryptoDuels (color
  verde) al que reside en design/cryptoduels-master.pen ha avanzado. Sin embargo, había
  que hacer una replicación de los frames 0 al 19 de ese archivo, y no está logrado
  correctamente.»
- **S2.** «Tienes visión, así que siempre puedes desplegar la UI en local, o mergear el
  resultado y mirar directamente la UI en producción comparando el resultado tuyo de la
  migración con el diseño de cryptoduels-master.pen. Para ello, debes ayudarte con el MCP
  de Pen.»
- **S3.** «Ten en cuenta que el diseño de Pen probablemente sea más crudo y simple, por
  ello debes migrarlo aplicando los mejores estándares y best practices de diseño. Puedes
  hacerlo revisando nuestras skills del proyecto, y buscando también en internet fuentes
  oficiales, otras web relacionadas, documentación respaldada, etc.»
- **S4.** «Pero el objetivo es tener una migración prácticamente exacta de los frames 0
  al 19 del archivo cryptoduels-master.pen» — el resultado se juzga por comparación
  visual directa (imagen del frame vs imagen de la app), no solo por geometría numérica.
- **S5.** Specs heredadas de `odd/tasks/pen-frames-01-19.md` que siguen vigentes: S4 copy
  español sentence-case de los frames; S5 datos inexistentes → cero/omitir, escrow
  doble; S6 paridad de geometría numérica (sigue siendo condición necesaria, no
  suficiente: ahora además la mirada visual); S7 nada de `apps/web` lee el `.pen`;
  S8 se respeta lo existente y los invariantes de `AGENTS.md` (sin `useMemo`/`useCallback`,
  cero hex, `min-h-[100dvh]`, tokens `@theme`); S9 no se rompen flujos de dinero,
  matchmaking, VRF ni autenticación y los tests existentes siguen pasando.
- **S6.** El frame `00 — Cover` (1600×980) es el índice y alcance del rediseño según
  `design/README.md`; se inspecciona con el MCP y se clasifica con evidencia su
  equivalente en la app (o su condición de no-pantalla). No se declara cubierto sin mirarlo.
- **S7.** Cada frame 01–19 se audita contra su ruta de `odd/tasks/pen-frames-01-19.md`
  (T1–T19) en su viewport de diseño: 1440×900 (01–12), alturas de landing 13–16
  (880/1308/1449/1004), 390×844 móvil (17–19).
- **S8.** Toda corrección queda verificada por las puertas del repo: suites (`pnpm
  --filter web test:run`), `tsc`, lint, `frame-coverage.mjs` (≥8 OK), contratos de
  frame cuando aplique, y GGA en cada commit.

## Tasks

| ID | Fase | Ruta / alcance | Estado |
|---|---|---|---|
| T0 | Toolchain: export PNG de los 20 frames vía MCP + servidor local + screenshots Playwright (1440×900 / 390×844, clima día/noche) | `.tmp/pen-frames/`, `.tmp/app-frames/` | ✅ hecho (L2) |
| T1 | Auditar frame 00 (Cover): inspección visual y clasificación con evidencia (S6) | `P39jep` | ✅ hecho (L3: portada-documento, no es pantalla) |
| T2 | Auditoría visual + arreglo frames 01–06 (lobby, matchmaking ×3, duelo ×3) | nav/shell `0d6ff6e6` · cola única+mm/duel `3adf4946` | ✅ hecho (W1+W5) |
| T3 | Auditoría visual + arreglo frames 07–12 (wallet ×3, history, games, practice) | wallet `e2e1b63e` · history/games/practice `21d0107e` | ✅ hecho (W3 adoptada + W4) |
| T4 | Auditoría visual + arreglo frames 13–16 (landing) | día `0d74afab` · footer/contrato `1d48d76a` | ✅ hecho (W2+W2b+D) |
| T5 | Frames 17–19 (móvil 390×844) + directiva PPT fuera de toda la UI | `3adf4946`, `5e013b4d`, `5c5c4bd8` | ✅ hecho (W5+PPT) |
| T6 | Gates finales + reporte antes/después | web 293/2596 · worker 288/2941 · contracts 710 · tsc 0 · DRY 0 · coverage 8 | ✅ hecho (L10); push/PR = decisión del director |

## Log

**L1.** «/enforce-skills el resultado de la migración de UI del anterior diseño de CryptoDuels (color verde) al que reside en design/cryptoduels-master.pen ha avanzado. Sin embargo, había que hacer una replicación de los frames 0 al 19 de ese archivo, y no está logrado correctamente. Tienes visión, así que siempre puedes desplegar la UI en local, o mergear el resultado y mirar directamente la UI en producción comparando el resultado tuyo de la migración con el diseño de cryptoduels-master.pen. Para ello, debes ayudarte con el MCP de Pen. Ten en cuenta que el diseño de Pen probablemente sea más crudo y simple, por ello debes migrarlo aplicando los mejores estándares y best practices de diseño. Puedes hacerlo revisando nuestras skills del proyecto, y buscando también en internet fuentes oficiales, otras web relacionadas, documentación respaldada, etc. Pero el objetivo es tener una migración prácticamente exacta de los frames 0 al 19 del archivo cryptoduels-master.pen»

**L2.** Toolchain (T0): `Export` del MCP de Pen → 20 PNG en `.tmp/pen-frames/` (ids de frame); dev server local (job-1, :3000); capturas de app con un script propio de Playwright (`.tmp/shoot.cjs`) en `.tmp/app-frames/` con viewports exactos de frame (1440×900, alturas de landing, 390×844). `agent-browser` descartado: 5 fallos seguidos (daemon 10060 en bash y PowerShell, doctor en verde) — migrado a Playwright (Chromium ya instalado).

**L3.** T1 — Frame `00 — Cover` (P39jep) inspeccionado visualmente: portada-documento del sistema de diseño («REDISEÑO DE PRODUCTO COMPLETO / Arena y libro mayor», 24 pantallas, índice 01 Fundamentos…05 Móvil). `design/README.md` lo define «Index and scope of the redesign». Conclusión con evidencia: no es una pantalla de producto y no hay ruta equivalente; inventar una violaría S5. Si el director quiere una portada en la app, es una decisión de producto aparte.

**L4.** Deltas raíz (auditoría en curso, pares design PNG vs app PNG):
- **NAV compartida (afecta a todos los frames)**: el diseño tiene DOS navs — landing: `■ CRYPTODUELS | Juegos · Cómo funciona · Transparencia · FAQ | Iniciar sesión [Entrar a la arena]`; producto: `■ CRYPTODUELS | Arena · Juegos · Historial · Billetera | [⊙ 38,50 USDC] [Depositar] (KA)` con tira de métricas debajo (EN JUEGO · EN ESCROW · RESUELTOS HOY · MEDIA | ● RONIN · BLOQUE). La app usa un único nav en ambos climas: `CryptoDuels | Lobby · Billetera · Historial | Explorar duelos [Jugar ahora/Conectar billetera]`.
- **F13 landing**: clima DÍA ausente (app renderiza noche; S3 violado), eyebrow pill «EN VIVO EN RONIN» vs `■ DUELOS P2P · RONIN · USDC`, H1 «Nada queconfiar.» (falta espacio de palabra), CTA secundario sin icono ▷ y apagado, orden de trust strip, línea «● 1.284 jugadores…» ausente, banda de 4 stats ausente, ticket: sin iniciales KA/SI, sin «ganador»/T6, «+9,60» no en verde, etiquetas de recibo en mayúsculas vs Title Case del diseño.
- **F07 wallet**: app desconectada (ceros — correcto por S5) pero ESTRUCTURA difiere: diseño = 2 columnas (Saldo con desglose DISPONIBLE/EN JUEGO (ESCROW)/EN RETIRO + Últimos 30 días con filas Ganadas/Win rate/Volumen/Comisiones) + tabla Movimientos con pestañas Todo/Duelos/Depósitos/Retiros; app = 4 tarjetas (Saldo, En juego, En retirada, Últimos 30 días vacío) + Movimientos con menos pestañas y vacío.
- **F08 deposit**: app sin captura de estructura aún (PNG listo); diseño incluye stepper 1 Monto–2 Firma–3 Acreditable, card de monto + pills 5/10/25/50/100 + «RECIBIRÁS/SIN COMISIÓN», Resumen (Comisión, Gas de red, Saldo actual, TOTAL A PAGAR, DESTINO vault), barra inferior de 3 garantías.

**L5.** Plan de oleadas de fix (una a la vez: el validador del runtime exige un solo writer vivo bajo `apps/web`):
- **W1 nav/shell** (EN VUELO, `mvtdtw7x-7-8l6q`): nav de producto (■ CRYPTODUELS, Arena/Juegos/Historial/Billetera, chip saldo+Depositar+avatar), variante de landing (secciones + Iniciar sesión + Entrar a la arena), tira de métricas de plataforma bajo el nav en rutas de producto. Superficies: `shared/ui/**`, `LandingNav*`, `(app)/layout.tsx`.
- **W2 landing**: clima día (S3), frame13 (eyebrow ■, H1 «queconfiar», CTA rectangulares, trust, banda stats), frame14 (01/ labels, grid 2×3, copy de tarjetas desde GAME_META solo campos de display, pasos horizontales), frame15 (contraste bullets, CTA «Leer el contrato», fee-table), frame16 (FAQ+CTA card+footer). Superficies: `landing/**`, `app/page.tsx`, `app/tokens/*.css`, `packages/shared/.../games.ts`, `games/ui/GamesFamily*`. **Conflicto de casing resuelto por adelantado**: GGA exige «Cara o cruz» (es su propio ejemplo en GGA-rules.md:12) y el diseño escribe «Cara o Cruz» → manda GGA (precedente «Tasa de victorias»), el delta de casing de nombres se documenta como desviación aceptada; las DESCRIPCIONES sí se copian exactas del diseño (sentence case, sin conflicto).
- **W3 wallet**: 07 2-col con tiles internos + 4 pestañas de Movimientos; 08 stepper Monto→Firma→Acreditable + presets 5/10/25/50/100 + Resumen completo; 09 stepper Monto→Firma→Enviado + DISPONIBLE + Resumen; Máximo se conserva (S9, extra deliberado). Superficie: `src/wallet/**`.
- **W4 history/games/practice**: 10 (stats cards + filtros + tabla 7 colas; el estado vacío se queda cuando no hay datos), 11 (card «¿Por qué una sola cola?» + copy GAME_META), 12 (segmented games, dificultad 3 toggles con ELO, board preview, stats). Superficies: `src/history/**`, `src/games/**`, `src/practice/**`.
- **W5 lobby/matchmaking/duel**: 01 (tiers TIER 01-06 + $N + «Ganas …» + seleccionado, CTA con monto, session stats, espera media, en vivo con mock), 02-06 (estructura de estados: capturas con el harness de estados `shoot-states.cjs` + envs mock), 17/18 (móvil). Superficies: `src/lobby/**`, `src/matchmaking/**`, `src/duels/**`.
Verificación por ola: suites enfocadas + tsc + biome (worker) → re-screenshot del padre + comparación visual con el PNG de diseño → commit del padre con gates.

**L6.** Meta relanzada (`6b5414b7`) con regla nueva del director: «Importante mirar los docs del proyecto para captar alguna inconsistencia del diseño y no introducirla, como que los juegos rápidos tienen un apartado único y no se seleccionan individualmente». Verificado en `docs/product/SPEC.md` §5 (normativo): azar = «el jugador **no** elige el juego. Una cola única por tier… El juego se decide **una vez por pareja**, no por jugador»; habilidad = «el juego sí importa. Cola separada por juego y tier»; **PPT (5) retirado 2026-10-25** (histórico; GAMES.md: «está retirado del producto pero sigue en el código»). El lobby actual VIOLA ambas: `InstantPanel` lista 5 chips seleccionables (Ajedrez id3 — habilidad — dentro de la cola instantánea; PPT retirado) y `handleSearch` ni siquiera usa `selectedGameId` (push `/matchmaking?tier=N` sin game). El frame01 del diseño (4 chips) es coherente con el doc si los chips son decorativos. **Fix doc-first asignado a W5**: (a) chips de azar = 3 activos (Cara o cruz, Dados, Mayor o menor), NO interactivos; (b) fuera Ajedrez y PPT del panel instantáneo; (c) selector de habilidad (Chess/Pong, role radio, cola por juego) con CTA a `/matchmaking?game=N&tier=N` — el contrato e2e de `lobby.spec.ts` (radios ajedrez/pong + `waitForURL **/matchmaking?game=3&tier=1`) lo exige; (d) `DuelIntentSection.gameType` se alimenta solo del juego de habilidad elegido (azar por defecto 0). Además: los e2e de lobby apuntaban al nombre muerto «Buscar oponente» (el CTA real es «Buscar duelo · N USDC») — `helpers.ts` y `lobby.spec.ts` parcheados a `/buscar duelo/` (hallazgo S9: specs rotos desde las waves, la CI no corrió por billing).

**L7.** Auditoría de estados poblados (capturas `01/03/05/07/10-*-populated` vs frames):
- **01 vs o92dU**: nav producto conectado ✓ (chip 250,00 USDC + Depositar + 0x7a3F…8b12), tira con divisores ✓, session stats ✓. Deltas W5: tiers «1.00 USDC/Ganar 1.90/5% comisión» vs «TIER 01/$1/Ganas 1,90 USDC/5% esquina» + tier seleccionado con borde; chips de juegos (L6); CTA con monto del tier; «En vivo ahora» con filas de duelo (mock debe proveerlas; vacío solo si no hay datos, S5).
- **05 vs G3p47g**: badge/H1/copy ✓. Deltas: monto NARANJA vs VERDE del diseño; tiradas en dos cards con nombres de jugada (Papel/Piedra + VS + GANADOR/PERDEDOR) vs panel horizontal simple del diseño (TÚ 5 | RIVAL 3 | juego+tier); banda de receipts del diseño (TRANSACCIÓN/SOLICITUD VRF/BLOQUE/COMISIÓN) incompleta en app (COMISIÓN/TRANSACCIÓN; SOLICITUD VRF = omisión ya documentada del frame10; BLOQUE falta); «Ganaste.» naranja vs blanco.
- **03 vs SeaX1**: nav compacta del matchmaking vs nav producto+tira del diseño; card sin pods/VS/countdown/tx; falta «Ver el duelo on-chain»; CTA sin ↗; el mock asignó PPT (retirado) → mock de cola solo 0/1/2 (L6).
- **Spec W5 cerrado** (superficies `src/lobby/**`, `src/matchmaking/**`, `src/duels/**` + mock de colas si vive en matchmaking): (a) L6 completo — instant = 3 chips azar NO interactivos, fuera Ajedrez y PPT, selector habilidad Chess/Pong (role=radio) con CTA `/matchmaking?game=N&tier=N`, `DuelIntentSection.gameType` solo desde habilidad, mock de asignación solo 0/1/2; (b) nav producto + tira en matchmaking y duelo (reemplaza la nav compacta); (c) 03: card con pods KA/SI + VS + countdown + bote/ganador/tx + link «Ver el duelo on-chain» + CTA con ↗; (d) 05/06: monto verde/rojo, panel de tiradas horizontal del diseño, banda de receipts con BLOQUE (SOLICITUD VRF sigue omitido), «Ganaste.»/«Perdiste.» en tinta; (e) 01: tiers al formato del diseño + seleccionado + CTA con monto + En vivo con filas mock; (f) 17/18 móvil alineado a lo anterior.

**L8.** Auditoría poblada de 07 y 10 (para W3/W4):
- **07 vs iKvf8** (`07-wallet-populated.png`): nav conectada ✓ y tira plataforma ✓; la tira de USUARIO del header (EN JUEGO (CUSTODIA)/EN RETIRO) sigue presente = la que W3 retira; 4 cards sueltas vs diseño 2 columnas con tiles internos; «Últimos 30 días» solo 1 fila (GANADAS) vs 4 del diseño; Movimientos 2 pestañas vs 4; filas sin sub-línea ni hash (diseño: icono+título+sub+importe+fecha+hash).
- **10 vs DY5Hf** (`10-history-populated.png`): estructura ✓✓ (4 stats, filtros, 8 columnas, footer «virtualizado, no paginado» + Cargar más). Deltas W4: eyebrow «HISTORIAL · 248 DUELOS» blanco vs accent del diseño; columna RIVAL vacía/desalineada en filas (el mock no provee rival o la celda cae mal); RESULTADO texto plano vs pills GANASTE/PERDISTE/REEMBOLSADO; VOLUMEN «+2.846,00» con + de más (diseño «2.846,00»); el mock de historial incluye PPT (retirado, L6); nombre «Lanza dados» vs «Dados» (revisar GAME_META vs diseño).
- W4 (history/games/practice) recibirá estos deltas como su spec; el PPT del mock y cualquier dato retirado se alinea con SPEC §5.
**L9.** (directiva del director, 2026-10-29): «elimina de la UI lo de piedra, papel o tijera». Auditoría completa
tras el arreglo del lobby: PPT seguía ofreciéndose en /games (GAME_META enumerado sin filtro) y en la landing
(card hardcodeada), y se citaba en el FAQ. Aplicado el patrón de GAMES.md («retirado del producto, sigue en el
código»): flag `retired: true` en GAME_META + filtro en las superficies de listado; FAQ sin PPT; mock de duelo
sin la partida RPS. Además, renombrado del registro a los nombres del diseño en sentence case («Dados»,
«Mayor o menor») y consumidores alineados (VerifyContent, ContextPill fixture, e2e history/landing). Commits:
5e013b4d (PPT fuera del listado), e8ab4aac (extracción DRY: StepBadge/FlowBackLink/SummaryRows — el gate de
clones detectó 3 duplicados del commit wallet), 5c5c4bd8 (nombres del registro + FAQ). Verificación: suite web
completa 293/2596 verde, tsc 0, DRY 0 clones nuevos, cobertura 8/20 OK (los strings de PPT del inventario del
diseño salen de la copia por directiva del director: desviación documentada frente al frame).

**L10.** Cierre del goal (`dae86ae2`): migración completa y verificada por visión en vivo contra los exports del MCP de Pen (lobby, /games, landing, wallet, estados poblados). Unidades commiteadas: W1 `0d6ff6e6` (nav/shell), W2+W2b `0d74afab` (landing día), C `794e585a` (e2e lobby), D `1d48d76a` (footer real + barra contrato frame14), E `e2e1b63e` (wallet), F `21d0107e` (history/games/practice), G `3adf4946` (cola única lobby + matchmaking/duel), `5e013b4d`+`5c5c4bd8` (PPT fuera + nombres registro), `e8ab4aac` (DRY). Gates finales: web 293/2596, worker 288/2941, contracts 710, tsc web+worker 0, lint 0 errores, DRY 0 clones nuevos, frame-coverage 8/20 OK. Pendiente de decisión del director: push de la rama y PR/merge (CI en rojo por billing, no por código).
