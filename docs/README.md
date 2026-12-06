# Documentación de CryptoDuels

Índice de `docs/`. Cada archivo aparece exactamente una vez. Generado y
verificado contra el árbol de git; reorganizado físicamente el 2026-09-19
(`product/`, `constitutions/`). La columna «Último cambio» **no se escribe a mano**: la comprueba
[`scripts/hooks/check-doc-classes.mjs`](../../scripts/hooks/check-doc-classes.mjs) contra el último
commit que tocó el documento.

**Qué significa exactamente esa fecha.** Es la fecha del **último commit que tocó el
documento**: cuándo cambió su contenido por última vez en el repositorio. No es la fecha en que
alguien lo revisó, porque esa no la puede comprobar ninguna máquina.

Por eso la comprobación es **unidireccional**: la fecha de la columna no puede ser **anterior** al
último commit (eso sí es un índice desactualizado), pero puede ser posterior (revisaste más tarde de
lo que se commiteó). Hay una tolerancia de un día, que cubre la diferencia de zona horaria entre el
reloj del equipo y la del commit.

La referencia es **siempre** la fecha del commit, nunca la fecha de modificación del fichero: esa
última la reescribe un clone o un cambio de rama sin que el contenido haya cambiado, y convertía un
checkout normal en un falso positivo.

Los ADR son la excepción: su columna «Fecha» es la fecha de la **decisión**, que es inmutable por
definición, así que quedan fuera de esta comprobación.

**Idioma**: los documentos de este árbol están en español por decisión del
director (2026-09-19). Excepción histórica: los ADRs (`docs/adr/`) no se
reescriben — solo se superseden con uno nuevo (`docs/templates/adr.md`).

## Qué clase de documento es cada documento

Un documento no puede ser seis cosas a la vez. Cuando se mezclan, nadie sabe si una frase es un
**requisito** o una **observación** — y entonces una frase vieja se lee como si fuera una norma.
Este árbol separa **seis propósitos** y les da a cada uno un **contrato distinto**.

Las cuatro primeras vienen de Divio (*The Documentation System*, hoy el marco **Diátaxis**).
Las dos últimas vienen de **ISO 9001:2026, cláusula 7.5**, que distingue la información documental
que se **mantiene** (políticas, procedimientos: vivos, con revisión periódica) de la que se
**retiene** (registros: informes de auditoría, resultados de un escaneo; evidencia de que algo se
hizo, y que **no se actualiza después de completarse**). Este árbol tenía seis documentos retenidos
tratados como vivos — registros con fecha en el título que nadie etiquetó como tales.

| Clase | Ciclo | Responde | ¿Lleva datos del mundo real? | ¿Quién tiene la razón cuando discrepan? |
|---|---|---|---|---|
| **N** — Norma | se mantiene | *¿Cómo DEBE ser?* | **No** | **El documento.** Si el código no coincide, el código está mal |
| **F** — Ficha técnica | se mantiene | *¿Qué ES hoy, exactamente?* | **Sí, con fecha obligatoria** | **La realidad.** Si el dato no coincide, la ficha está vieja |
| **R** — Recetario | se mantiene | *¿Cómo se hace el paso a paso?* | Cuando el paso lo exige | La realidad. Si el paso falla, el recetario está roto |
| **D** — Decisión (ADR) | se retiene, inmutable | *¿Por qué se eligió esto y qué se descartó?* | Al firmar la decisión | **El ADR.** Se supera con otro, no se edita |
| **X** — Registro | se retiene, inmutable | *¿Qué se midió o se ejecutó, y cuándo?* | **Sí: el dato es la evidencia** | **La fecha.** Un registro no se corrige: se hace otro run y se añade |
| **T** — Plantilla | molde | *¿Cómo se escribe uno de estos?* | No | El documento que se genera a partir de ella |

**Dónde se declara la clase** — y por qué no en todos los ficheros:

> Una convención vive donde se puede hacer cumplir. Si la **ruta** determina la clase, la clase es
> la ruta, y no se escribe en el fichero: `docs/adr/**` es **D** por estar ahí, `docs/constitutions/**`
> es **N**, `docs/templates/**` es **T**. Esos 45 documentos no llevan cabecera de clase porque no
> pueden equivocarse: mover el fichero cambia su clase, y el gate lo detecta.
>
> Donde la ruta **no** determina la clase, la cabecera la declara y el índice debe coincidir.
> La ruta no basta en `product/`, `runbooks/`, `security/` y la raíz, y no es una sutileza:
> [`runbooks/ci-runners.md`](runbooks/ci-runners.md) es una **política** (N) viviendo en la carpeta
> de recetarios, y [`runbooks/wsl-setup.md`](runbooks/wsl-setup.md) es un **registro retirado** (X).
> Etiquetarlos por carpeta habría sido falso en los dos casos.

**La regla que hace esto útil** — y la que evita el fallo que ya ocurrió dos veces en este árbol
(`STACK.md` listaba un paquete inexistente; `RONIN.md` daba dos versiones distintas del compilador
en el mismo archivo):

> Una **N** no cita versiones, direcciones, precios ni conteos de archivos.
> Una **F** no formula reglas de producto.
> Si una frase de una **N** depende de cómo esté el código hoy, no es una norma: es una **F**, y va
> a [`CODE-STATE.md`](product/CODE-STATE.md).

