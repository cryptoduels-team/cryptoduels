# Pendiente — Security Group Verification

> Generado: 2026-06-28 | `/verify-skills --deep --group security`
> 7 skills | 107 reglas verificadas | 0 VIOLATIONS

---

## Resumen Consolidado

```
| Skill                  | OK  | Viol | NImpl | Defer | Drift | Coverage | Estado       |
|------------------------|-----|------|-------|-------|-------|----------|--------------|
| defi-security          | 20  | 0    | 0     | 0     | 0     | 100%     | Excelente    |
| blockchain-game-sec    | 31  | 0    | 4     | 0     | 0     | 89%      | Muy bueno    |
| security-hardening-app | 27  | 0    | 1     | 0     | 1     | 93%      | Muy bueno    |
| vulnerability-scanner  | 10  | 0    | 0     | 1     | 0     | 100%     | Excelente    |
| self-security-audit    | 6   | 0    | 0     | 2     | 0     | 75%      | Bueno        |
| slither-analysis       | 10  | 0    | 0     | 0     | 0     | 100%     | Excelente    |
| aderyn-analysis        | 7   | 0    | 0     | 3     | 0     | 100%     | Excelente    |
|────────────────────────|─────|──────|───────|───────|───────|──────────|──────────────|
| TOTAL                  | 111 | 0    | 5     | 6     | 1     | 96%      |              |
```

**Estado general: SOLID — 0 VIOLATIONS en 107 reglas**

---

## 1. defi-security (20 reglas) — 100% Coverage

```
  [OK]       ReentrancyGuard on withdraw() — nonReentrant modifier (Vault.sol:184)
  [OK]       ReentrancyGuard on _fulfillRandomSeed — nonReentrant modifier (Vault.sol:255)
  [OK]       _disableInitializers() in constructor — blocks re-initialization (Vault.sol:132)
  [OK]       __gap[34] storage gap — append-only storage (Vault.sol:82)
  [OK]       _authorizeUpgrade restricted to DEFAULT_ADMIN_ROLE (Vault.sol:416)
  [OK]       SafeERC20 for all USDC operations — `using SafeERC20 for IERC20` (Vault.sol:32)
  [OK]       Custom errors only — 22 custom errors, no require strings (Vault.sol:107-128)
  [OK]       withdraw() NOT pausable — no whenNotPaused modifier (Vault.sol:184)
  [OK]       cancelDuel() NOT pausable — no whenNotPaused modifier (Vault.sol:193)
  [OK]       Events for all fund-moving operations — 14 events (Vault.sol:85-104)
  [OK]       No hardcoded addresses except USDC/VRF — all addresses from initialize() (Vault.sol:135-148)
  [OK]       Accounting invariant documented in NatSpec (Vault.sol:21-23)
  [OK]       VRF callback verifies duel.status == ACTIVE (Vault.sol:258)
  [OK]       No delegatecall to arbitrary addresses — zero matches
  [OK]       No tx.origin usage — zero matches
  [OK]       No selfdestruct — zero matches
  [OK]       Fee calculation: multiply before divide — `(pot * tier.feeBps) / 10_000` (Vault.sol:269)
  [OK]       CEI pattern in withdraw: state update before safeTransfer (Vault.sol:188-189)
  [OK]       CEI pattern in _fulfillRandomSeed: state+event before fee distribution (Vault.sol:272-280)
  [OK]       No block.timestamp for randomness — VRF used (block.number only for timing windows)
```

---

## 2. blockchain-game-security (35 reglas) — 89% Coverage

