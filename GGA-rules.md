# GGA Rules — CryptoDuels Coding Standards

## General

> **Reglas que un linter ya hace cumplir:** `noEnum`, `useImportType`, `useConst`,
> `noParameterAssign`, `noConsole`, `noRestrictedImports` y `noBarrelFile`. Viven en `biome.json`
> como `error` y no se repiten aquí. Ver `docs/product/CONVENTIONS.md` §«Capa 1».

REJECT if:
- Code or identifiers not in English
- UI text not in Spanish (español de España, norma RAE)
- Spanish capitalization uses sentence case — only first word capitalized ("Cara o cruz", not "Cara o Cruz")
- File exceeds 400 lines for production source only: code under `apps/*/src/`, `packages/*/src/`, and contract sources under `contracts/contracts/` (any of `.ts`/`.tsx`/`.js`/`.jsx`/`.mjs`/`.sol`). NOT gated by the 400 cap: tests, specs, mocks, fixtures and operational scripts — `*.test.ts`/`.spec.ts`/`.test.tsx`/`.spec.tsx` (still capped at 800), BDD files under `specs/`, test-infra under `apps/worker/tests/` and `apps/worker/test-support/`, and scripts under `contracts/scripts/` and `scripts/`. Auto-generated files (`.d.ts`, generated types) also exempt. Rationale: the cap protects maintainability of shipped code paths; BDD step definitions, mocks and linear E2E scripts lose readability when split. **Enforcement is a ratchet, not an absolute**: `scripts/check-file-size.mjs` blocks a push only when it *crosses* the limit, and reports the files that were already over it without blocking (see `docs/HOOKS-INVENTORY.md` §pre-push). A new file above 400 is always a REJECT; an old one above 400 is a debt you pay down when you next touch it.
- Technical layer folders (`components/`, `services/`, `utils/`, `helpers/`, `hooks/`, `lib/`) exist directly under `apps/web/src/` or `apps/worker/src/` — must be grouped by business domain (e.g., `apps/web/src/wallet/components/`, `apps/worker/src/matchmaking/services/`)
- Speculative abstractions, layers, or files with no consumer in the same diff (YAGNI) — test files and a documented second use case in the PR description are exempt
- Comments that duplicate what the code does (the WHAT) instead of why it exists (invariants, workarounds, security constraints), or docstrings added to unchanged code
- TODOs, FIXMEs, or placeholder comments in committed code
- Filenames containing characters outside `[A-Za-z0-9._/-]` — mojibake and derivatives are rejected: private-use codepoints (U+F000–U+F8FF, e.g. U+F03A pseudo-colon), replacement char (U+FFFD), BOM (U+FEFF), zero-width chars (U+200B–U+200F), and bidi controls (U+202A–U+202E, U+2066–U+2069)
- Identifiers or machine-facing literals (env var names, keys, paths, config values) containing invisible/non-printable or homoglyph (non-ASCII look-alike) characters — Trojan-Source class included. Spanish UI prose is exempt (á é í ó ú ñ ü ¿ ¡ are legitimate)

PREFER:
- Editing existing files over creating new ones

---

## Referencias a archivos modulares (rules/)

| Archivo | Propósito |
|---------|-----------|
| `typescript.md` | TypeScript / JavaScript (tipos, imports, enums) |
| `react-nextjs.md` | React / Next.js (RSC, componentes, Server Actions) |
| `solidity.md` | Solidity (Ronin, UUPS, VRF, custom errors) |
| `design-quality.md` | Design Quality — animaciones UX y componentes UI |
| `naming.md` | Naming — terminología y convenciones |
| `testing.md` | Testing — unit/integration, skip/todo formas |
| `git.md` | Git — Conventional Commits y scopes |
| `security-csp.md` | CSP & Security Headers — nonce, HSTS, X-Frame-Options |
| `security-ws.md` | WebSocket Security — origin, SIWE, ratelimiting |
| `security-contract.md` | Smart Contract / On-Chain Security — UUPS, invariants |
| `security-usdc.md` | ERC-20 / USDC Approval Security — exact approval, BigInt |
| `security-frontend.md` | Frontend / Next.js Security + Game Integrity (AD1) |
| `security-crypto.md` | Cryptography / Key Management — hashes, secrets |
| `security-logging.md` | Security Logging & Audit — structured JSON, correlationId |
| `security-incident.md` | Incident Response & Error Handling — fail-closed, circuit breaker |
| `security-architecture.md` | Security Architecture — defense in depth, separation of duties |

---

## Security (convención de severidad)

> *Las reglas de seguridad viven en `rules/security-*.md`. Cada regla es un BLOCKER (rechaza el commit) salvo que se indique lo contrario. Basado en OWASP Top 10:2025, OWASP SC Top 10:2026 y CWE.*

---

## Subtractive security

Eliminar > Restringir > Monitorizar (OWASP Subtractive Security Top 10). Antes de
añadir cualquier control/servicio/dependencia/endpoint cerca de una superficie,
preguntar si la vía de ataque se puede eliminar de raíz.

REJECT if:
- se eliminan candidatos con grep limitado a `src/**` (layouts root como `apps/web/app/`,
  configs, tests cuentan como consumidores)
- se mantiene código muerto sin propietario, roadmap, o justificante en knip.json
- se elimina una superficie en rutas adyacentes a fondos sin tests que cubran la eliminación
PREFER:
- borrar rutas/deps/configs sin uso antes que endurecerlos; variables env de gateway de
  exposición fail-closed por defecto y documentadas

---

## Response Format

FIRST LINE must be exactly:
STATUS: PASSED
or
STATUS: FAILED

If FAILED, list: `file:line - rule violated - issue`