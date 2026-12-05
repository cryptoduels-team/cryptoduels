# La colusión se detecta por software y se sanciona por revisión humana (P-BW/P-BX)

La señal de colusión es un detector en memoria que marca pares de direcciones
que se repiten en el emparejamiento; jamás sanciona, nunca bloquea fondos, y
toda decisión sobre un par marcado pasa por revisión humana con doble revisor.

## Contexto

- `docs/product/SECURITY.md` §Colusión dejaba tres ataques «Sin mitigación»
  (auto-duelo, lavado de volumen, emparejamiento dirigido) y por esa razón
  Fase 3 bloquea incentivos, leaderboard con premio y campañas. El riesgo
  normado no es pérdida de fondos: es **pagar incentivos por volumen
  fabricado** con dos wallets propias.
- La estatua verificada (R21, snapshot PokerStars GI, Wayback SHA
  `5f7c5b36db375451`) muestra cómo lo resuelve la operación más grande del
  sector: «hasta el 95% de los casos que incumplen los Términos se detectan
  primero por procesos internos» (P-BW: software detecta, personas deciden)
  y toda sanción pasa por revisión cruzada entre agentes — recomendación,
  segunda revisión, tercera solo si difieren — (P-BX). Y la intención del diseño: cuando hay fraude probado, el premio se redistribute (P-BY):
  premios redistribuidos cuando hay fraude probado.
- Lo que ya existía en el repo: paring history implícita (`mm:matched` log,
  `MatchResult`, `atomic-pair.lua`), pero nadie la agregaba — la señal
  existía y se evaporaba en logs.

## Decisión

1. **Detección en memoria, sin I/O, best-effort**
   (`apps/worker/src/matchmaking/collusion-detector.ts`): ventana rodante de
   7 días (`PAIR_TTL_MS`), tope de 10 000 observaciones con evicción FIFO
   (`MEMORY_PAIR_CAP`, ~1.2 MB acotado — CAPACITY), identidad de par
   canónica (lowercase + orden — {A,B} === {B,A}, porque el orden de la cola
   no cambia al dueño del par). Ambas implementaciones de matchmaking
   (in-memory y Redis/Lua) registran cada emparejamiento en `tryMatch`,
   envuelto en `recordPairingBestEffort`: si el detector lanza, el warning
   log cae y **el emparejamiento sigue** (mismo fail-open de
   `expireStaleBestEffort`) — el detector es telemetría, no bestia del hot
   path.
2. **La salida del detector es evidencia, no castigo**
   (`collusion-report.ts`): reporte periódico (intervalle env, default 24 h)
   `collusion:report` con top-10 pares, `recommendation: 'manual-review'`
   escrito en el propio payload. Alerta Axiom `collusion-report`
   (warning) → `docs/runbooks/collusion-review.md` define el juicio: huella
   on-chain compartida, patrón temporal, daño real (incentivos) — y en caso
   fuerte con dinero de por medio, la escalera P-BX (nadie sanciona solo).
3. **Ninguna vía al hot path del emparejamiento**: el detector NO cambia el
   orden de selección (`atomic-pair.lua` intacto, ningún par re-sorted,
   ningún jugador evitado). Es un guard de integridad de incentivos, no el
   árbitro de quién juega contra quién.

## Consecuencias

- **Positiva**: tres filas de SECURITY.md pasan de «Sin mitigación» a
  «Mitigación: detección + revisión humana»; la escalera de incentivos queda
  desbloqueada en su PRIMER peldaño, con el criterio de progresión escrito
  («mitigado de punta a punta» = un caso real juzgado por las tres
  revisiones); el fallo del detector degrada a un warn, no a un incidente.
- **Negativa**: un Map más en el worker (~1.2 MB acotado, peor caso medido);
  el reporte de 24h puede producir falsos positivos con poca base de
  jugadores (mitigado: el payload avisa y el checklist del runbook ordena
  «count bajo + sin huella = archivar»); y la señal de
  multi-cuenta-por-IP/dispositivo sigue abierta (otra capa infra, decisión
  del director).
- **Compensación**: cambiamos la potencia de sanción automática por la
  precisión del humano. El falso ban de un jugador real es el daño mayor no
  cubierto por tests: el patrón P-BX existe exactamente para que ESE fallo
  no tenga coste irreversible.

## Alternativas consideradas

- **Ban automático por umbral de repeticiones**: Rechazado — un umbral
  mecánico convierte ruido de sala pequeña en castigo; el statute P-BW exige
  explícitamente el paso «investigate + decide» humano antes de la acción.
- **Detector en Redis (ZSET global) para multi-instancia**: Diferido — el
  keyspace ya tiene la familia `cryptoduels:mm:*` y un ZSET más por par es
  state en vuelo sin necesidad hoy (un solo worker); moviéndolo después es
  un cambio de storage del mismo módulo (la interfaz `CollusionDetector`
  queda sin atar a Map).
- **Análisis del grafo de pagos on-chain (transitive closure)**: Opción
  futura — detecta anillos de wallets pero requiere indexar el vault
  histórico completo; el par-repetido cubre el 90% del caso de abuso con 0
  infra nueva.
- **No hacer la fila de emparejamiento dirigido (solo auto-duelo)**:
  Rechazado — la repetición de par ES la señal de ambos; separarlos obliga a
  duplicar store por cero ganancia.

## PER — Path Erasure Rate

- **Rutas borradas**: la ruta «fabricar volumen con dos wallets propias y
  cobrar incentivos sin dejar rastro» pierde su gratis: hoy deja un
  `collusion:report` en el inbox ANTES de que exista el primer premio
  (borrado preventivo — el esquema de incentivos no llega a nacer corrupto).
- **Rutas restringidas**: el review path está restringido a los tres pasos
  del runbook (huella on-chain → patrón temporal → daño real); no hay vía
  que lleve de «detector marcó» a «ban» sin humano, y ninguna vía que lleve
  del detector a un cambio de orden de emparejamiento.
- **Residual monitorizado**: los falsos positivos de sala pequeña (alerta
  warning, checklist del runbook empieza por «archivar el ruido») y la fila
  de multi-cuenta por IP/dispositivo (sigue «Sin mitigación» en SECURITY.md,
  con su causa declarada).
- **Invariantes intactas**: la promesa de emparejamiento FIFO/ventana-rating
  (ningún jugador es rechazado por el detector), la seguridad de fondos (el
  detector nunca toca el escrow), y el refund permissionless (el detector no
  es parte del flujo de dinero).

## Referencias

- `rea-research/studies/anti-cheat/platform-ops-map.md` §1.1 (P-BW/P-BX/P-BY/P-BZ)
- `docs/product/SECURITY.md` §Colusión (estado por fila tras T1)
- `docs/runbooks/collusion-review.md` (juicio y escalera humana)
- `apps/worker/src/matchmaking/collusion-detector.ts` + `.test.ts` + `collusion-wiring.test.ts`
- `ops/axiom-alerts.json` — monitor `collusion-report`
