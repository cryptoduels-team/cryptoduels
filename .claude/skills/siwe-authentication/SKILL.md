---
name: siwe-authentication
description: SIWE (Sign-In with Ethereum, EIP-4361) authentication for CryptoDuels. Backend verification with viem/siwe, nonce management with Redis (GETDEL, TTL, replay protection), session lifecycle (JWT + refresh tokens), WebSocket authentication (post-connect first-message pattern), Ronin wallet signing (personal_sign via tanto-widget), Waypoint JWT validation (JWKS endpoint, key rotation), and EIP-1271 smart contract wallet support. Triggers on SIWE, EIP-4361, sign-in, authentication, nonce, personal_sign, verify signature, JWT, session, Waypoint, JWKS, login, auth. Trigger: cuando se implementa autenticación SIWE o sesiones de usuario
disable_model_invocation: false
allowed_tools:
  - Read
  - Edit
  - Write
  - Glob
  - Grep
  - Bash
---