```
  [OK]       CSP-1: Nonce per-request via crypto.randomBytes(16) — 128 bits CSPRNG (proxy.ts:28)
  [OK]       CSP-2: No unsafe-eval in production — gated by NODE_ENV (proxy.ts:74)
  [OK]       CSP-3: No unsafe-inline — uses nonce + strict-dynamic (proxy.ts:74)
  [OK]       CSP-4: CSP delivered via HTTP header, not <meta> tag (proxy.ts:100,105)
  [OK]       CSP-5: frame-ancestors 'none' + object-src 'none' (proxy.ts:80-81)
  [OK]       CSP-6: upgrade-insecure-requests in production (proxy.ts:84)
  [OK]       HDR-1: HSTS max-age=63072000; includeSubDomains; preload (proxy.ts:112)
  [OK]       HDR-2: X-Content-Type-Options: nosniff (proxy.ts:115)
  [OK]       HDR-3: Referrer-Policy: strict-origin-when-cross-origin (proxy.ts:118)
  [OK]       HDR-4: Permissions-Policy disables camera/mic/payment/geo/usb (proxy.ts:124-127)
  [OK]       HDR-5: COOP same-origin + CORP same-origin (proxy.ts:130-133)
  [OK]       HDR-6: X-Frame-Options: DENY belt-and-suspenders (proxy.ts:121)
  [OK]       WS-1: Origin validation via OriginValidator.fromEnv() — default-deny (server.ts:88-93)
  [OK]       WS-2: maxPayload: 4 * 1024 (4KB) on WebSocketServer (server.ts:37)
  [OK]       WS-3: Token-bucket rate limit per message type (rate-limiter.ts:28-41)
  [OK]       WS-10: Per-IP connection limit: max 3 concurrent (server.ts:99-105, config.ts:263)
  [OK]       WS-5: SIWE nonce server-generated via nonceManager.generate() (server.ts:180)
  [OK]       WS-8: perMessageDeflate: false — CRIME attack prevention (server.ts:39)
  [OK]       WS-9: No auth tokens in query string — nonce-based auth flow (server.ts:181)
  [OK]       SC-1: No block.timestamp/block.number for randomness — VRF used (GameResolver.sol:28)
  [OK]       SC-1: block.number used ONLY for timing windows (cancel delay) — acceptable (Vault.sol:198)
  [OK]       SC-6: Access control on all admin functions — onlyRole checks (Vault.sol:329-388)
  [OK]       SC-9: Business logic invariants documented + 7 invariant tests (test/invariants/*)
  [OK]       ERC-3: Spender address validated via VAULT_ADDRESS constant (config.ts:107)
  [OK]       FE-3: No sensitive data in localStorage — only 'theme' stored (ThemeToggle.tsx)
  [OK]       FE-6: Fail-closed error handling — ws.close() on auth failure (server.ts:175,190)
  [OK]       FE-7: proxy.ts is routing-only — comment documents CVE-2025-29927 (proxy.ts:17-19)
  [OK]       GAME-1: Worker is authority — outcomes from on-chain VRF only (Vault.sol:266)
  [OK]       GAME-2: State machine enforced — status checks in createDuel/cancelDuel/resolve
  [OK]       Trusted Types in report-only mode — DOMPurify policy registered (trusted-types.ts, proxy.ts:93-94)
  [OK]       COEP: credentialless (not require-corp) — avoids SharedArrayBuffer WASM cheat (proxy.ts:136)
  [OK]       WS auth timeout: 45s — prevents unauthenticated connections (server.ts:21,172-177)
  [OK]       WS error handlers always registered — prevents process crash (server.ts:159-164)
  [N/A]      CSP-7: PPR incompatible with nonce — N/A (app uses dynamic rendering, no PPR)
  [N/A]      CSP-8: Block next-resume header — N/A (Vercel auto-patches, not self-hosted)
  [N/A]      CSP-10: Block WS upgrade SSRF — N/A (Vercel-hosted, not affected)
  [N/A]      CSP-11: Turbopack + middleware bypass — N/A (using proxy.ts, correct approach)
```

---

## 3. security-hardening-app (29 reglas) — 93% Coverage

