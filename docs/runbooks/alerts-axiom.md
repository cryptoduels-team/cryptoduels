# Alertas de producción (Axiom) y pulso externo

> **Clase: R (recetario)**
>
> **Qué es.** Cómo se crean las alertas que despiertan al director, qué significa cada una y qué
> se hace cuando dispara. El **qué** vigilar está en `ops/axiom-alerts.json` (fuente única,
> verificada por `pnpm check:alerts`); aquí va cómo se aplica y qué se hace después.
>
> **Por qué existe.** Un sistema cuyo código se recupera solo pero cuyo fallo nadie oye no es
> autónomo: es un reloj que nadie escucha. Ver `docs/product/PHASES.md` §«El principio de
> autonomía».

Verificado: 2026-11-16 (sintaxis de monitores contra la documentación oficial de Axiom).

---

## Por qué cuatro alertas y no cuarenta

Cada alerta que no corresponde a algo que el jugador sufre **enseña a ignorar el canal de
alertas**, y ese es el fallo que ninguna herramienta arregla. Estas cuatro son síntomas:

| Monitor | Qué sufre el jugador |
|---|---|
| `duels-expiring` | Su duelo no se resolvió y recibió devolución; el criterio de Fase 3 lo prohíbe |
| `vrf-fulfilment-failing` | Su duelo se resolvió por la escalera, no por el oráculo |
| `vrf-keeper-off` | Todo duelo de azar depende del fallback; el siguiente fallo agota la escalera |
| `vrf-sla-missed` | Espera más de lo prometido |

CPU, memoria y reinicios **no** están aquí: viven en los dashboards de Railway. Un reinicio que
se recupera solo no es un incidente; un duelo que no se resuelve sí.

## El esquema real: `attributes.<campo>`

El transporte OTLP **aplana los campos con prefijo**: el evento que el logger escribe como
`{ action, duelId }` llega a Axiom como `attributes.action` y `attributes.duelId`, junto con
`severity_text`, `resource.*` y `service.name`. APL direcciona esos nombres entre corchetes:
`['attributes.action']`.

Consecuencia práctica, medida el 2026-11-16: una query con `where action == 'x'` **falla con
`invalid field: "action"`**, y Axiom valida la query antes de guardar el monitor, así que el
alta no se crea. Las cinco queries de este repositorio se validaron contra el dataset real con
`axiom query` (el CLI, ya autenticado) antes de tocar la consola: cuatro devuelven filas, la de
saldo queda pendiente porque su campo aún no existe (ver abajo).

**Un monitor sobre un campo nunca ingerido no se puede crear.** `operator-balance-low` filtra por
`attributes.duelsServable`, que solo emite el worker que incluya ese campo: hasta que ese build
esté desplegado, el sync lo marca `pending-deploy` con el motivo y sigue con el resto, en vez de
abortar a medias. Tras el despliegue, una segunda ejecución de `--apply` lo crea.

## Crear los monitores: un comando, no cinco clics

Los monitores se crean desde `ops/axiom-alerts.json`, que es la fuente única. El script es
idempotente por nombre: crea el que falta, actualiza el que difiere y no toca el que ya coincide.

```
node scripts/sync-axiom-monitors.mjs --dry-run          # imprime lo que enviaría, sin token
AXIOM_API_TOKEN=<token> node scripts/sync-axiom-monitors.mjs --apply   --notifier "Director email"                            # crea o actualiza
```

- El token se crea en Axiom → **Settings → API tokens** con permiso de **Monitors** (no hace falta
  acceso de escritura a los datos). Se pasa por entorno, nunca se escribe en el repositorio.
- `--notifier` es el **nombre** del notificador de email en Axiom; el script lo resuelve a su id y
  falla listando los disponibles si el nombre no existe. Si solo hay uno, se puede omitir.
- Pedir el correo como destino es deliberado: llega al móvil por la app de correo y deja rastro
  para el postmortem, a diferencia de una notificación efímera.
- `alertOnNoData` va activo en todos: si el worker deja de enviar logs, la ausencia es la señal.
  Un monitor que solo mira "cuenta > 0" estaría verde precisamente cuando no hay datos.

Un monitor que existe en la spec y no en Axiom no está protegiendo nada; el `--dry-run` es la
forma barata de verlo antes de confiar en él.

### Comprobar que Axiom coincide con la spec (solo lectura)

```
AXIOM_API_TOKEN=<token> node scripts/sync-axiom-monitors.mjs --verify --notifier "Director email"
```

Sale 0 solo si los cinco monitores existen y coinciden; si no, lista qué falta y qué difiere y sale
1. Es la comprobación que se puede poner en un cron o en un runbook de guardia: escribir sin una
forma de verificar el resultado es cómo un conjunto de alertas deriva de vuelta.

El contrato de las alertas (que cada acción consultada exista en el worker) **sí** corre en
`pnpm ci:local`, en la etapa `alerts`: un gate que nadie ejecuta es documentación con timeout.

## Pulso externo del worker (`/readyz`, no `/healthz`)

Railway solo reinicia el contenedor si el proceso muere; **no avisa si el worker sigue vivo pero
no puede servir**. Para eso hace falta un monitor externo, y el endpoint correcto es `/readyz`:

- `/healthz` es **liveness**: devuelve 200 siempre que el proceso exista. Un monitor aquí estaría
  verde con el worker sin RPC y sin aceptar duelos. **No usar.**
- `/readyz` es **readiness**: comprueba conectividad RPC y que no está drenando. Es el que
  representa «puedo servir» (`apps/worker/src/health/server.ts`).

Configuración (tier gratuito de un monitor de uptime):

