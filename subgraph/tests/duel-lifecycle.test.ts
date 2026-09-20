import {
  test,
  describe,
  beforeEach,
  assert,
  newMockEvent,
  logStore,
} from "matchstick-as/assembly/index"
import { BigInt, Bytes, Address, ethereum } from "@graphprotocol/graph-ts"
import {
  DuelCreated,
  DuelResolved,
} from "../generated/CryptoDuelsVault/CryptoDuelsVault"
import { handleDuelCreated, handleDuelResolved } from "../src/mapping"
// --- Helpers ---

function createDuelCreatedEvent(
  duelId: BigInt,
  player1: Address,
  player2: Address,
  gameType: i32,
  tier: i32,
  amount: BigInt
): DuelCreated {
  let event = newMockEvent()

  // Event signature: DuelCreated(uint256,address,address,uint8,uint8,uint256)
  const eventSig = "DuelCreated(uint256,address,address,uint8,uint8,uint256)"
  const eventTopicHash = Bytes.fromI32(0) // placeholder — graph-ts decodes by topic
  // Use the event hash derived from signature

  // Encode non-indexed params (uint8, uint8, uint256) in data
  // uint8 → zero-extended to uint256, uint8 → zero-extended to uint256, uint256
  // data offset at byte 4*32=96, but we encode directly as values
  const dataValues: Array<ethereum.Value> = [
    ethereum.Value.fromI32(gameType),
    ethereum.Value.fromI32(tier),
    ethereum.Value.fromUnsignedBigInt(amount),
  ]
  event.rawLog.data = ethereum.encode(dataValues) as Bytes

  // Set topics: [eventSigHash, duelId, player1, player2]
  // Index 0 = event signature, 1+ = indexed params (duelId, player1, player2)
  const topics: Array<Bytes> = new Array<Bytes>()
  topics.push(Bytes.fromI32(0)) // placeholder — topic hash for event sig
  topics.push(
    Bytes.fromUnsignedBigInt(duelId).slice(12)
  ) // right-padded 20 bytes
  topics.push(player1.toBytes())
  topics.push(player2.toBytes())
  event.rawLog.topics = topics

  return changetype<DuelCreated>(event)
}

function createDuelResolvedEvent(
  duelId: BigInt,
  winner: Address,
  seed: BigInt,
  gameType: i32,
  prize: BigInt,
  fee: BigInt
): DuelResolved {
  let event = newMockEvent()

  // DuelResolved(uint256,address,uint256,uint8,uint256,uint256)
  // Indexed: duelId, winner | Non-indexed: seed, gameType, prize, fee
  const dataValues: Array<ethereum.Value> = [
    ethereum.Value.fromUnsignedBigInt(seed),
    ethereum.Value.fromI32(gameType),
    ethereum.Value.fromUnsignedBigInt(prize),
    ethereum.Value.fromUnsignedBigInt(fee),
  ]
  event.rawLog.data = ethereum.encode(dataValues) as Bytes

  // Topics: [eventSigHash, duelId, winner]
  const topics: Array<Bytes> = new Array<Bytes>()
  topics.push(Bytes.fromI32(0)) // placeholder
  topics.push(Bytes.fromUnsignedBigInt(duelId).slice(12))
  topics.push(winner.toBytes())
  event.rawLog.topics = topics

  return changetype<DuelResolved>(event)
}

// --- Tests ---

describe("handleDuelCreated", () => {
  beforeEach(() => {
    clearStore()
  })

  afterEach(() => {
    clearStore()
  })

  test("creates Duel entity with correct fields", () => {
    let player1 = Address.fromString(
      "0x1111111111111111111111111111111111111111"
    )
    let player2 = Address.fromString(
      "0x2222222222222222222222222222222222222222"
    )
    let duelId = BigInt.fromI32(1)
    let gameType = 1 // COIN_FLIP
    let tier = 1
    let amount = BigInt.fromI32(1000000) // 1 USDC (6 decimals)

    let event = createDuelCreatedEvent(
      duelId,
      player1,
      player2,
      gameType,
      tier,
      amount
    )

    handleDuelCreated(event)

    // Duel entity exists
    assert.entityCount("Duel", 1)

    // Check Duel fields
    assert.fieldEquals("Duel", duelId.toString(), "player1", player1.toHex())
    assert.fieldEquals("Duel", duelId.toString(), "player2", player2.toHex())
    assert.fieldEquals("Duel", duelId.toString(), "status", "ACTIVE")
    assert.fieldEquals("Duel", duelId.toString(), "gameType", "COIN_FLIP")
    assert.fieldEquals("Duel", duelId.toString(), "tier", "1")
    assert.fieldEquals("Duel", duelId.toString(), "entryAmount", "1000000")
    assert.fieldEquals("Duel", duelId.toString(), "prizePool", "2000000")
    assert.fieldEquals("Duel", duelId.toString(), "winner", "")
  })

  test("Player aggregate entities exist after DuelCreated", () => {
    let player1 = Address.fromString(
      "0x3333333333333333333333333333333333333333"
    )
    let player2 = Address.fromString(
      "0x4444444444444444444444444444444444444444"
    )
    let duelId = BigInt.fromI32(2)
    let gameType = 2 // DICE
    let tier = 2
    let amount = BigInt.fromI32(5000000) // 5 USDC

    let event = createDuelCreatedEvent(
      duelId,
      player1,
      player2,
      gameType,
      tier,
      amount
    )

    handleDuelCreated(event)

    // Both players created via loadOrCreatePlayer
    assert.entityCount("Player", 2)

    assert.fieldEquals("Player", player1.toHex(), "totalDuels", "0")
    assert.fieldEquals("Player", player2.toHex(), "totalDuels", "0")
    assert.fieldEquals("Player", player1.toHex(), "wins", "0")
    assert.fieldEquals("Player", player1.toHex(), "losses", "0")
    assert.fieldEquals("Player", player1.toHex(), "totalEntered", "0")
    assert.fieldEquals("Player", player1.toHex(), "totalWon", "0")
  })
})

