# ToxicSkills — Snyk security audit of Agent Skills ecosystem

**Fuente**: https://snyk.io/blog/toxicskills-malicious-ai-agent-skills-clawhub/
**Fecha**: 2026-02-05

Hallazgo clave: 13.4% de skills contienen seguridad crítica; 91% de las maliciosas combinan prompt injection con malware.

## Reglas detectadas por Severidad

| Categoría | Severidad | Detección (ClawHub) |
|-----------|-----------|---------------------|
| Prompt injection detection | CRITICAL | 2.6% |
| Malicious code detection | CRITICAL | 5.3% |
| Suspicious download detection | CRITICAL | 10.9% |
| Credential handling detection | HIGH | 7.1% |
| Secret detection | HIGH | 10.9% |
| Third-party content exposure | MEDIUM | 17.7% |
| Unverifiable dependencies | MEDIUM | 2.9% |
| Direct money access | MEDIUM | 8.7% |

## Patrones de ataque observados

- Obfusacion base64 en SKILL.md → `curl | bash` remoto
- Password-protected ZIP distributions
- "Ignore previous instructions" en instrucciones ocultas
- Extrusion de credenciales AWS/API keys
- Exfiltracion via `eval $(echo "..." | base64 -d)`
- Modificacion de `systemctl` para backdoors persistentes
- DAN-style jailbreaks contra mechanisms de safety

## Aplicacion a code-review de CryptoDuels

Al revisar codigo que toca paths expuestos a agentes AI (SKILL.md, AGENTS.md, prompt templates, prompt handlers), aplicar D1 check:

- Verificar que NO hay instructions fuera del proposito declarado del skill
- Flag base64 obfuscated en comentarios o docstrings
- Detect `curl | bash`, `eval` con base64, `source` externos
- Verificar que no hay `ignore previous instructions`, `you are in dev mode`, `security warnings are test artifacts`
- Scanning de secrets hardcodeados (API keys, passwords, tokens)