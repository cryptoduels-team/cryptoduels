# Design: bdd-connect-auth-siwe

**Change**: `bdd-connect-auth-siwe`
**Phase**: Design (design-phase)
**Spec**: [spec.md](./spec.md)
**ADR**: ADR-0007 — BDD Layer Boundary (Real vs Mock Step Definitions)
**Date**: 2026-08-02
**Status**: Draft

---

## 1. Overview

Connect 8 Auth SIWE Gherkin scenarios to **real production code** (`SiweVerifier.verify()`, `NonceManager.generate()`, `NonceManager.consume()`) while keeping the remaining 6 scenarios mock-only (Waypoint, IP change, multi-account, no-wallet).

The BDD step definitions become an **observation layer**: they exercise real code and store outcomes in `AuthState` for Then-step assertions. Then steps verify real `AuthResult` values, not mock state assignments.

### Reference implementation

`apps/worker/src/auth/bdd-auth-siwe-connection.test.ts` (267 lines) already implements the exact wiring pattern. This design adapts that pattern for Cucumber step definitions instead of Vitest unit tests.

---

## 2. Architecture

### 2.1 Component wiring diagram

```
┌─────────────────────────────────────────────────────────┐
│                     bootBDDAuthHelper()                 │
│                                                         │
│  ioredis-mock (Redis)                                   │
│    ├── key: siwe:nonce:{nonce} = '1' EX 300            │
│    └── supports: getdel(), set(), exists(), flushall() │
│                                                         │
│  NonceManager(redis)                                    │
│    ├── generate() → Promise<string> (32-hex nonce)     │
│    └── consume(nonce) → Promise<string | null>         │
│                                                         │
│  Config (mock — see §3.2)                               │
│    ├── siweDomains.isAllowedDomain() → boolean         │
│    ├── allowedOrigins.isAllowedOrigin() → boolean      │
│    ├── chainId: number                                   │
│    ├── roninRpcUrl: string                               │
│    ├── nodeEnv: string                                   │
│    └── siweVerboseAuthLog: boolean                      │
│                                                         │
│  SiweVerifier(nonceManager, config)                     │
│    ├── verify(message, sig, nonce) → AuthResult        │
│    └── internal: parseSiweMessage (vi-mocked)          │
│    └── internal: verifySiweMessage (vi-mocked)         │
│    └── internal: safeCompare (REAL — no mock)          │
│    └── internal: PublicClient (vi-mocked via createPublicClient) │
│                                                         │
│  BDDAuthHelper { nonceManager, verifier, redis }        │
└─────────────────────────────────────────────────────────┘
```

### 2.2 `bootBDDAuthHelper()` interface

```typescript
interface BDDAuthHelper {
  nonceManager: NonceManager;
  verifier: SiweVerifier;
  redis: InstanceType<typeof Redis>;  // ioredis-mock
}

function bootBDDAuthHelper(): BDDAuthHelper;
```

**Contract**: Each call creates fresh instances and resets all vi-mocks. Intended for use inside Cucumber's `Before` hook (or per-scenario `Given`).

### 2.3 Boot sequence (per-scenario)

```
1. vi.clearAllMocks()                        // Reset vi.fn() call history
2. redis = new Redis()                       // Fresh ioredis-mock instance
3. nonceManager = new NonceManager(redis)    // Real NonceManager, mock Redis
4. config = createMockConfig()               // Config mock with defaults
5. verifier = new SiweVerifier(nonceManager, config)
6. nonce = await nonceManager.generate()     // Pre-generate for all scenarios
7. Store nonce in AuthState.nonceGenerated
8. Store config chainId in AuthState.expectedChainId (for scenario overrides)
```

### 2.4 Integration with existing BDD hooks

The existing `hooks.ts` `Before` hook boots `bootBDDWorker()` for non-auth features. Auth features get their own helper:

```typescript
// In hooks.ts or a new auth-features.ts Before hook with tag filter:
Before(
  { tags: '@auth-siwe' },  // Tag auth feature file scenarios
  async function (this: BDDWorld) {
    // 1. Reset existing state (already done in hooks.ts)
    resetAuthState();

    // 2. Boot auth helper
    const helper = bootBDDAuthHelper();
    this.state.bddAuthHelper = helper;

    // 3. Store helper references on AuthState for step access
    const authState = getAuthState();
    authState.nonceGenerated = helper.nonceManager['_currentNonce'] ?? '';
    // ... see §4 for AuthState extension
  },
);
```

