# Gate de Mainnet — Estado de los Condiciones

> **Clase: F (ficha técnica)** · Versión **2.0** · **Auditado 2026-10-26** · Owner: director de producto
>
> **Qué es este documento.** La foto de **dónde está el gate** antes de arriesgar dinero real, con
> la fecha de la auditoría.
>
> **Qué NO es.**
> - **No es la política de bloqueo.** Qué condiciones bloquean el lanzamiento, y en qué orden se
>   atacan, es una decisión: vive en [`PHASES.md`](PHASES.md) §«Fase 3 — Mainnet con límites».
> - **No es un plan de trabajo.** Qué se construye primero está en `PHASES.md`.
> - **No contiene requisitos legales.** Los puntos legales (C1-C5) son huecos conocidos, no
>   especificaciones.
>
> La clasificación (N / F / R / D) está definida en [`docs/README.md`](../README.md).

---

## Cómo se auditó

Cada item se comprobó contra el repositorio o contra la cadena **el 2026-10-26**. No se copiaron
estados de auditorías anteriores.

**Regla aplicada, y es la razón de este documento:** un item solo es `DONE` si **su evidencia existe
hoy**. Si el fichero citado no está, el item no está hecho. Un gate que se apoya en pruebas
inexistentes no gatea nada: da una falsa sensación de cobertura.

---

## Vocabulario

| Estado | Significado |
|---|---|
| **DONE** | Hecho, y **verificado hoy**. La evidencia existe y se comprobó |
| **PENDING** | Identificado y ejecutable. Falta trabajo |
| **BLOCKED** | No depende de nosotros: un bloqueo externo |
| **UNKNOWN** | Requiere auditoría dedicada o decisión del director. **No se asume nada** |
| **N/A** | Anulado por decisión, o descartado con motivo |

---

## Categoría A — Endurecimiento de contratos

