# AUTH-LOBBY-SHARED-CONSTITUTION — `web/auth + web/lobby + web/shared/lib`

> Currency: verified against codebase 2026-08-31 (`web/auth/` sigue solo `.gitkeep`; MOCK_TIERS 6 tiers y registry 0..4 vigentes).

> Spec ejecutable de los 5 SUTs colaborativos del cliente que forman la **capa fundacional compartida**: formateo de USDC, comparación string-math sin `parseFloat`, validación de URL params, randomness criptográfica y datos económicos del lobby. Mirror de `MATCHMAKING-WS-CONSTITUTION.md` (P4.4) y `DUEL-GAMES-CONSTITUTION.md` (P4.3).

**Versión:** 1.0
**Fecha:** 2026-05-06
**Patrón aplicado:** REWRITE-mirror (10º consecutivo). **CIERRA TDD-ROADMAP al 100%**.
**Rama:** `chore/web-auth-lobby-shared-grade-up-p5`
**SUTs cubiertos:** USDCFormatters, USDCStringMath, UrlParamValidators, CryptoRandom, LobbyTierEconomics.

---

## §1 — Identidad

`web/auth + web/lobby + web/shared/lib` es la **capa fundacional del cliente web**. No tiene custodia directa de fondos (los fondos están en `contracts/vault`), pero **es fund-flow-adjacent**: cada componente del lobby, wallet y duel consume estas primitivas. Una regresión en cualquiera de los 5 SUTs propagaría desviaciones de display monetario, decisiones de routing inválidas, o predictabilidad en randomness — todas con superficie de impacto al usuario final.

`web/auth/` está vacío en el cliente (solo `.gitkeep`): el flujo SIWE real vive en `worker/siwe` (ya en nivel A — ver `SIWE-CONSTITUTION.md`). El cliente delega autenticación al worker vía WebSocket; no hay surface auth-específica en el front-end que requiera spec ejecutable.

Las 5 propiedades cubiertas por esta constitución son:

1. **Truncation invariant** sobre format USDC (jamás redondear hacia arriba).
2. **String-math sin `parseFloat`** para comparaciones (precisión BigInt).
3. **Boundary validation** de URL params (rechazar todo lo no canónico).
4. **Bias-free randomness** vía `crypto.getRandomValues` (bounded + strict).
5. **Economic accounting** exacto en MOCK_TIERS (BigInt, sin tolerancia FP).

## §2 — Glosario

| Término | Definición |
|---|---|
| **Micro-USDC** | Unidad atómica del token: 1 USDC = `1_000_000n` micro-USDC. La representación interna `bigint` evita pérdida de precisión floating-point. |
| **Truncation invariant** | `formatUSDC(n, decimals)` nunca redondea hacia arriba — `1_005_000n → "1.00"`, no `"1.01"`. Conservador: protege contra mostrar más balance del que el usuario tiene. |
| **String-math** | Comparación y formateo de USDC vía manipulación de strings y conversión a `BigInt` — nunca `parseFloat`. Garantiza que `compareUSDC("19.30", "19.30") === 0` exactamente, no "casi 0". |
| **Rejection sampling** | Para `cryptoRandomInt(max)`: bytes ≥ `256 - (256 % max)` se descartan y se re-muestrean. Garantiza distribución uniforme sin sesgo módulo. |
| **Strict Uint32 bound** | `cryptoRandomFloat() === Uint32 / 0x100000000` siempre `< 1`, incluso para `0xFFFFFFFF`. La defensa contra el typo `/ 0xFFFFFFFF` que produciría exactamente `1.0`. |
| **Tier accounting** | `prizePool + fee === amount * 2` exacto en BigInt para los 6 tiers. La tolerancia FP del `parseFloat` permite drift ≤ 1 cent — BigInt elimina la ventana. |
| **Boundary validator** | `validate{Game,Tier,Duel}Id(raw: string | null) → number | string | null`. La frontera entre URL crudo y app routing. Garantiza que `?game=NaN&tier=99` jamás llega a `getGame`. |