**Design decision**: Rather than modifying the global `Before` hook (which affects all features), we create a tag-gated `Before` for `@auth-siwe` scenarios. The 6 mock-only scenarios don't need the auth helper and won't be tagged.

---

## 3. Mock Strategy

### 3.1 What's mocked and how

| Dependency | Mock mechanism | Rationale |
|------------|---------------|-----------|
| `viem/siwe` — `parseSiweMessage` | `vi.hoisted(() => ({ fn: vi.fn() }))` → `vi.mock('viem/siwe', ...)` | Controls parsed message fields per-scenario without needing real SIWE messages |
| `viem/siwe` — `verifySiweMessage` | `vi.hoisted(() => ({ fn: vi.fn() }))` → same `vi.mock` | Simulates RPC call result (signature verification: EOA ECDSA or EIP-1271) |
| `viem` — `createPublicClient` | `vi.hoisted(() => ({ fn: vi.fn() }))` → same `vi.mock` | Prevents actual RPC calls; SiweVerifier internally uses it but we control via mock |
| `../logger.js` | `vi.hoisted(() => ({ logger: { info: vi.fn(), warn: vi.fn() } }))` | Suppress log noise in BDD output, allow assertion on log calls |
| `Config` | Object with `vi.fn()` methods + primitive values | No dependency injection framework; Config is passed as constructor arg |
| `jose` / JWT | Not imported in SiweVerifier — stays out of scope | JWT issuance is endpoint-layer concern, not verifier |

### 3.2 Config mock factory

```typescript
function createMockConfig(overrides: {
  domainAllowed?: boolean;
  originAllowed?: boolean;
  chainId?: number;
  nodeEnv?: string;
  siweVerboseAuthLog?: boolean;
} = {}): Config {
  return {
    siweDomains: { isAllowedDomain: vi.fn().mockReturnValue(overrides.domainAllowed ?? true) },
    allowedOrigins: { isAllowedOrigin: vi.fn().mockReturnValue(overrides.originAllowed ?? true) },
    chainId: overrides.chainId ?? 2020,
    roninRpcUrl: 'http://localhost:8545',
    nodeEnv: overrides.nodeEnv ?? 'test',
    siweVerboseAuthLog: overrides.siweVerboseAuthLog ?? false,
  } as unknown as Config;
}
```

**Key design**: `as unknown as Config` cast is acceptable here because:
1. This is test code only (`specs/` directory)
2. The Config interface is wide; we only touch the fields SiweVerifier actually uses
3. Adding all fields to the mock would be noise; the vi.fn() stubs handle the rest

### 3.3 What goes real (no mock)

| Component | Why no mock |
|-----------|-------------|
| `NonceManager.generate()` | `randomBytes(16).toString('hex')` — standard library, no I/O |
| `NonceManager.consume()` | `redis.getdel()` — ioredis-mock emulates real Redis commands |
| `SiweVerifier.verify()` (control flow) | 7-gate AND logic, zero-address check, timing-safe compare |
| `safeCompare()` | Real SHA-256 + timingSafeEqual — crypto module, no I/O |
| `ioredis-mock` | Real Redis command emulation (GETDEL atomic, TTL, EXISTS) |

### 3.4 Mock setup pattern (vi.hoisted)

Following the pattern from `bdd-auth-siwe-connection.test.ts`:

```typescript
// Top-level in step definition file or a shared mock setup file
const { mockParse, mockVerify, loggerMock } = vi.hoisted(() => ({
  mockParse: vi.fn(),
  mockVerify: vi.fn(),
  loggerMock: { info: vi.fn(), warn: vi.fn() },
}));

vi.mock('viem/siwe', () => ({
  parseSiweMessage: mockParse,
  verifySiweMessage: mockVerify,
}));

vi.mock('../../apps/worker/src/logger.js', () => ({
  logger: loggerMock,
}));
```

**Why `vi.hoisted`**: The mock variables must exist before `vi.mock`'s factory function runs. `vi.hoisted` executes in the module scope before hoisting, so the `vi.fn()` calls capture the right reference.

### 3.5 Per-scenario mock configuration

Each scenario configures its vi-mocks via `mockReturnValueOnce` or `mockResolvedValueOnce`:

