---
name: frontend-web3
description: Frontend Web3 integration for CryptoDuels — wallet connection (Tanto Widget, Wagmi v2, Waypoint, RNS), USDC deposit/withdraw flows (exact approval, 2-step), on-chain reads/events (useReadContract, useWatchContractEvent), WebSocket client + SIWE authentication, game plugin system (CoinFlip, Dice, HigherLower animations), transaction UX patterns (pending/confirming/confirmed states), Framer Motion game animations, gas estimation (EIP-1559 Ronin), and Ronin-specific frontend gotchas.
trigger: "cuando trabajes con wallet, Tanto Widget, Wagmi, USDC deposit/withdraw, o juegos frontend"
scope: frontend
auto_invoke:
  - "conectar wallet con Tanto/Wagmi"
  - "implementar deposit/withdraw USDC"
  - "crear plugin de juego frontend"
  - "manejar transacciones UX"
  - "integrar WebSocket client + SIWE"
allowed-tools: Read, Edit, Write, Glob, Grep, Bash
metadata:
  filePattern:
    - "apps/web/**"
    - "**/providers.tsx"
    - "**/wagmi*"
    - "**/wallet*"
    - "**/deposit*"
    - "**/withdraw*"
    - "**/games/**"
    - "**/useDeposit*"
    - "**/useWithdraw*"
    - "**/usePlayerBalance*"
    - "**/useDuel*"
    - "**/useWebSocket*"
  bashPattern:
    - "tanto"
    - "wagmi"
    - "siwe"
    - "@sky-mavis"
  priority: 80
---

## Context Economy

> **Lazy-load rule**: Do NOT read sub-files in this skill directory upfront. Only load them when the specific topic is needed:
> - `references/tanto-widget-setup.md` — load only when setting up or troubleshooting the Tanto Widget / wallet provider configuration
> - `references/wagmi-contract-patterns.md` — load only when implementing on-chain reads, writes, or event watchers with Wagmi
>
> Reading all sub-files eagerly wastes context tokens and degrades response quality.

# Frontend Web3 — CryptoDuels

Wallet connection, USDC flows, on-chain reads, WS client, game plugins, and transaction UX for Ronin.

> **Wagmi v3 released**: Breaking changes from v2. See §14 for migration notes. tanto-widget is still on Wagmi v2 — do NOT upgrade wagmi ahead of tanto-widget support.

**Complementary skills (do NOT duplicate):**
- `shadcn-ui` → UI components, theming
- `next-best-practices` → RSC, async APIs, App Router
- `money-decimal-handling` → BigInt, parseUnits, formatUnits, fee math
- `ws-protocol` → WS server-side, SIWE server verification
- `tailwind-v4-shadcn` → CSS framework

---

## 1. Provider Architecture

```
layout.tsx (Server Component)
└── Providers ('use client')
    └── WagmiProvider (config)
        └── QueryClientProvider
            └── TantoProvider (clientId, initialChainId)
                └── {children}
```

- `getDefaultConfig()` from `@sky-mavis/tanto-widget` — creates Wagmi config with Ronin chains
- Chains: `ronin` (2020) + `saigon` (202601) from `viem/chains`
- `keylessWalletConfig` enables Waypoint (social login)
- `walletConnectConfig` enables WalletConnect v2
- SSR hydration: `cookieToInitialState(wagmiConfig, headers().get("cookie"))`
- Next.js webpack fix required: `fs: false, net: false, tls: false` + externals

**Deep dive:** [references/tanto-widget-setup.md](references/tanto-widget-setup.md)

---

## 2. Wallet Connection

### Drop-in Button
```tsx
import { TantoConnectButton } from "@sky-mavis/tanto-widget";
// Handles all wallet types: Ronin Wallet, Waypoint, WalletConnect
<TantoConnectButton label="Connect Wallet" />
```

### Custom Button
```tsx
"use client";
import { useAccount, useConnect, useDisconnect } from "wagmi";
import { useRnsName } from "@sky-mavis/tanto-widget";

export function WalletButton() {
  const { address, isConnected } = useAccount();
  const { data: rnsName } = useRnsName({ address });
  const { disconnect } = useDisconnect();

  if (!isConnected) return <TantoConnectButton label="Connect Wallet" />;
  return (
    <button onClick={() => disconnect()}>
      {rnsName ?? `${address?.slice(0, 6)}...${address?.slice(-4)}`}
    </button>
  );
}
```

