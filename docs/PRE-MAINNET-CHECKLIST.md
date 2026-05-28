# Pre-Mainnet Checklist

> **Propósito.** Condiciones de salida que deben estar `DONE` para que sea responsable lanzar a mainnet Ronin. Diferente de `docs/PHASES.md` (roadmap de implementación) — este documento es **gate**, no plan.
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
| A12 | Slither sin findings high / critical en CI | **UNKNOWN** | corrido en R0 de reviews; no en CI permanente | Y |
| A13 | Aderyn sin findings high / critical en CI | **UNKNOWN** | — | N |
| A14 | Mainnet deploy script probado contra fork de mainnet | **PENDING** | `contracts/deploy/002_deploy_vault.ts` funciona en Saigon, NO probado en fork mainnet | Y |
| A15 | Storage layout baseline canonicalizado y commiteado | DONE | PR #573 (`eeb0a9f`); `contracts/storage-layouts/*.baseline.json` | Y |
| A16 | Sentinel de storage layout en CI / pre-push | **UNKNOWN** | `pnpm storage:check` existe, integración en hook por verificar | Y |
| A17 | Gas profile post-L2 hardfork re-medido | **PENDING** | `vrfGasPriceOffset` tunable on-chain, default 30 gwei en `initialize`; pendiente `callbackGasLimit` (500 000) | Y |
| A18 | Dependencias sin CVE high / critical | DONE | `pnpm audit --audit-level=moderate` clean (verificado en cada ship) | Y |
| A19 | Supply-chain cooldown respetado en último bump (>72 h Tier 1) | DONE | PR #570 + #566 cumplieron cooldowns | N |

**Acción siguiente:** A1 (auditoría externa) es el blocker más caro. A12/A13/A14/A16/A17 son los siguientes en costo/valor.

---

## Categoría B — Operational readiness (BLOCKERS)

| # | Item | Status | Evidencia | Blocker |
|---|---|---|---|---|
| B1 | Gnosis Safe configurado como `owner` en Saigon | **PENDING** | `docs/PHASES.md` Fase 1 `[ ]` — owner actual es deployer EOA | Y |
| B2 | Gnosis Safe configurado como `owner` en mainnet (post-deploy) | **PENDING** | depende de B1 | Y |
| B3 | Threshold del multisig definido (M-of-N) | **UNKNOWN** | falta decisión documentada | Y |
| B4 | Lista de signers del multisig | **UNKNOWN** | falta decisión documentada | Y |
| B5 | Operator wallet (EOA) generada y custodia documentada | **UNKNOWN** | el worker tiene operator pero gestión de claves no doc | Y |
| B6 | Operator wallet con balance RON inicial (estimado pre-launch) | **PENDING** | `docs/PHASES.md` Fase 5 `[ ]` | Y |
| B7 | Auto-refill alerts sobre balance del operator | **PENDING** | mencionado en Fase 4 `[ ]` "operator wallet balance bajo (alertas)" | Y |
| B8 | Contrato fondeado con RON para VRF requests (mainnet) | **PENDING** | mencionado en Fase 5 `[ ]` | Y |
| B9 | Auto-refill alerts sobre balance RON del contrato | **PENDING** | — | Y |
| B10 | Monitoring activo (Datadog / Grafana / equivalente) | **UNKNOWN** | logs estructurados existen (NONCE-QUEUE, PROCESSOR constitutions); pipeline a producción por verificar | Y |
| B11 | SLOs definidos (latencia matchmaking, success rate de createDuel, etc.) | **PENDING** | — | Y |
| B12 | Runbook: operator down | **PENDING** | `docs/runbooks/` solo tiene `bot-consent-flip.md` | Y |
| B13 | Runbook: VRF stuck > N bloques | **PENDING** | `cancelDuel()` documentado en SECURITY.md como mitigación, sin runbook operativo | Y |
| B14 | Runbook: mass cancel / incidente sistémico | **PENDING** | — | Y |
| B15 | Runbook: emergency pause | **PENDING** | `pause()` existe, procedimiento sin doc | Y |
| B16 | Pause procedure probada en testnet con multisig | **PENDING** | depende de B1 | Y |
| B17 | Worker desplegado en host de producción (Railway / Fly / equivalente) | **PENDING** | `docs/PHASES.md` Fase 5 `[ ]` | Y |
| B18 | Health-check endpoint del worker monitoreado externamente | **UNKNOWN** | — | Y |
| B19 | Frontend desplegado en Vercel producción | **PENDING** | depende de DNS + dominios definitivos | Y |
| B20 | CI de tests en GitHub Actions activa | **DEFERRED** | `docs` engram `project_ci_postponed` — postponed por límites free tier; reactivar pre-mainnet es BLOCKER | Y |

