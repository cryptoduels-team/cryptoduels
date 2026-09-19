# Resolver — Constitución del dominio

> **Status**: Active · **Versión**: 1.0 · **Última actualización**: 2026-05-05
> **Currency**: partially verified 2026-09-16. ✅ SUTs exist: GameResolver.sol (stateless, 0 storage), IGameResolver.sol (interface). Invariant tests exist at contracts/test/invariants/resolver.property.test.ts. ❌ Not verified: mutation baseline claims (100% 2026-05-12) not re-checked against current Gambit output. · **Owner**: cryptoduels-team
> **Naturaleza**: invariantes permanentes del contrato árbitro de resultados.
> **NO es** documentación del código (eso vive en `GameResolver.sol`).
> **SÍ es** la base que cualquier upgrade o nuevo gameType debe respetar y por la cual se le valida.
>
> **Dónde empezar a leer si llegas nuevo**: §0 (qué es) → §13 (vocabulario) → §1 (las 7 propiedades) → §9 (cómo se verifican).
> **Trabajo enmarcado** en `TDD-ROADMAP.md` (raíz del repo): este doc cierra **P1.2** (anchor + property tests + traceability) y eleva `contracts/resolver` de C → A. Mutation testing del `.sol` **smoke baseline 100% 2026-05-12** via Gambit + runner custom — ver §12.

## 0. Identidad

El resolver es el **único árbitro on-chain** que mapea un `(gameType, vrfSeed)` a un `winner ∈ {1, 2}`. Recibe el seed que el vault le pasa y devuelve quién gana, sin tocar fondos, sin guardar estado, sin emitir eventos.

**NO custodia fondos** — eso lo hace `CryptoDuelsVault.sol`.
**NO genera aleatoriedad** — eso lo hace el VRF coordinator de Ronin.
**NO empareja** — eso lo hace el matchmaking.
**SÍ es la autoridad final del veredicto**: cuando el vault necesita saber quién ganó un duelo de azar, llama `resolver.resolve(gameType, seed)` y el contrato responde. Esa respuesta dispara la transferencia del prize.

> *El resolver es el árbitro neutral: se aísla en una dimensión separada del custodio para que cualquier auditor pueda razonar sobre la fairness del veredicto sin entender la mecánica del dinero.*

## 1. Las 7 propiedades no negociables

| # | Propiedad | Significado | Si falla |
|---|---|---|---|
| 1 | **`INV-Domain`** (testeable) | `resolve(gameType, seed) ∈ {1, 2}` ∀ `gameType ∈ {0,1,2}` y `seed ∈ [0, 2^256)`. Nunca devuelve `0`, nunca devuelve `3+` | Vault recibe un winner inválido → revert en `payout` o **fondo bloqueado en escrow** |
| 2 | **`INV-Symmetry`** (testeable) | Sobre N seeds aleatorios, `P(P1 win) ≈ 0.5` con tolerancia explícita (banda Wald 99% para N=4000 → ±0.04) | Bias sistemático en el árbitro = casino disfrazado |
| 3 | **`INV-Tiebreaker`** (testeable) | En casos de empate (`p1Roll == p2Roll`), bit 16 del seed decide deterministamente: `0 → P1`, `1 → P2`. Jamás un valor neutro o "draw" | Empates ambiguos = exploit del prize accumulado |
| 4 | **`INV-DomainGuard`** (testeable) | `gameType ∉ {0, 1, 2}` revierte con `InvalidGameType(gameType)`. Nunca silencioso, nunca devuelve un default | Ejecución silenciosa de gameType fantasma → winner indefinido |
| 5 | **`INV-Determinism`** (compiler-guaranteed) | Funciones `pure`: misma input siempre da misma output, sin lectura de storage ni `block.*` | Resultado dependiente del bloque/hora = manipulable por validador |
| 6 | **`INV-PureStateless`** (compiler-guaranteed) | Sin `SLOAD`/`SSTORE`. El resolver no tiene storage que custodiar ni layout que preservar | No aplica — el contrato es deploy-and-replace, no upgradeable |
| 7 | **`INV-ModuloBiasNegligible`** (matemática) | Para `seed ∈ [0, 2^256)` y `N < 10^6`: `bias = N / 2^256 < 10^-70`. Indistinguible de uniforme en cualquier muestreo realista | Sesgo medible en juegos con N grande (sin riesgo en games actuales) |

