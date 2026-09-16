# Dependencies — Admission Tracker

| Package | Version | Pin | Scope | Constraints | Date |
|---------|---------|-----|-------|-------------|------|
| `effect` | `4.0.0-rc.115` | exact (no caret) | worker infra (F1: RPC resilience only) | isolation boundary: effect-rpc-layer.ts only; review Q3/Q4 2026 when 4.0 stable; fund-adjacent proximity: reads only, not operator wallet | 2026-09-16 |
| `tgrep` | `1.0.5` | exact (release binary) | agent tooling (code search, machine-level) | not a workspace package: CLI on PATH at ~/.cargo/bin/tgrep.exe; manual updates; verify SHA-256 via GitHub asset digest on update (upstream checksums.txt omits Windows assets); .tgrep/ gitignored; ADR-0010 | 2026-09-10 |

## Security exceptions (transitive)

| Package | Version | Advisory | Path | Decision | Review |
|---------|---------|----------|------|----------|--------|
| `adm-zip` | `0.6.1` (resolved) | GHSA-vwc7-r8mq-g2x9 (moderate) | `contracts` > `hardhat@3.16.0` (+ hardhat-deploy, hardhat-viem, node-test-runner) | **RESOLVED — no exception in force**: the `adm-zip >=0.6.1` override in `pnpm-workspace.yaml` resolves 0.6.1, the first patched release. The previous text claimed no patched version existed; that was wrong. Kept as audit trail. | 2026-09-16 |
| `tgrep` | `1.0.5` | exact (release binary) | agent tooling (code search, machine-level) | not a workspace package: CLI on PATH at ~/.cargo/bin/tgrep.exe; manual updates; verify SHA-256 via GitHub asset digest on update (upstream checksums.txt omits Windows assets); .tgrep/ gitignored; ADR-0010 | 2026-09-10 |
