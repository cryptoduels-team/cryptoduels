# Push notifications (Push API + VAPID) — material de referencia

> Extraído de SKILL.md §9. La política de permiso (`denied` es irreversible, nunca en page
> load) y el estado del repo siguen en SKILL.md; aquí el código de implementación completo.

Push notifications require the full Push API lifecycle — not just showing notifications, but subscribing the client to the push service and storing the `PushSubscription` on the server (with VAPID authentication). Source: [Chrome Dev — Push Notifications](https://developer.chrome.com/docs/web-platform/push), [MDN — Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API)

## showNotification + notificationclick handler

```typescript
async function notifyMatchFound(gameType: string, tier: string) {
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification("Oponente encontrado", {
    body: `Tu duelo de ${gameType} (${tier}) esta listo`,
    icon: "/icon-192.png",
    tag: "match-found",
    renotify: true,
    requireInteraction: true,
    data: { url: "/lobby" },
  });
}

// SW handler
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url ?? "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((clients) => {
      const existing = clients.find((c) => c.url.includes(url));
      if (existing) return existing.focus();
      return self.clients.openWindow(url);
    }),
  );
});
```

## Push subscription (client)

```typescript
// app/_components/push-subscribe.tsx — 'use client'
import { useEffect, useState } from 'react'

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ''

export function PushSubscribeButton() {
  const [subscribed, setSubscribed] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function subscribe() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setError('Push notifications not supported')
      return
    }

    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: VAPID_PUBLIC_KEY,
      })

      // Send PushSubscription to server for storage
      const subJson = sub.toJSON()
      await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subJson),
      })

      setSubscribed(true)
    } catch (err) {
      setError('Suscripción fallida')
    }
  }

  if (error) return <span className="text-red-500 text-sm">{error}</span>
  if (subscribed) return null // Already subscribed

  return (
    <button onClick={subscribe} className="text-sm underline">
      Activar notificaciones de duelos
    </button>
  )
}
```

## Server-side handler

```typescript
// app/api/push/subscribe/route.ts
import { NextResponse } from 'next/server'

export async function POST(req: Request) {
  const sub = await req.json()
  // Store sub.endpoint, sub.keys.p256dh, sub.keys.auth in DB
  // Associated with the authenticated player's account
  return NextResponse.json({ ok: true })
}
```

## VAPID key generation (one-time setup)

```bash
# Genera el par VAPID: guarda la PRIVATE key como secreto, despliega la PUBLIC como env var.
# CLI documentada en https://github.com/web-push-libs/web-push (uso: `web-push generate-vapid-keys [--json]`)
pnpm dlx web-push generate-vapid-keys
```

> **CryptoDuels context**: Push notifications for duel results are relevant for players who have the PWA installed but have switched tabs. Use the `tag` field to deduplicate (one notification per duel type). Server-side: batch notifications to avoid spamming users with VAPID rate limits (Google FCM: ~500 concurrent connections per API key).

## Platform Support

| Platform | Support |
|----------|---------|
| Chrome/Edge/Firefox | Full |
| Safari macOS 12.1+ | Full |
| iOS Safari (browser) | NOT supported |
| iOS Safari (installed PWA 16.4+) | Supported |