**Cuándo cambia una N:** solo con un ADR nuevo. Una N no se «actualiza» porque cambió el código.
**Cuándo se actualiza una F:** cuando cambia el dato. Se le reescribe la fecha.
**Cuándo se toca un X:** nunca. El registro dice qué se midió el día que se midió. Si el dato cambió,
se ejecuta de nuevo y se añade otro registro; reescribir el viejo borra la evidencia de lo que se
sabía entonces. Lo mismo aplica a **D**.
**Cuándo se usa una T:** copiándola. La plantilla no describe el producto: describe un documento
futuro, así que nunca es fuente de verdad sobre el estado actual.

### Mapa por clase

| Clase | Documentos |
|---|---|
| **N — Norma** | [`VISION`](product/VISION.md), [`SPEC`](product/SPEC.md), [`GAMES`](product/GAMES.md), [`ECONOMY`](product/ECONOMY.md), [`SECURITY`](product/SECURITY.md), [`PHASES`](product/PHASES.md), [`ARCHITECTURE`](product/ARCHITECTURE.md), [`REDIS-KEYSPACE`](product/REDIS-KEYSPACE.md), [`CAPACITY`](product/CAPACITY.md), [`CONVENTIONS`](product/CONVENTIONS.md), [`MOTION`](product/MOTION.md), [`security/code-freeze`](security/code-freeze.md), [`runbooks/ci-runners`](runbooks/ci-runners.md), y las 17 constituciones de [`constitutions/`](constitutions/) (clase derivada de la ruta) |
| **F — Ficha técnica** | [`SKILL-VS-GAMBLING-MEMO`](product/SKILL-VS-GAMBLING-MEMO.md), [`CODE-STATE`](product/CODE-STATE.md), [`STACK`](product/STACK.md), [`RONIN`](product/RONIN.md), [`ENVIRONMENTS`](product/ENVIRONMENTS.md), [`PRE-MAINNET-CHECKLIST`](product/PRE-MAINNET-CHECKLIST.md), [`COMPETITORS`](product/COMPETITORS.md), [`HOOKS-INVENTORY`](HOOKS-INVENTORY.md), [`compliance`](compliance.md), [`dependencies`](dependencies.md), [`security/threat-model`](security/threat-model.md) |
| **R — Recetario** | [`DEPLOY-SAIGON`](product/DEPLOY-SAIGON.md), [`SAFE-RUNBOOK`](product/SAFE-RUNBOOK.md), [`SUBGRAPH-DEPLOY`](product/SUBGRAPH-DEPLOY.md), [`SAIGON-E2E`](product/SAIGON-E2E.md), y los 17 runbooks de incidente de [`runbooks/`](runbooks/) |
| **D — Decisión** | [`docs/adr/`](adr/) — 23 registros, inmutables, clase derivada de la ruta |
| **X — Registro** | [`security/slither-triage`](security/slither-triage.md), [`security/static-analysis-2026-10-20`](security/static-analysis-2026-10-20.md), [`verify-resolution-2026-09-30`](verify-resolution-2026-09-30.md), [`dead-code-backlog`](dead-code-backlog.md), [`escaped-defects`](escaped-defects.md), [`runbooks/ci-exit-code-channel`](runbooks/ci-exit-code-channel.md), [`runbooks/wsl-setup`](runbooks/wsl-setup.md) (retirado), [`NOTICE-alfred-dev`](NOTICE-alfred-dev.md) |
| **T — Plantilla** | [`docs/templates/`](templates/) — 5 moldes, más [`runbooks/postmortem-template`](runbooks/postmortem-template.md) |

> **La taxonomía se verifica, no se recuerda.** [`scripts/hooks/check-doc-classes.mjs`](../../scripts/hooks/check-doc-classes.mjs)
> corre en el pre-commit sobre los 93 documentos de `docs/` y comprueba cinco cosas:
>
> 1. **Que cada documento tiene clase.** Sale de su ruta (los 45 de `adr/`, `constitutions/`,
>    `templates/`) o de su cabecera (los otros 47). Un documento nuevo sin clase y sin regla de
>    ruta bloquea el commit: así nace un documento que nadie sabe cómo leer.
> 2. **Que la fila del índice lleva la misma clase** que la ruta o la cabecera imponen. Aquí está
>    la fuerza de derivar la clase de la ruta: en 45 documentos solo hay una fuente de verdad, así
>    que no pueden desincronizarse.
> 3. **Que una cabecera no contradiga a su carpeta.** Un ADR que se proclame `Clase: R` está
>    mintiendo o está en el sitio equivocado; las dos cosas son errores.
> 4. **Que la columna «Último cambio» no es anterior** al último commit que tocó el documento
>    (con un día de tolerancia por zona horaria). Los ADR quedan fuera: su columna es la fecha de
>    la *decisión*, que es inmutable. Los registros (`X`) **no** quedan fuera, y es deliberate:
>    un registro no debería editarse, y si alguien lo edita, el índice lo grita.
> 5. **Que el mapa de clases cubre todo el producto**, que las constituciones son `N`, y que ningún
>    documento del árbol se queda sin fila en el índice.
>
> La versión **solo se exige en `docs/product/`**: es el núcleo normativo, y ahí un `2.0 → 3.0`
> significa que la regla cambió. En el resto del árbol la actualidad la garantiza la fecha del
> índice, que comprueba una máquina. Pedir versión a los 45 documentos de ruta uniforme sería
> crear un segundo mecanismo de actualidad que nadie mantiene.
>
> Su contrato lo ejecutan 45 tests (`node --test scripts/hooks/check-doc-classes.test.mjs`) y se
> comprueba rompiéndolo a propósito: un gate que siempre pasa es indistinguible de uno que no
> comprueba nada.
>
> Sin ese gate la taxonomia se pudria en meses: un documento nuevo nace sin clase, el indice y la
> cabecera se desincronizan, y alguien lee una foto del codigo creyendo que es una norma. Ya paso
> en este arbol.
>
> Las 17 constituciones de [`docs/constitutions/`](constitutions/) son **clase N**: son invariantes
> permanentes, no estado medido.

