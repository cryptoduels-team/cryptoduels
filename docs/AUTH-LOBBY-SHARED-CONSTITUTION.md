# AUTH-LOBBY-SHARED-CONSTITUTION — `web/auth + web/lobby + web/shared/lib`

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

### §4.1 — `USDCFormatters` (3 INV-X)

| ID | Garantía | Por qué importa |
|---|---|---|
| **INV-FormatUsdcNeverRoundsUp** | Para `n ≥ 0n` y `decimals ∈ {2, 6}`: reconstituido `formatUSDC(n, decimals) * 10^(6-decimals) ≤ n`. | Truncation invariant — la UI nunca puede mostrar más USDC del que el usuario realmente tiene. Un round-up llevaría a que el usuario intente apostar exactamente lo que ve y obtenga revert. |
| **INV-FormatUsdcShape** | Para todo amount signed y `decimals ∈ {2, 6}`: output cumple `/^-?\d+\.\d{N}$/`. | Downstream code parsea split('.'); shape regression rompe `formatUSDCIntl`, locale separators y badges UI. |
| **INV-TruncateAddressStable** | Para toda dirección `0x` + 40 hex: `truncateAddress` retorna 13 chars con shape `/^0x[a-f0-9]{4}\.\.\.[a-f0-9]{4}$/` y los primeros 6 + últimos 4 chars copian del input. | Lobby cards y wallet headers asumen longitud fija para alineación visual. |

### §4.2 — `USDCStringMath` (3 INV-X)

| ID | Garantía | Por qué importa |
|---|---|---|
| **INV-CompareTrichotomy** | `compareUSDC(a, b) ∈ {-1, 0, 1}`, antisimétrica `compare(a,b) === -compare(b,a)`, reflexiva `compare(a,a) === 0`. | Callers usan `compareUSDC(...) === 1` o `<= 0` directamente; valores fuera de {-1,0,1} silenciosamente rompen el gate del botón. |
| **INV-IsPositiveAgreesCompare** | `isPositiveUSDC(s) ⇔ compareUSDC(s, '0') > 0` para todo string s. | Las dos funciones gate los mismos botones — divergencia produce UX inconsistente con on-chain reality. |
| **INV-FormatDisplayShape** | `formatUSDCDisplay(s)` cumple `/^\d+\.\d{2}$/` para toda entrada sanitizable. | Display canónico raw — assertion-based UI tests dependen del shape exacto. |

### §4.3 — `UrlParamValidators` (3 INV-X)

| ID | Garantía | Por qué importa |
|---|---|---|
| **INV-ValidatorsRejectNonNumeric** | Para todo string no numérico s: `validateGameId(s) === validateTierId(s) === validateDuelId(s) === null`. | Garbage URLs (`?game=abc&tier=xyz`) jamás llegan a `getGame(NaN)` con crash subsiguiente. |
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
| INV-FormatUsdcShape | `formatUSDC` | `format.property.test.ts` | `format.test.ts` "1_999_999n → 1.99" |
| INV-TruncateAddressStable | `truncateAddress` | `format.property.test.ts` | `format.test.ts` "standard address → 0x1234...5678" |
| INV-CompareTrichotomy | `compareUSDC` | `usdc.property.test.ts` | `usdc.test.ts` U.1, U.2, U.3 |
| INV-IsPositiveAgreesCompare | `isPositiveUSDC` | `usdc.property.test.ts` | `usdc.test.ts` U.4, U.5 |
| INV-FormatDisplayShape | `formatUSDCDisplay` | `usdc.property.test.ts` | `usdc.test.ts` U.6 |
| INV-ValidatorsRejectNonNumeric | `validate{Game,Tier,Duel}Id` | `validate-params.property.test.ts` | `validate-params.test.ts` "abc → null" tests |
| INV-ValidateTierIdRange | `validateTierId` | `validate-params.property.test.ts` | `validate-params.test.ts` "0 → null", "7 → null" |
| INV-ValidateGameIdAgainstRegistry | `validateGameId` | `validate-params.property.test.ts` | `validate-params.test.ts` "99 → null" |
| INV-CryptoRandomIntInRange | `cryptoRandomInt` | `random.property.test.ts` | `random.test.ts` RN.3 |
| INV-CryptoRandomIntBiasFree | `cryptoRandomInt` | `random.property.test.ts` | (gap-fill — no example anchor) |
| INV-CryptoRandomFloatStrictBound | `cryptoRandomFloat`/`SignedFloat` | `random.property.test.ts` | `random.test.ts` RN.4, RN.5 |
| INV-TierFeeFormulaBigInt | `MOCK_TIERS` | `lobby-types.property.test.ts` | `lobby-types.test.ts` "fee matches formula" (replaces parseFloat path) |
| INV-TierIdsContiguousFrozen | `MOCK_TIERS`, `MOCK_GAMES` | `lobby-types.property.test.ts` | `lobby-types.test.ts` "covers every game" |

**Total: 14 INV-X / 14 it() blocks distribuidos sobre 5 SUTs colaborativos.**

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

## §9 — Cómo evolucionar esta constitución

1. **Si se extrae nueva función pura desde `shared/lib`**: añadir nueva sección §4.N + traceability + entry decision log.
2. **Si se añade plugin de juego**: actualizar `INV-ValidateGameIdAgainstRegistry` con el nuevo rango `[0..N]` + entry decision log.
3. **Si se modifica MOCK_TIERS** (nuevos tiers, cambio de feeBps): actualizar `INV-TierIdsContiguousFrozen` + el property test calculará el nuevo `expectedFee` automáticamente.
4. **Si se añade UI component a lobby con surface lógica testeable**: extraer a `lobby/lib/*.ts` antes de spec; mantener constitución limpia de UI components.
5. **Mutation testing P5+**: añadir §10 con scores Stryker cuando se ejecute. Patrón P4.4 — score baseline, killers documentados, survivors funcionalmente equivalentes.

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
