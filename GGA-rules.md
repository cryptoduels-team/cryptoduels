# GGA Rules — CryptoDuels Coding Standards

## General

REJECT if:
- Code or identifiers not in English
- UI text not in Spanish (español de España, norma RAE)
- Spanish capitalization uses title case — only first word capitalized ("Cara o cruz", not "Cara o Cruz")
- File exceeds 400 lines for source files (`.ts`/`.tsx`/`.sol`). Auto-generated files (`.d.ts`, generated types) and test files (`.test.ts`, `.spec.ts`, `.test.tsx`, `.spec.tsx`) capped at 800 lines.
- Technical layer folders (`components/`, `services/`, `utils/`, `helpers/`, `hooks/`, `lib/`) exist directly under `apps/web/src/` or `apps/worker/src/` — must be grouped by business domain (e.g., `apps/web/src/wallet/components/`, `apps/worker/src/matchmaking/services/`)
- Speculative abstractions, layers, or files with a single use (YAGNI)
- Comments that restate the code, or docstrings added to unchanged code
- TODOs, FIXMEs, or placeholder comments in committed code
- `console.log` residual — use structured logging (`console.error` with JSON) or remove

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
anadir cualquier control/servicio/dependencia/endpoint cerca de una superficie,
preguntar si la via de ataque se puede eliminar de raiz.

REJECT if:
- se eliminan candidatos con grep limitado a `src/**` (layouts root como `apps/web/app/`,
  configs, tests cuentan como consumidores)
- se mantiene codigo muerto sin propietario, roadmap, o justificante en knip.json
- se elimina una superficie en caminhos fondos-adjacentes sin tests que cubran la eliminacion
PREFER:
- borrar rutas/deps/configs sin uso antes que endurecerlos; variables env de gateway de
  exposicion fail-closed por defecto y documentadas

---

## Response Format

FIRST LINE must be exactly:
STATUS: PASSED
or
STATUS: FAILED

If FAILED, list: `file:line - rule violated - issue`