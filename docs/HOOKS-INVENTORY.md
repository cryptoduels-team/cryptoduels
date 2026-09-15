# Hooks Inventory

> Single source of truth for every enforcement hook in this repo.
> Last verified: 2026-09-12 (layer 2b verified: the harness does ship a guard, and its
> default configuration confirmed every `git push`).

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
| 2b | Harness guardrails | `gentle-pi` extension `gentle-ai.ts` (global, package-owned) | Pi agent sessions in every project | `tool_call` hook (hard deny-list + 5 guarded commands) |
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

`~/.pi/agent/extensions/permission-guard.ts`, configured by
`~/.pi/agent/permissions.json` (`allow` / `ask` / `deny`, prefix match applied to
each command segment, so `cd x && git commit` is inspected in parts). Editing the
JSON is picked up by the next tool call; no restart needed.

| Source | Rule | Action |
|--------|------|--------|
| built-in | `rm -rf`, `rm -fr`, `dd if=`, `mkfs`, `format `, `chmod 777`, `chmod 0777`, `sudo` | ask (block in headless) |
| config `allow` | `git commit` | silent |
| config `ask` | `git rebase`, `git commit --amend`, `git worktree remove`, `pnpm publish`, `npm publish`, `pi remove`, `docker `, `sed -i`, `sudo` | ask (block in headless) |
| config `deny` | `git push --force`/`-f`/`--delete`/`-d`/`origin :`, `git branch -D`, `git reset --hard`, `git clean -f`/`--force`, `git stash drop`/`clear`, `git checkout -f`/`.`/`-- .`, `git tag -d`, `git update-ref -d`, `git reflog expire`, `git gc --prune`, `git filter-branch`, `git worktree remove --force`, `gh repo delete`, `gh release delete`, `rm -r`/`-R`/`-fr`/`-fR`/`--recursive`, `dd if=`, `mkfs`, `format `, `chmod -R 777`, `chown -R` | block, no prompt, **no session override** |
| built-in | `read`: `.key`/`.pem`, `.env*`, `.ssh`, `secrets/`, `.aws/credentials`, `gh hosts.yml`, `.credentials`, `Library/Keychains`, `credentials.json` | deny |

- **Corrected claim.** An earlier revision stated that gentle-pi ships no permission
  guard, "verified: zero matches for force-push, `reset --hard`, `clean -fd`,
  `npm publish`, `chmod -R`, `chown -R`". That verification was wrong: every one of
  those patterns lives in the package's own extension (the installed
  `gentle-pi/extensions/gentle-ai.ts`), not in `~/.pi/agent/extensions/` where the
  search ran. See layer 2b. Both layers intercept `bash`: the `deny` list here is the
  non-interactive half, and layer 2b's hard denies (force-push, `reset --hard`,
  `clean -fd`) are the half no config can override.
- **Session memory.** The dialog offers *Allow once* / *Always allow for this
  session* / *Deny*; the remembered prefix suppresses repeat questions for the rest
  of the process.
- **Headless.** An `ask` match blocks, because no human can answer; `allow` and
  unmatched commands still run. `git commit` used to sit in the built-in list,
  which blocked headless commits; it is now an explicit `allow` entry.
- **Malformed config.** Ignored with a warning while the built-in protections stay
  active; the extra `ask` entries from the file are lost until it is fixed.
- **Not intercepted.** A bash command that merely *references* a secret path
  (`cat .env`) does not match the read deny-list. That parity limitation is
  inherited from OpenCode and is unchanged.

### Layer 2b — harness guardrails (`gentle-pi`)

The `gentle-ai.ts` extension inside the installed `gentle-pi` package (global, every
project) inspects every `bash` tool call on its own.

| Block | Detail |
|-------|--------|
| Hard deny (no config can override) | `rm -rf` on `/`, `~`, `$HOME`, `.`, `..`; `git reset --hard`; `git clean -fd`; `git push --force`/`-f`/`--force-with-lease` (tolerating git global flags); `chmod -R 777`; `chown -R` |
| Guarded commands (the only 5 keys it knows) | `gitPush`, `gitRebase`, `gitBranchDeleteForce`, `npmPublish`, `piRemove` |
| Config | `~/.pi/gentle-ai/runtime-guardrails.json` (global) plus `<repo>/.pi/gentle-ai/runtime-guardrails.json` (project, merged on top). A parse error anywhere fails safe to "confirm every guarded command". `GENTLE_PI_AUTONOMOUS_MODE=1` forces autonomous mode with the built-in actions |

- **The default is the trap.** With no config file, `autonomousMode` is `false`, and in
  that mode *every* guarded match is `confirm` — a plain `git push` included. That was
  the recurring "why does it ask for a push?" friction, and the false "no delegation"
  claim this section replaces is why it went untraced.
- **Our setting** (`~/.pi/gentle-ai/runtime-guardrails.json`, machine-local):
  `autonomousMode: true` with the five keys written out explicitly — `gitPush: allow`,
  `gitRebase: confirm`, `gitBranchDeleteForce: confirm`, `npmPublish: block`,
  `piRemove: confirm` — so a package update cannot silently change the policy.
