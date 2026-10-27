# Product baseline v1.0 — CryptoDuels

**Objetivo:** fijar una definición normativa, no contradictoria, de producto, dinero, juegos y estados. La arquitectura técnica queda fuera de esta congelación (decisión del director, 2026-10-25).

**Estado:** en curso.

## Specs

- **S1 — Alcance del baseline.** «Producto y reglas (dinero, juegos, estados)». Congela visión, economía, catálogo de juegos y máquina de estados. La arquitectura técnica queda revisable mientras no cambie el contrato con el jugador.
- **S2 — Reembolso canónico.** «Comisión retenida + bounty (ECONOMY actual)». La comisión se gana al emparejar; 0,10 USDC al ejecutor de `expireDuel`; el resto a partes iguales. Nano devuelve 85 %.
- **S3 — Gas y VRF.** «Sí: mainnet solo con AA y gas del jugador». Ningún flujo de mainnet puede depender de que la plataforma aporte cripto. ADR-0022 es requisito de lanzamiento, no roadmap.
- **S4 — Escala del MVP.** «Single-instance robusto, escalado diseñado y no desplegado». El MVP corre en una instancia con límites medidos; el diseño de escalado horizontal existe como decisión documentada, no como despliegue.
- **S5 — Fuente única por hecho.** Un valor numérico (fee, tier, gas, versión) vive en un solo documento; el resto enlaza. Cambiar el baseline exige ADR nuevo + bump de versión, nunca editar el pasado.
- **S6 — Documentos históricos.** Todo documento que describa un estado superado lleva `Status: historical` y no se cita como verdad vigente.
- **S7 — No inventar requisitos.** Lo no decidido se marca `[PENDIENTE]`, no se rellena por inferencia.
- **S8 — Integridad del índice.** `docs/README.md` indexa cada archivo una vez, con fecha coherente con el `Currency:` del documento.

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
|---|---|---|---|---|
| T1 | Crear `docs/product/VISION.md` (problema, audiencia, propuesta, no-objetivos, métricas, criterios de lanzamiento) | S1, S4, S7 | inline | — |
| T2 | Reescribir `docs/product/SPEC.md` como contrato normativo: alcance, glosario, dinero, catálogo, máquina de estados, confianza | S1-S3, S5 | inline | — |
| T3 | Corregir `docs/product/ECONOMY.md`: tabla canónica, ejemplo contradictorio, reembolso único | S2, S5 | inline | — |
| T4 | Corregir `docs/product/GAMES.md`: fórmula CoinFlip, estado por juego, numeración, fase v2 marcada | S1, S5, S6 | inline | — |
| T5 | Corregir `CONTEXT.md`: cross-tier eliminado, skill games, definición de operator | S1, S5 | inline | — |
| T6 | Corregir `docs/product/SECURITY.md`: reembolso, catálogo VRF, estado skill, owner real; añadir colusión/sybil | S2, S6, S7 | inline | — |
| T7 | Marcar históricos y corregir erratas factuales: `SAIGON-E2E.md`, `ARCHITECTURE.md`, `PHASES.md`, `RONIN.md`, `STACK.md`, `PRE-MAINNET-CHECKLIST.md`, `threat-model.md` | S5, S6 | inline | — |
| T8 | Reconciliar `docs/README.md` y verificar enlaces/fechas | S8 | inline | — |

## Log

**L1 — Petición original del director (verbatim):**

