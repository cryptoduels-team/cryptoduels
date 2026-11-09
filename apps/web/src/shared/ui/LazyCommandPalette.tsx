'use client';

import dynamic from 'next/dynamic';

/**
 * Command palette (Cmd/Ctrl+K), loaded after hydration instead of with the page.
 *
 * `CommandPalette` imports `m` and `AnimatePresence` from `motion/react`. Mounted
 * directly from the root layout, that made motion's core chunk part of the first
 * load of every route — 44 KB gzip measured — for an overlay that only exists
 * once the user presses a key. A server component cannot use `ssr: false`, which
 * is why this wrapper exists.
 *
 * Trade-off, stated plainly: the ⌘K listener lives inside `CommandPalette`, so the
 * shortcut is inert until this chunk lands — the hydration pass plus one chunk
 * request. Nobody presses ⌘K before the page has painted, and the alternative is
 * shipping the palette to routes that will never open it. If the shortcut ever
 * needs to work that early, move the listener into a tiny module and keep the
 * overlay lazy; do not make this import static again.
 */
export const LazyCommandPalette = dynamic(
  () => import('@/shared/ui/CommandPalette').then((mod) => mod.CommandPalette),
  { ssr: false },
);
