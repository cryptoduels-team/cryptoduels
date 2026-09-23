# Playwright Auth State

This directory stores ephemeral Playwright `storageState` snapshots used by
E2E tests to reuse authenticated sessions between test runs.

## Files

| File | Description |
|------|-------------|
| `auth-state.json` | Written by the `authedContext` fixture when a test visits `/`. Contains cookies and localStorage origins. Reused by subsequent tests via `storageState` config. |

## Usage

The `authedContext` fixture in `e2e/fixtures/web3.ts` writes this file
automatically. No manual setup is needed.

## Safety

All `*.json` files are gitignored (see `.gitignore`). Never commit auth
state — it contains session cookies and should be treated as credentials.