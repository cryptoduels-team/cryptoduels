# Ejemplos de código EDA — Worker de CryptoDuels

Implementaciones de referencia. Copiar y adaptar; revisar siempre contra el código real antes de usar.

**Stack real**: viem para Ronin, `TypedEventBus` sobre `node:events`, nombres de evento PascalCase.

---

## 1. `infra/event-bus.ts` — Bus de dominio

El bus ya está implementado. No reinventar. Ver el fuente en
`apps/worker/src/infra/event-bus.ts`. A continuación, los fragmentos
más relevantes como referencia.

```typescript
// apps/worker/src/infra/event-bus.ts
import { EventEmitter } from 'node:events';

export interface DomainEvents {
  DuelCreated:             { duelId: string; player1: `0x${string}`; player2: `0x${string}`; gameType: GameType; entryAmount: string; txHash: string; };
  DuelResolved:            { duelId: string; winner: `0x${string}`; loser: `0x${string}`; prize: string; seed: string; gameType: GameType; txHash: string; };
  DuelCancelled:           { duelId: string; player: `0x${string}`; txHash: string; };
  PlayerMatched:           { player1: `0x${string}`; player2: `0x${string}`; tierId: number; gameType: GameType; player1WaitMs: number; player2WaitMs: number; };
  MatchmakingUpdated:      { tierId: number; gameType: GameType | undefined; queueDepth: number; };
  BalanceChanged:          { address: `0x${string}`; type: 'deposit' | 'withdrawal'; amount: string; txHash: string; };
  PlayerConnectionChanged: { address: `0x${string}`; connected: boolean; };
  ChessGameEnded:          { duelId: bigint; winner: `0x${string}` | null; reason: ChessEndReason; replayLog: ReplayEntry[]; };
  CompensationEscalation:  { player: `0x${string}`; error: string; step: string; };
  VrfTimeout:              { duelId: string; player1: `0x${string}`; player2: `0x${string}`; createdAt: number; ageMs: number; onChainStatus: 'ACTIVE' | 'RESOLVED' | 'CANCELLED'; };
}

export type DomainEventName = keyof DomainEvents;
export type DomainEventHandler<E extends DomainEventName> = (payload: DomainEvents[E]) => void;

export class TypedEventBus {
  private readonly emitter = new EventEmitter();

  constructor() { this.emitter.setMaxListeners(50); }

  on<E extends DomainEventName>(event: E, handler: DomainEventHandler<E>): () => void {
    this.emitter.on(event, handler as (...args: unknown[]) => void);
    return () => this.emitter.off(event, handler as (...args: unknown[]) => void);
  }

  once<E extends DomainEventName>(event: E, handler: DomainEventHandler<E>): void {
    this.emitter.once(event, handler as (...args: unknown[]) => void);
  }

  /** Despacha a todos los suscriptores. Errores por suscriptor no detienen el loop. */
  emit<E extends DomainEventName>(event: E, payload: DomainEvents[E]): void {
    const listeners = this.emitter.rawListeners(event);
    if (listeners.length === 0) { logger.debug('bus:no_listeners', { event }); return; }

    for (const listener of listeners) {
      try {
        const result = (listener as (p: DomainEvents[E]) => unknown)(payload);
        if (result != null && typeof (result as Promise<unknown>).catch === 'function') {
          (result as Promise<unknown>).catch((err: unknown) => {
            logger.error('bus:async_subscriber_error', { event, error: err instanceof Error ? err.message : String(err) });
          });
        }
      } catch (err) {
        logger.error('bus:subscriber_error', { event, error: err instanceof Error ? err.message : String(err) });
      }
    }
  }

  removeAllListeners(): void { this.emitter.removeAllListeners(); }
  listenerCount(event: DomainEventName): number { return this.emitter.listenerCount(event); }
}
```

Reglas clave:
- `rawListeners()` en lugar de `emitter.emit()` → aislamiento de error por suscriptor.
- Rechazos async se capturan con `.catch()` — no se convierten en unhandled rejections.
- El bus es **dependencia opcional** en `EventProcessor` (`bus?: TypedEventBus`). Usar siempre `bus?.emit(...)`.

---

## 2. `events/types.ts` — Tipos de args on-chain

