# CONSTITUCIÓN DE DUELOS

Version: 1.0  ·  Estado: ACTIVO  ·  Responsable: web/duel (VERIFIED 2026-10-05) + web/games/* (P4.3 grade-up)

> Currency: verified 2026-10-05. ✅ INV-17 rewritten: VRF games cannot tie (distinctPair guarantees). Skill chess draws emit `SkillDuelDrawDecided` event (CryptoDuelsVaultAdmin.sol:93). Added event to traceability/decision-log. Currency marker refreshed.

> Especificación ejecutable para la capa de resolución de duelos + game-resolver del
> frontend. Espejo de `CHESS-CONSTITUTION.md` y `WALLET-CONSTITUTION.md`.
> 8ª RECRITURA-espejo grade-up. Segundo dominio frontend consecutivo tras P4.2.

---

## 1. Invariantes

| ID | Nombre | SUT | Por qué |
|----|--------|-----|---------|
| INV-1 | `INV-PrizePotEqualsTwiceEntry` | DuelPrizeCalculator | El pote es simétrico — ambos jugadores aportan por igual. |
| INV-2 | `INV-PrizeFeeBoundedByPot` | DuelPrizeCalculator | `0 ≤ fee ≤ pot` — nunca supera el pote. |
| INV-3 | `INV-PrizeAccountingComplete` | DuelPrizeCalculator | `prize + fee == pot` — sin residuos, sin doble acreditación. |
| INV-4 | `INV-PrizeRangeGuards` | DuelPrizeCalculator | Entrada negativa / bps fuera de rango lanzan `RangeError`. |
| INV-5 | `INV-ResolverDeterministic` | GameResolverDeterminism | Mismo input → mismo `GameResult` (espejo del contrato). `it.each` por-resolver (3 casos). |
| INV-6 | `INV-ResolverWinnerInPlayers` | GameResolverDeterminism | `winnerId/loserId ∈ jugadores`, `winner ≠ loser`. `it.each` por-resolver (3 casos). |
| INV-7 | `INV-ResolverWellFormedShape` | GameResolverDeterminism | `winnerDisplay/loserDisplay` son strings no vacíos. `it.each` por-resolver (3 casos) + rama skill-mappers. |
| INV-8 | `INV-VerifierMismatchOnDifferentWinners` | DuelLogVerifier | La pista WS no coincide con chain → `state: 'mismatch'`, el payload es la verdad de chain. |
| INV-9 | `INV-VerifierVerifiedOnSameWinnerCaseInsensitive` | DuelLogVerifier | Igualdad con case-folded O sin pista → `state: 'verified'`. Mutación de case en body hex (R1 L3). |
| INV-10 | `INV-VerifierIgnoresIncompleteLogs` | DuelLogVerifier | Decodificaciones parciales Y wrapper con argumentos faltantes: nunca lanza (R1 F4). |
| INV-11 | `INV-VerifierFiltersUnrelatedDuelIds` | DuelLogVerifier | Logs de otros duelIds se saltan — sin filtración cross-duel. |
| INV-12 | `INV-VerifierWalksPastBadEntries` | DuelLogVerifier | Array mixto `[stale, partial, valid]` resuelve a la entrada válida + emite `onSkip` para partial-at-watched-id (R1 H2 + correcciones F3). |
| INV-13 | `INV-GameIconsFrozen` | GameRegistry | `GAME_ICONS` rechaza mutación en keys registradas Y novel (R1 F6 nombramiento honesto). |
| INV-14 | `INV-RegistryGameTypeIsPluginId` | GameRegistry | La key del registro coincide con `plugin.id` — sin drift contrato↔frontend. |
| INV-15 | `INV-RegistryIconCoverage` | GameRegistry | Cada gameType registrado tiene un icono; los tipos desconocidos usan fallback. |
| INV-16 | `INV-CoinFlipChoiceRouting` | GameResolverDeterminism | El resolver JS de coin-flip coincide con el contrato basado en índices bajo cualquier permutación de elección (R3-02 cross-model). |
| INV-17 | `INV-ChessDrawShape` | GameResolverDeterminism | Skill chess draws resolve via `SkillDuelDrawDecided` event (CryptoDuelsVaultAdmin.sol:93). VRF games (CoinFlip, Dice, HigherLower, RPS) CANNOT tie — `distinctPair` guarantees distinct values. Chess draw path: `mapChessResult` with `winner === null` and `isTie: true`, `winnerId/loserId: ''` strings. |

Total: 4 SUT / 17 INV-X / 18 bloques it() escritos (24 casos runtime contando expansión `it.each`). Actualizado tras endurecimiento enterprise-review R1+R2+R3 — se añadieron INV-VerifierWalksPastBadEntries, INV-CoinFlipChoiceRouting, INV-ChessDrawShape, `it.each` por-resolver × 3, refactor de terminal-ref-guard para que el hook cumpla con las Rules of React bajo StrictMode, más 6 tests de ejemplo nuevos (markOptimistic-monotonic, replay-no-downgrade, breadcrumb-on-partial, partial-then-valid, optimistic-permits-verified, duelId-reset).

---

## 2. SUT — DuelPrizeCalculator

Fuente: `apps/web/src/duels/lib/prize-calculator.ts` (ya es puro desde pre-P4.3).

Espejo puro de las matemáticas de premio de `CryptoDuelsVault.sol`. Firma:

```ts
calculateDuelPrize(entryAmount: bigint, feeBps: bigint): { pot, fee, prize }
```

Fórmula (BigInt, multiply-before-divide; convención del proyecto — antes «AGENTS.md §Security»):

```
pot   = entryAmount * 2
fee   = (pot * feeBps) / 10_000
prize = pot - fee
```

Range guards: `entryAmount ≥ 0`, `0 ≤ feeBps ≤ 10_000`. Ambos lanzan `RangeError`.

INV-1..4 cubren: identidad del pote, límite de fee, cierre contable, range guards.

---

## 3. SUT — GameResolverDeterminism (propiedad cross-game)

Prueba los 3 resolvers en modo VRF como un único SUT bajo invariantes cross-game comunes:

- `apps/web/src/games/coin-flip/resolver.ts::interpretResult`
- `apps/web/src/games/dice/resolver.ts::interpretResult`
- `apps/web/src/games/higher-lower/resolver.ts::interpretResult`

Todos comparten la firma `(seed, players, choices?) => GameResult`. Los mappers
de modo skill (chess `mapChessResult`, pong `mapPongResult`) están cubiertos por
la rama shape-only de `INV-ResolverWellFormedShape` — no consumen `seed`,
por lo que la comprobación de determinismo se satisface trivialmente.

INV-5..7 cubren: determinismo, integridad del espacio de direcciones, forma bien estructurada.

**Fuera de alcance** (pospuesto a P4.4 o posterior):
- Simetría: al intercambiar `players[0]` y `players[1]` se invierte el winner de forma determinista. Los resolvers actuales SÍ dependen de semántica posicional (p. ej. la rama "sin elecciones" de coin-flip usa `players[0]=CARA`), por lo que la simetría intencionalmente NO es una invariante.
- Empates VRF: `INV-WinnerFromPair` del contrato (`RESOLVER-CONSTITUTION.md`) garantiza que todos los juegos VRF (CoinFlip, Dice, HigherLower, RPS) tienen `distinctPair` → no empates posibles. No hay empate VRF que verificar en el frontend JS.

---

## 4. SUT — DuelLogVerifier (extraído)

Fuente: `apps/web/src/duels/lib/duel-log-verifier.ts` (NUEVO en P4.3).

Función pura extraída de `useDuelResultVerification.ts` para que la
prueba de cross-validación WS-vs-chain sea testeable independientemente de React/Wagmi:

```ts
extractAndVerifyDuelLog(
  logs: ReadonlyArray<DuelResolvedLog>,
  duelId: bigint,
  wsWinner: `0x${string}` | undefined,
): { state, verifiedResult } | null
```

El callback `onLogs` del hook delega en esta función y solo maneja
actualizaciones de estado + efectos colaterales de error tracking (historical: no ejecutados en el hook actual). Comportamiento preservado — verificado por los tests de ejemplo existentes en `useDuelResultVerification.test.ts`.

INV-8..11 cubren: detección de mismatches, igualdad case-insensitive, resiliencia a decodificación parcial, filtrado de duelId.

**Por qué extraer**: la prueba de propiedad sobre un hook Wagmi/React es pesada
(act, renderHook, mock de scaffold de eventos). La lógica de cross-validación en sí
es pura y se beneficia de formas de log arbitrarias — la extracción desbloquea eso.

---

## 5. SUT — GameRegistry

Fuente: `apps/web/src/games/registry.ts` (existente).

Registro de configuración estática que mapea `gameType: number` a:
- `getGame(gameType): GamePlugin | undefined` — metadata + behavior en runtime
- `getGameIcon(gameType): Icon` — icono Phosphor, con fallback por defecto

Ambos objetos backing (`REGISTRY`, `GAME_ICONS`) son `Object.freeze`-d a carga
de módulo (convención del proyecto, GGA `rules/design-quality.md`; antes «AGENTS.md
§Security»).

INV-12..14 cubren: cumplimiento de freeze, paridad key↔plugin.id, cobertura de iconos.

---

## 6. Preocupaciones cross-cutting

**Matemáticas BigInt** — convención del proyecto (`docs/product/CONVENTIONS.md`; antes
«AGENTS.md §Security»), `Number()`/`parseFloat()`/`parseInt()`
están prohibidos sobre montos USDC. `prize-calculator.ts` es exclusivamente BigInt.
Las pruebas de propiedad usan `fc.bigInt({ min, max })` acotado a rangos realistas.

**Case-folding de direcciones** — Wagmi/viem puede emitir direcciones checksummed (case mixto)
mientras los payloads WS pueden ser lowercase. Todas las comparaciones de direcciones en este
dominio usan `.toLowerCase()` antes de la igualdad.

**Defense-in-depth** — `Object.freeze` en registros, `RangeError` en guards de premios,
y saltar (no lanzar) en logs parciales se apilan para hacer esta capa robusta contra (a)
tampering de browser-DevTools y (b) glitches de decode de viem.

---

## 7. Arquitectura de tests

| Archivo | INV-X | it() | Herramienta |
|---------|-------|------|-------------|
| `apps/web/src/duels/lib/prize-calculator.property.test.ts` | 4 | 4 | fast-check 4.7 |
| `apps/web/src/games/game-resolver.property.test.ts` | 3 | 10 (3 INV × 3 resolvers vía `it.each` + 1 rama skill-mappers) | fast-check 4.7 |
| `apps/web/src/duels/lib/duel-log-verifier.property.test.ts` | 5 | 5 | fast-check 4.7 |
| `apps/web/src/games/registry.property.test.ts` | 3 | 3 | fast-check 4.7 |
| **Total** | **15** | **22** | |

`numRuns` tiene por defecto 25 por propiedad. El endurecimiento de R1 eliminó `fc.assert`
anidada en DuelLogVerifier — un solo `fc.property` en todas partes preserva la precisión
de shrinking. `fc.assert` se divide por-rama solo cuando el SUT tiene un contrato de
ramificación verdadero (p. ej. INV-VerifierIgnoresIncompleteLogs cubre
ambas ramas de partial-decode y missing-args).

Tests de propiedad puros + 3 tests de ejemplo nuevos en el hook (markOptimistic-monotonic,
replay-no-downgrade, breadcrumb-on-partial) añadidos en R1 enterprise-review.

---

## 8. Convenciones de mock

Ninguna — los 4 SUTs son funciones puras / objetos frozen. Sin fábricas `vi.mock`.

El existente `useDuelResultVerification.test.ts` (tests de ejemplo) conserva sus
declaraciones `vi.mock` para `wagmi` y `@/contracts/addresses`.
Estas no se ven afectadas por la extracción dado que la superficie del hook no cambió.

---

## 9. Matriz de trazabilidad

| INV-X | SUT | Archivo | it() | Fuente |
|-------|-----|---------|------|--------|
| INV-PrizePotEqualsTwiceEntry | DuelPrizeCalculator | `prize-calculator.property.test.ts` | INV-PrizePotEqualsTwiceEntry | `prize-calculator.ts` (fórmula pot) |
| Inv-PrizeFeeBoundedByPot | DuelPrizeCalculator | `prize-calculator.property.test.ts` | INV-PrizeFeeBoundedByPot | `prize-calculator.ts` (fórmula fee) |
| INV-PrizeAccountingComplete | DuelPrizeCalculator | `prize-calculator.property.test.ts` | INV-PrizeAccountingComplete | `prize-calculator.ts` (prize = pot - fee) |
| INV-PrizeRangeGuards | DuelPrizeCalculator | `prize-calculator.property.test.ts` | INV-PrizeRangeGuards | `prize-calculator.ts` (throws RangeError) |
| INV-ResolverDeterministic | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ResolverDeterministic (`it.each` × 3) | 3× archivos `interpretResult` |
| INV-ResolverWinnerInPlayers | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ResolverWinnerInPlayers (`it.each` × 3) | 3× archivos `interpretResult` |
| INV-ResolverWellFormedShape (vrf) | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ResolverWellFormedShape (`it.each` × 3) | 3× archivos `interpretResult` |
| INV-ResolverWellFormedShape (skill) | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ResolverWellFormedShape (skill) | `chess/resolver.ts`, `pong/resolver.ts` |
| INV-VerifierMismatchOnDifferentWinners | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierMismatchOnDifferentWinners | `duel-log-verifier.ts` (rama mismatch) |
| INV-VerifierVerifiedOnSameWinnerCaseInsensitive | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierVerifiedOnSameWinnerCaseInsensitive | `duel-log-verifier.ts` (rama verified) |
| INV-VerifierIgnoresIncompleteLogs | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierIgnoresIncompleteLogs | `duel-log-verifier.ts` (guardas `!log.args` + partial-decode) |
| INV-VerifierFiltersUnrelatedDuelIds | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierFiltersUnrelatedDuelIds | `duel-log-verifier.ts` (filtro duelId) |
| INV-VerifierWalksPastBadEntries | DuelLogVerifier | `duel-log-verifier.property.test.ts` | INV-VerifierWalksPastBadEntries | `duel-log-verifier.ts` (semántica loop `continue` + emisión onSkip) |
| INV-GameIconsFrozen | GameRegistry | `registry.property.test.ts` | INV-GameIconsFrozen | `registry.ts` (`Object.freeze(GAME_ICONS)`) |
| INV-RegistryGameTypeIsPluginId | GameRegistry | `registry.property.test.ts` | INV-RegistryGameTypeIsPluginId | `registry.ts` + `*/config.ts` |
| INV-RegistryIconCoverage | GameRegistry | `registry.property.test.ts` | INV-RegistryIconCoverage | `registry.ts` (fallback `getGameIcon`) |
| INV-CoinFlipChoiceRouting | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-CoinFlipChoiceRouting | `coin-flip/resolver.ts` (mapeo choice→winner vs contrato `_resolveCoinFlip(seed)` basado en índices) |
| INV-ChessDrawShape | GameResolverDeterminism | `game-resolver.property.test.ts` | INV-ChessDrawShape | `chess/resolver.ts:33-50` (rama winner === null) |

---

## 10. Registro de decisiones

1. **4 SUT sobre 1 monolito** — dividir por dominio (Prize / Resolver / Verifier / Registry) mantiene cada propiedad bajo 200 LoC y alinea con el patrón matchmaking-grade.

2. **Extracción de DuelLogVerifier** — mover la comparación WS-vs-chain fuera del hook desbloquea pruebas de propiedad sobre formas de log arbitrarias (incl. decodificaciones parciales) sin scaffold React/Wagmi. El hook conserva sus tests de ejemplo existentes; comportamiento preservado.

3. **3 resolvers VRF como un SUT cross-game** — comparten la misma firma y contrato; combinarlos en `fc.constantFrom(...VRF_RESOLVERS)` permite que una prueba de propiedad cubra los tres con 25 numRuns cada uno, en lugar de duplicar el cuerpo de propiedad por resolver.

4. **Mappers de skill en rama shape-only** — chess y pong no consumen un seed VRF; incluirlos en la propiedad cross-game forzaría ramas condicionales. Dividir el bloque it() (uno para resolvers VRF, otro para mappers de skill) mantiene cada preocupación legible.

5. **Sin invariante de simetría** — la rama "sin elecciones" de coin-flip hardcodea `players[0]=CARA`. Añadir una invariante de simetría fallaría o forzaría lógica condicional por nombre de resolver; fuera de alcance para P4.3.

6. **Range guards como RangeError, no return-null** — el calculator es un espejo frontend de matemáticas de contrato; lanzar sobre entrada negativa / bps fuera de rango evita que la basura se propague a la UI. La validación del payload WS es responsabilidad del upstream.

7. **Sonda de Object.freeze vía throw de mutación** — `Object.isFrozen()` devuelve true en el wrapper, pero la prueba de propiedad también sonda que la mutación lanza bajo modo estricto (scope de módulo ES). Defense-in-depth contra una regresión que intercambie freeze por literal de objeto plano.

8. **Case-folding de direcciones en el verifier** — Wagmi/viem puede emitir direcciones checksummed; los payloads WS pueden ser lowercase. El case-folding antes de la igualdad es la comparación canónica. Las pruebas de propiedad fuerzan que el caso wsWinner difiera del winner de chain para fijarlo.

9. **Skip-no-throw en decodificaciones parciales** — el callback `onLogs` del hook se ejecuta dentro de la suscripción de eventos de Wagmi; lanzar permitiría que el silent catch de viem absorba el fallo y la UI se quedaría congelada. Retornar `null` del verifier propaga "no decision" limpiamente.

10. **Fallback de icono de registro documentado** — `getGameIcon(unknownGt)` hace fallback a `CoinVertical`. La prueba de propiedad fija esto explícitamente para que una regresión que devuelva `undefined` dispare una violación a nivel de TypeScript en los sitios de consumo.

11. **Sin pruebas de mutación en P4.3** — integración de Stryker pospuesta. Los 4 SUT puros son lo suficientemente simples para que las pruebas de propiedad + branch coverage (incl. range guards) se aproximen al límite de kill de mutación.

12. **PongPhysics fuera de alcance** — el simulador de física es un componente de juego en tiempo real, no un resolver puro. Su determinismo es testeable pero pesado (estado frame-by-frame). Posponer a un futuro grade-up si es necesario.

13. **Corrección TYPE-CC R1 enterprise-review** — el hook original mantenía dos slots `useState` (`state` + `verifiedResult: VerifiedResult | null`), permitiendo combinaciones imposibles como `state: 'verified' & verifiedResult: null` o `state: 'pending' & verifiedResult: stale`. Se refactorizó a un único `VerificationState` discriminated union (`{ kind: 'pending' | 'optimistic' | 'verified' | 'mismatch'; verifiedResult? }`) — los estados imposibles ahora son irrepresentables. El hook no se consume en producción aún (solo por su test de ejemplo), así que el cambio de API no es breaking.

14. **Transiciones monótonas R1 (F1, F2)** — `markOptimistic` y `onLogs` usan `setState((prev) => ...)` funcional para que los estados terminal (`verified`, `mismatch`) sean absorbing. Previene dos modos de fallo reales: (a) re-render del padre con `markOptimistic` obsoleto que regresa el estado de verdad de chain, (b) replay de reconexión de websocket que reenvía un log de matching benigno sobre un estado `mismatch) error tracking fatal (registro histórico de review). Dos tests de ejemplo nuevos fijan esto.

