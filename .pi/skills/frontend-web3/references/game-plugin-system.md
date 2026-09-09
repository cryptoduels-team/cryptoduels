# Game Plugin System — Frontend Web3

Full game plugin implementation details. Load when implementing game plugins or `interpretResult` logic.

## GamePlugin Interface

```typescript
// apps/web/src/games/types.ts
interface GamePlugin {
  id: number;           // MUST match contract gameType (0=CoinFlip, 1=Dice, 2=HigherLower)
  name: string;
  description: string;
  icon: string;         // Phosphor icon name (Light variant), e.g. "CoinVertical"
  Animation: React.ComponentType<GameAnimationProps>;
  interpretResult: (seed: bigint, players: [string, string]) => GameResult;
}

interface GameAnimationProps {
  result: GameResult;
  onComplete: () => void;
}

interface GameResult {
  winnerId: string;       // Ethereum address of the winner
  loserId: string;        // Ethereum address of the loser
  winnerDisplay: string;  // e.g. "HEADS" / "6" / "78"
  loserDisplay: string;   // e.g. "TAILS" / "3" / "42"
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
// players = [player1Address, player2Address] from DuelCreated event
interpretResult: (seed: bigint, players: [string, string]) => {
  const isHeads = seed % 2n === 0n;
  return {
    winnerId: isHeads ? players[0] : players[1],
    loserId: isHeads ? players[1] : players[0],
    winnerDisplay: isHeads ? "HEADS" : "TAILS",
    loserDisplay: isHeads ? "TAILS" : "HEADS",
  };
};

// Dice (gameType 1)
interpretResult: (seed: bigint, players: [string, string]) => {
  const p1 = Number(seed % 6n) + 1;
  const p2 = Number((seed >> 8n) % 6n) + 1;
  const tiebreak = Number((seed >> 16n) % 2n);
  const p1Wins = p1 > p2 || (p1 === p2 && tiebreak === 0);
  return {
    winnerId: p1Wins ? players[0] : players[1],
    loserId: p1Wins ? players[1] : players[0],
    winnerDisplay: String(p1Wins ? p1 : p2),
    loserDisplay: String(p1Wins ? p2 : p1),
  };
};

// HigherLower (gameType 2)
interpretResult: (seed: bigint, players: [string, string]) => {
  const p1 = Number(seed % 100n) + 1;
  const p2 = Number((seed >> 8n) % 100n) + 1;
  const tiebreak = Number((seed >> 16n) % 2n);
  const p1Wins = p1 > p2 || (p1 === p2 && tiebreak === 0);
  return {
    winnerId: p1Wins ? players[0] : players[1],
    loserId: p1Wins ? players[1] : players[0],
    winnerDisplay: String(p1Wins ? p1 : p2),
    loserDisplay: String(p1Wins ? p2 : p1),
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