```typescript
// apps/worker/src/events/types.ts
export interface DuelCreatedArgs {
  readonly duelId: bigint;
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly gameType: number;
  readonly tierId: number;
  readonly entryAmount: bigint;
}

export interface DuelResolvedArgs {
  readonly duelId: bigint;
  readonly winner: `0x${string}`;
  readonly seed: bigint;
  readonly gameType: number;
  readonly prize: bigint;
  readonly fee: bigint;
}

export interface DepositedArgs { readonly player: `0x${string}`; readonly amount: bigint; }
export interface WithdrawnArgs  { readonly player: `0x${string}`; readonly amount: bigint; }
export interface DuelCancelledArgs { readonly duelId: bigint; }
```

`bigint` nativo de viem. Sin `BigNumber`.

---

## 3. `events/processor.ts` — Bridge blockchain → bus

La pieza clave del sistema. Recibe `viem` `Log[]` del listener, decodifica
con `decodeEventLog` y emite en `TypedEventBus`.

```typescript
// apps/worker/src/events/processor.ts (fragmento)
import { decodeEventLog } from 'viem';
import type { Log, PublicClient } from 'viem';
import { vaultAbi } from '../operator/abi.js';
import type { TypedEventBus } from '../infra/event-bus.js';

const MAX_PROCESSED_EVENTS = 10_000;

export class EventProcessor {
  private readonly processedEvents = new Set<string>();

  constructor(
    private readonly duelState: DuelStateManager,
    private readonly sessions: SessionManager,
    private readonly matchmaking: IMatchmakingQueue,
    private readonly bus?: TypedEventBus,         // opcional — siempre bus?.emit()
    private readonly publicClient?: PublicClient,
    private readonly vaultAddress?: `0x${string}`,
    private readonly deliveryManager?: DeliveryManager,
    private readonly chessGameManager?: ChessGameManager,
  ) {}

  async processLogs(logs: Log[]): Promise<void> {
    for (const log of logs) {
      try {
        await this.processLog(log);
      } catch (err) {
        // Eliminar del set de dedup para que pueda reintentarse
        this.processedEvents.delete(`${log.transactionHash}:${log.logIndex}`);
        logger.error('events:process_log_failed', { txHash: log.transactionHash, error: String(err) });
      }
    }
  }

  private async processLog(log: Log): Promise<void> {
    // Deduplicación por txHash + logIndex
    const eventKey = `${log.transactionHash}:${log.logIndex}`;
    if (this.processedEvents.has(eventKey)) return;
    this.processedEvents.add(eventKey);

    // Limpiar set si crece demasiado (evita memory leak)
    if (this.processedEvents.size > MAX_PROCESSED_EVENTS) {
      const entries = Array.from(this.processedEvents);
      for (const key of entries.slice(0, entries.length - MAX_PROCESSED_EVENTS / 2)) {
        this.processedEvents.delete(key);
      }
    }

    // Decodificar con viem — NOT ethers.Interface.parseLog
    let decoded: { eventName: string; args: unknown };
    try {
      decoded = decodeEventLog({
        abi: vaultAbi,
        data: log.data,
        topics: log.topics,
      }) as unknown as { eventName: string; args: unknown };
    } catch {
      logger.warn('events:decode_failed', { txHash: log.transactionHash, logIndex: log.logIndex });
      return;
    }

    const args = decoded.args as Record<string, unknown>;

    switch (decoded.eventName) {
      case 'DuelCreated':
        await this.handleDuelCreated(args as unknown as DuelCreatedArgs, log);
        break;
      case 'DuelResolved':
        await this.handleDuelResolved(args as unknown as DuelResolvedArgs, log);
        break;
      case 'DuelCancelled':
        await this.handleDuelCancelled(args as unknown as DuelCancelledArgs, log);
        break;
      case 'Deposited':
        this.handleDeposited(args as unknown as DepositedArgs, log);
        break;
      case 'Withdrawn':
        this.handleWithdrawn(args as unknown as WithdrawnArgs, log);
        break;
    }
  }

  private async handleDuelResolved(args: DuelResolvedArgs, log: Log): Promise<void> {
    const duelId = args.duelId.toString();
    const winner = args.winner.toLowerCase() as `0x${string}`;
    const duel = this.duelState.getDuel(duelId);
    this.duelState.resolveDuel(duelId, winner, args.seed);

    if (duel) {
      await this.matchmaking.clearDuel(duel.player1);
      await this.matchmaking.clearDuel(duel.player2);

      // bus es dep. opcional — siempre ?.emit
      this.bus?.emit('DuelResolved', {
        duelId,
        winner,
        loser: duel.player1 === winner ? duel.player2 : duel.player1,
        prize: args.prize.toString(),
        seed:  args.seed.toString(),
        gameType: toGameType(args.gameType),
        txHash: log.transactionHash ?? '',
      });
    }
  }

  private handleDeposited(args: DepositedArgs, log: Log): void {
    const player = args.player.toLowerCase() as `0x${string}`;
    // Deposited y Withdrawn se unifican en BalanceChanged en el bus
    this.bus?.emit('BalanceChanged', {
      address: player,
      type: 'deposit',
      amount: args.amount.toString(),
      txHash: log.transactionHash ?? '',
    });
  }

  private handleWithdrawn(args: WithdrawnArgs, log: Log): void {
    const player = args.player.toLowerCase() as `0x${string}`;
    this.bus?.emit('BalanceChanged', {
      address: player,
      type: 'withdrawal',
      amount: args.amount.toString(),
      txHash: log.transactionHash ?? '',
    });
  }
}
```

