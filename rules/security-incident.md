# Incident Response & Error Handling

> Part of CryptoDuels GGA rules — see GGA-rules.md

REJECT if:
- Auth check that silently returns 200 on error — must return 401/403 and log (BLOCKER)
- VRF callback with unhandled exceptions — catch → log → reject, NEVER auto-resolve with fallback outcome (BLOCKER)
- WS message handler without try/catch — uncaught exception crashes entire process (BLOCKER)
- State inconsistency possible after uncaught error — must rollback or isolate
- External call without timeout (AbortController) — upstream hangs freeze the handler
- ``2>/dev/null || true`` or ``2>/dev/null; exit 0`` in hook scripts (BLOCKER — swallows errors)

REQUIRE:
- Fail-closed on all auth and fund checks: if the check throws, treat as unauthenticated
- All external calls wrapped with timeout via AbortController
- Circuit breaker on upstream dependencies (RPC, DB, Redis) — fail after N failures
- Graceful degradation documented for each fund-adjacent feature