### Chain Switching
```tsx
import { useSwitchChain } from "wagmi";
const { switchChain } = useSwitchChain();
// If user is on wrong chain:
switchChain({ chainId: 2020 }); // Ronin mainnet
```

---

## 3. USDC Deposit Flow (2-Step: Approve + Deposit)

```typescript
import { useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { parseUnits } from "viem";
import { erc20Abi } from "viem";

type DepositStep = "idle" | "approving" | "depositing" | "confirming" | "done" | "error";

export function useDeposit() {
  const [step, setStep] = useState<DepositStep>("idle");
  const { writeContractAsync } = useWriteContract();

  async function deposit(amount: string) {
    const parsedAmount = parseUnits(amount, 6);
    setStep("approving");
    try {
      // Step 1: Exact approval — NEVER MaxUint256
      const approveTx = await writeContractAsync({
        address: USDC_ADDRESS,
        abi: erc20Abi,
        functionName: "approve",
        args: [VAULT_ADDRESS, parsedAmount],
      });
      await waitForTransactionReceipt(wagmiConfig, { hash: approveTx });

      // Step 2: Deposit
      setStep("depositing");
      const depositTx = await writeContractAsync({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: "deposit",
        args: [parsedAmount],
      });

      setStep("confirming");
      await waitForTransactionReceipt(wagmiConfig, { hash: depositTx });
      setStep("done");
    } catch (err) {
      setStep("error");
    }
  }

  return { deposit, step };
}
```

**Rules:**
- ALWAYS exact approval: `parseUnits(amount, 6)`, NEVER `MaxUint256`
- Show 2 steps in UI: "Approving USDC..." → "Depositing..."
- Verify balance on-chain after: `useReadContract({ functionName: "balances" })`
- See `money-decimal-handling` skill for BigInt math

---

## 4. Withdraw Flow (1-Step)

```typescript
export function useWithdraw() {
  const { writeContractAsync } = useWriteContract();

  async function withdraw(amount: string) {
    const hash = await writeContractAsync({
      address: VAULT_ADDRESS,
      abi: vaultAbi,
      functionName: "withdraw",
      args: [parseUnits(amount, 6)],
    });
    await waitForTransactionReceipt(wagmiConfig, { hash });
  }

  return { withdraw };
}
```

- `withdraw()` NEVER pauses (contract invariant)
- Confirm with `waitForTransactionReceipt`

---

## 5. On-Chain Reads

```typescript
import { useReadContract } from "wagmi";
import { formatUnits } from "viem";

// Player balance
const { data: balance } = useReadContract({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  functionName: "balances",
  args: [userAddress],
  query: { enabled: !!userAddress, refetchInterval: 10_000 },
});
// balance is bigint — formatUnits(balance, 6) for display only

// Tier config
const { data: tier } = useReadContract({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  functionName: "tiers",
  args: [tierId],
});

// In-duel check
const { data: inDuel } = useReadContract({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  functionName: "inDuel",
  args: [userAddress],
});
```

- All return `bigint` — use `formatUnits(balance, 6)` only for display
- Configure `refetchInterval` on balance for auto-refresh

**Deep dive:** [references/wagmi-contract-patterns.md](references/wagmi-contract-patterns.md)

---

## 6. Event Watching (On-Chain Verification)

```typescript
import { useWatchContractEvent } from "wagmi";

useWatchContractEvent({
  address: VAULT_ADDRESS,
  abi: vaultAbi,
  eventName: "DuelResolved",
  enabled: !!activeDuelId,
  onLogs: (logs) => {
    const match = logs.find((l) => l.args.duelId === activeDuelId);
    if (match) {
      const { winner, prize, seed } = match.args;
      // Cross-validate against WS result
    }
  },
});
```

**Critical rule:** Verify duel result against on-chain `DuelResolved` event, NOT only the WS message.

---

## 7. WebSocket Client + SIWE (Client-Side)

```typescript
import { SiweMessage } from "siwe";
import { useSignMessage, useAccount } from "wagmi";

function useWebSocket(url: string) {
  const { address, chainId } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!address) return;
    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onmessage = async (event) => {
      const msg = JSON.parse(event.data);

      if (msg.type === "nonce") {
        // Build SIWE message
        const siweMessage = new SiweMessage({
          domain: window.location.host,
          address,
          chainId: chainId ?? 2020,
          uri: url,
          version: "1",
          statement: "Sign in to CryptoDuels",
          nonce: msg.nonce,
        });

        const messageStr = siweMessage.prepareMessage();
        const signature = await signMessageAsync({ message: messageStr });

        ws.send(JSON.stringify({
          type: "auth",
          message: messageStr,
          signature,
        }));
      }
    };

    return () => ws.close();
  }, [address, url]);

  return wsRef;
}
```

