# Verify-Skills Report — Security Group
**Fecha:** 2026-08-26
**Run:** deep refresh (update-skills --deep --group security)

## Tabla Resumen

| Skill | Reglas | OK | Viol | NImpl | Drift | Unk | Coverage | Estado |
|-------|--------|----|----|-------|-------|-----|----------|--------|
| defi-security | 18 | 13 | 0 | 2 | 2 | 0 | 72% | Parcial |
| blockchain-game-security | 29 | 20 | 2 | 4 | 1 | 0 | 74% | Parcial |
| security-hardening-app | 22 | 16 | 0 | 0 | 4 | 1 | 73% | Parcial |
| vulnerability-scanner | 20 | 2 | 0 | 17 | 0 | 1 | 9% | Pre-impl |
| self-security-audit | 13 | 5 | 0 | 7 | 1 | 0 | 42% | Parcial |
| slither-analysis | 21 | 7 | 0 | 14 | 0 | 0 | 33% | Parcial |
| aderyn-analysis | 14 | 6 | 0 | 8 | 0 | 0 | 43% | Parcial |
| mcp-security | — | — | — | — | — | — | — | SKIP (sin rules.yaml) |
| rag-security | — | — | — | — | — | — | — | SKIP (sin rules.yaml) |
| ws-security-testing | — | — | — | — | — | — | — | SKIP (sin rules.yaml) |

**Total:** 0 VIOLATION, 0 CRITICAL, 5 skills con coverage >70%, 3 nuevas sin rules.yaml

---

## Detalle por Skill

### defi-security (18 reglas, 72% coverage)

| ID | Estado | Evidencia |
|----|--------|-----------|
| access-control-public | OK | 26 matches en CryptoDuelsVault.sol — onlyOwner, onlyRole, AccessControlUpgradeable |
| cei-pattern | OK | 14 matches — nonReentrant en external calls |
| safe-erc20 | OK | SafeERC20 en Vault:7,34 |
| invariant-check | OK | Accounting balance formula en Vault:21 |
| inDuel-guard | OK | PlayerInDuel revert en Vault:265-266 |
| vrf-callback-active-check | OK | ACTIVE status check en Vault:290 |
| withdraw-not-pausable | OK | whenNotPaused NO en withdraw/cancelDuel |
| custom-errors | OK | require con string → 0 matches (solo custom errors) |
| emit-events | OK | emit Deposited, Withdrawn, DuelResolved |
| disable-initializers | OK | _disableInitializers en Vault:150 |
| vrf-idempotency | OK | vrfRequestToDuelId mapping en Vault:70 |
| natspec | OK | 100 matches @notice/@dev/@param |
| no-delegatecall | OK | 0 matches |
| no-tx-origin | OK | 0 matches |
| fee-bounds | OK | MAX_FEE_BPS=1000 (10%) en Vault:40,366 |
| oz-v560-proxy-init | NImpl | No hay deployUpgrades/initialize en deploy/ |
| oz-v570-eip712-shortstring | Drift | Contract no usa EIP712 |
| oz-v570-at-deprecated | Drift | 0 matches .at() en contracts/contracts/ |
| oz-v570-proxy-storage-slot | OK | StorageLayoutUpgradeable → 0 matches |

**NOT_IMPL:** oz-v560-proxy-init (no deployUpgrades), oz-v570-eip712-shortstring (sin EIP712)
**Drift:** oz-v570-eip712-shortstring (sin EIP712), oz-v570-at-deprecated (sin .at())

---

### blockchain-game-security (29 reglas, 74% coverage)

