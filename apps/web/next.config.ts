import type { NextConfig } from 'next';
import withBundleAnalyzer from '@next/bundle-analyzer';
import { withSentryConfig } from '@sentry/nextjs';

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

const withAnalyzer = withBundleAnalyzer({ enabled: process.env.ANALYZE === 'true' });

const configWithAnalyzer = process.env.ANALYZE === 'true'
  ? withAnalyzer(nextConfig)
  : nextConfig;

export default withSentryConfig(configWithAnalyzer, {
  // Suppress source map upload until DSN is configured in CI
  silent: true,
  sourcemaps: {
    disable: true,
  },
});
