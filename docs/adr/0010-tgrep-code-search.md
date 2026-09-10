# tgrep is the only textual code-search path for agents

AI agents in this repository search code text with tgrep (trigram index + per-session server) instead of ad-hoc grep/ripgrep scans.

## Context

Agent code exploration ran ad-hoc `grep` / `rg` / `ripgrep` per question: each query is a linear scan over every byte of the tree, and nothing is reused between queries. This monorepo has 1960 indexed files and grows with every feature slice, so the cost model decays as the repo grows.

`microsoft/tgrep` v1.0.5 (Rust, MIT) provides trigram-indexed search with a client/server split and a file watcher. A trigram index prunes the candidate file set before scanning, so a query reads a small fraction of the repo instead of all of it.

Verified on this machine (Windows, 2026-09-10):

| Measurement | Result |
|---|---|
| `tgrep index .` | 0.166s — 1960 files, 201990 trigrams, peak 105.4 MiB |
| Query through `tgrep serve .` | 0.022s |
| Watcher | live — a created file is found instantly, a deleted file disappears |

Upstream reports benchmarks up to 52x faster than ripgrep on large repositories, and Copilot CLI integrates tgrep upstream, so the tool has an external maintainer and consumers beyond this repo.

Supply-chain caveat: the upstream `checksums.txt` for v1.0.5 lists only the darwin and linux assets, omitting both `windows-msvc` builds. The Windows binary was therefore verified against GitHub's recorded per-asset digest `5b6ba08ffddb5bc1b436c5c83b4f0c9e66c70a006b3853ed57daf51e7a75986c`, not against `checksums.txt`.

The competing structural tooling (`codegraph`, `code-review-graph`) answers call-graph, impact-radius, and symbol-graph questions; it does not answer "where does this string appear".

## Decision

We will use tgrep as the only textual code-search path for AI agents in this repository, and document it in the `tgrep-exploration` skill (`.pi/skills/tgrep-exploration/SKILL.md`).

- **Install**: machine-level, pinned to an exact release (`v1.0.5`), binary at `~/.cargo/bin/tgrep.exe` on PATH. Not a workspace package, not in any lockfile.
- **Index**: per repository, in `./.tgrep/`, gitignored as derived local state.
- **Serve**: per session (`tgrep serve .`), so the watcher keeps the index fresh for the duration of the session.
- **Scope**: textual search only. `codegraph` / `code-review-graph` remain the structural-query tools; the built-in Read tool opens specific files.
- **Fallback**: if the binary is unavailable, agents fall back to ripgrep/grep and state the fallback in the answer.
- **Freshness**: when results must reflect just-written edits and no server is running, agents use `tgrep --no-index` or re-run `tgrep index .`.

## Consequences

- **Positive**: repeat searches answer in milliseconds instead of re-scanning the tree; the watcher keeps the index fresh during a working session; agent guidance is centralized in one skill instead of repeated per prompt; the tool is maintained upstream (Rust, MIT, Copilot CLI consumer).
- **Negative**: updates are manual and outside any package manager, so no lockfile or CI check can pin or verify them; the native binary lives outside the workspace package tree; `.tgrep/` is derived state that must be rebuilt per clone; the on-disk index goes stale without a running server; the upstream `checksums.txt` gap for Windows assets forces GitHub-digest verification on every update; the default index skips hidden directories (`.pi/`, `.github/`) and the per-session server rejects `--hidden`, so dot-directory searches always full-scan.
- **Trade-off**: we pay one index build and one background process per session in exchange for O(index) queries instead of O(repo bytes) scans.

## Alternatives Considered

- **Built-in Grep / ripgrep only**: Rejected — linear O(total bytes) per query, nothing reused between queries, and it is the status quo this decision replaces.
- **Build tgrep from source with cargo**: Rejected as the default — slower to set up and reproduce on every machine, while the pre-built release binary is checksum-verifiable; kept as a future option if the release-asset gap worsens.
- **Replace `codegraph` / `code-review-graph` too**: Rejected — they answer structural queries (call graph, impact radius, symbol graph) that text search cannot.
- **Install via winget / scoop**: Rejected — tgrep is not packaged there, and adding a third-party channel would introduce an unverifiable supply chain for a binary we already verify by digest.