Las 4 primeras se verifican en `contracts/test/invariants/resolver.property.test.ts` con `fast-check`. Las 5ª y 6ª son propiedades del lenguaje (`pure` keyword + ausencia de storage). La 7ª se demuestra matemáticamente y se documenta en §12.

## 2. Flujo conceptual en 1 fase

```
[VRF seed]      coordinator firma seed (uniforme en 2^256), llama
                _fulfillRandomSeed(reqHash, seed) en el VAULT (no aquí)

[Vault llama]   vault.resolveDuel internal: invoca
                gameResolver.resolve(duel.gameType, seed) → uint8 winner

[Resolver]      pure function:
                  if gameType == 0: CoinFlip(seed)
                  else if gameType == 1: Dice(seed)
                  else if gameType == 2: HigherLower(seed)
                  else: revert InvalidGameType(gameType)

[Vault payout]  con winner ∈ {1, 2}, vault transfiere prize al ganador,
                acumula fee, libera inDuel, emite DuelResolved
```

**El resolver es un único brinco en el flujo del vault.** Una llamada, una respuesta. No tiene continuación, no tiene re-entrada, no tiene async.

### Diagrama de capas

```mermaid
flowchart LR
    VRF[Ronin VRF Coordinator] -->|_fulfillRandomSeed seed| Vault[CryptoDuelsVault]
    Vault -->|"resolve(gameType, seed)"| Resolver[GameResolver]
    Resolver -->|"winner ∈ {1, 2}"| Vault
    Vault -->|prize transfer| Winner[Player 1 o Player 2]
    Vault -->|emit DuelResolved| Listener[Worker listener.ts]
    Safe[Gnosis Safe<br/>DEFAULT_ADMIN_ROLE] -.->|"vault.setGameResolver(newAddr)"| Vault
```

**Lectura rápida**: el resolver es un side-call dentro del flujo de resolución del vault. La única autoridad que puede sustituirlo es el Safe via `vault.setGameResolver(newResolver)` — no upgrade UUPS, sino deploy-and-replace. Ver §12.

## 3. Defensa en profundidad

