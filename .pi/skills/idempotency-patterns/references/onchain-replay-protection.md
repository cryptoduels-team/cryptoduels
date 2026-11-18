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

## Bug de viem que anulaba el domain separator (<= 2.57.19)

`getTypesForEIP712Domain` omitia los campos del domain que llegaban como `undefined`/`null`. Consecuencia: un domain con `chainId` **string** (tipico de un payload JSON) se hasheaba y firmaba **sin `chainId`**, asi que la firma valia en cualquier cadena — replay cross-chain justo lo que el domain separator existe para impedir. Corregido en 2.57.20. Gate previo a implementar cualquier firma off-chain: `viem >= 2.57.20` (hoy el repo pinea 2.57.16).

Fuente: https://github.com/wevm/viem/releases/tag/viem%402.57.20

## Standards y referencias HTTP

- **IETF Idempotency-Key HTTP Header** ([draft RFC, maduro 2026](https://httptoolkit.com/blog/idempotency-keys/)) — formato estandar para HTTP APIs. Si exponemos REST endpoints (futuro), implementar este header.
- **HTTP 409 Conflict** para concurrent in-flight con misma key (vs 422 si body difiere).
- **Stripe Idempotency** ([docs.stripe.com](https://docs.stripe.com/api/idempotent_requests)) — gold standard, 24h window.

Fuentes: [Replay Attacks on Ethereum (Cyfrin, 2026)](https://www.cyfrin.io/blog/replay-attack-in-ethereum), [Smart Contract Hacking](https://smartcontractshacking.com/attacks/replay-attacks).
