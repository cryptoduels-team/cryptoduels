import { createPublicClient, http } from 'viem';

const SAIGON_RPC = 'https://saigon-testnet.roninchain.com/rpc';
const VAULT = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const USDC = '0x067FBFf8990c58Ab90BaE3c97241C5d736053F77';
const A = '0xaBBE31792BE2403967FF0DA0ee7E5e910D84cf52';
const B = '0x9b3F24fb5AE8a8A3214F49bB93517393F0466B29';

const chain = {
  id: 202601,
  name: 'Saigon',
  nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
  rpcUrls: { default: { http: [SAIGON_RPC] } },
};
const c = createPublicClient({ chain, transport: http(SAIGON_RPC) });

const abi = [
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'balances',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'address' }],
    name: 'inDuel',
    outputs: [{ type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'totalEscrow',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [],
    name: 'nextDuelId',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [{ name: '', type: 'uint256' }],
    name: 'duels',
    outputs: [
      { name: 'player1', type: 'address' },
      { name: 'player2', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'gameType', type: 'uint8' },
      { name: 'tier', type: 'uint8' },
      { name: 'status', type: 'uint8' },
      { name: 'createdBlock', type: 'uint256' },
      { name: 'vrfRequestHash', type: 'bytes32' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
];
const erc20 = [
  {
    inputs: [{ name: 'a', type: 'address' }],
    name: 'balanceOf',
    outputs: [{ type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
];

const [balA, balB, inDuelA, inDuelB, totalEscrow, vaultUsdc, currentBlock] = await Promise.all([
  c.readContract({ address: VAULT, abi, functionName: 'balances', args: [A] }),
  c.readContract({ address: VAULT, abi, functionName: 'balances', args: [B] }),
  c.readContract({ address: VAULT, abi, functionName: 'inDuel', args: [A] }),
  c.readContract({ address: VAULT, abi, functionName: 'inDuel', args: [B] }),
  c.readContract({ address: VAULT, abi, functionName: 'totalEscrow' }),
  c.readContract({ address: USDC, abi: erc20, functionName: 'balanceOf', args: [VAULT] }),
  c.getBlockNumber(),
]);
// One-shot debug constant. CryptoDuelsVault does NOT expose `nextDuelId()` as a
// public getter — the only way to derive it live is to iterate `duels(id)` from
// 0 until you hit an empty slot (player1 == address(0)), which is expensive.
// For ad-hoc diagnostics, set this manually to (latest duelId you care about + 1)
// and re-run. As of 2026-05-16 run #1 of Saigon E2E, duel #80 was the last test
// duel (stuck ACTIVE pending B1 vault gas formula upgrade — engram #1543).
const LAST_KNOWN_DUEL_ID_PLUS_ONE = 81n;
const nextDuelId = LAST_KNOWN_DUEL_ID_PLUS_ONE;

console.log('========== Vault state ==========');
console.log('USDC balance vault     :', vaultUsdc, '=', Number(vaultUsdc) / 1e6, 'USDC');
console.log('totalEscrow            :', totalEscrow, '=', Number(totalEscrow) / 1e6, 'USDC');
console.log('balances[A]            :', balA, '=', Number(balA) / 1e6, 'USDC');
console.log('balances[B]            :', balB, '=', Number(balB) / 1e6, 'USDC');
console.log('inDuel[A]              :', inDuelA);
console.log('inDuel[B]              :', inDuelB);
console.log('nextDuelId             :', nextDuelId);
console.log('currentBlock           :', currentBlock);

const lastDuelId = nextDuelId - 1n;
if (lastDuelId >= 0n) {
  const duel = await c.readContract({
    address: VAULT,
    abi,
    functionName: 'duels',
    args: [lastDuelId],
  });
  console.log('========== Last duel #' + lastDuelId + ' ==========');
  console.log('  player1:', duel[0]);
  console.log('  player2:', duel[1]);
  console.log('  amount :', duel[2], '=', Number(duel[2]) / 1e6, 'USDC');
  console.log('  gameType:', duel[3]);
  console.log('  tier   :', duel[4]);
  console.log('  status :', duel[5], '(0=Active, 1=Resolved, 2=Cancelled)');
  console.log('  createdBlock:', duel[6]);
  console.log('  vrfRequestHash:', duel[7]);
  console.log('  blocks elapsed:', currentBlock - duel[6]);
}
