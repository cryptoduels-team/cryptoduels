#!/usr/bin/env bash
# Shared PATH bootstrap for CryptoDuels git hooks.
#
# Git hooks inherit the caller's PATH. Sessions started before the Y:\
# partition migration may still carry dead Y:\DEV\... entries, making node
# (and therefore the hook chain) unresolvable. Rebuild PATH from the Windows
# registry when core tools are missing; no-op in healthy terminals.
#
# This file is meant to be sourced (`.`) from pre-commit/pre-push, not run
# directly.

if ! command -v node >/dev/null 2>&1; then
  MACHINE_PATH="$(powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','Machine')" 2>/dev/null | tr -d '\r')"
  USER_PATH="$(powershell.exe -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','User')" 2>/dev/null | tr -d '\r')"
  export PATH="$(cygpath -u -p "$MACHINE_PATH;$USER_PATH" 2>/dev/null):$PATH"
  hash -r 2>/dev/null || true
fi