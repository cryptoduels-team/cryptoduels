# Agent setup

This is a deepsec scanning workspace. Each registered project has its
own setup prompt at `data/<id>/SETUP.md` — open the relevant one when
asked to set a project up.

## Common tasks

- **Set up a project for scanning**: read `data/<id>/SETUP.md` and
  follow it (read `node_modules/deepsec/SKILL.md`, then fill
  `data/<id>/INFO.md` from the target codebase).
- **Add a new project**: run `deepsec init-project <root>` — it
  scaffolds `data/<id>/` and prints/writes the setup prompt for the
  new project.
- **Write a custom matcher** (only after a real true-positive shows you
  a pattern worth keeping): read
  `node_modules/deepsec/dist/docs/writing-matchers.md`.

## Reference

The deepsec skill is at `node_modules/deepsec/SKILL.md` (after
`pnpm install`). The full docs ship at
`node_modules/deepsec/dist/docs/`.

## Known issue (Windows)

If `deepsec --help` dies with `Cannot find package
'...@anthropic-ai/claude-agent-sdk/index.js'`, a pnpm virtual-store link
was left as an empty directory (Windows symlink race, pnpm 9). Recovery:

    rm -rf node_modules && pnpm install

Verify with `./node_modules/.bin/deepsec --version`.

## Open: GHSA-6qxp-vccf-f47h in `@modelcontextprotocol/sdk`

Dependabot #126 (HIGH): the MCP TypeScript SDK's OAuth client can send
credentials to an authorization server chosen by the MCP server. Fixed in
1.31.0.

**It cannot be closed with an override here.** The SDK arrives as a *peer*
dependency (`deepsec > @anthropic-ai/claude-agent-sdk@0.3.150 >
@modelcontextprotocol/sdk`), and 1.31.0 requires `zod@^4` while this workspace
resolves `zod@3.24.4`. Both an override in `pnpm.overrides` and one in
`pnpm-workspace.yaml` were tried: pnpm keeps 1.29.0 and reports
`✕ unmet peer zod@^4.0.0: found 3.24.4`.

Bumping zod here is a **major** change to a tool that currently works
(`pnpm exec deepsec --version` → 2.0.10), and the scanner cannot be validated
end to end from CI.

**Exposure: local only.** This workspace is not deployed and no workflow runs
it; the SDK is exercised when a human runs `deepsec` on this machine.

**Exit path**, either: bump `zod` to 4 here and verify the scanner still runs,
or wait for `deepsec` / `@anthropic-ai/claude-agent-sdk` to move off zod 3.
