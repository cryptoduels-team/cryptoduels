# Skill Eval Convention

## Purpose

Measure whether a skill actually improves agent output quality. Inspired by Anthropic's `skill-creator` eval infrastructure.

## Eval Structure

Each skill MAY include an `evals/` directory with:

```
skills/{name}/
├── SKILL.md
└── evals/
    ├── evals.json       # Test cases
    └── results.json     # Last run results (gitignored)
```

## evals.json Format

```json
{
  "skill": "solidity-ronin",
  "version": "1.0.0",
  "test_cases": [
    {
      "id": "deploy-uups",
      "prompt": "Create a deploy script for CryptoDuelsVault using hardhat-deploy with UUPS proxy",
      "expected_patterns": [
        "deployments.deploy",
        "proxy: 'uups'",
        "initializer: 'initialize'",
        "NOT @openzeppelin/hardhat-upgrades"
      ],
      "expected_conventions": [
        "Uses hardhat-deploy, not @openzeppelin/hardhat-upgrades",
        "UUPS proxy pattern",
        "initialize() function present"
      ],
      "severity": "critical"
    },
    {
      "id": "vrf-integration",
      "prompt": "Implement VRF callback in a GameResolver contract",
      "expected_patterns": [
        "_fulfillRandomSeed",
        "msg.value",
        "NOT subscription"
      ],
      "expected_conventions": [
        "Direct msg.value payment, not subscription",
        "Override _fulfillRandomSeed(bytes32, uint256)",
        "Check duel.status == ACTIVE in callback"
      ],
      "severity": "critical"
    }
  ]
}
```

## Fields

| Field | Description |
|-------|-------------|
| `id` | Unique test case identifier |
| `prompt` | The user prompt to test with |
| `expected_patterns` | Strings/regexes that SHOULD appear in output. Prefix with `NOT` for negative assertions |
| `expected_conventions` | Human-readable conventions the output should follow |
| `severity` | `critical` (must pass) or `nice-to-have` (informational) |

## Running Evals

### Manual (via agent)

Ask: "Run evals for skill {name}"

The agent should:
1. Read `evals/evals.json` for the skill
2. For each test case, generate a response WITH the skill loaded
3. Check `expected_patterns` against the output
4. Report pass/fail per test case
5. Calculate overall pass rate

### Benchmark Comparison

To measure skill effectiveness:

```json
{
  "benchmark": {
    "with_skill": { "pass_rate": 0.95, "date": "2026-03-20" },
    "without_skill": { "pass_rate": 0.60, "date": "2026-03-20" }
  }
}
```

Run the same prompts without the skill loaded, compare pass rates.

## When to Create Evals

- **New skills**: Create at least 2 test cases covering the skill's primary value
- **After skill updates**: Run existing evals to check for regressions
- **After bug reports**: Add a test case that reproduces the bug

## When NOT to Create Evals

- Process/workflow skills (enterprise-review, ship) — these orchestrate, not generate
- Meta-skills (enforce-skills, update-skills) — output is coordination, not code

## Severity Guidelines

| Severity | Criteria |
|----------|----------|
| `critical` | Wrong output could cause: fund loss, security vulnerability, broken deploy, data corruption |
| `nice-to-have` | Convention compliance, style preferences, optimization opportunities |

## Integration with skill-creator

When creating a new skill via `/skill-creator`, the creator SHOULD generate initial evals alongside the SKILL.md.
