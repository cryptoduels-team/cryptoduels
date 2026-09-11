# Frontend / Next.js Security

> Part of CryptoDuels GGA rules — see GGA-rules.md

REJECT if:
- Auth or fund check that fails open — if check throws, treat as UNAUTHENTICATED (BLOCKER)
- ``proxy.ts`` used as sole auth enforcement point — auth belongs in Route Handlers / Server Actions / DAL (BLOCKER, CVE-2025-29927)
- Tokens, nonces, or session state in ``localStorage`` or ``sessionStorage`` — must be ``httpOnly`` cookies (BLOCKER)
- ``SameSite=Strict`` missing on session cookies — enables CSWSH (BLOCKER)
- ``Secure`` + ``httpOnly`` missing on session cookies — enables MitM / XSS theft
- Wallet address from URL params or WS messages — only from ``useAccount()`` (BLOCKER)
- Server Actions not verifying ``session.playerId`` before mutating state (BLOCKER)
- Stack traces or internal error details exposed to client — must return generic error
- Full opponent wallet address exposed before match confirmation (CWE-359)
- ``target="_blank"`` without ``rel="noopener noreferrer"``
- Redirect to unvalidated external URLs (BLOCKER)

REQUIRE:
- ``X-Content-Type-Options: nosniff``, ``Referrer-Policy: strict-origin-when-cross-origin``

---

## Game Integrity

REJECT if:
- Client can claim game outcome — worker is authority, outcomes only from on-chain VRF events (BLOCKER)
- Out-of-sequence game messages accepted by worker — must enforce ``WAITING → MATCHED → ACTIVE → RESOLVED`` (BLOCKER)
- State-mutating WS messages without ``requestId`` (UUID) — enables double-match from client retry
- Privileged WS actions (join, cancel, choose) without ``timestamp`` in payload — replay protection, reject >30s old
- WebSocket data trusted alone for fund-related results — must verify against on-chain event (BLOCKER)
- Logging WS payloads or auth tokens