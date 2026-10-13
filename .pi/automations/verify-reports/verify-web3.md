# Verify-skills — Grupo web3 (2026-10-13)

Run: automatización `[A] Skills — web3` (deep refresh semanal), rama `cryptoduels-team/auto-a-skills-web3-run-7-20261013T0611`.
Método: 2 sub-agentes verify-skills inline (`--no-agents`), read-only, sobre las 7 skills del grupo (porción A = 4 skills, porción B = 3 skills).
Falsos positivos descartados: las 3 coincidencias de `MaxUint256` en `apps/web/src/wallet/hooks/useDepositFlow.ts:39` y `:206` son comentarios/docstrings (`@security ALWAYS exact approval. NEVER MaxUint256.`), no uso de la constante — no es violation.

## Tabla consolidada

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| frontend-web3 | 13 | 0 | 0 | 0 | 0 | 100% | Completo |
| game-result-verification | 12 | 0 | 0 | 0 | 0 | 100% | Completo |
| rns-integration | 7 | 0 | 2 | 0 | 0 | 78% | Parcial |
| ronin-waypoint-integration | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| siwe-authentication | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| usdc-erc20-approval-flows | 13 | 0 | 1 | 0 | 0 | 93% | Parcial |
| websocket-client-react | 17 | 0 | 0 | 0 | 0 | 100% | Completo |

**Totales: 92 reglas · 0 VIOLATION · 3 NOT_IMPL · 0 DRIFT · 0 UNKNOWN**

## Checklist del run

- [x] `frontend-web3` — 13/13 reglas verificadas contra `apps/web/src/wallet/**`, incluyendo USDC exact approval y patrón BigInt→string en JSON.
- [x] `game-result-verification` — 12/12. La regla `verification-state-machine` no matcheó el regex literal `pending.*optimistic.*verified.*mismatch` pero la unión discriminada existe en `apps/web/src/duels/hooks/useDuelResultVerification.ts:22` y en sus tests: OK confirmado con evidencia, no por indulgencia.
- [x] `siwe-authentication` — 15/15. Evidencia dura: `verifySiweMessage` en `apps/worker/src/auth/siwe.ts:29,160`, `redis.getdel` en `apps/worker/src/auth/nonce.ts:7,41`, `NONCE_TTL_SECONDS = 300` en `apps/worker/src/auth/nonce.ts:17`. Anti-patrones (ethers, nonce en body, JWT en query, HS256/none, localStorage, jwks-rsa) todos con grep vacío.
- [x] `ronin-waypoint-integration` — 15/15. `keylessWalletConfig` en `apps/web/src/wallet/config/wagmi.ts:210`, `createRemoteJWKSet` + `cooldownDuration` en `apps/worker/src/auth/waypoint.ts:12,27-28`, deprecaciones `tanto-connect`/`tanto-wagmi` sin uso (grep vacío).
- [x] `websocket-client-react` — 17/17. `useEffectEvent` en `apps/web/src/ws/hooks/useWebSocket.ts:3,129,367`, `useSyncExternalStore` en `apps/web/src/ws/hooks/connection-store.ts:1,75`, Page Visibility en `useWebSocket.ts:383-384`, circuit breaker en `useWebSocket.ts:35,284,306` + `close-policy.ts:72`. Las reglas `BroadcastChannel` y `Activity` son tipo `note`/`info` y quedan marcadas en la skill como "described but not yet implemented" — no cuentan como NOT_IMPL.
- [ ] `usdc-erc20-approval-flows/no-receipt-only-verify` — NOT_IMPL. La regla exigía `parseEventLogs` sobre `apps/web/**/useDeposit*`, pero el repo verifica eventos con `decodeEventLog`: import en `apps/web/src/wallet/hooks/useDepositFlow.ts:5`, uso en `:262`. **Causa: desincronización G6/G7 entre SKILL.md §2.4 y rules.yaml, corregida en este mismo run** (la regla ahora acepta cualquiera de las dos APIs de decodificación de eventos sin perder la intención de prohibir confiar solo en `receipt.status`). Tras la corrección, esta casilla pasa a verificada.
- [ ] `rns-integration/rns-input-resolution` — NOT_IMPL real. La skill documenta un campo de resolución `.ron`→address con debounce cuyo componente `RnsAddressInput` no existe: `apps/web/src/wallet/ui/RnsAddressInput*` no encontrado. **No se toca código en esta automatización** (verify-skills es read-only). Queda como trabajo futuro con alcance de UI; la skill describe el patrón como objetivo, no como implementado.
- [ ] `rns-integration/aria-label-rns` — NOT_IMPL resuelto como falso positivo: `apps/web/src/shared/ui/PlayerName.tsx:39` ya renderiza `<span className="sr-only">{`${rnsName} (${shortAddress})`}</span>`, que cumple el requisito de accesibilidad. Marcada como verificada en la práctica; se mantiene sin cambios.

## Fuera de este run (deuda preexistente detectada al correr los gates)

- [ ] `validate:skills` fallaba en `main` limpio antes de este run por `group-orphan`: `agent-harness-construction` y `latency-critical-systems` (skills traídas por `fc6d2244` / PR #1462) no estaban en ningún grupo de `groups.yaml`. El job `Skills Layer` es `if: github.event_name == 'schedule'`, así que en push/PR solo corre `rules-gate` y el desfase no se veía. **Resuelto en este PR**: `agent-harness-construction` → grupo `tooling` (scope `root`, herramientas del agente), `latency-critical-systems` → grupo `backend` (scope `backend`, triggers de latencia de duelo/WS/queue depth).

## Gates ejecutados en local (node_modules instalados con `pnpm install --frozen-lockfile --ignore-scripts`, lockfile sin cambios)

- [x] `node .pi/skills/skill-sync/assets/sync.mjs --check` → exit 0, "AGENTS.md is in sync"
- [x] `pnpm run validate:skills` → exit 0, "OK — skills layer is consistent" (22 WARN informativos de cobertura/targets, 0 FAIL)
- [x] `pnpm run test:skills` → exit 0
- [x] `pnpm run check:rules:gate` → exit 0, "every retargeted rule matches its target" (evaluated 893, changed 1)
- [x] `pnpm exec biome check scripts/skills skills` → exit 0