15. **Observabilidad de partial-decode R1 (F3)** — el verifier ahora acepta un callback `onSkip` opcional que expone `SkipEvent`s estructurados para `missing-args` y `partial-decode` EN el watched duelId. El hook reenvía estos a error tracking como breadcrumbs de nivel warning (registro histórico de review). Los logs de otros duelIds se filtran silenciosamente (no son anomalías). Un test de ejemplo nuevo fija la ruta del breadcrumb.

16. **Guarda missing-args R1 (F4)** — `DuelResolvedLog.args` es ahora opcional (`args?:`). El verifier guarda `if (!log.args) continue` antes de leer `args.duelId`. Se defiende contra versiones de viem donde la falla de decodificación completa produce un log sin wrapper de args. La prueba de propiedad ejercita esta rama.

17. **Walk-past-bad-entries R1 (H2)** — se añadió INV-VerifierWalksPastBadEntries: se alimentan arrays mixtos `[stale, partial, valid]` y se asienta que el verifier resuelve desde la entrada válida mientras emite un `onSkip` para el partial-at-watched-id. Cierra la brecha que una regresión `continue → return null` se colaría por las 4 propiedades de log único.

18. **Eliminación de nested-`fc.assert` R1 (H1)** — se aplanaron todas las propiedades en `duel-log-verifier.property.test.ts` a llamadas `fc.property` únicas. El patrón anidado previo perdía precisión de shrinking para la propiedad interior; ante un fallo real, el reproductor bisecado sería inútil. INV-VerifierIgnoresIncompleteLogs es el único lugar que conserva 2 llamadas `fc.assert` externas — cubren dos ramas estructuralmente distintas (partial-decode vs missing-args) y cada una mantiene su propio shrinker.

