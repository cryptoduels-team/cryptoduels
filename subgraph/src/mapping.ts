import { Address, BigInt, Bytes } from '@graphprotocol/graph-ts';
import {
  Deposited,
  DuelCancelled,
  DuelCreated,
  DuelRefunded,
  DuelResolved,
  Withdrawn,
} from '../generated/CryptoDuelsVault/CryptoDuelsVault';
import { Deposit, Duel, Player, Withdrawal } from '../generated/schema';

// Game type names — align with IGameResolver uint8 enum
const GAME_NAMES: string[] = ['UNKNOWN', 'COIN_FLIP', 'DICE', 'HIGHER_LOWER'];

function gameName(gameType: i32): string {
  if (gameType >= 1 && gameType <= 3) {
    return GAME_NAMES[gameType];
  }
  return 'UNKNOWN';
}

// --- Player helper ---

function loadOrCreatePlayer(address: Bytes): Player {
  let player = Player.load(address);
  if (player == null) {
    player = new Player(address);
    player.totalDuels = 0;
    player.wins = 0;
    player.losses = 0;
    player.draws = 0;
    player.totalEntered = BigInt.fromString('0');
    player.totalWon = BigInt.fromString('0');
    player.totalFeesPaid = BigInt.fromString('0');
    player.lastDuelAt = null;
  }
  return player;
}

// --- Helper: Address → Bytes ---

function addressToBytes(addr: Address): Bytes {
  return Bytes.fromHexString(addr.toHex());
}

// --- Handler: Deposited ---

export function handleDeposited(event: Deposited): void {
  const deposit = new Deposit(event.transaction.hash.concat(Bytes.fromI32(event.logIndex.toI32())));
  deposit.player = addressToBytes(event.params.player);
  deposit.amount = event.params.amount;
  deposit.blockNumber = event.block.number;
  deposit.blockTimestamp = event.block.timestamp;
  deposit.txHash = event.transaction.hash;

  // The player's aggregate row exists from their first operation on the vault.
  loadOrCreatePlayer(addressToBytes(event.params.player)).save();

  deposit.save();
}

// --- Handler: Withdrawn ---

export function handleWithdrawn(event: Withdrawn): void {
  const withdrawal = new Withdrawal(
    event.transaction.hash.concat(Bytes.fromI32(event.logIndex.toI32())),
  );
  withdrawal.player = addressToBytes(event.params.player);
  withdrawal.amount = event.params.amount;
  withdrawal.blockNumber = event.block.number;
  withdrawal.blockTimestamp = event.block.timestamp;
  withdrawal.txHash = event.transaction.hash;

  loadOrCreatePlayer(addressToBytes(event.params.player)).save();

  withdrawal.save();
}

// --- Handler: DuelCreated ---

export function handleDuelCreated(event: DuelCreated): void {
  const duel = new Duel(event.params.duelId.toString());
  duel.player1 = addressToBytes(event.params.player1);
  duel.player2 = addressToBytes(event.params.player2);
  duel.winner = null;
  duel.gameType = gameName(event.params.gameType);
  duel.tier = event.params.tier;
  duel.entryAmount = event.params.amount;
  duel.prizePool = event.params.amount.times(BigInt.fromI32(2));
  duel.prize = null;
  duel.fee = null;
  duel.seed = null;
  duel.status = 'ACTIVE';
  duel.blockNumber = event.block.number;
  duel.blockTimestamp = event.block.timestamp;
  duel.txHash = event.transaction.hash;

  // Player aggregates are indexed the moment a duel names them, so the
  // leaderboard shows both participants before the duel resolves.
  loadOrCreatePlayer(addressToBytes(event.params.player1)).save();
  loadOrCreatePlayer(addressToBytes(event.params.player2)).save();

  duel.save();
}

// --- Fee attribution helper ---

// The contract takes one fee per settled pot and the index attributes it to the two
// players, so per-player cost stays queryable. Player 1 takes the truncated half and
// player 2 the remainder, which makes the two attributions sum to exactly the emitted
// fee. Halving both sides would silently drop 1 base unit whenever the fee is odd, and
// a total that drifts from the on-chain value is what an accounting report must never
// do (rule «remainder to last», .pi/skills/money-decimal-handling/SKILL.md).
// This is additive: callers must have proved the duel was not accounted yet.
function accrueFees(player1: Player, player2: Player, fee: BigInt): void {
  const player1Fee = fee.div(BigInt.fromI32(2));
  const player2Fee = fee.minus(player1Fee);
  player1.totalFeesPaid = player1.totalFeesPaid.plus(player1Fee);
  player2.totalFeesPaid = player2.totalFeesPaid.plus(player2Fee);
}

// --- Handler: DuelResolved ---

