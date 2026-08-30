# Delta Spec: bdd-connect-auth-siwe

**Phase**: Spec (spec-phase)
**Change**: `bdd-connect-auth-siwe`
**ADR**: ADR-0007 — BDD Layer Boundary (real vs mock step definitions)
**Target**: Connect 8 Auth SIWE Gherkin scenarios to real `SiweVerifier` + `NonceManager` code

---

## 1. Goal

Replace state-manipulation When steps in the 8 real Auth SIWE scenarios with calls to **real production code** (`SiweVerifier.verify()`, `NonceManager.generate()`, `NonceManager.consume()`).

The `bdd-auth-state.ts` singleton becomes the **observation layer**: it reads outcomes from the real verifier and exposes them to Then steps for assertions. Then steps verify *real* `AuthResult` values, not mock state assignments.

This converts the auth-siwe feature file from `@specification-only` to `@connected`. All 14 scenarios remain in the `.feature` file — 8 become real, 6 stay mock-only (non-SIWE scenarios).

---

## 2. Scenarios

### 8 Real (connected to `SiweVerifier.verify()`)
| # | Feature Scenario | What goes real |
|---|---|---|
| 1 | Login exitoso con firma SIWE válida | `SiweVerifier.verify(message, sig, nonce)` → `{ success: true, address }` |
| 2 | Login con firma inválida | `SiweVerifier.verify(message, badSig, nonce)` → `{ success: false }` |
| 3 | Login con mensaje SIWE expirado | `SiweVerifier.verify(expiredMessage, sig, nonce)` → `{ success: false }` (timeValid fails) |
| 4 | Nonce válido no consumido (primera vez) | `NonceManager.generate()` + `NonceManager.consume()` + `verify()` |
| 5 | Nonce expirado antes de firma | `NonceManager.consume()` on non-existent nonce → `null` |
| 6 | SIWE con wallet de contrato inteligente (EIP-1271) | `verifySiweMessage` auto-detects EIP-1271 → `true` |
| 7 | Intentar autenticar con wallet de red equivocada | `verifySiweMessage` chainId mismatch → `{ success: false }` (chainValid fails) |
| 8 | Ataque de replay con nonce ya consumido | `NonceManager.consume()` returns `null` on second call |

### 6 Mock-only (stay as-is, no change)
| # | Feature Scenario | Why mock |
|---|---|---|
| 9 | Login desde IP nueva (re-autenticación) | IP tracking = endpoint handler logic, not verifier |
| 10 | Login con Ronin Waypoint JWT | Waypoint JWT = JWKS validation, separate auth flow |
| 11 | JWT Waypoint expirado | JWT expiry = jose library, not SIWE |
| 12 | JWKS key rotation | JWKS key management, not SIWE verifier |
| 13 | Intentar autenticar sin wallet conectada | Frontend connection state, not verification |
| 14 | Usuario con múltiples cuentas | Session isolation, not signature verification |

These 6 scenarios remain in the feature file with their current state-manipulation steps. They will be tagged `@specification-only` in the metadata layer.

---

## 3. Interfaces

### 3.1 `bootBDDAuthHelper()` — bdd-helpers.ts entry point

```typescript
interface BDDAuthHelper {
  nonceManager: NonceManager;           // Redis-backed (RedisMock instance)
  verifier: SiweVerifier;               // With injected nonceManager + mock config
  redis: Redis;                         // The underlying mock instance (for Then assertions on Redis state)
}

function bootBDDAuthHelper(): BDDAuthHelper;
```

The helper creates:
- A `RedisMock` instance (`ioredis-mock` or equivalent)
- A `NonceManager` backed by that mock
- A `Config` mock with domain/origin validators, chainId, and mock RPC
- A `SiweVerifier` wired with the nonceManager and config mock
- vi-mocked `parseSiweMessage` and `verifySiweMessage` (viem/siwe) to control outcomes

**Contract**: Each call resets internal mocks. Intended for use inside Cucumber's `Before` hook for auth features.

### 3.2 AuthResult bridging

`SiweVerifier.verify()` returns `AuthResult`:
```typescript
interface AuthResult {
  readonly success: boolean;
  readonly address?: `0x${string}`;
}
```

The bridge reads this into `AuthState`:
```typescript
auth.state.authResult = result;  // AuthResult from real verify() call
```

