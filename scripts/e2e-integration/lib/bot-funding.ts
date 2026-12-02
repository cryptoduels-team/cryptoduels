/**
 * Bot funding for the Saigon e2e stack (PR #1814 follow-up).
 *
 * The matchmaking bot must be able to SETTLE the pairing on-chain (ADR-0036):
 * `botEnterQueue` signs its own `enterQueue` and the saga's
 * `createDuelFromQueue` carries the VRF fee — so the bot wallet needs RON for
 * gas and USDC escrowed in the vault (constitutions #6/#8: an offer may only
 * fire when the bot can pair). globalSetup tops the bot up from the operator
 * wallet once, when `PRIVATE_KEY_BOT` is present in the secrets env.
 *
 * Idempotent: every transfer/deposit reads the current balance first and only
 * sends the missing amount; the deposit skips entirely when the vault balance
 * already covers one tier-1 entry. Chain-pinned to Saigon (chainId 202601).
 */

import type { Address, PublicClient } from 'viem';
import { createWalletClient, formatUnits, http, nonceManager } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

/** Tier-1 entry (1 USDC) plus headroom for two entries in one run. */
const MIN_BOT_VAULT_USDC = 3_000_000n; // 3 USDC (6 decimals)

/** Gas headroom: enterQueue + createDuelFromQueue + VRF fee (mirror top-up playbook). */
const BOT_RON_TARGET = 300_000_000_000_000_000n; // 0.3 RON in wei

/** Exact-approval + deposit ABI the bot funding path signs. */
const botFundingAbi = [
  {
    type: 'function',
    name: 'balances',
    stateMutability: 'view',
    inputs: [{ type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { type: 'address' },
      { type: 'uint256' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'deposit',
    stateMutability: 'nonpayable',
    inputs: [{ type: 'uint256' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'allowance',
    stateMutability: 'view',
    inputs: [
      { type: 'address' },
      { type: 'address' },
    ],
    outputs: [{ type: 'uint256' }],
  },
] as const;

/** ERC20 transfer — the operator funds the bot's wallet (setup-bot-wallet parity). */
const botFundingTransferAbi = [
  {
    type: 'function',
    name: 'transfer',
    stateMutability: 'nonpayable',
    inputs: [
      { type: 'address' },
      { type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
  },
] as const;

export interface FundBotDeps {
  readonly publicClient: PublicClient;
  /** Wallet holding USDC / RON — the operator in the e2e harness. */
  readonly operatorPk: Hex;
  readonly botPk: Hex;
  readonly chainId: number;
  readonly rpcUrl: string;
  readonly vault: Address;
  readonly usdc: Address;
  readonly log?: (msg: string) => void;
}

/**
 * Fund the bot for a full bot-offer run: RON from the operator wallet and a
 * vault deposit of tier-1 stake. Every step is idempotent on current balances.
 */
export async function fundBot(deps: FundBotDeps): Promise<void> {
  const { publicClient, chainId, rpcUrl, vault, usdc, log } = deps;
  const bot = privateKeyToAccount(deps.botPk, { nonceManager });
  const operator = createWalletClient({
    account: privateKeyToAccount(deps.operatorPk, { nonceManager }),
    chain: {
      id: chainId,
      name: 'saigon',
      nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
      rpcUrls: { default: { http: [rpcUrl] } },
    },
    transport: http(rpcUrl),
  });
  const botWallet = createWalletClient({
    account: bot,
    chain: {
      id: chainId,
      name: 'saigon',
      nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
      rpcUrls: { default: { http: [rpcUrl] } },
    },
    transport: http(rpcUrl),
  });

  // 1. RON for gas (enterQueue + createDuelFromQueue carry the VRF fee).
  const botRon = await publicClient.getBalance({ address: bot.address });
  if (botRon < BOT_RON_TARGET) {
    const need = BOT_RON_TARGET - botRon;
    const hash = await operator.sendTransaction({ to: bot.address, value: need });
    await publicClient.waitForTransactionReceipt({ hash });
    log?.(`bot topped up ${formatUnits(need, 18)} RON → ${bot.address}`);
  }

  // 2. USDC to the bot's wallet (vault deposit transfers FROM the bot —
  // matched to the canonical setup-bot-wallet.ts funding step).
  const depositTopUp = 500_000_000n; // 500 USDC wallet balance, per setup-bot-wallet

  // 3. Vault escrow: exact approve + deposit (approval flows skill).
  const escrowed = (await publicClient.readContract({
    address: vault,
    abi: botFundingAbi,
    functionName: 'balances',
    args: [bot.address],
  } as never)) as bigint;
  if (escrowed < MIN_BOT_VAULT_USDC) {
    const need = MIN_BOT_VAULT_USDC - escrowed;
    // Pre-step: move USDC operator → bot so the vault deposit can pull from it.
    const transferHash = await operator.writeContract({
      address: usdc,
      abi: botFundingTransferAbi,
      functionName: 'transfer',
      args: [bot.address, depositTopUp],
    });
    await publicClient.waitForTransactionReceipt({ hash: transferHash });
    log?.(`bot wallet funded with ${formatUnits(depositTopUp, 6)} USDC`);
    const approvalHash = await botWallet.writeContract({
      address: usdc,
      abi: botFundingAbi,
      functionName: 'approve',
      args: [vault, need],
    });
    await publicClient.waitForTransactionReceipt({ hash: approvalHash });
    const depositHash = await botWallet.writeContract({
      address: vault,
      abi: botFundingAbi,
      functionName: 'deposit',
      args: [need],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: depositHash });
    log?.(`bot deposit ${formatUnits(need, 6)} USDC → ${receipt.status}`);
  }
}
