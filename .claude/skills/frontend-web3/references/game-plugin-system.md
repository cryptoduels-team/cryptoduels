# Game Plugin System — Frontend Web3

Full game plugin implementation details. Load when implementing game plugins or `interpretResult` logic.

## GamePlugin Interface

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

## Plugin Registry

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

## interpretResult Logic (Mirrors On-Chain)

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

## WebSocket Client + SIWE (Client-Side)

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
