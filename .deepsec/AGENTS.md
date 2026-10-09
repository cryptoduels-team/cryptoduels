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

## Closed: GHSA-6qxp-vccf-f47h in `@modelcontextprotocol/sdk`

Dependabot #126 (HIGH): the MCP TypeScript SDK's OAuth client could send
credentials to an authorization server chosen by the MCP server. Fixed in 1.31.0.

**An override cannot move it here.** The SDK arrives as a *peer* of
`@anthropic-ai/claude-agent-sdk`, and pnpm satisfies a peer from what the
consuming workspace **declares** — not from `pnpm.overrides` (tried) nor from
`pnpm-workspace.yaml` (tried). Both left it at 1.29.0.

What worked — declare the peer directly, at a version that can run here:

```bash
pnpm add -w zod@^4 @modelcontextprotocol/sdk@1.31.0
```

`zod@^4` because 1.31.0 requires it. Result: **1.31.0** with zod 4.6.5, pinned exactly rather than with a caret: the repo supply-chain gate refuses a dependency published less than 7 days ago, and 1.32.1 was published 2026-10-05. 1.31.0 is the minimum patched version, so it is also the correct one.

**Verified with the scanner itself, not `--version`:**

```bash
pnpm exec deepsec scan     # 501 files, 968 candidate matches, 11.1s
```

`scan` runs the regex matchers and needs no AI token, so it is the command that
proves the tool still runs after the bump.
