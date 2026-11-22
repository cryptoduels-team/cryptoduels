import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { Agentation } from 'agentation';
import type { ReactNode } from 'react';
import 'sileo/styles.css';
import { webEnv } from '@/config/env.server';
import { LazyToaster } from '@/shared/providers/LazyToaster';
import { MotionFeaturesProvider } from '@/shared/providers/MotionFeaturesProvider';
import { QueryProvider } from '@/shared/providers/QueryProvider';
import { ServiceWorkerProvider } from '@/shared/providers/ServiceWorkerProvider';
import { TrustedTypesProvider } from '@/shared/providers/TrustedTypesProvider';
import { LazyCommandPalette } from '@/shared/ui/LazyCommandPalette';
import { WsShell } from '@/ws/WsShell';

/**
 * Everything a client component needs, and nothing a static page should pay for.
 *
 * WHY THIS FILE EXISTS (measured 2026-11-08): these providers all live in the
 * root layout's module graph, so every route — including `/privacy` and
 * `/_not-found` — shipped React's hydration runtime and compiled them for no
 * reason: 263 KB gzip per static page, against 137 KB once they are gone. That
 * is −126 KB (−48 %) on five pages whose content is text that never changes.
 *
 * The split is by capability, not by taste:
 *   - Route group `(interactive)` = the pages that fetch, animate, toast, or hold
 *     wallet and socket state. They get this layout.
 *   - Legal, `not-found` and `~offline` stay on the bare root layout in
 *     `app/layout.tsx`: server HTML, fonts and metadata only, no client bundle.
 *
 * Trade-off accepted, and it is a real one: these five pages no longer register
 * the service worker or reach Vercel Analytics and Speed Insights until the
 * visitor opens an interactive route. A landing on `/privacy` therefore does not
 * install the PWA. Legal pages are the last place worth spending RUM budget on,
 * and the byte saving is on the first paint every
 * visitor pays.
 *
 * Do not move a provider back to `app/layout.tsx`: one client component there
 * puts React's runtime back on all five routes. `lazy-motion-boundary.test.ts`
 * guards the motion part of that boundary.
 */

const devOverlaysEnabled = process.env.NODE_ENV === 'development' && !webEnv.NEXT_PUBLIC_E2E;

/** SVG paint attributes don't support CSS var() — token: --background-surface */
const TOASTER_FILL = '#18181b';

export default function InteractiveLayout({ children }: { children: ReactNode }) {
  return (
    <TrustedTypesProvider>
      <MotionFeaturesProvider>
        <QueryProvider>
          {/* Commit UX (queue-entry-payments follow-up): ONE WS session above the
              route groups. The old per-group WsShell mounts ((app) AND
              (matchmaking) each wrapped their children) remounted the socket on
              every lobby↔matchmaking navigation, dropping commitRequired and
              killing the pairing mid-window. Route groups do not change URLs;
              the shell above them does not remount when only the group swaps. */}
          <WsShell>{children}</WsShell>
          <LazyCommandPalette />
        </QueryProvider>
      </MotionFeaturesProvider>
      {/* Agentation pollutes E2E accessibility scans with third-party DOM that
          is not part of the audited product surface (NODE_ENV=development in
          the Playwright webServer, so it is gated behind NEXT_PUBLIC_E2E too). */}
      {devOverlaysEnabled && <Agentation endpoint={webEnv.NEXT_PUBLIC_AGENTATION_ENDPOINT} />}
      {/* theme="light" produces rgba(255,255,255,0.5) description text — correct
          for dark fill. Sileo's "dark" theme would produce dark text on dark fill
          (unreadable). Mounted lazily: sileo pulls the full motion feature set
          (52 KB gzip) — see LazyToaster.tsx. */}
      <LazyToaster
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
    </TrustedTypesProvider>
  );
}
