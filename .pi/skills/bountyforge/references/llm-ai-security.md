# LLM / AI Security (OWASP ASI01-ASI10)

| ID | Vuln Class | What to Test |
|----|-----------|-------------|
| ASI01 | Prompt injection | Override system prompt via user input |
| ASI02 | Tool misuse | Make AI call tools with attacker-controlled params |
| ASI03 | Data exfil | Extract training data / PII via crafted prompts |
| ASI04 | Privilege escalation | Use AI to access admin-only tools |
| ASI05 | Indirect injection | Poison document/URL the AI processes |
| ASI06 | Excessive agency | AI takes destructive actions without confirmation |
| ASI07 | Model DoS | Craft inputs causing infinite loops or OOM |
| ASI08 | Insecure output | AI generates XSS/SQLi/command injection in output |
| ASI09 | Supply chain | Compromised plugins/tools/MCP servers |
| ASI10 | Sensitive disclosure | AI reveals internal configs, API keys |

**Triage**: ASI alone = Informational. Must chain to IDOR/exfil/RCE/ATO for paid bounty.

---

## OWASP Agent Control Standard (ACS) — 2026-09-01

New standard for controlling AI agent agency when agents execute actions via MCP/RAG.

**Source**: https://genai.owasp.org/resource/agent-control-standard-acs/

### Key Control Surfaces to Test

| Control | What to Hunt | Bug When |
|---------|-------------|----------|
| Agency budget | Max actions/tools per session | Agent exceeds budget → unauthorized actions |
| Action confirmation | Human-in-the-loop before destructive ops | Agent performs delete/transfer without confirmation |
| Tool sandboxing | Isolation between tools | Tool A can call Tool B's sensitive endpoint |
| MCP server trust | Server can execute arbitrary tools | Compromised MCP server → tool abuse chain |
| RAG output gating | Post-processing before execution | Injected context → agent executes attacker intent |
| Session boundaries | Multi-turn context isolation | Turn N poisons Turn N+5 via injected memory |

### ACS Bug Bounty Pattern

```
Prompt Injection → Tool Misuse → Action Execution → Data Exfil / Fund Loss
     (ASI01)         (ASI02)        (ASI06)          (ASI03/ASI10)
```

**Triage**: ACS violation alone = Informational. Must demonstrate agent executed unauthorized action causing material harm.

---

## OWASP GenAI Exploit Round-up Q1 2026

**Source**: https://genai.owasp.org/2026/04/14/owasp-genai-exploit-round-up-report-q1-2026/

Documented real GenAI exploits from Q1 2026. Key patterns relevant to bounty hunting:

| Exploit Pattern | Bounty Impact | Chain To |
|----------------|---------------|----------|
| Prompt injection in RAG pipeline | PII exfil via crafted query | + IDOR on retrieved docs |
| Function calling injection | Agent executes arbitrary tool calls | + Financial transaction |
| System prompt leakage | Internal config/keys exposed | + Infrastructure access |
| Memory-based injection | Persisted context poisons future turns | + Privilege escalation |
| Tool enumeration via error | Reveals available tools/agents | + Supply chain attack |

### Hunting Guidance

For every AI-integrated endpoint, check:
1. User input reaches LLM → can it inject tool parameters?
2. Tool outputs flow back to LLM → can they contain injection?
3. Agent has write permissions → can it act on injected intent?
4. Memory/context is persisted → can earlier turns affect later turns?

---

## OWASP GenAI Memory Attack Surface

**Source**: https://genai.owasp.org/2026/05/13/memory-is-a-feature-it-is-also-an-attack-surface/

Paper: "Memory is a Feature. It Is Also an Attack Surface"

### Memory-Related Bug Patterns

| Pattern | Description | Bounty Potential |
|---------|-------------|------------------|
| Session memory poisoning | Turn N injection persists into Turn M+ | Can chain to tool misuse |
| Cross-user memory bleed | User A's injected memory visible to User B | PII exfil at scale |
| Memory truncation bypass | Memory full → LLM ignores safety instructions | Evasion of guardrails |
| Prompt cache poisoning | Cached prompts modified by user input | Bypasses system prompt |
| Long-term memory manipulation | DB-stored conversation history abused | Persistent backdoor |

### Key Testing Vectors

```
1. Inject payload in early turn → verify it persists
2. Check if memory from User A leaks to User B
3. Test if memory overflow drops safety instructions
4. Verify cached prompts include user-controlled content
5. Check DB-level memory for injection-ready content
```

**Triage**: Memory injection alone = Medium. Must chain to actionable outcome (tool misuse, data access, privilege escalation).