export function handleDuelResolved(event: DuelResolved): void {
  const duelId = event.params.duelId.toString();
  const duel = Duel.load(duelId);
  if (duel == null) {
    return;
  }

  // Idempotency guard: the aggregates below are additive (wins, losses, totalWon,
  // totalFeesPaid). If a DuelResolved is ever delivered twice for the same duel — a
  // replay during recovery, a manual re-run of a block range, or a handler added twice
  // in the manifest — an unguarded handler would double every player's money counters.
  // Graph Node rolls back reverted blocks, so this is defense in depth, not the normal
  // path; on a revenue metric it is cheap enough to be worth the two lines.
  if (duel.status == 'RESOLVED') {
    return;
  }

  duel.winner = addressToBytes(event.params.winner);
  duel.seed = event.params.seed;
  duel.prize = event.params.prize;
  duel.fee = event.params.fee;
  duel.status = 'RESOLVED';

  // Player1/player2 are not indexed on DuelResolved, so we need to load them
  // from the Duel entity (they were set at creation)
  const player1Bytes = duel.player1;
  const player2Bytes = duel.player2;
  const winnerBytes = duel.winner;

  // Reconstruct hex strings for comparison
  const player1Hex = player1Bytes.toHexString();
  // biome-ignore lint/style/noNonNullAssertion: winner is nullable in the schema; the unresolved case touches the contract and ADR-0029 and is tracked in docs/product/CODE-STATE.md §5
  const winnerHex = winnerBytes!.toHexString();

  const player1 = loadOrCreatePlayer(player1Bytes);
  const player2 = loadOrCreatePlayer(player2Bytes);

  // Both players count the duel
  player1.totalDuels += 1;
  player2.totalDuels += 1;

  // Winner gets win + prize; loser gets loss
  if (winnerHex == player1Hex) {
    player1.wins += 1;
    player2.losses += 1;
    player1.totalWon = player1.totalWon.plus(event.params.prize);
  } else {
    player2.wins += 1;
    player1.losses += 1;
    player2.totalWon = player2.totalWon.plus(event.params.prize);
  }

  // Fees: attribute the emitted fee to both players. This handler covers BOTH
  // resolution routes, because the VRF callback and `executeFallback` both go through
  // `_resolveDuelWithSeed`, which emits `DuelResolved` (CryptoDuelsVaultSkill.sol:131-136).
  // The other place the vault keeps a fee is expiry, which emits no `DuelResolved`:
  // that amount travels in `DuelRefunded.feeKept` and is booked by handleDuelRefunded.
  accrueFees(player1, player2, event.params.fee);

  // Track total entered (each player's wager)
  player1.totalEntered = player1.totalEntered.plus(duel.entryAmount);
  player2.totalEntered = player2.totalEntered.plus(duel.entryAmount);

  player1.lastDuelAt = event.block.timestamp;
  player2.lastDuelAt = event.block.timestamp;

  player1.save();
  player2.save();

  duel.save();
}

// --- Handler: DuelCancelled ---

export function handleDuelCancelled(event: DuelCancelled): void {
  const duel = Duel.load(event.params.duelId.toString());
  if (duel != null) {
    duel.status = 'CANCELLED';
    duel.save();
  }
}

// --- Handler: DuelRefunded (permissionless expiry refund) ---

// `expireDuel()` keeps the tier fee and refunds both players: `_distributeFee(fee)` runs
// (CryptoDuelsVault.sol:214-220), so the platform earns that fee, and `DuelExpired` (219)
// carries no amounts at all — `DuelRefunded` (220) is the event that does. Before this
// handler, every fee charged on an expired duel was invisible to the index, which
// understated revenue by exactly the duels nobody bothered to resolve.
// Deliberately NOT done here: wins/losses/totalDuels stay untouched (an expired pot has
// no winner), and the status is not changed, because DuelStatus has no value meaning
// "expired" — only ACTIVE, RESOLVED and CANCELLED — and writing CANCELLED would be a lie:
// cancelling refunds the fee, expiring does not. Adding EXPIRED is a schema change, which
// forces a full reindex, so it is left as an explicit decision in
// docs/product/CODE-STATE.md §5.
export function handleDuelRefunded(event: DuelRefunded): void {
  const duel = Duel.load(event.params.duelId.toString());
  if (duel == null) {
    return;
  }

  // Idempotency: `duel.fee` is null until either DuelResolved or DuelRefunded books the
  // duel, and the contract cannot do both (settlement and expiry both require status
  // ACTIVE — `_settleDuel` reverts DuelNotSettleable, CryptoDuelsVaultSkill.sol:164), so
  // a non-null fee means this duel is already accounted.
  if (duel.fee !== null) {
    return;
  }

  duel.fee = event.params.feeKept;

  const player1 = loadOrCreatePlayer(duel.player1);
  const player2 = loadOrCreatePlayer(duel.player2);
  accrueFees(player1, player2, event.params.feeKept);
  player1.save();
  player2.save();
  duel.save();
}
