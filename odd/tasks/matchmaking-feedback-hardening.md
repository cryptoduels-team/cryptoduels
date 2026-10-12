# Feature: Matchmaking feedback hardening + observabilidad de entrega

**Creado:** 2026-10-12 · **Origen:** reporte del director tras la primera sesión
de juego real estable en Saigon ("por un segundo aparece que no se pudo
emparejar, pero en seguida salta al mensaje del juego").
**Rama:** `main` (flujo de entrega autorizado por el director para follow-ups).
**Alcance:** web (UI de matchmaking + reducers + route handler) y config de
deploy. **Sin cambios de contrato ni de worker.**

## Evidencia (del log de F12 del director)

```
match:transition queue:joined    idle → searching
match:transition match:pending   searching → pending
match:transition duel:resolving  pending → pending  ignored:true   ← console.error + stack
match:transition match:found     pending → matched
match:transition duel:resolved   matched → resolved
```

Tres señales distintas, tres causas distintas:

### S1 — Rojo en F12 por una transición ignorada BENIGNA

`traced-reducer.ts` eleva a severidad `error` **todo** ignore de guarda. Pero
existe una familia de ignores esperados: reentregas idempotentes del
`DeliveryManager` (at-least-once, 3 intentos, ack timeout 5 s) y replays del
tail de la cola tras reconexión. El caso observado — `duel:resolving` llegando
con el cliente aún en `pending` — es una carrera de entrega real: para juegos
instantáneos `match:found` viaja por el `DeliveryManager` y `duel:resolving`
por `sessions.notifyPlayers`; si el ack tarda, el segundo adelanta al primero.
El reducer lo absorbe correctamente (estado final íntegro), pero el log miente
sobre la severidad.

### S2 — Flash "No se pudo emparejar"

**Causa raíz determinada por eliminación:** la fase `error` de `derivePhase`
solo puede activarse con `lastError !== null`, y `lastError` solo lo escriben
(a) un mensaje `error` del servidor y (b) el sentinel local `PENDING_TIMEOUT`.
En el log del director **no hay ninguna traza `msg:"error"`** (el tipo `error`
está en `TRACED_MESSAGE_TYPES`, así que habría dejado línea). Por tanto el
flash fue el **timeout de pending de 15 s**, que además muestra el copy
equivocado: `ERROR_DESCRIPTIONS[PENDING_TIMEOUT_CODE]` no existe → fallback
literal "No se pudo emparejar. Vuelve al lobby e intenta de nuevo." cuando en
realidad **sí se emparejó**: lo que falta es la confirmación on-chain.

### S3 — `api/activity` 503

`apps/web/app/api/activity/route.ts` es fail-closed por diseño (correcto), pero
(a) el `catch` no registra la razón — imposible distinguir "falta
`WORKER_HTTP_URL`" de "el worker no responde" en los logs de Vercel, y (b)
`apps/web/.env.example` **no documenta `WORKER_HTTP_URL`**, que es exactamente
cómo se llega al 503 en producción.

## Decisiones de implementación

1. **`derive-phase` gana una fase `confirming`.** Precedencia (crítica: aquí
   viven guardas de fondos-display):
   `found` (activeDuelId + fase post-match) → `confirming` (sentinel) →
   `error` (cualquier otro lastError) → `matching` (pending) → `searching`.
   El sentinel deja de mentir: significa "emparejado, confirmando on-chain".
2. **El error real del servidor gana al sentinel.** Hoy
   `pendingTimedOut ? PENDING_TIMEOUT_CODE : ws.lastError` **tapa** un error de
   servidor con el sentinel; se invierte (`ws.lastError ?? sentinel`).
3. **`PENDING_TIMEOUT_MS` 15 s → 30 s.** El camino real es submit tx → receipt →
   log → decodificación → handler → entrega ack-able; 15 s es un valor heredado
   de un flujo más corto y se disparó en testnet. 30 s mantiene la red de
   seguridad anti-cuelgue sin mentir, y el CTA de cancelar sigue disponible en
   todo momento.
4. **Copy honesto + CTA en `confirming`**: "Duelo encontrado / Confirmando en la
   blockchain…", botón "Volver al lobby". Cancelar durante la confirmación puede
   dejar un duelo creado sin jugar; eso ya está cubierto por ADR-0021 (expiración
   permissionless con refund íntegro), que es justamente la red de seguridad.
5. **Telemetría del timeout**: hoy es invisible. Se añade log estructurado
   (`wsLog.info('match:pending_timeout')`) + evento de analytics para medir la
   frecuencia real en producción.
6. **Higiene de estado:** `match:found` limpia `lastError` (hoy solo lo hacen
   `queue:joined` y `match:pending`), para que un error transitorio no sobreviva
   a un match confirmado.
7. **Ignores benignos a `info`** mediante un set explícito `BENIGN_IGNORES`
   (`msg|fromThase`), con test que verifica que cada entrada es realmente
   ignorada por el reducer (evita entradas muertas). Todo ignore no listado
   sigue en `error`: la señal de pérdida de estado se preserva.
8. **Diagnóstico en `api/activity`:** log server-side con la razón
   (`env missing` / `upstream <status>` / `malformed` / `invalid shape`),
   **nunca** en la respuesta (el cliente sigue viendo `{error:'unavailable'}`).
   `WORKER_HTTP_URL` documentado en `.env.example`.
9. Se extrae `BackToLobbyButton` (lo comparten `MatchingState` y el nuevo
   `ConfirmingState`) para no clonar el botón (gate jscpd).

## Archivos afectados (superficies de edición)

- `apps/web/src/ws/state/traced-reducer.ts` (+ `.test.ts`)
- `apps/web/src/ws/state/game-reducer.ts` (+ `__tests__/reducer.test.ts`)
- `apps/web/src/matchmaking/lib/derive-phase.ts` (+ `.test.ts`)
- `apps/web/src/matchmaking/ui/LiveMatchmaking.tsx` (+ `.test.tsx`, + `LiveMatchmakingPending.test.tsx`)
- `apps/web/src/matchmaking/ui/MatchingState.tsx`
- `apps/web/src/matchmaking/ui/ConfirmingState.tsx` (nuevo)
- `apps/web/src/matchmaking/ui/BackToLobbyButton.tsx` (nuevo)
- `apps/web/src/matchmaking/lib/should-rejoin-queue.ts` (solo comentario)
- `apps/web/src/shared/lib/analytics.ts` (alta del evento tipado)
- `apps/web/app/api/activity/route.ts` (+ `.test.ts`)
- `apps/web/.env.example`

## Hallazgo colateral resuelto (rojo preexistente en `main`)

Al ejecutar la suite web completa aparecieron 3 tests rojos
(`__tests__/reducer.invalid-payload.test.ts`, IFC.1-IFC.3) **preexistentes**
(verificado por stash: fallan también en `clean main`). Causa doble:

1. **Reducer incompleto** (regresión propia del commit `d0928393`): la rama de
   payload malformado loggeaba `ws:invalid_force_cancelled_payload` sin el campo
   `reasonValid` que el test (y la observabilidad) exigen. Ahora ambas ramas
   loggean el mismo juego de campos.
2. **Test desactualizado** (IFC.2): asumía que una `reason` desconocida se
   RECHAZA. El comportamiento vigente y deliberado es degradar a `'timeout'`
   (forward-compat de rolling deploy: dropear el mensaje dejaría al jugador
   colgado en la pantalla del duelo). El test se actualizó a la semántica
   vigente, incluyendo el `reasonToken` truncado que ahora sí se loggea (el
   comentario del reducer prometía "log the unknown token" y no lo hacía).

**Lección de proceso:** el pre-push corre type-check y specs tsc, pero NO la
suite web — por eso el rojo sobrevivió a un push. Ver "Qué falta para
producción".

## Estado

- [x] S1 severidad de ignores benignos (`BENIGN_IGNORES` + test anti-entradas-muertas)
- [x] S2 fase `confirming`, timeout 30 s, copy honesto, telemetría
- [x] Higiene `lastError` en `match:found`
- [x] S3 diagnóstico en `api/activity` + `WORKER_HTTP_URL` documentada
- [x] Rojo preexistente de `duel:force_cancelled` resuelto
- [x] Suite web 252/252, type-check limpio, biome limpio, 0 clones nuevos
- [x] Review nativa (lineage `review-0f7c94b147e4844e`): **approved**, autoridad quemada

## Follow-ups registrados (informativos, no bloqueantes)

De la review nativa de `review-reliability` (ninguno abre corrección):

- **R3-benign-mask** (WARNING, `traced-reducer.ts:59-78`): la clave de
  `BENIGN_IGNORES` es `${msg}|${fromPhase}`, sin el `duelId`. Un ignore no
  benigno que caiga en la misma clave (p. ej. `match:found` de OTRO duelo
  absorbido en `matched`) se loggearía como `info`. Añadir el discriminator de
  identidad a la clave cuando se reabra esta zona.
- **R3-confirming-search** (SUGGESTION, `derive-phase.ts:37-43`): el sentinel
  con `matchPhase === 'searching'` deriva a `confirming`, que es una etiqueta
  imprecisa (no hubo `match:pending`). Hoy es inalcanzable en la práctica
  (el timer solo arranca en `pending`); acotar cuando se toque.
- **R3-timer-dep** (SUGGESTION, `LiveMatchmaking.tsx:106-122`): el efecto del
  timer ahora depende de `tierId` (necesario para la telemetría y para
  exhaustive-deps). `tierId` es estable, pero un cambio de tier durante el
  pending reiniciaría la cuenta.

## Qué falta para producción (de esta zona)

1. **La suite web no corre en pre-push** — solo type-check y specs tsc. Ese es
   el motivo por el que el rojo de `force_cancelled` sobrevivió a un push.
   Añadir la suite web (o al menos los ficheros afectados) al pre-push o a CI
   por PR es la mitigación de raíz.
2. Configurar `WORKER_HTTP_URL` en la web y exponer el puerto del health server
   del worker para que `/api/activity` deje de devolver 503 (config, no código;
   ahora el 503 dice la razón en los logs de Vercel).

## Casos cubiertos (priorizados por riesgo)

| R | Caso | Resultado esperado |
|---|------|--------------------|
| Alto | `duel:resolving` ignorado en `pending` | log `info`, estado intacto |
| Alto | ignore NO benigno (p. ej. `queue:left` en `matched`) | log `error` (señal preservada) |
| Alto | `pendingTimedOut` + `activeDuelId` presente | fase `found` (nunca `confirming`/`error`) |
| Alto | error real del servidor + timeout simultáneos | fase `error` (el error real gana) |
| Medio | timeout disparado con duelo confirmándose | fase `confirming`, copy honesto, CTA presente |
| Medio | `match:found` tras error transitorio | `lastError` limpio |
| Medio | 503 por env ausente vs upstream caído | log con razón distinta, respuesta idéntica |
| Bajo | sentinel sin `pending` (nunca debería) | no rompe precedencia |

## Fuera de alcance (declarado)

- Reordenar la entrega en el worker (`duel:resolving` por `DeliveryManager`)
  para eliminar la carrera en origen: requiere decisión de protocolo y no es
  necesario para la integridad (el cliente absorbe). Registrado como deuda.
- Heartbeats de progreso en fase `pending` (requiere mensaje de protocolo).
- Exponer el health server en Railway / setear `WORKER_HTTP_URL` en Vercel:
  es config de plataforma, no código; se documenta y se verifica con el 503.
- Reintento automático del route `/api/activity` (ya cubre stale grace).