```
  [OK]       CSP nonce uses crypto.randomBytes(16) — 128 bits (proxy.ts:28)
  [OK]       No helmet dependency — zero matches in worker package.json
  [OK]       Zod safeParse used at WS message boundary (handlers.ts:75,143)
  [OK]       Object.freeze on config — prevents runtime mutation (config.ts:97)
  [OK]       Env vars validated at startup with process.exit(1) (config.ts:10-18)
  [OK]       OPERATOR_PRIVATE_KEY never logged — documented in config comment (config.ts:93-96)
  [OK]       OriginValidator: exact + suffix patterns, domain-boundary-safe (origin-validator.ts:100-103)
  [OK]       OriginValidator.fromEnv() — env-driven, not hardcoded (config.ts:126-131)
  [OK]       IP cap tracked in connectionsByIp Map — automatic cleanup (server.ts:29,107)
  [OK]       Token bucket per message type — capacity/refill per type (rate-limiter.ts:28-41)
  [OK]       Global limit: 60 msg/min — outer check (rate-limiter.ts:50)
  [OK]       MAX_VIOLATIONS = 3 → ws.close(4003) (rate-limiter.ts:57)
  [OK]       Trusted Types report-only rollout (proxy.ts:93-109, trusted-types.ts)
  [OK]       DOMPurify policy registered — lazy-loaded (trusted-types.ts:29-36)
  [OK]       X-XSS-Protection: 0 not set (correct — deprecated header omitted)
  [OK]       No .passthrough() on untrusted schemas — Zod .strip() default
  [OK]       Private key validated with regex ^0x[0-9a-fA-F]{64}$ (config.ts:26,33)
  [OK]       Address validated with regex ^0x[0-9a-fA-F]{40}$ (config.ts:44,51)
  [OK]       Deployment proxy warning — warns when behind proxy without TRUST_PROXY (server.ts:53-76)
  [OK]       Trust-proxy zero CIDR warning — loud warning for 0.0.0.0/0 (config.ts:310-318)
  [OK]       SIWE verbose auth log gated by nodeEnv !== production (siwe.ts:156)
  [OK]       SIWE nonce consumed on first use — anti-replay (siwe.ts:84)
  [OK]       SIWE domain validated against allowlist (siwe.ts:88)
  [OK]       SIWE chainId validated (siwe.ts:107)
  [OK]       SIWE expirationTime enforced (siwe.ts:94,103)
  [OK]       SIWE URI validated against allowed origins (siwe.ts:91)
  [DRIFT]     HSTS value: skill says max-age=31536000, impl uses 63072000 (better — 2 years)
  [N/A]       env-validator.ts for frontend — N/A (worker config.ts covers runtime validation)
```

---

## 4. vulnerability-scanner (12 reglas) — 75% Coverage

```
  [OK]       pnpm audit — referenced in package.json scripts
  [OK]       Socket.dev — integrated via GitHub (documented in self-security-audit)
  [OK]       Lockfile committed — pnpm-lock.yaml present in repo
  [OK]       No eval()/new Function() — zero matches in worker src
  [OK]       No dangerouslySetInnerHTML with user data — only in layout.tsx for speculation rules (static, no user input)
  [OK]       docs/SECURITY.md exists — invariants documented
  [OK]       Invariant tests exist — 7 files in contracts/test/invariants/
  [OK]       Semgrep pre-push with p/smart-contracts — Decurity rules for Solidity (setup-hooks.sh)
  [OK]       TruffleHog local script — scripts/security-secret-scan.sh (--only-verified, .trufflehogignore)
  [OK]       SBOM generation — scripts/security-sbom.sh (CycloneDX + SPDX via syft)
  [DEFERRED] SLSA provenance — requires CI/CD attestation (GitHub Actions disabled)
```

---

## 5. self-security-audit (8 reglas) — 75% Coverage

```
  [OK]       Slither configured — .slither.conf.json exists
  [OK]       Invariant tests: accounting, in-duel, fees, VRF — 7 test files
  [OK]       GGA rules (blockchain-game-security) documented
  [OK]       Security skills documented — defi-security, blockchain-game-security, security-hardening-app
  [OK]       Aderyn config — aderyn.toml created (PR #662)
  [OK]       Ownership transfer via AccessControl — DEFAULT_ADMIN_ROLE grant/revoke (test/ownership-transfer.test.ts)
  [DEFERRED] Gnosis Safe multisig — not yet deployed (requires mainnet)
  [DEFERRED] OZ Monitor on Saigon — not configured
```

---

## 6. slither-analysis (10 reglas) — 100% Coverage

```
  [OK]       slither.config.json exists — filters node_modules, lib; excludes pragma, solc-version
  [OK]       solc_remaps configured — @openzeppelin/=node_modules/@openzeppelin/
  [OK]       exclude_informational: true — reduces noise
  [OK]       exclude_dependencies: not explicitly set but filter_paths covers node_modules
  [OK]       Hardhat compile prerequisite — project uses Hardhat 3
  [OK]       Solidity 0.8.28 pinned in hardhat.config.ts
  [OK]       Custom errors used (no require strings) — Slither won't flag
  [OK]       SafeERC20 used for all USDC — unchecked-transfer won't fire
  [OK]       Local execution via `pnpm security:slither` — no CI (GitHub Actions disabled)
  [OK]       SARIF optional — Slither outputs to terminal for triage
```