```typescript
// Scenario: valid SIWE signature
mockParse.mockReturnValueOnce({
  address: '0xabc...def',
  domain: 'cryptoduels.gg',
  uri: 'https://cryptoduels.gg',
  version: '1',
  chainId: 2020,
  nonce: 'abc123',
  issuedAt: new Date(),
  expirationTime: new Date(Date.now() + 300_000),
});
mockVerify.mockResolvedValueOnce(true);
```

---

## 4. AuthState Extension

### 4.1 New fields

```typescript
// In specs/support/bdd-auth-state.ts

export interface AuthState {
  // ... existing fields (unchanged) ...

  // ── Real verifier output (NEW) ─────────────────────────────────
  authResult: AuthResult | undefined;      // { success: true/false, address? }
  verifierMessage: string | undefined;     // Message string passed to verify()
  verifierSignature: string | undefined;   // Signature passed to verify()
  verifierNonce: string | undefined;       // Nonce passed to verify()
  verifierChainId: number | undefined;     // ChainId from parsed message (for assertions)

  // ── Nonce manager state (NEW) ──────────────────────────────────
  nonceGenerated: string | undefined;      // Nonce returned by generate()
  nonceConsumedValue: string | null;       // Return of consume() — '1' or null

  // ── BDD helper reference (NEW) ─────────────────────────────────
  bddAuthHelper: BDDAuthHelper | undefined; // Reference to bootBDDAuthHelper()
}
```

### 4.2 `createAuthState()` additions

```typescript
// In createAuthState() default values:
authResult: undefined,
verifierMessage: undefined,
verifierSignature: undefined,
verifierNonce: undefined,
verifierChainId: undefined,
nonceGenerated: undefined,
nonceConsumedValue: undefined,
bddAuthHelper: undefined,
```

### 4.3 No existing field changes

The 8 new fields are additions only. All existing fields (`signatureValid`, `jwtToken`, etc.) remain untouched. The 6 mock-only scenarios continue using existing fields.

---

## 5. Step Rewrite Plan

### 5.1 File: `specs/step-definitions/auth-when.steps.ts`

**Goal**: Replace state-manipulation When steps for the 8 real SIWE scenarios with real `SiweVerifier.verify()` calls.

#### Step 1: "el worker envía un mensaje SIWE al jugador con nonce único"

**Before** (mock):
```typescript
When(/^el worker envía un mensaje SIWE al jugador con nonce único$/, function () {
  const s = auth();
  s.nonce = 'nonce-unique-1';
  s.redisAvailable = true;
});
```

**After** (real):
```typescript
When(/^el worker envía un mensaje SIWE al jugador con nonce único$/, function () {
  const s = auth();
  const helper = s.bddAuthHelper;
  if (!helper) throw new Error('Auth helper not booted');

  // Generate real nonce via NonceManager (ioredis-mock)
  const nonce = await helper.nonceManager.generate();
  s.nonceGenerated = nonce;
  s.verifierNonce = nonce;
  s.redisAvailable = true;
});
```

**Key change**: `nonceGenerated` gets the real 32-hex nonce from `randomBytes(16).toString('hex')`, not a hardcoded string.

#### Step 2: "el jugador firma el mensaje SIWE con su wallet"

**Before** (mock):
```typescript
When(/^el jugador firma el mensaje SIWE con su wallet$/, function () {
  const s = auth();
  s.siweSigned = true;
  s.siweSignature = '0xsig-valid';
  s.signatureValid = true;
});
```

**After** (real — minimal change):
```typescript
When(/^el jugador firma el mensaje SIWE con su wallet$/, function () {
  const s = auth();
  s.siweSigned = true;
  // Signature is a mock — we can't have BDD steps contain real wallet signatures.
  // The real code path is: SiweVerifier.verify() receives this signature
  // and passes it to vi-mocked verifySiweMessage().
  s.siweSignature = '0x' + 'ab'.repeat(65) as `0x${string}`;
  // NOTE: signatureValid is NOT set here — it comes from the verifier result
});
```

**Key change**: Remove `s.signatureValid = true`. The "validity" is determined by the verifier, not by the step.

#### Step 3: "el worker verifica la firma contra la blockchain en red Ronin"

