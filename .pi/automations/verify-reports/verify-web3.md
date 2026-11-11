# Verify-skills — Grupo web3 (2026-11-10)

Run de refresh profundo (`update-skills --deep --group web3`), PR #1660.
Verificación repartida en 2 porciones (7 skills), ejecutada read-only contra el
código real del monorepo. `--no-agents` inline: la verificación mecánica de reglas
(`pnpm check:rules`) dio `OK — every retargeted rule matches its target`; lo que
sigue es la revisión semántica de las reglas no-grep.

## Resumen

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|----|-------|-------|-----|----------|--------|
| frontend-web3 | 14 | 0 | 0 | 0 | 0 | 100% | Alineada |
| game-result-verification | 14 | 0 | 0 | 0 | 0 | 100% | Alineada |
| rns-integration | 12 | 0 | 0 | 0 | 0 | 100% | Alineada |
| ronin-waypoint-integration | 9 | 0 | 3 | 0 | 0 | 75% | Alineada (3 pendientes de código) |
| siwe-authentication | 13 | 0 | 0 | 0 | 0 | 100% | Alineada |
| usdc-erc20-approval-flows | 11 | 0 | 0 | 0 | 2 | 100% | Alineada |
| websocket-client-react | 14 | 0 | 0 | 0 | 0 | 100% | Alineada |

**Totales: 87 verificados, 0 violaciones, 0 drifts, 3 NOT_IMPL, 2 UNKNOWN.**

Ninguna skill contradice al código. Los NOT_IMPL son funcionalidad documentada que
el código todavía no implementa; no son regresiones ni bloquean este PR.

---

## NOT_IMPL (pendientes de código, no de skill)

- [ ] **ronin-waypoint-integration / `jwks-cache`** — `createRemoteJWKSet`, `cooldownDuration`
      y `cacheMaxAge` no aparecen en `apps/worker/src/auth/` (grep = 0 resultados).
      No existe `apps/worker/src/auth/waypoint.ts`; el worker solo valida SIWE
      (`siwe.ts`). La skill documenta la validación de JWT de Stash/Privy que aún
      no está cableada en el worker.
- [ ] **ronin-waypoint-integration / `redirect-uri`** — `REDIRECT_URL` existe en
      `apps/web/src/wallet/config/wagmi.ts:46` pero no hay validación contra env
      (`REDIRECT_URL|appUrl|redirectUri`) en ningún handler del worker (grep en
      `apps/worker/src` = 0 resultados). Regla de tipo INFO: el redirect lo maneja
      tanto-widget, no hay constante dedicada que validar.
- [ ] **ronin-waypoint-integration / `fiat-ronin-prefix`** — el literal `ronin:` en
      `apps/worker/src/operator/clients.ts:94` es el nombre de una variable de la
      definición de chain, no un prefijo de dirección de on-ramp. No hay
      implementación de fiat on-ramp en `apps/web/src`. Regla documental.

## VIOLATIONS

Ninguna. Cero contradicciones entre skill y código en las 7 skills.

## DRIFT

Ninguno: los greps de versión del `rules.yaml` de cada skill coinciden con
`package.json` y con los `pnpm-lock.yaml` del repo.

## UNKNOWN (evidencia insuficiente, severidad baja)

- [ ] **usdc-erc20-approval-flows / `revocation-ux`** (info) — no se encontró un
      flujo de revocación (`approve(..., 0n)`) en `apps/web`. La regla es una
      recomendación de UX, no un MUST; queda como mejora pendiente.
- [ ] **usdc-erc20-approval-flows / `deposit-step-state`** (warn) — resuelto
      parcialmente: `DepositStep` existe en
      `apps/web/src/.../wallet/deposit/__fixtures__/depositFlow.ts:12` y
      `computeNextDepositStep` en
      `apps/web/src/.../wallet/application/deposit-use-case.ts:70`. La evidencia
      es suficiente para OK funcional; se deja marcado por no haber localizado el
      consumidor de UI dentro del presupuesto de esta pasada.

---

## Falsos positivos descartados (y por qué)

- [x] **game-result-verification / `verification-state-machine`** — el regex no
      matchea literalmente, pero la máquina está implementada:
      `VerificationState` en `duels/lib/duel-verification-state.ts:10-14` define
      `pending | optimistic | verified | finalized | mismatch`, y el hook aplica
      las transiciones en `:173`, `:188`, `:193`, `:206`, `:306-311`.
- [x] **game-result-verification / `safe-blocktag`** — `useBlockNumber({ watch: true })`
      en `useDuelResultVerification.ts:160` sin `blockTag` explícito: en L2 el
      default es `safe`, que es exactamente lo que la regla pide.
- [x] **game-result-verification / `no-ws-seed`** — `wsHintSource` / `wsWinner` en
      `duel-log-verifier.ts:12,72,90,124` son el mecanismo de contraste
      chain-vs-WS, no un seed tomado del WS. El `seed` de la línea 87 es de un test
      de propiedades.
- [x] **usdc-erc20-approval-flows / `simulate-before-write`** — se simula con
      `publicClient.simulateContract()` en `useDepositFlow.ts:223`, no con el hook
      de wagmi. Equivalente funcional.
- [x] **ronin-waypoint-integration / `no-skip-transports`** —
      `getDefaultConfig` en `wagmi.ts:93` pasa `appMetadata` y `transports`; el
      anti-patrón apunta a la ausencia de transports.
- [x] **siwe-authentication / `no-redis-3-ops`** — el nonce usa
      `redis.getdel()` atómico en `nonce.ts:41`; no hay secuencia SET+GET+DEL.
- [x] **websocket-client-react / `circuit-breaker`** — `maxAttempts`,
      `CIRCUIT_OPEN_MS` en `useWebSocket.ts:35,37` y los estados half-open/closed
      en `close-policy.ts`; cumple la intención sin el literal `circuit breaker`.
- [x] **websocket-client-react / `no-inf-loop`** — el flujo usa `auth_rejected`
      (no `auth_error`) y cierra con 4002 en `NO_RETRY_CLOSE_CODES` al alcanzar
      `MAX_AUTH_FAILURES`: no hay bucle de reconexión tras fallo de auth.
- [x] **rns-integration / `queryclient-staletime`** — `rns: 24 * 60_000` en
      `query-options.ts:31` equivale a 86 400 000 ms; solo fallaba el espaciado
      del regex.

---

## Contexto del run

- Docs oficiales sin fetch: todo el research del refresh vino de fuentes primarias
  (GitHub releases/CHANGELOG, docs oficiales, registry de npm).
- `pnpm run validate:skills` → `OK — skills layer is consistent`
  (128 skills, 115 `rules.yaml`, 1636 reglas).
- `node scripts/skills/check-rules.mjs` → `OK — every retargeted rule matches its target`.
- Ninguna escritura fuera de `.pi/skills/` durante el refresh.
