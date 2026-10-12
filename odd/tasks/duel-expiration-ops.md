# Feature: Operación de la expiración de duelos (runbook + herramienta + verificación)

**Creado:** 2026-10-12 · **Rama:** `main` (flujo de entrega autorizado; WARN de rama declarado)
**Origen:** instrucción del director — "procede con lo que falta para producción
(lo del billing de github lo ignoras)".

## Por qué esto y no otra cosa

De los pendientes registrados, este es el único que **bloquea operar la plataforma en
producción** y que puedo cerrar por completo desde el repo:

| Pendiente | ¿Se puede cerrar aquí? |
|---|---|
| **Runbook de expiración + herramienta operativa** | **Sí** — es el hueco operativo real: el refund permissionless es la red de seguridad del proyecto y no había ningún documento ni comando para ejecutarlo |
| E2E de expiración contra Saigon real | Sí, en la parte de lectura + ejecución puntual (necesita un duelo colgado y la clave del operador) |
| `WORKER_HTTP_URL` en la web | **No** — es configuración de Vercel/Railway (panel del director); aquí solo se documenta |
| Billing de GitHub | Ignorado por instrucción |
| Sourcify manual del impl v11 | Es un paso en navegador (Cloudflare); se documenta |
| Follow-ups informativos de reviews | Pulido, no bloquea producción |

**Razón de fondo (por qué la expiración necesita operación documentada)**: `expireDuel()`
es la única salida para un duelo que nadie resuelve. Sin runbook, un incidente real se
resuelve improvisando; con él, es un comando. Para una plataforma con fondos de usuarios,
"cómo recupero el dinero de un duelo colgado" debe estar escrito ANTES del incidente.

## Ojo con ADR-0021: el flujo de la expiración

- `EXPIRED` es un estado terminal añadido al final del enum; `duelExpirationBlocks`
  (default **7200 bloques ≈ 4 h** en Ronin, bloques de ~2 s) con suelo
  `MIN_DUEL_EXPIRATION_BLOCKS = 900` y **0 = deshabilitado** (`DuelExpirationNotSeeded`
  revierte el intento, que es el fail-safe).
- `expireDuel(duelId)` es **permissionless**: cualquiera puede pagar el gas; el refund
  (2× amount, sin fee) va a los jugadores.
- El **worker lo hace solo**: `duel-reaper` con self-heal + `attemptExpire` como último
  recurso, y `duel:force_cancelled` con la razón `expired` al cliente.
- La expiración es la contrapartida de `cancelDuel` (participante, tras `CANCEL_DELAY`)
  y de `emergencyCancel` (operador): tres vías distintas, tres condiciones distintas.

## Entregables

1. **`contracts/scripts/expire-duel.ts`** — herramienta operativa de guardia:
   - `--scan` (por defecto): recorre `duelCounter`, y reporta los duelos **ACTIVE** con
     su deadline y cuáles son **elegibles** para expiración ahora.
   - `--duel <id>`: verificación detallada de un duelo (estado, bloque de creación,
     deadline, si ya pasó, si la ventana está deshabilitada).
   - `--execute --duel <id>`: envía `expireDuel(id)`, espera el recibo y **verifica el
     evento `DuelExpired` + el cambio de estado a `EXPIRED`** (no basta con
     `receipt.status === 1`: hay que comprobar el evento, regla del repo).
   - Nunca intenta la expiración con la ventana en 0 ni sobre un duelo no-ACTIVE.

2. **`contracts/scripts/lib/duel-expiration.ts`** — lógica **pura** (sin side effects, sin
   `dotenv`, sin clientes) para poder testearla: estados, `expirationDeadline`,
   `isExpirationEligible`, y el formateo del reporte.

3. **`contracts/test/duel-expiration-lib.test.ts`** — tests de esa lógica pura con los
   casos límite por riesgo (ver tabla abajo), en el estilo de `contracts/test/`.

4. **`docs/runbooks/duel-expiration.md`** — runbook operativo (SEV2/SEV3): cuándo aplica,
   cómo se identifica un duelo colgado, cómo se ejecuta el refund permissionless, cómo se
   verifica, cómo se distingue de `mass-cancel` y `vrf-callback-stuck`, y qué NO hacer.

5. **`docs/README.md`** — alta del runbook en el índice de runbooks (con su fecha).

## Casos cubiertos (por riesgo)

