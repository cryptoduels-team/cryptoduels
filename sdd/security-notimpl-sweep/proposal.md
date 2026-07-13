# Proposal: Security NOT_IMPL Sweep

## Intent

Close 14 security NOT_IMPL items from the `pendiente-security.md` audit (2026-07-13). The audit found 0 violations, 17 NOT_IMPLs, and 12 skips. This change implements the 14 NOT_IMPLs marked for pre-MVP delivery (items 5, 6, 14 deferred as Post-MVP), covering invariant testing, timelock, token revocation, SIWE re-validation, config refactoring, and Trusted Types enforcement. These are critical pre-mainnet hardening items.

## Scope

### In Scope (11 items)
- **Contracts**: Foundry invariant tests (4 formal invariants), OZ TimelockController integration, USDC approval revocation post-deposit
- **Worker**: On-demand SIWE re-validation before fund actions, env-validator.ts refactor, rate-limiter doc alignment
- **Frontend proxy.ts**: Extract CSP config, security headers, WS origin validator to separate files, create trusted-types JS policy, switch Trusted Types from report-only to enforce
- **Tooling**: Aderyn `--highs-only` pre-commit gate
- **Docs**: Update security-examples.md to match all refactored code

### Out of Scope
- Commit-reveal contracts (items 5, 6 — Post-MVP)
- COEP chess exception (item 7 — no code change needed, document rationale)
- Custom Rust Aderyn detectors (item 14 — Post-MVP)
- Slither CI job (separate change)
- TruffleHog / Semgrep CI (separate change)
- Medusa fuzzing (Post-MVP)

## Capabilities

### New Capabilities
- `invariant-testing`: Foundry + Medusa invariant test specs for 4 formal invariants
- `timelock-upgrades`: OZ TimelockController as UUPS proxy owner with 24h delay
- `token-revocation`: Post-deposit USDC approval revocation (contract + frontend)
- `siwe-revalidation`: On-demand SIWE signature re-verification before critical fund operations
- `trusted-types-enforce`: DOM XSS policy enforcement via Trusted Types API

### Modified Capabilities
- `security-headers`: CSP and security headers extracted from proxy.ts and server.ts into dedicated modules
- `env-validation`: Worker config validation aligned with security-examples.md pattern
- `rate-limiting-docs`: security-examples.md examples updated to match actual token bucket implementation

## Approach

### Layer 1 — Contracts (3 items)
1. **Invariant tests**: Create `contracts/test/invariants/` with 4 Foundry invariant specs. Use `forge invariant` with `targetContract(InvariantTest)` selectors. Test: (a) `sum(balances)+totalEscrow+sum(accFees) == USDC.balanceOf(vault)`, (b) `inDuel[player] == 0 || inDuel[player] == 1` (no simultaneous duels), (c) `fee == entryAmount * feeBps / 10000` (exact fee), (d) VRF callback idempotency (same requestHash processed once). No Foundry setup exists yet — initialize `forge init`, add `foundry.toml`.

2. **Timelock**: Deploy `TimelockController(24h, [admin], [admin], 0)` as new proxy owner. Vault's `_authorizeUpgrade` checks `owner() == timelock`. Front-end upgrade flow targets timelock address. Keep `Ownable2Step` as fallback admin path. Migration script: deploy timelock → transfer proxy ownership → renounce direct admin.

3. **Token revocation**: Vault `deposit()` calls `USDC.approve(address(this), 0)` after successful transfer. Frontend `approveAndDeposit` flow: approve exact amount → deposit → approve(0). Use `SafeERC20.safeIncreaseAllowance` for the deposit, then `safeDecreaseAllowance` to 0.

### Layer 2 — Worker (3 items)
4. **SIWE re-validation**: Before `queue:join`, `deposit`, `withdraw` WS messages, validate current SIWE signature against server nonce store. Pattern: store `sessionId → {signature, timestamp}`. On fund action, re-verify via `siwe.verifyMessage()`. If stale (>30min) or invalid, close with `SESSION_EXPIRED`. No periodic timer — on-demand only (matches grill decision).

11. **Rate limiter doc alignment**: Update `security-examples.md` to show actual token bucket implementation (not Redis sliding window). Document per-type capacity/refill table, WeakMap cleanup, global 60 msg/60s limit.

16. **env-validator.ts refactor**: Move `packages/shared/src/env.ts` pattern to `apps/worker/src/config/env.ts` matching `security-examples.md` reference: Zod schema with `z.string().regex()` for addresses/keys, `process.exit(1)` on failure, typed `env` export. Align with Zod 4 `z.string().bool()` pattern.

### Layer 3 — Frontend proxy.ts extraction (6 items)
8. **csp-config.ts**: Extract CSP build logic from `proxy.ts:72-88` + `93-94` into `apps/web/src/lib/csp-config.ts`. Export `buildCsp(nonce, isProd, isIntegration)`. Keep `proxy.ts` as thin orchestrator.

9. **security-headers.ts**: Extract HDR-2 through HDR-9 from `proxy.ts:112-136` into `apps/web/src/lib/security-headers.ts`. Export `setSecurityHeaders(response)`. Each header as named function for testability.