19. **Per-resolver `it.each` R1 (M3)** — las INV-X de game-resolver cambiaron de `fc.constantFrom(...VRF_RESOLVERS)` a `it.each(VRF_RESOLVERS)`. Aislamiento de fallos: una regresión en `dice` falla solo su caso, no los tres. La cantidad de tests creció de 4 a 10 it() (3 INV × 3 resolvers + 1 rama skill-mappers).

20. **Mutación de case en body hex R1 (L3)** — case-mutation en INV-VerifierVerifiedOnSameWinnerCaseInsensitive ahora usa `\`0x${chainWinner.slice(2).toUpperCase()}\`` (preserva el prefijo `0x`), coincidiendo con el output checksum de Wagmi/viem real. `chainWinner.toUpperCase()` previo producía `"0X..."` (prefijo en mayúsculas) que ninguna ruta real emite.

21. **Refactor Rules-of-React R2 (FN-R2-01 CRITICAL)** — la corrección de R1 usaba `setState((prev) => ...)` funcional con efectos colaterales de error tracking DENTRO del updater (registro histórico de review). Bajo React 19 + Next.js 16 StrictMode (por defecto), cada invocación no-terminal de `onLogs` dispararía `errorReport.captureMessage(level: "fatal")` DOS VECES (registro histórico de review) por cada mismatch real — duplicando la telemetría más crítica de seguridad. Se refactorizó a: (a) guard de estado terminal con `useRef` fuera del render de React, (b) decode + efectos colaterales de error tracking FUERA de setState, (c) setState llamado no-funcional con el nuevo valor de estado. La actualización funcional se retiene SOLO en `markOptimistic` porque no tiene efectos colaterales.

