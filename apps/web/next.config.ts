import type { NextConfig } from 'next';
import withBundleAnalyzer from '@next/bundle-analyzer';
import { withSentryConfig } from '@sentry/nextjs';
import withSerwist from '@serwist/next';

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
    ],
  },
  webpack: (config) => {
    // Required for WalletConnect / web3 libraries
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      net: false,
      tls: false,
    };
    return config;
  },
};

const withSerwistConfig = withSerwist({
  swSrc: 'src/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV === 'development',
});

const withAnalyzer = withBundleAnalyzer({ enabled: process.env.ANALYZE === 'true' });

const configWithAnalyzer = process.env.ANALYZE === 'true' ? withAnalyzer(nextConfig) : nextConfig;

export default withSentryConfig(withSerwistConfig(configWithAnalyzer), {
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
