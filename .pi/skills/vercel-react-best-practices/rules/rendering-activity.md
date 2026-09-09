---
title: Use Activity Component for Show/Hide
impact: MEDIUM
impactDescription: preserves state/DOM, defers updates for hidden content
tags: rendering, activity, visibility, state-preservation, react-19.2
---

## Use Activity Component for Show/Hide

Use React's `<Activity>` (React 19.2+) to preserve state/DOM for expensive components that frequently toggle visibility. Unlike conditional rendering (`{isOpen && <Component />}`), `<Activity>` keeps the component mounted but hidden via `display: "none"`, preserving internal state, scroll positions, and form inputs.

Hidden components have their effects unmounted and updates deferred to low priority, so they don't waste resources while invisible.

**Incorrect (state lost on hide):**

```tsx
function GameTabs({ activeTab }: Props) {
  return (
    <>
      {activeTab === 'board' && <ChessBoard />}
      {activeTab === 'chat' && <ChatPanel />}
    </>
  )
}
```

**Correct (state preserved with Activity):**

```tsx
import { Activity } from 'react'

function GameTabs({ activeTab }: Props) {
  return (
    <>
      <Activity mode={activeTab === 'board' ? 'visible' : 'hidden'}>
        <ChessBoard />
      </Activity>
      <Activity mode={activeTab === 'chat' ? 'visible' : 'hidden'}>
        <ChatPanel />
      </Activity>
    </>
  )
}
```

**CryptoDuels use cases:**
- Game tabs (preserve board state when switching tabs)
- Deposit/withdraw modals (preserve form state on close/reopen)
- Lobby sidebar (preserve scroll position)

Avoids expensive re-renders and state loss. React can also prepare hidden content in advance, improving perceived speed when revealing.
