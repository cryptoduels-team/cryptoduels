# CSP & Security Headers

> Part of CryptoDuels GGA rules — see GGA-rules.md

REJECT if:
- CSP nonce generated once at config load time — must be per-request in ``proxy.ts`` (BLOCKER)
- CSP delivered via ``<meta>`` tag instead of HTTP header — meta tags apply after HTML parse, bypassable (BLOCKER)
- ``'unsafe-eval'`` in production CSP — only allowed in dev (BLOCKER)
- ``'unsafe-inline'`` without ``'strict-dynamic'`` — correct pattern: ``'nonce-{n}' 'strict-dynamic'``
- ``frame-ancestors`` missing or not ``'none'`` — prevents clickjacking (CWE-1021)
- ``object-src`` missing or not ``'none'`` — prevents plugin injection
- ``upgrade-insecure-requests`` missing in production CSP
- ``X-XSS-Protection: 1`` — deprecated, set to ``0`` (enables new attack vectors)
- ``Permissions-Policy`` missing camera/microphone/payment/geolocation/usb restrictions
- ``Cross-Origin-Opener-Policy`` missing or ``unsafe-none`` — must be ``same-origin``
- ``Cross-Origin-Resource-Policy`` missing or ``cross-origin`` — must be ``same-origin``
- Missing ``X-Frame-Options: DENY`` alongside CSP ``frame-ancestors`` (belt-and-suspenders)
- Missing ``X-Content-Type-Options: nosniff`` on any HTTP response — enables MIME-sniffing (BLOCKER)
- Missing HSTS: ``max-age=63072000; includeSubDomains; preload`` (BLOCKER)
- Missing ``Referrer-Policy: strict-origin-when-cross-origin`` — leaks wallet addresses
- Static CSP nonce — ``crypto.randomUUID()`` gives 122 bits; prefer ``crypto.randomBytes(16)`` for 128-bit OWASP minimum (BLOCKER)
- ``cacheComponents`` (Next.js 16) with nonce-based CSP — inline scripts lose nonce