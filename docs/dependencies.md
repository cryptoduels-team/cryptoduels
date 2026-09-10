# Dependencies — Admission Tracker

| Package | Version | Pin | Scope | Constraints | Date |
|---------|---------|-----|-------|-------------|------|
| `effect` | `4.0.0-rc.112` | exact (no caret) | worker infra (F1: RPC resilience only) | isolation boundary: effect-rpc-layer.ts only; review Q3/Q4 2026 when 4.0 stable; fund-adjacent proximity: reads only, not operator wallet | 2026-09-02 |
| `tgrep` | `1.0.5` | exact (release binary) | agent tooling (code search, machine-level) | not a workspace package: CLI on PATH at ~/.cargo/bin/tgrep.exe; manual updates; verify SHA-256 via GitHub asset digest on update (upstream checksums.txt omits Windows assets); .tgrep/ gitignored; ADR-0010 | 2026-09-10 |
