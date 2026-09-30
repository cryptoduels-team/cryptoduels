# Task Tracking — Verify Reports Resolution

## Tasks (50 rule fixes)

- [ ] #1 message-protocol-design: envelope-fields & correlation-id-requests → correlationId
- [ ] #2 ws-protocol: ws@^8.22.0 → >=8.21.3
- [ ] #3 on-chain-event-listener & duel-state-recovery: safe-block-tag decision note
- [ ] #4 redis-patterns: multi-exec-atomicity Lua note
- [ ] #5 concurrency-patterns: p-limit-reject-on-clear note
- [ ] #6 dependency-injection-node: narrow scope to ws/**
- [ ] #7 uups-proxy-patterns: oz-v5-imports fix
- [ ] #8 uups-proxy-patterns: initializer-modifier note
- [ ] #9 uups-proxy-patterns: proxy-deploy & proxiableUUID notes
- [ ] #10 solidity-ronin: evm-version-pinned fix
- [ ] #11 solidity-ronin: nonce-mgmt applicability note
- [ ] #12 subgraph-indexing: graphql-first-limit pre-impl note
- [ ] #13 subgraph-indexing: not-for-live-state — resolved, no change
- [ ] #14 monitoring-observability: config-health-endpoint fix
- [ ] #15 railway-general-knowledge: 6 rules, target updates
- [ ] #16 deployment-strategies: drain & proxiable notes
- [ ] #17 deploy-to-vercel: fix paths
- [ ] #18 turborepo-monorepo: version-turbo
- [ ] #19 github-actions-templates: pnpm-action & version
- [ ] #20 github-pr: branch-naming fix
- [ ] #21 next-best-practices & web-design-guidelines: version-next
- [ ] #22 next-best-practices: anti-pattern/a-tag-internal exclude tests
- [ ] #23 next-cache-components: ghsa-cache-confusion-pattern
- [ ] #24 nextjs-rate-limiting-protection: anti-pattern/in-memory-prod note
- [ ] #25 nextjs16-skills: anti-pattern/dynamic-ssr-false-server note
- [ ] #26 nextjs16-skills etc: next.config targets
- [ ] #27 blockchain-game-security & self-security-audit: fix targets
- [ ] #28 slither-analysis: high-findings-block, sarif-export notes
- [ ] #29 vulnerability-scanner: config/trust-policy note
- [ ] #30 e2e-testing-patterns & playwright-best-practices: trace notes
- [ ] #31 playwright-best-practices: config/auth-directory-gitignore fix
- [ ] #32 solidity-testing: mock-vrf & hardhat-network-helpers fixes
- [ ] #33 contract-invariant-testing & foundry-fuzz-testing: foundry version fixes
- [ ] #34 test-driven-development: version/fast-check & version/stryker
- [ ] #35 testing-patterns & clean-code: test-file threshold alignment
- [ ] #36 bdd-gherkin: config/parallel
- [ ] #37 react-component-testing, qa-visual, expect-cli: pre-impl notes
- [ ] #38 clean-architecture: domain-no-framework scope
- [ ] #39 code-review: d1-base64-obfuscation note
- [ ] #40 logging-best-practices: heartbeat-no-log scope fix
- [ ] #41 typescript-advanced-types: abi-const note
- [ ] #42 typescript-expert: const-derived-types regex
- [ ] #43 state-machine-patterns: exhaustive-switch helper
- [ ] #44 zod-4: validate-hot-path, pre-impl notes
- [ ] #45 game-result-verification: mismatch-alert note
- [ ] #46 websocket-client-react: last-seq-tracking scope
- [ ] #47 vitest-worker-testing: biome-no-unused note
- [ ] #48 framer-motion-game-animations: anti-pattern/game-in-animate-presence INVESTIGATE
- [ ] #49 verification-before-completion: stryker-mutation-score note
- [ ] #50 seo: no-opacity-zero-seo-content & no-web3-providers-on-landing — resolved, no change
- [ ] #51 redesign-skill: shadcn-customized target fix

## Verification
- [ ] `pnpm run validate:skills` passes
- [ ] `node scripts/skills/sync.mjs --check` passes