- Use `useSignMessage` from Wagmi to sign SIWE
- Reconnection with exponential backoff + jitter (see `ws-protocol` skill §Reconnect)
- Do NOT maintain on-chain event subscriptions from frontend — all via backend worker

---

## 8. Game Plugin System

```typescript
// apps/web/src/games/types.ts
interface GamePlugin {
  id: number;           // MUST match contract gameType (0=CoinFlip, 1=Dice, 2=HigherLower)
  name: string;
  description: string;
  icon: React.ComponentType;
  rules: string;
  Animation: React.ComponentType<GameAnimationProps>;
  interpretResult: (seed: bigint) => GameResult;
}

interface GameAnimationProps {
  seed: bigint;
  winner: `0x${string}`;
  player1: `0x${string}`;
  player2: `0x${string}`;
  onComplete: () => void;
}

interface GameResult {
  player1Value: string;   // Display value ("Heads", "4", "72")
  player2Value: string;
  winnerId: 1 | 2;
}
```

### Plugin Registry
```typescript
// apps/web/src/games/registry.ts
import { coinFlip } from "./coin-flip/config";
import { dice } from "./dice/config";
import { higherLower } from "./higher-lower/config";

export const games: Record<number, GamePlugin> = {
  0: coinFlip,
  1: dice,
  2: higherLower,
};
```

### interpretResult Logic (Mirrors On-Chain)
```typescript
// CoinFlip (gameType 0)
interpretResult: (seed: bigint) => ({
  player1Value: seed % 2n === 0n ? "Heads" : "Tails",
  player2Value: seed % 2n === 0n ? "Tails" : "Heads",
  winnerId: seed % 2n === 0n ? 1 : 2,
});

// Dice (gameType 1)
interpretResult: (seed: bigint) => {
  const p1 = Number(seed % 6n) + 1;
  const p2 = Number((seed >> 8n) % 6n) + 1;
  const tiebreak = Number((seed >> 16n) % 2n);
  return {
    player1Value: String(p1),
    player2Value: String(p2),
    winnerId: p1 > p2 ? 1 : p1 < p2 ? 2 : tiebreak === 0 ? 1 : 2,
  };
};

// HigherLower (gameType 2)
interpretResult: (seed: bigint) => {
  const p1 = Number(seed % 100n) + 1;
  const p2 = Number((seed >> 8n) % 100n) + 1;
  const tiebreak = Number((seed >> 16n) % 2n);
  return {
    player1Value: String(p1),
    player2Value: String(p2),
    winnerId: p1 > p2 ? 1 : p1 < p2 ? 2 : tiebreak === 0 ? 1 : 2,
  };
};
```

`interpretResult` is for **display only** — the contract determines the actual winner.

---

## 9. Transaction UX Patterns

| State | UI | Duration |
|-------|-----|----------|
| Pending signature | "Confirm in wallet..." + wallet icon | User action |
| Broadcasting | "Sending transaction..." + spinner | ~1s |
| Confirming | "Waiting for confirmation..." + block animation | ~3-6s (Ronin) |
| Confirmed | Success toast/checkmark | Instant |
| Failed | Error message + retry button | Instant |

**Ronin timing:** ~3s blocks, ~6s finality, ~8-9s total duel (VRF callback).

**cancelDuel UX:** Show countdown timer from `duel.createdBlock + 100 blocks` (~5 min). Either player can cancel after timeout.

### Transaction Receipt Pattern
```typescript
const { data: hash, writeContract } = useWriteContract();
const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });

// writeContract.isPending → "Confirm in wallet..."
// hash && isConfirming → "Waiting for confirmation..."
// isSuccess → "Transaction confirmed!"
```

---

## 10. Gas Estimation (EIP-1559 on Ronin)

```typescript
import { useEstimateFeesPerGas } from "wagmi";

const { data: fees } = useEstimateFeesPerGas({ chainId: 2020 });
// fees?.maxFeePerGas — total fee per gas
// fees?.maxPriorityFeePerGas — priority tip
```

