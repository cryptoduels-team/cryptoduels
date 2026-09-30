import { createRequire } from 'node:module';
import withBundleAnalyzer from '@next/bundle-analyzer';

// Suppress Serwist/Turbopack warning during build — must be set before Next.js loads.
// Previously injected via `node -e` wrapper in package.json build script (C9 fix).
process.env.SERWIST_SUPPRESS_TURBOPACK_WARNING = '1';

const require = createRequire(import.meta.url);

const nextConfig = {
  turbopack: {},
  reactCompiler: true,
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
    configWithSerwist = withSerwist({
      swSrc: 'src/sw.ts',
      swDest: 'public/sw.js',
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
