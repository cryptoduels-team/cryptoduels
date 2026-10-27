import { Address, BigInt, ethereum } from '@graphprotocol/graph-ts';
import {
  afterEach,
  assert,
  beforeEach,
  clearStore,
  describe,
  newTypedMockEventWithParams,
  test,
} from 'matchstick-as/assembly/index';
import {
  DuelCreated,
  DuelRefunded,
  DuelResolved,
} from '../generated/CryptoDuelsVault/CryptoDuelsVault';
import { handleDuelCreated, handleDuelRefunded, handleDuelResolved } from '../src/mapping';

// --- Helpers ---

function createDuelCreatedEvent(
  duelId: BigInt,
  player1: Address,
  player2: Address,
  gameType: i32,
  tier: i32,
  amount: BigInt,
): DuelCreated {
  const params: Array<ethereum.EventParam> = new Array<ethereum.EventParam>(6);
  params[0] = new ethereum.EventParam('duelId', ethereum.Value.fromUnsignedBigInt(duelId));
  params[1] = new ethereum.EventParam('player1', ethereum.Value.fromAddress(player1));
  params[2] = new ethereum.EventParam('player2', ethereum.Value.fromAddress(player2));
  params[3] = new ethereum.EventParam('gameType', ethereum.Value.fromI32(gameType));
  params[4] = new ethereum.EventParam('tier', ethereum.Value.fromI32(tier));
  params[5] = new ethereum.EventParam('amount', ethereum.Value.fromUnsignedBigInt(amount));
  return newTypedMockEventWithParams<DuelCreated>(params);
}

function createDuelResolvedEvent(
  duelId: BigInt,
  winner: Address,
  seed: BigInt,
  gameType: i32,
  prize: BigInt,
  fee: BigInt,
): DuelResolved {
  const params: Array<ethereum.EventParam> = new Array<ethereum.EventParam>(6);
  params[0] = new ethereum.EventParam('duelId', ethereum.Value.fromUnsignedBigInt(duelId));
  params[1] = new ethereum.EventParam('winner', ethereum.Value.fromAddress(winner));
  params[2] = new ethereum.EventParam('seed', ethereum.Value.fromUnsignedBigInt(seed));
  params[3] = new ethereum.EventParam('gameType', ethereum.Value.fromI32(gameType));
  params[4] = new ethereum.EventParam('prize', ethereum.Value.fromUnsignedBigInt(prize));
  params[5] = new ethereum.EventParam('fee', ethereum.Value.fromUnsignedBigInt(fee));
  return newTypedMockEventWithParams<DuelResolved>(params);
}

// --- Tests ---

function createDuelRefundedEvent(
  duelId: BigInt,
  caller: Address,
  player1Refund: BigInt,
  player2Refund: BigInt,
  feeKept: BigInt,
  bounty: BigInt,
): DuelRefunded {
  const params: Array<ethereum.EventParam> = new Array<ethereum.EventParam>(6);
  params[0] = new ethereum.EventParam('duelId', ethereum.Value.fromUnsignedBigInt(duelId));
  params[1] = new ethereum.EventParam('caller', ethereum.Value.fromAddress(caller));
  params[2] = new ethereum.EventParam(
    'player1Refund',
    ethereum.Value.fromUnsignedBigInt(player1Refund),
  );
  params[3] = new ethereum.EventParam(
    'player2Refund',
    ethereum.Value.fromUnsignedBigInt(player2Refund),
  );
  params[4] = new ethereum.EventParam('feeKept', ethereum.Value.fromUnsignedBigInt(feeKept));
  params[5] = new ethereum.EventParam('bounty', ethereum.Value.fromUnsignedBigInt(bounty));
  return newTypedMockEventWithParams<DuelRefunded>(params);
}

