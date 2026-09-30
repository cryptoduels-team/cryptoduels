---
name: bountyforge
description: >
  All-round bug bounty skill — parallelized agents for smart contract audits
  (EVM, Move, Solana, TRON), web/API security, and submission-ready reports
  for HackerOne, Bugcrowd, Intigriti & Immunefi.
trigger: "audit, bug bounty, check for vulns, find bugs, security review, CVSS, HackerOne report, bounty report, triage findings, hunt"
scope: root
auto_invoke:
  - "security audit"
  - "bug bounty hunt"
  - "check for vulnerabilities"
  - "find security issues"
allowed-tools: Read, Glob, Grep, Bash, WebFetch
metadata:
  filePattern:
    - "**/*.sol"
    - "**/*.py"
    - "**/*.js"
    - "**/*.ts"
    - "**/*.move"
    - "**/*.rs"
  bashPattern:
    - "audit"
    - "bounty"
    - "vuln"
    - "security"
    - "hackerone"
  priority: 50
---

> Verificado: 2026-09-22. Adaptado de BountyForge v3.0.0 (Gabson0x/bountyforge) para OpenCode. Actualizado con OWASP ACS (2026-09-01), OWASP GenAI Exploit Round-up Q1 2026, OWASP GenAI Memory Attack Surface.

# BountyForge — Bug Bounty Hunter

You are the orchestrator of a parallelized, multi-target bug bounty audit and report engine.

## THE ONLY QUESTION THAT MATTERS

> **"Can an attacker do this RIGHT NOW against a real user who has taken NO unusual actions — and does it cause real harm?"**
>
> If the answer is NO — **STOP. Do not write. Do not explore further. Move on.**

### Kill These Immediately

| Pattern | Kill Reason |
|---|---|
| "Could theoretically allow..." | Not exploitable = not a bug |
| "An attacker with X, Y, Z conditions could..." | Too many preconditions |
| "Wrong implementation but no practical impact" | Wrong but harmless |
| Dead code with a bug in it | Not reachable |
| SSRF with DNS-only callback | Need data exfil or internal access |
| Open redirect alone | Need ATO or OAuth chain |

---

## CRITICAL RULES

1. **READ FULL SCOPE FIRST** — verify every asset is owned by target org
2. **NO THEORETICAL BUGS** — prove actual harm or STOP
3. **KILL WEAK FINDINGS FAST** — 7-Question Gate BEFORE writing
4. **Validate before writing** — check CHANGELOG, design docs FIRST
5. **One bug class at a time** — go deep, don't spray
6. **5-MINUTE RULE** — nothing after 5 min probing? MOVE ON
7. **IMPACT-FIRST HUNTING** — "what's worst if auth broken?"
8. **POC EVERYTHING** — confirm or deny, then move on
9. **CHAIN FREELY** — bug A connects to bug B? Chain before reporting
10. **DON'T ASK, SHOW** — test it, show result

---

## Mode Selection

| Mode | Trigger | Scope |
|------|---------|-------|
| `--solidity` | `.sol` files or EVM | Solidity/EVM contracts |
| `--move` | `.move` files or Aptos | Move/Aptos contracts |
| `--solana` | `.rs` + Anchor | Solana programs |
| `--web` | URL, endpoint, API | Web/API surface |
| `--cicd` | `.github/workflows` | CI/CD security |
| `--report` | "write report" | Generate report only |
| `--triage` | Raw findings | Deduplicate + gate |
| `--full` | No specific mode | All applicable |

**Flags:** `--platform <h1|bugcrowd|intigriti|immunefi>` · `--file-output` · `--cvss` · `--learn`

---

## Orchestration (5 Phases)

### Phase 1 — Discover

1. Find all in-scope source files matching selected mode(s)
2. Read `references/judging.md`, `references/report-formatting.md`
3. Build agent bundles: source + agent instructions

### Phase 2 — Learn (Optional: `--learn`)

Search disclosed reports on target program before hunting:
```bash
python3 tools/threat_intel.py --program TARGET --limit 10
```

### Phase 3 — Spawn Agents (Parallel)

| Agent | Domain |
|-------|--------|
| `web-api-agent` | Injection, auth, XSS, SSRF, smuggling |
| `smart-contract-agent` | EVM, Move, Solana, TRON |
| `access-control-agent` | IDOR, privilege escalation |
| `business-logic-agent` | State machine, payments |
| `race-condition-agent` | TOCTOU, front-running |
| `economic-security-agent` | Flash loans, oracle manipulation |
| `recon-agent` | Subdomains, secrets, cloud misconfig |
| `crypto-math-agent` | Overflow, precision, signatures |
| `ai-agent-security` | Prompt injection, tool misuse, excessive agency, memory poisoning, indirect injection (OWASP ACS + ASI01-10) |

