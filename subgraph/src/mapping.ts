import { BigInt, Bytes, Address } from "@graphprotocol/graph-ts"
import {
  Deposited,
  Withdrawn,
  DuelCreated,
  DuelResolved,
  DuelCancelled,
} from "../generated/CryptoDuelsVault/CryptoDuelsVault"
import { Duel, Player, Deposit, Withdrawal } from "../generated/schema"

// Game type names — align with IGameResolver uint8 enum
const GAME_NAMES: string[] = ["UNKNOWN", "COIN_FLIP", "DICE", "HIGHER_LOWER"]

function gameName(gameType: i32): string {
  if (gameType >= 1 && gameType <= 3) {
    return GAME_NAMES[gameType]
  }
  return "UNKNOWN"
}

// --- Player helper ---

function loadOrCreatePlayer(address: Bytes): Player {
  let player = Player.load(address)
  if (player == null) {
    player = new Player(address)
    player.totalDuels = 0
    player.wins = 0
    player.losses = 0
    player.draws = 0
    player.totalEntered = BigInt.fromString("0")
    player.totalWon = BigInt.fromString("0")
    player.totalFeesPaid = BigInt.fromString("0")
    player.lastDuelAt = null
  }
  return player
}

// --- Helper: Address → Bytes ---

function addressToBytes(addr: Address): Bytes {
  return Bytes.fromHexString(addr.toHex())
}

// --- Handler: Deposited ---

export function handleDeposited(event: Deposited): void {
  let deposit = new Deposit(
    event.transaction.hash.concat(Bytes.fromI32(event.logIndex.toI32()))
  )
  deposit.player = addressToBytes(event.params.player)
  deposit.amount = event.params.amount
  deposit.blockNumber = event.block.number
  deposit.blockTimestamp = event.block.timestamp
  deposit.txHash = event.transaction.hash

  // The player's aggregate row exists from their first operation on the vault.
  loadOrCreatePlayer(addressToBytes(event.params.player)).save()

  deposit.save()
}

// --- Handler: Withdrawn ---

export function handleWithdrawn(event: Withdrawn): void {
  let withdrawal = new Withdrawal(
    event.transaction.hash.concat(Bytes.fromI32(event.logIndex.toI32()))
  )
  withdrawal.player = addressToBytes(event.params.player)
  withdrawal.amount = event.params.amount
  withdrawal.blockNumber = event.block.number
  withdrawal.blockTimestamp = event.block.timestamp
  withdrawal.txHash = event.transaction.hash

  loadOrCreatePlayer(addressToBytes(event.params.player)).save()

  withdrawal.save()
}

// --- Handler: DuelCreated ---

export function handleDuelCreated(event: DuelCreated): void {
  let duel = new Duel(event.params.duelId.toString())
  duel.player1 = addressToBytes(event.params.player1)
  duel.player2 = addressToBytes(event.params.player2)
  duel.winner = null
  duel.gameType = gameName(event.params.gameType)
  duel.tier = event.params.tier
  duel.entryAmount = event.params.amount
  duel.prizePool = event.params.amount.times(BigInt.fromI32(2))
  duel.prize = null
  duel.fee = null
  duel.seed = null
  duel.status = "ACTIVE"
  duel.blockNumber = event.block.number
  duel.blockTimestamp = event.block.timestamp
  duel.txHash = event.transaction.hash

  // Player aggregates are indexed the moment a duel names them, so the
  // leaderboard shows both participants before the duel resolves.
  loadOrCreatePlayer(addressToBytes(event.params.player1)).save()
  loadOrCreatePlayer(addressToBytes(event.params.player2)).save()

  duel.save()
}

// --- Handler: DuelResolved ---

export function handleDuelResolved(event: DuelResolved): void {
  let duelId = event.params.duelId.toString()
  let duel = Duel.load(duelId)
  if (duel == null) {
    return
  }

  duel.winner = addressToBytes(event.params.winner)
  duel.seed = event.params.seed
  duel.prize = event.params.prize
  duel.fee = event.params.fee
  duel.status = "RESOLVED"

  // Player1/player2 are not indexed on DuelResolved, so we need to load them
  // from the Duel entity (they were set at creation)
  let player1Bytes = duel.player1
  let player2Bytes = duel.player2
  let winnerBytes = duel.winner

  // Reconstruct hex strings for comparison
  let player1Hex = player1Bytes.toHexString()
  let player2Hex = player2Bytes.toHexString()
  let winnerHex = winnerBytes!.toHexString()

  let player1 = loadOrCreatePlayer(player1Bytes)
  let player2 = loadOrCreatePlayer(player2Bytes)

  // Both players count the duel
  player1.totalDuels += 1
  player2.totalDuels += 1

  // Winner gets win + prize; loser gets loss
  if (winnerHex == player1Hex) {
    player1.wins += 1
    player2.losses += 1
    player1.totalWon = player1.totalWon.plus(event.params.prize)
  } else {
    player2.wins += 1
    player1.losses += 1
    player2.totalWon = player2.totalWon.plus(event.params.prize)
  }

  // Track fees paid (split evenly)
  let halfFee = event.params.fee.div(BigInt.fromI32(2))

  // Track total entered (each player's wager)
  player1.totalEntered = player1.totalEntered.plus(duel.entryAmount)
  player2.totalEntered = player2.totalEntered.plus(duel.entryAmount)

  player1.lastDuelAt = event.block.timestamp
  player2.lastDuelAt = event.block.timestamp

  player1.save()
  player2.save()

  duel.save()
}

// --- Handler: DuelCancelled ---

export function handleDuelCancelled(event: DuelCancelled): void {
  let duel = Duel.load(event.params.duelId.toString())
  if (duel != null) {
    duel.status = "CANCELLED"
    duel.save()
  }
}