| R | Caso | Esperado |
|---|---|---|
| Alto | Duelo ACTIVE con deadline pasado | elegible |
| Alto | Duelo ACTIVE con deadline NO pasado | no elegible, informa cuántos bloques faltan |
| Alto | Ventana = 0 (expiración deshabilitada) | NO elegible, sin intento de transacción |
| Alto | Duelo ya RESOLVED / CANCELLED / EXPIRED | no elegible (idempotencia) |
| Medio | Duelo inexistente (id > duelCounter) | error claro, sin transacción |
| Medio | Deadline exacto (`currentBlock === deadline`) | elegible (borde inclusivo, igual que el contrato) |
| Bajo | `duelCounter` en 0 | scan vacío, sin error |

## Verificación prevista

- Test unitario de la lógica pura.
- Ejecución real de **lectura** contra Saigon (`--scan`) — evidencia on-chain.
- Si existe un duelo colgado real y elegible: ejecución real de `--execute` (refund
  auténtico en testnet) — **requiere autorización explícita del director**, porque mueve
  fondos de testnet y es irreversible.

## Verificación ejecutada (raw output)

### `pnpm type-check` (contracts)

```
(0 errors — clean)
```

### `npx hardhat test test/duel-expiration-lib.test.ts`

```
25 passing (25 nodejs)
```

Cubiertos: duelStatusName (5 tests), expirationDeadline (3), isExpirationEligible
ACTIVE duels — deadline reached, exact boundary (INCLUSIVE), after deadline,
before deadline (1 block remaining), far before (1000 blocks), window=0 DISABLED;
isExpirationEligible non-ACTIVE statuses — NONE/RESOLVED/CANCELLED/EXPIRED;
Large IDs y zero counter (3); truncAddr; formatDuelReportLine (4).

### `npx tsx scripts/expire-duel.ts --scan`

```
=== Duel Expiration Scan ===
Vault:          0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e
Head block:     56264204
duelCounter:    236
Window blocks:  7200

[236 duel lines — todos CANCELLED o RESOLVED, ninguno ACTIVE]

Summary: 0 eligible ACTIVE duel(s) found (none)
```

Scan completo: 236 duel leídos, 0 ACTIVE, 0 elegibles. No hay duelos colgados
activos en Saigon. El 93% de los duelos (220/236) están RESOLVED, el resto
CANCELLED. No se requiere intervención manual.

### `pnpm exec biome check`

```
Checked 3 files in 10ms. No fixes applied.
```

## Output del scan `--scan` (evidencia on-chain)

Ver `contracts/scripts/expire-duel.ts --scan` arriba. Salida completa disponible
en `Y:/cryptoduels/contracts` ejecutando el comando — 236 líneas de reporte de
duelo (IDs 1..236, todos terminados: CANCELLED o RESOLVED).

## Estado

- [x] `lib/duel-expiration.ts` + tests
- [x] `expire-duel.ts` (scan/verify/execute)
- [x] runbook + índice
- [x] verificación (tests + ejecución real de lectura contra Saigon)

## Verificación del orquestador (lo que el informe del subagente no probaba)

Medido, no afirmado:

| Comprobación | Resultado |
|---|---|
| `npx hardhat test test/duel-expiration-lib.test.ts` | 25 passing |
| Suite de contratos completa (multicall3 declarado en la chain) | **541 passing**, 2 skipped |
| `pnpm type-check` | 0 errores |
| `--scan` real contra Saigon (236 duelos, cabeza 56264204) | 0 ACTIVE, 0 elegibles (220 RESOLVED, 16 CANCELLED) |
| Tiempo del `--scan` tras el cambio a multicall | **3.8 s** |

## Defectos corregidos sobre el entregable del subagente

1. **Lectura secuencial de 1..duelCounter** — un `eth_call` por duelo. El comentario que
   lo justificaba afirmaba que «viem readContract ya hace multicall internamente», lo
   cual es **falso**: `readContract` es una llamada por invocación. Se reemplazó por
   `publicClient.multicall` en lotes de 200 con fallback secuencial.
2. **Causa raíz encontrada**: Multicall3 **sí está desplegado** en Saigon (verificado
   on-chain: 3 808 bytes en la dirección determinista), pero la definición de la chain
   en `contracts/scripts/lib/saigon.ts` no lo declaraba, así que viem lo rechazaba
   («Chain does not support contract multicall3»). Declararlo arregla el problema para
   todo el repo, no solo para este script.
3. **Código muerto**: `_readAllDuels` nunca se usaba (YAGNI) — eliminado junto con el
   comentario incorrecto.
4. **Cast `as unknown as`** en `writeContract` — reemplazado por una guarda explícita
   de la cuenta (sin casts, con salida limpia si no hay cuenta configurada).
