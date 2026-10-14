# Feature: veracidad de fondos y liveness del timeout de VRF

**Creado:** 2026-10-14 · **Rama:** `fix/vrf-timeout-funds-truth`
**Origen:** reporte del director — (1) el USDC se muestra en azul, (2) el mensaje de
reembolso por timeout de VRF parece instantáneo y no explica el rango de tiempo, más dos
errores de consola reportados (404 de `/docs` y CLS 0.476 "poor").

**Autorización:** el director eligió "todo el hallazgo (H1–H6)" y la regla de producto
**resolver por fallback** (dos pasos, sin reembolso para juegos de azar) y el color
**híbrido + documentar**.

## Hallazgos (evidencia)

| ID | Severidad | Hallazgo | Evidencia |
|---|---|---|---|
| H1 | **Crítico (fondos/liveness)** | El worker llama `resolveFallback(...)`, función **removida** del vault en `d0f73ea4` (#1461, commit-to-future-block). El worker no llama `announceFallback`/`executeFallback` en ningún sitio. Además, el `return` temprano de `handleStaleDuel` deja inalcanzables `attemptEmergencyCancel`/`attemptExpire` para duelos instantáneos pasados del umbral de fallback → escrow inmovilizable | `apps/worker/src/operator/abi.ts:117`; `contracts/contracts/CryptoDuelsVault.sol:199,225`; `contracts/test/vrf-fallback-commit-block.test.ts:236` (FA.10); `apps/worker/src/duels/duel-reaper.ts:246-302`; tests del reaper mockean el creator (`duel-reaper.test.ts:470`) y no hay test de paridad ABI |
| H2 | **Crítico (veracidad de dinero)** | `fallback_resolved` → WS reason `timeout` → pantalla "se reembolsó a tu saldo", pero on-chain ese camino **liquida con ganador** (no reembolsa) | `apps/worker/src/duels/duel-reaper-ops.ts:53-58`; `contracts/contracts/CryptoDuelsVaultSkill.sol:112-152`; toast contradictorio en `apps/web/src/ws/WebSocketProvider.tsx:190-199` |
| H3 | Alto (timing/verificación) | La cancelación puede salir del poll local (~70 s: 10 s + 60 s) sin verificar on-chain y afirma un reembolso que exige ≥300 bloques ≈ 10 min + confirmación. `duel:force_cancelled` no invalida el balance → header desactualizado | `apps/web/src/duels/hooks/useDuelOnChainResolver.ts:32,268-269,291-292`; `LiveDuelContent.tsx:150-155`; `WebSocketProvider.tsx:190-218`; `REAPER_INTERVAL_MS=30_000` |
| H4 | Medio | Enlace a `/docs` sin ruta → 404 sondado por `speculationrules` | `apps/web/src/landing/TrustSection.tsx:76`; `apps/web/app/layout.tsx:96-110` |
| H5 | Medio | CLS 0.476 (poor) reportado en consola; hipótesis estructurales sin medición | console del director; `LiveDuelContent.tsx:70,195`; `live-duel-helpers.tsx:20-26` |
| H6 | Bajo (decisión, no bug) | `--usdc: #478ad2` es token deliberado, sin documentar ni testear, acoplado a `--sileo-state-info`; azul = color de firma de USDC; contraste AA (5.5:1 base, 4.9:1 píldora) | `apps/web/app/tokens/base.css:66`; `apps/web/app/globals.css:35`; 13 usos de `text-usdc` |

## Reglas de producto que gobiernan el diseño

1. **Un duelo de azar empatado SIEMPRE se resuelve, nunca se reembolsa** (razón
   anti-griefing documentada en `CryptoDuelsVault.sol:120-125`). El timeout de VRF se
   resuelve por fallback commit-to-future-block, no por reembolso.
2. **La UI no afirma un hecho financiero sin confirmación on-chain.** Estados permitidos:
   *en proceso* → *acreditado* (con tx + link al explorador) o *resuelto por el sistema*.
3. **Ningún umbral duplicado a mano**: bloques de emergencia/expiración se contrastan
   contra el storage del vault al arrancar.

## Entregables (tareas)

| # | Tarea | Superficies de edición |
|---|---|---|
| T1 | **Check de paridad ABI worker↔artefacto** (`scripts/check-abi-parity.mjs` + test propio + script npm). Evidencia RED capturada contra el par real | `scripts/**`, `package.json` |
| T2 | **Pipeline de fallback de dos pasos** en el worker: `announceFallback` → esperar `revealAt` → `executeFallback`, estado persistido, idempotencia por `duelId`, reanuncio si vence `FALLBACK_REVEAL_WINDOW`, reanudación tras reinicio, paridad de config vs storage on-chain | `apps/worker/src/duels/**`, `apps/worker/src/operator/**`, `apps/worker/src/config/**` |
| T3 | **Flujo de decisión del reaper sin salida prematura** (settle → cancel/expire donde la regla lo permite) + property test de liveness (todo duelo ACTIVE alcanza estado terminal en ≤N ticks) | `apps/worker/src/duels/duel-reaper*.ts` |
| T4 | **Estados de UI veraces**: resolución por sistema / reembolso en proceso / reembolso acreditado; invalidación de balance en `duel:force_cancelled`; copy de "Resolviendo…" con expectativa temporal | `apps/web/src/duels/**`, `apps/web/src/ws/**` |
| T5 | **Enlace `/docs`** y check de links internos en CI | `apps/web/src/landing/**`, `scripts/**` |
| T6 | **Medición de CLS con atribución** y corrección de los shifts estructurales | `apps/web/src/duels/**`, `apps/web/app/**` |
| T7 | **Color USDC híbrido**: azul solo como marca, montos con jerarquía del sistema, desacople de `--sileo-state-info`, documentación del token | `apps/web/app/tokens/**`, `apps/web/app/globals.css`, `apps/web/src/**` |

## Casos de uso y casos límite (por riesgo)

**Alto**

- VRF sin callback y duelo instantáneo pasado `FALLBACK_MIN_AGE` → announce real on-chain (no llamada fantasma).
- `revealAt` alcanzado → execute; `blockhash` inalcanzable → reanuncio sin perder el duelo.
- Callback de VRF que llega tarde y gana la carrera → `DuelNotActive`, anuncio inerte, sin doble liquidación.
- Reinicio del worker entre announce y execute → el estado persistido reanuda, no duplica.
- Reembolso mostrado solo con `status = CANCELLED` confirmado; si no, "en proceso".
- Duelo skill colgado → emergency/expire con reembolso real y mensaje correcto.

**Medio**

- Config del worker ≠ storage del vault (`emergencyTimeoutBlocks`) → detección al arrancar.
- Ventana `FALLBACK_REVEAL_WINDOW` vencida repetidamente → reanuncio acotado, sin bucle infinito.
- Expiración deshabilitada (`duelExpirationBlocks = 0`) → el reaper no la intenta (comportamiento actual, se preserva).
- Saldo del header tras el evento → invalidación explícita y reconciliación.
- Duelo sin `vrfRequestHash` (nunca liquidable) → mismo camino de settle.
- `/docs`: enlace eliminado o ruta real; el link-check no puede dar falsos positivos por rutas dinámicas.

**Bajo**

- Duelo inexistente / id fuera de rango en el checker de paridad.
- Tokens: contraste AA del color final en píldora y fondo.
- CLS: medición en móvil y desktop, antes/después.

**Fuera de alcance**

- Rediseño completo del sistema de color; animaciones en canvas; performance de la landing;
  nueva auditoría de contrato (H1 es integración worker↔contrato, no lógica de vault);
  ejecución real de transacciones mainnet.

## Verificación prevista

- Worker: `pnpm --filter worker run test:run`, `test:property`, `test:golden`, `test:integration`.
- Web: `pnpm --filter web run test:run`, `pnpm --filter web run test:e2e`.
- Contratos: `pnpm --filter contracts test`, `run storage:check`, `run ledger:check`.
- Transversal: `pnpm type-check`, `pnpm lint`, `pnpm test:bdd`, `pnpm --filter contracts exec tsx scripts/check-tier-parity.ts`.
- Nuevo: `pnpm check:abi-parity` (T1), link-check (T5), medición CLS con atribución (T6).

## Slices de PR (decisión de push/PR del director)

1. **Slice 1 (fondos)**: T1 + T2 + T3 — integración worker↔contrato y liveness.
2. **Slice 2 (veracidad UI)**: T4.
3. **Slice 3 (higiene)**: T5.
4. **Slice 4 (CWV)**: T6.
5. **Slice 5 (design system)**: T7.

## Estado

- [x] T1 — check de paridad ABI (RED capturado) — `93b2a100`
- [x] T2 — pipeline de fallback de dos pasos (announce → reveal → execute) — `d504517b`
- [x] T3 — liveness del reaper + higiene de config + paridad config↔storage — `7da685d1`, `5bbd897a`, `af124016`
- [x] T4 — estados de UI veraces + invalidación de balance — `7425dca3`
- [x] T5 — enlace `/docs` (y `/help/wallet`) + link-check — `c9fd5ed3`
- [x] T6 — medición y corrección de CLS con atribución — `0d9973bd`
- [x] T7 — color USDC híbrido + documentación del token — `8aac35fc`
- [x] Verificación de cierre (comandos ejecutados, raw output)

## Verificación de cierre (agregada)

| Gate | Resultado |
|---|---|
| `pnpm --filter worker run test:run` | 286 archivos, **2890 pass**, 4 skip |
| `pnpm --filter web run test:run` | 255 archivos, **2187 pass** (×5 runs) |
| `pnpm run type-check` | 5 packages OK |
| `pnpm run check:abi-parity` | OK (47 firmas del worker ⊆ 170 del contrato) |
| `pnpm run test:abi-parity` | 30/30 |
| `pnpm run check:internal-links` | OK (19 rutas) |
| `pnpm run test:internal-links` | 22/22 |
| `pnpm run check:env-sync` | PASS |
| `pnpm exec playwright test e2e/cls-measurement.spec.ts` | 4/4 (CLS ≤ 0.008 en 4 combinaciones) |
| `node scripts/check-file-size.mjs <archivos>` | EXIT 0 |
| `git diff --stat origin/main -- contracts/contracts` | vacío (sin cambios en Solidity) |

CLS medido (producción, `NEXT_PUBLIC_MOCK_MODE=true` + `next start`, PerformanceObserver buffered):

| Ruta | Antes móvil | Después móvil | Antes desktop | Después desktop |
|---|---|---|---|---|
| `/` | 2.012 | **0.008** | 2.004 | **0.001** |
| `/matchmaking?game=0&tier=1` | 1.494 | **0.004** | 1.119 | **0.001** |

Verificación visual propia (capturas 390×844 y 1440×900 en `/` y `/matchmaking`): layout correcto, CLS 0.0000, sin rotura por la inicialización diferida de ScrollSmoother.

## Riesgos residuales declarados (no silenciados)

1. **Un fallo no reproducible en la suite web**: de 6 ejecuciones completas, una mostró `1 failed` y las otras cinco `2187 passed`. La salida de esa ejecución no se capturó, así que no pude atribuir el test. Mitigación aplicada: `web-smoke.yml` ahora ejecuta la suite en cada PR, de modo que la próxima ocurrencia aparezca con nombre y traza. No hay deuda oculta: queda declarado.
2. **Un cambio de contrato solo se detecta en el job programado** (cada 4 días): el gate de paridad corre en PR contra la snapshot commiteada y en el job de contratos contra el artefacto recién compilado, pero ese job es `schedule`-only por presupuesto de CI. Cerrarlo requiere compilar contratos en PR (coste) o mover ese job a PR (decisión de cuota del director).
3. **`duelExpirationBlocks` debe estar sembrado en el vault vivo**: para un duelo de azar cuyo settle no pueda progresar, la única salida contract-sanctioned es `expireDuel` permissionless pasado el deadline real. Con el valor on-chain en 0 la expiración está deshabilitada y el worker lo registra, pero la última red de seguridad no existe. Verificable con el ledger (`pnpm --filter contracts run ledger:check`).

## Decisiones tomadas durante la implementación

1. **Settle-only para duelos de azar**: `emergencyCancel` (que reembolsa) queda
   reservado a duelos de habilidad; para un duelo de azar el único reembolso posible es
   `expireDuel` permissionless, y solo pasado el deadline on-chain real
   (`duelExpirationBlocks`). Motivo: el timeout de emergencia (300 bloques) cae **dentro**
   de la ventana de reveal del announce (50 bloques), así que permitir emergencyCancel
   habría reembolsado duelos con settle en vuelo.
2. **La cadena es el estado**: la fase del fallback se deriva cada tick de
   `fallbackRevealAt(duelId)` + `getBlockNumber()`. Cero estado nuevo en Redis: un reinicio
   del worker reanuda sin migración ni TTL.
3. **Un settle confirmado es una RESOLUCIÓN, no una cancelación**: `executeFallback`
   confirmado → `selfHealResolvedDuel` → `duel:resolved` con `resolutionSource: 'fallback'`.
   Se eliminó el mapeo `fallback_resolved → timeout` que producía el mensaje falso de
   reembolso (raíz de H2).
4. **`already_handled` no muta estado en memoria**: si el duelo dejó de estar ACTIVE entre
   la lectura y el tx, el reaper devuelve "wait" y el siguiente tick reconcilia desde la
   cadena (RESOLVED → notifica el resultado real; CANCELLED/EXPIRED → limpia).
5. **Gate en CI con dos fuentes**: el job de PR del worker usa la snapshot commiteada
   (sin compilar); el job de contratos (schedule, con artefacto) verifica además que la
   snapshot esté fresca. Brecha residual: un cambio de contrato solo se detecta en el job
   programado (cada 4 días), no en PR — decisión de presupuesto de CI del director.

## Verificación ejecutada (raw output)

### T1 — `pnpm run check:abi-parity` (RED, artefacto compilado presente)

```
ABI parity gate — worker vaultAbi ⇄ CryptoDuelsVault
Source: contracts/artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json
Worker signatures: 38 · Contract signatures: 170
DRIFT: 2 worker ABI item(s) do not exist in the contract:
  - event:RandomnessFailed(bytes32,address)
  - function:resolveFallback(uint256)
EXIT=1
```

Segundo drift confirmado como benigno (entrada muerta): `RandomnessFailed` se declaraba en
`vaultAbi` pero el worker usa su propio fragmento del **coordinador VRF**
(`apps/worker/src/duels/vrf-fulfill-observability.ts:37`), no del vault. Eliminado en T2.

### T1 — `pnpm run test:abi-parity`

```
ℹ tests 30 · ℹ pass 29 · ℹ fail 1
✖ every worker vaultAbi item exists in the committed contract snapshot
  actual:   [ 'event:RandomnessFailed(bytes32,address)', 'function:resolveFallback(uint256)' ]
  expected: []
```

El fallo es el lock de regresión H1 (por diseño; verde tras T2).

### T2 — verificación independiente (`gentle-ai-verify`)

```
pnpm --filter worker run test:run   → 2873/2877 pass (1 skipped, 0 failures)
pnpm --filter worker run type-check → clean
pnpm run check:abi-parity           → OK: every worker ABI item exists in the contract (46 ⊂ 170)
pnpm run test:abi-parity            → 30/30 pass
```

Veredicto del verificador sobre las 5 afirmaciones: C1–C5 verificadas con `path:line`.
Sin bloqueantes. Observaciones menores: `handleExecute` ante revert reintenta en el
siguiente tick (idempotente, sin corrupción) y el timeout de receipt asume el envío
(seguro por idempotencia).

### T2 — suites enfocadas (tras las correcciones del orquestador)

```
8 test files passed · 109 tests passed
pnpm exec biome check (archivos tocados) → no fixes applied
node scripts/check-file-size.mjs <13 archivos> → EXIT=0
  duel-reaper.ts 355 LoC · duel-reaper-fallback.ts 394 LoC · duel-operator-fallback.ts 329 LoC
  operator/abi/vault.ts 385 LoC · creator.ts 379 LoC · abi.ts 23 LoC (re-export)
```

### T2 — correcciones del orquestador sobre el entregable del writer

1. **Violación de la regla de producto (crítica)**: el writer hacía caer los duelos de azar
   al `emergencyCancel` cuando el settle devolvía "wait" → reembolso con settle en vuelo.
   Corregido: `emergencyCancel` solo para skill duels; `wait` corta la iteración.
2. **`already_handled` mutaba el estado en memoria** (`duelState.cancelDuel`) desde una
   lectura de estado obsoleta → podía silenciar la notificación de un duelo ya resuelto.
   Corregido: "wait" y reconciliación en el siguiente tick.
3. **Lectura de `fallbackRevealAt` fallando en silencio** (catch vacío) → ahora log WARN
   explícito (fail-closed, visible).
4. **`duel-reaper.ts` en 433 LoC** tras las correcciones (gate F3-G7: 400) → extraída la
   orquestación a `settleInstantDuel` en el módulo de fallback (355 + 394 LoC).
5. **7 tests codificaban el reembolso de azar** (fixture `COIN_FLIP` en tests de emergency
   cancel) → reescritos con fixture skill (`CHESS`) sin debilitar ninguna aserción, más 4
   tests nuevos de regresión R.I1–R.I4 que fijan la regla settle-only.
6. **Archivo temporal espurio** (`regression-tests.tmp.txt`) eliminado.