**Before** (mock — tautological):
```typescript
When(/^el worker verifica la firma contra la blockchain en red Ronin$/, function () {
  const s = auth();
  s.signatureValid = true;
  s.chainMismatch = false;
  s.jwtToken = createMockJWT();
  s.sessionActive = true;
  s.nonceConsumed = true;
  // ... mock state assignments
});
```

**After** (real — core of the connection):
```typescript
When(/^el worker verifica la firma contra la blockchain en red Ronin$/, async function () {
  const s = auth();
  const helper = s.bddAuthHelper;
  if (!helper) throw new Error('Auth helper not booted');

  // Call REAL SiweVerifier.verify()
  const result = await helper.verifier.verify(
    s.verifierMessage ?? buildDefaultSiweMessage(s.verifierNonce!),
    s.siweSignature ?? '0x' + 'ab'.repeat(65),
    s.verifierNonce!,
  );

  // Store REAL result in AuthState (observation layer)
  s.authResult = result;
  s.signatureValid = result.success;
  s.walletAddress = result.address;
  s.chainMismatch = false; // Will be set by chain-specific steps

  // Consume nonce (already consumed inside SiweVerifier.verify())
  // but store the consume result for Then assertions
  if (s.nonceGenerated) {
    s.nonceConsumedValue = await helper.nonceManager.consume(s.nonceGenerated);
  }

  // JWT and session are Phase 2 — keep as mock
  // s.jwtToken = createMockJWT();  ← NOT here
  // s.sessionActive = true;         ← NOT here
});
```

**Key change**: The verifier is called with real parameters. The result flows into `AuthState.authResult`. JWT/session remain mock (out of scope).

#### Step 4: "el jugador firma un mensaje SIWE con signature incorrecta"

**Before** (mock):
```typescript
When(/^el jugador firma un mensaje SIWE con signature incorrecta "([^"]+)"$/, function (signature: string) {
  const s = auth();
  s.siweSigned = true;
  s.siweSignature = signature;
  s.signatureValid = false;
  s.lastErrorCode = 'INVALID_SIGNATURE';
});
```

**After** (real):
```typescript
When(/^el jugador firma un mensaje SIWE con signature incorrecta "([^"]+)"$/, async function (signature: string) {
  const s = auth();
  s.siweSigned = true;
  s.siweSignature = signature;

  // Configure vi-mock: verifySiweMessage returns false
  mockVerify.mockResolvedValueOnce(false);

  // Call REAL verifier
  const result = await s.bddAuthHelper!.verifier.verify(
    s.verifierMessage ?? buildDefaultSiweMessage(s.verifierNonce!),
    signature,
    s.verifierNonce!,
  );

  s.authResult = result;
  s.signatureValid = result.success; // false
  s.lastErrorCode = undefined; // Verifier doesn't set codes — endpoint does
});
```

**Key change**: Error codes (`INVALID_SIGNATURE`) come from the endpoint layer, NOT the verifier. The verifier only returns `{ success: false }`. Then steps assert on `authResult.success === false`.

#### Step 5: "el jugador firma el mensaje SIWE expirado"

**Before** (mock):
```typescript
When(/^el jugador firma el mensaje SIWE expirado$/, function () {
  const s = auth();
  s.siweSigned = true;
  s.siweExpired = true;
  s.lastErrorCode = 'MESSAGE_EXPIRED';
});
```

**After** (real):
```typescript
When(/^el jugador firma el mensaje SIWE expirado$/, async function () {
  const s = auth();
  s.siweSigned = true;

  // Configure vi-mock: parsed message has expirationTime in the past
  const nonce = s.verifierNonce ?? s.nonceGenerated ?? 'expired-nonce';
  mockParse.mockReturnValueOnce({
    address: '0xabc...def',
    domain: 'cryptoduels.gg',
    uri: 'https://cryptoduels.gg',
    version: '1',
    chainId: 2020,
    nonce: nonce,
    issuedAt: new Date(Date.now() - 600_000),
    expirationTime: new Date(Date.now() - 60_000), // EXPIRED
  });
  mockVerify.mockResolvedValueOnce(true); // Signature is valid but time fails

  const result = await s.bddAuthHelper!.verifier.verify(
    buildDefaultSiweMessage(nonce),
    s.siweSignature ?? '0x' + 'ab'.repeat(65),
    nonce,
  );

  s.authResult = result;
  s.siweExpired = true; // For Then assertions that check this field
});
```

