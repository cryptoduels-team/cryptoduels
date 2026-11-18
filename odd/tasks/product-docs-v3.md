# Product docs v3 — entrevista de cero sobre cómo debe ser CryptoDuels

Reescritura normativa de la documentación de producto por entrevista directa con el
director: una pregunta por turno, respuesta en sus palabras, relleno documental.
Solo teoría de cómo debe ser; nada de código ni estado actual.

## Specs

- S1: «quiero que tratemos el apartado de documentos del proyecto. Es decir, hablar al
  completo del proyecto CryptoDuels y cada sección que tiene, para tratar CÓMO debe ser
  el proyecto. […] Tú me haces preguntas, yo voy contestando y vas rellenando los docs.
  SIMPLEMENTE teoría de cómo debe ser. Nada de código ni cómo es el proyecto ahora, solo
  hacer una buena gestión de los documentos para definir idea del proyecto, MVP, alcance,
  criterios, cómo debe ser el proyecto y lo que yo espero, etc.»
- S2: La frase de VISION §1 sigue viva: «Una web sencilla donde depositas USDC y juegas
  partidas cortas de juegos que ya conoces contra otra persona. La plataforma pone la
  mesa y cobra una comisión. No juega.» Secuencia: conectar billetera Ronin → depositar
  USDC → elegir juego (rápido determinista o rápido de habilidad) + tier → cola de
  emparejamiento → duelo. Cinco no: no jugamos, no interferimos, no alteramos, no
  pagamos nosotros, no cubrimos nada.
- S3: Audiencia real de hoy: gente con mínima autonomía cripto — quien ya juega en Ronin
  o se mueve con soltura mínima (wallet Ronin, USDC, algo de RON). La barrera es
  operativa, no de complejidad del producto. Potencial: cualquiera de cualquier ámbito,
  porque la idea es simple; sin fecha para esa puerta más ancha.
- S4: Sin jugador secundario: azar y habilidad van en el mismo paquete, igual de
  importantes, desde el principio. Cada jugador elige por preferencia (quien cree ganar
  más por habilidad; quien prefiere el azar directo). La plataforma no jerarquiza.
- S5: Acceso: solo wallet de Ronin de firma propia (extensión de navegador). Sin wallet
  social ni registro (Google, GitHub o similar): «tampoco tenemos una base de datos.
  Funcionamos enteramente con Web3 y eso es todo.» Ampliar la puerta no es deuda
  pendiente.
- S6: Duración: 60–90 s es una horquilla aproximada, no un cronómetro. Los deterministas
  suelen resolver en menos de 60 s (entrar, VRF, resultado); los de habilidad pueden
  extenderse un poco (muerte súbita en Pong cuando están igualados). Lo que no existe por
  diseño es la partida larga: reloj corto en todos.
- S7: Autonomía como principio de visión: «CryptoDuels tiene que trabajar para nosotros, no
  nosotros para CryptoDuels». 24/7, sin intervención; la plataforma solo pone la mesa
  (infraestructura) y mientras viva, jugar es posible. Cada fallo conocible tiene recuperación
  automática (duelo atascado → 15 min → expira y remite fondos; el jugador solo asume
  céntimos de comisión/VRF). El botón manual es último recurso, nunca el mecanismo. Solo
  queda fuera del alcance lo que la plataforma no controla (capacidad de infraestructura,
  DoS).
- S8: «Sigue tu recomendación para esto» (2026-11-18, sobre §6 y §8): no-objetivo nuevo de
  cuentas de usuario propias de la plataforma (sin base de datos, todo Web3); métricas sin
  números inventados salvo UNA meta cero-excusas fijada en VISION: duelos expirados < 1 %
  (mide la promesa de autonomía, no el rendimiento de una fase). El resto de metas se fijan
  por fase en PHASES.
- S9: Criterios de lanzamiento «están relativamente claros»: los del doc siguen correctos; el
  director pide explícitamente análisis propio: «no pienses que mi palabra es la correcta y
  punto. Puedes criticar y juzgar lo que digo». Gap encontrado y aceptado: falta operación
  probada EN EL TIEMPO (30 días consecutivos en Saigon con jugadores reales, cero incidentes
  de fondos, expirados < 1 % sostenida) — un día de pruebas exitosas solo demuestra que
  funciona cuando todo va bien.
- S10: Escala primordial pero matizada: la infraestructura corre a cargo nuestro — si los
  servidores tienen un límite físico, no se hace más por mucho código bueno (balanceadores,
  caché, idempotencia, atomicidad). Dos frentes en simultáneo: (a) responsabilidad del
  código — prácticas de escalabilidad sin las cuales es imposible escalar (colapsa por mucha
  infra); (b) responsabilidad de la infraestructura — capacidad (Cloudflare, Railway, Vercel)
  que se paga cuando la carga lo exige, no se programa. Perspectiva Ponytail contra la
  sobreingeniería.
- S11: MVP confirmado tal cual: «el MVP es poder entrar a CryptoDuels y que se cumpla la
  visión principal». Excluidos (torneos, token, apuestas de terceros, KYC) quedan en el
  papel como posibilidad futura, prácticamente excluidos; si algún día surge la razón, se
  reabren con ADR.
- S12: Juegos del MVP: «justo tal y como está ahora» — 3 de azar (Cara o Cruz, Dados,
  Mayor o Menor) + Ajedrez y Pong. «No puede haber menos, no tiene que haber más. Ese es
  el MVP y no se mueve de ahí.»
