# Duplicate Tab Prevention (BroadcastChannel)

## Problem

A player opens CryptoDuels in two browser tabs. Both tabs connect via WebSocket and attempt to join the matchmaking queue. The player ends up matched against themselves or queued twice for the same tier — breaking the duel flow.

## Server-side protection (already exists)

The worker closes duplicate WebSocket connections with close code `4002 ALREADY_CONNECTED`. However, there is a **race condition window** between the moment the second tab opens and the moment its WebSocket connects. During that window, the UI may render a queue-join button before the server rejects the connection. Relying only on server-side detection is an **anti-pattern** — the user sees a flash of normal UI followed by an abrupt disconnect.

## Client-side complement: `useSessionGuard()` hook

Use the [BroadcastChannel API](https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel) to detect duplicate tabs **before** the WebSocket connects.

```typescript
"use client";
import { useEffect, useState } from "react";

const CHANNEL_NAME = "cryptoduels_session";
const MSG_TAB_OPENED = "TAB_OPENED";

/**
 * Detects if CryptoDuels is already open in another tab.
 * Returns `true` if a duplicate tab is detected — the caller
 * should show a blocking modal and skip WS connection.
 *
 * How it works:
 * - On mount, broadcasts TAB_OPENED via BroadcastChannel.
 * - A sender does NOT receive its own message — only other tabs do.
 * - If another tab receives TAB_OPENED, it replies with TAB_OPENED
 *   so the new tab also knows it's a duplicate.
 * - Same-origin only (protocol + hostname + port).
 * - Baseline browser support since March 2022 (all modern browsers).
 */
export function useSessionGuard(): { isDuplicate: boolean } {
  const [isDuplicate, setIsDuplicate] = useState(false);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return; // SSR / unsupported

    const channel = new BroadcastChannel(CHANNEL_NAME);

    // Listen for other tabs announcing themselves
    channel.onmessage = (event) => {
      if (event.data === MSG_TAB_OPENED) {
        setIsDuplicate(true);
        // Reply so the OTHER tab also knows it's a duplicate
        channel.postMessage(MSG_TAB_OPENED);
      }
    };

    // Announce this tab
    channel.postMessage(MSG_TAB_OPENED);

    return () => channel.close();
  }, []);

  return { isDuplicate };
}
```

## Usage

```tsx
export function SessionGuardGate({ children }: { children: React.ReactNode }) {
  const { isDuplicate } = useSessionGuard();

  if (isDuplicate) {
    return (
      <div role="alertdialog" aria-modal="true">
        <p>Ya tienes CryptoDuels abierto en otra pestaña.</p>
        <p>Cierra esta pestaña para continuar jugando.</p>
      </div>
    );
  }

  return <>{children}</>;
}
```

Place `<SessionGuardGate>` inside the provider tree, above the WebSocket connection logic. If `isDuplicate` is `true`, the WS hook should never connect.

## Key details

| Aspect | Detail |
|--------|--------|
| **Scope** | Same-origin only — protocol + hostname + port must match |
| **Own messages** | A sender does NOT receive its own `postMessage` — only other tabs |
| **Browser support** | Baseline since March 2022 — Chrome 54+, Firefox 38+, Safari 15.4+, Edge 79+ |
| **SSR safety** | Guard with `typeof BroadcastChannel === "undefined"` |
| **Cleanup** | `channel.close()` in the effect cleanup — prevents memory leaks |

## Defense in depth

This is a **complement** to server-side protection, not a replacement:

| Layer | Mechanism | Catches |
|-------|-----------|---------|
| Client (BroadcastChannel) | `useSessionGuard()` | Instant — blocks UI before WS connects |
| Server (WebSocket) | Close code `4002 ALREADY_CONNECTED` | Authoritative — handles edge cases (different browsers, cleared storage) |

**Anti-pattern:** Relying only on server-side `4002` detection. The race condition window between tab open and WS connect causes a poor UX — the player briefly sees the normal UI, starts interacting, then gets disconnected.