> Mira, esta sesión va a ir encarada en los documentos del proyecto y AGENTS.md o normas a seguir, principalmente. Primero, quiero que revises los documentos del proyecto para que entiendas la idea de lo que quiero hacer (CryptoDuels), y veas a su vez posibles incoherencias o errores. No vamos a tener en cuenta el código actual, porque eso es otro objetivo distinto. Vamos a sentarnos a definir bien el proyecto de forma inalterable, para tener bien una idea de cómo hacer las cosas y no estemos dando saltos constantemente. ¿Te parece? Una instrucción general que suelo dar es "Contexto: CryptoDuels es una plataforma web3 profesional, un proyecto serio y de largo plazo, el proyecto de mi vida; todo lo que produzcas debe tener calidad de producción, no de prototipo ni demo, y aunque la previsión inicial es suave con pocos jugadores, el proyecto debe estar diseñado para soportar miles y decenas de miles de jugadores activos diarios con miles de concurrentes en picos gracias a un trabajo expecional de ingeniería, por lo que debes justificar las decisiones de arquitectura bajo esa carga, siempre hablando en términos simples hacia mí. Usa las versiones y prácticas vigentes de cada tecnología (best practices y mejores estándares de 2026 de cualquier área), sin nada deprecado ni legacy, y aplica tanto estándares del gaming clásico como del gaming web3. Tienes acceso a búsqueda web, así que puedes buscar en internet lo que quieras, priorizando siempre la documentación oficial sobre cualquier otra fuente. Antes de responder, haz una autocrítica de tu solución buscando errores, vulnerabilidades y casos límite; incluye tests automatizados para cada feature (unitarios, de integración y E2E/golden tests cuando aplique) con instrucciones para ejecutarlos; lista los casos de uso y casos límite cubiertos, priorizados por riesgo, junto con los que quedan fuera; y cierra indicando las decisiones clave con sus trade-offs, los riesgos de seguridad y qué falta para llegar a producción. Si falta información crítica (stack, cadena, presupuesto), pregunta antes de asumir, y si existen varias alternativas válidas, compáralas brevemente y recomienda una."

**L2 — Auditoría documental (2026-10-25).** 30 incoherencias detectadas y verificadas con `path:line`. Bloqueantes: ejemplo de fee (600 vs 400 bps), doble modelo de reembolso, fórmula CoinFlip `seed >> 8 % 2`, fee receivers inmutables apuntando al EOA, `callbackGasLimit` 500k vs 1,1M medido, `setChoice` sin coste. Altas: cross-tier, skill games post-MVP vs implementados, ADR-0023 pendiente cuando existe 0024, owner Safe vs EOA, solc 0.8.28 vs EVM osaka, Waypoint vs Stash, Chainlink vs Ronin VRF.

**L3 — Decisiones del director (2026-10-25).** S1 producto y reglas; S2 comisión retenida + bounty; S3 AA y gas del jugador como requisito de mainnet; S4 single-instance robusto con escalado diseñado.

**L4 — Hecho verificado para la máquina de estados.** `enum DuelStatus { NONE, ACTIVE, RESOLVED, CANCELLED, EXPIRED }` en `contracts/contracts/CryptoDuelsVaultAdmin.sol:48`. El empate de skill se resuelve como `RESOLVED` con `SkillDuelDrawDecided`, no como estado propio.

**L5 — Fuera de alcance de este baseline.** Plan de capacidad (`CAPACITY.md`), protocolo WS canónico, modelo de datos Redis, y arreglo de versiones del stack más allá de la errata factual. Se registran como deuda, no se congelan aquí.

**L6 — Verificación aritmética (2026-10-25).** Las dos tablas de dinero del baseline (`SPEC.md` §4.1 y §4.4, `ECONOMY.md`) se recalcularon con `floor` sobre 6 decimales y coinciden al céntimo: comisión 0,20/0,60/1,00/2,00/3,00/5,00; premio 1,80/9,40/19,00/48,00/97,00/195,00; devolución por jugador al expirar 0,85/4,65/9,45/23,95/48,45/97,45 (85,00 %/93,00 %/94,50 %/95,80 %/96,90 %/97,45 %). Ninguna cifra es estimada.

**L7 — Hallazgo nuevo: Waypoint deprecado (2026-10-25).** `.pi/skills/ronin-waypoint-integration/SKILL.md:39` documenta que Ronin Waypoint fue reemplazado por **Ronin Stash (Privy)** y que la migración **venció el 2026-09-30** (extendida desde el 16-sep). `RONIN.md`, `STACK.md` y `PHASES.md` siguen describiendo Waypoint como stack vigente. Es errata factual con fecha vencida, pero adoptar Stash es una decisión de stack del director: se marca la discrepancia en los documentos y se registra aquí como decisión pendiente, sin reescribir la integración por inferencia.

**L8 — Hueco cerrado: colusión.** `SECURITY.md` no cubría auto-duelos, lavado de volumen ni multicuenta. Añadida sección con cuatro ataques, todos **sin mitigación**, y una consecuencia normativa: ningún leaderboard con premio ni campaña de incentivos puede lanzarse mientras esas filas sigan abiertas. No bloquea el MVP de duelos; sí bloquea incentivos.

