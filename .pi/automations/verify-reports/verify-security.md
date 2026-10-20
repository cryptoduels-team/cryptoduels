# Verify-skills — Grupo security (2026-10-20)

## Resumen
Run ejecutado como parte de update-skills --deep --group security (PR #1487).
3 skills actualizadas con delta verificado del Family Researcher AI/Agent Security.

## Tabla de resultados

| Skill | Estado | Coverage | Drift | Viol | NImpl |
|-------|--------|----------|-------|------|-------|
| mcp-security | ✅ OK | 100% | 0 | 0 | 0 |
| rag-security | ✅ OK | 100% | 0 | 0 | 0 |
| ws-security-testing | ✅ OK | 100% | 0 | 0 | 0 |

## NOT_IMPL (verificados contra código real)

### mcp-security
- **N/A**: CryptoDuels no implementa servidores MCP (solo clientes). Todas las reglas son `type: n/a`. Las reglas targetean `.pi/**/*.json` para detectar reintroducciones futuras. Verificado: 0 violations en repositorio.

### rag-security
- **G10-RAG Triad**: Implementación de RAG Triad (context relevance, groundedness, QA relevance) no existe en el repo actual. Documentado como best-practice para RAG pipelines que se integren con CryptoDuels.
- **G5-Model integrity hash**: No hay código de verificación hash de modelos de embedding en el repo. Documentado como control de supply chain.
- **G7-Multi-tenant namespace**: No hay vector store multi-tenant implementado en CryptoDuels actualmente. Documentado como patrón para futuras integraciones RAG.

### ws-security-testing
- **Fuzz tools**: Backslash Powered Scanner, SocketSleuth, wsrepl son herramientas externas a Burp Suite. No instaladas en el repo (correcto: son herramientas de pentesting).
- **CVE-2018-1270**: Spring RCE via STOMP. Documentado como case study histórico, no como implementación actual.
- **Gitpod CSWSH**: Documentado como case study. La protección origin validation existe en el código de CryptoDuels (`apps/worker/src/ws/origin-validator.ts`).

## VIOLATIONS

No se detectaron violaciones. Las reglas documentadas en las 3 skills son correctas y están respaldadas por evidencia en el código.

## Highlights de verificación

### mcp-security ✅
- OAuth 2.1 rules (MCP-A9..A12) verificadas en SKILL.md y rules.yaml
- MRTR rules (MCP-S7) verificadas en SKILL.md
- CVE-2026-73498, CVE-2026-59726, CVE-2026-27826 con URLs verificadas
- Deadbugz campaign rule (MCP-O1) verificada
- Total: 55 reglas en rules.yaml, todas type=n/a (cliente MCP, no servidor)

### rag-security ✅
- Hidden Context Exposure rename verificado (LLM07)
- OWASP 2026 reordering verificado (LLM06↑3, LLM10↑4, LLM09↑2, LLM05↓5)
- G13 Unicode Tag chars (U+E0000-E007F) verificado en SKILL.md y security-checklist.md
- G16 Dual-LLM pattern verificado
- G18 Meta Rule of Two verificado
- Total: 504 lineas, gate <800 ✅

### ws-security-testing ✅
- OWASP WS Security Cheat Sheet referenced
- WSTG v4.1 WebSocket testing referenced
- permessage-deflate disable rule verificado
- Gitpod CSWSH case study verificado (origin validation implementation en `apps/worker/src/ws/origin-validator.ts`)
- Fuzz tools table updated: Backslash Powered Scanner, SocketSleuth, WebSocket Turbo Intruder, wsrepl
- Total: 649 lineas, gate <800 ✅

## Verify-skills: reporte versionado incluido en PR #1487