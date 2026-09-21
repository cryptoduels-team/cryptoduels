import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { Agentation } from 'agentation';
import type { Viewport } from 'next';
import { Geist, Geist_Mono, Outfit } from 'next/font/google';
import { headers } from 'next/headers';
import { Toaster } from 'sileo';
import { webEnv } from '@/config/env.server';
import { organizationSchema, websiteSchema } from '@/shared/lib/json-ld';
import { rootMetadata } from '@/shared/lib/site-metadata';
import { MotionFeaturesProvider } from '@/shared/providers/MotionFeaturesProvider';
import { QueryProvider } from '@/shared/providers/QueryProvider';
import { ServiceWorkerProvider } from '@/shared/providers/ServiceWorkerProvider';
import { TrustedTypesProvider } from '@/shared/providers/TrustedTypesProvider';
import { CommandPalette } from '@/shared/ui/CommandPalette';
import { CookieConsent } from '@/shared/ui/CookieConsent';
import { WebVitals } from '@/shared/ui/WebVitals';
import { WalletShell } from '@/wallet/WalletShell';
import { WsShell } from '@/ws/WsShell';
import 'sileo/styles.css';
import { BRAND_DARK } from './_constants/branding';
import './globals.css';

export const metadata = rootMetadata;

/** SVG paint attributes don't support CSS var() — token: --background-surface */
const TOASTER_FILL = '#18181b';

const outfit = Outfit({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-display',
});

const geistSans = Geist({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-body',
});

const geistMono = Geist_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-mono',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // `themeColor` ships in the rendered HTML <meta> tag, where CSS custom
  // properties like `var(--background)` don't resolve. Sourced from
  // `_constants/branding.ts` to mirror `--background` in `tokens/base.css`.
  themeColor: BRAND_DARK,
};

const devOverlaysEnabled = process.env.NODE_ENV === 'development' && !webEnv.NEXT_PUBLIC_E2E;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? '';

  return (
    <html
      lang="es"
      className={`${outfit.variable} ${geistSans.variable} ${geistMono.variable} dark`}
      suppressHydrationWarning
    >
      <body className="min-h-[100dvh] bg-background text-foreground antialiased">
        {/* Resource hints — core-web-vitals / vercel-react-best-practices */}
        {/* Preconnect to Ronin RPC for faster on-chain data fetching */}
        <link
          rel="preconnect"
          href={webEnv.NEXT_PUBLIC_RPC_URL ?? 'https://api.roninchain.com/rpc'}
          crossOrigin="anonymous"
        />
        {/* Preconnect to Ronin Chain Explorer */}
        <link rel="preconnect" href="https://app.roninchain.com" crossOrigin="anonymous" />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:z-[100] focus:top-2 focus:left-2 rounded bg-accent px-4 py-2 text-sm font-semibold text-background transition-colors hover:bg-accent-hover"
        >
          Saltar al contenido
        </a>
        <WebVitals />
        {/*
          F1 — Static speculation rules: prefetch all same-origin links on hover
          (200ms). The browser natively caches the HTML response, so subsequent
          speculation (even cancelled FIFO) reuses the HTTP cache. Excluded:
          API routes (getLogs, VRF, etc.) and logout.

          F2 — Dynamic rules from useRoutePrefetch add prerender for high-
          confidence next-page URLs scoped to the current route.

          @see https://developer.chrome.com/docs/web-platform/prerender-pages
        */}
        <script
          type="speculationrules"
          nonce={nonce}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: static JSON.stringify of an inline literal, nonce-tagged, no user input reaches __html
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              prefetch: [
                {
                  where: {
                    and: [
                      { href_matches: '/*' },
                      { not: { href_matches: '/api/*' } },
                      { not: { href_matches: '/logout*' } },
                    ],
                  },
                  eagerness: 'moderate',
                },
              ],
            }),
          }}
        />
        {/* @security DEV ONLY: react-scan loaded from CDN without SRI.
            Never enable in production/preview. Acceptable risk for local dev.
            FP for next/script: react-scan is a dev-only debugging overlay
            gated by devOverlaysEnabled — it never ships to prod
            and never participates in user-facing loading strategy. Native
            `<script>` keeps the dev bundle minimal and avoids next/script's
            runtime overhead in dev paint. Its floating toolbar is also excluded
            from E2E runs: its third-party DOM (unnamed icon buttons) is not part
            of the audited product surface. */}
        {devOverlaysEnabled && (
          // react-doctor-disable-next-line react-doctor/nextjs-no-native-script,react-doctor/rendering-script-defer-async,react-doctor/no-undeferred-third-party
          // eslint-disable-next-line @next/next/no-sync-scripts -- dev-only react-scan overlay; rationale in the comment block above
          <script
            src="https://unpkg.com/react-scan/dist/auto.global.js"
            crossOrigin="anonymous"
            nonce={nonce}
            suppressHydrationWarning
          />
        )}
        {/* JSON-LD structured data (seo-03, seo-11) */}
        <script
          type="application/ld+json"
          nonce={nonce}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: schema.org JSON-LD from static literals, nonce-tagged, no user input reaches __html
          dangerouslySetInnerHTML={{
            __html: JSON.stringify([organizationSchema(), websiteSchema()]),
          }}
        />
        <TrustedTypesProvider>
          <MotionFeaturesProvider>
            <QueryProvider>
              <WalletShell>
                <WsShell>
                  <main id="main-content" className="min-h-0">
                    {children}
                  </main>
                </WsShell>
              </WalletShell>
            </QueryProvider>
            <CommandPalette />
          </MotionFeaturesProvider>
        </TrustedTypesProvider>
        {/* Agentation pollutes E2E accessibility scans with third-party DOM that
            is not part of the audited product surface (NODE_ENV=development in
            the Playwright webServer, so it is gated behind NEXT_PUBLIC_E2E too). */}
        {devOverlaysEnabled && <Agentation endpoint={webEnv.NEXT_PUBLIC_AGENTATION_ENDPOINT} />}
        {/* theme="light" produces rgba(255,255,255,0.5) description text — correct for dark fill.
            Sileo's "dark" theme would produce dark text on dark fill (unreadable). */}
        <Toaster
          position="bottom-right"
          theme="light"
          options={{
            fill: TOASTER_FILL,
            roundness: 16,
            duration: 5000,
          }}
        />
        <SpeedInsights />
        <Analytics />
        <ServiceWorkerProvider />
        <CookieConsent />
      </body>
    </html>
  );
}
