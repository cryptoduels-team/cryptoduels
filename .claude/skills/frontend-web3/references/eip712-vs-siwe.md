# EIP-712 vs SIWE (personal_sign) — Reference

> Extraído del SKILL.md en la actualización de mayo 2026 para mantener el archivo principal ≤500 líneas.

Load when evaluating signing standards for auth or meta-transactions.

## What each standard does

- **EIP-712** — Typed structured data signing. The wallet popup shows human-readable fields (domain, action, parameters) in a structured layout. The user sees exactly what they are signing.
- **SIWE / EIP-191** (`personal_sign`) — Signs a raw text message. The wallet shows the plaintext string (e.g., "Sign in with Ethereum to cryptoduels.gg..."). Standardized by EIP-4361 for authentication.

## Tradeoff comparison

| Dimension | EIP-712 (typed data) | SIWE / personal_sign |
|-----------|---------------------|----------------------|
| **UX** | Better — structured fields in wallet popup | Adequate — readable plaintext, but no field separation |
| **Security for auth** | Equivalent — both prove address ownership | Equivalent — SIWE includes nonce, domain, expiry |
| **Implementation complexity** | Higher — define typed data schema, domain separator, custom verification | Lower — `siwe` library handles create/verify, tanto-widget supports out-of-box |
| **Ronin Gold Standard** | Recommended | Not explicitly required, but not the recommendation |
| **Library support** | Manual: `signTypedData` from Wagmi + custom server verification | Turnkey: `siwe` npm package + `useSignMessage` from Wagmi |
| **Replay protection** | Must implement manually (nonce, chainId in struct) | Built-in (nonce, domain, chain-id, expiration in SIWE message) |

## Decision for CryptoDuels

**Start with SIWE** (EIP-191 / `personal_sign`):
- Simpler implementation — `siwe` library + `useSignMessage` covers the full auth flow
- Well-supported by `@sky-mavis/tanto-widget` and Wagmi v2
- Built-in replay protection (nonce, domain binding, expiration)
- Sufficient for authentication (the only use case for signed messages in CryptoDuels)

**Migrate to EIP-712 if** Ronin explicitly requires it for Gold Standard compliance or if we add use cases beyond auth (e.g., gasless meta-transactions, off-chain order signing) where structured data display matters.

## Anti-patterns

| Do NOT | Why |
|--------|-----|
| Implement EIP-712 from scratch just for login | SIWE covers auth needs with less code and better library support |
| Use `personal_sign` for non-auth signatures (e.g., meta-tx) | EIP-712 is the correct choice for structured actions — users must see what they sign |
| Skip nonce/domain in any signing scheme | Replay attacks — both SIWE and EIP-712 need these, but SIWE includes them by default |