describe("handleDuelResolved", () => {
  beforeEach(() => {
    clearStore()
  })

  afterEach(() => {
    clearStore()
  })

  test(
    "updates Duel status, winner, and Player aggregates on resolution",
    () => {
      let player1 = Address.fromString(
        "0x5555555555555555555555555555555555555555"
      )
      let player2 = Address.fromString(
        "0x6666666666666666666666666666666666666666"
      )
      let duelId = BigInt.fromI32(3)
      let gameType = 1 // COIN_FLIP
      let tier = 1
      let amount = BigInt.fromI32(2000000) // 2 USDC
      let prize = BigInt.fromI32(3800000) // after fee
      let fee = BigInt.fromI32(200000) // 0.2 USDC
      let seed = BigInt.fromI32(42)

      // Create the duel first
      let createdEvent = createDuelCreatedEvent(
        duelId,
        player1,
        player2,
        gameType,
        tier,
        amount
      )
      handleDuelCreated(createdEvent)

      // Verify ACTIVE state
      assert.fieldEquals("Duel", duelId.toString(), "status", "ACTIVE")
      assert.entityCount("Duel", 1)
      assert.entityCount("Player", 2)

      // Now resolve — player1 wins
      let resolvedEvent = createDuelResolvedEvent(
        duelId,
        player1,
        seed,
        gameType,
        prize,
        fee
      )
      handleDuelResolved(resolvedEvent)

      // Duel updated
      assert.fieldEquals("Duel", duelId.toString(), "status", "RESOLVED")
      assert.fieldEquals(
        "Duel",
        duelId.toString(),
        "winner",
        player1.toHex()
      )
      assert.fieldEquals("Duel", duelId.toString(), "seed", seed.toString())
      assert.fieldEquals(
        "Duel",
        duelId.toString(),
        "prize",
        prize.toString()
      )
      assert.fieldEquals("Duel", duelId.toString(), "fee", fee.toString())

      // Player1: totalDuels=1, wins=1, losses=0, totalEntered=2000000, totalWon=3800000
      assert.fieldEquals("Player", player1.toHex(), "totalDuels", "1")
      assert.fieldEquals("Player", player1.toHex(), "wins", "1")
      assert.fieldEquals("Player", player1.toHex(), "losses", "0")
      assert.fieldEquals("Player", player1.toHex(), "totalEntered", "2000000")
      assert.fieldEquals("Player", player1.toHex(), "totalWon", "3800000")

      // Player2: totalDuels=1, wins=0, losses=1, totalEntered=2000000, totalWon=0
      assert.fieldEquals("Player", player2.toHex(), "totalDuels", "1")
      assert.fieldEquals("Player", player2.toHex(), "wins", "0")
      assert.fieldEquals("Player", player2.toHex(), "losses", "1")
      assert.fieldEquals("Player", player2.toHex(), "totalEntered", "2000000")
      assert.fieldEquals("Player", player2.toHex(), "totalWon", "0")
    }
  )

  test(
    "handles player2 winning the duel",
    () => {
      let player1 = Address.fromString(
        "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      )
      let player2 = Address.fromString(
        "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
      )
      let duelId = BigInt.fromI32(4)
      let gameType = 3 // HIGHER_LOWER
      let tier = 3
      let amount = BigInt.fromI32(10000000) // 10 USDC
      let prize = BigInt.fromI32(19000000)
      let fee = BigInt.fromI32(1000000)
      let seed = BigInt.fromI32(99)

      let createdEvent = createDuelCreatedEvent(
        duelId,
        player1,
        player2,
        gameType,
        tier,
        amount
      )
      handleDuelCreated(createdEvent)

      // player2 wins
      let resolvedEvent = createDuelResolvedEvent(
        duelId,
        player2,
        seed,
        gameType,
        prize,
        fee
      )
      handleDuelResolved(resolvedEvent)

      assert.fieldEquals(
        "Duel",
        duelId.toString(),
        "winner",
        player2.toHex()
      )

      // player2: wins=1, totalWon=19000000
      assert.fieldEquals("Player", player2.toHex(), "wins", "1")
      assert.fieldEquals("Player", player2.toHex(), "totalWon", "19000000")
      assert.fieldEquals("Player", player2.toHex(), "totalDuels", "1")

      // player1: losses=1, totalWon=0
      assert.fieldEquals("Player", player1.toHex(), "losses", "1")
      assert.fieldEquals("Player", player1.toHex(), "totalWon", "0")
    }
  )
})