**No mapping of error codes** — `AuthResult` has no codes. Error codes like `INVALID_SIGNATURE` come from the endpoint handler layer, not the verifier. Then steps assert on `success` boolean and `address` presence/absence, NOT on error code strings.

### 3.3 AuthState extensions

Three new fields in `bdd-auth-state.ts`:

```typescript
export interface AuthState {
  // ... existing fields ...

  // Real verifier output (NEW)
  authResult: AuthResult | undefined;      // { success: true/false, address? }
  verifierMessage: string | undefined;      // The message string passed to verify()
  verifierSignature: string | undefined;    // The signature passed to verify()
  verifierNonce: string | undefined;        // The nonce passed to verify()

  // Nonce manager state (NEW)
  nonceGenerated: string | undefined;       // Nonce returned by NonceManager.generate()
  nonceConsumedValue: string | null;        // Return value of NonceManager.consume()
}
```

No fields changed for existing deposit/withdraw/balance/sessions scenarios.

---

## 4. Data Flow

### 4.1 Given → When → Then for connected scenarios

```
Given (auth-shared.steps.ts):
  → bootBDDAuthHelper()          // Creates RedisMock, NonceManager, SiweVerifier
  → NonceManager.generate()      // Returns nonce string, stores in AuthState
  → AuthState.nonceGenerated     // The actual nonce from the mock Redis
  → vi.mock(viem/siwe) setup     // parseSiweMessage returns controllable fields

When (auth-when.steps.ts):
  → SiweVerifier.verify(message, signature, nonce)
  → Reads from AuthState:
    - AuthState.nonceGenerated  → the expected nonce
    - AuthState.siweSignature   → the signature string
    - AuthState.verifierMessage → the message string
  → Stores result in AuthState:
    - AuthState.authResult = result
    - AuthState.nonceConsumedValue = nonceManager.consume() return

Then (auth-then.steps.ts):
  → AuthState.authResult.success === true/false   // Real outcome
  → AuthState.authResult.address === expected / undefined   // Address presence
  → RedisMock keys checked: siwe:nonce:{nonce} not present (consumed)
  → vi-mock call counts checked: parseSiweMessage called once, etc.
```

### 4.2 Boot sequence (Before hook)

```
Before (@bdd tag on auth feature):
  1. super().reset()   // Existing BDDWorld reset
  2. authHelper = bootBDDAuthHelper()
  3. authHelper.nonceManager.generate()  // Generates the nonce for all scenarios
  4. NonceManager stored in auth helper
  5. vi-mocks cleared
```

### 4.3 Scenario wiring — example: "Login exitoso con firma SIWE válida"

**Given**:
1. `resetAuthState()` — cleans AuthState
2. `authHelper = bootBDDAuthHelper()` — creates RedisMock, NonceManager, verifier with vi-mocked viem/siwe
3. `authHelper.nonceManager.generate()` → returns `"abc123"` (stored in nonce mock)
4. `AuthState.nonceGenerated = "abc123"`, `AuthState.redisAvailable = true`

**When** (3 steps):
1. "el worker envía un mensaje SIWE al jugador con nonce único"
   - Reads stored nonce from `bootBDDAuthHelper().nonceManager`
   - Sets `AuthState.verifierNonce = "abc123"`
   - `vi.mock(viem/siwe)` → `parseSiweMessage` returns valid fields containing nonce `"abc123"`
2. "el jugador firma el mensaje SIWE con su wallet"
   - `AuthState.siweSigned = true`, `AuthState.siweSignature = "0xvalid"`
3. "el worker verifica la firma contra la blockchain en red Ronin"
   - Calls `authHelper.verifier.verify(message, signature, nonce)` — REAL CODE
   - vi-mocked `verifySiweMessage` returns `true`
   - vi-mocked `parseSiweMessage` returns well-formed fields
   - Stores `AuthState.authResult = { success: true, address: "0x1234..." }`
   - `NonceManager.consume()` returns `"1"` (consumed in mock Redis)

**Then**:
1. "el worker devuelve un token JWT válido" → `AuthState.authResult.success === true` (real)
2. "el jugador queda autenticado en sesión" → `AuthState.sessionActive = true` (mock, out of scope)
3. "el nonce se marca como consumido en Redis" → Redis mock: `siwe:nonce:{nonce}` key does NOT exist

---

## 5. Mock Boundaries

### 5.1 What stays mocked