describe('handleDuelCreated', () => {
  beforeEach(() => {
    clearStore();
  });

  afterEach(() => {
    clearStore();
  });

  test('creates Duel entity with correct fields', () => {
    const player1 = Address.fromString('0x1111111111111111111111111111111111111111');
    const player2 = Address.fromString('0x2222222222222222222222222222222222222222');
    const duelId = BigInt.fromI32(1);
    const gameType = 1; // COIN_FLIP
    const tier = 1;
    const amount = BigInt.fromI32(1000000); // 1 USDC (6 decimals)

    const event = createDuelCreatedEvent(duelId, player1, player2, gameType, tier, amount);

    handleDuelCreated(event);

    // Duel entity exists
    assert.entityCount('Duel', 1);

    // Check Duel fields
    assert.fieldEquals('Duel', duelId.toString(), 'player1', player1.toHex());
    assert.fieldEquals('Duel', duelId.toString(), 'player2', player2.toHex());
    assert.fieldEquals('Duel', duelId.toString(), 'status', 'ACTIVE');
    assert.fieldEquals('Duel', duelId.toString(), 'gameType', 'COIN_FLIP');
    assert.fieldEquals('Duel', duelId.toString(), 'tier', '1');
    assert.fieldEquals('Duel', duelId.toString(), 'entryAmount', '1000000');
    assert.fieldEquals('Duel', duelId.toString(), 'prizePool', '2000000');
    assert.fieldEquals('Duel', duelId.toString(), 'winner', 'null');
  });

  test('Player aggregate entities exist after DuelCreated', () => {
    const player1 = Address.fromString('0x3333333333333333333333333333333333333333');
    const player2 = Address.fromString('0x4444444444444444444444444444444444444444');
    const duelId = BigInt.fromI32(2);
    const gameType = 2; // DICE
    const tier = 2;
    const amount = BigInt.fromI32(5000000); // 5 USDC

    const event = createDuelCreatedEvent(duelId, player1, player2, gameType, tier, amount);

    handleDuelCreated(event);

    // Both players created via loadOrCreatePlayer
    assert.entityCount('Player', 2);

    assert.fieldEquals('Player', player1.toHex(), 'totalDuels', '0');
    assert.fieldEquals('Player', player2.toHex(), 'totalDuels', '0');
    assert.fieldEquals('Player', player1.toHex(), 'wins', '0');
    assert.fieldEquals('Player', player1.toHex(), 'losses', '0');
    assert.fieldEquals('Player', player1.toHex(), 'totalEntered', '0');
    assert.fieldEquals('Player', player1.toHex(), 'totalWon', '0');
  });
});

