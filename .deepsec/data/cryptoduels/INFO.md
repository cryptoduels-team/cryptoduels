# cryptoduels

P2P 1v1 duels on Ronin blockchain with USDC stakes. Pre-MVP, dark-first
Next.js 16 frontend (`apps/web/`) + Node.js WebSocket worker (`apps/worker/`)
+ UUPS-upgradeable Solidity 0.8.28 vault (`contracts/`). Custodial: players
deposit USDC into `CryptoDuelsVault.sol`, the worker matchmakes pairs, an
operator EOA submits the on-chain `createDuel` tx, VRF or skill resolution
picks the winner, fees split 60/20/20 (ops/RON/treasury), winners withdraw.
The product is **NOT a casino** — no chance-only games marketed as gambling;
duels are deterministic (skill) or VRF-resolved P2P matches.

## Auth shape

- **SIWE (EIP-4361)** via `SiweVerifier.verify(message, signature, expectedNonce)`
  in `apps/worker/src/auth/siwe.ts`. WS auth entry point is
  `handleAuthMessage()` in `apps/worker/src/ws/handlers.ts`. Verification runs
  ALL gates (nonce / sig / domain / chain / URI / expiration) regardless of
  early failures — uniform timing, generic `{ success: false }` response.
- **Nonce single-use** via `NonceManager.consume(nonce)` in
  `apps/worker/src/auth/nonce.ts`. 5-minute TTL, in-memory Map, deleted on
  consume. Any WS auth path that calls `verify()` without first wiring a
  consumed nonce is a replay vector.
- **`safeCompare(a, b)`** in `apps/worker/src/auth/safe-compare.ts` — constant-time
  string equality. Direct `===` on tokens/nonces/signatures is a timing leak.
- **Origin allow-list**: `OriginValidator` in `apps/worker/src/auth/origin-validator.ts`
  gates WS upgrade by `Origin` header. Hard-coded `*` or env-driven wildcards = bug.
- **No session cookies, no JWT** — auth state lives in `SessionManager`
  (`apps/worker/src/ws/sessions.ts`) keyed by socket. Recovery on reconnect
  requires fresh SIWE.

## Threat model

CryptoDuels custodies USDC. The attractive attacks:

1. **Cross-player fund movement** — player A's call mutating player B's
   `balances[addr]` / `inDuel[addr]` / `accumulatedFees[addr]`. Anywhere a
   handler reads an address from the WS message body (not `req.session.address`)
   and uses it as a key into a money mapping is a critical IDOR candidate.
2. **Mock-mode leak to production** — `apps/web/src/games/*/Mock*.{ts,tsx}`
   bots and `*MockMode*` helpers MUST guard with `assertMockMode()` at module
   scope. A mock module imported by a production code path that lacks the
   guard is a critical fund-loss escalation (mock determinism → predictable wins).
3. **VRF coordinator spoofing** — only the immutable `vrfCoordinator` address
   set in `CryptoDuelsVault` constructor may invoke
   `_fulfillRandomSeed(bytes32 requestHash, uint256 seed)`. Any other path
   that mutates `duels[id].status = RESOLVED` and pays out is a drain primitive.
4. **Operator key compromise** — operator EOA submits every fund-moving tx
   via `NonceQueue.enqueue()` in `apps/worker/src/operator/nonce-queue.ts`.
   Any `walletClient.sendTransaction` / `writeContract` / contract method
   invocation OUTSIDE `nonceQueue.enqueue()` is a parallel-tx race + nonce-collision
   bug. Mutex per player (`player-mutex.ts`) gates critical operations.
5. **Vault invariant break** — Solidity contract enforces
   `sum(balances) + totalEscrow + sum(accumulatedFees) == USDC.balanceOf(vault)`.
   Any custody mutation that doesn't keep both sides in sync = fund leak.
6. **`withdraw()` / `cancelDuel()` blocked during pause** — both MUST work
   even when `PausableUpgradeable` paused (escape hatch invariant).
   A modifier `whenNotPaused` on either function is a critical bug.
7. **VRF starvation via gas miscalibration** — `gasPriceToFulfill =
   block.basefee + vrfGasPriceOffset` (slot 14, admin-tunable `[1, 500] gwei`
   via `setVrfGasPriceOffset`). Mutating the offset outside the setter, or
   skipping bounds enforcement, parks duels in `ACTIVE` indefinitely.
8. **Saga compensation gap** — `createDuelSaga`
   (`apps/worker/src/ws/saga/create-duel-saga.ts`) chains approve →
   createDuel → notify. A catch that exits without running compensation
   leaves USDC stuck in `totalEscrow` with no off-chain duel.
9. **`DuelReaper` emergency-cancel grief** — reaper
   (`apps/worker/src/duels/duel-reaper.ts`) calls `emergencyCancel(duelId)`
   when `block.number > createdBlock + emergencyTimeoutBlocks` (slot 16,
   default 300 ≈ 600s). Bypassing the timeout, calling outside operator
   role, or front-running mid-VRF is a DoS path.

## Project-specific patterns to flag

- **`assertMockMode()` missing at module scope** in any file under
  `apps/web/src/games/**` matching `*Mock*.{ts,tsx}` or `MockMode*` — see
  `apps/web/src/games/pong/MockPongBot.ts` for the canonical pattern.
- **`writeContract` / `sendTransaction` outside `nonceQueue.enqueue(id, exec)`**
  in `apps/worker/src/operator/**` or any worker code calling the operator
  wallet. Single chokepoint enforces sequential nonces.
- **`balances[someAddress]` mutation** in any handler where `someAddress`
  derives from WS message body rather than `session.address`. Cross-player
  primitive.
- **`new SiweMessage(...)` followed by `message.verify(...)` directly** —
  bypasses `SiweVerifier.verify()`'s uniform-timing check and nonce consume.
  All SIWE must funnel through `SiweVerifier`.
- **Hex literals in Tailwind class strings** in `apps/web/**/*.tsx` (e.g.
  `bg-[#131316]`, `text-[#fafafa]`) — design system enforces tokens only.
  Indirect signal: design-system erosion, not a vuln, but worth noting.

## Known false-positives

- `apps/worker/src/__tests__/factories/**` — test fixture builders with
  hardcoded PKs / addresses. Test-only.
- `apps/web/e2e/**` + `apps/web/scripts/wallet-bridge/**` — Playwright
  wallet-bridge sidecar legitimately holds Saigon testnet PKs in
  `.env.integration.saigon.secrets` (gitignored).
- `contracts/scripts/manual-upgrade-v5.mjs` — one-shot UUPS upgrade script
  bypassing rocketh. Reads `DEPLOYER_PRIVATE_KEY` from env; not production code.
- `apps/web/src/games/**/Mock*.{ts,tsx}` files that DO have `assertMockMode()`
  at module scope — that's the correct pattern, not a finding.
- `.deepsec/**` itself — this scanning workspace. Not production.
- Any `*.test.ts` / `*.test.tsx` / `*.spec.ts` — covered by Vitest patterns;
  fixtures inside tests are intentional.