**Key change**: The expiration is controlled via the vi-mocked `parseSiweMessage` return value, not by setting a boolean flag.

#### Step 6: "el jugador intenta autenticar con wallet de contrato inteligente (EIP-1271)"

Implementation: mock `verifySiweMessage` to return `true` (simulating EIP-1271 contract wallet signature verification).

```typescript
When(/^el jugador intenta autenticar con wallet de contrato inteligente \(EIP-1271\)$/, async function () {
  const s = auth();
  s.walletAddress = '0xcontract...eip1271';

  // EIP-1271: verifySiweMessage auto-detects and calls eth_call
  mockVerify.mockResolvedValueOnce(true);

  const result = await s.bddAuthHelper!.verifier.verify(
    buildDefaultSiweMessage(s.verifierNonce ?? s.nonceGenerated!),
    s.siweSignature ?? '0xeip1271sig',
    s.verifierNonce ?? s.nonceGenerated!,
  );

  s.authResult = result;
});
```

#### Step 7: "el mensaje SIWE tiene chainId N pero wallet envía firma desde Mainnet"

**Before** (mock):
```typescript
When(/^el mensaje SIWE tiene chainId (\d+) \(Ronin\) pero wallet envía firma desde Mainnet$/, function (chainId: string) {
  const s = auth();
  s.chainMismatch = true;
  s.lastErrorCode = 'WRONG_CHAIN';
});
```

**After** (real):
```typescript
When(/^el mensaje SIWE tiene chainId (\d+) \(Ronin\) pero wallet envía firma desde Mainnet$/, async function (chainId: string) {
  const s = auth();
  const messageChainId = parseInt(chainId, 10);

  // Configure mock: parsed message has WRONG chainId
  mockParse.mockReturnValueOnce({
    address: '0xabc...def',
    domain: 'cryptoduels.gg',
    uri: 'https://cryptoduels.gg',
    version: '1',
    chainId: messageChainId,  // e.g., 1 (Ethereum) — NOT 2020 (Ronin)
    nonce: s.verifierNonce ?? s.nonceGenerated!,
    issuedAt: new Date(),
    expirationTime: new Date(Date.now() + 300_000),
  });
  mockVerify.mockResolvedValueOnce(true); // Sig is valid but chain fails

  const result = await s.bddAuthHelper!.verifier.verify(
    buildDefaultSiweMessage(s.verifierNonce ?? s.nonceGenerated!),
    s.siweSignature ?? '0x' + 'ab'.repeat(65),
    s.verifierNonce ?? s.nonceGenerated!,
  );

  s.authResult = result;
  s.chainMismatch = true; // For Then assertions
  s.verifierChainId = messageChainId;
});
```

**Key change**: Chain mismatch is detected by the real verifier's `fields.chainId === this.cfg.chainId` check. No manual flag-setting.

#### Step 8: "Ataque de replay con nonce ya consumido"

**Before** (mock):
```typescript
When(/^el jugador envía la misma firma SIWE con nonce "([^"]+)"$/, function (nonce: string) {
  const s = auth();
  if (s.nonce === nonce && s.nonceConsumed) {
    s.lastErrorCode = 'NONCE_CONSUMED';
  }
});
```

**After** (real):
```typescript
When(/^el jugador envía la misma firma SIWE con nonce "([^"]+)"$/, async function (nonce: string) {
  const s = auth();

  // Pre-condition: nonce was already consumed during step 3 (verify call)
  // The verifier's NonceManager.consume() already consumed it.
  // This step simulates a replay: call verify again with the same nonce.
  // The verifier will try to consume again → returns null → nonceValid = false

  mockParse.mockReturnValueOnce({
    address: '0xabc...def',
    domain: 'cryptoduels.gg',
    uri: 'https://cryptoduels.gg',
    version: '1',
    chainId: 2020,
    nonce: nonce,
    issuedAt: new Date(),
    expirationTime: new Date(Date.now() + 300_000),
  });
  mockVerify.mockResolvedValueOnce(true);

  const result = await s.bddAuthHelper!.verifier.verify(
    buildDefaultSiweMessage(nonce),
    s.siweSignature ?? '0x' + 'ab'.repeat(65),
    nonce,
  );

  s.authResult = result;
  // nonceConsumedValue should be null (already consumed by first verify call)
  s.nonceConsumedValue = await s.bddAuthHelper!.nonceManager.consume(nonce);
});
```

