# React Activity — WebSocket-compatible tab state preservation

> Loaded from `websocket-client-react`. React 19.2 API for preserving component state and DOM across tab/window switches. Relevant for CryptoDuels WebSocket hook: Activity keeps the WS component in the DOM (`display:none`) instead of unmounting, so `lastSeqRef`, `queueRef`, and the connection persist.

See: [https://react.dev/reference/react/Activity](https://react.dev/reference/react/Activity)

---

## 1. The problem with conditional rendering and WS

Traditional conditional rendering unmounts/remounts components:

```tsx
// Traditional: unmounts WS-dependent component → closes WebSocket → breaks SIWE session
{activeTab === "lobby" ? <LobbyScreen /> : <DuelScreen />}
```

DuelScreen's children include WebSocketProvider → on switch to Lobby, the WS connection closes, `lastSeq` is lost, and the next Switch back to DuelScreen opens a NEW connection from scratch.

## 2. The Activity pattern

Activity uses `display:none` instead of unmounting. Effects are cleaned up but state persists:

```tsx
import { Activity } from "react";

{activeTab === "lobby" ? (
  <Activity mode="hidden"><DuelScreen /></Activity>
) : (
  <Activity mode="hidden"><LobbyScreen /></Activity>
)}

// Or equivalently with dynamic mode:
<Activity mode={activeTab === "duel" ? "visible" : "hidden"}>
  <DuelScreen />
</Activity>
<Activity mode={activeTab === "lobby" ? "visible" : "hidden"}>
  <LobbyScreen />
</Activity>
```

**Effect cleanup behavior**: When mode changes to `"hidden"`, React runs the effect cleanup function (`return () => {}`). When mode returns to `"visible"`, the effect runs again. But internal state (refs, `useState`) is preserved — `lastSeqRef.current` survives the switch.

## 3. WebSocket benefits

| Benefit | Before Activity | After Activity |
|---------|----------------|----------------|
| `lastSeqRef` | Reset on tab switch | Preserved across switches |
| `queueRef` | Emptied on unmount | Messages preserved |
| `connectRef` | Lost, reconnect cycle | No reconnection needed |
| SIWE token | New handshake | Original session maintained |
| WS connection | Closed and reopened | Stays alive |

## 4. When NOT to use Activity

- **Switching between different players** — use `BroadcastChannel` leader + follower (see `references/multi-tab.md`)
- **Side effects that should fully terminate** — e.g. a game that needs a clean reset on re-enter
- **Memory-constrained environments** — Activity keeps DOM nodes alive; the entire DuelScreen DOM stays in memory

## 5. Activity + ViewTransition (Canary)

React 19.2 also ships `<ViewTransition>` which works alongside Activity for animated transitions. Enter/exit animations play while state is preserved:

```tsx
<Activity mode={visible ? "visible" : "hidden"}>
  <ViewTransition enter="auto" exit="auto">
    <DuelScreen />
  </ViewTransition>
</Activity>
```

Note: ViewTransition is still in Canary. Check stability before production use.

## 6. Implementation checklist

- [ ] Import Activity from `"react"` (not a library — it's a React core API)
- [ ] Use `mode="visible"` or `mode="hidden"` (never undefined — defaults to "visible")
- [ ] Wrap both states (tab A / tab B) with Activity, never conditionally render one
- [ ] Test: open in two tabs with a WebSocket active, switch between them — WS should remain in `connected` state
- [ ] Profile: use React Dev Tools Profiler + Performance Tracks to verify no extra renders

## 7. Performance considerations

Activity preserves DOM nodes in memory. For CryptoDuels:
- LobbyScreen: minimal DOM → negligible memory cost
- DuelScreen: animated UI (Framer Motion, GSAP) → may keep significant DOM and animation state alive

**Memory budget**: On mobile, keep simultaneous visible+hidden screens under ~4 total DOM subtrees. For CryptoDuels this is fine: 1 lobby + 1 duel = 2 subtrees in Activity, far below the budget.