## §3 — Diagrama de capas

```mermaid
flowchart TD
  URL[URL params] --> VP[UrlParamValidators<br/>validate{Game,Tier,Duel}Id]
  VP -->|null| FALLBACK[Fallback al lobby]
  VP -->|valid id| ROUTING[App routing]

  WALLET_INPUT[AmountInput] --> USM[USDCStringMath<br/>compareUSDC, isPositiveUSDC]
  USM --> BUTTON[Deposit/Withdraw button gate]

  CONTRACT_VAL[BigInt amount on-chain] --> UF[USDCFormatters<br/>formatUSDC, formatUSDCIntl]
  UF --> UI_DISPLAY[Lobby cards, Wallet header, Prize breakdown]

  ANIM_PHASE[Reveal animation] --> CR[CryptoRandom<br/>cryptoRandomInt, cryptoRandomFloat]
  CR --> ANIMATION[Visual variation]

  DOCS_ECON[docs/ECONOMY.md] --> LTE[LobbyTierEconomics<br/>MOCK_TIERS, MOCK_GAMES]
  LTE --> TIER_GRID[TierGrid.tsx]

  classDef sut fill:#e1f5ff,stroke:#0288d1,stroke-width:2px;
  class VP,USM,UF,CR,LTE sut;
```

Los 5 SUTs son **funciones/datos puros sin side effects** — la propiedad ideal para property-based testing.

## §4 — Invariantes ejecutables

### §4.1 — `USDCFormatters` (5 INV-X — incluye R1 hardening)

| ID | Garantía | Por qué importa |
|---|---|---|
| **INV-FormatUsdcNeverRoundsUp** | Para `n ≥ 0n` y `decimals ∈ {2, 6}`: `microEquiv === floor(n / scale) * scale` (igualdad estricta, no solo `≤`). | Truncation invariant — la UI nunca puede mostrar más USDC del que el usuario realmente tiene. La igualdad estricta (R1 fix) mata mutaciones constant-return que el `≤` permitía. |
| **INV-FormatUsdcNeverRoundsUpNegative** | (R1 nueva) Para `n < 0n`: `\|microEquiv\| === floor(\|n\| / scale) * scale`. La magnitud nunca crece. | Cubre el path negativo de `formatUSDC` que el invariante original ignoraba; locale-aware "round-toward-more-negative" regression detectable. |
| **INV-FormatUsdcSeams** | (R1 nueva) Para 9 valores en seams (10_000n, 1_000_000n, 1_005_000n, 999_999n, 1n, 999_999n@6dp): truncación exacta. | `numRuns: 100` sobre 10^12 BigInt range no exercise seams; tabla explícita garantiza cobertura proactiva de la regresión "round-up only at exact 1-cent boundaries". |
| **INV-FormatUsdcShape** | Para todo amount signed y `decimals ∈ {2, 6}`: output cumple `/^-?\d+\.\d{N}$/`. | Downstream code parsea split('.'); shape regression rompe `formatUSDCIntl`, locale separators y badges UI. |
| **INV-TruncateAddressStable** | Para toda dirección `0x` + 40 hex: `truncateAddress` retorna 13 chars con shape `/^0x[a-f0-9]{4}\.\.\.[a-f0-9]{4}$/` y los primeros 6 + últimos 4 chars copian del input. | Lobby cards y wallet headers asumen longitud fija para alineación visual. |

### §4.2 — `USDCStringMath` (3 INV-X)