---

## Núcleo del producto — `docs/product/`

| Documento | Cubre | Último cambio |
|---|---|---|
| [product/VISION.md](product/VISION.md) **N** — problema, audiencia, propuesta, no-objetivos, principios, métricas, criterios de lanzamiento, escala | 2026-11-18 |
| [product/SPEC.md](product/SPEC.md) | **N** — alcance, glosario, modelo de dinero, catálogo de juegos, máquina de estados, confianza, mapa de fuentes de verdad | 2026-11-18 |
| [product/CAPACITY.md](product/CAPACITY.md) | **N** — qué debe cumplir el sistema para poder crecer: pregunta de control, cuatro corolarios, definición de éxito bajo carga | 2026-10-26 |
| [product/ARCHITECTURE.md](product/ARCHITECTURE.md) | **N** — High-level, flujo de duelo, componentes, gas/AA, arquitectura hexagonal, índice de trade-offs | 2026-11-18 |
| [product/REDIS-KEYSPACE.md](product/REDIS-KEYSPACE.md) | **N** — qué vive en Redis: convención de nombres, política de cambio de forma, inventario por familia con clase de durabilidad, y cómo se verifica | 2026-11-22 |
| [product/CODE-STATE.md](product/CODE-STATE.md) | **F** — dónde está el código hoy: capas hexagonales creadas, acoplamiento, tests, lint, riesgos vivos, atascos, hueco real del lint. Medido y fechado | 2026-10-27 |
| [product/DEPLOY-SAIGON.md](product/DEPLOY-SAIGON.md) | **R** — desplegar, configurar tipos de juego, verificar, límites conocidos del pipeline | 2026-10-26 |
| [product/STACK.md](product/STACK.md) | **F** — stack y dependencias por workspace, leídas de los `package.json` | 2026-11-09 |
| [product/ECONOMY.md](product/ECONOMY.md) | **N** — tiers, escalera de fees, reparto, quién paga qué, reembolso a 15 min, coste marginal medido, lección de negocio USDC-only (Zed Run, v1.3) | 2026-12-03 |
| [product/GAMES.md](product/GAMES.md) | **N** — reglas de juego, animaciones, plugin system, anti-cheat | 2026-11-18 |
| [product/RONIN.md](product/RONIN.md) | **F** — ecosistema Ronin (post-L2), SDKs, gas, account abstraction, direcciones | 2026-10-26 |
| [product/SECURITY.md](product/SECURITY.md) | **N** — invariantes, edge cases, colusión (P-BW/P-BX construido T1), checklist auditoría | 2026-12-05 |
| [product/SKILL-VS-GAMBLING-MEMO.md](product/SKILL-VS-GAMBLING-MEMO.md) | **F** — memo de decisión: clasificación skill-vs-azar por juego, opciones A/B/C, requisito de decisión pre-mainnet | 2026-11-22 |
| [product/ENVIRONMENTS.md](product/ENVIRONMENTS.md) | **F** — direcciones canónicas de Saigon, configuración leída de cadena, clasificación de juegos, vaults retirados. Mainnet no existe | 2026-10-26 |
| [product/SAIGON-E2E.md](product/SAIGON-E2E.md) | **R** — histórico: ejecuciones verificadas en cadena sobre vaults retirados | 2026-11-18 |
| [product/CONVENTIONS.md](product/CONVENTIONS.md) | **N** — convenciones de desarrollo: ejecutable, documento y decisión | 2026-11-15 |
| [product/MOTION.md](product/MOTION.md) | **N** — movimiento: cuándo se justifica una animación, revelado sin movimiento, qué no se anima nunca | 2026-11-07 |
| [product/PHASES.md](product/PHASES.md) | **N** — fases por madurez, criterios de salida verificables (formato triple, sin falsos positivos), colusión mitigada DE PUNTA A PUNTA antes de incentivos, política de red, de bloqueo y de autonomía | 2026-12-05 |
| [product/COMPETITORS.md](product/COMPETITORS.md) | **F** — snapshot de mercado (2026-03); registro histórico, re-verificar antes de usarlo en decisiones | 2026-10-26 |
| [product/PRE-MAINNET-CHECKLIST.md](product/PRE-MAINNET-CHECKLIST.md) | **F** — estado de las 73 condiciones del gate de mainnet, auditadas item por item. La política de bloqueo vive en `PHASES.md` | 2026-12-05 |
| [product/SAFE-RUNBOOK.md](product/SAFE-RUNBOOK.md) | **R** — checklist de seguridad pre-deploy (roles, auditorias, hardening) | 2026-10-26 |
| [product/SUBGRAPH-DEPLOY.md](product/SUBGRAPH-DEPLOY.md) | **R** — despliegue de subgraph en Goldsky/Mirror (mainnet solo) | 2026-10-27 |

