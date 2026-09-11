# blockchain-game-security — reference material

## 8. MCP Protocol Security

MCP (Model Context Protocol) is used in CryptoDuels via Aderyn MCP and Serena MCP for static analysis tooling.

**RULE MCP-1 — Stateless MCP: no `initialize` handshake (schema 2026-07-28)** (BLOCKER)
| SEP-2575 | MCP protocol migrated to stateless. `initialize` RPC, `ping`, `logging/setLevel`, `resources/subscribe`
all removed. Use `server/discover` RPC instead. Any MCP client must implement the stateless protocol.
Source: https://github.com/modelcontextprotocol/specification/blob/main/seps/2575-stateless-mcp.md

**RULE MCP-2 — Client Security Requirements** (BLOCKER)
| SEP-1024 | MCP clients MUST implement: State Handle Hijacking prevention (validate handle ownership),
OAuth URL Validation (reject crafted redirect URIs), SSRF Prevention (validate server URLs, block internal IPs).
Any custom MCP integration in CryptoDuels tooling must enforce these.
Source: https://modelcontextprotocol.io/docs/concepts/security#client-security-requirements

**RULE MCP-3 — Spec Feature Lifecycle & Deprecation Policy** (WARNING)
| SEP-2596 | MCP spec features have a defined lifecycle and deprecation policy.
Before adopting new MCP features, verify they are not in a deprecated or sunset state.
Source: https://modelcontextprotocol.io/docs/concepts/spec-feature-lifecycle

---

## 8a. OWASP GenAI LLM Top 10:2026

The OWASP Top 10 for LLMs was migrated to the OWASP GenAI Security Project (2026):
https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/

Relevant vectors for CryptoDuels (AI/agent tooling):
1. **Prompt Injection** — Aderyn/Serena MCP input vectors. Validate agent prompts.
2. **Training Data Poisoning** — N/A for runtime, but relevant for ML-based anti-cheat (GAME-6).
3. **Model DoS** — Resource exhaustion via long prompts to analysis tools.
4. **Supply Chain** — MCP server dependencies, Aderyn/Serena Rust deps (GAME-6).
5. **Sensitive Info Disclosure** — MCP log output containing contract secrets, RPC keys.
6. **Insecure Plugin Design** — MCP server plugin validation boundaries.
7. **Excessive Agency** — AI agents with excessive permissions (operator wallet). GAME-6.
8. **Overreliance** — Trusting static analysis results without manual review. SC-9.
9. **Model Theft** — N/A currently.
10. **Insecure Output Handling** — MCP response parsing validation.

Sources: https://genai.owasp.org/, https://owasp.ai/

---

## OWASP SC Top 10:2026 Alignment

CryptoDuels rules map to OWASP SC Top 10:2026 (Feb 2026):

| OWASP SC01 (AI Security) | OWASP SC04 (Off-chain) | OWASP SC06 (Smart Contract) | OWASP SC08 (Supply Chain) |
| MCP-1..3, GAME-6 LLM supply chain | GAME-6 supply chain | SC-1..10 | GAME-6 (full stack) |
| OWASP GenAI LLM vectors | WS-1 origin, SC-3 replay | SC-5 forceApprove | N/A (covered by GAME-6) |
| | | SC-6, SC-8 UUPS access control | RUN-8 npm v12 |
| | | SC-9 invariants | OWASP Top 10:2025 A03 Supply Chain |

Alternate Top 15 additional vectors: Multi-sig hijacking, phishing, exchange breaches.
Mitigation: multi-sig on admin functions (SC-8), operator monitoring (GAME-6), deposit age limits (6f).

Sources: https://scs.owasp.org/sctop10/, https://owasp.org/www-project-top-10/

---

## SBOM & SLSA Compliance (EU CRA 2026)

- **SBOM**: CycloneDX 1.7 (Ecma ECMA-424) / SPDX 3.0. EU CRA: 24h incident reporting by Sep 2026,
  machine-readable SBOM by Dec 2027. Living SBOM with continuous correlation to threat intel.
- **SLSA v1.2 Approved**: Build Track + Source Track separated. Use `slsa framework integrity` for supply chain evidence.
- **Unified workflow**: VEX as contextual input to SBOM. Signed Declaration of Conformity for EU compliance.
- **Source**: https://slsa.dev/spec/v1.2/, https://www.cisa.gov/uscert/ai-sbom-guidance,
  https://cyclonedx.org/capabilities/sbom/, https://socket.dev/blog/spdx-3.0-and-ai-bom

---

## Decision Tree

```
WS message handler          → WS-1..4, WS-7..14
SIWE auth                   → WS-5, WS-6, WS-11, FE-3, FE-4
CSP / security headers      → CSP-1..19, HDR-1..6
Next.js / React upgrade     → CSP-8..19, FE-7, RUN-5, RUN-8
USDC approve / allowance    → ERC-1..4, SC-5
On-chain game resolution    → SC-1..4, SC-6, SC-9, §6
UUPS proxy / contract admin → SC-6..10
Slither static analysis     → SC-9, RUN-9 (multi-scanner required)
Medusa fuzz testing         → RUN-10, SC-9
Worker game state           → GAME-1..4, §6a
New npm dep (game/fund)     → GAME-6
Frontend wallet / funds     → FE-1..4
Error handling boundaries   → FE-6
proxy.ts (Next.js)          → CSP-1, CSP-7..19, FE-7
Zod schema composition      → RUN-6, RUN-7, RUN-13, RUN-14
Next.js security release    → RUN-5
ws security update          → WS-13, WS-14
Zod 4.5 upgrade             → RUN-13 (breaking), RUN-14 (perf)
Foundry transient state     → RUN-9, SC-9
Foundry nightly features    → RUN-9..12, SC-9
MCP security integration    → MCP-1..3, GAME-6
OWASP GenAI vectors         → MCP-1..3, GAME-6, SC-9
Cross-chain MEV vector      → GAME-6 (supply chain lateral movement)
OZ v5.7.0 upgrade           → SC-10
```

---

## Mapa de Contenido

| Archivo | Descripcion | Cuando leer |
|---------|-------------|-------------|
| `references/csp-implementation.md` | proxy.ts con CSP + nonce | Al implementar proxy.ts |
| `references/ws-security-checklist.md` | Checklist WS para code review | En PR review de worker |
| `references/hybrid-resolution-security.md` | VRF vs skill games, dispute | Al implementar skill games |
| `references/game-integrity-detection.md` | VRF fairness, collusion, bots | Al disenar matchmaking |
| `references/cves-2026.md` | CVE catalog + DeFi incidents | Al revisar dependencias |
| `references/rules.yaml` | Reglas verificables (verify-skills) | En CI/CD verification |

(End of file - total 425 lines)
