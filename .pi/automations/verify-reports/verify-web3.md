# Verify-skills — Grupo web3 (2026-11-24)

Run de verify-skills (--no-agents, inline) tras el deep refresh del grupo web3 (PR #1758, commit e613e67f3).
División: porción 1 (frontend-web3, game-result-verification, rns-integration, ronin-waypoint-integration) y
porción 2 (siwe-authentication, usdc-erc20-approval-flows, websocket-client-react). Read-only: no se editó
código ni skills durante la verificación.

## Resumen por skill

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| frontend-web3 (17) | 17 | 0 | 0 | 0 | 0 | 100% | Completo |
| game-result-verification (15 + 1 note) | 15 | 0 | 0 | 0 | 0 | 100% | Completo |
| rns-integration (16) | 16 | 0 | 0 | 0 | 0 | 100% | Completo |
| ronin-waypoint-integration (16) | 16 | 0 | 0 | 0 | 0 | 100% | Completo |
| siwe-authentication (20) | 18 | 1 | 0 | 1 | 0 | 90% | Violation (preexistente) |
| usdc-erc20-approval-flows (16) | 16 | 0 | 0 | 0 | 0 | 100% | Completo |
| websocket-client-react (19) | 19 | 0 | 0 | 0 | 0 | 100% | Completo |

## Checklist de hallazgos

- [x] **VIOLATION (1, severity: error, PREEXISTENTE) — RESUELTA en el review de skills 2026-11-30 (commit b03a0528d).
      `siwe-authentication/no-generate-siwe-nonce` — `apps/web/app/api/auth/nonce/route.ts:3,41` usa
      `generateSiweNonce` de `viem/siwe`. En el pin 2.57.16 genera nonces consecutivos que comparten
      95/96 caracteres (corregido por viem #5543 en 2.58.0). El worker sí usa `randomBytes`
      (`apps/worker/src/auth/nonce.ts`), la API route de Next no. Fix APLICADO: `randomBytes(32).toString('hex')` + tests NC.1-4
      (forma, anti-consecutividad, 429 headers, aislamiento por IP).
- [ ] **Drift esperado (warn, documentado en la regla)**: `siwe-authentication/viem-hardening-floor`
      — `apps/worker/package.json` fija viem 2.57.16 < 2.58.3. Bump pendiente en PR propio; las hardenings
      SIWE de 2.58.1–3 (incluido el DoS de parse cuadrático #5609) quedan cubiertas por gates locales en
      `siwe.ts` mientras tanto.
- [x] **Nota de skill resuelta**: `siwe-version-field` — implementado en main (PR #1773): la nota decía "NO IMPLEMENTADO hoy", pero `apps/worker/src/auth/siwe.ts` ya hace `fields.version === '1'`. El código superó a la
      nota; la skill debe actualizarla en el próximo ciclo (no se editó en este run: verify es read-only).
- [x] Porción 1: 0 violaciones, 0 NOT_IMPL, 100% coverage en las 4 skills.
- [x] Falsos positivos descartados contra código real (verify, read-only): 4 en porción 1
      (no-unlimited-approval → comentarios; no-ws-seed → params adyacentes de mocks; no-rns-as-identity →
      substrings "rns"/"trust"; no-waypoint-validator → comentario doc) y 3 en porción 2
      (exact-approval → constante USDC_DECIMALS=6, addresses.ts:36; simulate-before-write →
      rpc.simulateContract directo en useDepositFlow.ts:234; revocation-ux → writeApprove con 0n,
      useDepositFlow.ts:304-310).
- [x] Versiones verificados contra package.json: wagmi ^2, viem 2.57.16 exacto,
      @tanstack/react-query ^5.107.1, tanto-widget ^0.0.5, ws ^8.23.0 (worker, con
      maxPendingAutoPongs: 10 en apps/worker/src/ws/server.ts:49), jose 6.2.15, zod ^4.6.7,
      react ^19.3.1.

## Estado

- Exit code del grupo: 1 (1 VIOLATION severity:error, preexistente, ajena al diff de este PR).
- Las 7 skills del grupo web3 quedan verificadas: 6 Completo + 1 con violación preexistente del código
  base, reportada como bloqueo aparte según la política del flujo (no se silencia ni se comenta la regla).