## Constituciones de dominio — `docs/constitutions/` (spec ejecutable + property tests)

| Documento | Dominio | Último cambio |
|---|---|---|
| **N** — [constitutions/VAULT-CONSTITUTION.md](constitutions/VAULT-CONSTITUTION.md) | contracts/vault | 2026-11-18 |
| **N** — [constitutions/RESOLVER-CONSTITUTION.md](constitutions/RESOLVER-CONSTITUTION.md) | contracts/resolver | 2026-10-14 |
| **N** — [constitutions/SIWE-CONSTITUTION.md](constitutions/SIWE-CONSTITUTION.md) | worker/auth | 2026-11-06 |
| **N** — [constitutions/SCHEMAS-CONSTITUTION.md](constitutions/SCHEMAS-CONSTITUTION.md) | shared/schemas | 2026-11-06 |
| **N** — [constitutions/DUELS-CONSTITUTION.md](constitutions/DUELS-CONSTITUTION.md) | worker/duels | 2026-11-06 |
| **N** — [constitutions/LISTENER-CONSTITUTION.md](constitutions/LISTENER-CONSTITUTION.md) | worker/listener | 2026-11-06 |
| **N** — [constitutions/PROCESSOR-CONSTITUTION.md](constitutions/PROCESSOR-CONSTITUTION.md) | worker/processor | 2026-10-14 |
| **N** — [constitutions/MATCHMAKING-CONSTITUTION.md](constitutions/MATCHMAKING-CONSTITUTION.md) | worker/matchmaking — invariantes y flujo (v3.0: cola off-chain, compromiso on-chain por jugador; auto-commit 2026-12-06) | 2026-12-06 |
| **N** — [constitutions/NONCE-QUEUE-CONSTITUTION.md](constitutions/NONCE-QUEUE-CONSTITUTION.md) | worker/nonce-queue | 2026-11-06 |
| **N** — [constitutions/WS-SAGA-CONSTITUTION.md](constitutions/WS-SAGA-CONSTITUTION.md) | worker/ws-saga | 2026-11-06 |
| **N** — [constitutions/INFRA-CONSTITUTION.md](constitutions/INFRA-CONSTITUTION.md) | worker/infra | 2026-11-23 |
| **N** — [constitutions/WS-SERVER-CONSTITUTION.md](constitutions/WS-SERVER-CONSTITUTION.md) | worker/ws-server | 2026-11-23 |
| **N** — [constitutions/CHESS-CONSTITUTION.md](constitutions/CHESS-CONSTITUTION.md) | worker/chess | 2026-11-23 |
| **N** — [constitutions/WALLET-CONSTITUTION.md](constitutions/WALLET-CONSTITUTION.md) | web/wallet | 2026-09-19 |
| **N** — [constitutions/DUEL-GAMES-CONSTITUTION.md](constitutions/DUEL-GAMES-CONSTITUTION.md) | web/duel + web/games | 2026-11-23 |
| **N** — [constitutions/MATCHMAKING-WS-CONSTITUTION.md](constitutions/MATCHMAKING-WS-CONSTITUTION.md) | web/matchmaking + web/ws cliente | 2026-09-20 |
| **N** — [constitutions/AUTH-LOBBY-SHARED-CONSTITUTION.md](constitutions/AUTH-LOBBY-SHARED-CONSTITUTION.md) | web/auth + web/lobby + web/shared | 2026-09-19 |
| **N** — [constitutions/METHODOLOGY-counterexample-pinning.md](constitutions/METHODOLOGY-counterexample-pinning.md) | transversal — pineado de counterexamples de fast-check (§12 de cada constitución) | 2026-11-06 |

## Diagramas de flujo — `docs/diagrams/` (Screaming Architecture, HTML autocontenido)

| Documento | Cubre | Último cambio |
|---|---|---|
| [diagrams/README.html](diagrams/README.html) | Índice navegable de los 9 diagramas | 2026-09-16 |
| [diagrams/01-system-architecture.html](diagrams/01-system-architecture.html) | Arquitectura de sistema (4 capas + actores) | 2026-09-16 |
| [diagrams/02-money-flow.html](diagrams/02-money-flow.html) | Flujo de dinero: depósito, escrow, payout, retiro | 2026-09-16 |
| [diagrams/03-duel-lifecycle.html](diagrams/03-duel-lifecycle.html) | Ciclo de vida del duelo (VRF y skill) | 2026-09-16 |
| [diagrams/04-matchmaking.html](diagrams/04-matchmaking.html) | Cola → pareo → saga → notificación | 2026-09-16 |
| [diagrams/05-auth.html](diagrams/05-auth.html) | Autenticación SIWE + Stash/JWKS | 2026-09-16 |
| [diagrams/06-ws-protocol.html](diagrams/06-ws-protocol.html) | Conexión WS: auth, heartbeat, notificaciones, reconexión | 2026-09-16 |
| [diagrams/07-game-resolution.html](diagrams/07-game-resolution.html) | Resolución por tipo de juego (VRF vs skill) | 2026-09-16 |
| [diagrams/08-operations.html](diagrams/08-operations.html) | Operaciones: operator wallet, VRF stuck, mass-cancel | 2026-09-16 |
| [diagrams/09-deploy-ci.html](diagrams/09-deploy-ci.html) | Topología de deploy y CI | 2026-09-16 |