**L9 — Barrido de erratas factuales completado (2026-10-25).** 11 ediciones en 7 archivos, verificadas: `SAIGON-E2E.md` marcado histórico; `ARCHITECTURE.md` ADR-0023→0024, «backend cae» distingue azar/habilidad, duplicado `fee collection` eliminado; `PHASES.md` las tres líneas de «fondear contrato con RON» anuladas por ADR-0022 y el monitoreo reorientado al jugador/bundler; `RONIN.md` refund del VRF marcado verificado y nota de discrepancia `osaka`/solc; `STACK.md` nota de discrepancias de versión; `PRE-MAINNET-CHECKLIST.md` B20 de N/A a DONE (hay 21 workflows y 16 usan `--frozen-lockfile`) con conteo recalculado; `threat-model.md` Chainlink VRF → VRF nativo de Ronin.

**L10 — Decisión de wallet (2026-10-25): ADR-0027 aceptado.** Waypoint está retirado; el plazo real de migración fue el **2026-10-16** (prórroga del 2026-10-02), no el 30-sep que decía la skill. La documentación oficial remite a Privy para Stash, no a `tanto-widget`. Decisión: **MVP solo con wallets de firma propia** (Ronin Wallet EIP-6963 + WalletConnect/Reown); keyless pospuesto a post-MVP con Privy directo; `tanto-widget` fuera del camino crítico. Razón de fondo: el MVP no tiene usuarios sin wallet — el jugador inicial de Ronin ya tiene USDC; apostar el camino del dinero a un SDK cuyo backend está apagado es el peor trade posible. Actualizados: `adr/0026`, `RONIN.md` (4 secciones), `STACK.md` (3 filas), `PHASES.md` (Fase 3), `docs/README.md`, `.pi/skills/ronin-waypoint-integration/SKILL.md` (fecha corregida).

**L11 — Deuda operativa abierta por L10.** No existe runbook para usuarios que tengan saldo en una dirección Waypoint no migrada: conservan el USDC on-chain pero no pueden firmar el `withdraw`. Requiere comunicación y, si el saldo es relevante, soporte manual. No bloquea mainnet (no hay usuarios de producción aún), sí bloquea cualquier comunicación de lanzamiento.

**L12 — Revisión nativa del baseline (2026-10-25).** El sistema ofreció revisar la rama acumulada (49 commits, 229 archivos). Se rechazó por contrato: el candidato es una unidad de trabajo, no la rama entera. Se revisó `ffab30c8` acotado con `baseRef` (17 archivos, lentes risk + readability) → **aprobado**, autoridad quemada. Cinco hallazgos informativos; tres eran defectos reales y se corrigieron en `94c8df88` (typo `pendan`, vocabulario de estados del checklist, `ENVIRONMENTS.md` sin `Status`). Los otros dos se mantienen a propósito: la sección de colusión documenta un riesgo sin mitigar y la nota de Waypoint en el ADR es la instrucción de retirada.

**L13 — Bifurcación real con main (2026-10-25).** `main` NO es ancestro de esta rama: merge-base `0c0f6651`, main avanzó **40 commits** por su lado y esta rama **50** por otro. Al probar la extracción de la rebanada sobre main (rama temporal, abortada y borrada) apareció un defecto que solo existe al integrar: **colisión de numeración de ADR**. Main ya tiene `0026-matchmaking-off-chain-commit-on-chain.md`; el ADR de wallets también era 0026. Corregido: renumerado a **0027** con las 19 referencias actualizadas (`2019686b`). Prueba adicional que confirma que era necesario: `MATCHMAKING-CONSTITUTION.md` referencia `ADR-0026` apuntando al ADR de matchmaking — con la colisión, esas referencias habrían quedado ambiguas.

**L14 — Las dos rebanadas no son independientes.** Aplicada la rebanada de docs sobre main, queda **un** enlace roto: `docs/README.md -> testing/TESTING-GUIDELINES.md`, porque ese documento pertenece a la rebanada de tests/anti-slop y no existe en main. Es una **dependencia de orden**, no un defecto: la rebanada de documentación se integra después de la de tests, o bien esa fila del índice se mueve con ella. Registrado para no descubrirlo en el PR.

**L15 — Artefacto ajeno detectado.** `apps/worker/wire-report.json` (69 KB, reporte de 179 tests del 2026-10-22) está untracked y en esta rama está ignorado por `.gitignore:118`, pero **en main no**. No es mío: no se borra ni se commitea. Se deja como está.

**L16 — Rebanadas separadas y publicadas (2026-10-25).** El trabajo ajeno **ya tenía PR**: #1506 `test(tooling): adopt anti-slop testing and delete the Redis fake`, abierto, y la copia local era idéntica a la remota (0/0 de diferencia). No había nada que pushear: ya estaba arriba. Lo que sí faltaba era que esta rama dejara de arrastrarlo.

