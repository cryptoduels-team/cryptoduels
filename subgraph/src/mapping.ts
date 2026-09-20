import { BigInt, Bytes } from "@graphprotocol/graph-ts"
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

function loadOrCreatePlayer(address): Player {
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

// --- Handler: Deposited ---

export function handleDeposited(event: Deposited): void {
  let deposit = new Deposit(
    event.transaction.hash.concat(event.logIndex.toBytes())
  )
  deposit.player = event.params.player.toHex()
  deposit.amount = event.params.amount
  deposit.blockNumber = event.block.number
  deposit.blockTimestamp = event.block.timestamp
  deposit.txHash = event.transaction.hash

  deposit.save()
}

// --- Handler: Withdrawn ---

export function handleWithdrawn(event: Withdrawn): void {
  let withdrawal = new Withdrawal(
    event.transaction.hash.concat(event.logIndex.toBytes())
  )
  withdrawal.player = event.params.player.toHex()
  withdrawal.amount = event.params.amount
  withdrawal.blockNumber = event.block.number
  withdrawal.blockTimestamp = event.block.timestamp
  withdrawal.txHash = event.transaction.hash

  withdrawal.save()
}

// --- Handler: DuelCreated ---

export function handleDuelCreated(event: DuelCreated): void {
  let duel = new Duel(event.params.duelId)
  duel.player1 = event.params.player1.toHex()
  duel.player2 = event.params.player2.toHex()
  duel.winner = null
  duel.gameType = gameName(event.params.gameType.toI32())
  duel.tier = event.params.tier.toI32()
  duel.entryAmount = event.params.amount
  duel.prizePool = event.params.amount.times(BigInt.fromI32(2))
  duel.prize = null
  duel.fee = null
  duel.seed = null
  duel.status = "ACTIVE"
  duel.blockNumber = event.block.number
  duel.blockTimestamp = event.block.timestamp
  duel.txHash = event.transaction.hash

  duel.save()
}

// --- Handler: DuelResolved ---

export function handleDuelResolved(event: DuelResolved): void {
  let duelId = event.params.duelId
  let duel = Duel.load(duelId)
  if (duel == null) {
    return
  }

  duel.winner = event.params.winner.toHex()
  duel.seed = event.params.seed
  duel.prize = event.params.prize
  duel.fee = event.params.fee
  duel.status = "RESOLVED"

  let player1Hex = event.params.player1.toHex()
  let player2Hex = event.params.player2.toHex()
  let winnerHex = event.params.winner.toHex()

  let player1 = loadOrCreatePlayer(event.params.player1)
  let player2 = loadOrCreatePlayer(event.params.player2)

  // Both players count the duel
  player1.totalDuels += 1
  player2.totalDuels += 1

  // Winner gets win + prize; loser gets loss
  if (winnerHex == player1Hex) {
    player1.wins += 1
    player1.totalWon = player1.totalWon.plus(event.params.prize)
    player2.losses += 1
  } else {
    player2.wins += 1
    player2.totalWon = player2.totalWon.plus(event.params.prize)
    player1.losses += 1
  }

  // Track fees paid (split evenly)
  let halfFee = event.params.fee.div(BigInt.fromI32(2))
  player1.totalFeesPaid = player1.totalFeesPaid.plus(halfFee)
  player2.totalFeesPaid = player2.totalFeesPaid.plus(halfFee)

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
  let duel = Duel.load(event.params.duelId)
  if (duel != null) {
    duel.status = "CANCELLED"
    duel.save()
  }
}