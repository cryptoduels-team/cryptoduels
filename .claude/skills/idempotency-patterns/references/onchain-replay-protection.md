# Replay Protection On-Chain (referencia, post-MVP)

CryptoDuels MVP no usa firmas off-chain de jugadores (operator hace todas las tx), pero si en el futuro se agregan firmas (gasless deposits, meta-transactions), aplicar:

| Mecanismo | EIP | Cuando usar |
|-----------|-----|-------------|
| Domain separator | EIP-712 | Toda firma off-chain (chainId + contractAddress) |
| Per-user nonces | EIP-712 + OZ Nonces | Firmas single-use con orden secuencial |
| Bitmap nonces | Permit2-style | Firmas que pueden ejecutarse fuera de orden |
| Permanent nonces | EIP-3009 | `transferWithAuthorization` USDC, replay impossible |
| Deadlines | EIP-712 | Expirar firmas viejas (block.timestamp > deadline) |

**Antipatron critico**: ECDSA `s` value malleability. Usar `OpenZeppelin/ECDSA` (>= v4.7.3) que rechaza `s > secp256k1n/2`. Ver `defi-security` skill.

## Standards y referencias HTTP

- **IETF Idempotency-Key HTTP Header** ([draft-ietf-httpapi-idempotency-key-header-07](https://datatracker.ietf.org/doc/html/draft-ietf-httpapi-idempotency-key-header-07)) — Internet-Draft rev-07 (aún no es RFC final, 2026). Si exponemos REST endpoints (futuro), implementar este header.
- **HTTP 409 Conflict** para concurrent in-flight con misma key (vs 422 si body difiere).
- **Stripe Idempotency** ([docs.stripe.com](https://docs.stripe.com/api/idempotent_requests)) — gold standard, 24h window.

Fuentes: [Replay Attacks on Ethereum (Cyfrin, 2026)](https://www.cyfrin.io/blog/replay-attack-in-ethereum), [Smart Contract Hacking](https://smartcontractshacking.com/attacks/replay-attacks).