## Guías de trabajo

| Documento | Cubre | Último cambio |
|---|---|---|
| [testing/TESTING-GUIDELINES.md](testing/TESTING-GUIDELINES.md) | **N** — estándar de tests del repo (anti-slop: pocos, mayormente integración) | 2026-11-02 |

## Seguridad y cumplimiento

| Documento | Cubre | Último cambio |
|---|---|---|
| [security/threat-model.md](security/threat-model.md) | **F** — STRIDE sobre las 6 trust boundaries | 2026-11-21 |
| [security/code-freeze.md](security/code-freeze.md) | **N** — Política de code freeze y gates de CI efectivos en el runner actual | 2026-10-27 |
| [security/slither-triage.md](security/slither-triage.md) | **X** — Triaje del primer run de Slither (5 hallazgos) y su estado tras #1324 | 2026-10-27 |
| [security/static-analysis-2026-10-20.md](security/static-analysis-2026-10-20.md) | **X** — Run manual de Slither (0 hallazgos en los 5 contratos de fondos) y estado del gate de Aderyn | 2026-10-27 |
| [compliance.md](compliance.md) | **F** — Matriz RGPD + CRA (NIS2 excluida) | 2026-11-19 |
| [dependencies.md](dependencies.md) | **F** — Inventario y admisión de dependencias (evaluate-dependency) | 2026-11-15 |
| [dead-code-backlog.md](dead-code-backlog.md) | **X** — Backlog de código muerto: gate knip con baseline + deuda triada | 2026-11-06 |
| [NOTICE-alfred-dev.md](NOTICE-alfred-dev.md) | **X** — Atribución MIT de archivos derivados de alfred-dev | 2026-10-27 |

## ADRs — `docs/adr/` (convención `NNNN-slug.md`; históricos, no se reescriben)