22. **Observabilidad de duel-no-relacionados R2 (FN-R2-07)** — el verifier ahora emite `SkipEvent` con `reason: 'unrelated-duel'` y el `duelId` DEL LOG (no el watched id) para logs cross-duel. Antes se filtraban silenciosamente, dejando el guard `skip.duelId !== duelId` del hook inalcanzable. Ahora el guard es significativo: los callers pueden elegir exponer los intentos de filtración cross-duel al sistema de error tracking como una señal más fuerte que el `continue` silencioso. INV-VerifierWalksPastBadEntries ahora asienta AMBAS emisiones de skip events (unrelated-duel + partial-decode) correctamente.

23. **numRuns 25→50 en propiedades aplanadas H1 R2 (FN-R2-05)** — el `fc.assert(... { numRuns: 10 }, fc.assert(... { numRuns: 5 }))` anidado previo a R1 ejecutaba 50 combinaciones efectivas. El aplanamiento H1 de R1 preservó shrinking pero redujo silenciosamente la cobertura a 25. R2 eleva las 3 propiedades afectadas a `numRuns: 50` para mantener el presupuesto de cobertura original.

24. **Escenarios discriminatorios de test R2 (FN-R2-02 + FN-R2-06)** — se añadieron los tests de ejemplo `partial-then-valid` y `optimistic-permits-verified`. El test original `replay-no-downgrade` podía pasar bajo una regresión como "early-return en cualquier estado no-pending". Los tests nuevos prueban progreso forward (pending → optimistic → verified) y partial-decode-does-not-freeze de forma independiente. El test de breadcrumb ahora asienta `toHaveBeenCalledTimes(1)` para captar regresiones de double-fire de StrictMode.