- Nueva rama `docs/product-baseline-v1-clean` creada **desde main** (no desde la rama de tests), con los commits de documentación recogidos por cherry-pick. Resultado: **5 commits, 18 archivos, +886/−139, cero archivos de código**.
- `docs/product-baseline-v1` (la original, sobre la rama de tests) queda como referencia local; su contenido ya está en la limpia.
- PR **#1529** abierto contra main: `MERGEABLE`.
- Al rebasar aparecieron dos problemas que solo existen al integrar: (a) la colisión de ADR ya conocida, resuelta a 0027; (b) el enlace a `testing/TESTING-GUIDELINES.md`, que crea #1506 y no existe en main — la fila se retira del índice con nota fechada que nombra #1506, para que el índice no tenga enlaces muertos en ningún orden de integración.
- Estado de #1506: **`CONFLICTING`** contra main (212 archivos, +8545/−5439). No es de esta rebanada, pero condiciona el orden: si #1506 se cierra sin mergear, la fila de TESTING-GUIDELINES no se añade nunca.

**L17 — La pregunta de solc se resolvió con un hallazgo más grave.** Se investigó el par `solc 0.8.28` + `osaka` y apareció **SOL-2026-7** (`YulOptimizerKnowledgeBaseStaleBookkeeping`), publicado el **2026-10-22**: afecta a **0.8.19–0.8.37**, corregido en **0.8.38**, requiere optimizador Yul, y con `--via-ir` afecta a *cualquier* código. El repo cumplía todas las condiciones (`optimizer.enabled` + `viaIR: true`). Efecto: una lectura puede devolver un valor obsoleto o una escritura necesaria puede eliminarse — en el contrato que custodia el USDC. `foundry.toml` era además **incompilable**: declaraba `solc 0.8.28` + `evm_version "osaka"` y 0.8.28 **rechaza** ese fork (verificado ejecutando el binario).

**L18 — El EVM se midió, no se creyó.** `eth_getBlockByNumber` sobre Saigon bloque **56.833.230**: `requestsHash` presente (EIP-7685, **Prague**), más los campos de Cancun y `withdrawalsRoot` de Shanghai. La cadena ejecuta **al menos Prague**. `osaka` no se puede demostrar desde cabeceras porque no añade campo de bloque. Decisión: solc **0.8.38** + `evmVersion: "prague"` explícito en Hardhat y Foundry (ADR-0028).

**L19 — La suite Foundry llevaba tiempo sin compilar.** Dos roturas preexistentes, verificadas contra el estado original con `git stash`: (a) tres tests de invariantes desestructuraban 10 de los 12 campos de `Duel`; (b) Foundry compilaba sin `via_ir`, un pipeline distinto al de producción. Consecuencia: **los cuatro invariantes formales (accounting, fee exactness, inDuel, VRF idempotency) nunca se ejecutaban**. Ahora corren y pasan. Se alineó Foundry con producción para que validen el bytecode que mainnet vería.

**L20 — Límites reales del worker, medidos.** `CAPACITY.md`. El techo duro es **20 partidas de Pong por proceso (40 jugadores)**, por `PONG_MAX_CONCURRENT_GAMES`, con un único bucle compartido a 125 Hz que avanza y difunde *todas* las partidas en un tick. Ajedrez permite 100 partidas porque no tiene bucle de física — lo que demuestra que el problema es el bucle de Pong, no la plataforma. La única medición real del repo es un test de carga sobre 20 partidas con reloj simulado. Todo lo demás (latencia extremo a extremo, Redis, RPC, RSS, GC, multi-instancia, tormentas de desconexión) **no está medido** y así se declara.

**L21 — Verificación del bump de solc.** Compilación limpia: 18 archivos, solc 0.8.38, target `prague`. **710 tests de Hardhat** y **23 de Foundry** en verde. **Storage layout idéntico 48/48** en `label|slot|offset` (el chequeo que decide si el upgrade del proxy es seguro). Bytecode del vault: 23.060 bytes, bajo el tope EIP-170 de 24.576. Nota: sin `viaIR` el vault mide 24.806 y **no cabría** — por eso no era alternativa quedarse en 0.8.28 desactivando el optimizador.

