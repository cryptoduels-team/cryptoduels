import type { Viewport } from 'next';
import { Geist, Outfit } from 'next/font/google';
import { headers } from 'next/headers';
import { webEnv } from '@/config/env.server';
import { organizationSchema, websiteSchema } from '@/shared/lib/json-ld';
import { rootMetadata } from '@/shared/lib/site-metadata';
import { BRAND_DARK } from './_constants/branding';
import './globals.css';

/**
 * The shell every route shares: document, fonts, metadata and the parts that are
 * pure server HTML. Deliberately contains NO client component.
 *
 * WHY (measured 2026-11-08): a single client component here — a provider, an
 * analytics tag, a toast container — puts React's hydration runtime and its
 * module graph on every route in the app. That cost 126 KB gzip on `/privacy`,
 * `/terms`, `/accesibilidad`, `/_not-found` and `/~offline`, which are text that
 * never changes: 263 KB per page, against 137 KB with this file doing only
 * server work.
 *
 * Everything interactive lives in `app/(interactive)/layout.tsx`. Route groups do
 * not change URLs, so `/lobby` is still `/lobby`.
 *
 * If a change here needs `useState`, an effect, or a browser API, it belongs in
 * the interactive layout. If it needs to be on the five static pages too, it
 * belongs in the HTML this file renders — a `<script>` tag, not a component.
 */

export const metadata = rootMetadata;

const outfit = Outfit({
  subsets: ['latin'],
  display: 'swap',
  adjustFontFallback: true,
  variable: '--font-display',
});

const geistSans = Geist({
  subsets: ['latin'],
  display: 'swap',
  adjustFontFallback: true,
  variable: '--font-body',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  // `themeColor` ships in the rendered HTML <meta> tag, where CSS custom
  // properties like `var(--background)` don't resolve. Sourced from
  // `_constants/branding.ts` to mirror `--background` in `tokens/base.css`.
  themeColor: BRAND_DARK,
};

// NODE_ENV=development alone is not proof of a local machine: a host can be told to
// run that way by mistake, and this loads a third-party script into the page. VERCEL
// is set by the platform on every hosted environment, preview included.
const devOverlaysEnabled =
  process.env.NODE_ENV === 'development' && !process.env.VERCEL && !webEnv.NEXT_PUBLIC_E2E;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? '';

  return (
    <html
      lang="es"
      className={`${outfit.variable} ${geistSans.variable} dark`}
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
        {/*
          F1 — Static speculation rules: prefetch all same-origin links on hover
          (200ms). The browser natively caches the HTML response, so subsequent
          speculation (even cancelled FIFO) reuses the HTTP cache. Excluded:
          API routes (getLogs, VRF, etc.) and logout.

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
        {/* @security DEV ONLY: react-scan pinned to 0.5.7 and verified with SRI.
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
            // Pinned version + SRI: a floating URL is an unchecked third-party script
            // that can change under us between runs. Bump both together.
            src="https://unpkg.com/react-scan@0.5.7/dist/auto.global.js"
            integrity="sha384-DDZCsimcjpG92OUulxf7DHi4rGS/fNIW7lC5DT8+5ftaTDiUKfzIq+pDTUbPjC86"
            crossOrigin="anonymous"
            referrerPolicy="no-referrer"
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
        <main id="main-content" className="min-h-screen">
          {children}
        </main>
      </body>
    </html>
  );
}
