---
name: tgrep-exploration
description: >
  Trigram-indexed code search with tgrep — the only textual search path for
  agents in this repo (ad-hoc grep/rg/find replaced).
  Trigger: when exploring code, searching for a symbol or text, or indexing the repo.
trigger: "tgrep, code search, buscar codigo, explorar codigo, grep, ripgrep, indexar repo"
scope: root
auto_invoke:
  - "buscar codigo en el repo"
  - "explorar el codigo"
  - "indexar el repo para busqueda"
allowed-tools: Read, Bash
---

> Verificado: 2026-09-15 (tgrep v1.0.8 instalado y medido en este repo)

# tgrep Exploration

## Why tgrep wins

Text search with `grep`/`rg` is a linear scan of every byte, repeated on every query. tgrep builds a **trigram index** once, so a query first resolves which files *can* contain the pattern and scans only those. Add a long-lived **server** plus a **file watcher**, and repeated searches become O(index) instead of O(repo bytes).

Measured in this repo (Windows, 2026-09-15, tgrep v1.0.8):

| Measurement | Result |
|---|---|
| `tgrep index .` | 3.9s — 7353 files, 251975 trigrams, peak 107.2 MiB |
| Server query (with `tgrep serve .` running) | 0.031s |
| Watcher | live — a created file is found instantly, a deleted file disappears |
| Upstream benchmark (microsoft/tgrep) | up to 52x faster than ripgrep on large repos |

Scope is deliberately narrow: tgrep is the **first path** for exploration and the only **textual** search path. Structural questions (call graph, impact radius, symbol graph) go to `codegraph` / `code-review-graph` as the fallback/alternative — see Policy below.

Upstream: https://github.com/microsoft/tgrep

## Mental model

| Layer | Lifetime | Where |
|---|---|---|
| Install | machine-level, pinned to one release | `~/.pi/agent/bin/tgrep.exe` (on PATH, alongside `rg.exe` and `fd.exe`) |
| Index | per repo, rebuilt on demand | `./.tgrep/` (gitignored, derived state) |
| Server | per session — keeps the index fresh via watcher | background process, TCP JSON-RPC |
| Query | milliseconds | client, against the server or the on-disk index |

## Setup per session

```bash
tgrep index .                                  # once per clone (3.9s in this repo)
(tgrep serve . > tgrep-serve.log 2>&1 &)       # once per session — verified on Windows
tgrep status .                                 # PID, port, indexed files
taskkill //PID <PID> //F                       # PID from `status`, when the session ends (Windows)
# on Linux/macOS: kill <PID>
```

- Bare `index`, `serve`, and `status` are subcommands — always pass the root (`.`) explicitly.
- With no server running, queries fall back to the on-disk index (`Server unreachable, falling back to local index`) — that index can be stale, because nothing is watching the tree.
- **Search from the repo root.** tgrep resolves the index relative to the search root: `tgrep -- pat apps/` looks for `apps/.tgrep` (none) and falls back to a slow full scan. Keep the root at `.` and narrow with `-t` / `-g` instead.
- **Hidden directories** (`.pi/`, `.github/`) are outside the default index, like ripgrep. Query them by explicit path — `tgrep -F -- "pattern" .pi/` — which full-scans that subtree (fast on small trees, prints a harmless no-index warning). `--hidden` also forces a full scan; `tgrep index . --hidden` exists, but `serve` rejects `--hidden`, and serving such an index drops its hidden files (flag parity). Prefer the default index + explicit dot-path queries.

## Search patterns

| Goal | Command |
|---|---|
| Regex search (default) | `tgrep -- "pattern" .` |
| Literal string (symbols, paths, punctuation) | `tgrep -F -- "literal" .` |
| Whole word, TypeScript only | `tgrep -w -t ts -- symbolName .` |
| Glob + context lines | `tgrep -g "src/**" -C 2 -e "TODO" -e "FIXME" .` |
| Files only | `tgrep -l -- pattern .` |
| Match count per file | `tgrep -c -- pattern .` |
| List files that would be searched | `tgrep --files -t ts .` |
| Machine-readable | `tgrep --json -- pattern .` or `tgrep --vimgrep -- pattern .` |
| Yes/no only | `tgrep -q -- pattern .` |
| Bypass the index (fresh disk read) | `tgrep --no-index -- pattern .` |

Exit codes: `0` match, `1` no match, `2` error.

## Agent rules of thumb

