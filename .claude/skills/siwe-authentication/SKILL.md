---
name: siwe-authentication
description: SIWE (Sign-In with Ethereum, EIP-4361) authentication for CryptoDuels. Backend verification with viem/siwe, nonce management with Redis (GETDEL, TTL, replay protection), session lifecycle (JWT + refresh tokens), WebSocket authentication (post-connect first-message pattern), Ronin wallet signing (personal_sign via tanto-widget), Waypoint/Ronin Stash JWT validation (JWKS endpoint, key rotation), and EIP-1271 smart contract wallet support. CRITICAL: Ronin Waypoint deprecated → Ronin Stash (Privy) by 2026-09-16. Triggers on SIWE, EIP-4361, sign-in, authentication, nonce, personal_sign, verify signature, JWT, session, Waypoint, Stash, JWKS, login, auth, privy. Trigger: cuando se implementa autenticación SIWE o sesiones de usuario
disable_model_invocation: false
allowed_tools:
  - Read
  - Edit
  - Write
  - Glob
  - Grep
  - Bash
---

