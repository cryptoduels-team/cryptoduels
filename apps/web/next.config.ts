import withBundleAnalyzer from '@next/bundle-analyzer';
import { withSentryConfig } from '@sentry/nextjs';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@cryptoduels/shared'],
  turbopack: {},
  reactCompiler: true,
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
let configWithSerwist: NextConfig = nextConfig;
if (!process.env.VERCEL) {
  // Dynamic import avoided — top-level await not supported in next.config.ts.
  // Instead, conditionally require only when NOT on Vercel.
  const withSerwist = require('@serwist/next').default;
  configWithSerwist = withSerwist({
    swSrc: 'src/sw.ts',
    swDest: 'public/sw.js',
    disable: process.env.NODE_ENV === 'development',
  })(nextConfig);
}

const withAnalyzer = withBundleAnalyzer({ enabled: process.env.ANALYZE === 'true' });

const configWithAnalyzer =
  process.env.ANALYZE === 'true' ? withAnalyzer(configWithSerwist) : configWithSerwist;

export default withSentryConfig(configWithAnalyzer, {
  silent: !process.env.CI,
  tunnelRoute: '/monitoring',
  widenClientFileUpload: true,
  sourcemaps: {
    deleteSourcemapsAfterUpload: true,
  },
  webpack: {
    treeshake: { removeDebugLogging: true },
    automaticVercelMonitors: true,
  },
});
