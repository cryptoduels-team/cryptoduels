# Operator wallet: custodia, rotación y topes

> **Clase: R (recetario)** · **Estado: BOCETO — propuesta, no procedimiento verificado**
>
> **Aviso.** Esto es una propuesta del agente para que el director la discuta, no una receta
> probada. Cada punto marcado **[sin verificar]** no se ha ejecutado nunca en este repositorio.
> Nada de este documento debe seguirse como runbook hasta que sus pasos se hayan hecho una vez y
> aquí conste la fecha.
>
> Complementa, no repite, [`railway-sealed-variables.md`](railway-sealed-variables.md): la
> política de sellar `OPERATOR_PRIVATE_KEY` ya está escrita y aplicada; esto cubre lo que esa
> política no cubre.

## Qué problema resuelve

El worker firma con una clave caliente: cumplimientos del VRF y break-glass (`emergencyCancel`).
Con un solo director, esa clave es simultáneamente el punto de mayor privilegio y el de mayor
riesgo del sistema. Y hoy **nadie mira su saldo**: si se queda sin RON, los duelos de azar caen a
la escalera y el síntoma aparece en `duels-expiring`, que es tarde.

## 1. Dónde vive la clave (ya decidido, no cambiar aquí)

Sealed variable en Railway (`OPERATOR_PRIVATE_KEY`), nunca en `.env` ni en el repositorio. Ver
`railway-sealed-variables.md`. Lo que falta no es dónde vive, sino **cómo se rota**.

## 2. Rotación: la ventana existe y hay que nombrarla

`VRFCoordinator.setOracleKey(pk)` **sustituye** la clave: hay un único `oraclePk` y un único
`keyHash` (`contracts/contracts/VRFCoordinator.sol:59-64`). **No hay convivencia de dos claves**, y
una propuesta anterior de este agente que la asumía era incorrecta.

La consecuencia honesta: al rotar, las peticiones en vuelo firmadas con la clave vieja dejan de
verificarse y **fallan**. Hay dos formas de vivir con eso:

| Opción | Qué implica | Coste |
|---|---|---|
| **A. Rotar en ventana baja, apoyándose en la escalera** | Los duelos de azar en vuelo caen al fallback de blockhash (ADR-0033) y resuelven igual. El jugador no queda atrapado; pierde el azar puro en esa ventana | Cero código. Requiere elegir la ventana y aceptar que algunos duelos se resuelvan por fallback |
| **B. Upgrade del coordinador con ventana de solape** | `setOracleKeys(pk, pkPrev)` y aceptar ambos `keyHash` durante N bloques | Cambia código auditado por una rotación que ocurre una vez al año |

**Recomendación: opción A**, con la ventana documentada y un aviso previo en el canal de alertas.
La arquitectura ya resolvió el problema de fondo (la escalera existe justamente para que el
fulfilment no sea obligatorio), así que gastar un upgrade auditado en el solape es pagar dos veces
por la misma garantía.

Procedimiento propuesto **[sin verificar]**:

1. Generar la clave nueva **fuera del worker** (hardware o entorno aislado); obtener su `pk`.
2. `setOracleKey(newPk)` desde el owner (hoy EOA; ver B1 del checklist).
3. Actualizar `OPERATOR_PRIVATE_KEY` en Railway (sealed) y redesplegar.
4. Verificar en logs: `vrf_coordinator_guard` sin rechazos, `vrf_oracle_starting` →
   `vrf_oracle_ws_subscribed`, y un cumplimiento real con la clave nueva.
5. Destruir la clave vieja **solo después** del punto 4.
6. Anotar fecha, `txHash` de `setOracleKey` y número de cumplimientos de la ventana.

> Ensayarlo primero en Saigon con el coordinador de testnet: así el punto 4 tiene una referencia
> antes de hacerlo con valor real.

## 3. Alerta de saldo: en duelos servibles, no en RON

Un umbral fijo en RON se queda obsoleto en silencio en cuanto se mueve el gas. Se alerta sobre
**cuántos duelos puede servir todavía el saldo del operator**:

```
duelos_servibles = saldo_RON / coste_por_cumplimiento
```

Con la medición de [`vrf-fee-calibration.md`](vrf-fee-calibration.md) (2026-11-16, 4
cumplimientos reales): coste medio **0,002226 RON**. Umbral propuesto: avisar por debajo de
**2 000 duelos servibles** (~4,5 RON) y crítico por debajo de **500** (~1,1 RON) — cifras para
discutir, no medidas contra tráfico real porque aún no hay tráfico.

Añadir un segundo umbral mínimo **absoluto** para break-glass: `emergencyCancel` cuesta gas y no
puede depender de que el saldo esté por encima del umbral de duelos.

