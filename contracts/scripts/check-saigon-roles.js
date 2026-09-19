import 'dotenv/config';
import { createPublicClient, http, keccak256, toBytes } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { saigon } from './lib/saigon.js';
const PROXY = '0xf46e56fd9db7b3d6cb1ef27baa94c14438f27b7e';
const OPERATOR_ROLE = keccak256(toBytes('OPERATOR_ROLE'));
const DEFAULT_ADMIN_ROLE = '0x0000000000000000000000000000000000000000000000000000000000000000';
const HAS_ROLE_ABI = [
    {
        type: 'function',
        name: 'hasRole',
        stateMutability: 'view',
        inputs: [{ type: 'bytes32' }, { type: 'address' }],
        outputs: [{ type: 'bool' }],
    },
];
const pk = process.env.DEPLOYER_PRIVATE_KEY;
const account = privateKeyToAccount(pk);
const client = createPublicClient({ chain: saigon, transport: http() });
const isAdmin = await client.readContract({
    address: PROXY,
    abi: HAS_ROLE_ABI,
    functionName: 'hasRole',
    args: [DEFAULT_ADMIN_ROLE, account.address],
});
const isOperator = await client.readContract({
    address: PROXY,
    abi: HAS_ROLE_ABI,
    functionName: 'hasRole',
    args: [OPERATOR_ROLE, account.address],
});
console.log(`Deployer ${account.address}:`);
console.log(`  DEFAULT_ADMIN_ROLE: ${isAdmin}`);
console.log(`  OPERATOR_ROLE: ${isOperator}`);
//# sourceMappingURL=check-saigon-roles.js.map