25. **Cross-model adversarial R3 (Sonnet) — reset de duelId (R3-01 HIGH)** — `terminalRef` nunca se reseteaba cuando `duelId` cambiaba. Duelos secuenciales en una sesión tendrían los eventos de chain del segundo+ duel bloqueados silenciosamente → congelamiento de UI en estado terminal obsoleto. Adyacente a seguridad de fondos. Se añadió reset con `useEffect(() => { terminalRef.current = false; setState(PENDING); }, [duelId])` + test de ejemplo dedicado. Hallazgo cross-model que las rondas Opus previas pasaron por alto.

26. **Cross-model adversarial R3 (Sonnet) — paridad de coin-flip (R3-02 HIGH)** — las propiedades de game-resolver originales siempre asignaban `{players[0]: CARA, players[1]: CRUZ}`. El contrato `_resolveCoinFlip(seed)` es BASEADO EN ÍNDICES (devuelve players[0] cuando seed%2==0); el resolver JS es BASEADO EN ELECCIÓN. La asignación fija enmascaraba cualquier divergencia de paridad bajo permutación de elección. Se añadió `INV-CoinFlipChoiceRouting` que prueba ambas permutaciones y asienta que el winner JS coincide con la side-equals-seed%2 del contrato.

27. **Cross-model adversarial R3 (Sonnet) — drift de cap feeBps (R3-03 MEDIUM)** — `prize-calculator.ts` aceptaba `feeBps ≤ 10_000` (100%); el cap duro del contrato es `MAX_FEE_BPS = 1_000` (10%, `CryptoDuelsVault.sol#39`). Los arbitraries de propiedad estaban ejerciendo valores que el contrato físicamente no emitía — prueba de paridad vacua. Se ajustó el guard JS a `≤ MAX_FEE_BPS = 1_000n`, se exportó la constante, se espejó en los arbitraries. El test de ejemplo existente elevó los casos de límite.

