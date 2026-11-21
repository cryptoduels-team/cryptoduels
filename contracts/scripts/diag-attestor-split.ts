/**
 * ATTESTOR split diagnostic (security-audit run-2, ODD spec S6).
 *
 * `initialize()` grants ATTESTOR_ROLE to the operator for deployment convenience
 * (`CryptoDuelsVaultSkill.sol`), and ADR-0024 mandates a dedicated attestation
 * key before mainnet. This post-deploy gate reads the vault's AccessControl
 * state and reports the key concentration of the three privileged roles:
 *
 *   - OPERATOR_ROLE     — break-glass operator (duel management)
 *   - ATTESTOR_ROLE     — EIP-712 skill-result attestations
 *   - DEFAULT_ADMIN_ROLE — admin / owner
 *
 * Verdict: exits 0 when ATTESTOR_ROLE is NOT on the operator key; exits 1 with
 * a remediation message when it still is. `--allow-concentrated` (testnet use)
 * downgrades the concentrated case to WARN + exit 0.
 *
 * Pure read: signs nothing, sends nothing.
 *
 * Usage (from contracts/):
 *   node --import tsx scripts/diag-attestor-split.ts --operator 0x...
 *   node --import tsx scripts/diag-attestor-split.ts --allow-concentrated
 *
 * Env: OPERATOR_ADDRESS (required unless --operator is passed — there is no
 *      silent default; the pre-rotation operator is retired), SAIGON_RPC_URL,
 *      VAULT_PROXY_ADDRESS (falls back to ADDRESSES.saigon.vault).
 */

import 'dotenv/config';
import {
  type Address,
  createPublicClient,
  type Hex,
  http,
  isAddress,
  keccak256,
  toBytes,
  toHex,
} from 'viem';
import { ADDRESSES } from '../../packages/shared/src/constants/addresses.js';
import { saigon } from './lib/saigon.js';

// Retired pre-rotation operator (0x257cAd0e46E98c155765060Bed21DF70EbB5D11e) —
// documentation only. The gate no longer falls back to it: after the ATTESTOR
// rotation a bare run would audit a retired key and can print a false PASS
// for checklist A24, so the operator address must be explicit (fail-closed).
// ERC-1967 proxy admin slot — the address the deploy scripts point the
// proxy admin at; the standing candidate for DEFAULT_ADMIN_ROLE.
// Computed, not hardcoded: keccak256('eip1967.proxy.admin') - 1, so the
// constant cannot drift from the spec again.
const ERC1967_ADMIN_SLOT: Hex = toHex(BigInt(keccak256(toBytes('eip1967.proxy.admin'))) - 1n);

const OPERATOR_ROLE: Hex = keccak256(toBytes('OPERATOR_ROLE'));
const ATTESTOR_ROLE: Hex = keccak256(toBytes('ATTESTOR_ROLE'));
// The zero bytes32: DEFAULT_ADMIN_ROLE in AccessControl and, coincidentally,
// the marker of an empty (unset) ERC-1967 admin slot.
const DEFAULT_ADMIN_ROLE: Hex =
  '0x0000000000000000000000000000000000000000000000000000000000000000';

