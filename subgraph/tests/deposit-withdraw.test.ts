import { Address, BigInt, Bytes, ethereum } from '@graphprotocol/graph-ts';
import {
  afterEach,
  assert,
  beforeEach,
  clearStore,
  describe,
  newTypedMockEventWithParams,
  test,
} from 'matchstick-as/assembly/index';
import type { Deposited, Withdrawn } from '../generated/CryptoDuelsVault/CryptoDuelsVault';
import { handleDeposited, handleWithdrawn } from '../src/mapping';

// --- Helpers ---

function createDepositedEvent(player: Address, amount: BigInt): Deposited {
  const params: Array<ethereum.EventParam> = new Array<ethereum.EventParam>(2);
  params[0] = new ethereum.EventParam('player', ethereum.Value.fromAddress(player));
  params[1] = new ethereum.EventParam('amount', ethereum.Value.fromUnsignedBigInt(amount));
  return newTypedMockEventWithParams<Deposited>(params);
}

function createWithdrawnEvent(player: Address, amount: BigInt): Withdrawn {
  const params: Array<ethereum.EventParam> = new Array<ethereum.EventParam>(2);
  params[0] = new ethereum.EventParam('player', ethereum.Value.fromAddress(player));
  params[1] = new ethereum.EventParam('amount', ethereum.Value.fromUnsignedBigInt(amount));
  return newTypedMockEventWithParams<Withdrawn>(params);
}

// The mapping keys Deposit and Withdrawal by txHash ++ logIndex, and matchstick
// stores a Bytes id as its hex string, which is what fieldEquals must be handed.
function logId(event: ethereum.Event): string {
  return event.transaction.hash.concat(Bytes.fromI32(event.logIndex.toI32())).toHexString();
}

// --- Tests ---

describe('handleDeposited', () => {
  beforeEach(() => {
    clearStore();
  });

  afterEach(() => {
    clearStore();
  });

  test('creates Deposit entity with correct fields', () => {
    const player = Address.fromString('0x9999999999999999999999999999999999999999');
    const amount = BigInt.fromI32(5000000); // 5 USDC

    const event = createDepositedEvent(player, amount);

    handleDeposited(event);

    assert.entityCount('Deposit', 1);
    assert.entityCount('Player', 1);

    // Check Deposit entity fields
    const depositId = logId(event);
    assert.fieldEquals('Deposit', depositId, 'player', player.toHex());
    assert.fieldEquals('Deposit', depositId, 'amount', amount.toString());

    // Check Player created
    assert.fieldEquals('Player', player.toHex(), 'totalDuels', '0');
    assert.fieldEquals('Player', player.toHex(), 'wins', '0');
  });

  test('creates separate Deposit entities for same player', () => {
    const player = Address.fromString('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    const amount1 = BigInt.fromI32(1000000);
    const amount2 = BigInt.fromI32(2000000);

    const event1 = createDepositedEvent(player, amount1);
    handleDeposited(event1);

    const event2 = createDepositedEvent(player, amount2);
    // Every mock starts at logIndex 1 (newMockEvent's default), so two identical
    // mocks derive the same Deposit id and the second overwrites the first.
    event2.logIndex = BigInt.fromI32(2);
    handleDeposited(event2);

    assert.entityCount('Deposit', 2);

    // Both deposits reference the same player
    assert.fieldEquals('Deposit', logId(event1), 'player', player.toHex());
    assert.fieldEquals('Deposit', logId(event2), 'player', player.toHex());
  });
});

describe('handleWithdrawn', () => {
  beforeEach(() => {
    clearStore();
  });

  afterEach(() => {
    clearStore();
  });

  test('creates Withdrawal entity with correct fields', () => {
    const player = Address.fromString('0x1234567890123456789012345678901234567890');
    const amount = BigInt.fromI32(3000000); // 3 USDC

    const event = createWithdrawnEvent(player, amount);

    handleWithdrawn(event);

    assert.entityCount('Withdrawal', 1);
    assert.entityCount('Player', 1);

    const withdrawalId = logId(event);
    assert.fieldEquals('Withdrawal', withdrawalId, 'player', player.toHex());
    assert.fieldEquals('Withdrawal', withdrawalId, 'amount', amount.toString());
  });
});

describe('deposit and withdraw flow', () => {
  beforeEach(() => {
    clearStore();
  });

  afterEach(() => {
    clearStore();
  });

  test('tracks both Deposit and Withdrawal for the same player', () => {
    const player = Address.fromString('0xfedcba0987654321fedcba0987654321fedcba09');
    const depositAmount = BigInt.fromI32(10000000); // 10 USDC
    const withdrawAmount = BigInt.fromI32(5000000); // 5 USDC

    // Deposit first
    const depositEvent = createDepositedEvent(player, depositAmount);
    handleDeposited(depositEvent);

    assert.entityCount('Deposit', 1);
    assert.entityCount('Withdrawal', 0);

    // Then withdraw
    const withdrawEvent = createWithdrawnEvent(player, withdrawAmount);
    handleWithdrawn(withdrawEvent);

    assert.entityCount('Deposit', 1);
    assert.entityCount('Withdrawal', 1);
    assert.entityCount('Player', 1);

    // Verify both entities exist with correct amounts
    const depId = logId(depositEvent);
    const wdId = logId(withdrawEvent);
    assert.fieldEquals('Deposit', depId, 'player', player.toHex());
    assert.fieldEquals('Deposit', depId, 'amount', depositAmount.toString());
    assert.fieldEquals('Withdrawal', wdId, 'player', player.toHex());
    assert.fieldEquals('Withdrawal', wdId, 'amount', withdrawAmount.toString());
  });
});