- **Gap.** `git push --delete` and `git push -d` match `gitPush`, so `allow` would pass
  them through this layer; layer 2's `deny` is what stops them. Neither layer matches a
  git global flag (`git -C repo push --delete`), the same prefix limitation layer 2
  documents.
- **Gotcha: the hard denies are substring matches on the whole command.** Writing the
  pattern is enough to trip them — a heredoc, a commit message or an `echo` that quotes
  `chown -R` is blocked even though nothing runs it. Author such text with the file
  tool and pass it with `--file`, and keep the literal out of the shell command.

### Layer 3 — git hooks

Installed by `scripts/hooks/install-hooks.mjs` (postinstall → `simple-git-hooks`).
Verify with `pnpm test:hooks`.

| Hook | Chain |
|------|-------|
| pre-commit | PATH bootstrap → skip/only/todo policy → storage-drift gate → Solhint + Aderyn (staged `.sol`) → GGA review (provider: `pi`) → TruffleHog (staged, verified only) |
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
| destructive-command-guard | **Covered** by layer 2 `deny` (force-push, `reset --hard`, `clean -f`, `rm -r`, `stash drop`) plus layer 2b's hard denies (`rm -rf` on `/`/`~`/`.`/`..`, `reset --hard`, `clean -fd`, force-push, `chmod -R 777`) |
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

`~/.pi/agent/permissions.json` is layer 2 today.

The repo's retired `opencode.json` held repo-scoped permission rules; nothing in
this repository reads them now. Two machine-local tables are live: this JSON and
`~/.pi/gentle-ai/runtime-guardrails.json` (layer 2b).

## Known gaps

- **GGA review provider**: solved by adding a `pi` backend to GGA upstream (see
  below) and running the installed build with `PROVIDER="pi:nan/qwen3.6"`. The
  GGA step is therefore active again, and it no longer depends on a CLI that is
  absent from this toolchain. If a machine lacks the patched GGA build, the step
  skips with a warning naming the missing provider CLI instead of blocking every
  commit (`.gga` → `PROVIDER`).
- `commit-msg` receives the message file without arguments (the simple-git-hooks
  wrapper appends the command verbatim), so the script falls back to
  `git rev-parse --git-path COMMIT_EDITMSG` when `$1` is empty.
- Layer 2 does not intercept bash commands that merely *reference* a secret path
  (`cat .env`); only matching ask-prefixes and `read` are covered.
- Layer 3 pre-push treats missing Semgrep/TruffleHog as a warning, not a block
  (fail-open by decision: a developer without the tools is not locked out).
- Layer 1 guards `bash`/`write`/`edit` only; `read` is layer 2's job.

## GGA — Pi provider (contributed, pending upstream)

GGA's provider list (v2.10.1: claude, gemini, codex, opencode, cursor, kilo,
kiro, ollama, lmstudio, github, minimax) had no Pi backend, which forced this
repository to point its pre-commit review at `opencode` — a CLI removed here —
and OpenCode's transcript also tripped GGA's positional STATUS parser (#113).

A `pi` provider was developed and locally installed:

- `pi` uses print mode (`pi -p`) with the prompt on stdin, so GGA receives only
  the assistant answer (no transcript filtering, unlike codex/opencode).
- It always passes `--no-session` (a hook must not create session files) and
  `-ne` (extension discovery off) so the reviewed repository's own Pi extensions
  cannot interfere with a review.
- Optional model: `PROVIDER="pi:nan/qwen3.6"`.

Status: implemented, covered by specs and verified end-to-end (a staged
`console.log` was correctly reported as a violation). Upstream contribution is
**pending**: GGA issue #124 ("add Grok CLI and Pi as review backends") is still
open without the maintainer `status:approved` label that their CONTRIBUTING
requires before a PR is opened. The Grok half of that issue remains unaddressed.

The patch is a local GGA build, not a repository change, so it is kept
re-appliable rather than as a one-off edit — an edit inside a throwaway clone is
lost on the next reimage, which is how the first version disappeared:

- `~/.local/src/gga` holds the clone, on branch `feat/pi-provider`, so the patch
  survives a `git checkout`.
- `~/.local/src/gga-pi-provider.mjs` re-applies it, idempotently: run it against
  the clone, then `./install.sh`, after every GGA upgrade. It fails loudly when
  an upstream refactor moves an anchor, rather than producing a silently
  unpatched build.
- The `.gga` pin also requires the model to be declared in
  `~/.pi/agent/models.json`: an undeclared id is forwarded as a "custom model
  id", which warns on every review and fails with a 401 when the id is not real.

## Operating notes

- Reinstall git hooks: `node scripts/hooks/install-hooks.mjs` (also runs on
  `pnpm install`). It fails loudly if any hook is missing afterwards.
- Run the hook tests: `pnpm test:hooks`.
- Add a project extension rule by editing `.pi/extensions/hooks-guard.ts` and
  covering it in `.pi/extensions/hooks-guard.test.ts`; project extensions load
  once the project is trusted.
