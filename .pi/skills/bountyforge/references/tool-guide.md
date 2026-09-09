# BountyForge Tool Guide

All tools in `tools/` relative to SKILL.md. Use directly — do not reimplement.

## Core Hunting

| Tool | Purpose | Usage |
|------|---------|-------|
| `hunt.py` | Auth-aware scanner, active injection, JSON output | `python3 tools/hunt.py --target T --active --json` |
| `state.py` | Session state persistence | Import `SessionState` |
| `agent_bus.py` | Inter-agent signal passing | Import `AgentBus` |

## Exploit Generation

| Tool | Purpose | Usage |
|------|---------|-------|
| `exploit_gen.py` | PoC generation (curl, Python, Burp) | `from exploit_gen import gen_curl` |
| `kill_chain.py` | A→B chain builder (23 H100 chains) | `KillChainBuilder('target')` |
| `adversary_emulation.py` | MITRE/OWASP coverage, heatmap | `AdversaryEmulation('target')` |
| `formal_verify.py` | Certora specs, fuzz harnesses | Import functions |

## Recon & Intel

| Tool | Purpose | Usage |
|------|---------|-------|
| `threat_intel.py` | HackerOne Hacktivity intel | `fetch_hacktivity('program')` |
| `patch_gap.py` | CVE/patch gap analysis | `fetch_cves_by_technology(['nginx'])` |
| `opsec.py` | UA rotation, Tor, obfuscation | `OpsecRotator()` |

## Trust & Verification (v3.0.0)

| Tool | Purpose | Usage |
|------|---------|-------|
| `trust_map.py` | Trust relationship graph | `TrustMap()` |
| `refutation.py` | Adversarial finding refutation | `RefutationEngine()` |
| `capability_registry.py` | Discovered primitives catalog | `CapabilityRegistry()` |
| `program_fit.py` | Program scope gate | `ProgramFitGate()` |
| `ledger.py` | Evidence consistency verifier | `LedgerVerifier()` |

## Infrastructure

| Tool | Purpose | Usage |
|------|---------|-------|
| `infra_deploy.py` | Callback server for OOB | `CallbackHandler()` |
| `crypto_vault.py` | AES encryption for findings | `aes_encrypt()` |
| `chain_of_custody.py` | Evidence chain, BLAKE3 hashing | `CustodyChain()` |

## Full Pipeline

```bash
# Phase 1: Recon → seed live-hosts.txt
# Phase 2: Hunt
python3 tools/hunt.py --target TARGET --active --json > findings.json

# Phase 3: Kill chains
python3 tools/kill_chain.py --target TARGET --auto-test

# Phase 4: PoC generation
python3 tools/exploit_gen.py --finding-file findings.jsonl --format curl

# Phase 5: Coverage analysis
python3 tools/adversary_emulation.py --target TARGET --report
```

## Auth-Aware Hunting

```bash
# Cookie
python3 tools/hunt.py --target T --cookie 'session=eyJabc...'

# Bearer
python3 tools/hunt.py --target T --bearer 'eyJhbGciOi...'

# Auth file
python3 tools/hunt.py --target T --auth-file .private/T.json

# IDOR diff (two sessions)
python3 tools/hunt.py --target T --auth-file-a .private/a.json --auth-file-b .private/b.json
```

**Safety**: Tokens never in logs. Only 12-char `session_id` hash recorded.
