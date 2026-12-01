# CVSS 4.0 Scoring Guide

> FIRST specification v1.2 (2025) — https://www.first.org/cvss/v4.0/specification-document
> User Guide v1.2 — https://www.first.org/cvss/v4.0/user-guide
>
> CVSS 4.0 reorganiza los scores en **4 grupos**: Base, Threat, Environmental, Supplemental.
> Scope (3.1) se mantiene como **S** en el grupo Base. Los impactos en el sistema vulnerable ahora se miden por separado:
> **SI** (Integridad del sistema vulnerable), **SC** (Confidencialidad del sistema vulnerable),
> **SAv** (Disponibilidad del sistema vulnerable).
> Añade **AT** (Attack Requirements) como nueva métrica Base.
>
> 3.1 legacy: al final de este documento. No uses la tabla 3.1 para scoring nuevo.
>
> **Uso**: CVSS 4.0 es el default. Si el programa exige 3.1, usa la sección legacy al final.

## Why CVSS 4.0 matters in a bounty

The **Threat** group (MA, MAC, MSA) answers "is this exploitable right now on the live deployment?" — that's the discussion that decides bounty payout. A 4.0 score with MA:H, MAC:H, MSA:L (fully automatable bot attack moving laterally, no alerts) is fundamentally different from a 3.1 score that has Scope:C. Use the full CVSS 4.0 vector for every bounty submission.

## CVSS 4.0 Vector Format

```
CVSS:4.0/AV:{N|A|L|P}
 /AT:{N|P|H}
 /AR:{H|M|L|NA}
 /IR:{H|M|L|NA}
 /CR:{H|M|L|NA}
 /S:{N|C|NA}
 /SI:{H|M|L|NA}
 /SC:{H|M|L|NA}
 /SAv:{H|M|L|NA}
 /AU:{N|Y|NA}
 /E:{X|U|P|F|H}
 /RL:{X|O|W|U|T}
 /RS:{X|U|P|H}
 /MA:{N|L|M|H|NA}
 /MAC:{N|L|H|NA}
 /MSA:{N|L|H|NA}
 /SR:{H|M|L|NA}
 /VA:{H|M|L|NA}
 /VI:{H|M|L|NA}
 /VC:{H|M|L|NA}
 /I:{H|M|L|NA}
 /A:{H|M|L|NA}
```

The 4 metric groups each cover part of the attack story:

| Group | When | Metrics |
|-------|------|------|
| **Base** (inherent vulnerability) | Always fill | AV, AT, AR, IR, CR, S, SI, SC, SAv, AU, E, RL, RS |
| **Threat** (attacker/environment) | Only if attacker has context | MA, MAC, MSA |
| **Environmental** (actual deployment) | Only if values differ from default | SR, VA, VI, VC |
| **Supplemental** (business context) | Not scored in CVSS 4.0 formula | — |

## Base Metrics

### Attack Vector (AV)
| Value | Code | When to use |
|-------|------|-------------|
| Network | N | Exploitable remotely over the internet / blockchain RPC |
| Adjacent | A | Requires access to same network segment |
| Local | L | Requires local access |
| Physical | P | Requires physical access |

**Default for smart contracts and web APIs: N**

### Attack Requirements (AT) — NEW in 4.0
Preconditions that must be met for exploitation. Higher value = more likely the bug won't be exploited in the wild.

| Value | Code | When to use |
|-------|------|-------------|
| High | H | Multiple specific conditions must align (e.g., oracle price at precise level + attacker holds specific NFT) |
| Medium | M | Moderate preconditions (e.g., attacker needs 5% of supply) |
| Low | L | One or two simple preconditions |
| Not Assigned | NA | Not applicable |

