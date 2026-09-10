# Hooks Inventory

> Single source of truth for every enforcement hook in this repo.
> Last verified: 2026-09-10 (OpenCode plugin ported to Pi; git hooks reinstalled).

## What counts as a hook

A **hook** is an automation wired into the execution of a step: it blocks or
warns at runtime without the agent deciding whether to comply (block a push to
`main`, a secret-bearing write, a destructive path, a commit message shape).

A **skill** is knowledge: instructions the agent reads and may follow. Skills
cannot enforce anything, so an enforcement rule must never live only in a skill.
If a hook-shaped automation is ever found inside `.pi/skills/`, it belongs here
instead.

## Active layers

| # | Layer | Location | Runs for | Mechanism |
|---|-------|----------|----------|-----------|
| 1 | Agent tool guard | `.pi/extensions/hooks-guard.ts` | Pi agent sessions in this repo | `tool_call` hook (bash, write, edit) |
| 2 | Agent permission table | `~/.pi/agent/extensions/permission-guard.ts` (global) | Pi agent sessions in every project | `tool_call` hook (bash ask-list, read deny-list) |
| 3 | Git hooks | `scripts/hooks/*.sh` via `simple-git-hooks` | humans **and** agents | git hook protocol |

Layer 3 is the only layer that also covers a human typing `git push` directly,
and the only one with a hard file-size gate.

### Layer 1 — `.pi/extensions/hooks-guard.ts`

| Guard | Applies to | Action | Blocks / warns on |
|-------|-----------|--------|-------------------|
| secrets-guard | `write`, `edit` (content) | block | private keys, AWS/GitHub/provider tokens, PEM blocks, JWTs, credential-bearing connection strings, Slack/Discord webhooks, hardcoded passwords, dynamic `eval`, unsafe `innerHTML` |
| file-guard | `write`, `edit` (path) | block | `*.env` / `.env*`, private keys and keystores, `solcInputs`, `node_modules`, `.next`, `dist`, `contracts/artifacts`, `contracts/cache` |
| git-conventions-guard | `bash` | block | `git push` onto `main`/`master` (any form, chained commands included), `npm`/`yarn` (use pnpm) |
| code-hygiene | `write`, `edit` (content) | warn | `console.log`, `debugger`, `forwardRef`, `TODO` without issue ref, file crossing 400 lines |

Both security guards **fail closed**: if the guard itself throws, the tool call
is blocked rather than allowed.

Markdown is exempt from the content scans (docs legitimately quote key formats).

### Layer 2 — permission table (global extension)

| Rule | Action |
|------|--------|
| `bash`: `rm -rf`, `rm -fr`, `dd if=`, `mkfs`, `format`, `chmod 777`, `sudo`, `git commit` | ask (block in headless) |
| `read`: `.key`/`.pem`, `.env*`, `.ssh`, `secrets/`, `.aws/credentials`, `gh hosts.yml`, `.credentials`, `Library/Keychains`, `credentials.json` | deny |

`git push`/`rebase`/`reset --hard`/force-push/`npm publish` also route through
gentle-pi's own guardrails, so this layer does not duplicate those prompts.

### Layer 3 — git hooks

Installed by `scripts/hooks/install-hooks.mjs` (postinstall → `simple-git-hooks`).
Verify with `pnpm test:hooks`.

| Hook | Chain |
|------|-------|
| pre-commit | PATH bootstrap → skip/only/todo policy → storage-drift gate → Solhint + Aderyn (staged `.sol`) → GGA review (provider-gated) → TruffleHog (staged, verified only) |
| pre-push | PATH bootstrap → **F3-G7 file-size gate (fail-hard, differential >400 LoC)** → Semgrep → TruffleHog |
| commit-msg | PATH bootstrap → commitlint (`.commitlintrc.json`) |
| post-merge | PATH bootstrap → `pnpm install` when lockfile/package.json changed |

## Retired OpenCode plugin — disposition of every hook