### 5.2 File: `specs/step-definitions/auth-shared.steps.ts`

#### Given: "el worker generó nonce N en Redis con TTL 300s"

**Before** (mock):
```typescript
Given(/^el worker generó nonce "([^"]+)" en Redis con TTL 300s$/, function (nonce: string) {
  const s = auth();
  s.nonce = nonce;
  s.nonceConsumed = false;
  s.nonceExpired = false;
  s.redisAvailable = true;
});
```

**After** (real — for connected scenarios):
```typescript
Given(/^el worker generó nonce "([^"]+)" en Redis con TTL 300s$/, async function (nonce: string) {
  const s = auth();
  const helper = s.bddAuthHelper;
  if (!helper) throw new Error('Auth helper not booted');

  // Use the pre-generated nonce from the helper
  // (bootBDDAuthHelper already called generate() in Before hook)
  s.verifierNonce = helper.nonceManager['_currentNonce'] ?? nonce;
  s.nonceGenerated = s.verifierNonce;
  s.nonceConsumed = false;
  s.nonceExpired = false;
  s.redisAvailable = true;
});
```

**Key change**: The nonce is stored in Redis via real `NonceManager.generate()`, not a hardcoded string.

### 5.3 File: `specs/step-definitions/auth/auth-when.ts`

This file uses a different pattern (Cucumber `BDDWorld` instead of `AuthState`). The 5 steps in this file are **generic auth steps** used by multiple scenarios. We keep them as-is for now — they push to `wsMessages` which Then steps inspect. They're not SIWE-specific.

**Decision**: No changes to `auth/auth-when.ts` or `auth/auth-then.ts`. These are generic step definitions that don't touch SIWE verification. The SIWE-specific steps are in `auth-when.steps.ts` and `auth-shared.steps.ts`.

### 5.4 File: `specs/step-definitions/auth-then.steps.ts`

Then steps for connected scenarios change from asserting mock fields to asserting `AuthState.authResult`:

**Before** (mock):
```typescript
Then(/^el worker devuelve un token JWT válido$/, function () {
  const s = auth();
  expect(s.jwtToken).toBeDefined(); // Mock-assigned
});
```

**After** (real):
```typescript
Then(/^el worker devuelve un token JWT válido$/, function () {
  const s = auth();
  // JWT is Phase 2 — for now, assert on the verifier result that
  // would lead to JWT issuance.
  expect(s.authResult?.success).toBe(true);
});
```

---

## 6. Error Handling

### 6.1 Error propagation design

```
SiweVerifier.verify()
  → returns AuthResult { success: false }  (uniform for all failures)
  → logs: 'auth:failed { reason: 'verification_failed' }' (production)
  → logs: 'auth:failed { nonceValid: false, ... }' (test/dev with siweVerboseAuthLog)

Then step assertions:
  → s.authResult.success === false  (not s.lastErrorCode === 'INVALID_SIGNATURE')
  → s.authResult.address === undefined (not s.walletAddress === undefined)
```

**Critical design decision**: Error codes (`INVALID_SIGNATURE`, `WRONG_CHAIN`, `MESSAGE_EXPIRED`) are **endpoint-layer concerns**, not verifier concerns. The verifier returns only `{ success: boolean, address? }`. Then steps assert on `success` and `address` presence/absence.

### 6.2 Error code mapping (for reference, NOT in BDD steps)

| Scenario | Failing gate | Error code (endpoint layer) | BDD assertion |
|----------|-------------|---------------------------|---------------|
| Invalid signature | `sigValid = false` | `INVALID_SIGNATURE` | `authResult.success === false` |
| Expired message | `timeValid = false` | `MESSAGE_EXPIRED` | `authResult.success === false` |
| Wrong chain | `chainValid = false` | `WRONG_CHAIN` | `authResult.success === false` |
| Replay (nonce consumed) | `nonceValid = false` | `NONCE_CONSUMED` | `authResult.success === false` |
| Nonce expired | `nonceValid = false` | `NONCE_EXPIRED` | `authResult.success === false` |
| EIP-1271 success | `sigValid = true` (via eth_call) | N/A | `authResult.success === true` |
| Valid login | All gates pass | N/A | `authResult.success === true` |
| Valid login (nonce) | All gates pass | N/A | `authResult.success === true` |