- NEVER hardcode 20 gwei — Ronin gas floor is 20 gwei + dynamic basefee
- Wagmi handles gas estimation automatically in `useWriteContract`
- Only show gas estimate in UI if user requests it

---

## 11. Ronin-Specific Frontend Gotchas

1. **Waypoint Trial Mode**: Max 200 users, 50 RON total. Request upgrade at creation
2. **Trusted Domain**: Register in Ronin Ecosystem Projects GitHub repo — without this, users see "Unverified" warning
3. **RNS**: `useRnsName()` built into Tanto Widget, no extra library needed
4. **Fiat on-ramp**: `@sky-mavis/waypoint/deposit` — Transak/Moonpay/Ramp. Address prefix `ronin:` for Ramp
5. **Gas sponsoring**: Contact Ronin for $20k grant — config only, no frontend code
6. **CSP headers**: WalletConnect + Waypoint need CSP exceptions in Next.js config
7. **Next.js webpack fix**: `fs: false, net: false, tls: false` + externals for WalletConnect
8. **L2 migration**: OP Stack Q1-Q2 2026 — chain ID stays 2020, adds L1 data fee
9. **RPC limits**: 100 req/s public, dedicated provider for production
10. **BigInt to JSON**: `JSON.stringify` throws on BigInt — always convert to string first

---

## 12. Anti-Patterns

| Anti-Pattern | Correct |
|-------------|---------|
| `approve(MaxUint256)` (unlimited) | `approve(exactAmount)` — exact per deposit |
| Trust WS data for result | Verify against `DuelResolved` on-chain event |
| `number` for USDC amounts | `BigInt` always, `formatUnits` only for display |
| Event subscriptions from frontend | All via backend worker (RPC limit 100 subs/day) |
| Hardcode gas 20 gwei | `useEstimateFeesPerGas` or let Wagmi auto-estimate |
| `useEffect` to init WS | Custom hook `useWebSocket` with cleanup + reconnect |
| Render balance unformatted | `formatUnits(balance, 6)` + show max 2 decimals |
| `JSON.stringify(bigintValue)` | Convert to string first: `balance.toString()` |
| Upgrade wagmi to v3 | Pin to wagmi v2.x — tanto-widget requires v2. v3 renames hooks and changes connectors API. |

---

## 14. Wagmi v3 & Viem v2 Updates (2025–2026)

### Wagmi v3 (DO NOT upgrade yet — wait for tanto-widget support)

tanto-widget (`@sky-mavis/tanto-widget`) runs on Wagmi v2. Pin `"wagmi": "^2"` in `package.json`.

Key v3 renames/removals for future migration:
- `useConnect().connectors` → `useConnectors()` hook
- `useDisconnect().connectors` → `useConnections()` + map `.connector`
- `useSwitchChain().chains` → `useChains()`
- `useAccount` → `useConnection`, `useAccountEffect` → `useConnectionEffect`
- Custom mutate names → `mutate`/`mutateAsync` (TanStack Query alignment)
- TypeScript minimum: 5.7.3 (was 5.0.4)

### Viem v2 (current: 2.47.x) — Key Updates

- **`getBalance` multicall batching**: Enable `batch: { multicall: true }` on `createPublicClient` to batch `eth_call` requests — reduces Ronin RPC usage (100 req/s / 140k/day limit).
- **`call`/`estimateGas` default to `pending` block**: Fine for CryptoDuels.
- **`parseEventLogs` RpcLog normalization**: Fixed — use for `DuelResolved` log parsing.

```typescript
const client = createPublicClient({
  chain: ronin,
  transport: http(),
  batch: { multicall: true }, // batches multiple eth_call into one
});
```

## 13. Reference Map

| Reference | Content | When to read |
|-----------|---------|-------------|
| [references/tanto-widget-setup.md](references/tanto-widget-setup.md) | Provider tree, config, SSR, theming, webpack fix | Setting up wallet |
| [references/wagmi-contract-patterns.md](references/wagmi-contract-patterns.md) | Full hooks with types and error handling | Writing contract calls |
| `money-decimal-handling` skill | BigInt, parseUnits, formatUnits, fee math | Any USDC calculation |
| `ws-protocol` skill | WS server-side, SIWE server verification, reconnect | Integrating WS |
| `docs/SPEC.md` §7 | Frontend spec, pages, routing | General reference |
| `docs/RONIN.md` | Ecosystem, addresses, SDKs | Ronin-specific config |
| `docs/GAMES.md` | Game logic, seed-to-result | Game plugins |