The plugin `.opencode/plugins/hooks-bridge/` was removed with OpenCode
(2026-09-09, commit `54c45be7`). Full source is preserved at
`Desktop/opencode-backup-20260909/repo-.opencode/plugins/hooks-bridge/`.
Every hook it registered has an explicit home today:

| Retired hook | Disposition |
|--------------|-------------|
| secrets-guard | **Ported** → layer 1 `detectSecret` (18 content patterns) |
| file-guard | **Ported** → layer 1 `findBlockedWritePath`; anchored relative-path patterns replaced by segment matching so absolute paths cannot bypass it |
| git-conventions-guard | **Split**: push-to-main + npm/yarn → layer 1 `findBlockedCommand`; commit-message format → layer 3 `commit-msg` (commitlint) |
| code-hygiene | **Ported as advisory** → layer 1 `findHygieneWarnings`; the hard 400-line block lives in layer 3 `pre-push` (differential, so pre-existing violators stay silent) |
| destructive-command-guard | **Covered** by layer 2 + gentle-pi guardrails (`rm -rf`, `sudo`, force-push, `reset --hard`, `clean -fd`) |
| solidity-guard | **Dropped** → Aderyn (`aderyn.yml`) + Slither + `contracts/AGENTS.md` own domain patterns; a transport-level regex is the wrong layer for Solidity semantics |
| solidity-compile-check | **Dropped** → `hardhat compile` in CI and the pre-commit Aderyn step |
| format-on-save | **Dropped** → `biome check` (lint script + CI) |
| commit-quality | **Dropped** → layer 3 pre-commit chain + CI |
| output-secrets-scanner | **Dropped** → TruffleHog on files (verified secrets) in pre-commit/pre-push; scanning tool *output* was the noisy layer |
| auto-test-runner | **Dropped (dead)** → discarded its vitest result: latency without a signal |
| evidence-guard | **Dropped (dead)** → wrote `.opencode/evidence.json`, no consumer ever read it |
| dependency-watch | **Dropped (informational only)** → never blocked |
| shared-types-change | **Dropped (informational only)** → never blocked |
| design-tokens | **Dropped (warn-only cosmetic)** → covered by the design skills as knowledge |

The OpenCode permission layer (repo + global `opencode.json`) is layer 2 today.

## Known gaps

- **GGA AI review cannot run today.** `.gga` points at `PROVIDER="opencode:..."`
  and OpenCode was removed on 2026-09-09. GGA supports only claude, gemini, codex,
  opencode, cursor, kilo, kiro, ollama, lmstudio, github and minimax — Pi is not a
  provider — and on this machine every one of those is either absent (claude,
  cursor, kilo, kiro, minimax, opencode), unauthenticated (gemini, codex) or has
  no server running (ollama, lmstudio); the `gh` token lacks the `models` scope.
  The step therefore skips with a warning instead of blocking commits. Decide: point
  `.gga` at an authenticated provider, or retire the step (AI review already runs in
  the gentle-ai review pipeline and the `code-review` skill).
- `commit-msg` receives the message file without arguments (the simple-git-hooks
  wrapper appends the command verbatim), so the script falls back to
  `git rev-parse --git-path COMMIT_EDITMSG` when `$1` is empty.
- Layer 2 does not intercept bash commands that merely *reference* a secret path
  (`cat .env`); only matching ask-prefixes and `read` are covered.
- Layer 3 pre-push treats missing Semgrep/TruffleHog as a warning, not a block
  (fail-open by decision: a developer without the tools is not locked out).
- Layer 1 guards `bash`/`write`/`edit` only; `read` is layer 2's job.

## Operating notes

- Reinstall git hooks: `node scripts/hooks/install-hooks.mjs` (also runs on
  `pnpm install`). It fails loudly if any hook is missing afterwards.
- Run the hook tests: `pnpm test:hooks`.
- Add a project extension rule by editing `.pi/extensions/hooks-guard.ts` and
  covering it in `.pi/extensions/hooks-guard.test.ts`; project extensions load
  once the project is trusted.