- S13: Historial de duelos: requisito de primer día. «El jugador tiene que poder ver su
  historial de duelos en todo momento. Es una función que no es muy complicada, tiene que
  estar implementada, no es difícil.»

## Tasks

| ID | Spec | Ruta | Commit |
|---|---|---|---|
| T1 | S2-S5 | docs/product/VISION.md (§1 confirmada, §5 reescrita, resto por entrevistar) | — |
| T2 | S1 | docs/product/SPEC.md (MVP, glosario, estados; alinear ADR-0036) | — |
| T3 | S1 | docs/product/ECONOMY.md | — |
| T4 | S1 | docs/product/GAMES.md | — |
| T5 | S1 | docs/product/PHASES.md | — |
| T6 | S1 | docs/product/ARCHITECTURE.md (alinear ADR-0034/0036) | — |
| T7 | S1 | docs/product/SECURITY.md | — |
| T8 | S1 | docs/product/CAPACITY.md, CONVENTIONS.md, MOTION.md, COMPETITORS.md | — |
| T9 | S1 | Nuevos docs por decidir (personas, métricas numéricas, soporte) | — |
| T10 | S1 | docs/README.md (índice) + registro de versiones + cierre | — |

## Log

- L1 (2026-11-18): S1 — petición original del director, verbatim.
- L2 (2026-11-18): S2 — frase de §1 confirmada viva; secuencia de entrada y los cinco
  no de la plataforma.
- L3 (2026-11-18): S3-S5 — audiencia, paquete único de juegos sin jerarquía, y acceso
  solo wallet Ronin sin social/registro ni base de datos.
- L4 (2026-11-18): S6-S7 — 60–90 s confirmada como horquilla (principio §7.2 reescrito);
  autonomía confirmada como principio de visión (§7.11 añadido: CryptoDuels trabaja para
  nosotros, no nosotros para CryptoDuels).
- L5 (2026-11-18): S8 — aplicada la recomendación: no-objetivo de cuentas de usuario propio
  (§6) y meta cero-excusas duelos expirados < 1 % (§8).
- L6 (2026-11-18): S9-S10 — criterios de lanzamiento confirmados + criterio nuevo de
  operación probada 30 días (propuesta del arquitecto aceptada); §10 reescrita con la división
  código/infraestructura y anti-patrón de sobreingeniería. VISION bump a 3.0.
- L7 (2026-11-18): S11-S13 — SPEC v2.0: flujo de intents sustituido por cola por jugador
  (ADR-0036), MVP en una frase, cinco juegos congelados, historial de primer día. Commit
  ba1b153f4.
- L8 (2026-11-18): ECONOMY 1.2 — apartados 1 y 2 (tiers+bounty) confirmados sin cambios;
  palancas comerciales reescritas (Gas Sponsoring bloqueada por wallet del MVP, Fiat On-Ramp
  variante enlace externo, Proof of Distribution activa para mainnet). Commit previo al L9.
- L9 (2026-11-18): aclaración del director: «el jugador paga TODO: VRF, gas, RON...
  Nosotros NADA» — verificado contra código real (createDuelFromQueue permisionless y
  payable, worker no firma, settleSkillDuel permisionless pero hoy lo presenta el worker).
  ECONOMY «Quién paga qué» + asimetría VRF + patrón escrow reescritos al estado ADR-0036;
  SPEC §4.5 alineada. Commit ef750c6a4.
- L10 (2026-11-18): GAMES 1.2 — fase de elección (v2) retirada definitivamente
  («la matamos»); juegos futuros quedan como están (Trivia como único candidato).
  Commit bf076529a.
- L11 (2026-11-18): PHASES 3.0 — encargo delegado: «mejora el mapa de fases, añade
  criterios, norma = todo verificable punta a punta sin falsos positivos». Nueva norma de
  verificabilidad (formato triple + 4 reglas anti-falso-positivo); criterios 0-3 reescritos;
  Fase 2 gana sonda sintética de alertas + 30 días de operación probada; Fase 3 sustituye
  bundler obsoleto por coste-visible-antes-de-firmar; Fase 4 dirección-only con regla de
  formato. Commit a111a86d3.
- L12 (2026-11-18): ARCHITECTURE 2.2 — hexagonal reconfirmada como norma vigente; flujo
  redibujado al modelo ADR-0036; ERC-4337 fuera del camino del MVP; coordinador VRF propio
  (ADR-0034) como regla de arquitectura. Además, pasada de fallos reportada al director en una
  lista única: ajedrez 120s vs norma 90s (decisión abierta), RPS vivo en GameResolver, centinela
  8/12, colusión sin mitigación (aceptada sin premios), disputa de habilidad inexistente,
  operator wallet última dependencia humana (alerta pending-deploy). Commits e86c5989b + e2d8e2163.
- L13 (2026-11-18): Barrido final (commit 846133bd1): SPEC/GAMES duración como horquilla;
  CHESS-CONSTITUTION INV-OrphanBothDisconnectedDraw corregido post-ADR-0029 (verificado contra
  código: partida en tablas → VRF decide el duelo); MATCHMAKING/VAULT constitutions al flujo
  ADR-0036 con supersede; SECURITY superficie de cola; ECONOMY fila RON cerrada como historia;
  checklist B8; SAIGON-E2E nota de supersesión histórica; índice solo con fechas reales
  (COMPETITORS intacto). Entrevista CERRADA: 6 grandes revalidados + 2 constituciones + 3 fichas
  alineadas.
