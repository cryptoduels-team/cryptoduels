# Task Tracking — Verify Reports Resolution

## Tasks (50 rule fixes)

- [x] #1 message-protocol-design: envelope-fields & correlation-id-requests → correlationId
- [x] #2 ws-protocol: ws@^8.22.0 → >=8.21.3
- [x] #3 on-chain-event-listener & duel-state-recovery: safe-block-tag decision note
- [x] #4 redis-patterns: multi-exec-atomicity Lua note
- [x] #5 concurrency-patterns: p-limit-reject-on-clear note
- [x] #6 dependency-injection-node: narrow scope to ws/**
- [x] #7 uups-proxy-patterns: oz-v5-imports fix
- [x] #8 uups-proxy-patterns: initializer-modifier note
- [x] #9 uups-proxy-patterns: proxy-deploy & proxiableUUID notes
- [x] #10 solidity-ronin: evm-version-pinned fix
- [x] #11 solidity-ronin: nonce-mgmt applicability note
- [x] #12 subgraph-indexing: graphql-first-limit pre-impl note
- [x] #13 subgraph-indexing: not-for-live-state — resolved, no change
- [x] #14 monitoring-observability: config-health-endpoint fix
- [x] #15 railway-general-knowledge: 6 rules, target updates
- [x] #16 deployment-strategies: drain & proxiable notes
- [x] #17 deploy-to-vercel: fix paths
- [x] #18 turborepo-monorepo: version-turbo
- [x] #19 github-actions-templates: pnpm-action & version
- [x] #20 github-pr: branch-naming fix
- [x] #21 next-best-practices & web-design-guidelines: version-next
- [x] #22 next-best-practices: anti-pattern/a-tag-internal exclude tests
- [x] #23 next-cache-components: ghsa-cache-confusion-pattern
- [x] #24 nextjs-rate-limiting-protection: anti-pattern/in-memory-prod note
- [x] #25 nextjs16-skills: anti-pattern/dynamic-ssr-false-server note
- [x] #26 nextjs16-skills etc: next.config targets
- [x] #27 blockchain-game-security & self-security-audit: fix targets
- [x] #28 slither-analysis: high-findings-block, sarif-export notes
- [x] #29 vulnerability-scanner: config/trust-policy note
- [x] #30 e2e-testing-patterns & playwright-best-practices: trace notes
- [x] #31 playwright-best-practices: config/auth-directory-gitignore fix
- [x] #32 solidity-testing: mock-vrf & hardhat-network-helpers fixes
- [x] #33 contract-invariant-testing & foundry-fuzz-testing: foundry version fixes
- [x] #34 test-driven-development: version/fast-check & version/stryker
- [x] #35 testing-patterns & clean-code: test-file threshold alignment
- [x] #36 bdd-gherkin: config/parallel
- [x] #37 react-component-testing, qa-visual, expect-cli: pre-impl notes
- [x] #38 clean-architecture: domain-no-framework scope
- [x] #39 code-review: d1-base64-obfuscation note
- [x] #40 logging-best-practices: heartbeat-no-log scope fix
- [x] #41 typescript-advanced-types: abi-const note
- [x] #42 typescript-expert: const-derived-types regex
- [x] #43 state-machine-patterns: exhaustive-switch helper
- [x] #44 zod-4: validate-hot-path, pre-impl notes
- [x] #45 game-result-verification: mismatch-alert note
- [x] #46 websocket-client-react: last-seq-tracking scope
- [x] #47 vitest-worker-testing: biome-no-unused note
- [x] #48 framer-motion-game-animations: anti-pattern/game-in-animate-presence INVESTIGATE
- [x] #49 verification-before-completion: stryker-mutation-score note
- [x] #50 seo: no-opacity-zero-seo-content & no-web3-providers-on-landing — resolved, no change
- [x] #51 redesign-skill: shadcn-customized target fix

## Verification
- [x] `pnpm run validate:skills` passes
- [x] `node scripts/skills/sync.mjs --check` passes