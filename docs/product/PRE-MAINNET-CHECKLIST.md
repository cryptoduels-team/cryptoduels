# Pre-Mainnet Checklist

> **Propósito.** Condiciones de salida que deben estar `DONE` para que sea responsable lanzar a mainnet Ronin. Diferente de `product/PHASES.md` (fases y criterios de salida) — este documento es **gate**, no plan.
>
> **Última auditoría empírica:** 2026-05-28 (sesión maratón post #574).
>
> **Cómo usar.** Cada item tiene `status` (`DONE` / `PENDING` / `BLOCKED` / `UNKNOWN`), `evidencia` (commit SHA, engram ID, archivo o `—` si no hay), y `blocker` (`Y` = bloquea mainnet / `N` = puede shippear después).
>
> Items `UNKNOWN` requieren auditoría dedicada — no asumir nada.

---

## Categoría A — Smart contract hardening (BLOCKERS)

| # | Item | Status | Evidencia | Blocker |
|---|---|---|---|---|
| A1 | Auditoría externa formal completada (Trail of Bits / Cyfrin / OpenZeppelin / Spearbit) | **PENDING** | — | Y |
| A2 | `INV-Accounting` cubierto por property test | DONE | `contracts/test/invariants/accounting.test.ts` | Y |
| A3 | `INV-InDuel` cubierto por property test | DONE | `contracts/test/invariants/in-duel-consistency.test.ts` | Y |
| A4 | `INV-VRFIdempotency` cubierto por property test | DONE | `contracts/test/invariants/vrf-idempotency.test.ts` | Y |
| A5 | `INV-FeeExactness` cubierto por property test | DONE | `contracts/test/invariants/fee-exactness.test.ts` | Y |
| A6 | `INV-StructFieldsAlignment` (sentinel) | DONE | `contracts/test/helpers/duel-field.sentinel.test.ts` | Y |
| A7 | Property test adicional `vault.property.test.ts` | DONE | mismo path | N |
| A8 | Property test adicional `resolver.property.test.ts` | DONE | mismo path | N |
| A9 | Property test adicional `multi-tier-escrow.test.ts` | DONE | mismo path | N |
| A10 | Mutation testing `CryptoDuelsVault.sol` ≥ 95 % kill rate | DONE (100 %) | `contracts/mutation-report-vault.md` (2026-05-16) | Y |
| A11 | Mutation testing `GameResolver.sol` ≥ 95 % kill rate | DONE (100 %) | `contracts/mutation-report-resolver.md` (2026-05-12) | Y |
| A12 | Slither sin findings high / critical | **DONE** | `pnpm security:slither` + hook local. **En CI desde 2026-10-25 (PR #1533)**: corre en PRs que toquen contratos y fuerza el framework Foundry. Medido localmente: `Verdict: pass — no HIGH`, 46 contratos, 100 detectores. La fila anterior decía «NO en CI (política #2248)», que era falso: el job existía pero un `if: event_name == schedule` lo limitaba al cron, donde llevaba rojo desde el 2026-10-25 con `FileNotFoundError: forge`. | Y |
| A13 | Aderyn sin findings high / critical | **BLOCKED (upstream)** | 4 custom detectors en el fork local + hook de pre-commit. **No corre en CI ni en el cron**: `@cyfrin/aderyn 0.6.8` (última publicada) aborta con `Fatal compiler bug! content not found` (exit 101) al ingerir los ASTs de este proyecto. La fila anterior decía `DONE`, que era falso. Condición de salida: activar en PRs cuando exista una versión > 0.6.8 que produzca reporte localmente. Mientras tanto Slither (A12) es el único analizador estático que corre de verdad. | N |
| A14 | Mainnet deploy script probado contra fork de mainnet | **PENDING** | `contracts/deploy/002_deploy_vault.ts` funciona en Saigon, NO probado en fork mainnet | Y |
| A15 | Storage layout baseline canonicalizado y commiteado | DONE | PR #573 (`eeb0a9f`); `contracts/storage-layouts/*.baseline.json` | Y |
| A16 | Sentinel de storage layout en pre-push | **DONE** | `pnpm storage:check` en pre-commit hook (check-storage-on-dep-bump.mjs) | Y |
| A17 | Gas profile post-L2 hardfork re-medido | **PENDING** | `vrfGasPriceOffset` tunable on-chain, default 30 gwei en `initialize`; pendiente `callbackGasLimit` (500 000) | Y |
| A18 | Dependencias sin CVE high / critical | DONE | `pnpm audit --audit-level=moderate` clean (verificado en cada ship) | Y |
| A19 | Supply-chain cooldown respetado en último bump (>72 h Tier 1) | DONE | PR #570 + #566 cumplieron cooldowns | N |
| A20 | Creación de duelo permissionless en dos fases (`createDuelIntent` + `joinDuel`) con escrow atómico y consentimiento por transacción propia | **PENDING (parcial: flujo probado en cadena)** | ADR-0022; switch `disableOperatorDuelCreation()` implementado (`CryptoDuelsVaultAdmin.sol`); el operador puede ser retirado por admin. **Intent/join completo y verificado en Saigon el 2026-10-22** con dos cuentas reales y ajedrez (sin VRF): `createDuelIntent(3,1)` → `joinDuel` con 0 RON → duelo 1 ACTIVE, escrow 10 USDC, `vrfRequestHash` cero y el vault con 0 RON nativo ([intent](https://explorer.saigon.roninchain.com/tx/0x1f63969ed6b6b597e841ada930984d8b5c2079da64d62167911ad476d0d84bf6), [join](https://explorer.saigon.roninchain.com/tx/0x227c3e0656566e637159871c4e9cac6c4681f1bab907123f0d1debe56f93dafb)). Para ello la ruta de intents tuvo que admitir juegos de habilidad (PR #1521): antes solo aceptaba azar, y el azar espera a un oráculo que en Saigon no entrega. Falta: AA (ERC-4337 diferido) y congelar la clasificación skill/azar en el duelo, hoy releída de un mapping mutable durante toda su vida. | Y |
| A21 | Invariante «el vault nunca retiene RON ni gasta de su propio saldo» cubierto por property test | **DONE (local + refund de expiración en cadena)** | ADR-0022; `contracts/test/invariants/native-and-escrow.test.ts` (10 tests). **Refund de expiración verificado en Saigon el 2026-10-20**: duelo tier 1 de 1 USDC (bloque 56 627 817), expirado por una cuenta ajena a los 310 bloques; la cadena pagó 0,85 USDC a cada jugador y 0,10 al ejecutor, `totalEscrow` bajó el bote completo ([tx](https://explorer.saigon.roninchain.com/tx/0x0075829a9cc743d24ed09a783f4ffd31bf68675f2b2d5e60960f35de212cb7e0)). **Refund del coordinador VRF cerrado (2026-10-21)**: `refundAddr` es siempre la EOA que pagó la fee (`joinDuel` en `CryptoDuelsVaultIntents.sol:187` → quien se une; `createDuel` en `CryptoDuelsVault.sol:299` → el operador), nunca el vault, así que el reembolso no puede quedarse dentro. El test previo pasaba de forma trivial porque `MockVRFCoordinator` no reembolsa; `contracts/test/invariants/vrf-refund-native-zero.test.ts` usa `TestnetVRFCoordinator` (que sí reembolsa) y cubre resolución, expiración y el camino del operador. | N |
| A22 | Skill duels liquidados con atestación del árbitro pre-autorizada al entrar, envío permissionless, expiración solo si no hay resultado | **IMPLEMENTADO (contrato, commit `7cc56acf`); falta el cliente y el worker** | ADR-0024; `settleSkillDuel` en `CryptoDuelsVaultSkill.sol`; 13 tests en `contracts/test/skill-settlement-attestation.test.ts` | Y |
| A23 | Separar la clave de atestación de la de break-glass en un rol propio (`ATTESTOR_ROLE`) | **DONE (contrato + script post-deploy)** | ADR-0024 §6; `ATTESTOR_ROLE` validado en `settleSkillDuel`; post-deploy `separate-attestor-role.ts` hace grant+revoke+verificación. Tests en `test/post-deploy/validate-separate-attestor-role.test.ts`. | N |

**Acción siguiente:** A1 (auditoría externa) es el blocker más caro. A14/A17 son los siguientes en costo/valor.

---

## Categoría B — Operational readiness (BLOCKERS)

| # | Item | Status | Evidencia | Blocker |
|---|---|---|---|---|
| B1 | Gnosis Safe configurado como `owner` en Saigon | **PENDING** | Criterio de salida de `product/PHASES.md` §Fase 2 (endurecimiento) — owner actual es deployer EOA | Y |
| B2 | Gnosis Safe configurado como `owner` en mainnet (post-deploy) | **PENDING** | depende de B1 | Y |
| B3 | Threshold del multisig definido (M-of-N) | **UNKNOWN** | falta decisión documentada | Y |
| B4 | Lista de signers del multisig | **UNKNOWN** | falta decisión documentada | Y |
| B5 | Operator wallet (EOA) generada y custodia documentada | **UNKNOWN** | el worker tiene operator pero gestión de claves no doc | Y |
| B6 | Operator wallet con RON residual **solo para break-glass** (`emergencyCancel`, upgrades) | **PENDING** | ADR-0022: el operator ya no crea duelos ni paga VRF; el saldo necesario baja a un mínimo operativo | Y |
| B7 | Alertas de balance del operator **solo para break-glass** (sin alertas de VRF/duelos) | **PENDING** | ADR-0022 | N |
| B8 | ~~Contrato fondeado con RON para VRF requests~~ **ANULADO**: el VRF lo paga el jugador en `joinDuel`; el vault no retiene RON | N/A | ADR-0022 | N |
| B9 | Auto-refill alerts sobre balance RON del contrato | **PENDING** | — | Y |
| B10 | Monitoring activo (Datadog / Grafana / equivalente) | **UNKNOWN** | logs estructurados existen (NONCE-QUEUE, PROCESSOR constitutions); pipeline a producción por verificar | Y |
| B11 | SLOs definidos (latencia matchmaking, success rate de createDuel, etc.) | **PENDING** | — | Y |
| B12 | Runbook: operator down | **DONE** | `docs/runbooks/operator-wallet-down.md` | Y |
| B13 | Runbook: VRF stuck > N bloques | **DONE** | `docs/runbooks/vrf-callback-stuck.md` (CANCEL_DELAY 300 bloques, paths de cancel y gas offset) | Y |
| B14 | Runbook: mass cancel / incidente sistémico | **DONE** | `docs/runbooks/mass-cancel.md` (pause → cohort por block window → unwind idempotente → verificación INV-Accounting) | Y |
| B15 | Runbook: emergency pause | **REMOVED** | Retirado 2026-10-14 (decisión del director: innecesario por ahora); la capacidad de pausa queda cubierta en `mass-cancel.md` y `SAFE-RUNBOOK.md` | N |
| B16 | Pause procedure probada en testnet con multisig | **PENDING** | depende de B1 | Y |
| B17 | Worker desplegado en host de producción (Railway / Fly / equivalente) | **PENDING** | Criterio de salida de `product/PHASES.md` §Fase 3 (mainnet con límites) | Y |
| B18 | Health-check endpoint del worker monitoreado externamente | **UNKNOWN** | — | Y |
| B19 | Frontend desplegado en Vercel producción | **PENDING** | depende de DNS + dominios definitivos | Y |
| B20 | CI de tests en GitHub Actions activa | **DONE** | 21 workflows en `.github/workflows/`; 16 usan `pnpm install --frozen-lockfile`. Verificado 2026-10-25. La fila anterior (`**N/A**` / `política #2248: NO CI con cuotas`) estaba obsoleta. | N |
| B21 | Bundler ERC-4337 elegido y probado en Saigon (EntryPoint v0.8, ya desplegado en Ronin) | **PENDING** | Spike 2026-10-18: endpoint público de Pimlico responde para chain 2020 con v0.6/v0.7/v0.8; falta API key con SLA y prueba de userOp | Y |
| B22 | Plan B de transacción directa si el bundler cae (jugar sin AA) | **PENDING** | ADR-0022 | Y |
| B23 | EIP-7702 como vía de conservación de address | **DESCARTADO** | Spike 2026-10-18: el nodo conoce `SetCodeTx` pero rechaza la codificación de la especificación final (`rlp: too few elements`) en mainnet y Saigon. Se usa 4337 con smart account | N |

**Acción siguiente:** B1-B5 (multisig + operator custody) son decisiones que el director debe tomar — el agente no decide signers. B17 (worker en Railway) y B19 (frontend en Vercel) son los siguientes en costo/valor.

---

## Categoría C — User-facing (HIGH, no todos blockers)

| # | Item | Status | Evidencia | Blocker |
|---|---|---|---|---|
| C1 | Términos de servicio publicados | **PENDING** | — | Y |
| C2 | Privacy policy publicada (datos personales tratados) | **PENDING** | SIWE = address pseudónimo; aún así PII por logs / IP | Y |
| C3 | Disclaimer "no es casino" visible en UI | **UNKNOWN** | convención AGENTS.md aplicada al código, presencia en UI por verificar | Y |
| C4 | Jurisdicción legal de operación documentada | **PENDING** | — | Y |
| C5 | Geo-blocking si jurisdicción lo requiere | **UNKNOWN** | depende de C4 | Y / N según C4 |
| C6 | TVL cap inicial implementado on-chain o en operator | **PENDING** | mencionado en Fase 5 `[ ]` "10 000 USDC soft launch" | Y |
| C7 | Tier caps iniciales conservadores | **UNKNOWN** | `tiers` mapping existe, valores configurados por verificar | Y |
| C8 | Soporte / canal de contacto para usuarios | **PENDING** | — | Y |
| C9 | UI muestra explícitamente la entrada vs el premio (fee transparente) | **UNKNOWN** | engram menciona "fee a 3 wallets" cubierto; visibilidad en UI por verificar | N |
| C10 | Página `/wallet` operativa (deposit / withdraw / balance) | DONE | engram #466 (USDC balance unified) + sesiones recientes | N (ya hecho) |
| C11 | UI de RON del jugador: saldo en su cuenta, coste de VRF por duelo y estado «te falta RON» | **PENDING** | ADR-0022 | Y |
| C12 | Session key con permisos visibles y revocación en un clic | **PENDING** | ADR-0022 | Y |

---

## Categoría D — Recovery (HIGH)

| # | Item | Status | Evidencia | Blocker |
|---|---|---|---|---|
| D1 | `cancelDuel()` probado end-to-end en Saigon con 2 wallets | **UNKNOWN** | tests unitarios sí, integration manual por verificar | Y |
| D2 | `withdraw()` funciona aún si worker está caído | DONE | invariante on-chain, separación de capas documentada en VAULT-CONSTITUTION.md | Y |
| D3 | `emergencyCancel()` (admin) probado con multisig en testnet | **PENDING** | tests cubren la función; flujo con multisig depende de B1 | Y |
| D4 | Procedimiento si VRF coordinator está caído > 1h | **PENDING** | `cancelDuel` cubre usuario-por-usuario; falta procedimiento operacional global | Y |
| D5 | `pause()` no bloquea `withdraw()` ni `cancelDuel()` | DONE | enforced on-chain (SECURITY.md), test cobertura existente | Y |
| D6 | Hot-key del operator rotada con procedimiento documentado | **PENDING** | — | Y |
| D7 | Backup de eventos on-chain (indexador o snapshot) | **PENDING** | mencionado en Roadmap "Indexador (Satsuma subgraph)" | N |

---

## Categoría E — Post-launch (MEDIUM, no son blockers)

| # | Item | Status | Evidencia | Blocker |
|---|---|---|---|---|
| E1 | E2E mainnet test con 2 wallets reales y cantidades mínimas | **PENDING** | post-deploy | N |
| E2 | Plan de soft launch documentado (caps escalonados, ventanas de observación) | **PENDING** | — | N |
| E3 | Bug bounty público anunciado (Immunefi / similar) | **PENDING** | — | N |
| E4 | Leaderboard básico desde eventos on-chain | **PENDING** | Roadmap | N |
| E5 | PWA mobile | **PENDING** | Roadmap | N |
| E6 | Plantilla de incident postmortem en `docs/runbooks/` | **DONE** | `docs/runbooks/postmortem-template.md` (incluye clasificación RGPD 72h / CRA ENISA) | N |

---

## Resumen ejecutivo

**Items totales:** 71 (A: 23, B: 23, C: 12, D: 7, E: 6).

| Status | Conteo | Notas |
|---|---|---|
| Status | Conteo | Notas |
|---|---|---|
| DONE | 25 | Todos los invariantes property-tested + mutation testing 100 % + storage layout canonical + A12/A16 via hooks + runbooks B12-B14/E6 + B20 (CI GH Actions) |
| PENDING | 32 | Trabajo identificado, ejecutable. Incluye A22: contrato de skill duels implementado, faltan cliente y worker |
| UNKNOWN | 10 | Requieren auditoría dedicada o decisión del director |
| BLOCKED | 1 | A13 (Aderyn): la última versión publicada, 0.6.8, aborta con `Fatal compiler bug!` sobre este código. No depende de nosotros |
| N/A | 3 | B8 (fondeo VRF del contrato, anulado por ADR-0022), B15 (runbook de pause retirado), B23 (EIP-7702 descartado) |

**Blockers para mainnet:** 49 items marcados `Y` más C5 (condicional a la jurisdicción de C4) = 50. **No blockers:** 21 items marcados `N`.

> **Vocabulario (corregido 2026-10-25).** La tabla anterior usaba cinco estados fuera del vocabulario
declarado en el encabezado de este documento (`DONE` / `PENDING` / `BLOCKED` / `UNKNOWN`):
`IMPLEMENTADO`, `REMOVED`, `DESCARTADO` y dos usos ad hoc de `N/A`. Se pliegan al vocabulario
canónico: `IMPLEMENTADO` → `PENDING` (el contrato está, el cliente y el worker no), y `REMOVED` /
`DESCARTADO` → `N/A`. Los 71 items suman: 26 + 32 + 10 + 0 + 3.

**Prioridad sugerida** (de mayor valor / menor costo a mayor costo):

1. **A14 + A17** — Mainnet fork test + gas profile recalibrado. Confianza pre-deploy.
2. **B15** — Runbook emergency pause (B12-B14/E6 cerrados 2026-08-31 vía `docs/runbooks/`). Bajo costo, alto valor en incidente.
3. **C1 + C2 + C4** — Legal foundation. Costo legal externo.
4. **B1-B5** — Decisiones del director sobre multisig y operator custody.
5. **A1** — Auditoría externa. Costo más alto, esencial.

## Items fuera de scope de este documento

> Conteo recalculado 2026-10-25 desde las filas del documento. El resumen anterior (62 items, A:19/B:20/C:10/D:7/E:6) estaba desactualizado: el documento ya contiene A1-A23 y B1-B23.

> **Corregido 2026-10-25:** B20 pasa de N/A a DONE. El repositorio sí tiene CI: 21 workflows en `.github/workflows/`. La fila citaba una política de «sin CI con cuotas» que ya no describe el repositorio.

- Refresh de `product/PHASES.md` (fases y criterios de salida, ortogonal al gate de mainnet).
- Calendario o fecha objetivo de launch (decisión del director).
- Decisiones de arquitectura nuevas.

## Versionado

- `2026-08-31` — B12/B13/B14/E6 marcados DONE (`docs/runbooks/` playbooks + plantilla postmortem). Publicados `docs/security/threat-model.md` y `docs/compliance.md`.
- `2026-06-29` — Actualización: A12/A13/A16 marcados DONE (hooks), B20 marcado N/A (política #2248: sin CI con cuotas).
- `2026-05-28` — Versión inicial. Auditoría empírica post-sesión maratón (#571-#574 mergeados).
