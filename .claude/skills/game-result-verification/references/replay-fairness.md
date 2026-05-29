# Replay Data Model & Fairness Disclosure UX — Reference

Detailed implementation guidance for duel replay history and public fairness verification. Load only when implementing these features.

---

## Replay Data Model — Full Details

### DuelReplay Type

```typescript
// packages/shared/types/replay.ts
import { type Address } from "viem";

export interface DuelReplay {
  duelId: `0x${string}`;
  gameType: number;
  players: [Address, Address];
  seed: bigint;
  blockNumber: bigint;
  txHash: `0x${string}`;
  winner: Address;
  prize: bigint;           // USDC 6 decimals
  fee: bigint;             // USDC 6 decimals
  timestamp: number;       // unix seconds
}

/** Serializable version for JSON transport (BigInt → string) */
export interface DuelReplaySerialized {
  duelId: string;
  gameType: number;
  players: [string, string];
  seed: string;
  blockNumber: string;
  txHash: string;
  winner: string;
  prize: string;
  fee: string;
  timestamp: number;
}

export function serializeReplay(r: DuelReplay): DuelReplaySerialized {
  return {
    ...r,
    seed: r.seed.toString(),
    blockNumber: r.blockNumber.toString(),
    prize: r.prize.toString(),
    fee: r.fee.toString(),
  };
}
```

### Mapping DuelResolved Log to DuelReplay

```typescript
import { type Log, decodeEventLog } from "viem";
import { DUEL_RESOLVED_ABI } from "@/contracts/abi";

function mapLogToReplay(log: Log): DuelReplay {
  const decoded = decodeEventLog({
    abi: [DUEL_RESOLVED_ABI],
    data: log.data,
    topics: log.topics,
  });

  return {
    duelId: decoded.args.duelId,
    gameType: decoded.args.gameType,   // emitted by DuelResolved (uint8)
    players: ["0x0", "0x0"],           // NOT emitted — join from DuelCreated
    seed: decoded.args.seed,
    blockNumber: log.blockNumber!,
    txHash: log.transactionHash!,
    winner: decoded.args.winner,
    prize: decoded.args.prize,
    fee: decoded.args.fee,
    timestamp: 0, // Fetch from block.timestamp via getBlock
  };
}
```

> **Tip:** If you already have a `PublicClient`, prefer `getContractEvents` over raw `getLogs` +
> `decodeEventLog` — it delivers typed `args` with no manual decoding. For receipt logs (e.g.
> after `waitForTransactionReceipt`), use `parseEventLogs({ abi: vaultAbi, logs: receipt.logs })`
> to batch-decode all events at once.

**Note:** `DuelResolved` emits `gameType` directly — no need to join with `DuelCreated` for that field. Only `players` (player1/player2 addresses) are absent from `DuelResolved` and must be correlated via `DuelCreated(duelId, player1, player2, ...)`. In a subgraph, this is handled by entity relationships. For on-demand fetching, query both events.

### Chunked getLogs for Ronin

Ronin RPC limits `getLogs` to **200 blocks per request**. Exceeding this returns an error.

```typescript
const RONIN_LOG_CHUNK = 200n;

async function fetchAllDuelResolved(
  client: PublicClient,
  vaultAddress: Address,
  fromBlock: bigint,
  toBlock: bigint,
): Promise<Log[]> {
  const allLogs: Log[] = [];

  for (let start = fromBlock; start <= toBlock; start += RONIN_LOG_CHUNK) {
    const end = start + RONIN_LOG_CHUNK - 1n > toBlock
      ? toBlock
      : start + RONIN_LOG_CHUNK - 1n;

    const logs = await client.getLogs({
      address: vaultAddress,
      event: DUEL_RESOLVED_EVENT,
      fromBlock: start,
      toBlock: end,
    });

    allLogs.push(...logs);

    // Respect Ronin HTTP rate limit (100 req/s)
    // In practice, add a small delay for large ranges
    if (toBlock - fromBlock > 10_000n) {
      await new Promise((r) => setTimeout(r, 50));
    }
  }

  return allLogs;
}
```

### The Graph Subgraph Schema

For production history pages with pagination and filtering:

```graphql
# subgraph/schema.graphql

type Duel @entity {
  id: Bytes!                  # duelId (bytes32)
  gameType: Int!
  creator: Bytes!             # from DuelCreated
  challenger: Bytes!          # from DuelCreated
  entryAmount: BigInt!        # from DuelCreated
  seed: BigInt!               # from DuelResolved
  winner: Bytes!              # from DuelResolved
  prize: BigInt!              # from DuelResolved
  fee: BigInt!                # from DuelResolved
  resolvedAt: BigInt!         # block.timestamp
  resolvedBlock: BigInt!      # block.number
  resolvedTxHash: Bytes!      # transaction hash
  createdAt: BigInt!          # block.timestamp of DuelCreated
}

type PlayerStats @entity {
  id: Bytes!                  # player address
  totalDuels: Int!
  wins: Int!
  losses: Int!
  totalWon: BigInt!           # sum of prizes
  totalLost: BigInt!          # sum of entry fees for losses
}
```

### Local DB Alternative (Worker)

If using the backend worker for indexing instead of The Graph:

```typescript
// SQL schema (PostgreSQL or SQLite)
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS duel_history (
    duel_id       TEXT PRIMARY KEY,
    game_type     INTEGER NOT NULL,
    creator       TEXT NOT NULL,
    challenger    TEXT NOT NULL,
    entry_amount  TEXT NOT NULL,  -- BigInt as string
    seed          TEXT NOT NULL,  -- BigInt as string
    winner        TEXT NOT NULL,
    prize         TEXT NOT NULL,
    fee           TEXT NOT NULL,
    resolved_at   INTEGER NOT NULL,
    resolved_block INTEGER NOT NULL,
    resolved_tx   TEXT NOT NULL,
    created_at    INTEGER NOT NULL
  );

  CREATE INDEX idx_duel_player ON duel_history(creator);
  CREATE INDEX idx_duel_challenger ON duel_history(challenger);
  CREATE INDEX idx_duel_resolved ON duel_history(resolved_at DESC);
`;
```

---

## Fairness Disclosure UX — Full Spec

### Design Principles

1. **Zero-trust by default** — Every result links to its on-chain proof
2. **No authentication required** — Verification is public
3. **Reproducible** — Given seed + gameType, anyone recomputes the outcome
4. **Shareable** — Deep links to specific duel verifications

### Post-Duel Result Card

After every duel resolution, the result card includes:

```tsx
// apps/web/src/duels/result/DuelResultCard.tsx
import { Copy } from "@phosphor-icons/react/dist/ssr/Copy";
import { ArrowSquareOut } from "@phosphor-icons/react/dist/ssr/ArrowSquareOut";

interface VerificationFooterProps {
  txHash: `0x${string}`;
  duelId: `0x${string}`;
}

function VerificationFooter({ txHash, duelId }: VerificationFooterProps) {
  return (
    <div className="flex items-center gap-3 border-t border-border-subtle pt-3 mt-3">
      {/* Tx hash display */}
      <div className="flex items-center gap-1.5">
        <span className="text-xs text-muted-foreground font-mono">
          TX: {txHash.slice(0, 10)}...{txHash.slice(-8)}
        </span>
        <button
          onClick={() => navigator.clipboard.writeText(txHash)}
          className="p-1 hover:bg-surface-hover rounded"
          aria-label="Copiar hash de transaccion"
        >
          <Copy size={14} weight="light" />
        </button>
      </div>

      {/* Explorer link */}
      <a
        href={`https://explorer.roninchain.com/tx/${txHash}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-1 text-xs text-accent hover:underline"
      >
        Verificar en Ronin Explorer
        <ArrowSquareOut size={12} weight="light" />
      </a>

      {/* Verify page link */}
      <a
        href={`/verify?duel=${duelId}`}
        className="text-xs text-muted-foreground hover:text-foreground"
      >
        Verificar resultado
      </a>
    </div>
  );
}
```

### Standalone `/verify` Page

Route: `apps/web/src/app/verify/page.tsx`

**Flow:**
1. URL: `/verify` (manual entry) or `/verify?duel=0x...` (deep link)
2. If no `duel` param, show input field for duelId
3. On submit or on load with param:
   a. Fetch `DuelResolved` event by duelId topic filter
   b. Fetch `DuelCreated` event by same duelId for gameType + players
   c. Run `interpretSeed(gameType, seed)` client-side
   d. Display full verification panel

**Page structure:**

```tsx
// apps/web/src/app/verify/page.tsx (Server Component wrapper)
import { VerifyDuelClient } from "@/duels/verify/VerifyDuelClient";

export const metadata = {
  title: "Verificar duelo — CryptoDuels",
  description: "Verifica de forma independiente el resultado de cualquier duelo en la blockchain Ronin.",
};

export default function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ duel?: string }>;
}) {
  return <VerifyDuelClient searchParams={searchParams} />;
}
```

**Client component displays:**

| Field | Source | Display |
|-------|--------|---------|
| Duel ID | URL param | Full hex, truncated with copy |
| Game type | DuelCreated event | "Cara o cruz" / "Dados" / "Mayor o menor" |
| Player 1 | DuelCreated event | Address (+ RNS name if available) |
| Player 2 | DuelCreated event | Address (+ RNS name if available) |
| VRF Seed | DuelResolved event | Full uint256 as hex, copy button |
| Computed result | `interpretSeed()` | Game-specific details (e.g., "Cara", rolls, values) |
| Winner | DuelResolved event | Address highlighted |
| Computed winner | `interpretSeed()` | Must match on-chain winner |
| Prize | DuelResolved event | Formatted USDC |
| Fee | DuelResolved event | Formatted USDC |
| Block | DuelResolved event | Block number, link to explorer |
| Transaction | DuelResolved event | Tx hash, link to explorer |

**Verification check:** If `interpretSeed()` winner matches DuelResolved winner, show green checkmark: "Resultado verificado: el seed VRF determina el ganador de forma determinista."

If mismatch (should never happen with correct contract): show red alert: "ALERTA: El resultado computado no coincide con el on-chain. Reportar a soporte."

### Shareable Links

After every duel, the result card offers a "Compartir" button that copies:
```
https://cryptoduels.gg/verify?duel=0x{duelId}
```

This URL works without authentication. Anyone clicking it sees the full verified result.

### SEO and Social Sharing

The `/verify` page uses dynamic metadata for shared links:

```typescript
// Generate og:title like "Duelo verificado — Cara o cruz — 10 USDC"
// This makes shared links informative on social media
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  // Fetch duel data server-side for metadata
  // Fallback to generic title if duel not found
}
```

### Error States

| Scenario | Display |
|----------|---------|
| Invalid duelId format | "ID de duelo invalido. Debe ser un hash de 32 bytes (0x...)." |
| Duel not found on-chain | "Duelo no encontrado. Puede que aun no se haya resuelto o el ID sea incorrecto." |
| RPC error | "Error al conectar con Ronin. Intenta de nuevo en unos segundos." |
| Duel created but not resolved | "Este duelo aun no se ha resuelto. Vuelve cuando se complete." |

### Accessibility

- All interactive elements have `aria-label`
- Verification result announced with `role="status" aria-live="polite"`
- Color is never the only indicator (checkmark + text for verified, X + text for error)
- Copy buttons provide toast feedback: "Hash copiado"
- Input field has associated label and placeholder with example format