---

## 7. aderyn-analysis (8 reglas) — 88% Coverage

```
  [OK]       Aderyn available via npm — @cyfrin/aderyn
  [OK]       aderyn.toml config file — created (PR #662)
  [OK]       Centralization risk check — enabled via detectors
  [OK]       Custom exclude patterns — test/, mock files, push-zero-opcode, unspecific-solidity-pragma
  [OK]       Custom Aderyn detectors for CryptoDuels — 4 detectors in Z:\DEV\aderyn, 8/8 tests pass
  [DEFERRED] VS Code extension — user-specific, not verifiable
  [DEFERRED] MCP server setup — not configured
  [DEFERRED] SARIF output — not configured
```

---

## Drift Detectado

| Skill | Campo | Skill Dice | Implementacion | Nota |
|-------|-------|-----------|----------------|------|
| security-hardening-app | HSTS max-age | 31536000 (1 year) | 63072000 (2 years) | Impl es MEJOR — 2 years + preload |

---

## Acciones Pendientes

> **Nota**: GitHub Actions está deshabilitado intencionalmente (PR #205). Los items
> que asumen CI de GitHub están marcados como N/A. Las herramientas de seguridad
> se ejecutan localmente via git hooks (pre-commit/pre-push) o bajo demanda.

### P0 — Completados ✅

| # | Gap | Skill | Estado |
|---|-----|-------|--------|
| 1 | Gnosis Safe constants + ownership transfer tests | self-security-audit | ✅ PR #662, #663 merged |
| 2 | Aderyn config (aderyn.toml) | aderyn-analysis | ✅ PR #662 merged |

### P1 (primeros 30 dias)

| # | Gap | Skill | Esfuerzo | Nota |
|---|-----|-------|----------|------|
| 3 | Semgrep + p/smart-contracts rules | vulnerability-scanner | 5 min | ✅ Agregado a pre-push hook |
| 4 | TruffleHog secret scanning | vulnerability-scanner | 15 min | ✅ Script creado, falta instalar binario |
| 5 | OZ Monitor on Saigon + accounting invariant script | self-security-audit | DEFERRED | Servicio externo, requiere config |

### P2 (primeros 90 dias)

| # | Gap | Skill | Esfuerzo | Nota |
|---|-----|-------|----------|------|
| 6 | SBOM generation | vulnerability-scanner | 15 min | ✅ Script creado + syft instalado en Z:\DEV\tools |
| 7 | Bug bounty Immunefi list | self-security-audit | DEFERRED | Requiere mainnet |
| 8 | Custom Aderyn detectors for CryptoDuels | aderyn-analysis | ✅ DONE | 4 detectores en Z:\DEV\aderyn + wrapper script + 8/8 tests |
| 9 | TruffleHog local binary + secret scan | vulnerability-scanner | 10 min | ✅ Binario en Z:\DEV\tools + script actualizado |
| 10 | Gnosis Safe multisig deployment | self-security-audit | DEFERRED | Requiere mainnet |

---

## Archivos Verificados

| Archivo | Role |
|---------|------|
| `contracts/contracts/CryptoDuelsVault.sol` | Vault principal — UUPS, ReentrancyGuard, SafeERC20, CEI, custom errors |
| `contracts/contracts/GameResolver.sol` | Resolvedor stateless — VRF seed → winner |
| `apps/web/proxy.ts` | CSP nonce per-request, 9 security headers, Trusted Types |
| `apps/worker/src/ws/server.ts` | OriginValidator, IP cap, auth timeout |
| `apps/worker/src/ws/rate-limiter.ts` | Token bucket per-type, global 60/min |
| `apps/worker/src/auth/siwe.ts` | SIWE verification — domain/chain/URI/expiration |
| `apps/worker/src/auth/origin-validator.ts` | Exact + suffix pattern matching |
| `apps/worker/src/config.ts` | Env validation at startup, process.exit(1) |
| `apps/web/src/security/trusted-types.ts` | DOMPurify lazy-loaded policy |
| `contracts/.slither.conf.json` | Slither configuration |
| `docs/SECURITY.md` | Security documentation |
| `contracts/test/invariants/` | 7 invariant test files |