| Documento | Decisión | Fecha |
|---|---|---|
| [adr/0007-bdd-layer-boundary.md](adr/0007-bdd-layer-boundary.md) | **D** — BDD layer boundary — real vs mock steps | 2026-08-01 |
| [adr/0008-redis-fail-closed.md](adr/0008-redis-fail-closed.md) | **D** — Fail-closed en caída de Redis | 2026-08-06 |
| [adr/0009-effect-adoption.md](adr/0009-effect-adoption.md) | **D** — Adopción de effect — capa RPC resiliente | 2026-09-02 |
| [adr/0010-tgrep-code-search.md](adr/0010-tgrep-code-search.md) | **D** — tgrep única vía de búsqueda textual de código | 2026-09-10 |
| [adr/0011-codegraph-replaces-code-review-graph.md](adr/0011-codegraph-replaces-code-review-graph.md) | **D** — codegraph reemplaza a code-review-graph (CLI Python + daemon) | 2026-09-22 |
| [adr/0012-pino-structured-logger.md](adr/0012-pino-structured-logger.md) | **D** — Pino structured logger adoption (replaces winston/console) | 2026-09-22 |
| [adr/0013-pong-substep-velocity-scaling.md](adr/0013-pong-substep-velocity-scaling.md) | **D** — Pong substep velocity scaling (WS throughput) | 2026-09-22 |
| [adr/0014-same-tier-matching.md](adr/0014-same-tier-matching.md) | **D** — Emparejamiento solo dentro del mismo tier | 2026-10-05 |
| [adr/0015-no-ties-and-draw-decided.md](adr/0015-no-ties-and-draw-decided.md) | **D** — Eliminacion de empates en juegos VRF + SkillDuelDrawDecided | 2026-10-05 |
| [adr/0016-operator-seed-path-retirement.md](adr/0016-operator-seed-path-retirement.md) | **D** — Retiro del path de semilla operatoria (fulfillExternalSeed) | 2026-10-05 |
| [adr/0017-vrf-cutover-decision-point.md](adr/0017-vrf-cutover-decision-point.md) | **D** — Cutover VRF detenido en el punto de decisión | 2026-10-05 |
| [adr/0018-feature-flags-deterministic-core.md](adr/0018-feature-flags-deterministic-core.md) | **D** — Feature flags: núcleo determinista propio, sin infraestructura externa | 2026-10-12 |
| [adr/0019-logs-as-event-streams.md](adr/0019-logs-as-event-streams.md) | **D** — Logs como flujo de eventos: stdout + agregador, nunca carpetas en el repo | 2026-10-12 |
| [adr/0020-external-skill-upstream-adoption.md](adr/0020-external-skill-upstream-adoption.md) | **D** — External skills enter the registry only through the audited upstream gate | 2026-10-12 |
| [adr/0021-duel-expiration-and-permissionless-refunds.md](adr/0021-duel-expiration-and-permissionless-refunds.md) | **D** — Expiración on-chain de duelos y refunds permissionless | 2026-10-12 |
| [adr/0022-player-funded-gas-and-account-abstraction.md](adr/0022-player-funded-gas-and-account-abstraction.md) | **D** — El gas y el VRF los paga el jugador; la plataforma nunca aporta cripto (errata de coste 2026-10-20) | 2026-10-20 |
| [adr/0023-skill-duel-result-claimed-by-winner.md](adr/0023-skill-duel-result-claimed-by-winner.md) | **D** — El resultado de un skill duel lo reclama el ganador con la firma del rival (superseded por ADR-0024) | 2026-10-18 |
| [adr/0024-skill-duel-pre-authorised-attestation.md](adr/0024-skill-duel-pre-authorised-attestation.md) | **D** — Skill duel liquidado con atestación pre-autorizada, sin firmas tras empezar | 2026-10-18 |
| [adr/0025-retire-commit-reveal-rock-paper-scissors.md](adr/0025-retire-commit-reveal-rock-paper-scissors.md) | **D** — Rock-paper-scissors se queda sin commit-reveal: un solo camino de liquidación (VRF) | 2026-10-20 |
| [adr/0026-matchmaking-off-chain-commit-on-chain.md](adr/0026-matchmaking-off-chain-commit-on-chain.md) | **D** — La cola de matchmaking se queda off-chain y el compromiso de dinero pasa a ser una transacción por jugador | 2026-10-21 |
| [adr/0027-player-wallet-signing-only-mvp.md](adr/0027-player-wallet-signing-only-mvp.md) | **D** — Wallets: solo firma propia en el MVP; Waypoint retirado (venció 2026-10-16); keyless vuelve post-MVP con Privy | 2026-10-25 |
| [adr/0028-solc-0.8.38-and-prague-evm.md](adr/0028-solc-0.8.38-and-prague-evm.md) | **D** — Compilador: solc 0.8.38 por SOL-2026-7 y EVM target `prague` medido en cabeceras; `osaka` no demostrado | 2026-10-25 |
| [adr/0029-no-draws-in-any-game.md](adr/0029-no-draws-in-any-game.md) | **D** — Ningún duelo termina en empate: ajedrez resuelto por reloj, Pong por punto de oro con azar como último recurso, estancado por `expireDuel`; RPS retirado | 2026-10-25 |
| [adr/0030-hexagonal-layering-migration.md](adr/0030-hexagonal-layering-migration.md) | **D** — Contrato de la migración hexagonal: capas dentro de cada módulo, test de imports como criterio de hecho, orden `duels/`→`matchmaking/`→`chess/`→`events/`→frontend, `contracts/` fuera | 2026-11-01 |
| [adr/0031-hexagonal-scope-and-admission.md](adr/0031-hexagonal-scope-and-admission.md) | **D** — Alcance real del hexágono: 11 de 236 archivos en capas, screaming completa, criterio de admisión operativo, `infra/` declarada como capa de adaptadores | 2026-11-02 |
| [adr/0032-wagmi-v3-migration-plan.md](adr/0032-wagmi-v3-migration-plan.md) | **D** — Migración a Wagmi v3 bloqueada: tanto-widget declara peer `wagmi: 2.x` y usa `useAccount`, que v3 renombra | 2026-11-10 |
| [adr/0033-chance-duel-resolution-single-owner.md](adr/0033-chance-duel-resolution-single-owner.md) | **D** — Los duelos de azar tienen un único dueño de resolución: VRF si responde, fallback blockhash si no, expiración solo al final; el oráculo nunca bloquea el resultado | 2026-11-12 |
| [adr/0034-saigon-vrf-self-operated-coordinator.md](adr/0034-saigon-vrf-self-operated-coordinator.md) | **D** — Saigon operará su propio coordinador VRF ECVRF (interfaz idéntica a mainnet, verificador witnet MIT, oráculo del keeper); mainnet conserva el coordinador canónico | 2026-11-12 |
| [adr/0035-operator-wallet-custody-and-spending-limits.md](adr/0035-operator-wallet-custody-and-spending-limits.md) | **D** — custodia sellada, rotación con ventana aceptada, saldo en duelos servibles y tope de gasto | 2026-11-16 |
| [adr/0036-entry-per-player-replaces-duel-intent.md](adr/0036-entry-per-player-replaces-duel-intent.md) | **D** — una entrada por jugador sustituye la intención de duelo; el jugador paga gas y fee | 2026-11-16 |
| [adr/0037-refund-window-and-deterministic-queue-cleanup.md](adr/0037-refund-window-and-deterministic-queue-cleanup.md) | **D** — reembolso a los 15 min con comisión retenida; ningún duelo jugado se reembolsa; `releaseExpiredEntry` limpia la cola | 2026-11-17 |
| [adr/0038-chess-disconnect-clock-no-grace.md](adr/0038-chess-disconnect-clock-no-grace.md) | **D** — la desconexión no pausa el reloj del ajedrez: sin gracia paralela; el handler muerto se elimina | 2026-11-18 |
| [adr/0039-ci-speed-strategy.md](adr/0039-ci-speed-strategy.md) | **D** — una sola pasada instrumentada por paquete en ci:local; sin Bun ni shards (cuota congelada) | 2026-11-21 |
| [adr/0040-pending-proposal-window-90s.md](adr/0040-pending-proposal-window-90s.md) | **D** — la ventana de firma del emparejamiento sube de 45 s a 90 s; sigue dentro del TTL de 600 s de la entrada on-chain | 2026-11-30 |
| [adr/0041-deepsec-workspace-tree-validation.md](adr/0041-deepsec-workspace-tree-validation.md) | **D** — `.deepsec` acota sus overrides con techo y su árbol pasa por el gate del repo; un suelo `<8` sin techo dejaba re-floatar la major vulnerable | 2026-12-03 |
| [adr/0042-keeper-railway-dedicated-service.md](adr/0042-keeper-railway-dedicated-service.md) | **D** — el keeper como segundo servicio Railway con clave propia (sin healthcheck, sin permisos de fondos); borra la clase de fallo sincronizado worker+keeper (R17) | 2026-12-05 |
| [adr/0043-collusion-detection-human-review.md](adr/0043-collusion-detection-human-review.md) | **D** — la colusión se detecta por software (P-BW) y se sanciona por revisión humana (P-BX); el detector jamás toca el hot path ni el dinero | 2026-12-05 |

