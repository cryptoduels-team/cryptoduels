# React Activity — qué preserva y qué destruye en un árbol con WebSocket

> Loaded from `websocket-client-react`. React 19.2+ API. Referencia: [https://react.dev/reference/react/Activity](https://react.dev/reference/react/Activity). Verificado 2026-11-17.

## 0. La regla, en una línea

`Activity` hidden preserva **state del componente y DOM** y **destruye los Effects**; al volver a visible los **re-crea**. Consecuencia: **la conexión WS tiene que vivir fuera (por encima) del boundary**, no dentro.

Cita de la doc, verbatim: *"When an Activity boundary is hidden, React will visually hide its children using the `display: "none"` CSS property. It will also destroy their Effects, cleaning up any active subscriptions."* Y más abajo: *"conceptually, you should think of 'hidden' Activities as being unmounted."*

---

## 1. Por qué esto importa para `useWebSocket`

El hook implementa su ciclo de vida en un `useEffect` (`connect()` + cleanup con `abortRef.abort()` y `ws.close()`). Si ese efecto vive dentro de un subárbol oculto:

```
tab change → Activity hidden → cleanup del effect → WS.close(1000)
tab return → Activity visible → effect re-crea → new WebSocket → nonce → SIWE firma otra vez
```

Resultado: reconexión completa y una firma de wallet por cada cambio de pestaña de UI. Eso es exactamente lo que el `visibilityDelayMs` + backoff existe para amortiguar, y aquí se dispararía siempre.

## 2. El patrón correcto

```tsx
// apps/web/src/app/layout.tsx
import { WebSocketProvider } from "@/ws/providers/WebSocketProvider";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <WebSocketProvider>   {/* useWebSocket aquí — nunca dentro de un Activity */}
      {children}
    </WebSocketProvider>
  );
}
```

```tsx
// pantalla con tabs, ya dentro del provider
import { Activity } from "react";

<Activity mode={tab === "lobby" ? "visible" : "hidden"}>
  <LobbyScreen />
</Activity>
<Activity mode={tab === "duel" ? "visible" : "hidden"}>
  <DuelScreen />
</Activity>
```

Las pantallas leen del store del provider vía `useSyncExternalStore` (`references/sync-external-store.md`). Al ocultarse, su suscripción se limpia; al volver, se resuscribe con el snapshot actual. Coste O(1) por pantalla, cero handshake.

## 3. Qué gana CryptoDuels realmente

| Aspecto | Antes (ternario / render condicional) | Con provider arriba + Activity | Con Activity envolviendo el hook (❌) |
|---|---|---|---|
| Conexión WS al cambiar de tab | Se cierra y reabre | **Sigue viva** | Se cierra y reabre |
| SIWE | Nueva firma | Sin firma nueva | Nueva firma |
| `lastSeq` | Reset | Preservado (vive en el provider) | Reset del effect, refs sobreviven pero sin conexión |
| State de UI (`scroll`, filtros, form) | Perdido | **Preservado** | Preservado |
| Animaciones en background | Siguen corriendo hasta el unmount | **Se limpian** al ocultarse | Se limpian |

## 4. Casos límite verificados en la doc

- **Pre-render inicial de un boundary hidden**: los children se renderizan **sin montar Effects**. No se abre una segunda conexión por un `Activity` oculto en el primer render; no hace falta guard manual.
- **`mode` ausente** = `visible`.
- **DOM persistente ≠ side effects persistidos**: la doc avisa de que `<video>`/`<audio>`/`<iframe>` mantienen su efecto de DOM al ocultarse (un vídeo sigue reproduciendo si no lo pausa el cleanup). Aplicado a CryptoDuels: cualquier Web Audio o `<video>` del resultado de un duelo necesita su cleanup explícito.
- **StrictMode** delata los Effects sin cleanup. En este repo es la herramienta para detectar suscripciones huérfanas antes de meter `Activity`.

## 5. Activity + ViewTransition

`<ViewTransition>` es estable desde React 19.3.0 (ya no Canary). Se combina con Activity para animar enter/exit mientras el provider mantiene la conexión:

```tsx
<Activity mode={visible ? "visible" : "hidden"}>
  <ViewTransition enter="auto" exit="auto">
    <DuelScreen />
  </ViewTransition>
</Activity>
```

## 6. Cuándo NO usar Activity

- **Cambio de jugador / multi-tab real** → `BroadcastChannel` leader + follower (`references/multi-tab.md`).
- **Subárbol que debe reiniciarse de cero** (duelo nuevo): ahí el unmount es la semántica correcta, y `Activity` te dejaría state rancio.
- **Presupuesto de memoria en móvil**: el DOM oculto sigue en memoria. Lobby + duelo = 2 subárboles, aceptable; no metas el hub entero con listas largas dentro de boundaries ocultos.
- **Esperando que sobreviva el WebSocket**: no lo hace. Frontera arriba o nada.

## 7. Checklist

- [ ] `useWebSocket` / `WebSocketProvider` **fuera** de todo `Activity`
- [ ] Pantallas dentro de `Activity` consumen el store del provider (no abren WS)
- [ ] `mode` explícito en cada boundary
- [ ] Test: cambiar de tab con WS `connected` → el estado **sigue** `connected` y **no** hay nueva firma SIWE
- [ ] Test: ocultar `DuelScreen` → sus timers/listeners de animación quedan limpios
- [ ] Test con StrictMode montado (detecta cleanups incompletos)