const HAS_ROLE_ABI = [
  {
    type: 'function',
    name: 'hasRole',
    stateMutability: 'view',
    inputs: [
      { name: 'role', type: 'bytes32' },
      { name: 'account', type: 'address' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
] as const;

function argValue(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function main(): Promise<void> {
  const allowConcentrated = process.argv.includes('--allow-concentrated');
  // Fail-closed: no silent default operator. After the director's ATTESTOR
  // rotation the pre-rotation key is retired, and a bare run defaulting to it
  // checks the wrong account and can print a false PASS for checklist A24.
  const explicit = argValue('--operator') ?? process.env.OPERATOR_ADDRESS;
  if (!explicit) {
    console.error(
      'No operator address: pass --operator 0x... or set OPERATOR_ADDRESS. ' +
        'No silent default — the pre-rotation operator is retired; guessing a key would ' +
        'audit the wrong account and can print a false PASS for checklist A24.',
    );
    process.exit(2);
  }
  const operator = explicit.toLowerCase() as Address;
  if (!isAddress(operator)) {
    throw new Error(`operator must be a valid address, got: ${operator}`);
  }

  const vault = (process.env.VAULT_PROXY_ADDRESS ?? ADDRESSES.saigon.vault) as Address;
  if (!vault) throw new Error('No vault proxy: set VAULT_PROXY_ADDRESS or ADDRESSES.saigon.vault');

  const publicClient = createPublicClient({ chain: saigon, transport: http() });
  const hasRole = (role: Hex, account: Address) =>
    publicClient.readContract({
      address: vault,
      abi: HAS_ROLE_ABI,
      functionName: 'hasRole',
      args: [role, account],
    }) as Promise<boolean>;

  // AccessControl exposes no enumeration of role members, so the holders are
  // checked against the known candidates: the operator EOA and the ERC-1967
  // proxy admin (the account the deploy scripts point admin at).
  const adminSlot = (await publicClient.getStorageAt({
    address: vault,
    slot: ERC1967_ADMIN_SLOT,
  })) as `0x${string}`;
  const proxyAdmin = `0x${adminSlot.slice(-40)}` as Address;
  const candidates: Array<{ label: string; address: Address }> = [
    { label: 'operator', address: operator },
    ...(adminSlot === DEFAULT_ADMIN_ROLE ? [] : [{ label: 'proxy admin', address: proxyAdmin }]),
  ];

  const roles: Array<{ name: string; role: Hex }> = [
    { name: 'OPERATOR_ROLE', role: OPERATOR_ROLE },
    { name: 'ATTESTOR_ROLE', role: ATTESTOR_ROLE },
    { name: 'DEFAULT_ADMIN_ROLE', role: DEFAULT_ADMIN_ROLE },
  ];

  console.log('');
  console.log('=== ATTESTOR split diagnostic (read-only) ===');
  console.log(`Vault:        ${vault}`);
  console.log(`Operator:     ${operator}`);
  if (adminSlot !== DEFAULT_ADMIN_ROLE) console.log(`Proxy admin:  ${proxyAdmin}`);
  console.log('');
  console.log(`${'role'.padEnd(20)}${candidates.map((c) => c.label.padEnd(14)).join('')}`);

  const matrix: Record<string, boolean[]> = {};
  for (const { name, role } of roles) {
    const holders = await Promise.all(candidates.map((c) => hasRole(role, c.address)));
    matrix[name] = holders;
    console.log(
      `${name.padEnd(20)}${holders.map((h) => (h ? 'yes'.padEnd(14) : 'no'.padEnd(14))).join('')}`,
    );
  }

  const attestorOnOperator = matrix.ATTESTOR_ROLE[0] === true;
  const operatorHolds = roles.filter(({ name }) => matrix[name][0]).map(({ name }) => name);
  console.log('');
  console.log(
    `Concentration: operator holds ${operatorHolds.length > 0 ? operatorHolds.join(', ') : 'none of the checked roles'}.`,
  );

  if (attestorOnOperator) {
    const verdict = allowConcentrated
      ? 'WARN: ATTESTOR_ROLE is still concentrated on the operator key (allowed by --allow-concentrated, testnet only).'
      : 'FAIL: ATTESTOR_ROLE is still on the operator key. Remediation before mainnet (ADR-0024; see the ATTESTOR_ROLE comment in initialize() of CryptoDuelsVaultSkill.sol): grant ATTESTOR_ROLE to a dedicated attestation key and revoke it from the operator.';
    console.log(`\n${verdict}`);
    if (!allowConcentrated) process.exit(1);
    return;
  }

  console.log('PASS: ATTESTOR_ROLE is not on the operator key.');
}

main().catch((err) => {
  console.error('\nDiagnostic failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
