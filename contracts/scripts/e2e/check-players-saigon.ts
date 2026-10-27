/**
 * Read-only check: do the two test players have what a skill duel needs?
 *
 * Chess (gameType 3) is the only duel that can be proven end-to-end on Saigon
 * today: chance games need the Ronin VRF coordinator, which does not fulfil
 * requests on demand on testnet. Chess needs no VRF at all, so the flow is
 * intent -> join -> DuelCreated, all with the players' own gas.
 *
 * This script spends nothing and prints only public balances.
 */
import { createPublicClient, formatUnits, http } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const RPC = process.env.SAIGON_RPC_URL ?? 'https://saigon-testnet.roninchain.com/rpc';
const USDC = (process.env.USDC_ADDRESS ??
  '0x067fbff8990c58ab90bae3c97241c5d736053f77') as `0x${string}`;

const erc20Abi = [
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
  {
    name: 'allowance',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ type: 'uint256' }],
  },
] as const;

const VAULT = (process.env.VAULT_ADDRESS ??
  '0xc36fb6069f7104447553415d73b25eb9ffde3cac') as `0x${string}`;

const client = createPublicClient({ transport: http(RPC) });

async function main(): Promise<void> {
  const block = await client.getBlockNumber();
  console.log(`saigon block ${block}`);

  for (const [label, envVar] of [
    ['A', 'PLAYER_A_PK'],
    ['B', 'PLAYER_B_PK'],
  ] as const) {
    const pk = process.env[envVar];
    if (pk === undefined || !pk.startsWith('0x')) {
      console.log(`${label}: ${envVar} missing — cannot check`);
      continue;
    }
    const account = privateKeyToAccount(pk as `0x${string}`);
    const [ron, usdc, allowance] = await Promise.all([
      client.getBalance({ address: account.address }),
      client.readContract({
        address: USDC,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [account.address],
      }),
      client.readContract({
        address: USDC,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [account.address, VAULT],
      }),
    ]);
    console.log(
      `${label} ${account.address} RON=${formatUnits(ron, 18)} USDC=${formatUnits(usdc, 6)} allowance=${formatUnits(allowance, 6)}`,
    );
  }
}

await main();
