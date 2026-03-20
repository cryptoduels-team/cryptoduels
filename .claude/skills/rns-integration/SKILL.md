---
name: rns-integration
description: >-
  Ronin Name Service (RNS) integration — display .ron names instead of
  truncated addresses in lobby and duel screens. useRnsName/useRnsAddress
  hooks from tanto-widget, graceful fallback on resolution failure,
  RNS contract addresses.
  Triggers on RNS, .ron, name resolution, useRnsName, useRnsAddress,
  display name, address display, Ronin Name Service.
trigger: "cuando se muestra un address de jugador en la UI"
scope: frontend
auto_invoke:
  - "Displaying player addresses in lobby or duel screens"
  - "Resolving .ron names from addresses"
  - "Formatting wallet addresses for display"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/lobby/**"
    - "**/duels/**"
    - "**/*Address*"
    - "**/*Player*"
  priority: 60
---

# RNS Integration Skill

## 1. What is RNS

Ronin's ENS equivalent. `.ron` domains (e.g. `jihoz.ron`) resolve to Ronin addresses and vice versa — enabling human-readable names everywhere a hex address would otherwise appear.

## 2. Hooks from tanto-widget

Both hooks are exported directly from `@sky-mavis/tanto-widget`. No additional package required.

```typescript
import { useRnsName, useRnsAddress } from '@sky-mavis/tanto-widget';

// Reverse resolution: address → .ron name
const { data: rnsName } = useRnsName({ address: '0x1234...abcd' });
// rnsName: "jihoz.ron" | null | undefined

// Forward resolution: .ron name → address
const { data: resolvedAddress } = useRnsAddress({ name: 'jihoz.ron' });
// resolvedAddress: "0x1234...abcd" | null | undefined
```

> Both hooks use the named-parameter object pattern. Return value wraps in a data property consistent with Wagmi v2/TanStack Query conventions.

### TantoConnectButton exposes rns directly

```typescript
import { TantoConnectButton } from '@sky-mavis/tanto-widget';

<TantoConnectButton>
  {({ isConnected, showModal, address, rns }) =>
    isConnected ? <span>{rns ?? truncateAddress(address)}</span>
                : <button onClick={showModal}>Conectar</button>
  }
</TantoConnectButton>
```

## 3. Display Pattern — PlayerName Component

Reusable component: show `.ron` name if resolved, fall back to truncated address. Never block render on resolution.

```typescript
// apps/web/src/wallet/components/PlayerName.tsx
'use client';

import { useRnsName } from '@sky-mavis/tanto-widget';
import { truncateAddress } from '@/wallet/utils/truncateAddress';

interface PlayerNameProps {
  address: `0x${string}`;
  className?: string;
}

export function PlayerName({ address, className }: PlayerNameProps) {
  const { data: rnsName } = useRnsName({ address });

  return (
    <span className={className} title={address}>
      {rnsName ?? truncateAddress(address)}
    </span>
  );
}
```

Usage in lobby or duel screen:

```typescript
<PlayerName address={player.address} className="font-mono text-sm" />
```

## 4. Truncation Helper

```typescript
// apps/web/src/wallet/utils/truncateAddress.ts
export function truncateAddress(address: string): string {
  if (!address || address.length < 12) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}
// "0xbd4b...0ab5"
```

## 5. Where to Use in CryptoDuels

| Screen | Location | Hook / Component |
|--------|-----------|-----------------|
| Lobby player list | Next to each queued player | `<PlayerName address={...} />` |
| Duel card | player1 / player2 display | `<PlayerName address={...} />` |
| Result screen | Winner announcement | `<PlayerName address={winner} />` |
| Leaderboard | Each row | `<PlayerName address={...} />` |
| Wallet profile / header | Connected account display | `rns` from `TantoConnectButton` |

## 6. Contract Addresses

| Contract | Mainnet | Saigon Testnet |
|----------|---------|---------------|
| RNS Unified (Registry + Registrar) | `0x67c409dab0ee741a1b1be874bd1333234cfdbf44` | `0xf0c99c9677eda0d13291c093b27e6512e4acdf83` |
| Public Resolver | `0xadb077d236d9e81fb24b96ae9cb8089ab9942d48` | `0x803c459dcb8771e5354d1fc567ecc6885a9fd5e6` |

RNS Unified is an ERC-721 contract — each `.ron` domain is an NFT with its own tokenId derived from `namehash(label)`.

**rnsjs alternative** (ethers-based, auto-detects network):

```bash
npm install ethers @ethersproject/providers@5.7.2 @roninnetwork/rnsjs
```

```typescript
import { RNSInstance } from '@roninnetwork/rnsjs';
const rns = new RNSInstance();
await rns.setProvider(provider, 2020); // 2020 mainnet / 202601 Saigon
const address = await rns.getAddr('jihoz.ron');          // forward
const { name } = await rns.getName('0xbd4b...0ab5');    // reverse
```

Prefer `useRnsName`/`useRnsAddress` from tanto-widget in React — skip rnsjs unless outside React context.

## 7. Gotchas

| Gotcha | Detail |
|--------|--------|
| Not all addresses have .ron names | Most wallets won't. Always implement truncated address fallback. |
| Resolution is async and may be slow | Never block render. Show truncated address immediately, update when resolved. |
| Saigon testnet RNS may be sparse | Few test accounts will have registered .ron names — don't rely on it for testing. |
| Don't resolve on every render | `useRnsName` is internally cached via TanStack Query. Don't re-call it in loops. |
| Name rules: lowercase, 3+ chars | `.ron` names are lowercase `a-z`, `0-9`, hyphens (no leading/trailing/double). |

## 8. Anti-Patterns

| Anti-pattern | Why it's wrong |
|--------------|---------------|
| Blocking render until RNS resolves | UX freezes. Show address immediately, swap to name when ready. |
| Passing un-checksummed addresses | May cause resolution to fail silently. Use `getAddress()` from viem to normalize. |
| Calling `useRnsName` inside a loop for a list | One hook call per component instance — render a `<PlayerName>` per list item instead. |
| Displaying only the .ron name with no address title/tooltip | Users need the full address for verification. Always include `title={address}` on the element. |
| Assuming resolution always succeeds | Network errors and unregistered names both return null. Treat null as "no name found". |

## 9. Reference Map

| Resource | Link |
|----------|------|
| Tanto Widget docs | https://docs.skymavis.com/ronin/wallet/tutorials/tanto-widget |
| RNS integration guide | https://docs.skymavis.com/ronin/rns/guides/integrate-rns |
| RNS deployments (contract addresses) | https://docs.skymavis.com/ronin/rns/reference/deployments |
| RNS frontend design guidelines | https://docs.skymavis.com/ronin/rns/reference/frontend-guidelines |
| tanto-kit GitHub | https://github.com/skymavis/tanto-kit |
| Related skill | `.claude/skills/frontend-web3/SKILL.md` |