| Invariante | Capa 1 (código) | Capa 2 (test) | Capa 3 (análisis) |
|---|---|---|---|
| `INV-Domain` (#1) | Cada branch de `resolve` retorna `1` o `2` literal; no hay `return winner` con variable | `resolver.property.test.ts::INV-Domain` con `numRuns: 1000` | Inspección manual del contrato (~70 líneas) — easy review |
| `INV-Symmetry` (#2) | `seed % N` con `N < 10^6` sobre seed uniforme → distribución prácticamente uniforme | `resolver.property.test.ts::INV-Symmetry` con 4000 samples + banda ±0.04 | Demostración matemática del modulo bias en §12 |
| `INV-Tiebreaker` (#3) | `(seed >> 16) % 2 == 0 ? 1 : 2` — sin variable intermedia | `resolver.property.test.ts::INV-Tiebreaker` cubre todos los `tieValue` posibles para Dice y HigherLower | Tests example-based en `GameResolver.test.ts` con seeds construidos algebraicamente |
| `INV-DomainGuard` (#4) | `else { revert InvalidGameType(gameType); }` | `resolver.property.test.ts::INV-DomainGuard` cubre 200 random `gameType ∈ [3, 255]` | Tests example-based con `gameType=3` y `gameType=255` |
| `INV-Determinism` (#5) | `pure` keyword en `resolve` y todos los `_resolveX` internos | Compilador rechaza acceso a storage o `block.*` | Audit: cualquier llamada a `resolve(g, s)` desde dos bloques distintos devuelve lo mismo |
| `INV-PureStateless` (#6) | Cero variables de estado declaradas. `storage-layouts/GameResolver.baseline.json = {storage:[],types:{}}` | Sentinel `storage-layout.sentinel.test.ts` verifica que el layout sigue vacío | Bytecode review: 0 `SSTORE` opcodes |
| `INV-ModuloBiasNegligible` (#7) | Solo módulos `< 256` (pueden caber en `uint8`) | No testeable — bias de `10^-70` es matemáticamente indistinguible de cero en muestreos | §12 decision log + auditoría externa |

> *Si una capa falla por bug, la siguiente la atrapa. La defensa en profundidad funciona aquí incluso siendo un contrato pequeño.*

## 4. Diferencia con un árbitro centralizado (alma del proyecto)

Lo que un árbitro centralizado hace y CryptoDuels Resolver **NO** hace:

| Árbitro centralizado | CryptoDuels Resolver |
|---|---|
| "Confía en nosotros, miramos el resultado y decidimos" | Función `pure` on-chain — auditable byte por byte |
| Resultado puede depender de la hora, del usuario, del IP | `resolve(gameType, seed)` solo depende de los argumentos |
| Cambiar la lógica del juego = "actualización de servidor" silenciosa | Cambiar la lógica = nuevo deploy + tx visible `vault.setGameResolver()` firmada por Safe |
| Empates resueltos "a discreción" | Bit 16 del seed VRF — verificable on-chain |
| GameTypes no soportados se ignoran o devuelven default | Revert explícito con error `InvalidGameType(gameType)` |
| Bias sistemático no detectable salvo testing externo | Property test on-chain + análisis matemático de modulo bias publicado |

> *Si algún feature roza la columna izquierda, se descarta sin discusión.*

## 5. Validación senior

**Validan (Apple / Microsoft / Google):**
- Cada una de las 4 propiedades testeables de §1 con **property test que falle** si se viola
- Cobertura adversarial: `gameType` inválido, max uint seed, seed=0, ties forzados algebraicamente
- Análisis cuantitativo del modulo bias publicado en §12 — no hand-waving "es despreciable"
- Resolver replaceable sin upgrade (`vault.setGameResolver`) — añadir nuevos juegos no requiere migración
- Constitución espejo de `VAULT-CONSTITUTION.md` — paridad estructural facilita auditoría

**Rechazan sin pestañear:**
- "Empate = devolvemos 0" — `INV-Domain` exige `winner ∈ {1, 2}` siempre
- `block.timestamp` o `block.difficulty` como fuente de aleatoriedad — solo VRF seed
- GameType inválido devuelve un default — debe revertir explícitamente
- Storage en el resolver — pure functions only
- Property tests con `Math.random()` — destruye reproducibilidad (debe ser `crypto.getRandomValues` o seed pinned de fast-check)
- Sample size de fairness sin justificación estadística (`Math.abs(rate - 0.5) < 0.1` sin Wald)

## 6. Las 8 preguntas adversariales

Los tests deben dar respuesta concreta a estas **antes** de aceptar un nuevo gameType o cambio:

1. ¿Qué pasa si `seed = 0`?
2. ¿Qué pasa si `seed = type(uint256).max`?
3. ¿Qué pasa si `gameType = 3` (no soportado)?
4. ¿Qué pasa si dos jugadores empatan (`p1Roll == p2Roll`) en Dice?
5. ¿Qué pasa si dos jugadores empatan en HigherLower?
6. ¿Cuál es el bias real de `seed % 6` para un seed uniforme en `[0, 2^256)`?
7. ¿Puede un validador influenciar el resultado al re-orgear el bloque del callback VRF? (No — el seed se firma con la VRF privkey; reorg = mismo seed)
8. ¿Qué pasa si añadimos `gameType = 3` (Rock-Paper-Scissors): qué tests hacen falta antes de mergear?

Si la suite TDD no tiene un test rojo por cada una **antes** de implementar el cambio, no es la suite TDD que el resolver merece.

## 7. Operacionalización

Esta constitución se traduce en código por **tres vías complementarias**:

| Capa | Forma | Responsabilidad |
|---|---|---|
| **Property tests** (P1.2) | `contracts/test/invariants/resolver.property.test.ts` con `fast-check` 4.x | INV-Domain (1000 runs), INV-Symmetry (4000 samples), INV-Tiebreaker (exhaustivo Dice + 50 HighLow), INV-DomainGuard (200 runs) |
| **Tests example-based** | `contracts/test/GameResolver.test.ts` (existente, renombrado a `*(example-based)`) | Seeds concretos (max uint, 0, valores algebraicos para tiebreaker) — paridad con vault P1.1.b |
| **Storage layout sentinel** | `contracts/test/scripts/storage-layout.sentinel.test.ts` (existente, P1.1.c) | Verifica que `GameResolver` sigue siendo stateless: `{storage:[],types:{}}` baseline. Cualquier introducción de storage = drift detectado |

**Mutation testing del `.sol`** activo via `pnpm mutation:resolver` (engram #1125 wrapper custom over Gambit). Smoke baseline 2026-05-12: 3/3 KILLED. Pre-mainnet baseline 2026-05-12 (num_mutants=100 + 6 operators completos): **100/100 KILLED · 100% mutation score · 0 survivors · 768.7s** (post-fix empíricamente confirmado tras `buildTieSeed` refactor + 2 tests highBits). Detalle en §12.

**Regla de oro**: cualquier nuevo gameType o cambio de lógica futuro se rechaza si rompe alguna de las 7 propiedades de §1, o si no añade un property test específico cubriendo su modulo bias. Sin excepciones.

## 8. Referencias

- `docs/VAULT-CONSTITUTION.md` — el vault llama al resolver; los invariantes del vault asumen `winner ∈ {1, 2}` (anclado aquí en `INV-Domain`)
- `docs/SECURITY.md` — modelo de amenazas global; el resolver es la puerta de "winner attribution"
- Skill: `.pi/skills/contract-invariant-testing/SKILL.md` — los nombres `INV-*` y la metodología de invariantes salen de aquí
- Skill: `.pi/skills/solidity-ronin/SKILL.md` — análisis cuantitativo del modulo bias para Ronin VRF (`% 2`, `% 6`, `% 100`)
- Skill: `.pi/skills/defi-security/SKILL.md` — modelo de amenazas OWASP SC Top 10 2026
- Memoria Engram (topic_key `contracts/vault-property-tests`) — patrón `node:test + fast-check` para property tests on-chain (P1.1.b)
- Memoria Engram (topic_key `architecture/vault-constitution`) — esqueleto canónico de constitución de dominio (14 secciones)
- Memoria Engram (topic_key `architecture/storage-layout-gate`) — gate de storage layout que cubre la stateless-ness del resolver
- Contrato: `contracts/contracts/GameResolver.sol` — autoridad final
- Interfaz: `contracts/contracts/interfaces/IGameResolver.sol` — contrato externo

## 9. Layers del TDD (cómo se construye la spec ejecutable)

La constitución se traduce a tests en **cuatro capas**, cada una con un propósito distinto:

| Capa | Archivo | Granularidad | Qué demuestra |
|---|---|---|---|
| **Property tests ejecutables** (P1.2) | `contracts/test/invariants/resolver.property.test.ts` | inputs aleatorios sobre `resolve` con `fast-check` | Las 4 propiedades testeables de §1: Domain (1000 runs), Symmetry (4000 samples), Tiebreaker (algebraicamente forzado), DomainGuard (200 runs) |
| **Tests example-based** | `contracts/test/GameResolver.test.ts` | seeds y gameTypes concretos | Casos extremos: `seed=0`, `seed=2^256-1`, ties construidos algebraicamente, `gameType=3` y `gameType=255` |
| **Storage layout sentinel** (P1.1.c) | `contracts/test/scripts/storage-layout.sentinel.test.ts` | extracción del layout via build-info Hardhat 3 + diff vs baseline JSON | El resolver permanece **stateless**: cualquier introducción de storage rompe el sentinel y bloquea el merge |
| **Mutation testing del `.sol`** ✅ pre-mainnet 2026-05-12 | `pnpm mutation:resolver` (Gambit + runner custom PR #284) | `gambit-config-resolver.json` num_mutants=100 + 6 operators (binary-op, unary-operator, require, assignment, if-statement, swap-arguments-operator) | Smoke baseline: 3/3 KILLED · 35s. Pre-mainnet baseline (post-fix): **100/100 KILLED · 100% mutation score · 0 survivors · 768.7s** (`buildTieSeed` refactor + 2 highBits tests mataron #91). Detalle en §12. |

## 10. Properties FUERA DE SCOPE en la capa resolver (rechazos conscientes)

La constitución del resolver **no** cubre los siguientes items, no por pereza sino porque pertenecen a capas adyacentes. Si alguno aparece como gap en una review, no es bug del resolver — es un test fuera de sitio.

| # | Pregunta / propiedad | Por qué fuera de scope del resolver | Dónde sí se garantiza |
|---|---|---|---|
| VR-1 | Calidad criptográfica del VRF seed (¿es realmente uniforme?) | El resolver recibe un `uint256 seed`. Si el coordinator entrega un seed sesgado, el resolver lo refleja honestamente. La uniformidad es responsabilidad del oracle | Coordinator VRF de Ronin (auditoría externa) |
| VR-2 | Withholding/re-roll por validador | El resolver es síncrono — recibe el seed y responde. Withholding ocurre antes de que el resolver sea invocado | `cancelDuel` + `emergencyCancel` en el vault |
| VA-1 | Custodia y movimiento de fondos | El resolver no toca USDC. Recibe seed, devuelve winner. Punto | `VAULT-CONSTITUTION.md` §1 |
| MM-1 | Matchmaking justo / FIFO | El resolver recibe a `gameType` y `seed`. No conoce el orden de matchmaking | `MATCHMAKING-CONSTITUTION.md` §1 |
| SK-1 | Resolución de duelos skill (chess, etc.) | El resolver es solo para games de azar. Skill games los resuelve `vault.resolveSkillDuel` con `replayHash` | Constitución `chess` (pendiente) |
| OP-1 | Permisos de quién puede llamar `resolve` | `resolve` es `external pure` — cualquiera puede llamarlo (es view-equivalent). Solo el vault llama en producción, pero el resolver no impone esta restricción | El acceso operativo lo controla el vault al llamar |
| **Empates "true draw"** | Volver ambos prizes a los players | **Aceptado por diseño**: en games de azar, los empates se resuelven con bit 16 del seed (`INV-Tiebreaker`). True draws solo aplican a juegos de habilidad (`SkillDuelDraw` event en vault) | (sin test — by design. Reflejo del vault `resolveSkillDuel` con `winner=0`) |

> *Estos seis rechazos no son "no testeable" — son "testeable en otro layer" o "no debe testearse, by design". Quien escriba un test del resolver para VR-1 está haciéndolo mal.*

## 11. Traceability matrix

Garantía dual: cada **propiedad** de §1 tiene un test concreto que falla si se rompe, y cada **pregunta adversarial** de §6 también.

### 11.A — Propiedades del §1 → Test

| # | Propiedad | Test concreto |
|---|---|---|
| 1 | `INV-Domain` | `contracts/test/invariants/resolver.property.test.ts::INV-Domain (property)` (1000 runs) |
| 2 | `INV-Symmetry` | `contracts/test/invariants/resolver.property.test.ts::INV-Symmetry (property)` (4000 samples por gameType, 3 it blocks) |
| 3 | `INV-Tiebreaker` | `contracts/test/invariants/resolver.property.test.ts::INV-Tiebreaker (exhaustive)` — Dice exhaustivo (6 tieValues) + HigherLower exhaustivo (100 tieValues), con `assertSeedForcesTie` precondition |
| 4 | `INV-DomainGuard` | `contracts/test/invariants/resolver.property.test.ts::INV-DomainGuard (property)` (200 runs) + `GameResolver.test.ts::describe('Invalid game type')` (2 example-based `it`: type 3 y type 255) |
| 5 | `INV-Determinism` | Compiler-guaranteed: `pure` keyword. No testeable como property; `GameResolver.test.ts` example-based valida casos concretos como ground truth |
| 6 | `INV-PureStateless` | `contracts/test/scripts/storage-layout.sentinel.test.ts` — verifica `{storage:[],types:{}}` baseline (P1.1.c) |
| 7 | `INV-ModuloBiasNegligible` | Demostración matemática en §12 — `bias = N / 2^256 < 10^-70` para `N < 10^6`. Sin test ejecutable (bias indistinguible de cero en muestreo finito) |

### 11.B — Preguntas adversariales del §6 → Test

| Q | Pregunta | Test/archivo concreto |
|---|---|---|
| 1 | `seed = 0` | `GameResolver.test.ts::seed=0 resolves correctly` (existente — un test por gameType) |
| 2 | `seed = type(uint256).max` | `GameResolver.test.ts::max uint256 (odd) -> player 2 wins` (CoinFlip) — extender a Dice/HighLow en follow-up |
| 3 | `gameType = 3` no soportado | `GameResolver.test.ts::reverts with InvalidGameType for type 3` + property INV-DomainGuard |
| 4 | Empate Dice | `GameResolver.test.ts::tie with tiebreaker=0/1 -> player 1/2 wins` + property INV-Tiebreaker |
| 5 | Empate HigherLower | `GameResolver.test.ts::tie with tiebreaker -> player 1/2 wins` + property INV-Tiebreaker |
| 6 | Bias real de `% 6` | §12 decision log — bias = `5.2 × 10^-77`. Sin test ejecutable (indistinguible) |
| 7 | Re-org del validador | **Fuera de scope** — el seed VRF es determinista (firma del coordinator). Reorg = mismo seed. Doc en §10 VR-2 |
| 8 | Añadir `gameType = 3` | **Procedimiento**: añadir branch en `resolve`, añadir tests example-based para seeds extremos del nuevo modulus, AÑADIR el gameType al `gameTypeArb` de `INV-Domain` y `INV-Symmetry`, demostrar bias < 10^-70 en §12. Sin estos cuatro pasos, NO mergear |

> *Si añades una propiedad nueva (#8+) o pregunta nueva (Q9+), DEBE aparecer aquí con un test concreto antes de cerrar el PR — o aparecer en §10 como rechazo consciente con razón.*

## 12. Decision log — por qué estos algoritmos y no otros

Las decisiones arquitecturales del resolver no son obvias. Documentadas aquí para que un reviewer futuro entienda los trade-offs antes de proponer cambios.

| Decisión | Alternativas descartadas | Por qué |
|---|---|---|
| **Pure functions, no storage** | Stateful resolver (registry de gameTypes en storage) | El resolver es lógica de juego pura. Mantenerlo stateless permite deploy-and-replace sin upgrade UUPS, audit trivial (~70 líneas), gas mínimo (no SLOAD), y storage layout vacío (sentinel cubre regresión). |
| **Deploy-and-replace via `vault.setGameResolver`, NO upgradeable UUPS** | UUPS proxy igual que el vault | El resolver no custodia fondos ni estado crítico — `setGameResolver` solo cambia un puntero en el vault. Un nuevo gameType o fix de lógica = nuevo contrato deployado + tx Safe firmada. Trade-off: cada cambio es un nuevo address (auditoría externa puede correr en paralelo); ventaja: layout estable trivialmente, no hay storage gaps que mantener. |
| **Bit allocation 0-7 / 8-15 / 16 en el seed** | Hash distinto por jugador (`keccak256(seed, "p1")` vs `keccak256(seed, "p2")`) | El bit allocation es transparente y verificable on-chain por cualquier humano con calculadora. Hashing añade gas + complejidad sin ganar entropía relevante (un seed VRF de 256 bits ya es uniforme). Modulo bias para `N < 256` con seed de 256 bits es `< 10^-75`. |
| **Tiebreaker bit 16 (no bit 17 ni hash adicional)** | `keccak256(seed) % 2` para el tiebreaker | Bit 16 está disponible y es independiente de bits 0-15 cuando el seed es uniforme. Hashing añade gas sin entropía adicional. |
| **Modulo bias aceptado conscientemente** | Rejection sampling (re-llamar VRF si seed cae en zona de bias) | Para `N < 10^6` y seed de 256 bits, el bias es `N / 2^256 < 10^-70` — indistinguible de cero. Rejection sampling añadiría latencia (segunda VRF callback) y gas, sin beneficio mensurable. CoinFlip (`% 2`) tiene **bias exactamente cero** porque `2 \| 2^256`. |
| **Empates resueltos por seed (no "true draw")** | Devolver `winner = 0` y splittear el prize | True draw introduce un branch de payout (split prize) que el vault tendría que manejar. Mantener `winner ∈ {1, 2}` simplifica el vault (un único path de payout). True draws solo aplican a games de habilidad — anclado en §10. |
| **Mutation testing del `.sol` ✅ via Gambit + custom runner — pre-mainnet baseline 2026-05-12** | Stryker / SuMo / Vertigo-rs / Gambit nativo | Runner custom PR #284 (engram #1125). **Smoke baseline 2026-05-12 (PR #335)**: 3/3 KILLED. **Pre-mainnet baseline 2026-05-12**: `pnpm mutation:resolver` con `num_mutants=100` + 6 operators completos → **99/100 KILLED · 99% mutation score · 1 survivor clasificado**: **#91** `BinaryOpMutation` en `_resolveDice` / `_resolveHigherLower` tiebreaker: `(seed >> 16) % 2 == 0` → `(seed >> 16) * 2 == 0` — **BLIND SPOT resuelto**: el `INV-Tiebreaker` exhaustive test usaba `buildTieSeed(modulus, tieValue, tiebreaker: 0 | 1)`, cubriendo solo `seed >> 16 ∈ {0, 1}`. La mutación pasa porque para esos valores, `0*2=0` (true→P1) y `1*2=2≠0` (false→P2) coinciden con el comportamiento original. **Fix aplicado**: refactor de `buildTieSeed` para aceptar `highBits: number` arbitrario + 2 tests adicionales (`Dice tie: bits 17+ do NOT affect tiebreaker` + `HigherLower tie: bits 17+ do NOT affect tiebreaker`) que prueban con `highBits ∈ {2, 4, 3, 5}` (par non-zero, impar non-zero). Original `(2)%2=0` → P1, mutated `(2)*2=4≠0` → P2 — diverge → mutación killed. **Score empíricamente confirmado post-fix 2026-05-12**: 100/100 KILLED · 0 survivors · 768.7s (re-run con tests aplicados — mutant #91 KILLED en index 91 del re-run, validando el fix). Config reusa pattern + bug fixes documentados en `VAULT-CONSTITUTION.md` §12. |
| **Sample size INV-Symmetry = 4000 samples por gameType** | 100, 1000, 10000 | 4000 da banda Wald 99% (z=2.576) de ±0.0204. Tolerance ±0.04 → P(false negative bajo H0=0.5) << 1%. 1000 daría ±0.04 sin margen, 10000 sería over-engineering (cada call es un eth_call de ~5-15ms). |
| **`crypto.getRandomValues` en INV-Symmetry, NO `Math.random`** | `Math.random` con seed pinned | `Math.random` no es uniforme bit-a-bit y puede sesgar el test. `crypto.getRandomValues` es CSPRNG y se aproxima a la fuente real (VRF). Trade-off: tests no son reproducibles bit-a-bit, pero la propiedad asintótica sí lo es. Si una corrida falla, replay con seed pinned vía fast-check para shrinkear. |

**Cuándo revisitar**:
- Si añadimos un gameType con `N > 10^6` (cartas masivas, RNG de tirada sin tope), revisar la fila "Modulo bias aceptado".
- Si el roadmap exige true draws con prize split, revisar la fila "Empates resueltos por seed".
- Si el resolver crece más allá de 200 líneas y la lógica de juego se vuelve compleja, considerar partir en sub-resolvers (uno por gameType) y mantener un router stateless.

## 13. Glosario

Términos usados en este doc, en orden de aparición conceptual:

| Término | Significado |
|---|---|
| **Resolver** | Contrato `GameResolver.sol`. Árbitro stateless que mapea `(gameType, seed)` a `winner` |
| **Vault** | Contrato `CryptoDuelsVault.sol`. Custodio de USDC. Llama al resolver desde `_fulfillRandomSeed` |
| **VRF seed** | `uint256` aleatorio firmado por el VRF coordinator de Ronin. Uniforme en `[0, 2^256)` |
| **gameType** | Identificador del juego (`uint8`): `0=CoinFlip`, `1=Dice`, `2=HigherLower` |
| **winner** | Resultado del resolver (`uint8`): `1` o `2`. Nunca `0`, nunca `3+` |
| **Tiebreaker** | Bit 16 del seed. En empates, `0` → P1, `1` → P2 |
| **Modulo bias** | Sesgo introducido por `seed % N` cuando `N \nmid 2^256`. Para `N < 10^6` y seed de 256 bits: `< 10^-70`, despreciable |
| **`pure` function** | Función Solidity sin acceso a storage ni `block.*`. Resultado depende solo de los argumentos |
| **`InvalidGameType(uint8)`** | Custom error revertido cuando `gameType ∉ {0, 1, 2}` |
| **CoinFlip** | `gameType=0`. `seed % 2`: `0` → P1, `1` → P2. Bias = exactamente cero |
| **Dice** | `gameType=1`. Cada player rolea `(seed_byte % 6) + 1` ∈ [1, 6]. Mayor gana, tiebreaker por bit 16 |
| **HigherLower** | `gameType=2`. Cada player saca `(seed_byte % 100) + 1` ∈ [1, 100]. Mayor gana, tiebreaker por bit 16 |
| **`vault.setGameResolver(addr)`** | Función del vault que cambia el resolver activo. Solo callable por `DEFAULT_ADMIN_ROLE` (Safe). Permite añadir gameTypes sin upgrade UUPS |
| **Stateless contract** | Contrato sin variables de estado. `storage-layouts/GameResolver.baseline.json = {storage:[],types:{}}` |
| **Wald 99% interval** | Intervalo de confianza para una proporción binaria: `p̂ ± z·sqrt(p̂(1-p̂)/N)`. Con `z=2.576`, `p̂=0.5`, `N=4000`: ±0.0204 |
| **Sentinel test** | Test E2E que corre con `pnpm test` y atrapa drift del baseline (storage layout aquí). Defense-in-depth vs el comando manual `pnpm storage:check` |
