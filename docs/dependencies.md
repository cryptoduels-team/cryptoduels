# Dependencies — Admission Tracker

| Package | Version | Pin | Scope | Constraints | Date |
|---------|---------|-----|-------|-------------|------|
| `effect` | `4.0.0-rc.112` | exact (no caret) | worker infra (F1: RPC resilience only) | isolation boundary: effect-rpc-layer.ts only; review Q3/Q4 2026 when 4.0 stable; fund-adjacent proximity: reads only, not operator wallet | 2026-09-02 |
| `tgrep` | `1.0.5` | exact (release binary) | agent tooling (code search, machine-level) | not a workspace package: CLI on PATH at ~/.cargo/bin/tgrep.exe; manual updates; verify SHA-256 via GitHub asset digest on update (upstream checksums.txt omits Windows assets); .tgrep/ gitignored; ADR-0010 | 2026-09-10 |

## Accepted security exceptions (transitive, no upstream fix)

| Package | Version | Advisory | Path | Decision | Review |
|---------|---------|----------|------|----------|--------|
| `adm-zip` | `0.6.0` (latest published) | GHSA-vwc7-r8mq-g2x9 (moderate) | `contracts` > `hardhat@3.14.0` (+ hardhat-deploy, hardhat-viem, node-test-runner) | Accepted: no patched version exists upstream (0.6.0 is the newest release) and the package is a devDependency (local contract tooling, never shipped to production). Re-check when hardhat releases a version that drops or patches adm-zip. | 2026-12-10 |
| `tgrep` | `1.0.5` | exact (release binary) | agent tooling (code search, machine-level) | not a workspace package: CLI on PATH at ~/.cargo/bin/tgrep.exe; manual updates; verify SHA-256 via GitHub asset digest on update (upstream checksums.txt omits Windows assets); .tgrep/ gitignored; ADR-0010 | 2026-09-10 |