**Acción siguiente:** B20 (re-activar CI) es el menor costo y desbloquea verificación continua de los demás. B1-B5 (multisig + operator custody) son decisiones que el director debe tomar — el agente no decide signers.

---

## Categoría C — User-facing (HIGH, no todos blockers)

| # | Item | Status | Evidencia | Blocker |
|---|---|---|---|---|
| C1 | Términos de servicio publicados | **PENDING** | — | Y |
| C2 | Privacy policy publicada (datos personales tratados) | **PENDING** | SIWE = address pseudónimo; aún así PII por logs / IP | Y |
| C3 | Disclaimer "no es casino" visible en UI | **UNKNOWN** | convención CLAUDE.md aplicada al código, presencia en UI por verificar | Y |
| C4 | Jurisdicción legal de operación documentada | **PENDING** | — | Y |
| C5 | Geo-blocking si jurisdicción lo requiere | **UNKNOWN** | depende de C4 | Y / N según C4 |
| C6 | TVL cap inicial implementado on-chain o en operator | **PENDING** | mencionado en Fase 5 `[ ]` "10 000 USDC soft launch" | Y |
| C7 | Tier caps iniciales conservadores | **UNKNOWN** | `tiers` mapping existe, valores configurados por verificar | Y |
| C8 | Soporte / canal de contacto para usuarios | **PENDING** | — | Y |
| C9 | UI muestra explícitamente la entrada vs el premio (fee transparente) | **UNKNOWN** | engram menciona "fee a 3 wallets" cubierto; visibilidad en UI por verificar | N |
| C10 | Página `/wallet` operativa (deposit / withdraw / balance) | DONE | engram #466 (USDC balance unified) + sesiones recientes | N (ya hecho) |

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
| E6 | Plantilla de incident postmortem en `docs/runbooks/` | **PENDING** | — | N |

---

## Resumen ejecutivo

**Items totales:** 62 (A: 19, B: 20, C: 10, D: 7, E: 6).

| Status | Conteo | Notas |
|---|---|---|
| DONE | 13 | Todos los invariantes property-tested + mutation testing 100 % + storage layout canonical |
| PENDING | 28 | Trabajo identificado, ejecutable |
| UNKNOWN | 14 | Requieren auditoría dedicada o decisión del director |
| BLOCKED | 0 | Nada bloqueado por dependencia técnica externa hoy |
| DEFERRED | 1 | B20 (CI reactivación) — postponed con engram tracking |

**Blockers para mainnet:** 40 items marcados `Y`. **No blockers:** 22 items marcados `N`.

**Prioridad sugerida** (de mayor valor / menor costo a mayor costo):

1. **B20** — Reactivar CI. Sin coste de dinero, gran cobertura de defensa.
2. **A12 + A13** — Slither / Aderyn en CI. Cobertura estática continua.
3. **A14 + A17** — Mainnet fork test + gas profile recalibrado. Confianza pre-deploy.
4. **B12-B15** — Runbooks operativos. Bajo costo, alto valor en incidente.
5. **A16** — Sentinel storage layout en hook / CI. Aprovecha el fix de PR #573.
6. **C1 + C2 + C4** — Legal foundation. Costo legal externo.
7. **B1-B5** — Decisiones del director sobre multisig y operator custody.
8. **A1** — Auditoría externa. Costo más alto, esencial.

## Items fuera de scope de este documento

- Refresh de `docs/PHASES.md` (roadmap de implementación, ortogonal al gate de mainnet).
- Calendario o fecha objetivo de launch (decisión del director).
- Decisiones de arquitectura nuevas.

## Versionado

- `2026-05-28` — Versión inicial. Auditoría empírica post-sesión maratón (#571-#574 mergeados).