| ID | Garantía | Por qué importa |
|---|---|---|
| **INV-CompareTrichotomy** | `compareUSDC(a, b) ∈ {-1, 0, 1}`, antisimétrica `compare(a,b) + compare(b,a) === 0` (forma suma evita el trap `Object.is(0, -0) === false` cazado en R1), reflexiva `compare(a,a) === 0`. | Callers usan `compareUSDC(...) === 1` o `<= 0` directamente; valores fuera de {-1,0,1} silenciosamente rompen el gate del botón. |
| **INV-IsPositiveAgreesCompare** | `isPositiveUSDC(s) ⇔ (independent BigInt normalization > 0n)` — la RHS NO usa `compareUSDC`, computa la normalización por separado. (R1 fix de tautología cazada por cross-model.) | La versión original `isPositiveUSDC(s) ⇔ compareUSDC(s, '0') > 0` era tautológica: ambos lados expandían a la misma expresión. Mutation kill: cero. La versión actual tiene normalización independiente y kill compareUSDC-constant-return. |
| **INV-FormatDisplayShape** | `formatUSDCDisplay(s)` cumple `/^\d+\.\d{2}$/` para toda entrada sanitizable. | Display canónico raw — assertion-based UI tests dependen del shape exacto. |

### §4.3 — `UrlParamValidators` (4 INV-X — incluye R1 hardening)

| ID | Garantía | Por qué importa |
|---|---|---|
| **INV-ValidatorsRejectNonNumeric** | Para todo string letter-only `s` (no dígitos): `validateGameId(s) === validateTierId(s) === validateDuelId(s) === null`. | Garbage URLs (`?game=abc&tier=xyz`) jamás llegan a `getGame(NaN)` con crash subsiguiente. |
| **INV-ValidatorsRejectNumericLooking** | (R1 nueva) Para 22 strings numérico-aparentes (`' '`, `' 0 '`, `'+3'`, `'1e5'`, `'1.0'`, `'01'`, `'0x5'`, `'0b101'`, `'NaN'`, etc.): los tres validadores retornan null. | El test cazó un **bug pre-existente en producción**: `Number(' ')` returns `0`, `Number(' 0 ')` returns `0`, `Number('+3')` returns `3` — todos bypaseaban los validadores naive. URL `?game=%20` rutaba silenciosamente a coin-flip. **Fix aplicado**: regex pattern check estricto antes de `Number()`. |
| **INV-ValidateTierIdRange** | `validateTierId(String(n)) === n` ⇔ `n` integer en `[1, 6]`; null en otro caso. | Tiers 1-indexed por `docs/ECONOMY.md`; tier=0 o tier=7 silenciosamente roto. |
| **INV-ValidateGameIdAgainstRegistry** | `validateGameId(String(n)) === n` ⇔ `n` integer registrado en `getGame()` (actualmente 0..4). | Plugin loader recibe ID válido o null — nunca `undefined` propagado a runtime crash. **Acoplamiento intencional**: añadir un plugin nuevo rompe el test y obliga a actualizar la constitución. |

### §4.4 — `CryptoRandom` (3 INV-X)

| ID | Garantía | Por qué importa |
|---|---|---|
| **INV-CryptoRandomIntInRange** | Para `max ∈ [1, 256]` y stream que eventualmente emite valor < limit: result `∈ [0, max)`. | Bound contract — caller espera índice válido para selección bounded. |
| **INV-CryptoRandomIntBiasFree** | Bytes ≥ `256 - (256 % max)` se descartan y re-muestrean (validado con stream determinístico [252,253,254,255,11] → 5 calls, result=5). | Sin rejection sampling, `byte % max` sesga distribución hacia índices bajos. Detectable por observador externo. |
| **INV-CryptoRandomFloatStrictBound** | Para `Uint32 === 0xFFFFFFFF`: `cryptoRandomFloat() < 1` estricto y `cryptoRandomSignedFloat() < 0.5` estricto. | Defensa off-by-one contra `Uint32 / 0xFFFFFFFF === 1.0` regression — caller de `floor(rand * N)` obtiene `N` en vez de `[0, N)`. |

### §4.5 — `LobbyTierEconomics` (2 INV-X)