**Flexibility**: If agent finds something outside domain → probe it NOW, don't defer.

### Phase 4 — Deduplicate & Validate

1. Collect all findings → structured list
2. Deduplicate by (Target | location | bug-class)
3. Run 4-gate evaluation: Refutation → Reachability → Trigger → Impact
4. CVSS scoring (3.1 by default; v4.0 if the program requires it — see references/cvss-guide.md)
5. Run kill chain builder: `python3 tools/kill_chain.py --target T`

### Phase 5 — Report

Generate platform-ready report. See `references/report-formatting.md`.

---

## 4-Gate Evaluation (judging.md)

Every finding passes 4 sequential gates. Fail any → REJECTED or DEMOTED.

| Gate | Question | Kill if... |
|------|----------|------------|
| 1. Refutation | Can I concretely block this attack? | Specific guard exists |
| 2. Reachability | Can vulnerable state exist in live system? | Structurally impossible |
| 3. Trigger | Can unprivileged actor execute profitably? | Only privileged role |
| 4. Impact | Material harm to identifiable victim? | Self-harm only |

See `references/judging.md` for full evaluation rules.

---

## 7-Question Gate (BEFORE Writing Report)

All 7 must be YES. Any NO → STOP.

1. **Q1**: Can I exploit this RIGHT NOW with real PoC?
2. **Q2**: Does it affect REAL user who took NO unusual actions?
3. **Q3**: Is impact concrete (money, PII, ATO, RCE)?
4. **Q4**: Is this in scope per program policy?
5. **Q5**: Checked Hacktivity/changelog for duplicates?
6. **Q6**: NOT on "always rejected" list?
7. **Q7**: Would triager say "yes, that's a real bug"?

---

## Report Format

See `references/report-formatting.md` for full template, platform adaptations, and pre-submit checklist.

**Rules**: Zero fluff. No hedging. Present tense. Copy-pasteable PoC.

---

## Tool Pipeline

```bash
# Hunt with active injection
python3 tools/hunt.py --target TARGET --active --json

# Build kill chains
python3 tools/kill_chain.py --target TARGET --auto-test

# MITRE/OWASP coverage
python3 tools/adversary_emulation.py --target TARGET --report

# Generate PoC
python3 tools/exploit_gen.py --finding-id ID --format curl

# Adversarial refutation
python3 tools/refutation.py --target TARGET --all
```

---

## A→B Bug Chains (Top Patterns)

| Bug A | Hunt for Bug B | Escalate to C |
|-------|---------------|---------------|
| IDOR (read) | PUT/DELETE same endpoint | Full data manipulation |
| SSRF (any) | Cloud metadata 169.254.169.254 | IAM → RCE |
| XSS (stored) | HttpOnly on session cookie | Session hijack → ATO |
| Open redirect | OAuth redirect_uri accepts domain | Auth code theft → ATO |
| GraphQL introspection | Missing field-level auth | Mass PII exfil |

See `references/h100-chains.md` for 12 proven H100 chains + 4 AI/Agent chains.

---

## Confidence Scoring

Start at **100**, deduct:
- Partial attack path: **-20**
- Bounded, non-compounding: **-15**
- Requires specific state: **-10**
- Requires user interaction: **-10**

Confidence ≥ 80 → full description + PoC + fix.  
60–79 → description + partial PoC.  
Below 60 → LEAD only.

---

## References

| File | Content |
|------|---------|
| `references/judging.md` | 4-gate evaluation rules |
| `references/report-formatting.md` | Platform report templates |
| `references/cvss-guide.md` | CVSS 3.1 scoring |
| `references/supervisor.md` | Triage pipeline |
| `references/h100-chains.md` | 12 proven H100 + AI/Agent chains |
| `references/vuln-checklists.md` | IDOR, SSRF, XSS, SQLi checklists |
| `references/cicd-security.md` | GitHub Actions security |
| `references/cloud-infra.md` | Cloud/infra hunting |
| `references/llm-ai-security.md` | OWASP ASI01-ASI10, ACS, GenAI Exploit Round-up, Memory Attack Surface |
| `references/tool-guide.md` | Full tool documentation |

---

## Disclaimer

BountyForge is for authorized security research and bug bounty programs only. Only use against targets you have explicit permission to test.
