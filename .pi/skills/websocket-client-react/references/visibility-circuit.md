# Page Visibility + Circuit Breaker — useWebSocket details

> Loaded from `websocket-client-react`. This file holds the detailed implementation notes for sections that would otherwise inflate the core skill above 500 lines. Read it only when wiring `visibilitychange` handling or tuning the circuit-breaker cooldown.

---

## 1. Page Visibility API integration

When a user switches tabs or minimizes the browser, browsers aggressively throttle timers in background tabs. **Los WebSockets están exentos de ese throttling de timers** ([MDN — Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)), así que el evento de visibilidad aquí **no** sirve para "evitar que el navegador mate el socket": sirve para UX y latencia de reconexión (reconectar al instante en vez de esperar a un `setTimeout` congelado) y para no dejar un socket ocioso ocupando una conexión del worker. En móvil el proceso completo puede suspenderse, pero la recuperación sigue siendo por reconnect, no por truco de visibilidad.

The hook handles this with a delayed close + immediate-on-visible reconnect:

```
Tab hidden → wait visibilityDelayMs (5s default) → close WS
Tab visible → cancel pending close (if still open) | reconnect fresh (if closed)
```

### Why a delay before close?

Brief tab switches (checking a sibling tab for 2 seconds) should NOT tear down the connection. The 5-second delay avoids unnecessary reconnect churn during normal user behavior (tab-switching to confirm an address, paste a value, etc.). Nota: closing on hide es una decisión de producto (liberar el slot del worker), no una necesidad del navegador — si el lobby debe seguir recibiendo `duel_matched` en background, sube `visibilityDelayMs` o desactiva el cierre.

### Mobile-specific behavior

On mobile, browsers throttle background tabs aggressively — sometimes down to 1 timer tick per minute. The visibility handler ensures reconnect happens immediately when the user returns, rather than waiting for a stale `setTimeout` to fire.

### Integration with circuit breaker

If the circuit is OPEN when the tab becomes visible, the visibility handler does NOT trigger a reconnect. The circuit cooldown timer handles recovery independently. Otherwise, you would defeat the circuit's "give the server room to recover" semantics every time the user comes back.

### Code reference

The full handler is in `useWebSocket` — see the `useEffect` block hooked to `visibilitychange`. Two timers track this state:

- `visibilityTimerRef` — pending close after tab hides
- `circuitTimerRef` — cooldown after maxAttempts breached

Both are cleared on unmount.

---

## 2. Circuit breaker pattern

After `maxAttempts` consecutive failures, the hook enters a circuit-breaker OPEN state:

```
CLOSED (normal)        → maxAttempts failures → OPEN (stop retrying)
OPEN                   → circuitOpenMs cooldown (60s) → HALF-OPEN (one retry)
HALF-OPEN  → success   → CLOSED (reset attempts to 0)
HALF-OPEN  → failure   → OPEN again (re-arm cooldown)
```

### Why a circuit breaker on the client

Without one, three things go wrong:

1. **Thundering herd on server recovery** — every client retries simultaneously when the server comes back, creating an instant load spike that can knock the server back down.
2. **Battery drain on mobile** — endless reconnect attempts during an extended outage destroy mobile battery and consume cellular data.
3. **Wasted bandwidth + WS handshake load** — each failed connect still costs a TCP+TLS handshake. After 10 fast retries, the client has spent meaningful bandwidth for no progress.

### Default tuning for CryptoDuels

- `maxAttempts = 10` — covers a 30-second connectivity blip with decorrelated jitter (median total time ~15s).
- `circuitOpenMs = 60_000` — 60-second cooldown gives the server room to recover without making the user wait too long.
- After cooldown, ONE retry attempts (HALF-OPEN). Success → CLOSED. Failure → OPEN again with another 60s cooldown.

### UI signaling

During OPEN state, `state` is `"disconnected"` (not `"reconnecting"`) — surface this to the user as **"Desconectado"** in red, with no spinner. The user should see the connection has given up; they can manually trigger a reconnect by reloading or clicking a "Reconectar" button.

### Manual reconnect override

If you expose a manual reconnect button in the UI, it should:

```typescript
function manualReconnect() {
  attemptsRef.current = 0;
  if (circuitTimerRef.current) {
    clearTimeout(circuitTimerRef.current);
    circuitTimerRef.current = null;
  }
  connect();
}
```

This bypasses the circuit cooldown — the user is explicitly opting in. Do not chain manual retries automatically; if the manual retry fails, fall back to the normal backoff cycle.

---

## 3. Interaction matrix

| State | Tab hidden | Tab visible | Wallet disconnected | maxAttempts breached |
|-------|-----------|-------------|--------------------|--------------------|
| `connecting` | continue connect | continue connect | abort connect | n/a (attempts=0) |
| `authenticating` | continue auth | continue auth | abort, close | n/a |
| `connected` | start visibility timer | clear visibility timer | close 1000 | n/a |
| `reconnecting` | pause backoff | resume backoff | abort, set disconnected | enter OPEN |
| `disconnected` | no-op | retry if circuit CLOSED | no-op | already disconnected |

The hook's `onclose` and `useEffect` blocks enforce all these transitions. No external state machine library is needed — the combination of `useState<WsConnectionState>` + refs is sufficient at this scale.

---

## 4. Tuning checklist

Before changing any default in production:

- [ ] Has the user reported reconnect churn? → consider raising `visibilityDelayMs` to 10s
- [ ] Is the server known to be unstable for >60s? → raise `circuitOpenMs` to 120s
- [ ] Is mobile battery a complaint? → lower `maxAttempts` to 6 (faster fallback to OPEN)
- [ ] Are users complaining about long "Reconectando..." periods? → lower `maxAttempts` to 5

Do NOT tune by gut feel. Capture metrics first (reconnect attempts per session, time-in-OPEN, WS uptime SLO from `observability-sli-slo`), then tune.