**CryptoDuels**: Flash loan oracle manipulation → AT:H (flash loan is a precondition, but they're free and always available → AR:H is debatable, but the preconditions are easily satisfied).

### Attack Complexity (AR)
How hard is the attack to execute once preconditions are met?

| Value | Code | When to use |
|-------|------|-------------|
| High | H | Requires specific timing, race condition, difficult-to-control state |
| Medium | M | Moderate difficulty |
| Low | L | No special conditions; attack succeeds reliably |
| Not Assigned | NA | Not applicable |

**CryptoDuels**: Front-running on a tx mempool → AR:L (mempool is public). Cross-chain bridge exploit with specific chain state → AR:H.

### Integrity Requirements (IR)
How important is integrity of the vulnerable component to the organization?

| Value | Code | When to use |
|-------|------|-------------|
| High | H | Integrity is critical (e.g., USDC custody vault balance) |
| Medium | M | Some importance |
| Low | L | Not important in this environment |
| Not Assigned | NA | Not applicable |

### Confidentiality Requirements (CR)
How important is confidentiality of the vulnerable component to the organization?

| Value | Code | When to use |
|-------|------|-------------|
| High | H | Confidentiality is critical (e.g., private key, admin credentials) |
| Medium | M | Some importance |
| Low | L | Not important in this environment |
| Not Assigned | NA | Not applicable |

### System Integrity (SI)
Impact on the **integrity of the vulnerable system** (e.g., the Vault contract itself).

| Value | Code | Description |
|-------|------|-------------|
| High | H | Complete loss of integrity of the vulnerable system |
| Medium | M | Some loss |
| Low | L | Minimal loss |
| Not Assigned | NA | Not applicable |

### System Confidentiality (SC)
Impact on the **confidentiality of the vulnerable system**.

| Value | Code | Description |
|-------|------|-------------|
| High | H | Complete loss of confidentiality of the vulnerable system |
| Medium | M | Some loss |
| Low | L | Minimal loss |
| Not Assigned | NA | Not applicable |

### Security Availability of the Vulnerable System (SAv)
Impact on the **availability of the vulnerable system**.

| Value | Code | Description |
|-------|------|-------------|
| High | H | Complete loss of availability of the vulnerable system |
| Medium | M | Some loss |
| Low | L | Minimal loss |
| Not Assigned | NA | Not applicable |

### Scope (S)
| Value | Code | Description |
|-------|------|-------------|
| Not Changed | N | Impact stays within the vulnerable component |
| Changed | C | Impact extends to other systems |
| Not Assigned | NA | Not applicable |

### Authentication (AU)
| Value | Code | When to use |
|-------|------|-------------|
| No | N | No authentication needed |
| Yes | Y | Authentication required |
| Not Assigned | NA | Not applicable |

### Exploit Maturity (E)
| Value | Code | When to use |
|-------|------|-------------|
| Unproven | X | No known exploit |
| Theoretical | U | PoC exists but not widely available |
| Proof of Concept | P | PoC exists |
| Functional | F | Working exploit exists |
| High | H | Actively exploited in the wild |

### Remediation Level (RL)
| Value | Code | When to use |
|-------|------|-------------|
| Official Fix | O | Vendor has released a fix |
| Temporary Fix | W | Workaround available |
| Workaround | U | Community workaround |
| Unavailable | T | No fix yet |
| Not Defined | X | Not determined |

### Report Confidence (RS)
| Value | Code | When to use |
|-------|------|-------------|
| Unknown | X | Confidence not determined |
| Unknown | U | Reporter unknown |
| Reasonable | P | Reporter is reasonable |
| Confirmed | H | Confirmed by vendor or another independent researcher |

## Threat Metrics (environment-dependent)

These are filled **only if** there is known context about the attacker or deployment environment.

### Movement (MA)
| Value | Code | When to use |
|-------|------|-------------|
| Low | L | Attack moves to adjacent system but not deep |
| Medium | M | Attack moves through multiple systems |
| High | H | Attack moves deep into network (full compromise) |
| Not Assigned | NA | Not applicable |

### Automation Capability (MAC)
| Value | Code | When to use |
|-------|------|-------------|
| Low | L | Manual exploitation needed; not automatable |
| Medium | M | Partially automatable |
| High | H | Fully automatable; bot-level exploitation likely |
| Not Assigned | NA | Not applicable |

### Suppressed Alert (MSA)
| Value | Code | When to use |
|-------|------|-------------|
| Low | L | Alert suppressed but detectable with analysis |
| Medium | M | Alert suppressed; detection requires significant effort |
| High | H | Alert completely suppressed; no detection mechanism exists |
| Not Assigned | NA | Not applicable |

## Environmental Metrics (deploy-specific)

| Value | Code | Description |
|-------|------|-------------|
| High | H | Security requirement is critical |
| Medium | M | Moderate importance |
| Low | L | Not important in this environment |
| Not Assigned | NA | Not applicable |

**SR (Security Requirements)** — set per requirement (C/I/A) based on CryptoDuels context.

## CryptoDuels Scoring

Every finding maps to one of three CryptoDuels attack surfaces:

| Surface | What it protects | Typical SI/SC/SAv |
|---------|-----------------|------------------|
| **contracts/Vault** | USDC custody, fee accounting | SI:H (funds) / SC:H (user balances affected by bridge) / SAv:H (contract bricked = frozen funds) |
| **contracts/GameResolver** | VRF resolution, game logic | SI:M / SC:H / SAv:M |
| **apps/worker/Operator** | Hot wallet, nonce queue, RPC | SI:H (fund drain) / SC:H (private key exposure) / SAv:M (worker downtime) |
| **apps/web** | SIWE session, wallet UI, frontend | SI:M (session hijack) / SC:H (PII, private key leak) / SAv:L (UI unavailable) |

### Common CryptoDuels Patterns

> Vectors ilustrativos (el score exacto requiere [CVSS Calculator](https://www.first.org/cvss/calculator/4.0)).
> Orden de métricas: `AV / AT / AR / IR / CR / S / SI / SC / SAv / AU / E / RL / RS`.

| Finding | Vector | Notes |
|---------|--------|-------|
| Reentrancy on vault withdraw | `AV:N/AT:N/AR:L/IR:H/CR:N/S:N/SI:H/SC:N/SAv:N/AU:N/E:H/RL:O/RS:H` | Direct fund drain, no scope change |
| Unprotected initializer | `AV:N/AT:N/AR:L/IR:H/CR:H/S:C/SI:H/SC:H/SAv:H/AU:N/E:H/RL:O/RS:H` | Full compromise of Vault |
| Front-running on operator tx | `AV:N/AT:N/AR:L/IR:H/CR:M/S:N/SI:H/SC:H/SAv:N/AU:N/E:F/RL:O/RS:H` | Mempool-based, publicly observable |
| SIWE session hijack | `AV:N/AT:N/AR:L/IR:H/CR:H/S:N/SI:H/SC:H/SAv:N/AU:Y/E:F/RL:O/RS:H` | Requires authenticated victim |
| Missing zero-address check | `AV:N/AT:N/AR:L/IR:M/CR:N/S:N/SI:L/SC:N/SAv:H/AU:N/E:H/RL:W/RS:H` | Self-destructible contract |
| Oracle manipulation (flash loan) | `AV:N/AT:H/AR:H/IR:H/CR:N/S:N/SI:H/SC:N/SAv:N/AU:N/E:H/RL:O/RS:H` | Flash loan is always available → AT:H is debatable; use AR:H |

## 3.1 Legacy Reference

> **Use only when the program explicitly requires CVSS 3.1.**

Vector: `CVSS:3.1/AV:{}/AC:{}/PR:{}/UI:{}/S:{}/C:{}/I:{}/A:{}`

### Quick Reference

| Finding Type | Typical 3.1 Vector | Score |
|---|---|---|
| Reentrancy fund drain | `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:H/A:N` | 7.5 |
| Flash loan + oracle manip | `CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:C/C:N/I:H/A:N` | 8.1 |
| Unprotected initializer | `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H` | 10.0 |
| Missing zero-address | `CVSS:3.1/AV:N/AC:L/PR:H/UI:N/S:U/C:N/I:L/A:H` | 5.8 |
| SIWE session hijack | `CVSS:3.1/AV:N/AC:L/PR:L/UI:R/S:U/C:H/I:H/A:N` | 7.5 |
| IDOR (financial/ATO) | `CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N` | 8.1 |
| GraphQL introspection | `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:L/I:N/A:N` | 5.3 |
| DoS (unbounded loop) | `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:H` | 7.5 |

### Legacy Scoring Instructions

1. Select each metric value from the 3.1 metric definitions.
2. Construct the vector string: `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:N`
3. Compute the base score using the CVSS 3.1 formula.
4. In the report, show: vector string, numerical score, and a one-line justification for each metric.