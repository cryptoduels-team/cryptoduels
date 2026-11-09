'use client';

import dynamic from 'next/dynamic';
import type { ComponentProps, ComponentType } from 'react';

/**
 * Toast container, loaded after hydration instead of with the page.
 *
 * `sileo` imports the full `motion` component from `motion/react` (not `m`), so
 * importing its `Toaster` in the root layout dragged motion's complete DOM
 * feature set — 52 KB gzip measured — into the first load of every route,
 * including /privacy and /terms, which never render a toast. That single import
 * also defeated the app's own `LazyMotion` strategy in `MotionFeaturesProvider`:
 * one dependency using `motion` eagerly overrides `m` everywhere.
 *
 * The container is only ever needed to *display* a toast, and every toast in this
 * app follows a user action or a socket event, both of which happen after
 * hydration. Mounting it through `next/dynamic` keeps it in its own chunk, off
 * the critical path. `ssr: false` because it renders nothing on the server (it
 * subscribes to an in-memory store that does not exist there).
 *
 * WHAT THIS DOES AND DOES NOT BUY, measured 2026-11-09 in the network log of
 * /lobby: mounting the container still downloads sileo and the motion feature set
 * it drags in (21 KB + 35 KB gzip) — a container cannot mount without its code.
 * What the deferral buys is that those 52 KB are no longer in the first load: they
 * arrive after hydration, off the critical path, which is the TBT and LCP win. The
 * five static routes never load them at all, because this layout does not reach
 * them. Anyone reading a first-load number should not conclude the bytes are gone;
 * they moved.
 *
 * It does not warm `@/shared/lib/toast` on mount either: that fetched the module
 * for visitors who never see a toast, for the sake of one microtask on the first
 * one. Every toast after the first is synchronous anyway.
 *
 * `sileo/styles.css` stays a static import in the layout: the stylesheet is small
 * and must be present the instant the container mounts, or the first toast would
 * appear unstyled.
 */

/** Sileo's props, taken from its own declaration. Type-only: erased at compile time. */
type ToasterProps = ComponentProps<typeof import('sileo')['Toaster']>;

/**
 * The dependency exports a plain function component; `next/dynamic` needs a
 * `ComponentType` so it can infer the props. Widening here, not lying: a function
 * component is a `ComponentType`.
 */
type ToasterComponent = ComponentType<ToasterProps>;

const LazySileoToaster: ToasterComponent = dynamic(
  () => import('sileo').then((mod) => mod.Toaster as ToasterComponent),
  { ssr: false },
);

export function LazyToaster(props: ToasterProps) {
  return <LazySileoToaster {...props} />;
}
