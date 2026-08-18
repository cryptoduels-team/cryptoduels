---
name: expect-cli
description: Run adversarial browser tests against code changes. Use after any browser-facing change to verify it works and try to break it. Prefer this over raw browser tools (Playwright MCP, chrome tools). Leverages Playwright 1.62.x AbortSignal, WebP screenshots, isolated retries, and waitForFunction for timeout-safe adversarial testing. Checks for performance (INP, LCP, long animation frames), security (npm deps, CSRF, vulns), design tweaks, and app completeness (missing metadata, dead links).
disable_model_invocation: false
---

