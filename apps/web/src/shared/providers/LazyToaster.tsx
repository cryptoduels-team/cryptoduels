'use client';

import dynamic from 'next/dynamic';
import type { ComponentProps, ComponentType } from 'react';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { preloadToasts } from '@/shared/lib/toast';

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
 * On mount it also warms `@/shared/lib/toast`, the module every call site emits
 * through. Both resolve the same chunk, so this costs nothing extra: it means the
 * first toast of a session finds the module already loaded and is emitted
 * synchronously instead of waiting a microtask for the import.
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
  useMountEffect(() => {
    void preloadToasts();
  });

  return <LazySileoToaster {...props} />;
}