10. **ws-origin-validator.ts**: Extract `isAllowedOrigin` from `server.ts:90` into `apps/worker/src/auth/origin-validator.ts`. Use existing `OriginValidator` class (already referenced in skill docs).

12. **trusted-types.ts**: Create `apps/web/src/lib/trusted-types.ts` — JS policy registration for DOMPurify, Sentry Replay, and game animations. Register policies via `trustedTypes.createPolicy()`.

15. **Enforce Trusted Types**: Switch CSP from `Content-Security-Policy-Report-Only` to `Content-Security-Policy` with `require-trusted-types-for 'script'`. Add `trusted-types default react react-dom dompurify sentry-replay;` to policy allow-list.

17. **security-examples.md**: Create/update `references/security-examples.md` in `security-hardening-app` skill with all refactored code examples matching actual implementations.

### Layer 4 — Tooling (1 item)
13. **Aderyn pre-commit gate**: Add to `.pre-commit-hooks.yaml` or `package.json` scripts: `aderyn --highs-only --no-progress .`. Gate fails CI on any HIGH finding. Use existing `aderyn.toml` exclude patterns.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `contracts/foundry.toml` | New | Foundry project setup for invariant testing |
| `contracts/test/invariants/` | New | 4 invariant test specs |
| `contracts/contracts/CryptoDuelsVault.sol` | Modified | Timelock owner check, approval revocation |
| `contracts/deploy/` | New | TimelockController deployment script |
| `apps/web/src/lib/csp-config.ts` | New | Extracted CSP builder |
| `apps/web/src/lib/security-headers.ts` | New | Extracted security headers |
| `apps/web/src/lib/trusted-types.ts` | New | JS Trusted Types policy registration |
| `apps/web/proxy.ts` | Modified | Thin orchestrator, imports from extracted modules |
| `apps/worker/src/auth/origin-validator.ts` | New/Modified | WS origin validation extraction |
| `apps/worker/src/ws/server.ts` | Modified | Import origin validator |
| `apps/worker/src/config/env.ts` | New | Refactored env validation |
| `apps/worker/src/auth/siwe-revalidator.ts` | New | On-demand SIWE re-validation |
| `apps/worker/src/ws/handlers.ts` | Modified | Add re-validation gate |
| `.pre-commit-config.yaml` | New | Aderyn --highs-only gate |
| `.opencode/skills/security-hardening-app/references/security-examples.md` | Modified | Code examples match refactored code |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Foundry setup breaks existing Hardhat workflow | Low | Keep Hardhat tests; add `foundry.toml` alongside |
| Timelock slows upgrade urgency | Low | 24h delay is documented and expected; emergency path via Ownable2Step |
| SIWE re-validation adds latency to fund actions | Low | Async pre-check; cache valid signature for 30min window |
| Trusted Types enforcement breaks third-party scripts | Medium | Report-only rollout first (existing), then enforce after fixing violations |
| Proxy.ts split increases import complexity | Low | Each module has single responsibility; thin proxy.ts is cleaner |
| Token revocation edge case: user needs to deposit again | Low | `approve(0)` only after confirmed deposit; user can re-approve freely |

## Rollback Plan

- **Contracts**: Deploy backup proxy (UUPS supports upgradeToAndCall); revert vault.sol changes; remove timelock deployment
- **Frontend**: Revert proxy.ts, server.ts, and new lib files to pre-change state via git revert
- **Worker**: Revert SIWE re-validation and env.ts changes; revert rate-limiter doc
- **Tooling**: Remove pre-commit hook entry
- **All**: Each layer is independently revertable — deploy contracts rollback first, then code

## Dependencies

- Foundry toolchain installation for invariant tests
- TimelockController from OpenZeppelin v5 (already available as dependency)
- Ronin mainnet deployment requires timelock address in env config
- Trusted Types enforcement requires CSP violation audit completion

## Success Criteria

- [ ] 4 Foundry invariant tests pass with `forge invariant --fork-url` (accounting balance, inDuel consistency, fee exactness, VRF idempotency)
- [ ] TimelockController deployed and verified as proxy owner on Saigon
- [ ] USDC approval revoked to 0 after every successful deposit (on-chain verified)
- [ ] SIWE re-validation blocks fund actions with expired/invalid signatures
- [ ] proxy.ts reduced below 80 lines (from 150); CSP and headers in dedicated files
- [ ] WS origin validation in dedicated module, imported by server.ts
- [ ] Trusted Types enforced (not report-only) with all known policies registered
- [ ] Aderyn `--highs-only` pre-commit gate present and failing on HIGH findings
- [ ] security-examples.md code examples match all refactored implementations
- [ ] Zero new violations in `verify-skills --deep --group security`

## Size Budget Assessment

- **Estimated changed lines**: ~800-1000 (additions + deletions)
- **400-line budget risk**: High
- **Chained PRs recommended**: Yes
- **Decision needed before apply**: Yes

Recommended PR chain:
1. **PR #1** — Frontend proxy.ts extraction (items 8, 9, 10, 12, 15) + security-examples.md (#17)
2. **PR #2** — Worker changes (items 4, 11, 16)
3. **PR #3** — Contracts (items 1, 2, 3) + Aderyn gate (#13)