| Rule | Why |
|---|---|
| Always put `--` before the pattern | A pattern starting with `-` is otherwise parsed as a flag |
| Always pass the search root (`tgrep -- pat .`) | Bare subcommand names collide with patterns; there is no implicit root |
| Prefer `-F` for symbols and strings | Hand-escaping regex metacharacters is the top source of wrong results |
| Narrow with `-t` / `-g` before `-m` | Type and glob filters shrink the file set the index must resolve |
| `-l` first on broad queries | Cheap, and tells you whether the full read is worth it |
| `-C 2` when you need context | Cheaper than opening the file with Read |
| `-q` for yes/no questions | Suppresses output; the exit code is the answer |

## Policy

- **tgrep is the first path for code exploration** and the only textual search path for AI agents in this repo. It replaces ad-hoc `grep`, `rg`, and `find` for code exploration.
- The built-in **Read** tool opens a specific file; it is not a search tool.
- `codegraph` / `code-review-graph` are the **fallback/alternative for structural questions only** (call graph, impact radius, dead code, symbol graph) or when the textual signal is insufficient (dynamic or indirect references). They never substitute text search — a failed text search is a text problem, not a graph problem.
- **Fallback**: if the `tgrep` binary is unavailable, fall back to ripgrep/grep for text and note the fallback in the answer; structural questions still go to the graph.
- **Freshness**: when results must reflect current file contents (e.g. verifying an edit just written) and no server is running, use `tgrep --no-index` or re-run `tgrep index .`.
- **Flag parity**: flags that change the file set (`--exclude`, `--max-filesize`, `--no-ignore`, `--no-require-git`) must match between `index` and `serve`, otherwise the index and the query disagree. Note: `serve` does not support `--hidden` at all — keep the default index and query dot-directories by explicit path.
- `./.tgrep/` is derived local state — gitignored, never committed.

## Anti-patterns

| Anti-pattern | Consequence | Do instead |
|---|---|---|
| `tgrep "pattern"` without `--` | Pattern parsed as a flag or subcommand | `tgrep -- "pattern" .` |
| Escaping regex metacharacters by hand | Wrong or zero matches | `tgrep -F -- "a.b()" .` |
| Omitting the search root | Ambiguous scope, subcommand collisions | Pass `.` explicitly |
| Committing `.tgrep/` | Derived binary state in every diff | Keep it in `.gitignore` |
| Passing a subdirectory as the search root | Bypasses the repo index (looks for `<subdir>/.tgrep`) and full-scans | Root at `.`, narrow with `-t` / `-g` |
| Serving an index built with `--hidden` | Server drops the hidden files (file-set parity) | Default index; query dot-dirs by explicit path |
| Trusting a stale on-disk index after edits | Results miss the newest change | `tgrep --no-index` or re-index |
| Assuming every `rg` flag exists | Unsupported flags are rejected (exit 2) | Check `tgrep --help` |

## Update policy

Pinned release — never auto-update.

```bash
# 1. Download the new windows-msvc release asset from github.com/microsoft/tgrep/releases
# 2. Verify SHA-256 against the GitHub per-asset digest (see caveat below)
# 3. Replace the binary
cp tgrep.exe ~/.pi/agent/bin/tgrep.exe
# 4. Rebuild the index
tgrep index . --force
```

> **Install path**: `~/.pi/agent/bin/` is the agent's tool directory on this workstation (it already holds `rg.exe` and `fd.exe`) and it is on `PATH`. There is no `~/.cargo/` here, so the historical `~/.cargo/bin/tgrep.exe` path does not apply.

> **Caveat (v1.0.8)**: upstream `checksums.txt` omits the two `windows-msvc` assets — only darwin and linux are listed. Verify Windows binaries against GitHub's recorded per-asset digest instead. (Same omission was present in v1.0.5.)
>
> That digest belongs to the **release ZIP**, not to the executable inside it — hashing `tgrep.exe` against it always reports a mismatch. The two v1.0.8 values differ, and both are needed:

| Artifact | SHA-256 |
|---|---|
| `tgrep-v1.0.8-x86_64-pc-windows-msvc.zip` (GitHub per-asset digest) | `e29165914e56bba0296d369d1d4ab4c62074711c90bcafaf8d3567f2811515c0` |
| `tgrep.exe` extracted from that ZIP | `27539de1adcc7d603f29e9702cbb26253d740b68debcec913dd2e6a3e0e2e60f` |

## Content Map

| File | Description | When to read |
|---|---|---|
| `references/rules.yaml` | Machine-checkable rules (`.tgrep/` gitignored, skill registered in AGENTS.md) | Before running `verify-skills` |