| # | Condición | Estado | Evidencia verificada | Bloquea |
|---|---|---|---|---|
| A1 | Auditoría externa formal completada | **PENDING** | — | **Y** |
| A2 | `INV-Accounting` por property test | **DONE** | `contracts/test/invariants/accounting.test.ts` + `contracts/foundry/invariant/AccountingInvariant.t.sol` | Y |
| A3 | `INV-InDuel` por property test | **DONE** | `contracts/test/invariants/in-duel-consistency.test.ts` + `contracts/foundry/invariant/InDuelConsistency.t.sol` | Y |
| A4 | `INV-VRFIdempotency` por property test | **DONE** | `contracts/test/invariants/vrf-idempotency.test.ts` + `contracts/foundry/invariant/VRFIdempotency.t.sol` | Y |
| A5 | `INV-FeeExactness` por property test | **DONE** | `contracts/test/invariants/fee-exactness.test.ts` + `contracts/foundry/invariant/FeeExactness.t.sol` | Y |
| A6 | `INV-StructFieldsAlignment` (sentinel) | **DONE** | `contracts/test/helpers/duel-field.sentinel.test.ts` | Y |
| A7 | Property test del vault | **DONE** | `contracts/test/invariants/vault.property.test.ts` | N |
| A8 | Property test del resolver | **DONE** | `contracts/test/invariants/resolver.property.test.ts` | N |
| A9 | Property test de escrow multi-tier | **DONE** | `contracts/test/invariants/multi-tier-escrow.test.ts` | N |
| A10 | Mutation testing del vault ≥ 95 % | **PENDING** | **No hay evidencia.** Stryker solo está configurado en `apps/web` y `apps/worker`; **no existe configuración para `contracts`**. Los informes citados antes (`contracts/mutation-report-*.md`) están en `.gitignore` y no están en el repo | Y |
| A11 | Mutation testing del resolver ≥ 95 % | **PENDING** | **No hay evidencia.** Ídem A10 | Y |
| A12 | Slither sin hallazgos high/critical | **DONE** | Corre en local: 46 contratos, 100 detectores, `Verdict: pass — no HIGH`. **En CI: NO.** El job existe pero el PR que lo activa (#1533) sigue abierto, y su `if: schedule` lo limita al cron, donde estaba rojo | Y |
| A13 | Aderyn sin hallazgos high/critical | **BLOCKED** | `@cyfrin/aderyn` 0.6.8 (última publicada) aborta con `Fatal compiler bug! content not found` al ingerir los ASTs de este proyecto. **No corre en CI ni en el cron.** Hasta que exista una versión que funcione, Slither (A12) es el único analizador estático real | N |
| A14 | Deploy script probado contra fork de mainnet | **PENDING** | Funciona en Saigon; nunca probado contra mainnet | Y |
| A15 | Storage layout baseline canonicalizado | **DONE** | `contracts/storage-layouts/CryptoDuelsVault.baseline.json`, `GameResolver.baseline.json` | Y |
| A16 | Sentinel de storage layout en pre-push | **DONE** | `contracts/scripts/check-storage-on-dep-bump.mjs` | Y |
| A17 | Gas profile post-hardfork re-medido | **PENDING** | `vrfGasPriceOffset` es ajustable on-chain (30 gwei por defecto, `CryptoDuelsVault.sol:36`). El `callbackGasLimit` no está fijado en el contrato: lo envía quien llama | Y |
| A18 | Dependencias sin CVE high/critical | **DONE** | `pnpm audit --prod` limpio, verificado hoy. El gate de supply-chain corre `pnpm audit` en cada bump | Y |
| A19 | Cooldown de supply-chain respetado (> 7 días) | **DONE** | El gate exige **≥ 7 días**, no 72 h: `scripts/hooks/check-new-deps.mjs` | N |
| A20 | Creación de duelo permissionless en dos fases | **PENDING** | `disableOperatorDuelCreation()` existe (`CryptoDuelsVaultAdmin.sol:356`). **Intent + join verificados en Saigon** con dos cuentas reales y ajedrez. Falta: ERC-4337 y congelar la clasificación skill/azar en el duelo | Y |
| A22 | Skill duels liquidados por atestación del árbitro | **DONE** (2026-11-22, re-verificado on-chain 2026-12-05) | Worker completo (first-tap-locks + ATTESTOR attestor-path + fallback operador, `config/settlement.ts`) y cliente (`SettleReportPanel`) vivos desde PRs merged (#1747). Evidencia Saigon: `settleSkillDuel` tx 0x5d59a28b…8e16 (duelo 31) con `SkillDuelResolved` winner=0xaBBE…cf52, prize 1,8 USDC, fee 0,2 — atestación EIP-712 decodificada del ABI del worker | Y |
| A21 | El vault nunca retiene RON | **DONE** | `contracts/test/invariants/native-and-escrow.test.ts` + `vrf-refund-native-zero.test.ts` (usa el coordinador de testnet, que sí reembolsa). Verificado en cadena el 2026-10-20 | N |
| A23 | Rol `ATTESTOR_ROLE` separado del break-glass | **DONE** | `CryptoDuelsVaultSkill.sol` + `contracts/test/post-deploy/validate-separate-attestor-role.test.ts` | N |
| A24 | Split de la clave ATTESTOR verificado on-chain (post-deploy) | **DONE** (2026-11-21) | `cd contracts && node --import tsx scripts/diag-attestor-split.ts --operator 0x<operador-actual>` (fail-closed: sin `--operator` ni `OPERATOR_ADDRESS` hace exit 2) — condición de paso: **exit 0 sin `--allow-concentrated`** (ATTESTOR_ROLE no está en la clave del operator; ADR-0024). Ejecutado 2026-11-21: grant a `0x46e9…3C97` (tx `0x1fe6…e58b`, bloque 58010259) + revoke del operator (tx `0x9e53…5caf`, bloque 58010261); diag PASS | N |
| A25 | Vault source bajo el límite EIP-170 (24.576 bytes) — requisito para CUALQUIER upgrade futuro | **DONE** (2026-11-22) | `node -e "const a=require('./artifacts/contracts/CryptoDuelsVault.sol/CryptoDuelsVault.json');const b=(a.deployedBytecode.length-2)/2;console.log(b, b<=24576?'OK':'OVER')"` tras `npx hardhat compile --force` — condición de paso: **≤ 24576**. El hallazgo original (27.288 B "source no desplegable") era un ARTEFACTO STALE compilado con el pipeline legacy (sin viaIR); el compile de producción (viaIR, runs 200) mide 23.627 B. Rediseño permanente: `assertFreshProductionArtifact` (compile forzado + aserción EIP-170) en los 3 scripts de upgrade — el artefacto stale es imposible en el punto de firma. REBIND COMPLETADO 2026-11-22: impl 0x03ba…1d54 (tx 0xb35d…0af15, bloque 58012042), vault apunta a 0x68c8…5776, guard ZeroRefundAddress ACTIVO en producción; Railway VRF_ADDRESS + VRF_COORDINATOR_ADDRESS actualizadas, worker sano (vrf_oracle_starting, 0 mismatch) | N |

> **A10 y A11 han bajado de `DONE` a `PENDING`.** Declaraban 100 % de kill rate con informes
>mutation que **no están en el repositorio** (están en `.gitignore`, y además no hay Stryker
> configurado para contratos). No hay forma de verificar el porcentaje. Un item que dice «100 %» y
>whose evidencia no existe no es un item hecho.

---

## Categoría B — Preparación operativa

| # | Condición | Estado | Evidencia verificada | Bloquea |
|---|---|---|---|---|
| B1 | Gnosis Safe configurado como owner en Saigon | **PENDING** | El owner actual es un EOA | Y |
| B2 | Gnosis Safe como owner en mainnet | **PENDING** | Depende de B1 | Y |
| B3 | Threshold del multisig definido (M-de-N) | **UNKNOWN** | Decisión del director | Y |
| B4 | Lista de signers del multisig | **UNKNOWN** | Decisión del director | Y |
| B5 | Custodia de la clave del operator documentada | **UNKNOWN** | El worker tiene operator; la gestión de claves no está documentada | Y |
| B6 | Operator con RON solo para break-glass | **PENDING** | `emergencyCancel` existe (`CryptoDuelsVault.sol:160`). El saldo ya no cubre VRF: lo paga el jugador (ADR-0022) | Y |
| B7 | Alertas de balance del operator solo para break-glass | **PENDING** | Parcial (2026-11-16): `OperatorBalanceMonitor` ya emite `balance:tier_change`, `balance:critical`, `balance:emergency` con **`duelsServable`** (duelos que el saldo aún paga, coste medido 0,002226 RON), y el monitor `operator-balance-low` está especificado en `ops/axiom-alerts.json` filtrado por `duelsServable < 2000`, con su gate `pnpm check:alerts`. Falta crearlo en la consola de Axiom y separar el umbral de break-glass (6 tests nuevos). | N |
| B8 | ~~Fondear el contrato con RON para VRF~~ | **N/A** | Anulado por ADR-0022 y vigente con ADR-0036: el VRF lo paga el jugador que firma `createDuelFromQueue`; el vault no retiene RON | N |
| B9 | Alertas de refill sobre el saldo del contrato | **N/A** | Consecuencia de ADR-0022: el contrato no gasta RON, así que no hay saldo que rellenar | N |
| B10 | Monitoring activo (Vercel Analytics, Grafana o equivalente) | **UNKNOWN** | Los logs estructurados existen; el pipeline a producción no está verificado | Y |
| B11 | SLOs definidos | **PENDING** | — | Y |
| B12 | Runbook: operator caído | **DONE** | `docs/runbooks/operator-wallet-down.md` | Y |
| B13 | Runbook: VRF atascado | **DONE** | `docs/runbooks/vrf-callback-stuck.md` (premisa corregida a la escalera de dueño único de ADR-0033) + forense en `vrf-forensics.md` (con la vía para localizar el coordinador que usa el vault: es un immutable en el bytecode, no storage). Tras ADR-0034 la liveness la sostiene el keeper (`apps/worker/src/vrf/oracle-service.ts`): si el coordinador propio tiene `keyHash == 0` o el keeper no arranca, los duelos caen en la escalera | Y |
| B14 | Runbook: cancelación masiva | **DONE** | `docs/runbooks/mass-cancel.md` | Y |
| B15 | ~~Runbook de pausa de emergencia~~ | **N/A** | Retirado por decisión (2026-10-14). La capacidad de pausa está cubierta en `mass-cancel.md` y `SAFE-RUNBOOK.md` | N |
| B16 | Procedimiento de pausa probado en testnet con multisig | **PENDING** | Depende de B1 | Y |
| B17 | Worker desplegado en host de producción | **PENDING** | Existe en Railway (staging), no en producción | Y |
| B18 | Health-check del worker monitoreado externamente | **UNKNOWN** | — | Y |
| B19 | Frontend desplegado en Vercel producción | **PENDING** | Depende de DNS y dominios | Y |
| B20 | CI de tests en GitHub Actions activa | **DONE** | **19 workflows** en `.github/workflows/`, **15** con `pnpm install --frozen-lockfile`. La cifra anterior (21 y 16) estaba desfasada | N |
| B21 | Bundler ERC-4337 elegido y probado | **PENDING** | El endpoint público de Pimlico responde para chain 2020 con EntryPoint v0.6/v0.7/v0.8. Falta API key con SLA y una userOp real | Y |
| B22 | Plan B de transacción directa si el bundler cae | **PENDING** | ADR-0022 | Y |
| B23 | EIP-7702 como vía de conservación de address | **N/A** | Descartado: el nodo rechaza la codificación final de la especificación | N |

---

## Categoría C — Lo que ve el jugador

| # | Condición | Estado | Evidencia verificada | Bloquea |
|---|---|---|---|---|
| C1 | Términos de servicio publicados | **PENDING** | — | Y |
| C2 | Política de privacidad publicada | **PENDING** | SIWE da una dirección pseudónima, pero hay PII en logs e IP | Y |
| C3 | Aviso «no es un casino» visible en la UI | **PENDING** | Existe como convención y hay un test que lo comprueba en `apps/web/src/practice/`, pero **no aparece en la UI de juego real** | Y |
| C4 | Jurisdicción legal documentada | **PENDING** | — | Y |
| C5 | Geo-blocking si la jurisdicción lo exige | **UNKNOWN** | Depende de C4 | Y (condicional a C4) |
| C6 | TVL cap inicial implementado | **PENDING** | — | Y |
| C7 | Caps de tier iniciales conservadores | **UNKNOWN** | El mapping de tiers existe; los valores configurados no están verificados | Y |
| C8 | Canal de soporte para usuarios | **PENDING** | — | Y |
| C9 | La UI muestra entrada vs. premio | **UNKNOWN** | Por verificar | N |
| C10 | Página `/wallet` operativa | **DONE** | `apps/web/app/(app)/wallet/` con `deposit/` y `withdraw/` | N |
| C11 | UI del RON del jugador: saldo, coste de VRF, «te falta RON» | **PENDING** | ADR-0022 + ADR-0034. **Quién paga: el jugador, siempre.** **Medido el 2026-11-16** (`contracts/scripts/measure-vrf-cost.ts`, 4 cumplimientos reales en Saigon): el cumplimiento cuesta **0,002226 RON de mediana y 0,002740 de p95**, con `gasPrice` fijado en la petición y solo `gasUsed` variable (218k–270k). La cuota on-chain era **0,01**, no 0,05 — la cifra anterior de esta fila (0,081 RON, «el keeper pone 0,031») describía el gas del ciclo completo del duelo, no el del cumplimiento: **no existe subsidio**. El coordinador topa el pago al keeper en la cuota y **devuelve el sobrante al jugador en la misma transacción** (0,0304 RON devueltos en esos 4 duelos). Recomendado y pendiente de aplicar: **0,0041** (p95 × 1,5), que baja la reserva inicial de 0,01 a 0,0041 sin coste para el jugador. Procedimiento: `docs/runbooks/vrf-fee-calibration.md`. Falta la UI que muestre la reserva y el coste real | Y |
| C12 | Session key con permisos visibles y revocación en un clic | **PENDING** | ADR-0022 | Y |

---

## Categoría D — Recuperación

| # | Condición | Estado | Evidencia verificada | Bloquea |
|---|---|---|---|---|
| D1 | `cancelDuel()` probado end-to-end en Saigon con 2 wallets | **UNKNOWN** | Hay tests unitarios; falta la prueba manual | Y |
| D2 | `withdraw()` funciona con el worker caído | **DONE** | Invariante on-chain, documentada en `VAULT-CONSTITUTION.md` | Y |
| D3 | `emergencyCancel()` probado con multisig en testnet | **PENDING** | Los tests cubren la función; el flujo con multisig depende de B1 | Y |
| D4 | Procedimiento si el coordinador VRF está caído | **DONE** | Ya no es un procedimiento: es una propiedad estructural (ADR-0033). La escalera VRF → fallback blockhash → expiración tiene dueño único (el reaper), la expiración abre solo cuando la escalera no puede liquidar, y el worker se niega a arrancar si los tiempos se invierten. Forense: `docs/runbooks/vrf-forensics.md`; mitigación: `vrf-callback-stuck.md` | N |
| D5 | `pause()` no bloquea `withdraw()` ni `cancelDuel()` | **DONE** | Forzado on-chain, con test | Y |
| D6 | Rotación de la hot-key del operator, con procedimiento | **PENDING** | — | Y |
| D7 | Backup de eventos on-chain | **PENDING** | — | N |

---

## Categoría E — Después del lanzamiento

| # | Condición | Estado | Bloquea |
|---|---|---|---|
| E1 | E2E en mainnet con 2 wallets reales y cantidades mínimas | **PENDING** | N |
| E2 | Plan de soft launch documentado | **PENDING** | N |
| E3 | Bug bounty público anunciado | **PENDING** | N |
| E4 | Leaderboard desde eventos on-chain | **PENDING** | N |
| E5 | PWA mobile | **PENDING** | N |
| E6 | Plantilla de postmortem | **DONE** — `docs/runbooks/postmortem-template.md` | N |

---

## Recuento

**72 condiciones** (A: 24, B: 23, C: 12, D: 7, E: 6).

| Estado | Antes | **Ahora** | Cambio |
|---|---|---|---|
| DONE | 25 | **23** | −2: A10 y A11 (evidencia inexistente) |
| PENDING | 32 | **36** | +2: A10 y A11; +1: C3 (pasó de UNKNOWN, el aviso existe pero no en la UI de juego); −1: B9 (pasó a N/A); +1: A24 (nueva, 2026-11-21); +1: A25 (nueva, 2026-11-21, resuelta 2026-11-22) |
| UNKNOWN | 10 | **9** | −1: C3 |
| BLOCKED | 1 | **1** | A13 |
| N/A | 3 | **4** | +1: B9 |

**Bloquean el lanzamiento: 50** de 72 (C5 incluido: bloquea si la jurisdicción de C4 lo exige).

### Los tres caminos más largos

| # | Por qué |
|---|---|
| **A1** | Auditoría externa. Cuesta dinero y tiempo de terceros; nada depende de nosotros |
| **B1-B5** | Multisig y custodia del operator. Son **decisiones del director**: el agente no elige signers ni custodios |
| **C1, C2, C4** | Base legal. Costo externo |

---

## Lo que este gate NO cubre

Huecos conocidos, registrados para que no se confundan con «todo verde»:

| Hueco | Dónde se registra |
|---|---|
| **Rotación de secretos** — no hay procedimiento para la clave del operator, Redis ni las API keys | [`CODE-STATE.md`](CODE-STATE.md) §5 |
| **El alcance del lint es una lista blanca**: un directorio nuevo no se comprueba | `CODE-STATE.md` §4 |
| **7 gates de CI están rojos en silencio** (BDD, E2E, property-tests, hooks, bdd-mutation) y no están activos en PRs | `CODE-STATE.md` §6 |
| **El análisis estático no corre en CI**: A12 está verde solo en local, A13 está bloqueado | Este documento, A12/A13 |
| **Falta medir capacidad**: el techo real del sistema es un desconocido | [`CAPACITY.md`](CAPACITY.md) |
| **Intención de juego sin empates (ADR-0029) sin implementar** | `PHASES.md` §«Tareas de arquitectura pendientes» |

---

## Docs Relacionadas

- [PHASES.md](PHASES.md) — Clase N. **La política de bloqueo vive aquí** (Fase 3)
- [SECURITY.md](SECURITY.md) — Clase N. Invariantes y modelo de amenaza
- [SAFE-RUNBOOK.md](SAFE-RUNBOOK.md) — Clase R. Multisig, hardware wallet, upgrades
- [CODE-STATE.md](CODE-STATE.md) — Clase F. Estado medido del código y los servicios
- [docs/compliance.md](../compliance.md) — RGPD y CRA
- [docs/security/threat-model.md](../security/threat-model.md) — STRIDE

## Registro de cambios

| Versión | Fecha | Cambio |
|---|---|---|
| 1.0 | 2026-05-28 | Versión inicial. Auditoría empírica post-sesión maratón. |
| 2.0 | 2026-10-26 | **Reclasificado a clase F** y reauditado entero contra el repositorio. La política de bloqueo pasa a `PHASES.md`; aquí queda solo el estado, con la fecha. Cambios materiales: **A10 y A11 de `DONE` a `PENDING`** — declaraban 100 % de kill rate de mutation testing con informes que no están en el repo (están en `.gitignore` y no hay Stryker configurado para contratos); **A12 ya no es "DONE en CI"** — el PR que lo activa (#1533) sigue abierto; **A19 corregido**: el cooldown real es de 7 días, no 72 h; **B20 corregido**: 19 workflows y 15 con `--frozen-lockfile`, no 21 y 16; **B9 de `PENDING` a `N/A`** — con ADR-0022 el contrato no gasta RON, así que no hay nada que rellenar; **C3 precisado**: el aviso «no es un casino» existe en `practice/` pero no en la UI de juego. Añadida la sección «Lo que este gate NO cubre», que antes no existía: un gate que solo enseña lo que pasa puede leerse como cobertura total. |
| 2.1 | 2026-11-18 | B8 corregido tras ADR-0036: el VRF lo paga el jugador que firma `createDuelFromQueue` (antes citaba `joinDuel`, retirado). |
| 2.2 | 2026-11-21 | Añadida A24: gate post-deploy de split de la clave ATTESTOR (`contracts/scripts/diag-attestor-split.ts`, security-audit run-2). A: 23 → 24, total 71 → 72. |
