# Report Formatting Guide

## Canonical Report Format

```
# <Target> Vulnerability Report
## <Descriptive Vulnerability Name>
**Severity:** <Critical | High | Medium | Low>
**Vulnerability Type:** <Primary> / <Secondary>
**Affected Component:** <name> (`<path>`)
---
## Summary
<3-5 sentences. What, where, how triggered, attacker gains. Present tense.>
---
## Root Cause
- <Tight bullet — one clause>
---
## Attack Flow
1. <Step — actor + action>
---
## PoC
### Step 1: <Action label>
[HTTP request / code block]
---
## Impact
An attacker with <access> can:
- <Concrete impact>
---
## Realistic Attack Chain
1. <Step>
2. <Final impact>
```

## Format Rules
- Zero fluff. Every sentence carries technical weight.
- No hedging. "may", "could potentially" = forbidden.
- Present tense throughout.
- H1 for title, H2 for sections.
- `---` as divider.
- No tables in report body. No collapsible sections. No emoji.

## Title Formula
```
[Bug Class] in [Exact Endpoint] allows [attacker] to [impact] [victim]
```

**Good:** `IDOR in /api/v2/invoices/{id} allows authenticated user to read any customer's invoice data`
**Bad:** `IDOR vulnerability found`

## Platform Adaptations

| Platform | Additional |
|----------|-----------|
| HackerOne | Append CVSS vector if `--cvss` |
| Immunefi | Add Asset Type, Blockchain, Vulnerability Category |
| Bugcrowd | Use P1/P2/P3/P4 labels |
| Intigriti | Add Impact tag field |

## 60-Second Pre-Submit Checklist
- [ ] Title: class + endpoint + actor + impact
- [ ] First sentence: exact impact in plain English
- [ ] PoC: exact HTTP request (copy-paste ready)
- [ ] Response/screenshot showing bug
- [ ] Two test accounts used
- [ ] CVSS score included
- [ ] Fix: one sentence
- [ ] < 600 words
