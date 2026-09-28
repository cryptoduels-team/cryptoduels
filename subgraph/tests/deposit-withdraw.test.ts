import {
  test,
  describe,
  beforeEach,
  afterEach,
  assert,
  newTypedMockEventWithParams,
} from "matchstick-as/assembly/index"
import { BigInt, Bytes, Address } from "@graphprotocol/graph-ts"
import { ethereum } from "@graphprotocol/graph-ts"
import { Deposited, Withdrawn } from "../generated/CryptoDuelsVault/CryptoDuelsVault"
import { handleDeposited, handleWithdrawn } from "../src/mapping"
import { clearStore } from "matchstick-as/assembly/index"

// --- Helpers ---

function createDepositedEvent(player: Address, amount: BigInt): Deposited {
  let params: Array<ethereum.EventParam> = new Array<ethereum.EventParam>(2)
  params[0] = new ethereum.EventParam("player", ethereum.Value.fromAddress(player))
  params[1] = new ethereum.EventParam("amount", ethereum.Value.fromUnsignedBigInt(amount))
  return newTypedMockEventWithParams<Deposited>(params)
}

function createWithdrawnEvent(player: Address, amount: BigInt): Withdrawn {
  let params: Array<ethereum.EventParam> = new Array<ethereum.EventParam>(2)
  params[0] = new ethereum.EventParam("player", ethereum.Value.fromAddress(player))
  params[1] = new ethereum.EventParam("amount", ethereum.Value.fromUnsignedBigInt(amount))
  return newTypedMockEventWithParams<Withdrawn>(params)
}

// The mapping keys Deposit and Withdrawal by txHash ++ logIndex, and matchstick
// stores a Bytes id as its hex string, which is what fieldEquals must be handed.
function logId(event: ethereum.Event): string {
  return event.transaction.hash.concat(Bytes.fromI32(event.logIndex.toI32())).toHexString()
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
    let depositId = logId(event)
    assert.fieldEquals("Deposit", depositId, "player", player.toHex())
    assert.fieldEquals("Deposit", depositId, "amount", amount.toString())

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
    // Every mock starts at logIndex 1 (newMockEvent's default), so two identical
    // mocks derive the same Deposit id and the second overwrites the first.
    event2.logIndex = BigInt.fromI32(2)
    handleDeposited(event2)

    assert.entityCount("Deposit", 2)

    // Both deposits reference the same player
    assert.fieldEquals("Deposit", logId(event1), "player", player.toHex())
    assert.fieldEquals("Deposit", logId(event2), "player", player.toHex())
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

    let withdrawalId = logId(event)
    assert.fieldEquals("Withdrawal", withdrawalId, "player", player.toHex())
    assert.fieldEquals("Withdrawal", withdrawalId, "amount", amount.toString())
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
    let depId = logId(depositEvent)
    let wdId = logId(withdrawEvent)
    assert.fieldEquals("Deposit", depId, "player", player.toHex())
    assert.fieldEquals("Deposit", depId, "amount", depositAmount.toString())
    assert.fieldEquals("Withdrawal", wdId, "player", player.toHex())
    assert.fieldEquals("Withdrawal", wdId, "amount", withdrawAmount.toString())
  })
})