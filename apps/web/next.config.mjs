import { createRequire } from 'node:module';
import withBundleAnalyzer from '@next/bundle-analyzer';

// Suppress Serwist/Turbopack warning during build — must be set before Next.js loads.
// Previously injected via `node -e` wrapper in package.json build script (C9 fix).
process.env.SERWIST_SUPPRESS_TURBOPACK_WARNING = '1';

const require = createRequire(import.meta.url);

// Build-time inlining for the client's env-context (packages/shared/lib/
// env-context.ts): without NEXT_PUBLIC_* the browser bundle can never see
// APP_VERSION/GIT_SHA (server envs are not inlined), so every structured
// client log carried version=unknown commit=unknown (director report
// 2026-12-01). Vercel exposes VERCEL_GIT_COMMIT_SHA; local builds resolve
// the SHA with git — the same pattern the Serwist revision below uses.
const resolveBuildSha = () => {
  const envSha = (process.env.VERCEL_GIT_COMMIT_SHA ?? '').trim();
  if (envSha.length > 0) return envSha;
  try {
    return require('node:child_process')
      .execSync('git rev-parse HEAD', { encoding: 'utf-8' })
      .trim();
  } catch {
    return '';
  }
};

const nextConfig = {
  turbopack: {},
  reactCompiler: true,
  env: {
    NEXT_PUBLIC_APP_VERSION: process.env.APP_VERSION ?? 'dev',
    NEXT_PUBLIC_GIT_SHA: resolveBuildSha(),
  },
  // transpilePackages for workspace TS packages that ship dist/
  // but Next.js still needs to resolve the source mapping.
  transpilePackages: ['@cryptoduels/shared'],

  experimental: {
    optimizePackageImports: [
      '@phosphor-icons/react',
      'framer-motion',
      '@tanstack/react-query',
      '@tanstack/react-table',
      'wagmi',
      'viem',
    ],
  },
  // The worker's OpenTelemetry packages live in this workspace but the web app
  // never imports them (no instrumentation file). Next's file tracing runs from
  // the monorepo root, so it lists node_modules/@opentelemetry/** anyway, and
  // Vercel then fails packaging the deployment:
  //   ENOENT ... lstat '/vercel/path0/node_modules/@opentelemetry/api/build/src/api/context.js'
  // Excluding them keeps the trace honest: they are not part of this app.
  outputFileTracingExcludes: {
    '*': ['node_modules/@opentelemetry/**', 'node_modules/pino-opentelemetry-transport/**'],
  },

  webpack: (config) => {
    // Required for WalletConnect / Waypoint / web3 libraries
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      net: false,
      tls: false,
    };
    // WalletConnect transitive deps that break in browser bundle
    config.externals.push('pino-pretty', 'lokijs', 'encoding');
    return config;
  },
};
// @serwist/next uses brace-expansion (CJS) which breaks Next.js 16's ESM bundler on Vercel.
// Skip Serwist on Vercel builds — PWA service worker is pre-built and committed to public/sw.js.
// Locally, Serwist compiles the SW from src/sw.ts on each dev/build cycle.
let configWithSerwist = nextConfig;
if (!process.env.VERCEL) {
  try {
    const withSerwist = require('@serwist/next').default;
    // Official @serwist/next offline pattern: precache the fallback page with a
    // build revision (git SHA, so a changed offline page is re-fetched). A stale
    // revision is safe; a git failure must not disable the whole service worker.
    let revision = 'offline-1';
    try {
      const envSha = (process.env.VERCEL_GIT_COMMIT_SHA ?? '').trim();
      const resolvedSha =
        envSha.length > 0
          ? envSha
          : require('node:child_process')
              .execSync('git rev-parse HEAD', { encoding: 'utf-8' })
              .trim();
      if (resolvedSha.length > 0) revision = resolvedSha;
    } catch {
      // keep the static fallback revision
    }
    configWithSerwist = withSerwist({
      swSrc: 'src/sw.ts',
      swDest: 'public/sw.js',
      additionalPrecacheEntries: [{ url: '/~offline', revision }],
      disable: process.env.NODE_ENV === 'development',
    })(nextConfig);
  } catch {
    console.warn(
      '[cryptoduels/next.config] @serwist/next failed to load — continuing without PWA service worker bundling.',
    );
  }
}
const withAnalyzer = withBundleAnalyzer({ enabled: process.env.ANALYZE === 'true' });
const configWithAnalyzer =
  process.env.ANALYZE === 'true' ? withAnalyzer(configWithSerwist) : configWithSerwist;
export default configWithAnalyzer;