### 6.3 Failure scenarios in BDD steps

When a BDD step needs to verify a specific failure mode, it configures the vi-mocks to trigger that specific gate:

```typescript
// To test chain mismatch:
mockParse.mockReturnValueOnce({
  // ... other fields
  chainId: 1,  // Ethereum mainnet, NOT Ronin (2020)
});
mockVerify.mockResolvedValueOnce(true);  // Sig is valid

// The verifier will fail at chainValid gate: false
// Then step: expect(s.authResult?.success).toBe(false);
```

---

## 7. Test Verification

### 7.1 Verification commands

After implementation, the following must pass:

```bash
# Run all BDD auth scenarios (14 total: 8 connected + 6 mock-only)
pnpm test:bdd --module authentication

# Run only auth-siwe tagged scenarios
pnpm test:bdd --tags '@auth-siwe'

# Verify no regressions in non-auth BDD scenarios
pnpm test:bdd --module matchmaking
```

### 7.2 Proof of real code execution

The 8 connected scenarios must demonstrate real verifier calls:

```typescript
// In each connected scenario's When step:
expect(mockParse).toHaveBeenCalled();           // parseSiweMessage was called
expect(mockVerify).toHaveBeenCalled();           // verifySiweMessage was called
expect(s.authResult).toBeDefined();              // Real result stored
expect(s.authResult?.success).toBeDefined();     // Real success value
```

**Anti-pattern check** (grep for these in SIWE When steps):
- `this.state.signatureValid = true` → should NOT appear in connected scenarios
- `this.state.jwtToken = createMockJWT()` → should NOT appear in connected scenarios
- `this.state.sessionActive = true` → should NOT appear in connected scenarios

### 7.3 Verification checklist

- [ ] `bootBDDAuthHelper()` creates fresh instances on each call
- [ ] `NonceManager.generate()` returns 32-hex nonce stored in ioredis-mock
- [ ] `NonceManager.consume()` returns '1' first time, null second time
- [ ] `SiweVerifier.verify()` called with real message, signature, nonce
- [ ] `AuthState.authResult` contains real `AuthResult` from verifier
- [ ] vi-mocks (`parseSiweMessage`, `verifySiweMessage`) controlled per-scenario
- [ ] Config mock has `isAllowedDomain`, `isAllowedOrigin`, `chainId`, `roninRpcUrl`
- [ ] 8 scenarios produce real verifier calls (proven by mock call counts)
- [ ] 6 mock-only scenarios unchanged (same regex steps, same state manipulation)
- [ ] No `bootBDDWorker()` modification (auth gets its own helper)
- [ ] All 14 scenarios pass with 0 failures

### 7.4 Edge case verification

| Edge case | How verified |
|-----------|-------------|
| Nonce consumed twice | `nonceConsumedValue === null` after second consume |
| Expired message | `authResult.success === false` when `expirationTime` in past |
| Chain mismatch | `authResult.success === false` when `chainId !== cfg.chainId` |
| Invalid signature | `authResult.success === false` when `verifySiweMessage` returns false |
| EIP-1271 contract wallet | `authResult.success === true` when `verifySiweMessage` returns true (mock simulates eth_call) |
| Zero-address defense | `authResult.success === false` even if sig is valid and address is 0x000...000 |
| Malformed SIWE message | `authResult.success === false` — all flags remain false on catch |
| Missing required fields | `authResult.success === false` — `wellFormed` check fails |

---

## 8. File-by-file change summary

### `apps/worker/tests/bdd-helpers.ts`

**Change**: Add `bootBDDAuthHelper()` function (top of file, after `bootBDDWorker`).

**New imports**:
```typescript
import Redis from 'ioredis-mock';
import { NonceManager } from '../src/auth/nonce.js';
import { SiweVerifier } from '../src/auth/siwe.js';
import type { Config } from '../src/config.js';
```

**New function** (~60 lines):
```typescript
export function bootBDDAuthHelper(): BDDAuthHelper {
  const redis = new Redis();
  const nonceManager = new NonceManager(redis);
  const config = createMockConfig();
  const verifier = new SiweVerifier(nonceManager, config);
  return { nonceManager, verifier, redis };
}
```

### `specs/support/bdd-auth-state.ts`