**Construido** (2026-11-16): `OperatorBalanceMonitor` ya emitía `balance:tier_change` y
`balance:emergency`; ahora ambos llevan `duelsServable`, calculado por la función pura
`servableDuels` de `apps/worker/src/operator/balance-monitor.ts` con el coste medido como valor
por defecto. El monitor `operator-balance-low` de `ops/axiom-alerts.json` filtra por
`duelsServable < 2000`, así que el umbral se lee en la misma unidad que el riesgo y se recalcula
solo cuando se re-mide el coste.

**Construido (2026-12-05, B7 repo-side, T0.2)**: el suelo absoluto de break-glass ya es código:
`apps/worker/src/operator/break-glass-gate.ts` exporta `BREAK_GLASS_MIN_WEI = 0.1 RON` y la
función pura `breakGlassAssured`. `OperatorBalanceMonitor` emite el cruce en AMBAS direcciones
(`balance:break_glass_lost` cuando el saldo baja del suelo, `balance:break_glass_regained` cuando
lo recupera; cero eventos en el arranque — un wallet seco al desplegar no dispara falso
«perdido»), y el monitor Axiom `operator-break-glass-low` (critical) vigila la pérdida. El
gate `pnpm check:alerts` verifica que el action consultado es emitido por el worker — incluidas
las actions definidas como constante en un módulo sin logger (regla del colector ampliada).
Tests: `apps/worker/src/operator/break-glass-gate.test.ts` (9 casos: prédicado puro,
inputs degenerados, cruce único, recuperación, sin falso arranque).

### 3b. Monitor ciego — `balance:check_failed` / tier UNKNOWN

El balance monitor solo puede actuar sobre lo que ve. Cuando el RPC falla en repetición,
emite `balance:check_failed` (una ronda de polling con los 3 retries agotados) y, si aún no
hay ningún poll exitoso previo, reporta tier `UNKNOWN` en vez de `HEALTHY` — «no poder ver»
nunca se lee como «todo bien». El monitor Axiom `operator-balance-blind` (warning, umbral 2
por bin de 30 min ≈ 3 minutos de fallo sostenido, no un blip transitorio) vigila esa ceguera.

Reacción cuando dispara:
1. Comprobar el RPC (RONIN_RPC_URL y fallbacks) con `curl` al endpoint desde el deploy actual.
2. Verificar `railway logs --service worker | grep balance:` para ver la secuencia
   `rpc_retry` → `check_failed` y si hay `balance:tier_change` previo (el estado comprometido
   se mantiene durante la ceguera — matchmaking sigue pausado si fue EMERGENCY).
3. Si el RPC está sano localmente, el problema es de red/egress del contenedor — escalar a
   Railway. Sin visibilidad de saldo, `operator-balance-low` y `break-glass` están también
   ciegos: este monitor es el que antecede a los de umbrales.

## 4. Volume cap: convertir pérdida total en pérdida acotada

Un tope de gasto diario (RON, o número de transacciones) que obligue a una segunda firma por
encima. **No evita un bug** — evita que un bucle lo vacíe en minutos. Es la misma lógica que el
TVL cap de Fase 3, aplicada a nuestra propia infraestructura: el daño se acota antes de que los
datos justifiquen subirlo.

Sin diseñar aquí: la forma de "segunda firma" con un solo director es una decisión abierta
(¿aviso y espera? ¿límite duro hasta intervención manual?).

## 5. Un solo operator mientras haya un solo director

Dos claves y coordinación de nonces entre fulfilledores es complejidad real (ver
`apps/worker/src/operator/nonce-queue.ts`) que hoy no compra nada: el límite no es el throughput
del keeper, es la cabeza del director. Se reevalúa con más de un keeper o con cientos de duelos
por minuto, no antes.

## Decisiones abiertas (del director, no del agente)

| # | Decisión | Por qué no la toma el agente |
|---|---|---|
| 1 | Dónde se custodia legalmente la clave y quién tiene acceso | Consecuencias legales y de seguro |
| 2 | Opción A o B para la rotación | Trade-off entre riesgo de ventana y coste de upgrade auditado |
| 3 | Umbrales de la alerta de saldo | Depende del tráfico esperado, que aún no existe |
| 4 | Cómo se resuelve la "segunda firma" del volume cap con una sola persona | Política operativa |
| 5 | Ventana de rotación (día/hora) y quién la aprueba | Operación |

## Lo que este documento no resuelve

- **La desaparición del director.** Si no hay nadie, el multisig (B1–B4 del checklist) es lo único
  que mantiene el proyecto operativo. Eso no es un runbook: es gobernanza.
- **La custodia de la clave del bot** (`BOT_PRIVATE_KEY`), que sigue el mismo patrón pero con
  menor privilegio.
- **La rotación de secretos no-clave**: Redis, API keys, tokens OTLP. Registrado como hueco en
  `CODE-STATE.md` §5.
