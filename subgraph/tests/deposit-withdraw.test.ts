import {
  test,
  describe,
  beforeEach,
  afterEach,
  assert,
  newMockEvent,
} from "matchstick-as/assembly/index"
import { BigInt, Bytes, Address, ethereum } from "@graphprotocol/graph-ts"
import { Deposited, Withdrawn } from "../generated/CryptoDuelsVault/CryptoDuelsVault"
import { handleDeposited, handleWithdrawn } from "../src/mapping"
import { clearStore } from "matchstick-as/assembly/index"

// --- Helpers ---

function createDepositedEvent(player: Address, amount: BigInt): Deposited {
  let event = newMockEvent()

  // Deposited(address indexed player, uint256 amount)
  // Indexed: player | Non-indexed: amount
  const dataValues: Array<ethereum.Value> = [
    ethereum.Value.fromUnsignedBigInt(amount),
  ]
  event.rawLog.data = ethereum.encode(dataValues) as Bytes

  // Topics: [eventSigHash, player]
  const topics: Array<Bytes> = new Array<Bytes>()
  topics.push(Bytes.fromI32(0)) // placeholder for event sig hash
  topics.push(player.toBytes()) // indexed address
  event.rawLog.topics = topics

  return changetype<Deposited>(event)
}

function createWithdrawnEvent(player: Address, amount: BigInt): Withdrawn {
  let event = newMockEvent()

  // Withdrawn(address indexed player, uint256 amount)
  // Indexed: player | Non-indexed: amount
  const dataValues: Array<ethereum.Value> = [
    ethereum.Value.fromUnsignedBigInt(amount),
  ]
  event.rawLog.data = ethereum.encode(dataValues) as Bytes

  // Topics: [eventSigHash, player]
  const topics: Array<Bytes> = new Array<Bytes>()
  topics.push(Bytes.fromI32(0)) // placeholder
  topics.push(player.toBytes())
  event.rawLog.topics = topics

  return changetype<Withdrawn>(event)
}

// --- Tests ---

describe("handleDeposited", () => {
  beforeEach(() => {
    clearStore()
  })

  afterEach(() => {
    clearStore()
  })

  test("creates Deposit entity with correct fields", () => {
    let player = Address.fromString(
      "0x9999999999999999999999999999999999999999"
    )
    let amount = BigInt.fromI32(5000000) // 5 USDC

    let event = createDepositedEvent(player, amount)

    handleDeposited(event)

    assert.entityCount("Deposit", 1)
    assert.entityCount("Player", 1)

    // Check Deposit entity fields
    // id = txHash.concat(logIndex) — verify the deposit exists with correct player and amount
    assert.fieldEquals("Deposit", "0", "player", player.toHex())
    assert.fieldEquals("Deposit", "0", "amount", amount.toString())

    // Check Player created
    assert.fieldEquals("Player", player.toHex(), "totalDuels", "0")
    assert.fieldEquals("Player", player.toHex(), "wins", "0")
  })

  test("creates separate Deposit entities for same player", () => {
    let player = Address.fromString(
      "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    )
    let amount1 = BigInt.fromI32(1000000)
    let amount2 = BigInt.fromI32(2000000)

    let event1 = createDepositedEvent(player, amount1)
    handleDeposited(event1)

    let event2 = createDepositedEvent(player, amount2)
    handleDeposited(event2)

    assert.entityCount("Deposit", 2)

    // Both deposits reference the same player
    assert.fieldEquals("Deposit", "0", "player", player.toHex())
    assert.fieldEquals("Deposit", "1", "player", player.toHex())
  })
})

describe("handleWithdrawn", () => {
  beforeEach(() => {
    clearStore()
  })

  afterEach(() => {
    clearStore()
  })

  test("creates Withdrawal entity with correct fields", () => {
    let player = Address.fromString(
      "0x1234567890123456789012345678901234567890"
    )
    let amount = BigInt.fromI32(3000000) // 3 USDC

    let event = createWithdrawnEvent(player, amount)

    handleWithdrawn(event)

    assert.entityCount("Withdrawal", 1)
    assert.entityCount("Player", 1)

    assert.fieldEquals("Withdrawal", "0", "player", player.toHex())
    assert.fieldEquals("Withdrawal", "0", "amount", amount.toString())
  })
})

describe("deposit and withdraw flow", () => {
  beforeEach(() => {
    clearStore()
  })

  afterEach(() => {
    clearStore()
  })

  test("tracks both Deposit and Withdrawal for the same player", () => {
    let player = Address.fromString(
      "0xfedcba0987654321fedcba0987654321fedcba09"
    )
    let depositAmount = BigInt.fromI32(10000000) // 10 USDC
    let withdrawAmount = BigInt.fromI32(5000000) // 5 USDC

    // Deposit first
    let depositEvent = createDepositedEvent(player, depositAmount)
    handleDeposited(depositEvent)

    assert.entityCount("Deposit", 1)
    assert.entityCount("Withdrawal", 0)

    // Then withdraw
    let withdrawEvent = createWithdrawnEvent(player, withdrawAmount)
    handleWithdrawn(withdrawEvent)

    assert.entityCount("Deposit", 1)
    assert.entityCount("Withdrawal", 1)
    assert.entityCount("Player", 1)

    // Verify both entities exist with correct amounts
    assert.fieldEquals("Deposit", "0", "player", player.toHex())
    assert.fieldEquals("Deposit", "0", "amount", depositAmount.toString())
    assert.fieldEquals("Withdrawal", "0", "player", player.toHex())
    assert.fieldEquals("Withdrawal", "0", "amount", withdrawAmount.toString())
  })
})