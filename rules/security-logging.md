# Security Logging & Audit

> Part of CryptoDuels GGA rules — see GGA-rules.md

REJECT if:
- Fund-moving operations (deposit, withdraw, createDuel, resolveDuel) without structured JSON log entry
- Error responses exposing stack traces, system paths, file paths, or internal state (BLOCKER)
- Security events (auth, fund ops, access control) logged without ``{ event, action, playerId, ip, timestamp }`` structure
- Correlation IDs missing from logs for fund-related operations — prevents incident reconstruction
- Logging SIWE nonces, session tokens, or auth tokens

REQUIRE:
- All security events logged as structured JSON with fields: event, action, playerId, ip, timestamp
- Debug/trace-level logs never deployed to production
- Messages affecting player state/funds have ``correlationId`` for exactly-once delivery