describe('handleDuelResolved', () => {
  beforeEach(() => {
    clearStore();
  });

  afterEach(() => {
    clearStore();
  });

  test('updates Duel status, winner, and Player aggregates on resolution', () => {
    const player1 = Address.fromString('0x5555555555555555555555555555555555555555');
    const player2 = Address.fromString('0x6666666666666666666666666666666666666666');
    const duelId = BigInt.fromI32(3);
    const gameType = 1; // COIN_FLIP
    const tier = 1;
    const amount = BigInt.fromI32(2000000); // 2 USDC
    const prize = BigInt.fromI32(3800000); // after fee
    const fee = BigInt.fromI32(200000); // 0.2 USDC
    const seed = BigInt.fromI32(42);

    // Create the duel first
    const createdEvent = createDuelCreatedEvent(duelId, player1, player2, gameType, tier, amount);
    handleDuelCreated(createdEvent);

    // Verify ACTIVE state
    assert.fieldEquals('Duel', duelId.toString(), 'status', 'ACTIVE');
    assert.entityCount('Duel', 1);
    assert.entityCount('Player', 2);

    // Now resolve — player1 wins
    const resolvedEvent = createDuelResolvedEvent(duelId, player1, seed, gameType, prize, fee);
    handleDuelResolved(resolvedEvent);

    // Duel updated
    assert.fieldEquals('Duel', duelId.toString(), 'status', 'RESOLVED');
    assert.fieldEquals('Duel', duelId.toString(), 'winner', player1.toHex());
    assert.fieldEquals('Duel', duelId.toString(), 'seed', seed.toString());
    assert.fieldEquals('Duel', duelId.toString(), 'prize', prize.toString());
    assert.fieldEquals('Duel', duelId.toString(), 'fee', fee.toString());

    // Player1: totalDuels=1, wins=1, losses=0, totalEntered=2000000, totalWon=3800000
    assert.fieldEquals('Player', player1.toHex(), 'totalDuels', '1');
    assert.fieldEquals('Player', player1.toHex(), 'wins', '1');
    assert.fieldEquals('Player', player1.toHex(), 'losses', '0');
    assert.fieldEquals('Player', player1.toHex(), 'totalEntered', '2000000');
    assert.fieldEquals('Player', player1.toHex(), 'totalWon', '3800000');

    // Player2: totalDuels=1, wins=0, losses=1, totalEntered=2000000, totalWon=0
    assert.fieldEquals('Player', player2.toHex(), 'totalDuels', '1');
    assert.fieldEquals('Player', player2.toHex(), 'wins', '0');
    assert.fieldEquals('Player', player2.toHex(), 'losses', '1');
    assert.fieldEquals('Player', player2.toHex(), 'totalEntered', '2000000');
    assert.fieldEquals('Player', player2.toHex(), 'totalWon', '0');
  });

  test('handles player2 winning the duel', () => {
    const player1 = Address.fromString('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    const player2 = Address.fromString('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
    const duelId = BigInt.fromI32(4);
    const gameType = 3; // HIGHER_LOWER
    const tier = 3;
    const amount = BigInt.fromI32(10000000); // 10 USDC
    const prize = BigInt.fromI32(19000000);
    const fee = BigInt.fromI32(1000000);
    const seed = BigInt.fromI32(99);

    const createdEvent = createDuelCreatedEvent(duelId, player1, player2, gameType, tier, amount);
    handleDuelCreated(createdEvent);

    // player2 wins
    const resolvedEvent = createDuelResolvedEvent(duelId, player2, seed, gameType, prize, fee);
    handleDuelResolved(resolvedEvent);

    assert.fieldEquals('Duel', duelId.toString(), 'winner', player2.toHex());

    // player2: wins=1, totalWon=19000000
    assert.fieldEquals('Player', player2.toHex(), 'wins', '1');
    assert.fieldEquals('Player', player2.toHex(), 'totalWon', '19000000');
    assert.fieldEquals('Player', player2.toHex(), 'totalDuels', '1');

    // player1: losses=1, totalWon=0
    assert.fieldEquals('Player', player1.toHex(), 'losses', '1');
    assert.fieldEquals('Player', player1.toHex(), 'totalWon', '0');
  });
});

// Fee accounting. These cases exist because the handler used to compute `halfFee` and never
// accumulate it, so the indexer reported `totalFeesPaid = 0` for every player forever, while the
// fee is the platform's only revenue. The tests pin both the accumulation and the rounding choice:
// player 1 gets the truncated half, player 2 the remainder, so the two always sum to the emitted fee.
describe('fee accounting on DuelResolved', () => {
  beforeEach(() => {
    clearStore();
  });

  afterEach(() => {
    clearStore();
  });

  test('an even fee is attributed in exact halves', () => {
    const player1 = Address.fromString('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    const player2 = Address.fromString('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
    const duelId = BigInt.fromI32(10);
    const amount = BigInt.fromI32(10000000); // 10 USDC
    const prize = BigInt.fromI32(19000000);
    const fee = BigInt.fromI32(1000000); // 1 USDC, even
    const seed = BigInt.fromI32(7);

    handleDuelCreated(createDuelCreatedEvent(duelId, player1, player2, 1, 1, amount));
    handleDuelResolved(createDuelResolvedEvent(duelId, player1, seed, 1, prize, fee));

    assert.fieldEquals('Duel', duelId.toString(), 'fee', '1000000');
    assert.fieldEquals('Player', player1.toHex(), 'totalFeesPaid', '500000');
    assert.fieldEquals('Player', player2.toHex(), 'totalFeesPaid', '500000');
  });

  test('an odd fee still sums to the exact fee (remainder to the last receiver)', () => {
    const player1 = Address.fromString('0xcccccccccccccccccccccccccccccccccccccccc');
    const player2 = Address.fromString('0xdddddddddddddddddddddddddddddddddddddddd');
    const duelId = BigInt.fromI32(11);
    const amount = BigInt.fromI32(10000000);
    const prize = BigInt.fromI32(18999999);
    const fee = BigInt.fromI32(1000001); // odd: halving both sides would lose 1 base unit
    const seed = BigInt.fromI32(8);

    handleDuelCreated(createDuelCreatedEvent(duelId, player1, player2, 1, 1, amount));
    handleDuelResolved(createDuelResolvedEvent(duelId, player2, seed, 1, prize, fee));

    // 1000001 / 2 truncates to 500000 for player 1; player 2 absorbs the remainder (500001).
    // The sum is the emitted fee, so a report over Player totals cannot silently drift.
    assert.fieldEquals('Player', player1.toHex(), 'totalFeesPaid', '500000');
    assert.fieldEquals('Player', player2.toHex(), 'totalFeesPaid', '500001');
    assert.fieldEquals('Duel', duelId.toString(), 'fee', '1000001');
  });

  test('fees accumulate across duels instead of being overwritten', () => {
    const player1 = Address.fromString('0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee');
    const player2 = Address.fromString('0xffffffffffffffffffffffffffffffffffffffff');
    const amount = BigInt.fromI32(5000000);

    const first = BigInt.fromI32(12);
    handleDuelCreated(createDuelCreatedEvent(first, player1, player2, 1, 1, amount));
    handleDuelResolved(
      createDuelResolvedEvent(
        first,
        player1,
        BigInt.fromI32(1),
        1,
        BigInt.fromI32(9500000),
        BigInt.fromI32(500000),
      ),
    );
    assert.fieldEquals('Player', player1.toHex(), 'totalFeesPaid', '250000');

    const second = BigInt.fromI32(13);
    handleDuelCreated(createDuelCreatedEvent(second, player1, player2, 2, 1, amount));
    handleDuelResolved(
      createDuelResolvedEvent(
        second,
        player2,
        BigInt.fromI32(2),
        2,
        BigInt.fromI32(9600000),
        BigInt.fromI32(400000),
      ),
    );

    // 250000 + 200000, not the last value written.
    assert.fieldEquals('Player', player1.toHex(), 'totalFeesPaid', '450000');
    assert.fieldEquals('Player', player2.toHex(), 'totalFeesPaid', '450000');
    assert.fieldEquals('Player', player1.toHex(), 'totalDuels', '2');
  });

  test('a zero fee leaves the aggregate at zero', () => {
    const player1 = Address.fromString('0x1212121212121212121212121212121212121212');
    const player2 = Address.fromString('0x3434343434343434343434343434343434343434');
    const duelId = BigInt.fromI32(14);

    handleDuelCreated(
      createDuelCreatedEvent(duelId, player1, player2, 3, 1, BigInt.fromI32(1000000)),
    );
    handleDuelResolved(
      createDuelResolvedEvent(
        duelId,
        player1,
        BigInt.fromI32(3),
        3,
        BigInt.fromI32(2000000),
        BigInt.fromI32(0),
      ),
    );

    assert.fieldEquals('Player', player1.toHex(), 'totalFeesPaid', '0');
    assert.fieldEquals('Player', player2.toHex(), 'totalFeesPaid', '0');
    assert.fieldEquals('Duel', duelId.toString(), 'fee', '0');
  });

  test('resolving the same duel twice does not double the money counters', () => {
    const player1 = Address.fromString('0x5656565656565656565656565656565656565656');
    const player2 = Address.fromString('0x7878787878787878787878787878787878787878');
    const duelId = BigInt.fromI32(15);
    const amount = BigInt.fromI32(10000000);
    const prize = BigInt.fromI32(19000000);
    const fee = BigInt.fromI32(1000000);

    handleDuelCreated(createDuelCreatedEvent(duelId, player1, player2, 1, 1, amount));
    const resolved = createDuelResolvedEvent(duelId, player1, BigInt.fromI32(21), 1, prize, fee);

    handleDuelResolved(resolved);
    handleDuelResolved(resolved); // replay: same event delivered again

    // Additive counters hold the single-resolution values, not double them.
    assert.fieldEquals('Player', player1.toHex(), 'totalFeesPaid', '500000');
    assert.fieldEquals('Player', player2.toHex(), 'totalFeesPaid', '500000');
    assert.fieldEquals('Player', player1.toHex(), 'totalDuels', '1');
    assert.fieldEquals('Player', player1.toHex(), 'wins', '1');
    assert.fieldEquals('Player', player1.toHex(), 'totalWon', '19000000');
    assert.fieldEquals('Player', player2.toHex(), 'losses', '1');
    assert.entityCount('Player', 2);
    assert.entityCount('Duel', 1);
  });
});

describe('fee accounting on DuelRefunded (expired duels)', () => {
  beforeEach(() => {
    clearStore();
  });

  afterEach(() => {
    clearStore();
  });

  test('an odd fee expired keeps the exact total across both players', () => {
    const player1 = Address.fromString('0x9090909090909090909090909090909090909090');
    const player2 = Address.fromString('0xb0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0');
    const keeper = Address.fromString('0xc0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0');
    const duelId = BigInt.fromI32(21);
    handleDuelCreated(
      createDuelCreatedEvent(duelId, player1, player2, 1, 1, BigInt.fromI32(10000000)),
    );

    handleDuelRefunded(
      createDuelRefundedEvent(
        duelId,
        keeper,
        BigInt.fromI32(4999999),
        BigInt.fromI32(4999999),
        BigInt.fromI32(1000001), // odd fee kept by the platform
        BigInt.fromI32(100000),
      ),
    );

    assert.fieldEquals('Player', player1.toHex(), 'totalFeesPaid', '500000');
    assert.fieldEquals('Player', player2.toHex(), 'totalFeesPaid', '500001');
    assert.fieldEquals('Duel', duelId.toString(), 'fee', '1000001');
  });

  test('a refund delivered twice does not double the fee', () => {
    const player1 = Address.fromString('0x9090909090909090909090909090909090909090');
    const player2 = Address.fromString('0xb0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0');
    const keeper = Address.fromString('0xc0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0');
    const duelId = BigInt.fromI32(22);
    handleDuelCreated(
      createDuelCreatedEvent(duelId, player1, player2, 1, 1, BigInt.fromI32(10000000)),
    );
    const refunded = createDuelRefundedEvent(
      duelId,
      keeper,
      BigInt.fromI32(4500000),
      BigInt.fromI32(4500000),
      BigInt.fromI32(1000000),
      BigInt.fromI32(0),
    );

    handleDuelRefunded(refunded);
    handleDuelRefunded(refunded);

    assert.fieldEquals('Player', player1.toHex(), 'totalFeesPaid', '500000');
    assert.fieldEquals('Player', player2.toHex(), 'totalFeesPaid', '500000');
  });

  test('a duel already resolved is not re-booked by a refund', () => {
    const player1 = Address.fromString('0x9090909090909090909090909090909090909090');
    const player2 = Address.fromString('0xb0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0');
    const keeper = Address.fromString('0xc0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0');
    const duelId = BigInt.fromI32(23);
    handleDuelCreated(
      createDuelCreatedEvent(duelId, player1, player2, 1, 1, BigInt.fromI32(10000000)),
    );

    handleDuelResolved(
      createDuelResolvedEvent(
        duelId,
        player1,
        BigInt.fromI32(31),
        1,
        BigInt.fromI32(19000000),
        BigInt.fromI32(500000),
      ),
    );
    handleDuelRefunded(
      createDuelRefundedEvent(
        duelId,
        keeper,
        BigInt.fromI32(0),
        BigInt.fromI32(0),
        BigInt.fromI32(9000000), // a fee that must be ignored: this duel already settled
        BigInt.fromI32(0),
      ),
    );

    // The resolution's attribution stands untouched.
    assert.fieldEquals('Player', player1.toHex(), 'totalFeesPaid', '250000');
    assert.fieldEquals('Player', player2.toHex(), 'totalFeesPaid', '250000');
    assert.fieldEquals('Duel', duelId.toString(), 'fee', '500000');
    assert.fieldEquals('Duel', duelId.toString(), 'status', 'RESOLVED');
  });

  test('a zero fee expiry leaves the aggregate at zero', () => {
    const player1 = Address.fromString('0x9090909090909090909090909090909090909090');
    const player2 = Address.fromString('0xb0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0');
    const keeper = Address.fromString('0xc0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0');
    const duelId = BigInt.fromI32(24);
    handleDuelCreated(
      createDuelCreatedEvent(duelId, player1, player2, 1, 1, BigInt.fromI32(10000000)),
    );

    handleDuelRefunded(
      createDuelRefundedEvent(
        duelId,
        keeper,
        BigInt.fromI32(5000000),
        BigInt.fromI32(5000000),
        BigInt.fromI32(0),
        BigInt.fromI32(0),
      ),
    );

    assert.fieldEquals('Player', player1.toHex(), 'totalFeesPaid', '0');
    assert.fieldEquals('Player', player2.toHex(), 'totalFeesPaid', '0');
    assert.fieldEquals('Duel', duelId.toString(), 'fee', '0');
  });
});