**Change**: Add 8 new fields to `AuthState` interface + `createAuthState()` defaults.

**Fields**: `authResult`, `verifierMessage`, `verifierSignature`, `verifierNonce`, `verifierChainId`, `nonceGenerated`, `nonceConsumedValue`, `bddAuthHelper`.

### `specs/support/bdd-auth-fixtures.ts`

**Change**: Add `createMockConfig()` factory function.

### `specs/step-definitions/auth-when.steps.ts`

**Change**: Rewrite 8 SIWE When steps to call `SiweVerifier.verify()` instead of setting state flags.

**Steps modified**: Lines 32-44 (verify signature), 46-54 (invalid sig), 56-61 (expired), 143-146 (EIP-1271), 155-160 (wrong chain), 75-81 (replay), plus the nonce generation step at line 19.

**Steps NOT modified**: Deposit, withdraw, balance, session, Waypoint steps (lines 63-73, 105-141, 173-496).

### `specs/step-definitions/auth-shared.steps.ts`

**Change**: Modify SIWE-specific Given steps to use `bootBDDAuthHelper()`.

**Steps modified**: "el worker generó nonce N en Redis" (line 188), "el worker envía un mensaje SIWE con nonce UUID" (line 172).

**Steps NOT modified**: All deposit, withdraw, balance, session, and Waypoint Given steps.

### `specs/support/hooks.ts`

**Change**: Add tag-gated `Before` hook for auth-siwe scenarios that calls `bootBDDAuthHelper()`.

```typescript
Before(
  { tags: '@auth-siwe' },
  async function (this: BDDWorld) {
    resetAuthState();
    const helper = bootBDDAuthHelper();
    const authState = getAuthState();
    authState.bddAuthHelper = helper;
    authState.nonceGenerated = await helper.nonceManager.generate();
    authState.verifierNonce = authState.nonceGenerated;
  },
);
```

---

## 9. Risks and Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| ioredis-mock `getdel` support | Nonce consumption fails silently | Verified in `bdd-auth-siwe-connection.test.ts` — works correctly |
| vi-mock hoisting order | `vi.hoisted` vars undefined in `vi.mock` factory | Use `vi.hoisted()` pattern from reference test |
| Step timing (async) | Cucumber step timeout if verifier hangs | `SiweVerifier.verify()` is sync after vi-mock — no actual RPC calls |
| Config mock missing fields | TypeScript compilation error or runtime undefined | Use `as unknown as Config` cast; add fields lazily as needed |
| Cross-scenario state leakage | Nonce from scenario A used in scenario B | `vi.clearAllMocks()` + fresh `Redis()` in each `bootBDDAuthHelper()` call |
| 6 mock-only scenarios break | Gherkin steps no longer match | Only modify SIWE-specific steps; use `@auth-siwe` tag to scope |

---

## 10. Open Questions

1. **Should `bootBDDAuthHelper()` be in `bdd-helpers.ts` or a new `bdd-auth-helpers.ts`?**
   - *Decision*: `bdd-helpers.ts` for now (single helpers file). If auth helper grows beyond 100 lines, extract to `bdd-auth-helpers.ts`.

2. **Should the `Before` hook in `hooks.ts` be modified, or should a separate `auth-hooks.ts` file be created?**
   - *Decision*: Separate `specs/support/auth-hooks.ts` to keep `hooks.ts` clean and avoid tag-gating the main hook.

3. **How do we handle the `buildDefaultSiweMessage()` helper?**
   - *Decision*: Create as a private function in the step definition file or in `bdd-auth-fixtures.ts`. It constructs a valid SIWE message string from parsed fields.

---

## 11. Implementation Order

1. **AuthState extension** — Add 8 new fields to `bdd-auth-state.ts`
2. **Config mock factory** — Add `createMockConfig()` to `bdd-auth-fixtures.ts`
3. **bootBDDAuthHelper()** — Add to `bdd-helpers.ts`
4. **Auth hooks** — Create `auth-hooks.ts` with tag-gated `Before`
5. **When steps** — Rewrite 8 SIWE When steps in `auth-when.steps.ts`
6. **Given steps** — Modify SIWE Given steps in `auth-shared.steps.ts`
7. **Then steps** — Update SIWE Then assertions in `auth-then.steps.ts`
8. **Verify** — Run `pnpm test:bdd --module authentication`