## Runbooks — `docs/runbooks/`

Índice maestro, severidad, roles y cadencia de drills: [runbooks/README.md](runbooks/README.md).

| Documento | Incidente cubre | Último cambio |
|---|---|---|
| [runbooks/README.md](runbooks/README.md) | **R** — Playbook maestro de respuesta a incidentes (severidad, roles, catálogo) | 2026-11-11 |
| [runbooks/operator-wallet-down.md](runbooks/operator-wallet-down.md) | **R** — Operator wallet caída/agotada | 2026-10-27 |
| [runbooks/redis-loss.md](runbooks/redis-loss.md) | **R** — Pérdida de Redis (total o parcial): diagnóstico, reconstrucción por clase de durabilidad y ensayo | 2026-11-08 |
| [runbooks/vrf-callback-stuck.md](runbooks/vrf-callback-stuck.md) | **R** — Callback VRF atascado (premisa corregida a la escalera de ADR-0033) | 2026-11-23 |
| [runbooks/vrf-coordinator-mismatch.md](runbooks/vrf-coordinator-mismatch.md) | **R** — Coordinador VRF desalineado: arranque rechazado o firma pausada | 2026-11-09 |
| [runbooks/vrf-forensics.md](runbooks/vrf-forensics.md) | **R** — Forense de un duelo de azar: qué coordinador usa el vault (immutable, no storage), los dos relojes del respaldo, y si el VRF se pidió y se cumplió | 2026-11-14 |
| [runbooks/vrf-coordinator-deploy.md](runbooks/vrf-coordinator-deploy.md) | **R** — Poner en marcha el coordinador VRF propio: clave del oráculo, deploy, upgrade del vault, calibración del coste y comprobación de punta a punta | 2026-11-30 |
| [runbooks/mass-cancel.md](runbooks/mass-cancel.md) | **R** — Mass cancel / incidente sistémico | 2026-10-27 |
| [runbooks/waypoint-stranded-balance.md](runbooks/waypoint-stranded-balance.md) | **R** — Jugador con saldo en dirección Waypoint no migrada (preventivo; sin casos en producción) | 2026-10-27 |
| [runbooks/bot-consent-flip.md](runbooks/bot-consent-flip.md) | **R** — Consent flip de bots (RETIRED 2026-12-06) | 2026-12-06 |
| [runbooks/engine-detection-calibration.md](runbooks/engine-detection-calibration.md) | **R** — Salida del shadow mode de detección de motores | 2026-10-27 |
| [runbooks/stockfish-provisioning.md](runbooks/stockfish-provisioning.md) | **R** — Provision/upgrade del binary de Stockfish | 2026-11-10 |
| [runbooks/logging-and-log-querying.md](runbooks/logging-and-log-querying.md) | **R** — Dónde viven los logs y cómo consultarlos | 2026-11-23 |
| [runbooks/log-shipping-axiom.md](runbooks/log-shipping-axiom.md) | **R** — Envío de logs worker → Axiom (OTLP) | 2026-11-02 |
| [runbooks/performance-measurement.md](runbooks/performance-measurement.md) | **R** — Medir p95 antes/después: histograma op.duration, SLOWLOG, calibración de k6 | 2026-11-11 |
| [runbooks/railway-sealed-variables.md](runbooks/railway-sealed-variables.md) | **R** — Variables de Railway que van sealed | 2026-10-27 |
| [runbooks/duel-expiration.md](runbooks/duel-expiration.md) | **R** — Expiración de duelos (refund permissionless, ADR-0021/0037) | 2026-11-17 |
| [runbooks/keeper-service.md](runbooks/keeper-service.md) | **R** — Servicio Railway del keeper (segundo servicio, ADR-0042): despliegue, chequeo post-deploy, rollback | 2026-12-05 |
| [runbooks/collusion-review.md](runbooks/collusion-review.md) | **R** — Revisión de colusión (P-BW/P-BX): cómo juzgar pares marcados, escalera de revisión, calibración | 2026-12-05 |
| [runbooks/qa-saigon-railway-setup.md](runbooks/qa-saigon-railway-setup.md) | **R** — Setup QA Saigon/Railway (bot auto-play 2026-12-06) | 2026-12-06 |
| [runbooks/vercel-preview-domain.md](runbooks/vercel-preview-domain.md) | **R** — Dominio propio (`preview.cryptoduels.gg`) para los previews de Vercel, para que QA inicie sesión sin abrir el dominio de autenticación | 2026-11-15 |
| [runbooks/vercel-preview-build-cache.md](runbooks/vercel-preview-build-cache.md) | **R** — Cache build de Vercel envenenada (stub pnpm) | 2026-10-27 |
| [runbooks/postmortem-template.md](runbooks/postmortem-template.md) | **T** — Plantilla de postmortem | 2026-10-27 |
| [runbooks/ci-exit-code-channel.md](runbooks/ci-exit-code-channel.md) | **X** — Canal de exit codes en CI (gate que no puede fallar) | 2026-10-27 |
| [runbooks/operator-wallet-custody.md](runbooks/operator-wallet-custody.md) | **R** — Custodia del operator: rotación con ventana real, alertas duels-servibles + suelo absoluto de break-glass | 2026-12-05 |
| [runbooks/alerts-axiom.md](runbooks/alerts-axiom.md) | **R** — crear y operar las cuatro alertas de producción y el pulso externo `/readyz` | 2026-11-16 |
| [runbooks/vrf-fee-calibration.md](runbooks/vrf-fee-calibration.md) | **R** — medir el coste real del VRF y calibrar `vrfFeeFallback` sin riesgo | 2026-11-16 |
| [runbooks/ci-runners.md](runbooks/ci-runners.md) | **N** — Política de runners de CI (schedule-only) | 2026-12-01 |
| [runbooks/wsl-setup.md](runbooks/wsl-setup.md) | **X** — registro retirado el 2026-09-28; histórico de WSL/self-hosted | 2026-10-27 |

