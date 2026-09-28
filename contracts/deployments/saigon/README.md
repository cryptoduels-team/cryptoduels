# Saigon deployment records

Two different things live in this directory and they must not be confused:

| File | What it is |
|------|------------|
| `CryptoDuelsVault.json` | The proxy. Its `address` is the proxy and its artifact is the implementation the proxy pointed at when it was written. |
| `CryptoDuelsVault_Proxy.json` | The proxy's own runtime code. Verified byte for byte against Saigon on 2026-09-27. |
| `CryptoDuelsVault_Implementation.json` | A **snapshot**: the V5 implementation deployed 2026-08-20. The proxy no longer points at it. |
| `GameResolver.json` | The resolver. Verified byte for byte against Saigon on 2026-09-27. |
| `implementation-ledger.json` | **The only description of what is live today**, measured against the chain. |

The implementation changes without the proxy address changing, so a stale
`CryptoDuelsVault_Implementation.json` is invisible to anything that only compares
addresses. That is exactly what happened: the record fell five weeks behind the
proxy and nothing noticed. `pnpm --filter contracts run ledger:check` is the gate
that now fails when the ledger and the chain disagree.