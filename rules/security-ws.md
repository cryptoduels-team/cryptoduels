# WebSocket Security

> Part of CryptoDuels GGA rules — see GGA-rules.md

REJECT if:
- WebSocket ``Origin`` header not validated against explicit allow-list on upgrade (BLOCKER — CSWSH, CVE-2026-32302)
- Missing ``maxPayload`` on WS server — recommended: 64KB (BLOCKER — memory exhaustion)
- No rate-limit per ``(playerId, messageType)`` — baseline 100 msg/min, match-join ≤5/min (BLOCKER)
- SIWE nonce generated client-side — must be server-generated via ``siwe.generateNonce()`` (BLOCKER)
- SIWE nonce not consumed on first use — enables replay attack (BLOCKER)
- SIWE tokens without ``expirationTime`` or missing ``domain``／``uri``／``chainId`` verification (BLOCKER)
- Auth tokens in WS query string (``wss://host?token=...``) — logged in proxy/server/Referrer headers (BLOCKER)
- ``perMessageDeflate: true`` in production — CRIME attack + CVE-2026-1526/1528 (decompression bomb, fatal crash)
- Logging WS message payloads, signatures, session tokens, or nonces (CWE-532)
- No periodic session re-validation on long-lived connections (re-validate SIWE every 30 min)
- >20 concurrent connections per IP without block or CAPTCHA — first line against connection-exhaustion DoS
- SIWE nonce not marked invalid on logout／disconnect
- Connection closed with code 1000 on rate-limit violation — use 1008 (policy violation)
- WS server without heartbeat/ping-pong with 30s timeout — stale connections must be dropped (BLOCKER)

REQUIRE:
- SIWE message nonce stored server-side in session state before signing
- ``sessionId`` → ``Set<WebSocket>`` mapping maintained so logout/disconnect closes all connections
- Reverse proxy ``Origin`` check as defense-in-depth layer (Nginx/Cloudflare/Railway)
- SIWE session tokens rotated upon critical state transitions (e.g., entering a duel) — prevents session hijacking mid-game