## Hooks y tooling

| Documento | Cubre | Último cambio |
|---|---|---|
| [HOOKS-INVENTORY.md](HOOKS-INVENTORY.md) | **F** — Estado actual de enforcement hooks | 2026-12-05 |

## Templates — `docs/templates/`

| Template | Uso | Último cambio |
|---|---|---|
| [templates/adr.md](templates/adr.md) | **T** — Nuevos ADRs (formato 0008, NNNN-slug) | 2026-11-28 |
| [templates/test-plan.md](templates/test-plan.md) | **T** — Planes de test por feature/release | 2026-09-19 |
| [templates/threat-model.md](templates/threat-model.md) | **T** — Modelos STRIDE | 2026-09-19 |
| [templates/sbom.md](templates/sbom.md) | **T** — SBOM CycloneDX por workspace | 2026-09-19 |
| [templates/compliance.md](templates/compliance.md) | **T** — Matrices RGPD+CRA | 2026-09-19 |

## Verificaciones — raiz de `docs/`

| Documento | Cubre | Último cambio |
|---|---|---|
| [verify-resolution-2026-09-30.md](verify-resolution-2026-09-30.md) | **X** — Verificacion de resolucion de #1263 (2026-09-30) | 2026-10-27 |
| [escaped-defects.md](escaped-defects.md) | **X** — Defectos que se escaparon del review: síntoma, causa raíz, punto ciego y regla que los atrapa | 2026-12-05 |

## Stale / a vigilar

- **Baseline normativo v1.0 (2026-10-25).** `product/VISION.md`, `product/SPEC.md`,
  `product/ECONOMY.md` y `product/GAMES.md` son normativos. El resto de documentos del árbol los
  desarrolla o los implementa; si discrepan sobre producto, dinero, catálogo o estados, ganan los
  cuatro anteriores. El mapa de dueños de cada hecho está en `product/SPEC.md` §10.
- **Discrepancias de versión abiertas** en `product/STACK.md` (pnpm, Next.js, Vitest, Hardhat,
  rocketh vs hardhat-deploy) y en `product/RONIN.md` (solc 0.8.28 vs EVM `osaka`). Ambas llevan
  nota fechada en el propio documento y penden de decisión del director.
- constitutions/INFRA-CONSTITUTION.md: rework completado 2026-09-19 — la constitución ahora cubre RPC layer (`effect-rpc-layer.ts`), listener resilience (`effect-listener-resilience.ts`), y operator resilience (`effect-operator-resilience.ts`). El único gap restante son los tests dedicados ausentes: INV-RetryBoundedAttempts no tiene test propio (documentado en §14), y listener/operator no tienen INV-X definidos (documentado en §15).
- Constituciones marcadas "(partial)": verificadas contra código el 2026-09-16 con caveats — el detalle exacto de lo verificado y lo pendiente vive en la línea `Currency:` de cada documento.
- product/COMPETITORS.md: snapshot de mercado 2026-03 — llevan la
  advertencia en el propio documento; re-verificar antes de decidir con ellos.

## Reglas del índice

- Documento nuevo bajo `docs/` → añadir su fila aquí (skill `sync-project-docs`).
  Producto → `product/`; constitución de dominio → `constitutions/`.
- Todo documento nuevo declara su naturaleza en las primeras líneas: `Status: normative`,
  `Status: historical`, o `Status: advisory`. Un documento sin `Status` no se cita como verdad.
- Los markers `> Currency: verified against codebase YYYY-MM-DD.` near the top
  are refreshed by the same skill or by `docs(chore)` cycles.
- Página HTML nueva bajo `docs/diagrams/` → fila en la sección "Diagramas de
  flujo" + enlace en `diagrams/README.html`.
- `AGENTS.md` NO vive aquí: es curado a mano y ninguna skill lo genera.