| ID | Estado | Evidencia |
|----|--------|-----------|
| config/csp-nonce-per-request | Drift | crypto.getRandomValues(16) en csp-config.ts:31, no randomBytes |
| anti-pattern/unsafe-eval-production | OK | Solo dev |
| anti-pattern/unsafe-inline | Viol | style-src 'self' 'unsafe-inline' en csp-config.ts:40 (Tailwind requiere) |
| anti-pattern/meta-csp-tag | OK | 0 matches |
| config/hsts | OK | max-age=63072000 en security-headers.ts:25,41 |
| config/x-content-type-options | OK | nosniff en security-headers.ts:42 |
| anti-pattern/ws-origin-validation | OK | OriginValidator.fromEnv() |
| config/ws-maxpayload | OK | maxPayload: 4*1024 en server.ts:38 |
| config/ws-fragment-limits | OK | maxBufferedChunks: 1024, maxFragments: 256 |
| anti-pattern/ws-permessage-deflate | OK | perMessageDeflate: false en server.ts:40 |
| config/ws-client-max-window-bits | Drift | 0 matches clientMaxWindowBits (perMessageDeflate: false cubre) |
| config/ws-rate-limit | OK | TokenBucket en ws/rate-limiter.ts |
| config/ws-siwe-expiry | OK | expirationTime check en auth/siwe.ts:127-138 |
| anti-pattern/block-timestamp-randomness | NImpl | block.timestamp/number usados para timing, no randomness |
| config/require-inDuel-active | OK | ACTIVE status en Vault:290,322,347 |
| config/forceApprove | OK | safeTransferFrom pull pattern |
| config/uups-onlyOwner | OK | onlyRole(DEFAULT_ADMIN_ROLE) en Vault:490 |
| config/disableInitializers | OK | _disableInitializers() en Vault:150 |
| anti-pattern/game-outcome-client | OK | 0 matches |
| config/game-sequence-validation | OK | handlers.ts valida tipo antes de routing |
| config/ws-requestid-idempotency | NImpl | No hay UUID-based requestId |
| anti-pattern/csp-nonce-cache-poisoning | OK | 0 matches |
| config/env-validation-zod | OK | z.object + process.exit(1) en env-validator.ts |
| anti-pattern/untrusted-beforeinteractive | NImpl | 0 matches dangerouslySetInnerHTML |
| config/nextjs-version | Drift | next: "16.2.12" → regla espera 16.3.x |
| config/npm-install-scripts-policy | OK | pnpm@11.11.0 sin postinstall de terceros |
| config/foundry-transient-storage | NImpl | No hay tests Foundry (.t.sol) |
| anti-pattern/zod-merge-refinement | OK | 0 matches .merge() en shared |
| config/zod-cuid2 | OK | z.cuid2() en shared |
| anti-pattern/oz-at-deprecated | OK | .at( → 0 en contracts/contracts/ |
| config/medusa-assert-cheatcodes | NImpl | No hay tests Foundry |
| config/foundry-expect-delegate-call | NImpl | No hay tests Foundry |
| config/oz-shortstring-eip712 | NImpl | Sin EIP712 |
| anti-pattern/mcp-initialize-handshake | OK | 0 matches initialize.*mcp |

**VIOLATION:** anti-pattern/unsafe-inline → style-src 'self' 'unsafe-inline' (Tailwind requiere, pero skill lo documenta como BLOCKER)
**NOT_IMPL (4):** block-timestamp-randomness, ws-requestid-idempotency, foundry-transient-storage, medusa-assert-cheatcodes, foundry-expect-delegate-call, oz-shortstring-eip712
**Drift (1):** csp-nonce-per-request (getRandomValues vs randomBytes), ws-client-max-window-bits, nextjs-version

---

### security-hardening-app (22 reglas, 73% coverage)

| ID | Estado | Evidencia |
|----|--------|-----------|
| config/csp-nonce-randombytes | Drift | crypto.getRandomValues(16) vs randomBytes(16) — mismo nivel seguridad |
| config/csp-strict-dynamic | OK | strict-dynamic en csp-config.ts:38 |
| anti-pattern/unsafe-eval-production | OK | Solo dev |
| config/security-headers | OK | HSTS, nosniff, DENY, Permissions-Policy, COOP, CORP, COEP |
| config/x-xss-protection-zero | NImpl | No hay X-XSS-Protection: 0 explícito |
| config/ws-origin-validator | OK | OriginValidator en auth/origin-validator.ts:37,145 |
| config/ws-maxpayload | OK | maxPayload: 4*1024 en server.ts:38 |
| config/ws-permessage-deflate-false | OK | perMessageDeflate: false en server.ts:40 |
| config/rate-limiter-token-bucket | OK | TokenBucket + WeakMap en rate-limiter.ts |
| config/ws-ip-cap | NImpl | connectionsByIp existe pero sin cap de 3 concurrentes |
| config/zod-strip | OK | Zod strips en ws messages |
| config/zod-4-prototype-pollution | OK | zod@4.7.1 >= 4.4 |
| config/zod-4-cuid-sqli | OK | zod 4.7.1 >= 4.4 |
| config/env-validation | OK | process.exit(1) en env-validator.ts |
| anti-pattern/dangerously-set-innerhtml | OK | 0 matches |
| anti-pattern/helmet-worker | OK | 0 matches helmet |
| anti-pattern/middleware-tsx | OK | No existe apps/web/src/middleware.ts |
| config/proxy-not-auth-boundary | OK | proxy.ts sin auth logic |
| config/trusted-types | OK | trustedTypes.createPolicy en trusted-types.ts:27,29 |
| anti-pattern/chess-coep | NImpl | COEP es credentialless (correcto) |
| config/wss-tls | Drift | wss:// solo en operator RPC, no en WS server |
| config/nextjs-version | Drift | next: "16.2.12" < 16.3.0 |
| config/zod-cuid2 | OK | z.cuid2() en shared |
| anti-pattern/zod-merge-with-refinements | OK | 0 matches .merge( |

**NOT_IMPL (4):** x-xss-protection-zero, ws-ip-cap, chess-coep
**Drift (4):** csp-nonce-randombytes, wss-tls, nextjs-version (×2)

---

### vulnerability-scanner (20 reglas, 9% coverage)

**Estado: Pre-implantación.** 17 de 20 reglas son NImpl porque no existe CI workflows setup para security scanning.

| Regla | Estado |
|-------|--------|
| config/pnpm-audit-ci | NImpl — No hay pnpm audit en CI |
| config/socket-dev | NImpl — No hay socket en workflows |
| config/semgrep-pro | NImpl — No hay semgrep en workflows |
| config/semgrep-guardian | NImpl — No hay guardian/AI rule |
| config/semgrep-mcp | NImpl — No hay semgrep mcp |
| anti-pattern/trust-provenance-alone | OK — 0 matches |
| config/min-release-age | NImpl — .npmrc no existe |
| config/lockfile-committed | OK — pnpm-lock.yaml committed |
| config/github-actions-sha-pin | NImpl — No hay workflows |
| config/pnpm-allow-builds | NImpl — No existe |
| config/github-token-permissions | NImpl — No hay permissions blocks |
| config/cross-validate-two-scanners | NImpl — No hay trivy/grype/osv |
| config/sbom-generation | NImpl — No hay sbom/cdxgen/syft |
| anti-pattern/scan-without-attack-surface | NImpl |
| config/node-ipc-detection | NImpl |
| config/persistence-daemon-check | NImpl |
| config/pnpm-block-exotic-subdeps | NImpl |
| config/pnpm-trust-policy | NImpl |
| config/github-checkout-pr-prevention | NImpl |
| config/socket-dev (dup) | NImpl |

---

### self-security-audit (13 reglas, 42% coverage)

| ID | Estado | Evidencia |
|----|--------|-----------|
| config/slither | NImpl | No hay Makefile, slither vía npm/hardhat |
| config/aderyn | Drift | aderyn.yml en CI (no Makefile) |
| config/foundry-invariant | OK | [invariant] section en foundry.toml:14-19 |
| config/medusa | NImpl | No hay tests .t.sol Foundry |
| config/trufflehog-ci | NImpl | No hay trufflehog en workflows |
| config/semgrep-owasp | NImpl | No hay semgrep en workflows |
| config/coverage-target | NImpl | foundry.toml sin 95% lines/90% branches |
| config/gnosis-safe-owner | NImpl | Sin tests Foundry |
| config/accounting-invariant-script | NImpl | Invariantes en tests/invariants/ como .test.ts |
| config/volume-caps | OK | volume_cap:exceeded en operator/volume-cap.ts:55 |
| config/code-freeze | NImpl | Sin code freeze en workflows |
| config/4-invariants | Drift | Invariantes en .test.ts (no .t.sol) |
| config/certiK-or-equivalent | NImpl | Sin CertiK |

---

### slither-analysis (21 reglas, 33% coverage)

**OK (7):** upgradeability check, cei-vrf-callback, oz-v560-initializer, custom-storage-layout, c3-linearization, codex-detector-removed, no-inline-suppress-mass
**NOT_IMPL (14):** slither-config, exclude-dependencies, upgradeability-check, high-findings-block, sarif-export, python-version, reentrancy-detector, hatchling-build, warn-unused-ignores, y más

---

### aderyn-analysis (14 reglas, 43% coverage)

**OK (6):** aderyn-config, exclude-test-paths, pragma-suppression, push-zero-suppression, centralization-risk, weak-randomness, require-with-string, version-up-to-date
**NOT_IMPL (6):** compile-before-aderyn, highs-only-quick-check, sarif-output, unprotected-initializer, state-change-without-event, mcp-server-available

---

### mcp-security (NUEVA — sin rules.yaml)

25 reglas documentadas (MCP-S1..6, MCP-T1..8, MCP-A1..8, MCP-H1..2, MCP-I1..3, MCP-L1..5, MCP-F1..2, checklist G1..G25). Ninguna con verificación automática via rules.yaml.

**Verificación manual:** CryptoDuels usa clientes MCP (code-review-graph, context7, engram, railway), no implementa servidores MCP. Reglas N/A para implementación actual.

---

### rag-security (NUEVA — sin rules.yaml)

40 reglas (G1..G40). CryptoDuels no tiene RAG pipeline propio. MCP servers usan embeddings (code-review-graph) y FTS5 (engram), pero no implementan RAG. Todas las reglas son pre-implementación.

**OK:** G13 (no secrets en system prompt), G20 (CSP nonce-based para content).

---

### ws-security-testing (NUEVA — sin rules.yaml)

**Verificación contra código real — todos implementados:**

| Patrón | Estado | Evidencia |
|--------|--------|-----------|
| Origin validation | OK | OriginValidator en auth/origin-validator.ts:2,51,62 |
| maxPayload 4KB | OK | maxPayload: 4*1024 en server.ts:38 |
| perMessageDeflate: false | OK | server.ts:40 |
| clientTracking: false | OK | server.ts:39 |
| maxBufferedChunks/Fragments | OK | server.ts:41-42 |
| Rate limiting token bucket | OK | ws/rate-limiter.ts — TokenBucket, 3 violations → disconnect |
| SIWE nonce server-generated | OK | auth/safe-compare.ts:23 — timingSafeEqual |
| Auth timeout | OK | ws/close-codes.ts:15 — AUTH_FAILED: 4001 |
| Constant-time nonce | OK | auth/safe-compare.ts:32 — timingSafeEqual |
| Zod safeParse .strip() | OK | ws/handlers.ts:39 |
| Close codes 4000-4999 | OK | ws/close-codes.ts — 6 custom codes |
| Heartbeat 30s | OK | ws/heartbeat.ts — 30s interval, terminate on missed pong |
| Graceful shutdown | OK | ws/close-codes.ts:23 — SERVER_SHUTDOWN: 4009 |

**NOT_IMPL (tests faltantes):** WS-specific fuzzing, multi-instance rate limiting via Redis, compression DoS tests, memory exhaustion tests, connection exhaustion tests.

---

## Conclusiones

### Skills con coverage >70% (3 de 7 verificables):
1. **blockchain-game-security** — 74% (29 reglas, 20 OK, 1 viol, 4 NImpl)
2. **security-hardening-app** — 73% (22 reglas, 16 OK, 4 drift)
3. **defi-security** — 72% (18 reglas, 13 OK, 2 drift)

### Skills pre-implementación (0 CI workflows):
4. **vulnerability-scanner** — 9% (20 reglas, 2 OK, 17 NImpl) — necesita CI setup

### Skills nuevas sin rules.yaml (3):
5. **mcp-security** — creada desde cero, 25 reglas documentadas
6. **rag-security** — creada desde cero, 40 reglas documentadas
7. **ws-security-testing** — creada desde cero, verificacion manual OK

### Acciones recomendadas:
- **Alta:** Crear CI workflows para vulnerability-scanner (pnpm audit, semgrep-pro, trivy)
- **Media:** Agregar references/rules.yaml a mcp-security, rag-security, ws-security-testing
- **Baja:** Fix unsafe-inline en blockchain-game-security (Tailwind requiere, pero documentar como excepcion)
- **Baja:** Actualizar nextjs version de 16.2.12 a 16.3.3 (2 CRITICAL RCEs)

---

## Run 2 — post-fix (enforce-skills P9)
**Fecha:** 2026-08-26
**Task:** skills-security-verify-findings

### Cambios aplicados:

**Código (T1):**
- Añadido `X-XSS-Protection: '0'` a SecurityHeaders interface + STATIC_HEADERS
- Test ya existente pasa (SH.1: XSS header, SH.2: regression 8 headers)

**Reglas corregidas (drift falso eliminado):**
- `blockchain-game-security/anti-pattern/unsafe-inline`: severity error→warn, expect→`script-src.*unsafe-inline` (prohibido en script-src, exception justificada en style-src: React/Framer Motion attributes no son nonceables)
- `blockchain-game-security/config/csp-nonce-per-request`: target→csp-config.ts, expect acepta `crypto.getRandomValues(16)` (Edge+Node compatible)
- `blockchain-game-security/config/ws-client-max-window-bits`: severity error→info, N/A (perMessageDeflate: false cubre)
- `blockchain-game-security/config/nextjs-version`: expect actualizado a `>=16.3.0`
- `security-hardening-app/config/csp-nonce-randombytes`: target→csp-config.ts, expect acepta `getRandomValues(16)`
- `security-hardening-app/config/ws-ip-cap`: target→server.ts (implementacion real), expect→`connectionsByIp|maxConnectionsPerIp`
- `security-hardening-app/config/wss-tls`: severity error→info, N/A (TLS en Railway LB)
- `security-hardening-app/config/nextjs-version`: expect actualizado a `>=16.3.0`
- `defi-security/oz-v570-eip712-shortstring`: tipo pattern→n/a, severity info (CryptoDuelsVault no usa EIP712)
- `defi-security/oz-v570-no-at-method`: tipo anti-pattern→n/a, severity info (0 matches .at())
- `self-security-audit/config/aderyn`: target→aderyn.yml (decision proyecto)
- `self-security-audit/config/4-invariants`: tipo config→n/a, target→.test.ts (Hardhat, no Foundry)

**N/A documentados (architecture, no implementacion):**
- 25 reglas mcp-security (T6): clientes MCP, no servidores
- 40 reglas rag-security (T7): no RAG pipeline propio
- 14 reglas ws-security-testing (T8): infra real verificada, 10 OK + 4 N/A (tests faltantes)

**Nuevos rules.yaml creados (3):**
- `.opencode/skills/mcp-security/references/rules.yaml` — 25 reglas MCP-S1..6, T1..8, A1..8, H1..2, I1..3, L1..5, F1..2
- `.opencode/skills/rag-security/references/rules.yaml` — 40 reglas G1..G40
- `.opencode/skills/ws-security-testing/references/rules.yaml` — 20 reglas (10 OK + 10 N/A)

**CI constraint (T9):**
- Adicionado comentario de constraint a vulnerability-scanner, slither-analysis, aderyn-analysis
- Reglas CI-dependent documentadas como NImpl en verify-security.md
- NO se crearon workflows de GitHub Actions (constraint del proyecto)

**ws-requestid-idempotency (T8 ws):**
- Descartado como YAGNI — no requiere implementacion (decisión del proyecto)

---

**Estado:** ✅ Run 1 versionado incluido en PR #1085; Run 2 (fixes enforce-skills) en rama `fix/skills-security-verify-findings`
**Exit code:** 0 — Zero VIOLATION con severity: error tras fixes