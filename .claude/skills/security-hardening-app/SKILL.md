---
name: security-hardening-app
description: Application-level security hardening for CryptoDuels. CSP headers for Next.js 16 (proxy.ts nonce-based, strict-dynamic), CORS and WebSocket origin validation (CSWSH prevention), per-connection token-bucket rate limiting, HTTP security headers, input sanitization with Zod 4 (4.4 prototype pollution + 4.3.6 CUID SQLi fix, CUID v2 deprecation, .merge() breaking change, z.preprocess() optionality change, empty unions fix), env var validation at startup, XSS/CSRF prevention, supply chain defense, OWASP Top 10:2025 alignment, Next.js 16.3.0 validateRSCRequestHeaders, and security checklist. Triggers on CSP, CORS, security headers, rate limit, origin, sanitize, XSS, CSRF, Helmet, input validation, env validation. Trigger: cuando se endurecen la seguridad de la aplicación web y el worker
disable_model_invocation: false
allowed_tools:
  - Read Edit Write Glob Grep Bash
---

