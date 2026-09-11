# Cryptography & Key Management

> Part of CryptoDuels GGA rules — see GGA-rules.md

REJECT if:
- MD5, SHA1, DES, RC4, or ECB mode used for any security purpose (BLOCKER)
- Private keys, API keys, or secrets hardcoded in source code, config files, or ``.env.example`` (BLOCKER)
- Static IV/nonce in encryption — must be random per operation
- Weak key derivation: PBKDF2 < 600k iterations, bcrypt < 10 rounds, scrypt < N=2^16
- ``NEXT_PUBLIC_`` prefix on secrets — exposes to entire client bundle
- ``Math.random()``, ``Date.now()``, or ``BigInt(Date.now())`` used for seed/randomness or anything security-sensitive — must use ``crypto.randomBytes()`` or ``crypto.randomUUID()`` (BLOCKER)

REQUIRE:
- Env vars validated at startup via Zod schema OR strict custom validator that calls `process.exit(1)` on failure — never log values
- API keys, RPC URLs with keys from env vars, never from source
- Fund-moving functions must include a JSDoc `@security` tag explaining the trust boundary and re-entrancy guarantees