Reglas del bridge:
- Convertir todos los `bigint` a `string` antes de emitir (seguridad de serialización JSON).
- Normalizar direcciones a `.toLowerCase()`.
- `Deposited` y `Withdrawn` on-chain → `BalanceChanged` en el bus (con `type: 'deposit' | 'withdrawal'`).
- Nunca emitir un evento parcialmente construido.
- Usar **viem** (`decodeEventLog`) — NO `ethers.Interface.parseLog`, NO `contract.on()`.

---

## 4. `events/listener.ts` — Listener on-chain (viem)

```typescript
// apps/worker/src/events/listener.ts (fragmento clave)
import type { Log, PublicClient } from 'viem';
import { vaultAbi } from '../operator/abi.js';

const RONIN_MAX_BLOCK_RANGE = 200n; // Límite del RPC de Ronin para eth_getLogs

export class EventListener {
  private unwatch: (() => void) | null = null;
  private pollingTimer: ReturnType<typeof setTimeout> | null = null;
  private lastProcessedBlock = 0n;
  private isPolling = false;

  constructor(
    private readonly httpClient: PublicClient,
    private readonly wsClient: PublicClient | null,
    private readonly cfg: Config,
    private readonly onLogs: (logs: Log[]) => Promise<void>,
    private readonly checkpointStore?: ICheckpointStore,
  ) {}

  /** Inicia: replay de eventos perdidos, luego suscripción en tiempo real */
  async start(fromBlock?: bigint): Promise<void> {
    if (fromBlock !== undefined) {
      this.lastProcessedBlock = fromBlock;
    } else if (this.checkpointStore) {
      const saved = await this.checkpointStore.getLastProcessedBlock();
      if (saved > 0n) this.lastProcessedBlock = saved;
    }
    await this.replayMissedEvents();
    this.wsClient ? this.startWsSubscription() : this.startPolling();
  }

  /** WS: watchContractEvent de viem. Fallback a polling en error. */
  private startWsSubscription(): void {
    this.unwatch = this.wsClient!.watchContractEvent({
      address: this.cfg.vaultAddress,
      abi: vaultAbi,
      onLogs: (logs) => { void this.processLogs(logs as unknown as Log[]); },
      onError: (error) => {
        logger.error('events:ws_error', { error: error.message });
        this.switchToPolling();
      },
    });
  }

  /** Polling: getContractEvents en chunks de RONIN_MAX_BLOCK_RANGE */
  private startPolling(): void {
    const tick = async (): Promise<void> => {
      try {
        const latest = await this.httpClient.getBlockNumber();
        let from = this.lastProcessedBlock + 1n;
        while (from <= latest) {
          const to = from + RONIN_MAX_BLOCK_RANGE - 1n < latest
            ? from + RONIN_MAX_BLOCK_RANGE - 1n
            : latest;
          const logs = await this.httpClient.getContractEvents({
            address: this.cfg.vaultAddress,
            abi: vaultAbi,
            fromBlock: from,
            toBlock: to,
          });
          await this.processLogs(logs as unknown as Log[], to);
          from = to + 1n;
        }
      } catch (err) {
        logger.error('events:polling_error', { error: String(err) });
      } finally {
        if (this.isPolling) {
          this.pollingTimer = setTimeout(() => void tick(), this.cfg.eventsPollIntervalMs);
        }
      }
    };
    this.isPolling = true;
    this.pollingTimer = setTimeout(() => void tick(), this.cfg.eventsPollIntervalMs);
  }

  /** Replay al arrancar: getContractEvents en chunks desde el checkpoint */
  private async replayMissedEvents(): Promise<void> {
    const latest = await this.httpClient.getBlockNumber();
    if (latest <= this.lastProcessedBlock) return;

    let from = this.lastProcessedBlock + 1n;
    while (from <= latest) {
      const to = from + RONIN_MAX_BLOCK_RANGE - 1n > latest ? latest : from + RONIN_MAX_BLOCK_RANGE - 1n;
      const logs = await this.httpClient.getContractEvents({
        address: this.cfg.vaultAddress,
        abi: vaultAbi,
        fromBlock: from,
        toBlock: to,
      });
      await this.processLogs(logs as unknown as Log[], to);
      from = to + 1n;
    }
  }
}
```

