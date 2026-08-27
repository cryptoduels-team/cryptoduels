/**
 * Balance event handlers — Deposited / Withdrawn.
 *
 * @security Post-fact only — funds already moved on-chain by the Vault.
 * These handlers update the in-memory wide-logger feed and emit a
 * BalanceChanged domain event so subscribers (e.g. UI push) can react.
 * No fund movement happens here.
 */

import type { Log } from 'viem';
import type { TypedEventBus } from '../infra/event-bus.js';
import { wideLogger } from '../infra/wide-logger.js';
import { logger } from '../logger.js';
import type { DepositedArgs, WithdrawnArgs } from './types.js';
import { FundAction } from './fund-action.js';

interface BalanceDeps {
  readonly bus?: TypedEventBus;
}

export function handleDepositedEvent(args: DepositedArgs, log: Log, deps: BalanceDeps): void {
  const player = args.player.toLowerCase() as `0x${string}`;
  logger.info('event:deposited', {
    action: FundAction.deposit,
    playerId: player,
    amount: args.amount.toString(),
    txHash: log.transactionHash,
    timestamp: new Date().toISOString(),
  });

  deps.bus?.emit('BalanceChanged', {
    address: player,
    type: 'deposit',
    amount: args.amount.toString(),
    txHash: log.transactionHash ?? '',
  });

  wideLogger.balanceChanged({
    address: player,
    type: 'deposit',
    amount: args.amount.toString(),
    txHash: log.transactionHash ?? '',
  });
}

export function handleWithdrawnEvent(args: WithdrawnArgs, log: Log, deps: BalanceDeps): void {
  const player = args.player.toLowerCase() as `0x${string}`;
  logger.info('event:withdrawn', {
    action: FundAction.withdrawal,
    playerId: player,
    amount: args.amount.toString(),
    txHash: log.transactionHash,
    timestamp: new Date().toISOString(),
  });

  deps.bus?.emit('BalanceChanged', {
    address: player,
    type: 'withdrawal',
    amount: args.amount.toString(),
    txHash: log.transactionHash ?? '',
  });

  wideLogger.balanceChanged({
    address: player,
    type: 'withdrawal',
    amount: args.amount.toString(),
    txHash: log.transactionHash ?? '',
  });
}