| ID | Garantía | Por qué importa |
|---|---|---|
| **INV-TierFeeFormulaBigInt** | Para todo `tier ∈ MOCK_TIERS`: `fee_micro === (amount_micro * 2n * BigInt(feeBps)) / 10000n` exacto **y** `prize_micro + fee_micro === amount_micro * 2n` exacto. | El test previo usa `parseFloat` + `toBeCloseTo(., 2)`, tolerancia 1 cent. BigInt cierra la ventana — drift detectable al átomo. |
| **INV-TierIdsContiguousFrozen** | `MOCK_TIERS` y `MOCK_GAMES` frozen; `MOCK_TIERS.map(t => t.id) === [1, 2, 3, 4, 5, 6]`; amounts estrictamente ascendentes; `MOCK_GAMES.length === Object.keys(GAME_META).length`. | TierGrid.tsx y queue matchmaking asumen orden estable y set completo. Tier saltado o duplicado rompe pairing económico. |

## §5 — No-objetivos

- **Mutation testing del cliente** — diferido a P5+. La estrategia matchmaking-grade exige property tests + INV-X **antes** de Stryker. Esta constitución cubre el primer pilar; el segundo es follow-up post-roadmap.
- **Tests de UI components** (`TierCard.tsx`, `LobbyContent.tsx`, etc.) — fuera de scope. Property tests cubren la **capa lógica pura**; UI components quedan cubiertos por example tests (`*.test.tsx` con RTL). Una constitución de UI surface es trabajo aparte.
- **`shared/lib/clipboard.ts`, `motion.ts`, `toast.ts`, `cn.ts`** — side-effect (DOM/UI) o trivial wrappers (`twMerge(clsx(inputs))`). No aportan invariantes ejecutables más allá de la composición de librerías.

## §6 — Decisión de no-extracción

A diferencia de P4.2 (extracción `amount-validator.ts` desde `AmountInput.tsx`), P4.3 (extracción `duel-log-verifier.ts` desde `useDuelResultVerification.ts`), y P4.4 (extracción `ws-backoff.ts` + `ws-message-queue.ts` desde `useWebSocket.ts`), **P5 NO extrae nuevas funciones puras**. Las 5 SUTs ya son módulos puros con superficie testeable directa. El grade-up consiste en:

1. **Añadir** la capa property-based test (5 archivos `*.property.test.ts` nuevos).
2. **Añadir** la constitución (este documento).
3. **No tocar** las APIs públicas — los 64 example tests existentes siguen verdes sin modificación.

Justificación: extraer por extraer es churn. Si una función pura ya tiene la firma y el alcance correctos, el grade-up se reduce a la espec ejecutable.

## §7 — Traceability matrix

| INV-X | Source SUT | Test file | Example tests anchor |
|---|---|---|---|
| INV-FormatUsdcNeverRoundsUp | `formatUSDC` | `format.property.test.ts` | `format.test.ts` "1_005_000n → 1.00 (truncation)" |
| INV-FormatUsdcNeverRoundsUpNegative | `formatUSDC` | `format.property.test.ts` | `format.test.ts` "negative amounts: -1_500_000n → -1.50" |
| INV-FormatUsdcSeams | `formatUSDC` | `format.property.test.ts` | `format.test.ts` "1_005_000n → 1.00" + "1_999_999n → 1.99" |
| INV-FormatUsdcShape | `formatUSDC` | `format.property.test.ts` | `format.test.ts` "1_999_999n → 1.99" |
| INV-TruncateAddressStable | `truncateAddress` | `format.property.test.ts` | `format.test.ts` "standard address → 0x1234...5678" |
| INV-CompareTrichotomy | `compareUSDC` | `usdc.property.test.ts` | `usdc.test.ts` U.1, U.2, U.3 |
| INV-IsPositiveAgreesCompare | `isPositiveUSDC` | `usdc.property.test.ts` | `usdc.test.ts` U.4, U.5 |
| INV-FormatDisplayShape | `formatUSDCDisplay` | `usdc.property.test.ts` | `usdc.test.ts` U.6 |
| INV-ValidatorsRejectNonNumeric | `validate{Game,Tier,Duel}Id` | `validate-params.property.test.ts` | `validate-params.test.ts` "abc → null" tests |
| INV-ValidatorsRejectNumericLooking | `validate{Game,Tier,Duel}Id` | `validate-params.property.test.ts` | (R1 nueva — gap-fill, no example anchor; cubre el bug pre-existente) |
| INV-ValidateTierIdRange | `validateTierId` | `validate-params.property.test.ts` | `validate-params.test.ts` "0 → null", "7 → null" |
| INV-ValidateGameIdAgainstRegistry | `validateGameId` | `validate-params.property.test.ts` | `validate-params.test.ts` "99 → null" |
| INV-CryptoRandomIntInRange | `cryptoRandomInt` | `random.property.test.ts` | `random.test.ts` RN.3 |
| INV-CryptoRandomIntBiasFree | `cryptoRandomInt` | `random.property.test.ts` | (gap-fill — no example anchor) |
| INV-CryptoRandomFloatStrictBound | `cryptoRandomFloat`/`SignedFloat` | `random.property.test.ts` | `random.test.ts` RN.4, RN.5 |
| INV-TierFeeFormulaBigInt | `MOCK_TIERS` | `lobby-types.property.test.ts` | `lobby-types.test.ts` "fee matches formula" (replaces parseFloat path) |
| INV-TierIdsContiguousFrozen | `MOCK_TIERS`, `MOCK_GAMES` | `lobby-types.property.test.ts` | `lobby-types.test.ts` "covers every game" |

