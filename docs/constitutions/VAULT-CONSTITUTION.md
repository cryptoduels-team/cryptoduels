# Vault — Constitución del dominio

> **Status**: Active · **Versión**: 1.1 · **Última actualización**: 2026-05-04
> **Currency**: partially verified 2026-11-18 (§2 escrow actualizado a ADR-0036: enterQueue/createDuelFromQueue; intents superseded). ✅ CryptoDuelsVault.sol exists with AccessControl, UUPS, VRF, emergencyCancel, createDuel, withdraw, pause. ✅ Intent surface verified: `createDuelIntent`/`joinDuel`/`cancelDuelIntent`/`expireDuelIntent` in CryptoDuelsVaultIntents.sol, with events `DuelIntentCreated` (VaultAdmin.sol), `DuelIntentConsumed` (VaultIntents.sol) and `SkillGameTypeUpdated` (VaultAdmin.sol). ✅ Skill classification setter verified (VaultAdmin.sol). ✅ Expiration and fallback verified: `expireDuel()` (permissionless) sets `DuelStatus.EXPIRED` and emits `DuelExpired`, and the announce/execute fallback pair exists in the reaper path. Storage-layout baselines exist. ❌ Not verified: all INV-X test file paths and traceability; the historical 100% mutation score was not re-run. · **Owner**: cryptoduels-team
> **Naturaleza**: invariantes permanentes del contrato custodio de fondos.
> **NO es** documentación del código (eso vive en `CryptoDuelsVault.sol` y `docs/SECURITY.md`).
> **SÍ es** la base que cualquier upgrade o nuevo flujo del vault debe respetar y por la cual se le valida.
>
> **Dónde empezar a leer si llegas nuevo**: §0 (qué es) → §13 (vocabulario) → §1 (las 8 reglas) → §9 (cómo se verifican).
> **Trabajo enmarcado** en `TDD-ROADMAP.md` (raíz del repo): este doc cierra **P1.1.a** (anchor), **P1.1.b** (property tests + formalización `INV-*`) y **P1.1.c parcial** (storage layout gate). Mutation testing del `.sol` queda diferido conscientemente — ver §12.

## 0. Identidad

El vault es el **único custodio** de los USDC del sistema. Recibe depósitos, escrowea fondos durante los duelos, paga al ganador y devuelve el escrow al cancelarse. Todo lo demás (matchmaking, juegos, UI) es periferia que sólo puede pedirle al vault que mueva fondos según reglas explícitas, nunca por su cuenta.

**NO decide quién gana** — eso lo hace VRF (juegos de azar) o el motor de skill (juegos de habilidad).
**NO empareja** — eso lo hace el matchmaking.
**SÍ es la autoridad final**: si Redis y blockchain difieren, gana blockchain. Lo que dice el vault es lo que pasó.

> *"Custodio único" es la clave. El día que un USDC pueda salir del vault sin que el contrato lo apruebe, el proyecto miente.*

## 1. Las 8 propiedades no negociables

| # | Propiedad | Significado | Si falla |
|---|---|---|---|
| 1 | **Custodia íntegra** | USDC entra SOLO por `deposit`; sale SOLO por `withdraw`/resolución/cancelación. Ningún otro path mueve fondos | Robo silencioso |
| 2 | **Atomicidad contable** (`INV-Accounting`) | `sum(balances) + sum(escrows) + sum(accumulatedFees) == USDC.balanceOf(vault)` después de TODA operación | Doble-spending invisible |
| 3 | **Unicidad on-chain del estado de duelo** (`INV-InDuel`) | `inDuel[player] == true` ⇔ existe exactamente UN duelo `ACTIVE` con ese jugador | Doble compromiso de fondos |
| 4 | **VRF idempotente** (`INV-VRFIdempotency`) | Callbacks duplicados o tardíos no pueden modificar estado. Verificación por `duel.status == ACTIVE` antes de cualquier write | Doble resolución, fondos duplicados o perdidos |
| 5 | **Fee determinista** (`INV-FeeExactness`) | `fee = (2 × entry × feeBps) / 10000` con división entera Solidity (floor). El remainder por redondeo lo absorbe el `prize` del ganador (`prize = pot - fee`); `INV-Accounting` se mantiene sin fugas. Sin orden-dependencia | Fee drift no contabilizado, divergencia con la suma total |
| 6 | **Salidas siempre disponibles** | `withdraw()`, `cancelDuel()` y `emergencyCancel()` NUNCA pasan por `whenNotPaused`. El usuario siempre puede recuperar fondos | Custodio centralizado disfrazado |
| 7 | **Storage layout estable** (`INV-StorageLayoutStability`) | Los upgrades preservan layout (gap discipline, no inserts antes de variables existentes). Gate ejecutable: `pnpm --filter contracts storage:check` — falla si hay diff UNSAFE vs `contracts/storage-layouts/*.baseline.json`. Sentinel test E2E (`storage-layout.sentinel.test.ts`) corre con cada `pnpm test` | Corrupción de balances/duelos al deployar |
| 8 | **Autoridades verificables** | `DEFAULT_ADMIN_ROLE` en Gnosis Safe (multisig); `OPERATOR_ROLE` en hot wallet con rate limits; VRF coordinator hardcoded por chainId | Compromiso de una clave = pérdida total |