| Campo | Valor |
|---|---|
| URL | `https://worker-production-93ca.up.railway.app/readyz` |
| Intervalo | 5 minutos (el mínimo del tier gratuito: suficiente para la promesa de 15) |
| Aviso tras | 2 fallos consecutivos (10 min) — un fallo aislado es un despliegue, no un incidente |
| Alerta a | El mismo canal que Axiom |

## Probar una alerta (obligatorio antes de darla por hecha)

Una alerta que nunca se ha visto disparar es una alerta no verificada. Para cada monitor:

1. **Threshold monitors**: en el editor de la consulta, ampliar el rango temporal hasta que
   aparezca una ocurrencia real (p. ej. `rangeMinutes` 60 en `vrf-sla-missed`), o enviar un log
   de prueba con la acción correspondiente desde una sesión local apuntando al dataset. La
   segunda vía es la fiable para los críticos.
2. Confirmar que **llega el aviso** al móvil, no solo que el monitor aparece en estado
   `Alerting` en la consola. El monitor disparando sin notificador configurado es el fallo más
   común.
3. Anotar fecha y hora de la prueba en el registro de abajo.

## Qué hacer cuando dispara

Cada monitor apunta a una sección de este runbook. Regla general, en orden:

1. **No tocar nada primero.** Leer la consulta y el rango: ¿cuántas ocurrencias, en qué ventana,
   de qué duelo? El log lleva `duelId`, `action` y `txHash`.
2. **Comprobar la cadena antes que el worker**: `contracts/scripts/diag-duel-state.ts` para un
   duelo concreto. Si el duelo está resuelto on-chain, el problema es de observabilidad.
3. **Clasificar**: si el jugador ya recibió su resultado, es degradación (corregir sin prisa); si
   espera, es incidente (ver `vrf-callback-stuck.md` y `vrf-forensics.md`).

### duels-expiring

Vigila **una devolución que falló** (`duel:reaper_expire_failed`), no una expiración.

Medido el 2026-11-16: los duelos 7, 8, 9, 10 y 11 expiraron **sin ningún evento de `join`** —nadie
se unió y el depósito se devolvió, que es el comportamiento correcto—. Alertar sobre
`duel_expiration` habría gritado cuatro veces en una semana por lo normal, y una alerta que grita
por lo normal se ignora, que es peor que no tenerla. El evento de expiración no lleva ningún campo
que distinga un abandono de un fallo técnico, así que la señal honesta es el fallo de la devolución.

### Dos defectos conocidos detrás de estas cifras

1. **El camino de expiración del reaper nunca funciona en producción.**
   `bootstrap-background.ts:98` le pasa `deps.publicClient`, que es un `createPublicClient` **sin**
   `writeContract`; `attemptExpire` lo detecta y lanza
   *«the injected client has no writeContract — a read-only client cannot refund a duel»*.
   Ocurrió una vez en 14 días (duelo 10) — la expiración la sostiene otra vía (el keeper de
   huérfanos con la wallet del operator, o una ejecución manual). Consecuencia: la red de
   seguridad depende de la wallet del operator, justo lo que el comentario del código dice evitar.
   Coste de arreglo: una línea (pasar un wallet client extendido con `publicActions`), pero cambia
   quién puede enviar transacciones → decisión del director.

2. **`vrf:fulfillment_overdue` avisa sin que exista una petición de VRF.**
   `maybeLogVrfOverdue` sólo mira la edad del duelo en bloques, no si hay un `reqHash` pendiente.
   Por eso los duelos abandonados 7–11 avisaron dos veces cada uno. La señal actual no distingue
   «esperando rival» de «el oráculo no responde».



Un `duel_expiration` significa que la escalera agotó su red: el oráculo no resolvió, el blockhash
de respaldo no pudo y la expiración abrió. **Una** ocurrencia es un defecto a diagnosticar en el
día; **dos en la misma ventana** es incidente.

1. `docs/runbooks/vrf-forensics.md` para localizar el coordinador y el `reqHash`.
2. Comprobar que el keeper está vivo y con RON (`vrf-keeper-off`, `operator-wallet-down.md`).
3. Si la causa es el coordinador propio: `vrf-coordinator-mismatch.md`.

### vrf-fulfilment-failing

El keeper intentó cumplir y falló. El duelo cae a la escalera, así que el jugador no queda
atrapado — pero la vía de azar está rota.

1. ¿`vrf_prove_failed`? Revisar la clave del oráculo y el `keyHash` del coordinador
   (`vrf-coordinator-mismatch.md`).
2. ¿`vrf_fulfill_reverted`? Suele ser gas o `callbackGasLimit` corto: comparar con la medición de
   `vrf-fee-calibration.md`.
3. ¿`vrf_fulfill_failed` sin revert? Nonce o saldo del operator (`operator-wallet-down.md`).

### vrf-keeper-off

El keeper se apagó solo: configuración ausente, sin cuenta de wallet, o el guard del coordinador
lo rechazó. **No se arregla solo**: sin keeper, cada duelo de azar depende del fallback.

1. Revisar las variables del worker en Railway (`VRF_*`); `env-validator` dice cuál falta al
   arrancar.
2. Tras corregir, reiniciar el servicio y confirmar `vrf_oracle_starting` seguido de
   `vrf_oracle_ws_subscribed` en los logs.

### vrf-sla-missed

Latencia por encima de la promesa. Es la única alerta de tasa, y por eso su umbral es 3: una
sola es ruido. Si dispara de forma sostenida, medir antes de tocar el umbral — el umbral no es
la causa.

## Registro de pruebas

| Fecha | Monitor | Método | Aviso recibido |
|---|---|---|---|
| — | — | — | — |