Puntos clave:
- `getContractEvents` (polling) y `watchContractEvent` (WS) — ambos son API de viem, NO ethers.
- El rango máximo es `200n` bloques por petición (límite de Ronin).
- El replay usa el mismo `getContractEvents` que el polling — no hay API diferente.
- Checkpoint persiste `lastProcessedBlock` a Redis/memoria tras cada batch exitoso.
- `isPolling = false` ANTES de `clearTimeout` para evitar que ticks en vuelo se reprogramen.

---

## 5. Registro de handlers al arrancar

```typescript
// apps/worker/src/startup.ts (ilustrativo — commands/ y queries/ aún no existen)
import { TypedEventBus } from './infra/event-bus.js';

const bus = new TypedEventBus();

// Un subscriber = un side effect
bus.on('DuelResolved',   (p) => deliveryManager.notifyResolved(p));
bus.on('DuelResolved',   (p) => wideLogger.duelResolved(p));
bus.on('PlayerMatched',  (p) => operatorQueue.submitCreateDuel(p));
bus.on('BalanceChanged', (p) => wideLogger.balanceChanged(p));
bus.on('ChessGameEnded', (p) => chessResolutionSaga.run(p));
bus.on('VrfTimeout',     (p) => vrfCancelFlow.handle(p));
bus.on('CompensationEscalation', (p) => alertOperator(p));
```

Regla: registrar suscriptores **una sola vez** al arrancar el worker, después del replay.

---

## 6. Query de balances (patrón CQRS lite)

```typescript
// Ilustrativo — sin side effects, sin emisión de eventos
type Address = `0x${string}`;

function getPlayerBalance(cache: BalanceCache, player: Address): bigint {
  return cache.get(player) ?? 0n;
}

function getAllBalances(cache: BalanceCache): ReadonlyMap<Address, bigint> {
  return cache.snapshot();
}
```

Queries: solo lectura, cero side effects, seguras desde handlers WS.
Commands: mutan estado y pueden emitir eventos — no mezclar.

---

## 7. Replay al arrancar — supresión de notificaciones WS

`TypedEventBus` no tiene flag `dryRun`. La supresión ocurre dentro de
`EventProcessor` con un flag `isReplaying`, no en el bus:

```typescript
// En EventProcessor — no en el bus
private isReplaying = false;

private async handleDuelResolved(args: DuelResolvedArgs, log: Log): Promise<void> {
  // ... update duelState ...

  // Emitir en bus siempre (suscriptores como WideLogger siguen activos)
  this.bus?.emit('DuelResolved', { /* ... */ });

  // Notificar jugadores SOLO en modo live — no durante el replay
  if (!this.isReplaying && this.deliveryManager) {
    this.deliveryManager.trackCritical(/* ... */);
  }
}

async replayFromCheckpoint(): Promise<void> {
  this.isReplaying = true;
  try {
    // getContractEvents en chunks...
    await this.processLogs(logs);
  } finally {
    this.isReplaying = false;
  }
}
```

El flag vive en `EventProcessor`, no en el bus — coherente con §8 del SKILL.md principal.
