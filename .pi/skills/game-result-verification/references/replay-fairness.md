# Replay Data Model & Fairness Disclosure — Reference

Detailed implementation guidance for duel replay history and public fairness verification. Load only when implementing these features.

---

## Replay Data Model — Full Details

### DuelReplay Type

The `DuelReplay` type (defined in `packages/shared/types/replay.ts`) captures a resolved duel with typed fields: `duelId`, `gameType`, `players` (pair of addresses), `seed`, `blockNumber`, `txHash`, `winner`, `prize` (USDC 6 decimals), `fee` (USDC 6 decimals), and `timestamp` (unix seconds). A serialized variant exists for JSON transport, converting all BigInt fields to strings.

### Mapping DuelResolved Log to DuelReplay

The `mapLogToReplay` function (in the same module) decodes a `DuelResolved` log via `decodeEventLog` and maps its args to the `DuelReplay` type. **Note:** `DuelResolved` does not emit `gameType` or `players`. To build a complete replay, correlate with `DuelCreated` events on the same `duelId`. In a subgraph, this is handled by entity relationships; for on-demand fetching, query both events.

### Chunked getLogs for Ronin

Ronin RPC limits `getLogs` to **200 blocks per request**. At the current `viem 2.57.16` pin you chunk that loop yourself at 200-block boundaries and add a small delay for large ranges (>10,000 blocks) to respect Ronin's HTTP rate limit (100 req/s).

From viem 2.57.18 up, that hand-rolled loop is obsolete: pass `blockRange` to `getContractEvents`/`getLogs`, or use `iterateLogs`, and viem pages the range and splits the pages an RPC provider rejects ([viem@2.57.18 release](https://github.com/wevm/viem/releases/tag/viem%402.57.18)). viem's paging is sequential but not throttled, so keep the inter-page delay for very large ranges.

> Not adopted in the repo: `apps/web/src/duels/` calls `getContractEvents` without `blockRange` and the pin is 2.57.16, so the API is not even available yet. Reach for it when the pin moves.

### The Graph Subgraph Schema

For production history pages with pagination and filtering: the subgraph schema defines a `Duel` entity (with `id`, `gameType`, `creator`, `challenger`, `entryAmount`, `seed`, `winner`, `prize`, `fee`, `resolvedAt`, `resolvedBlock`, `resolvedTxHash`, `createdAt`) and a `PlayerStats` entity (aggregating `totalDuels`, `wins`, `losses`, `totalWon`, `totalLost`). The subgraph schema lives in `subgraph/schema.graphql` of the deployed subgraph project.

### Local DB Alternative (Worker)

If using the backend worker for indexing instead of The Graph: a PostgreSQL (or SQLite) table `duel_history` with indexed columns on `creator`, `challenger`, and `resolved_at` provides equivalent storage. All BigInt fields are stored as TEXT (string).

---

## Fairness Disclosure UX — Full Spec

### Design Principles

1. **Zero-trust by default** — Every result links to its on-chain proof
2. **No authentication required** — Verification is public
3. **Reproducible** — Given seed + gameType, anyone recomputes the outcome
4. **Shareable** — Deep links to specific duel verifications

### Post-Duel Result Card

After every duel resolution, the result card includes a verification footer (component in `apps/web/src/duels/result/DuelResultCard.tsx`) with:
- Truncated tx hash with a copy button (`navigator.clipboard.writeText`)
- A link to the Ronin Explorer (`https://explorer.roninchain.com/tx/{txHash}`)
- A link to the standalone `/verify?duel={duelId}` page

### Standalone /verify Page

Route: `apps/web/src/app/verify/page.tsx` (Server Component wrapper) → `apps/web/src/duels/verify/VerifyDuelClient.tsx` (client component).

**Flow:**
1. URL: `/verify` (manual entry) or `/verify?duel=0x...` (deep link)
2. If no `duel` param, show input field for duelId
3. On submit or on load with param:
   a. Fetch `DuelResolved` event by duelId topic filter
   b. Fetch `DuelCreated` event by same duelId for gameType + players
   c. Run `interpretSeed(gameType, seed)` client-side
   d. Display full verification panel

**Page structure fields** (from on-chain events):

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

The `/verify` page uses dynamic metadata for shared links. The server component calls `generateMetadata` which fetches duel data server-side to generate `og:title` (e.g., "Duelo verificado — Cara o cruz — 10 USDC").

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