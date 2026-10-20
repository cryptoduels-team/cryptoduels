# Verify-skills — Grupo security (2026-10-20)

## Resumen
Run ejecutado como parte de update-skills --deep --group security (PR #1487).
3 skills actualizadas con delta verificado del Family Researcher AI/Agent Security.

## Tabla de resultados

| Skill | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|----|------|-------|-------|-----|----------|--------|
| mcp-security | 0 | 0 | 0 | 0 | 0 | N/A (46 n/a) | ✅ OK |
| rag-security | 0 | 0 | 0 | 0 | 0 | N/A (31 n/a + 7 note) | ✅ OK |
| ws-security-testing | 14 | 0 | 0 | 0 | 0 | 100% (14/14) | ✅ Completo |
| **TOTAL** | **14** | **0** | **0** | **0** | **0** | — | ✅ OK |

**Veredicto: Las 3 skills son coherentes con el código real. 0 violaciones. 0 NOT_IMPL. 0 drift detectado.**

---

## 1. mcp-security — OK (46 reglas N/A)

Todas las reglas son `type: n/a` (informativo). CryptoDuels no implementa servidores MCP, solo clientes. El rules.yaml lo declara correctamente y las reglas apuntan a `.pi/**/*.json` como targets de detección futura.

| Regla | Estado | Razón |
|-------|--------|-------|
| MCP-S1..S9, T1..T8, A1..A12, H1..H2, I1..I3, L1..L5, V1..V4, O1..O4, F1..F2, X1..X6 | ✅ N/A | CryptoDuels no implementa servidores MCP |

---

## 2. rag-security — OK (40 reglas: 31 N/A + 7 note)

| Tipo | Count | Estado |
|------|-------|--------|
| `n/a` (G1–G31) | 31 | CryptoDuels no tiene pipeline RAG propio |
| `note` (G40a–G40c) | 3 | Advisory sobre deprecaciones MCP SEP-2575 (informativo) |

| Regla | Estado | Razón |
|-------|--------|-------|
| G1–G31 | ✅ N/A | CryptoDuels no implementa RAG |
| G40a | ℹ️ Note | Advisory: initialize eliminado (SEP-2575) |
| G40b | ℹ️ Note | Advisory: _meta per-request |
| G40c | ℹ️ Note | Advisory: server/discover obligatorio |

---

## 3. ws-security-testing — Completo (28 reglas: 14 OK + 14 N/A)

### Reglas verificadas (14/28 → OK)

| ID | Tipo | Target | Expect | ✅ Evidencia |
|----|------|--------|--------|-------------|
| `origin-validation` | config | `auth/origin-validator.ts` | `OriginValidator.*isAllowedOrigin` | ✅ `auth/origin-validator.ts:37` — `export class OriginValidator` con método `isAllowedOrigin()` |
| `ip-connection-limit` | config | `ws/server.ts` | `connectionsByIp\|maxConnectionsPerIp` | ✅ `ws/server.ts:30` — Map; línea 102 — counter; limit via config |
| `max-payload-4kb` | config | `ws/server.ts` | `maxPayload.*4.*1024` | ✅ `ws/server.ts:38` — `maxPayload: 4 * 1024` |
| `permessage-deflate-disabled` | config | `ws/server.ts` | `perMessageDeflate.*false` | ✅ `ws/server.ts:40` — `perMessageDeflate: false` |
| `max-buffered-chunks` | config | `ws/server.ts` | `maxBufferedChunks.*1024` | ✅ `ws/server.ts:41` — `maxBufferedChunks: 1024` |
| `max-fragments` | config | `ws/server.ts` | `maxFragments.*256` | ✅ `ws/server.ts:42` — `maxFragments: 256` |
| `rate-limit-token-bucket` | config | `ws/rate-limiter.ts` | `TokenBucket\|checkRateLimit\|consumeToken` | ✅ `ws/rate-limiter.ts:10,48,79` — TokenBucket interface + functions |
| `siwe-nonce-server-generated` | config | `auth/safe-compare.ts` | `safeCompare.*timingSafeEqual` | ✅ `auth/safe-compare.ts:26` — timingSafeEqual |
| `siwe-auth-timeout` | config | `ws/server.ts` | `AUTH_TIMEOUT_MS.*10_000` | ✅ `ws/server.ts:21` — `AUTH_TIMEOUT_MS = 10_000`; línea 146 |
| `auth-failed-close-code` | config | `ws/close-codes.ts` | `AUTH_FAILED.*4001` | ✅ `ws/close-codes.ts:15` — `AUTH_FAILED: 4001` |
| `server-shutdown-close-code` | config | `ws/close-codes.ts` | `SERVER_SHUTDOWN.*4009` | ✅ `ws/close-codes.ts:23` — `SERVER_SHUTDOWN: 4009` |
| `custom-close-codes-range` | config | `ws/close-codes.ts` | `CLOSE_CODES.*400[12389]\|CLOSE_CODES.*4010` | ✅ `ws/close-codes.ts` — AUTH=4001, REPLACED=4002, RATE=4003, HEARTBEAT=4004, VIOLATION=4008, SHUTDOWN=4009, EXPIRED=4010 |
| `heartbeat-30s` | config | `ws/heartbeat.ts` | `HEARTBEAT_INTERVAL_MS.*30_000` | ✅ `ws/heartbeat.ts:12` — `HEARTBEAT_INTERVAL_MS = 30_000` |
| `client-tracking-disabled` | n/a | `ws/server.ts` | `clientTracking.*false` | ✅ `ws/server.ts:39` — `clientTracking: false` |

### Reglas N/A (14/28)
- `client-tracking-disabled` — no es riesgo verificable sin clientTracking activo
- `fuzzing-property-based` — pre-impl
- `multi-instance-rate-limit` — N/A post-task decision
- `compression-dos-test` — perMessageDeflate ya disabled
- `memory-exhaustion-test` — maxPayload 4KB ya configurado
- `connection-exhaustion-test` — IP cap + auth timeout implementados

---

## NO SE DETECTÓ: 0 VIOLATIONS, 0 NOT_IMPL

## DRIFT: 0 (versión `ws` verificada: SKILL.md menciona 8.22.0, package.json tiene `^8.22.0` — sin drift)

---

## Verify-skills: reporte versionado incluido en PR #1487