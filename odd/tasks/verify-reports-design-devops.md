# Feature: verify-reports design+devops gap closure

## Goal
Process every DRIFT, VIOLATION and NOT_IMPL finding in
.pi/automations/verify-reports/verify-design.md and verify-devops.md so the
skills' content is truly reflected in the project: fix rule defects in skills
(rules.yaml), implement real project gaps, and record dispositions. Finally,
mark the corresponding checkboxes in all four reports (design, devops, plus
backend and blockchain from the previous PR #1248 run, done last).

## Director decisions (grill 2026-09-20)
1. Familia C implemented in full EXCEPT anything Sentry (project does not use
   Sentry → Sentry-metric NOT_IMPLs become N/A dispositions + rule scoping).
2. Native route transitions (ViewTransition): implement on the landing only,
   with CSS fallback; rest of the app untouched.

## Scope
- Familia A: ~16 mechanical rule fixes across .pi/skills/*/references/rules.yaml
  (railway.json targets ×9, broken regexes, pkg@range formats, wrong targets,
  inverted anti-patterns, stale package names) + opt-in mechanism for
  substrate-opt-in rules (brutalist) documented in verify-skills.
- Familia B (cheap real gaps): skip-link, trust-cue explorer link, --motion-
  CSS tokens, ViewTransition landing, skew protection, PR template,
  secret-scan CI workflow, root .env.example, dependabot github-actions
  ecosystem, packageManager pnpm pin, turbo ^2.10.12 bump.
- Familia C (big, per grill): minimal real load testing (lighthouserc.cjs +
  check-bundle-size.mjs + 2 k6 scenarios), live activity feed (on-chain
  DuelResolved watch via wagmi, existing pattern), analytics trackEvent
  (wrapper over @vercel/analytics, already installed), 2 remaining
  post-deploy scripts (rollback, grep-exclude-ci).
- Reports: check off resolved items in verify-design.md, verify-devops.md;
  at the end also verify-backend.md and verify-blockchain.md.

## Constraints
- TDD RED→GREEN for testable code (live feed, trackEvent). Config/docs:
  inspection-based verification.
- Cap 400 LoC per production file. Anti-deferral: no pre-existing debt left
  in touched files. No new dependencies unless native/platform path fails.
- Never commit to main; work-unit commits on chore/verify-reports-design-devops.

## Tasks
- [x] WP-A1: railway.toml→railway.json in railway-general-knowledge rules (8) +
      deployment-strategies config-drain-seconds (1).
- [x] WP-A2: regex/format/target rule fixes: taste no-emoji \u{1F300}; seo
      opacity-0\b + json-ld target + app-layout-noindex; accessibility
      axe-core-version pkg@range + reduced-motion target; soft-skill/phosphor
      pkg@range; web-design next-resolved-version floor ^16.3.4;
      incident-response severity regex; github-pr convention-commit-format
      (commitlint) + commit-msg hook path scripts/hooks/commit-msg.sh;
      github-actions-templates config-pnpm-action + anti-matrix-node;
      deployment-strategies anti-tvl-cap-zero; turborepo config-turbo-json +
      config-pnpm-workspace format.
- [x] WP-A3: opt_in flag for brutalist rules (6) documented in
      verify-skills/references/type-verification.md; Sentry-dependent
      observability rules scoped N/A (project has no Sentry).
- [x] WP-B1 (web cheap, TDD where testable): skip-link in layout; trust-cue
      explorer link; --motion- tokens in CSS; ViewTransition landing
      (next.config + transitionTypes); skew protection is a Vercel dashboard
      setting, not a repo file (see odd/tasks/turbo-env-contract.md L14).
- [x] WP-B2 (devops cheap): .github/PULL_REQUEST_TEMPLATE.md (test plan +
      rollback plan sections); .github/workflows/secret-scan.yml (gitleaks);
      root .env.example; dependabot github-actions ecosystem; packageManager
      pnpm pin; turbo ^2.10.12.
- [x] WP-B3 (TDD RED→GREEN): live activity feed client component watching
      DuelResolved on-chain (wagmi pattern from useDuelResultVerification).
- [x] WP-B4 (TDD RED→GREEN): analytics trackEvent module wrapping
      @vercel/analytics va.track with typed duel events.
- [x] WP-B5: load testing minimal: apps/web/lighthouserc.cjs,
      bundle-size check script, 2 k6 scenarios (API healthcheck + WS).
- [x] WP-B6: post-deploy scripts missing per deploy-ronin rules (rollback,
      hardhat grep-exclude-ci); validate each rule first.
- [x] WP-C: mark checkboxes + dispositions in verify-design.md and
      verify-devops.md.
- [x] WP-D: verification sweep (type-check, lint/biome, affected tests,
      skills-layer if applicable) then mark backend/blockchain checkboxes
      (previous PR #1248 work).

## Acceptance
- Every DRIFT/VIOLATION/NOT_IMPL in the two reports ends in exactly one
  state: FIXED (implemented) / RULE-FIXED (skill rule corrected) /
  N/A (disposition recorded) / DEFERRED (tech-debt registered — none planned).
- All four reports have their resolved checkboxes marked with date note.
- pnpm type-check, biome lint, and affected test suites pass.

## Evidence
- 27873baa fix(tooling): correct verify-skills rule defects in 14 skills (WP-A1..A3)
- 796f21b8 feat(tooling): close cheap devops gaps and landing on-chain live feed (WP-B1, B2, B4, B5, B6)
- 70d588fb chore(repo): mark verify-reports checkboxes with dispositions (WP-C, WP-D)
- d577bf20 ci(repo): grant pull-requests write for gitleaks PR comment (R0 fix)
- (R2) fix(web,tooling): apply R2 review fixes from toolkit findings
- 70a04d71 fix(tooling): checks-based ws threshold and catch-path test assertion (R3)
- Native review gentle-pi 3.4.0: review/start blocked upstream (schema-incompatible, 2 attempts); toolkit R0-R3 review completed inline.
Verification: turbo type-check 5/5, biome clean, 12/12 web tests (analytics 4 + LiveActivityFeed 8), 14 rules.yaml parse OK, commitlint OK.
