# CI exit-code channel — a failing command must fail the step

> **Clase: X (registro)**
>
> **ESTADO (2026-10-12): defecto histórico, entorno migrado.** El runner Windows
> descrito abajo (`CHRISTIAN-W11`, PowerShell 5.1, shim `pnpm.cmd`) ya no existe:
> desde 2026-09-28 todo CI corre en GitHub-hosted `ubuntu-latest`, donde el shell
> por defecto de `run` es bash con `-e` y el canal de exit codes es correcto
> (política y migración: `ci-runners.md`). El canary de este documento
> (`contracts-tests.yml`, salida 7) **sigue activo y es permanente** — verificado
> 2026-10-12. El análisis y las secciones "The fix" / "Known remaining surface"
> describen el runner Windows retirado; se conservan como registro del defecto y
> de su lección general (medir el valor que lee cualquier guard de exit code).

**Verified 2026-09-27.** This runbook records a defect that made every `pnpm`
gate in this repository report success on failure, the measurement that
identified it, the hypothesis it refuted, and how to re-verify in one command.

## The property that must hold

A CI gate is evidence only if a failing command makes its step fail. The runner
decides that from the process exit code of the shell it invoked. Anything that
returns 0 on failure turns every gate behind it into decoration, and the failure
is silent: the log shows the error, the check is green.

This property belongs to the **runner**, not to the workflow. A workflow can be
correct and still report success, which is what happened here.

## What was measured

On this self-hosted Windows runner (machine `CHRISTIAN-W11`, runner 2.337.0),
running a command that exits 7:

| Invocation | Propagates? |
| --- | --- |
| Git Bash → `pnpm` | **yes**, exit 1 |
| `cmd /c pnpm …` (that is, `pnpm.cmd`) | **no**, exit 0 |
| PowerShell → `pnpm` (resolves to `pnpm.cmd`) | **no**, `$LASTEXITCODE` = 0 |
| PowerShell → `pnpm` with `PNPM_SHIM_BYPASS=1` | exit 1, **but the command never runs** |

Three facts compose the defect:

1. **The implicit shell is Windows PowerShell 5.1.** `pwsh` is not installed on
   this runner, and `ScriptHandler.cs` falls back to `powershell` when it is
   absent. The job log confirms the invocation:
   `shell: C:\Windows\System32\WindowsPowerShell\v1.0\powershell.EXE -command ". '{0}'"`.
   Every step that does not name a `shell:` runs through it.
2. **pnpm 12's Windows shim returns 0 on failure.**
   `C:\Users\chris\AppData\Local\pnpm\bin\pnpm.cmd` delegates to
   `.pnpm-shim-v1.exe` and ends with a bare `@EXIT /B`. The executable exits 0
   even when pnpm exits non-zero. That is the defect; the shell only delivers it.
3. **`PNPM_SHIM_BYPASS=1` is not a workaround.** It skips the shim, but the
   fallback path baked into `pnpm.cmd` is stale (it names a global-install hash
   directory that no longer exists), so the command fails to start and returns 1
   for the wrong reason.

### Why no in-script guard can repair this

The runner's own template (`ScriptHandlerHelpers.FixUpScriptContents`, v2.337.0)
already appends:

```powershell
if ((Test-Path -LiteralPath variable:\LASTEXITCODE)) { exit $LASTEXITCODE }
```

It is useless here, because it reads the `0` the shim left behind. Adding
`if ($LASTEXITCODE -ne 0) { throw }` to a step has the same defect. **The fix has
to change how the name `pnpm` is resolved, not what the script does with the
result.** The general lesson: before trusting an exit-code guard, measure the
value it reads.

### Evidence that it happened

Job `108606594212` (run `36314524152`), **every step `success`, job `success`**:

- `Run contract tests` (`run: pnpm test`) logged `404 passing`, `4 failing`,
  `Test run failed`, `[ELIFECYCLE] Test failed.` — step **success**.
- `Type-check contracts` (`pnpm --filter contracts exec tsc --noEmit`) logged 26
  TypeScript errors and `Error: ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL` — step
  **success**.

`##[error]` in a step log is not an annotation and cannot fail a step: the syntax
GitHub consumes is `::error::`, and `##[error]` is text.

## The fix

`defaults: run: { shell: bash }` at workflow level in every workflow that invokes
`pnpm`. Git Bash is what `shell: bash` resolves to here — measured in a real step
log: `C:\Program Files\Git\usr\bin\bash.EXE --noprofile --norc -e -o pipefail`.
Git Bash resolves pnpm's **POSIX launcher** (`.../pnpm/bin/pnpm`, `#!/bin/sh`)
instead of the broken `.cmd` shim, and `-e` stops at the first failure.

A step-level `shell:` still overrides the default, which is why the `Verify pnpm`
steps keep `shell: powershell`: they are PowerShell programs. `slither.yml`'s
`Install dependencies` moved from `shell: powershell` to `shell: bash` for the
same reason — a failed install must fail that step.

Rejected: `PNPM_SHIM_BYPASS`, editing `pnpm.cmd`, and in-script guards. The first
two do not work; the third cannot.

## The canary

`contracts-tests.yml` carries a permanent negative control: it runs a command
that must exit 7 (`node -e`, then the same through `pnpm exec`) and fails the job
when the code does not survive. It runs after `Install dependencies` so a missing
`node_modules` cannot make it pass for the wrong reason, and it asserts the exact
code so `0` or `1` cannot slip through.

The property is per-runner, so this one canary covers every workflow that now
resolves `pnpm` the same way. Replacing the runner or upgrading pnpm past this
shim is exactly the event it watches for.

## Re-verify in one command

From the repository root in Git Bash:

```bash
node -e "process.exit(7)" || echo "node=$?"           # expect node=7
pnpm exec node -e "process.exit(7)" || echo "pnpm=$?" # expect pnpm=7
```

To reproduce the runner's original behaviour, run the same thing from Windows
PowerShell and read `$LASTEXITCODE`: it returns 0 while pnpm exits 1.

## Known remaining surface

- **Child processes that spawn `pnpm` through `cmd.exe`.** `scripts/dry-diff.mjs`
  and the e2e-integration harness spawn `pnpm` with `shell: true`, so a failure
  there is swallowed the same way. None of them is a CI gate — they are developer
  tooling read by a human — so they are recorded here rather than changed blind.
- **Gates that cannot run on this runner.** `aderyn.yml` skips the analysis on
  Windows (no Windows binary, upstream `Fatal compiler bug!` on Linux ingestion)
  and `subgraph.yml`'s `graph test` has no Windows matchstick binary. Both checks
  report green while nothing ran. Recorded in `docs/security/code-freeze.md`,
  which no longer describes them as effective automation.
- **Three step comments claim `shell: bash` resolves to the WSL shim**
  (`aderyn.yml:52`, `slither.yml:109`, `bdd-mutation.yml:74`) and therefore forbid
  bash. The measurement above contradicts that claim for `shell: bash` in a real
  step. It is not resolved here: those jobs keep `shell: powershell`, which is
  correct for the PowerShell and WSL programs they run. A future session that
  needs bash in one of them should reproduce the claim first.