| Layer | Mock mechanism | Why |
|-------|---------------|-----|
| `viem/siwe` — `parseSiweMessage` | `vi.fn().mockReturnValue({...fields})` | Controls message parsing per-scenario without needing real signed messages in BDD steps |
| `viem/siwe` — `verifySiweMessage` | `vi.fn().mockResolvedValue(true/false)` | Simulates RPC call result (signature verification outcome) |
| `viem` — `createPublicClient` | `vi.fn(() => ({...}))` | viem import side-effect; no RPC calls needed |
| `jose` — JWT issue/verify | `createMockJWT()` in bdd-auth-fixtures | JWT layer is separate from SIWE verification; out of scope for Phase 1 |
| `jsonwebtoken` — Session management | No-op / mock in AuthState | Session = HTTP cookie concern, not SIWE verification |
| RPC chain calls | `vi.fn()` on PublicClient methods | No real blockchain I/O in BDD tests |
| Domain validator | `isAllowedDomain: vi.fn().mockReturnValue(true/false)` | Config-level validation; controlled per-scenario |
| Origin validator | `isAllowedOrigin: vi.fn().mockReturnValue(true/false)` | Config-level validation; controlled per-scenario |

### 5.2 What goes real

| Layer | Real code | Mocked boundaries |
|-------|-----------|-------------------|
| `NonceManager.generate()` | Real `randomBytes(16).toString("hex")` + `redis.set()` | Redis is ioredis-mock (real Redis commands, no network) |
| `NonceManager.consume()` | Real `redis.getdel()` | Redis is ioredis-mock |
| `SiweVerifier.verify()` | Full verify flow: parse → wellFormed → nonce → domain → uri → time → chain → sig → zero-address | vi-mocked viem/siwe functions; vi-mocked config validators |
| Safe compare | `safeCompare()` in siwe.ts | Real timing-safe string comparison (no mock) |

### 5.3 What does NOT go in this change

- JWT issuance/validation (`jose` library) — Phase 2 or later
- WS authentication flow — separate spec
- Waypoint JWT flow — separate auth flow
- IP/change-detection — endpoint handler logic
- Session management (TTL, heartbeat, refresh) — Phase 3
- Error codes mapping — error codes (`INVALID_SIGNATURE`, `WRONG_CHAIN`) are from the HTTP endpoint, not from `SiweVerifier`

---

## 6. Acceptance Criteria

### 6.1 Verification commands pass
- `pnpm test:bdd --module authentication` runs all 14 scenarios with **0 failures**
- The 8 connected scenarios produce **real verifier calls** — proven by:
  - `vi.mocked(parseSiweMessage).toHaveBeenCalled()` called at least once
  - `vi.mocked(verifySiweMessage).toHaveBeenCalled()` called at least once
  - `authHelper.verify()` directly invoked (not `this.state.field = value`)
- The 6 mock-only scenarios continue to pass with their existing state-manipulation pattern

### 6.2 Code coverage
- `auth-when.steps.ts` SIWE When steps call `SiweVerifier.verify()` with real parameters
- `auth-shared.steps.ts` SIWE Given steps use `NonceManager.generate()` returning a real nonce string
- `bdd-auth-state.ts` reads from `SiweVerifier` result, not from hardcoded mock assignments
- No `this.state.signatureValid = true` or `this.state.jwtToken = createMockJWT()` in SIWE When steps

### 6.3 Assertion correctness
- **Then steps check `AuthState.authResult.success`**, not `AuthState.signatureValid`
- **Then steps check `AuthState.authResult.address` for presence/absence**, not `AuthState.walletAddress`
- **No Then step sets state** — they only read and assert
- The 8 connected scenarios have **at least 1 real assertion** per scenario (verifying outcome from real code)

### 6.4 No regression
- All existing non-auth BDD scenarios (matchmaking, etc.) continue to pass unchanged
- `bootBDDWorker()` (existing) is not modified — auth gets its own `bootBDDAuthHelper()`
- The 6 mock-only scenarios are untouched — same regex steps, same state manipulation

### 6.5 Interface stability
- `BDDAuthHelper` interface is self-contained — no changes to `BDDWorld`, `BDDPlayer`, or existing bdd-helpers types
- `AuthState` additions are **only 4 new fields** (3 verifier, 1 nonce); no existing fields modified
- Import path from step definitions: `../../../apps/worker/tests/bdd-helpers.js` (3 levels, per anti-pattern rules)