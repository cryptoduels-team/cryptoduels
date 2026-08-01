# Security Architecture

> Part of CryptoDuels GGA rules — see GGA-rules.md

REJECT if:
- Fund operation validated at only one layer — must validate at client AND server AND chain (defense in depth)
- Single function that both initiates AND approves fund movement — requires separation of duties
- Empty allow/author list treated as "allow all" — must be deny-by-default / crash on empty (BLOCKER)
- Security-relevant configuration that defaults to insecure settings
- Unused endpoints, routes, WS message types not removed or disabled — increases attack surface
- Operator wallet without volume cap per period (BLOCKER) or key rotation plan
- Missing input validation at system boundaries (user input, external APIs) (BLOCKER)

REQUIRE:
- Static configuration registries use ``Object.freeze()`` — tier config, fee tables, contract addresses
- Auth boundary explicitly documented: where is auth enforced, not just proxy.ts
- Operator wallet: volume cap per period + key rotation plan
- Mock files must include ``assertMockMode()`` at module scope (BLOCKER — mock data in production)
- URL params affecting game logic/funds must be validated with type guards (BLOCKER — NaN propagation)

Pre-mainnet checklist (human review, not pre-commit hooks):
- Next.js version checked against security advisories before production deploy — CVE catalog is a CI/deploy gate, not a commit gate
- Threat model documented for each fund-adjacent feature
- Smart contract invariants fuzz-tested before mainnet deploy — fuzz gate runs in CI, not pre-commit