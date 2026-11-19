# siwe-authentication — material de referencia

## 9. Waypoint JWT Validation (Alternative Auth Flow)

Ronin Waypoint issues JWTs (ID tokens) for social-login users (Google, Apple, Facebook, email). This is a **completely different auth flow** from SIWE — OAuth/OIDC instead of EIP-4361 signature verification.

> **Legacy-only:** este flujo aplica solo a id_tokens de Waypoint; el deadline de migracion **2026-09-30 ya vencio** y los docs de Sky Mavis redirigen a Ronin Stash (Privy) (<https://docs.skymavis.com/mavis/ronin-waypoint/overview>, anuncio <https://blog.roninchain.com/p/ronin-waypoint-is-now-ronin-stash>). Ronin Stash (Privy) NO expone este mismo esquema JWKS/issuer — la validacion documentada es por custom access token, no por OIDC publico. No extender codigo nuevo contra estos endpoints.

### When This Flow Triggers

```
User clicks "Connect" in tanto-widget
  ├─ Chooses "Ronin Wallet" (extension/mobile)
  │   └─> SIWE flow (Section 4) — personal_sign → verify signature
  │
  └─ Chooses "Ronin Waypoint" (social login)
      └─> JWT flow (this section) — id_token → JWKS validation
```

**Decision tree for the backend auth handler:**

```typescript
// POST /auth/verify — unified auth endpoint
if (body.type === "waypoint") {
  // JWT validation via JWKS
  const payload = await verifyWaypointJwt(body.idToken);
  address = payload.sub; // Ronin address from JWT subject
} else {
  // SIWE signature verification (default)
  address = await verifySiweSignature(body.message, body.signature, sessionId);
}
// Both paths converge → issue same session JWT (Section 6)
```

### JWKS & OIDC Configuration

| Property | Value |
|----------|-------|
| JWKS endpoint | `https://waypoint.roninchain.com/.well-known/jwks.json` |
| OIDC issuer | `https://id.skymavis.com` |
| OIDC discovery | `https://api-gateway.skymavis.com/account/.well-known/openid-configuration` |
| Audience | Your Client ID from Developer Console |
| Algorithm | `RS256` (per official docs; JWKS may also contain EC keys) |
| Key rotation | Every 6 weeks |
| Previous key grace | 7 days post-rotation |
| Recommended cache TTL | 6-12 hours (well within 7-day grace) |

> **Algorithm note:** Official examples use `RS256`, but JWKS may include EC P-256 keys. Use `jose`'s `createRemoteJWKSet` — auto-selects by `kid` match, no algorithm hardcoding needed.

### Verifier (jose — preferred)

Usar `jose` (zero-dep, ESM-native, auto key rotation): `createRemoteJWKSet(jwksUrl, { cooldownDuration: 30_000 })` + `jwtVerify(token, JWKS, { issuer, audience, clockTolerance: "60s" })`. `createRemoteJWKSet` cachea JWKS automáticamente y re-fetchea solo en `kid` mismatch (zero-downtime key rotation). `cooldownDuration` previene hammering. NUNCA hardcodear keys — JWKS hace rotation un config change, no emergencia.

Implementación completa con error handling: `references/implementation-examples.md` → `waypoint-validator.ts`

### Frontend → Backend Flow

User clicks "Connect" → tanto-widget abre Waypoint popup → social login → recibe `id_token`. Frontend `POST /auth/verify { type: "waypoint", idToken }` → backend valida JWT vía JWKS → extrae address del `sub` → emite session (`SKILL.md` §6; detalle en `references/auth-runtime-state.md` §3). Desde ahí, mismo flujo WS que SIWE (§7).

### Key Rotation & Gotchas

Monitor `JOSEError: "no applicable key found"` (missed rotation o endpoint unreachable). Cache TTL << 7-day grace period.

| Gotcha | Impact | Mitigation |
|--------|--------|-----------|
| Waypoint address ≠ Ronin Wallet address | Same Sky Mavis account has 2 distinct addresses | Store address from active auth method; never cross-derive |
| `audience` must match Client ID exactly | Any Waypoint JWT accepted without it | Always validate `audience` in `jwtVerify` options |
| Token expires (default 1h from Console) | Mid-duel expiry | Implement silent re-auth; use refresh tokens |
| JWKS endpoint unreachable | All Waypoint logins fail | Circuit breaker + fallback error message |
| `sub` field format | May include `ronin:` prefix in some SDK versions | Normalize: `address.replace(/^ronin:/, "0x")` |

**Env var** for `apps/worker/`: `WAYPOINT_CLIENT_ID=<from-developer-console>`. Full Waypoint integration (frontend, Gas Sponsoring, fiat on-ramp): [`ronin-waypoint-integration`](../ronin-waypoint-integration/SKILL.md)

---

## 10. Security Checklist

1. Domain binding: `parsed.domain === process.env.SIWE_DOMAIN` (exact match)
2. ChainId binding: `parsed.chainId === EXPECTED_CHAIN_ID` (2020 or 202601)
3. Nonce single-use: `GETDEL` atómico — nunca permitir reúso
4. Nonce server-generated: nunca aceptar nonce enviado por el cliente
5. `expirationTime` siempre presente: sin él la firma es válida indefinidamente si se intercepta
6. HTTPS/WSS only — SIWE signatures are only safe over encrypted transport
7. Nonce invalidation on logout: `GETDEL` the nonce to prevent session duplication via replayed cookies
8. Redis error handling: fail closed — reject auth if Redis unavailable
9. Rate-limit nonce endpoint: prevent nonce exhaustion attacks
10. Supply chain: Bybit ($1.5B, 2025) fue supply chain attack — pin dependencies, verify `tanto-widget` integrity
11. Cross-origin iframe: if signing inside an iframe, `domain` must match iframe origin (not parent window)
12. URI binding: `parsed.uri` debe pasar la allowlist de origins del worker (`allowedOrigins`) — previene replay cross-site de mensajes SIWE (implementado en `apps/worker/src/auth/siwe.ts`)
13. Nonce burn protection: consumir el nonce solo cuando el mensaje esta bien formado (todos los campos EIP-4361 presentes) — un atacante no debe poder quemar el nonce de una victima con basura
14. Uniform failure: todas las puertas corren sin short-circuit y el cliente siempre recibe el mismo fallo — no exponer que chequeo fallo (ni por timing ni por logs en production)
15. Zero-address defense: rechazar `address === 0x0000...` aunque la firma verifique (defense in depth, `siwe.ts`)

> Ver `references/auth-runtime-state.md` §3–4 para anti-patterns de JWT, token storage y rotación; §11 para los generales.

---

## 11. Anti-Patterns

| Anti-Pattern | Correct Approach |
|--------------|------------------|
| `siwe` npm (ethers) | Use `viem/siwe` — project uses viem |
| `message.validate()` | Use `verifySiweMessage()` — validate() is deprecated |
| JWT in query param `?token=` | Post-connect first-message pattern |
| Nonce from client request body | Server-generates nonce — client only reads it |
| `Map` for nonces in production | Redis with TTL + GETDEL |
| `SET nonce` + `GET` + `DEL` (3 ops) | `GETDEL` (atomic, 1 op) |
| Hardcoded `chainId: 2020` | Read from `process.env.CHAIN_ID` |
| Skip domain/chainId check | Always validate both server-side |
| `algorithm: "none"` in JWT | Explicit `algorithm: "HS256"` always |
| Ignore Redis errors | Fail closed — reject auth if Redis unreachable |
| `jwks-rsa` + `jsonwebtoken` for Waypoint | Use `jose` — zero-dep, ESM-native, auto key rotation |
| Skip `audience` in Waypoint JWT verify | Always validate `audience === WAYPOINT_CLIENT_ID` |
| Assume Waypoint address = Ronin Wallet address | They are distinct; always use address from active connector |
| Omit `expirationTime` in SIWE message | Always set `expirationTime` — without it, a signed message never expires |
| Skip nonce invalidation on logout | `GETDEL` nonce on logout to prevent session duplication via replayed cookies |
| Assume SIWE = ECDSA only | EIP-1271 (contract wallets) and future EIP-7702 require `verifySiweMessage` not raw `ecrecover` |
| Combine "Connect Wallet" + "Sign In" in one click | Breaks WalletConnect deep linking on iOS — 2 separate steps; pre-fetch nonce on render so the sign click is a single deep-link op |
| Stateless nonce (iron-session / cookie without server tracking) | Stateless sessions don't invalidate nonces — replay attacks remain possible; use Redis GETDEL |
| `useSignMessage({ message })` (wagmi v1 style) | wagmi v2/v3: message is passed at call time — `signMessageAsync({ message })`, not to the hook |
| CSRF token as SIWE nonce (NextAuth pattern) | Acceptable in NextAuth setups; CryptoDuels uses dedicated `/auth/nonce` endpoint for cleaner audit trail |
| Use deprecated `@safe-global/siwe` npm package | 404 on registry; always use `viem/siwe` |
| Skip the migration: Waypoint → Ronin Stash (Privy), deadline 2026-09-30 vencido | Ver `SKILL.md` §8; Ronin Stash ya es la unica via keyless |

> Session-specific anti-patterns (token storage, refresh rotation, wallet change) are in Section 6.

---

## 12. Reference Map

| Need | Skill / File |
|------|-------------|
| WS server setup, close codes, heartbeat, SIWE in WS context | [`ws-protocol`](../ws-protocol/SKILL.md) |
| Wallet connection, tanto-widget, Wagmi setup | `frontend-web3` |
| EIP-1271 Safe/contract wallet on Ronin | `gnosis-safe-multisig` |
| Waypoint setup, Gas Sponsoring, fiat on-ramp | [`ronin-waypoint-integration`](../ronin-waypoint-integration/SKILL.md) |
| Ronin Stash/Privy migration (Waypoint → Stash) | `SKILL.md` §8 — no separate skill yet |
| Privy SDK / Global Wallets (future integration) | External: <https://docs.privy.io/wallets/global-wallets/overview> — provider access es gated: "Request access" en <https://dashboard.privy.io> (Global Wallet > My app) |
| Full code examples | `references/implementation-examples.md` |
| EIP-7702 / ERC-6492 / ERC-7715 / PASETO vs JWT | `references/advanced-standards.md` |

### references/implementation-examples.md Contents

| Section | Description |
|---------|-------------|
| `nonce-handler.ts` | Redis nonce generate / store / consume (GETDEL) |
| `siwe-verifier.ts` | Full `viem/siwe` verify flow with all validations |
| `jwt-manager.ts` | Issue / verify / refresh JWT with rotating refresh tokens |
| `ws-auth.ts` | WebSocket post-connect auth with timeout + session eviction |
| `waypoint-validator.ts` | Waypoint JWT validation via JWKS + `jose` (`createRemoteJWKSet` + `jwtVerify`) |

### references/advanced-standards.md Contents

| Section | Description |
|---------|-------------|
| ERC-1271 | Smart contract signature verification, EOA vs contract detection, overhead notes |
| ERC-6492 | Counterfactual smart wallet signatures (pre-deployment) |
| EIP-7702 | EOA → smart contract delegation (Pectra), impacto SIWE, status Ronin |
| ERC-7715 / ERC-7710 | Delegated permissions (DRAFT), MetaMask Delegation Toolkit, no-relevance MVP |
| PASETO vs JWT | Decisión CryptoDuels (mantener JWT), hard rules siempre activas |