28. **Cross-model adversarial R3 (Sonnet) — rama draw de chess (R3-04 MEDIUM)** — la rama `mapChessResult(winner=null, ..., 'draw'|'stalemate')` no estaba cubierta ni por los tests de ejemplo existentes NI por las pruebas de propiedad nuevas (solo decisivos). Se añadió `INV-ChessDrawShape` para fijar el contrato de draw: `winnerId/loserId === ''`, `isTie === true`, strings de display no vacíos.

29. **Simplificador R3 — helper `makeChoices`** — se extrajo de 3 bloques ternarios en `game-resolver.property.test.ts` (hallazgo LOW del code-simplifier). Centraliza el cast `Record<\`0x${string}\`, string>` en un solo lugar. No-regresión verificada — 10/10 casos it.each pasan.

30. **INV-17: Eliminación de empates VRF (2026-10-05, FIX 2)** — `distinctPair` garantiza valores distintos para todos los juegos VRF (CoinFlip, Dice, HigherLower, RPS). No hay `isTie:true` en resolvers VRF. Chess draw se resuelve via `SkillDuelDrawDecided` event (CryptoDuelsVaultAdmin.sol:93) emitido por el vault admin. La invariante `INV-ChessDrawShape` se actualizó para reflejar: solo chess (skill game) tiene rama draw; los juegos VRF no pueden empatar nunca. El evento se añadió a la sección de trazabilidad.