## 2. Flujo conceptual en 5 fases

```
[1] DEPOSIT          jugador aprueba USDC y llama `deposit(amount)`;
                     el vault lee `balanceOf(this)` antes y después;
                     credita `actualReceived = after - before` (USDC fee-on-transfer safe);
                     emite `Deposited`

[2] ESCROW           v3.1 (ADR-0036): el jugador bloquea su stake al firmar
                     `enterQueue` (el escrow nace en la cola, no en el duelo);
                     cualquiera de los dos firma `createDuelFromQueue`, que
                     consume ambas marcas atómicamente, marca
                     `inDuel[A] = inDuel[B] = true`, pide VRF con el `msg.value`
                     del firmante si el juego es de azar y emite `DuelCreated`.
                     *(Superseded: `createDuelIntent`/`joinDuel` de ADR-0022/0026;
                     antes de eso, el operator firmaba `createDuel`. Ver ADR-0036.)*

[3] RESOLVE          azar: VRF coordinator invoca `_fulfillRandomSeed`;
                     skill: operator invoca `resolveSkillDuel(id, winner, replayHash)`;
                     en ambos casos, gate `require(duel.status == ACTIVE)`;
                     calcula `fee` con división entera (floor; el remainder lo absorbe el `prize`),
                     paga `prize` al ganador (o split en draw),
                     acumula `fee` en `accumulatedFees[receiver]`,
                     libera `inDuel[A] = inDuel[B] = false`;
                     emite `DuelResolved` / `SkillDuelResolved` / `SkillDuelDraw`

[4] CLAIM/CANCEL     jugador retira saldo via `withdraw(amount)` (siempre disponible);
                     o jugador cancela duelo tras `CANCEL_DELAY` (siempre disponible);
                     o operator llama `emergencyCancel(id)` tras `EMERGENCY_TIMEOUT`;
                     fees se mueven a sus wallets vía `claimFees(receiver)` (pull pattern)

[5] UPGRADE          `DEFAULT_ADMIN_ROLE` (Safe) llama `upgradeToAndCall(newImpl, data)`;
                     storage layout validado pre-deploy con `pnpm --filter contracts storage:check`
                     (custom Hardhat 3 nativo + baseline JSON committed; falla en diffs UNSAFE);
                     se recomienda `activeDuelCount == 0` (no enforced)
```

**La frontera entre [3] y [4] es el momento crítico.** Hasta que `DuelResolved` emite, el escrow vive en el contrato. Después, los fondos son de los jugadores y/o de las wallets de fee.

### Diagrama de capas

```mermaid
flowchart LR
    Player[Jugador] -->|approve + deposit| Vault[CryptoDuelsVault]
    Operator[Operator wallet] -->|createDuel| Vault
    Vault -->|requestRandom| VRF[Ronin VRF Coordinator]
    VRF -->|_fulfillRandomSeed| Vault
    SkillResolver[Worker resolveSkillDuel] -->|resolveSkillDuel| Vault
    Vault -->|emit DuelResolved| Listener[Worker listener.ts]
    Vault -->|withdraw| Player
    Player -->|cancelDuel| Vault
    Operator -->|emergencyCancel| Vault
    Safe[Gnosis Safe<br/>DEFAULT_ADMIN_ROLE] -.->|upgradeToAndCall| Vault
    Vault -.->|claimFees pull| FeeWallets[3 fee wallets]
```

**Lectura rápida**: el vault está rodeado de actores con roles distintos. Cada flecha es un permiso explícito. El Safe es la única autoridad de upgrade. El operator es la única autoridad de creación y resolución skill. El VRF coordinator es la única autoridad de resolución azar. El jugador es la única autoridad de retirada y cancelación. Sin estos roles, nadie mueve nada.

## 3. Defensa en profundidad

Las propiedades no se garantizan con una sola línea. Capas redundantes que se pisan:

| Invariante | Capa 1 (código) | Capa 2 (test) | Capa 3 (CI/auditoría) |
|---|---|---|---|
| Custodia íntegra (#1) | `SafeERC20` en TODAS las transferencias | Test que verifica que ningún path llama `usdc.transfer` sin pasar por contadores internos | Static analysis: `slither` detecta paths que mueven USDC sin reflejar en storage |
| `INV-Accounting` (#2) | `actualReceived = balanceOf.after - before` en `deposit` (fee-on-transfer USDC safe) | `accounting.test.ts` post-condición tras cada call | `invariant_accountingBalance` ejecuta tras N calls aleatorios |
| `INV-InDuel` (#3) | `require(!inDuel[A] && !inDuel[B])` en `createDuel`; reset atómico en resolve/cancel | `in-duel-consistency.test.ts` cubre 3 transiciones | Property test (post-formalización P1.1.b) cobertura aleatoria |
| `INV-VRFIdempotency` (#4) | `_fulfillRandomSeed` solo callable por VRF coordinator (`VRFConsumer` base); `require(duel.status == ACTIVE)` antes de cualquier write | `vrf-idempotency.test.ts` simula callback duplicado y tardío | `MockVRF.fulfillTwice` en property test |
| `INV-FeeExactness` (#5) | BigInt math `(2 × entry × feeBps) / 10000` con división entera Solidity (floor); el remainder por redondeo lo absorbe el `prize` del ganador (`prize = pot - fee`), por lo que `INV-Accounting` se mantiene sin fugas; pull pattern en `accumulatedFees` para el fee calculado | `fee-exactness.test.ts` cubre 3 tiers con valores extremos | Halmos symbolic (post-MVP) sobre el cálculo del fee — caza precisión que fuzzers a menudo no |
| Salidas (#6) | `withdraw`/`cancelDuel`/`emergencyCancel` sin `whenNotPaused` modifier | Test que verifica que `pause()` NO bloquea estas tres funciones | Auditoría manual antes de deploy |
| Storage estable (#7) | `__gap[38]` reserva slots futuros; `_disableInitializers()` en constructor | `storage-layout.sentinel.test.ts` — sentinel E2E que compara build-info vs `contracts/storage-layouts/*.baseline.json` y falla en `pnpm test` si hay drift | Pre-deploy gate: `pnpm --filter contracts storage:check` (custom, Hardhat 3 nativo) — memoria #878 |
| Autoridades (#8) | `onlyRole(DEFAULT_ADMIN_ROLE)` en config admin; `onlyRole(OPERATOR_ROLE)` en operativo | Tests por role: cada función rechaza llamada sin role apropiado | Verificación post-deploy: `getRoleAdmin` y `getRoleMember` apuntan al Safe |

> *Si una capa falla por bug, la siguiente la atrapa. Nunca confiar en una sola defensa cuando hay dinero.*

## 4. Diferencia con un custodio centralizado (alma del proyecto)

Lo que un custodio centralizado hace y CryptoDuels Vault **NO** hace:

| Custodio centralizado | CryptoDuels Vault |
|---|---|
| Puede congelar tu cuenta a discreción | `withdraw()` SIEMPRE disponible — incluso pausado el contrato |
| Resuelve disputas a juicio del operador | VRF on-chain auditable; o skill `replayHash` on-chain |
| Fees opacos, "podemos cambiarlos cuando queramos" | Fee determinista por tier, configurable solo por DEFAULT_ADMIN_ROLE (Safe) |
| "Confía en nosotros con tu KYC" | Sin KYC. La address ES la identidad. Pull pattern para fees |
| Tx de salida puede tardar "días" | Tx instantánea en Ronin (~150ms-3s post-hardfork) |
| Logs internos no auditables | Eventos on-chain todos públicos: `Deposited`, `Withdrawn`, `DuelCreated`, `DuelResolved`, ... |
| Upgrade silencioso | Upgrade vía Safe multisig + storage layout gate explícito |
| Acepta que algunos fondos queden "en tránsito" | `INV-Accounting` exige reconciliación exacta |

> *Si algún feature roza la columna izquierda, se descarta sin discusión.*

## 5. Validación senior

**Validan (Apple / Microsoft / Google):**
- Cada una de las 8 propiedades de §1 con **test que falle** si se viola, en caso adversarial (no happy path)
- Operator wallet con rate limits on-chain (post-MVP: `maxDuelsPerHour`, `maxUSDCPerHour`) — el blast radius de un compromiso es acotado
- Storage layout validado en CI antes de cada deploy (memoria #878)
- Pull pattern para fees — si una wallet de fee está en blacklist USDC, otros duelos siguen funcionando
- VRF callback authority verificada por `VRFConsumer` base (coordinator hardcoded) Y `duel.status == ACTIVE`
- `withdraw` + `cancelDuel` siempre disponibles — el usuario nunca queda atrapado, pase lo que pase
- `feeReceiverRON` y `feeReceiverTreasury` immutable — promesa on-chain verificable

**Rechazan sin pestañear:**
- `TransparentProxy` en lugar de UUPS (TransparentProxy se rompió en Ronin)
- Owner = EOA (debe ser Gnosis Safe)
- Auto-unpause (decisión humana explícita siempre)
- Floating point para fees (siempre BigInt)
- "Probablemente funcione tras este upgrade" — storage layout es BLOCKER, no warning
- Mutables `feeReceiverRON`/`feeReceiverTreasury` (rompe la promesa al usuario)
- Comentarios "esto debería funcionar" — o se demuestra con test o no se mergea

## 6. Las 10 preguntas adversariales

Los tests deben dar respuesta concreta a estas **antes** de cualquier change al vault:

1. ¿Qué pasa si dos jugadores depositan el mismo amount en el mismo bloque?
2. ¿Qué pasa si `createDuel` se llama justo cuando uno de los jugadores está retirando todo (`withdraw`)?
3. ¿Qué pasa si VRF callback llega después de `cancelDuel`?
4. ¿Qué pasa si dos VRF callbacks idénticos (mismo `requestId`) llegan?
5. ¿Qué pasa si `claimFees` revierte porque el receiver está en blacklist USDC?
6. ¿Qué pasa si el contrato se pausa con duelos activos pendientes?
7. ¿Qué pasa si `emergencyCancel` se llama dos veces (race entre operadores o reintentos del reaper)?
8. ¿Qué pasa si un upgrade cambia el orden de variables de storage?
9. ¿Qué pasa si USDC sufre depeg o es pausado por su admin?
10. ¿Qué pasa si la fee calculada es 0 (entry pequeño + bps bajo)?

Si la suite TDD no tiene un test rojo por cada una **antes** de implementar el cambio, no es la suite TDD que el vault merece.

## 7. Operacionalización

Esta constitución se traduce en código por **cinco vías complementarias**:

| Capa | Forma | Responsabilidad |
|---|---|---|
| **Invariant tests existentes** | `contracts/test/invariants/{accounting,fee-exactness,in-duel-consistency,multi-tier-escrow,vrf-idempotency}.test.ts` | Cobertura actual de los 4 invariantes formales |
| **Property tests (P1.1.b)** | `contracts/test/vault.property.test.ts` con `fast-check` | Inputs aleatorios sobre `deposit`/`withdraw`/`createDuel`/`resolve`. Las 8 propiedades de §1 sobre N escenarios |
| **Tests adversariales** | `contracts/test/security/*.test.ts` (existentes — formalizar nombres) | Las 10 preguntas de §6, una por test |
| **Storage layout gate** | `pnpm --filter contracts storage:check` (custom script, Hardhat 3 nativo) + sentinel E2E `storage-layout.sentinel.test.ts` | Bloquea upgrades incompatibles antes de deployar (memoria #878). Defense-in-depth: el sentinel atrapa drift incluso si el dev olvida correr el comando manual |
| **Static analysis** | `slither` + `aderyn` en CI | Detectores OWASP SC Top 10 + risks de centralización |

**Mutation testing del `.sol`** queda diferido (decisión consciente §12 — Vertigo-rs solo Foundry, Gambit requiere wrapper custom). Las property tests P1.1.b cubren ~80% del valor: 3 properties × ~100 random invocations cada una matan mutaciones naturalmente.

**Regla de oro**: cualquier change futuro al vault se rechaza si rompe alguna de las ocho propiedades de §1. Sin excepciones.

## 8. Referencias

- `docs/SECURITY.md` — invariantes formales numerados + edge cases del contrato
- `docs/constitutions/PROCESSOR-CONSTITUTION.md` — el processor reacciona a `DuelResolved`, `Deposited`, `Withdrawn` que el vault emite
- `docs/constitutions/MATCHMAKING-CONSTITUTION.md` — el matchmaking es la frontera off-chain → on-chain (queue → saga → vault)
- Skill: `.pi/skills/contract-invariant-testing/SKILL.md` — los nombres `INV-*` y la metodología de invariantes salen de aquí
- Skill: `.pi/skills/uups-proxy-patterns/SKILL.md` — disciplina de storage layout, `__gap`, `_authorizeUpgrade`
- Skill: `.pi/skills/defi-security/SKILL.md` — modelo de amenazas OWASP SC Top 10 2026
- Skill: `.pi/skills/solidity-ronin/SKILL.md` — VRF, gas, hardfork OP Stack, Hardhat 3
- Memoria Engram: `#878` — `hardhat-deploy` no valida storage layout (gate explícito requerido)
- Memoria Engram: `#611` — Duel Lifecycle Guardian PR #137 (`emergencyCancel` capa 1)
- Contrato: `contracts/contracts/CryptoDuelsVault.sol` — autoridad final

## 9. Layers del TDD (cómo se construye la spec ejecutable)

La constitución se traduce a tests en **cinco capas**, cada una con un propósito distinto. Si una capa no existe, la otra no compensa.

| Capa | Archivo | Granularidad | Qué demuestra |
|---|---|---|---|
| **Invariantes existentes** | `contracts/test/invariants/*.test.ts` | post-secuencia de calls | Las 4 propiedades formales (`INV-Accounting`, `INV-InDuel`, `INV-VRFIdempotency`, `INV-FeeExactness`) se mantienen tras cada call |
| **Property tests** (P1.1.b) | `contracts/test/vault.property.test.ts` | inputs aleatorios sobre handler | Las 8 propiedades de §1 para N escenarios generados por `fast-check` |
| **Tests adversariales** | `contracts/test/security/*.test.ts` | escenarios concretos | Las 10 preguntas de §6 |
| **Storage layout gate** (P1.1.c) | `scripts/storage-layout/cli.ts` + `storage-layout.sentinel.test.ts` | extracción del layout via build-info Hardhat 3 + diff vs baseline JSON | Los upgrades NO rompen alineamiento de slots; cualquier inserción/eliminación/cambio de tipo en variable existente falla el gate |
| **Mutation testing del `.sol`** (diferido) | — | — | Vertigo-rs solo Foundry; Gambit requiere wrapper custom Rust+Node (~2-3 días infra). Coste/beneficio negativo dado que property tests P1.1.b ya cubren ~80% del valor. Revisitar si Vertigo-rs añade Hardhat o si una vulnerabilidad de precisión emerge. |

**Adicional para flows concretos**: `vrf-fulfillment.test.ts`, `emergency-cancel.test.ts`, `fee-dust-rounding.test.ts`, `skill-games.test.ts` y los 7 ficheros bajo `contracts/test/security/` (formalizar sus nombres en P1.1.b).

## 10. Properties FUERA DE SCOPE en la capa vault (rechazos conscientes)

La constitución del vault **no** cubre los siguientes items, no por pereza sino porque pertenecen a capas adyacentes. Si alguno aparece como gap en una review, no es bug del vault — es un test fuera de sitio.

| # | Pregunta / propiedad | Por qué fuera de scope del vault | Dónde sí se garantiza |
|---|---|---|---|
| MM-1 | Justicia FIFO en el emparejamiento | El vault no empareja. Recibe a A y B ya emparejados | `docs/constitutions/MATCHMAKING-CONSTITUTION.md` §1.1 + `matchmaking-invariants.property.test.ts::INV-1` |
| MM-2 | Atomicidad del pop de la cola | Vault es Redis-agnóstico. La queue garantiza pop atómico antes de invocar `createDuel` | `docs/constitutions/MATCHMAKING-CONSTITUTION.md` §1.2 + `matchmaking-multi-worker.property.test.ts` |
| GR-1 | Cálculo del ganador VRF (¿es realmente aleatorio el resultado?) | El vault llama `gameResolver.resolve(seed)`. La aleatoriedad la garantiza el coordinator VRF (auditoría externa) | Coordinator VRF + `GameResolver.sol` (constitución pendiente — `contracts/resolver` en TDD-ROADMAP) |
| SK-1 | Validez del replay en duelos skill | El vault confía en `replayHash` que el operator publica. La verificación del replay vive en el motor de skill | `apps/worker/src/chess/*` + futura constitución `chess` |
| OP-1 | Operator wallet sin RON al firmar `createDuel` | Es estado del operator wallet, no del vault. El vault sólo ve la tx llegando o no | `worker/nonce-queue` skill + `docs/operator-wallet-management/*` (constitución pendiente) |
| WS-1 | Notificación al cliente tras `DuelResolved` | El vault emite el evento. La notificación al cliente la dispara el processor | `docs/constitutions/PROCESSOR-CONSTITUTION.md` |
| **Sybil** | Mismo humano juega contra sí mismo via dos addresses | **Aceptado por diseño**: cada address paga su entry fee on-chain. El humano gana de un lado, pierde del otro, neto cero menos protocol fee. Sin exploit económico | (sin test — by design. Reflejo del rechazo equivalente en `MATCHMAKING-CONSTITUTION.md` §10) |

> *Estos siete rechazos no son "no testeable" — son "testeable en otro layer" o "no debe testearse, by design". Quien escriba un test del vault para MM-1 está haciéndolo mal.*

## 11. Traceability matrix

Garantía dual: cada **propiedad** de §1 tiene un test concreto que falla si se rompe, y cada **pregunta adversarial** de §6 también.

### 11.A — Propiedades del §1 → Test

| # | Propiedad | Test concreto |
|---|---|---|
| 1 | Custodia íntegra | `accounting.test.ts` (postcondición `USDC.balanceOf(vault) == sum(...)` cubre custodia transitivamente) + property test (P1.1.b) |
| 2 | `INV-Accounting` | `contracts/test/invariants/accounting.test.ts` (4 `it`: deposit, createDuel, VRF callback, cancelDuel) |
| 3 | `INV-InDuel` | `contracts/test/invariants/in-duel-consistency.test.ts` (3 `it`: createDuel, VRF callback, cancelDuel) |
| 4 | `INV-VRFIdempotency` | `contracts/test/invariants/vrf-idempotency.test.ts` (3 `it`: callback duplicado coordinator + edge cases) |
| 5 | `INV-FeeExactness` | `contracts/test/invariants/fee-exactness.test.ts` (3 `it`: 3 tiers con valores extremos) |
| 6 | Salidas siempre disponibles | `contracts/test/CryptoDuelsVault.test.ts` (test `pause()` no bloquea `withdraw`/`cancelDuel`) — formalizar nombres en P1.1.b |
| 7 | Storage layout estable | `contracts/test/scripts/storage-layout.sentinel.test.ts` — corre con `pnpm test` y falla en cualquier drift no-baselineado. Comando manual: `pnpm --filter contracts storage:check` |
| 8 | Autoridades verificables | Tests por role en `CryptoDuelsVault.test.ts` (cada función rechaza llamada sin role apropiado) — formalizar en P1.1.b |

### 11.B — Preguntas adversariales del §6 → Test

| Q | Pregunta | Test/archivo concreto |
|---|---|---|
| 1 | Dos depósitos mismo amount, mismo bloque | `accounting.test.ts` (un `it` cubre múltiples depósitos secuenciales — extender a mismo bloque en P1.1.b) |
| 2 | `createDuel` durante `withdraw` | Property test (P1.1.b) con orden aleatorio de calls; `accounting.test.ts` cubre la postcondición |
| 3 | VRF callback tras `cancelDuel` | `vrf-idempotency.test.ts` + `contracts/test/security/*.test.ts` (escenario tardío) |
| 4 | Dos VRF callbacks idénticos | `vrf-idempotency.test.ts` (`fulfillTwice` pattern) |
| 5 | `claimFees` revierte por blacklist USDC | **Pendiente** — añadir en P1.1.b a `security/fee-blacklist.test.ts` |
| 6 | Pause con duelos activos | `emergency-cancel.test.ts` + tests en `CryptoDuelsVault.test.ts` (formalizar) |
| 7 | `emergencyCancel` doble call | `emergency-cancel.test.ts` (verificar idempotencia) |
| 8 | Upgrade cambia layout | `storage-layout.sentinel.test.ts` (E2E continuo en `pnpm test`) + `pnpm --filter contracts storage:check` (manual pre-deploy). Memoria #878 |
| 9 | USDC depeg/pause | **Fuera de scope estricto** del contrato — runbook operacional en `docs/SECURITY.md` (incident response) |
| 10 | Fee = 0 (entry pequeño + bps bajo) | `fee-dust-rounding.test.ts` (cubre el caso extremo) |

> *Si añades una propiedad nueva (#9+) o pregunta nueva (Q11+), DEBE aparecer aquí con un test concreto antes de cerrar el PR — o aparecer en §10 como rechazo consciente con razón.*

## 12. Decision log — por qué estos algoritmos y no otros

Las decisiones arquitecturales del vault no son obvias. Documentadas aquí para que un reviewer futuro entienda los trade-offs antes de proponer cambios.

| Decisión | Alternativas descartadas | Por qué |
|---|---|---|
| **Hardhat-only para invariantes** | Foundry + Medusa + Halmos | La skill `contract-invariant-testing` recomienda Foundry, pero el proyecto ya tiene 5 invariantes funcionando en Hardhat + TypeScript. Migrar duplica deuda sin justificación inmediata. Revisitar si una invariante necesita symbolic execution (Halmos especialmente útil para precisión de fees). |
| **UUPS proxy (no TransparentProxy)** | TransparentProxy de OZ | TransparentProxy se rompió en Ronin (allowlist interna del bridge). UUPS es el estándar viable y la skill `uups-proxy-patterns` lo confirma. |
| **Pull pattern para fees** | Transfer inmediato en `resolveDuel` | Si la wallet de fee entra en la blacklist de USDC (sanción CCIP), `safeTransfer` revierte y bloquea TODA resolución. Pull pattern aísla el riesgo: la wallet bloqueada no impide otros duelos. Trade-off: requiere `claimFees` adicional. Aceptable. |
| **3 wallets de fee separadas (RON / Treasury / Ops)** | Una sola wallet | Splits de income clarifican contabilidad y permiten políticas distintas (Ops tiene mayor rotación). RON y Treasury son immutable; Ops es mutable. |
| **`emergencyCancel` con OPERATOR_ROLE** | Solo player puede `cancel` | El player puede no estar online cuando el duelo queda zombie (VRF caído, worker crash). Operator es el recurso. Mitigado: solo activable tras `EMERGENCY_TIMEOUT`, no fee, evento distinto (`EmergencyCancelled`). Memoria #611. |
| **Operator hot wallet (no client signing)** | Cliente firma `createDuel` directamente | Cliente firmando = el cliente decide cuándo se mueve dinero. El matchmaker no puede ofrecer atomicidad. El operator centraliza el momento de firma post-match. Trade-off: operator es punto de centralización, mitigado por `nonce-queue` + `emergencyCancel` + rate limits (post-MVP). |
| **`feeReceiverRON` y `feeReceiverTreasury` immutable** | Mutables por owner | Garantía on-chain verificable: el dueño no puede redirigir fees a su wallet mid-vida del contrato. `feeReceiverOps` se deja mutable para rotación operativa. |
| **Storage layout gate custom (no plugin)** | `hardhat-storage-layout-changes` (zemse) | Plugin con 13 commits totales, sin releases, sin update para Hardhat 3 — minimal maintenance. Custom script (`scripts/storage-layout/{lib,cli,build-info}.ts`, ~750 líneas con tests + helpers compartidos) usa `artifacts/build-info/*.output.json` (Hardhat 3 nativo) + baseline JSON committed + staleness check + ordenamiento por mtime; menos riesgo que dependencia abandonada. OZ Upgrades plugin no es viable en Ronin (TransparentProxy paths). Sin gate explícito, un reorder mal hecho corrompe todos los balances/duelos al deployar. BLOCKER pre-mainnet. Memoria #878. |
| **Mutation testing del `.sol` ✅ via Gambit + custom runner — pre-mainnet 100% killed 2026-05-16** | Stryker / SuMo / Vertigo-rs / Gambit nativo | Stryker JS/TS only. SuMo abandonware. Vertigo-rs Foundry-only. Gambit (Certora) requiere wrapper custom **construido en PR #284** (engram #1125, ~700 LoC `contracts/scripts/mutation/`). **Smoke baseline 2026-05-12 (PR #332)**: num_mutants=3, 3 operators → 3/3 KILLED. **Pre-mainnet baseline 2026-05-12**: `pnpm mutation:vault` con `num_mutants=100` + 6 operators completos (`binary-op` + `unary-operator` + `require` + `assignment` + `if-statement` + `swap-arguments-operator`) → **96/100 KILLED · 4 survivors clasificados** entonces: #34 (`createDuel` p1 balance) resuelto con `VM-1`+`VM-2`; #83 (`setFeeReceiverOps` zero check) resuelto con `VM-3`; #30 (`emergencyCancel` event payload `-`→`**`) marcado equivalent functional; #45 (`createDuel` VRF `basefee*2`→`%2`) marcado infra gap deferido. **Pre-mainnet override 2026-05-16**: la cota pre-mainnet sube a `100% killed` (alineación con checklist pre-audit de firmas tipo Spearbit/Cantina — el survivor count cero es un atributo verificable que el auditor consume directamente del reporte Gambit). #30 y #45 dejan de ser aceptables como survivors: `VM-4` (`emergency-cancel.test.ts`) asserta el valor exacto del 2º arg del evento `EmergencyCancelled` (kills #30); `VM-5` (`security/vrf-request-safety.test.ts`) pin `basefee=1gwei` vía `setNextBlockBaseFeePerGas` + asserta `lastGasPriceToFulfill = basefee*2 + 20gwei` (kills #45). `MockVRFCoordinator` extendido con `lastCallbackGasLimit`/`lastGasPriceToFulfill`/`lastSender`/`lastRefundAddr` (test-only, sin impacto en Vault). Estado actual: **100/100 KILLED · 100% mutation score**. Config: 100 mutants + 6 operators (sin field `"comment"`, remapping `../node_modules/@openzeppelin/`). |
| **`accumulatedFees` mapping (pull) en lugar de array global** | `uint256 accumulatedFees` único | Cada wallet de fee tiene su propio bucket. Si una se bloquea (blacklist USDC), las otras siguen claimables. |

**Cuándo revisitar**: si Foundry/Medusa/Halmos se vuelven imprescindibles (ej. una vulnerabilidad de precisión que fuzzers no detectan), revisar la primera fila. Si el operator se descentraliza por account abstraction maduro en Ronin, revisar la sexta.

## 13. Glosario

Términos usados en este doc, en orden de aparición conceptual:

| Término | Significado |
|---|---|
| **USDC** | Stablecoin con 6 decimales. Única moneda del sistema. En Ronin es CCIP-bridged, no nativa |
| **Vault** | Contrato `CryptoDuelsVault.sol`. Custodio único de los USDC depositados |
| **Balance** | Saldo del jugador dentro del vault, depositado pero no escrowed. Disponible para `withdraw` |
| **Escrow** | Cantidad bloqueada por un duelo activo. No es del jugador hasta que el duelo se resuelva o cancele |
| **Tier** | Nivel económico del duelo (entry fee + feeBps). Configurable por DEFAULT_ADMIN_ROLE |
| **Fee** | Comisión del protocolo: `(2 × entry × feeBps) / 10000` con división entera Solidity (floor). El remainder por redondeo (cuando el cálculo no divide exacto) lo absorbe el `prize` del ganador (`prize = pot - fee`), por lo que `INV-Accounting` se mantiene sin fugas. Acumulada en `accumulatedFees`, reclamable vía `claimFees` |
| **inDuel** | Mapping `address → bool` que indica si un jugador está en duelo activo. Bloquea doble-duelo |
| **DuelStatus** | Enum del duelo: `ACTIVE`, `RESOLVED`, `CANCELLED`. Transiciones one-way |
| **VRF** | Verifiable Random Function de Ronin. Provee aleatoriedad on-chain auditable para juegos de azar |
| **`_fulfillRandomSeed`** | Callback del VRF coordinator. SOLO el coordinator hardcoded puede invocarlo |
| **`createDuel`** | Función `payable` (RON para gas VRF) llamada por OPERATOR_ROLE para iniciar un duelo |
| **`resolveSkillDuel`** | Llamada por OPERATOR_ROLE para resolver duelos de habilidad tras verificar replay |
| **`replayHash`** | Hash on-chain del replay de un duelo skill. Permite auditar el resultado |
| **`cancelDuel`** | Llamada por player1 o player2 tras `CANCEL_DELAY`. Devuelve escrow a ambos. NUNCA pausada |
| **`emergencyCancel`** | Llamada por OPERATOR_ROLE tras `EMERGENCY_TIMEOUT`. Capa 1 del Duel Lifecycle Guardian (#611) |
| **`claimFees`** | Pull pattern: cualquiera puede llamarlo para mover `accumulatedFees[receiver]` a `receiver` |
| **`accumulatedFees`** | Mapping `address → uint256` con fees pendientes de reclamar por wallet de destino |
| **UUPS** | Universal Upgradeable Proxy Standard (EIP-1822). Tipo de proxy del vault. La lógica de upgrade vive en la implementación |
| **`__gap`** | Array privado de slots reservados (`uint256[38]`) para futuras variables sin romper layout |
| **Gnosis Safe** | Multisig wallet. Holder de `DEFAULT_ADMIN_ROLE` en producción |
| **OPERATOR_ROLE** | Role que firma `createDuel`, `resolveSkillDuel`, `emergencyCancel`. Vive en hot wallet del backend |
| **`CANCEL_DELAY`** | Bloques que un player debe esperar tras `createDuel` para poder cancelar |
| **`EMERGENCY_TIMEOUT`** | Bloques tras los cuales el operator puede llamar `emergencyCancel` |
| **Storage layout baseline** | JSON committed en `contracts/storage-layouts/<Contract>.baseline.json`. Source-of-truth del layout aceptado. Se regenera con `pnpm --filter contracts storage:update` (interactivo). Cualquier diff vs el baseline activa el gate |
| **`pnpm storage:check`** | Comando que extrae el storage layout actual del build-info Hardhat 3 y lo compara contra el baseline. Sale con código 1 si hay diff UNSAFE (campo insertado, eliminado, tipo cambiado, slot movido); sale 0 si no hay diff o si los diffs son SAFE (campo APPENDED + `__gap` reducido proporcionalmente) |
| **Diff SAFE / UNSAFE** | SAFE = compatible con upgrade UUPS (append al final + gap shrinkage). UNSAFE = rompe alineamiento de slots → corrompe storage |
| **Vertigo-rs / Gambit** | Mutation testers para Solidity. Vertigo-rs (RareSkills) batteries-included pero solo Foundry. Gambit (Certora) genera mutantes pero requiere wrapper custom para correr tests — wrapper construido en PR #284. Usado vía `pnpm mutation:vault` (smoke con num_mutants=3) — ver §12 |
