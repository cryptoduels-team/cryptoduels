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

- [x] T1 — check de paridad ABI (RED capturado)
- [ ] T2 — pipeline de fallback de dos pasos
- [ ] T3 — flujo de decisión del reaper + liveness
- [ ] T4 — estados de UI veraces + balance
- [ ] T5 — enlace `/docs` + link-check
- [ ] T6 — medición y corrección de CLS
- [ ] T7 — color USDC híbrido + documentación
- [ ] Verificación de cierre (comandos ejecutados, raw output)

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

Segundo drift confirmado como benigno (entrada muerta): `RandomnessFailed` se declara en
`vaultAbi` pero el worker usa su propio fragmento del **coordinador VRF**
(`apps/worker/src/duels/vrf-fulfill-observability.ts:37`), no del vault. Se elimina en T2.

### T1 — `pnpm run test:abi-parity`

```
ℹ tests 30
ℹ pass 29
ℹ fail 1

✖ every worker vaultAbi item exists in the committed contract snapshot
  actual:   [ 'event:RandomnessFailed(bytes32,address)', 'function:resolveFallback(uint256)' ]
  expected: []
```

El fallo es el lock de regresión H1 (por diseño, se pone en verde en T2).

### T1 — snapshot generado

```
abi-snapshot: wrote 170 signatures to contracts/abi/vault-abi.signatures.json
EXIT=0
```

### T1 — biome + file-size

```
Checked 2 files in 7ms. No fixes applied.
check-file-size: EXIT=0  (check-abi-parity.ts = 334 LoC ≤ 400)
```