**L22 — Dos rebanadas nuevas y una retirada.** `#1529` (docs) y `#1531` (contratos). `#1530` se abrió y se cerró: estaba apilado sobre la rama de docs y mostraba 55 archivos en vez de los 37 de contratos. Lección: **una rama creada desde otra rama de feature arrastra su historia al PR**; hay que rebasar sobre `main` antes de abrir.

**L23 — Novena revisión del gate: un CRITICAL real y una verificación que refuta mis propias conclusiones.** El refuter confirmó `R3-date-skip-format-b`: `checkIndexDates` filtraba con `/^\|\s*\[/`, así que las 17 filas de constitución (formato B, `| **N** — [x](x) | área | fecha |`) **se saltaban enteras la comprobación de fechas** mientras el resumen afirmaba que todas las filas con fecha habían sido comprobadas. Reproducción: poner `2025-01-01` en una fila de constitución → `exit 0`. Tras el fix (`parseIndexRows` define qué es una fila de índice: celda 1 con enlace `.md`; eso excluye el mapa de clases, cuyo enlace está en la celda 2) → `exit 1`, 659 días detectados. Commit `7b82c1e9`, revisión **aprobada** con recibo quemado sobre `4e20294c…`. 64 tests del gate, 296 en `pnpm test:hooks`.

Dos correcciones a cosas que yo había afirmado: (1) atribuí el bloqueo de la ronda 8 a un defecto del proveedor; en realidad era **mi orden** — el binding del plan de corrección fija el target *previo*, así que el plan va **antes** de commitear, y el binding debe copiarse **completo** (se me cayó el miembro `validationRequest` y lo rechacé yo mismo). (2) El vocabulario de lentes aceptado hoy es `review-reliability`, no `reliability`; mi conclusión de ayer («objeto sí, cadena no») era falsa: la variable era el nombre de la lente.

**Seguimiento abierto (advisory, no reabre la revisión):** `pendingChangePaths()` pide `-z`, pero lo parsea como el formato humano. Con `-z` git emite `R  nuevo\0viejo\0`: el path nuevo entra bien por casualidad de orden, y el registro viejo, sin prefijo de estado, se trunca con `slice(3)` y entra como basura (`["z.md","d"]` medido). La rama `" -> "` es código muerto con `-z`. Hoy no altera ninguna decisión porque esa ruta espuria nunca coincide con `docs/…`; es deuda latente. ArregloPropuesto: consumir el registro emparejado y eliminar la rama de flecha, con test de renombrado.

**L24 — Cerrado el advisory de `-z` (seguimiento de L23).** `pendingChangePaths()` pedía `git status --porcelain -z` y lo parseaba con las reglas del formato legible. Extraído a `parsePendingPaths()` (puro, exportado) y corregido: se consume el registro emparejado del renombrado/copias y se elimina la rama `' -> '`, que con `-z` nunca se ejecuta.

Dos hallazgos propios durante la verificación, ambos con prueba:

1. **La rama de flecha no era inofensiva.** Leía el formato legible sobre el *nombre del fichero*: un documento llamado `docs/a -> b.md` se convertía en `b.md`, una ruta inexistente, y por tanto esa ruta pendiente dejaba de contarse. Test `un nombre que contiene " -> " NO se parte`.
2. **`i++` parecía redundante y no lo es.** El filtro de forma (`entry[2] === ' '`) descarta casi todo registro suelto, pero git admite nombres que *parecen* un registro de estado: renombrar un fichero `R  viejo.md` emite exactamente esa cadena como segundo registro. Test `el consumo del par es necesario, no redundante` — escrito antes de saber si hacía falta, y sigue rojo al quitar `i++` (mutación M9a).

Y una lección de mutación: **M9c (`trim()`) quedó sin cobertura** con mi primer test de espacios, porque probé espacios *internos*, que `trim()` no toca. Añadido el caso con espacio al final y al principio del nombre; ahora la mutación pone rojo. Un test que no detecta la mutación es decoración, igual que en L23 con la exención de versión.

Verificado: 77 tests del gate (`node --test scripts/hooks/check-doc-classes.test.mjs`), 309 en `pnpm test:hooks`, `pnpm lint` exit 0, gate exit 0. Dos tests de integración ejecutan **git real** en un tmpdir (145 ms y 123 ms, `skipped 0`), para que el contrato del formato lo afirme git y no mi memoria. No se hizo la prueba con un renombrado real dentro de `docs/` del repo: habría alterado el índice del usuario para un demo, y el contrato ya está clavado contra git en el test.