---

## 11. Glosario

- **VRF resolver** — Función pura `(seed, players, choices?) => GameResult` para juegos cuyo resultado es determinado por la aleatoriedad on-chain (coin-flip, dice, higher-lower).
- **Skill mapper** — Función pura que formatea un resultado determinado por el backend en un `GameResult` (chess, pong). Sin `seed` consumido.
- **UX Optimista** — La UI muestra el estado derivado de WS antes de la confirmación de chain; `useDuelResultVerification` hace cross-validación y degrada a mismatch si hay desacuerdo.
- **Decodificación parcial** — viem devuelve un log con algunos campos `args` en `undefined` cuando hay una incompatibilidad parcial de ABI/firma de evento. El verifier DEBE saltar en vez de lanzar.
- **Case-folding** — Poner en lowercase ambos lados antes de la igualdad. Canónico para direcciones EVM.
- **REWRITE-mirror** — Patrón: documento de constitución + N pruebas de propiedad sobre SUT colaborativos, que espeja una constitución existente. P4.3 espeja P4.2 / P4.1 / P3.4.
---

## Nota de verificación (2026-11-01)

Este documento describe el camino del azar (VRF + `GameResolver`) y los mappers de habilidad por separado. Lo que cambió y conviene fijar:

- Azar: `_fulfillRandomSeed(reqHash, randomSeed)` → `_resolveDuelWithSeed` → `IGameResolver.resolve(gameType, seed)` (`pure`, determinista). `GameResolverDeterminism` sigue siendo la propiedad que lo cubre.
- Habilidad: `settleSkillDuel(duelId, winner, replayHash, attestation)`, con firma EIP-712 verificada contra `ATTESTOR_ROLE`; el seed solo se guarda para desempatar.
- Ambos caminos liquidan por `_settleDuel` (mismo cálculo de premio y comisión) pero **no** emiten el mismo evento: `DuelResolved` en azar, `SkillDuelResolved` en habilidad. Un índice que solo escuche `DuelResolved` se pierde la mitad.