**Total post-R1: 17 INV-X / 17 it() blocks distribuidos sobre 5 SUTs colaborativos** (baseline 14 + 3 hardening de R1: FormatUsdcNeverRoundsUpNegative, FormatUsdcSeams, ValidatorsRejectNumericLooking).

## §8 — Decision log

1. **2026-05-06 (baseline)**: SUT enumeration. 5 SUTs identificados — USDCFormatters, USDCStringMath, UrlParamValidators, CryptoRandom, LobbyTierEconomics. `web/auth/` excluido (vacío en cliente, SIWE en worker).
2. **No-extraction policy**: a diferencia de P4.2/P4.3/P4.4, no se extrae código. Las 5 SUTs ya son superficies puras. Grade-up = añadir spec ejecutable, no refactorizar.
3. **`fc.bigInt` arbitrary**: usado para `arbMicroUsdc` con bounds `[0n, 10^12n]` (1M USDC). Ejercita el path `BigInt → string` y BigInt large-number arithmetic.
4. **Letter-only arbitrary** para `INV-ValidatorsRejectNonNumeric`: evita `fc.string().filter()` skip-budget exhaustion (P4.4 trap). `fc.stringMatching(/^[a-z!@#_-]{1,20}$/)` garantiza non-numeric sin filter.
5. **Strict Uint32 bound test pattern**: heredado de P4.4 R2-4 (Sonnet) — `vi.spyOn` + mock RNG inyecta `0xFFFFFFFF` directamente en lugar de depender del 1/2^32 de probabilidad empírica.
6. **`INV-CryptoRandomIntBiasFree` no es property-test**: es un test determinístico de stream porque bias-freedom es propiedad estructural del algoritmo, no muestral. Aceptado como INV-X siguiendo precedente P4.4 (`defaultUnitRng` strict bound deterministic).
7. **`INV-ValidateGameIdAgainstRegistry` acoplamiento intencional**: hardcoded `0..4` falla deliberadamente cuando se añade un nuevo plugin, forzando actualización de la constitución. Documentado en §4.3.
8. **BigInt-precise tier accounting**: `lobby-types.test.ts` previo usa `parseFloat + toBeCloseTo(., 2)`; el property test cierra la ventana de tolerancia. Drift de 1e-15 USDC entre `19.30` (literal) y `19.299999999...` (parseFloat result) ahora detectable.
9. **`web/auth/` skip**: documentado explícitamente en §1 — no es omisión, es decisión de scope. El SIWE auth real está cubierto por `worker/siwe` en nivel A (PR #261).
10. **R1 cross-model — bug pre-existente cazado**: `validateGameId(' ')`, `validateGameId(' 0 ')`, `validateGameId('+3')` retornaban `0`, `0`, `3` respectivamente porque `Number()` strippea whitespace y acepta `+` prefix. URL `?game=%20` rutaba silenciosamente a coin-flip. Fix: regex strict pattern (`/^(0|[1-9]\d*)$/` para gameId, `/^[1-9]\d*$/` para tier+duel) antes de `Number()`. Test que cubre la regresión: `INV-ValidatorsRejectNumericLooking` con 22 entradas-amenaza explícitas.
11. **R1 cross-model — INV-IsPositiveAgreesCompare tautología eliminada**: la versión original era `isPositiveUSDC(s) === compareUSDC(s, '0') > 0`, y `isPositiveUSDC` está implementado como exactamente esa expresión. Ambos lados expandían a la misma código path — mutation kill: cero. Fix: la RHS ahora computa una normalización BigInt INDEPENDIENTE (sanitize → split → pad) que no llama a `compareUSDC`. Cazado por code-reviewer (Sonnet, confianza 92%).
12. **R1 cross-model — INV-FormatUsdcNeverRoundsUp tightened a igualdad**: el `≤` original permitía mutaciones constant-return (`return "0.00"` PASA porque `0n ≤ amount`). Fix: igualdad estricta `microEquiv === (amount / scale) * scale`. Mata constant-return + off-by-one rounding mutations. Cazado por pr-test-analyzer (Sonnet).
13. **R1 — `MockTier`/`MockGame`/`MockStats` interfaces**: añadido `readonly` a todos los fields. `Object.freeze` es shallow — sin `readonly` en interface, `MOCK_TIERS[0].id = 999` succeeds en runtime y pasa TypeScript sin warning. Cazado por type-design-analyzer.
14. **R1 — INV-CompareTrichotomy `-0` semantic latent**: `expect(ab).toBe(-ba)` falla bajo `Object.is(0, -0) === false` cuando `ab === ba === 0`. Fix preventivo: `expect(ab + ba).toBe(0)` en forma suma. Cazado por code-reviewer (Sonnet, latent 90%).
15. **R2 NF1 — `validateDuelId` length-cap pre-existing gap**: el regex `/^[1-9]\d*$/` aceptaba arbitrariamente strings (ej. `'1'.repeat(50)`) que el backend habría rechazado como malformados. Fix: cap a 20 dígitos (`{0,19}`) — cubre uint64 max + margen. Aplica a los tres validadores; tier+game ya estaban guardados por range/registry, pero unificar el regex es enterprise-grade. Cazado por code-reviewer R2 (Sonnet, 82% importance).
16. **R2 NF2 — `INV-FormatUsdcNeverRoundsUpNegative` sign-correctness scope delegation**: el property test verifica magnitud absoluta solamente; un mutation que dropée el prefix `-` pasa el property pero falla example tests `format.test.ts`. Documentado explícitamente como SCOPE DELEGATION en el comment del test — los layers se componen: example tests fijan la surface, property test fija la magnitud algebra. Cazado por code-reviewer R2 (Sonnet, 72%).
17. **R3 polish — `validateDuelId` JSDoc precision-safety**: el comment original decía "callers downstream may use the raw string directly" sin nombrar la razón estructural. Fix: comment expandido con el dato canónico — `Number.MAX_SAFE_INTEGER` (16 dígitos) vs uint64 max (20 dígitos). Cualquier conversión a number sobre 16 dígitos pierde precisión silenciosamente. Cazado por type-design-analyzer R3 (Sonnet, 90%).
18. **R3 polish — `numericLooking` array grouping**: 25 entries planas reorganizadas en 7 grupos por bypass class (whitespace, padded, sign, scientific, decimal, leading-zero, base-prefix, underscore, sentinels, length-cap). Auditing de completitud: un reviewer puede confirmar "tenemos cobertura de hex prefix?" sin escanear 25 lineas. Cazado por code-simplifier R3.
19. **R3 polish — F9 vi.stubGlobal callback narrow type**: type-design-analyzer R3 confirmó que el narrow `(arr: Uint8Array) => Uint8Array` es PRAGMÁTICAMENTE CORRECTO — narrow form documenta exactamente qué TypedArray exercise el test path. Generic `<T extends ArrayBufferView>` sería estrictamente weaker (aceptaría any TypedArray). NO CHANGE — F9 cerrado como no-defect.

## §9 — Cómo evolucionar esta constitución

1. **Si se extrae nueva función pura desde `shared/lib`**: añadir nueva sección §4.N + traceability + entry decision log.
2. **Si se añade plugin de juego**: actualizar `INV-ValidateGameIdAgainstRegistry` con el nuevo rango `[0..N]` + entry decision log.
3. **Si se modifica MOCK_TIERS** (nuevos tiers, cambio de feeBps): actualizar `INV-TierIdsContiguousFrozen` + el property test calculará el nuevo `expectedFee` automáticamente.
4. **Si se añade UI component a lobby con surface lógica testeable**: extraer a `lobby/lib/*.ts` antes de spec; mantener constitución limpia de UI components.
5. **Mutation testing P5+**: añadir §10 con scores Stryker cuando se ejecute. Patrón P4.4 — score baseline, killers documentados, survivors funcionalmente equivalentes.
6. **Branded `ValidDuelId` (R3 deferred)**: type-design-analyzer cazó que `validateDuelId` retorna `string` erased — el invariante validado se pierde al cruzar boundary y un futuro source untrusted (WS message, localStorage) podría feedear unvalidated string al mismo channel. La fix correcta es atómica: brand en URL boundary + brand en WS Zod schema + propagar a 4 downstream props (`useDuelOnChainResolver`, `LiveDuelContent`, `SkillDuelContent`, `StuckDuelBanner`, `ChessGame`, `PongGame`, `game-reducer`). Brand-only-at-URL es half-measure que crea fricción sin safety gain. **Tracking**: cuando se introduzca un segundo source untrusted o cuando se haga un sweep de WS schemas, aplicar atómicamente — no en este PR.

## §10 — Estado del TDD-ROADMAP

Esta constitución cierra **P5 (última fila del TDD-ROADMAP)** y por extensión el roadmap completo:

| Fila | Dominios | Estado |
|---|---|---|
| P1 | `contracts/vault` (A−), `contracts/resolver`, `worker/nonce-queue`, `worker/ws-saga` | ✅ CLOSED |
| P2 | `worker/siwe`, `worker/duels`, `shared/schemas` | ✅ CLOSED |
| P3 | `worker/listener`, `worker/processor`, `worker/ws-server`, `worker/infra` | ✅ CLOSED |
| P4 | `worker/chess`, `web/wallet`, `web/duel + web/games/*`, `web/matchmaking + web/ws cliente` | ✅ CLOSED |
| **P5** | **`web/auth + web/lobby + web/shared/lib`** | **✅ CLOSED — esta constitución** |

Resta como follow-up: `contracts/deploy` (cubierto por integration, no spec TDD) y mutation testing del cliente web (Stryker, post-roadmap).

## §11 — Referencias cruzadas

- `MATCHMAKING-WS-CONSTITUTION.md` (P4.4) — mirror estructural directo.
- `DUEL-GAMES-CONSTITUTION.md` (P4.3) — patrón de extracción de SUTs (lección aprendida: aplica solo cuando hay impure code).
- `WALLET-CONSTITUTION.md` (P4.2) — primer grade-up frontend, establece patrón.
- `SIWE-CONSTITUTION.md` (P2.1) — auth real en worker, justifica skip de `web/auth/`.
- `docs/ECONOMY.md` — tabla canónica de tiers; INV-TierFeeFormulaBigInt verifica esta tabla.
