import { defineRailway, github, preserve, project, service } from "railway/iac";

// Railway Infrastructure as Code (2026 standard; replaces the deprecated
// railway.json). Managed on every deploy: diffed against the live environment.
//
// SECRET HANDLING: this file never contains secret values. Every variable is
// declared so IaC owns its presence (the plan no longer wants to destroy
// undeclared ones), but every secret uses `preserve()` — Railway keeps the
// real value in its encrypted variable store and this file never learns it.
// Non-secret operational flags are literal. Rotate secrets in the Railway
// dashboard/CLI; rotate them NOWHERE else.
export const partial = "worker";

export default defineRailway(() => {
  const worker = service("worker", {
    source: github("cryptoduels-team/cryptoduels"),
    // The worker bundles @cryptoduels/shared (A1 migration), whose exports
    // resolve to ./dist/*. A plain `pnpm --filter worker build` never builds it,
    // so a clean Railway checkout failed with 38 unresolved imports. Turbo honours
    // the task graph (build.dependsOn ^build) and builds shared first.
    //
    // ⚠️ Railway IaC does NOT support multiRegionConfig or sleepApplication
    //    in the defineRailway() shape — those are dashboard/CLI-only.
    //    Reference: https://docs.railway.com/config-as-code/reference
    // Dockerfile, not Railpack: the image must carry the pinned Stockfish binary
    // and Railpack has no build step for it. The provisioning lives in
    // apps/worker/Dockerfile (multistage: build + runtime with the engine under
    // /app/bin). Keeping the builder here means the next deploy applies it — a
    // dashboard-only change would drift from this file.
    // Watch patterns must cover everything the image consumes, not just the
    // workspace packages. apps/worker/Dockerfile does `COPY . .` and then runs
    // scripts/verify-stockfish.mjs, so a change in scripts/ used to be uploaded
    // and skipped ("no changes detected in watch paths") while changing the
    // image the next build would produce — the fix was invisible to the build.
    build: {
      builder: 'DOCKERFILE',
      dockerfilePath: 'apps/worker/Dockerfile',
      watchPatterns: [
        'apps/worker/**',
        'packages/shared/**',
        'scripts/**',
        'apps/worker/Dockerfile',
        'package.json',
        'pnpm-lock.yaml',
        'turbo.json',
      ],
    },
    // Railway runs THIS command, not the image's CMD: it overrides the
    // Dockerfile entrypoint on every deploy. The telemetry preload must be here
    // too, or the worker boots clean and ships nothing (2026-11-11).
    start: 'node --import ./apps/worker/dist/otel-bootstrap.js apps/worker/dist/index.js',
    healthcheck: "/healthz",
    healthcheckTimeout: 60,
    // Graceful shutdown: drain WS connections + nonce flush before restart.
    // Mirrors config.drainingSeconds default of 30s in apps/worker/src/bootstrap.ts.
    // Hard-exit watchdog at drainingSeconds - 2s (28s) ensures progress.
    deploy: {
      drainingSeconds: 30,
      restartPolicyType: "ALWAYS",
    },
    variables: {
      // Non-secret operational flags (literal).
      TRUST_PROXY: "true",
      TRUSTED_PROXY_CIDRS: "10.0.0.0/8,127.0.0.1/32,::1/128",

      // Secrets and environment-specific values — values live only in
      // Railway's encrypted store; `preserve()` keeps them out of git.
      ALLOWED_ORIGINS: preserve(),
      BOT_ADDRESS: preserve(),
      BOT_CONSENT_ENABLED: preserve(),
      BOT_ENABLED: preserve(),
      BOT_MATCH_DELAY_MS: preserve(),
      BOT_PRIVATE_KEY: preserve(),
      CHAIN_ID: preserve(),
      // Engine detection stays off until the thresholds are calibrated; the
      // path is the binary the image provisions at build time under /app/bin.
      ENGINE_DETECTION_ENABLED: 'false',
      STOCKFISH_PATH: '/app/bin/stockfish',
      NODE_ENV: preserve(),
      OPERATOR_PRIVATE_KEY: preserve(),
      // OTLP log shipping to Axiom — see docs/runbooks/log-shipping-axiom.md.
      // The endpoint is non-secret and stable. The headers carry the ingest
      // token (`authorization=Bearer …,x-axiom-dataset=cryptoduels-worker`), so
      // their value lives only in Railway's encrypted store. The resource
      // attributes are preserved rather than inlined because the value
      // references Railway's own `${RAILWAY_GIT_COMMIT_SHA}` template.
      OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://eu-central-1.aws.edge.axiom.co/v1/logs',
      OTEL_EXPORTER_OTLP_LOGS_HEADERS: preserve(),
      OTEL_RESOURCE_ATTRIBUTES: preserve(),
      RAILWAY_ENVIRONMENT: preserve(),
      RAILWAY_ENVIRONMENT_ID: preserve(),
      RAILWAY_ENVIRONMENT_NAME: preserve(),
      RAILWAY_PRIVATE_DOMAIN: preserve(),
      RAILWAY_PROJECT_ID: preserve(),
      RAILWAY_PROJECT_NAME: preserve(),
      RAILWAY_PUBLIC_DOMAIN: preserve(),
      RAILWAY_SERVICE_ID: preserve(),
      RAILWAY_SERVICE_NAME: preserve(),
      RAILWAY_SERVICE_WORKER_URL: preserve(),
      RAILWAY_STATIC_URL: preserve(),
      REDIS_URL: preserve(),
      RONIN_MAX_BLOCK_RANGE_POST_L2: preserve(),
      RONIN_RPC_URL: preserve(),
      SIWE_DOMAIN: preserve(),
      SIWE_DOMAINS: preserve(),
      TESTNET_VRF_ADDRESS: preserve(),
      USDC_ADDRESS: preserve(),
      VAULT_ADDRESS: preserve(),
      VAULT_DEPLOY_BLOCK: preserve(),
      VRF_ADDRESS: preserve(),
      VRF_AUTO_FULFILL: preserve(),
      VRF_AUTO_FULFILL_QA: preserve(),
    },
  });

  return project("CryptoDuels", {
    resources: [worker],
  });
});
