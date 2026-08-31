<!-- Derived from alfred-dev v0.7.0 (MIT) — see docs/NOTICE-alfred-dev.md -->
# Threat Model — <system or release>

<Model date, owning ADR/checklist item, and review cadence. This document is
advisory: it produces a gap checklist, it never gates a pipeline.>

## Assets

| Asset | Value | Where it lives | Confidentiality / Integrity / Availability need |
|---|---|---|---|
| User USDC balances | direct money | `CryptoDuelsVault` / `GameResolver` contracts | C·I·A |
| Player private keys | full fund control | user wallet (never server-side) | C·I |
| SIWE identity (wallet address, sessions) | personal data (RGPD) | worker sessions, JWTs | C·I |
| Duel state | game correctness | worker memory + Redis | I·A |
| Operator hot wallet | pays gas for resolutions | worker signer | C·I·A |
| Platform reputation | user trust | everything | I·A |

## Trust boundaries

1. Browser ↔ Next.js app (HTTP, RSC payloads)
2. Browser ↔ worker WebSocket (SIWE-authenticated messages)
3. Worker ↔ Redis (shared state between instances)
4. Worker ↔ Ronin RPC + operator wallet (outbound chain writes)
5. User wallet ↔ contracts (direct on-chain calls, approvals)
6. Frontend ↔ on-chain events (result verification path)

## STRIDE per surface

For each boundary, list threats with the mitigation already in place or a gap.

| Boundary | Threat category | Threat | Mitigation (existing or PROPOSED / GAP) |
|---|---|---|---|
| Browser ↔ Next.js | Spoofing | forged session cookie / JWT | httpOnly+secure JWT, SIWE nonce replay protection |
| Browser ↔ Next.js | Tampering | tampered RSC payload / form input | Zod validation at every boundary, CSP with nonce |
| Browser ↔ Next.js | Repudiation | false deposit/withdraw claim | on-chain events as ground truth, structured audit logs |
| Browser ↔ worker WS | Spoofing | connect as another player | SIWE signature verified server-side before any handler |
| Browser ↔ worker WS | Tampering | message injection, CSWSH | origin allow-list, Zod discriminated-union schemas |
| Browser ↔ worker WS | Denial of service | message flood, queue hogging | per-connection token-bucket rate limit, queue caps |
| Browser ↔ worker WS | Elevation | unauthenticated matchmaking ops | auth state machine gates every command |
| Worker ↔ Redis | Information disclosure | leaked session data | internal network only, no secrets cached in plaintext |
| Worker ↔ Redis | Tampering | state divergence on outage | fail-closed policy (ADR-0008), Lua atomic ops |
| Worker ↔ Ronin RPC | Spoofing | malicious RPC responses | event confirmation via on-chain reads, checkpointed getLogs |
| Worker ↔ Ronin RPC | Elevation | operator key abuse | volume caps, nonce queue, key rotation runbook |
| User ↔ contracts | Tampering | allowance over-grant | exact-amount approve flows, never unlimited |
| User ↔ contracts | Repudiation | disputed game result | VRF commitment, `DuelResolved` event, seed verification |
| Frontend ↔ on-chain | Information disclosure | over-exposed player data | display only address/RNS name; no off-chain PII |

## Known gaps and actions

| Gap | Severity | Owner | Target date |
|---|---|---|---|
| <gap> | <low/med/high> | <name> | <YYYY-MM-DD> |

## Review

- Modeled by: <name> — date: <YYYY-MM-DD>
- Next review: on contract change, new game type, or major dependency bump.
