# Skills verify remediation — VIOL y NOT_IMPL de los 10 grupos

Fuente del inventario: `.pi/automations/verify-reports/verify-{backend,blockchain,design,devops,frontend,games,patterns,security,testing,web3}.md` (tras los merges de #1713–#1729). Clasificación acordada con el director: proceder con todas las VIOL y NOT_IMPL, en PRs pequeños, verificables sin falsos positivos, **omitiendo CI y herramientas externas**.

## Specs

- S1: "toca proceder con todas esas VIOL y NOT_IMPL de cada grupo, en un PR o varios, según proceda."
- S2: "Lo mejor es ir en pequeñas partes para ir con detalle en cada sección".
- S3: "es importante revisar los docs según proceda por relación de la tarea para estar al tanto de la fuente de verdad".
- S4: "aplicar mejores prácticas y estándares de 2026 para resolver".
- S5: "cada cambio debe ser completamente verificable. Sin falsos positivos."
- S6: "omite temas de CI o herramientas externas".

## Tasks

Cada tarea = un PR pequeño. Ruta: delegada a `gentle-ai-worker` (una a la vez, task mode).

| ID | Specs | Unidad | Ruta | Commit |
|---|---|---|---|---|
| T1 ✅ | S1,S4,S5 | **Deps**: ws 8.22.2→^8.23.0 + opción `maxPendingAutoPongs` en `ws/server.ts`; effect 4.1.2→^4.1.3. Cierra DRIFT×2 (backend) y NOT_IMPL ws de security/web3 | worker | PR #1731 (slice 1) |
| T2 ✅ | S1,S5 | **Frontend bugs reales**: `TransactionList.tsx` mezclar `coreRowModelsFeature`; `<Suspense>` en `useSearchParams()` de `LobbyContentInner.tsx:146` y `DuelContent.tsx:75`; borrar `apps/web/public/manifest.json` (duplicado de `app/manifest.ts`) | web | PR #1731 (slice 1) |
| T3 ✅ | S1,S4,S5 | **Web3**: `prefetchQuery`→`queryClient.query().catch(noop)` en 3 páginas (wallet/lobby/history); RNS resolver → direcciones reales (mainnet `0xadb077d2…`, Saigon `0x803c459d…` — verificar contra doc oficial Ronin) viviendo en `packages/shared/src/constants/addresses.ts` y consumidas por `rns.ts`; SIWE `version === '1'` en `worker/src/auth/siwe.ts`; `blockTag: 'safe'` en `useDuelResultVerification` | web+worker+shared | PR #1731 (slice 1) |
| T4 ✅ | S1,S4,S5 | **Worker debt**: serialize-once en `stats-broadcaster.ts` (usar ruta `notifyPlayers`); TTL (PEXPIRE) en `GCRA_LUA` de `rate-limit-gateway.ts`; `XADD … MAXLEN ~` en `outbox.ts`; `enqueue(id, execute, gasParams/inflightMeta)` en `nonce-queue.ts`. **Leer antes**: `docs/product/REDIS-KEYSPACE.md` (normativa: clase de durabilidad de cada clave) + constituciones WS-SERVER/NONCE-QUEUE/MATCHMAKING | worker | — |
| T5 ✅ | S1,S5 | **Capa skills (falsos positivos de reglas)**: `no-h-screen` anclar regex `(?<!min-)h-screen`; `no-hardcoded-hex` no casar `rgba()` + tokenizar `GameCard.tsx:60` a `var(--shadow-inner)`; `gsap-not-framer-marketing` acotar a scrolltelling; `anti-env-in-cache` checker estructural (script node); `config-bundle-script` retarget a `TARGET_KB_PER_ROUTE`. Re-ejecutar gates `validate:skills` + `check:rules` y re-verificar: 0 falsos positivos | skills | slice 2 (misma rama) |
| T6 ✅ | S1,S5 | **Docs**: `docs/compliance.md` C5 — añadir plazo RGPD de 1 mes y canal SRP; actualizar fecha de índice en `docs/README.md` **en el mismo commit** | docs | slice 2 (misma rama) |
| T7 ✅ | S1,S4,S5 | **Tests 2026 (adiciones baratas)**: `userEvent.setup()`; aserciones ARIA `getByRole`; `vi.mock('next/navigation')` donde aplique; `bound(` en fuzz Foundry; literal 6 decimales USDC en fuzz. Solo donde existe test que tocar — nada nuevo artificial | tests | slice 2 (misma rama) |
| T8 | S1,S6 | **Clasificación D/E** (abajo) documentada — sin código; es parte de este documento | — | este doc |

## Clasificación D — estacionados (patrón sin caso de uso; implementarlo sería código artificial)

Los propios reportes lo dicen: "una regla sin implementación es cobertura futura, no defecto".

- frontend 56 NOT_IMPL: familia GSAP config/utils (23 — se activan cuando haya uso medido que lo justifique), core-web-vitals restantes (preload LCP/image-sizes se evalúan con T2 si tocan la landing), next-cache (8 — `cacheComponents` está OFF por decisión), react-doctor/sileo/tanstack menores.
- design 5 NOT_IMPL: patrones de accesibilidad/landing sin grep posible (necesitan llm-eval o feature futura).
- web3: `RnsAddressInput` (feature nueva — decisión de producto), `no-use-rns-address-owner` (evitado a propósito), ws-version (cubierto por T1).
- devops: `trackEvent` analytics (decisión de producto: qué eventos y dónde), invariant-check monitor (follow-up propio declarado por el reporte).
- testing: pins e2e/axe (desajuste de regla, no de código — se retargetean en la próxima run de verify), vrf-mock Foundry (mock existe en hardhat, no en foundry).

## Clasificación E — excluidos por el director (S6: CI / herramientas externas)

Lighthouse CI (`lighthouserc.cjs` huérfano queda como está), OIDC en workflows, Socket.dev, CertiK, OZ Monitor, Slither upgradeability en pipeline, code-freeze (procedimiento), `@vercel/flags`, fast-check WS completo y multi-instance rate-limit (evaluados para follow-up: tamaño > "pequeña parte"; registrar si el director los quiere).

## Log

- L1 (2026-11-18, director): "toca proceder con todas esas VIOL y NOT_IMPL de cada grupo, en un PR o varios, según proceda. Lo mejor es ir en pequeñas partes para ir con detalle en cada sección, y previamente que armes un odd-tasks (hazlo). Para resolver, es importante revisar los docs según proceda por relación de la tarea para estar al tanto de la fuente de verdad, y aplicar mejores prácticas y estándares de 2026 para resolver. Procede. Y cada cambio debe ser completamente verificable. Sin falsos positivos. Eso sí, omite temas de CI o herramientas externas".
- L2 (2026-11-18): merges de #1713–#1729 ejecutados por el director antes de este documento; inventario leído de los verify-reports mergeados.
- L4 (2026-11-19): T5 (6 reglas afinadas con prueba BEFORE/AFTER; taste-skill/no-h-screen recibió el mismo lookbehind; duplicate-manifest ahora expectedAbsent), T6 (C5 CRA con plazo de 1 mes + canal SRP ENISA), T7 (17 fireEvent→userEvent + 3 getByRole; skips con evidencia: bound() ya es patrón de casa, USDC ya literal 6 decimales, 19 archivos ya mockean next/navigation). Slice 2 = PR #1732.
- L3 (2026-11-19): T1–T4 completados y commiteados en fix/skills-verify-remediation (7 commits, ~612 líneas); límite de rodada a las ~400 líneas → **PR #1731** (slice 1). T5–T7 continúan en la misma rama para slice 2. Nota: T2 hallazgo useSearchParams/Suspense era falso positivo (wraps ya existían); T4 nonce-queue queda deuda documentada (constitución §13).
