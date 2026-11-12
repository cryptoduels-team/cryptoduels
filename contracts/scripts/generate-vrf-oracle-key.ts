/**
 * Generate a fresh secp256k1 keypair for the VRF oracle and print it ONCE.
 *
 * This is an offline utility — the private key must be stored in the operator
 * secret store (Railway secret, 1Password, etc.) and NEVER committed.
 *
 * Usage:
 *   cd contracts && npx tsx scripts/generate-vrf-oracle-key.ts
 *
 * Output: JSON with private_key (ONCE, with warning), pubkeyX, pubkeyY, and
 * keyHash = keccak256(abi.encode([pubkeyX, pubkeyY])) — matching the shape
 * that VRFCoordinator.setOracleKey commits.
 */

import { encodeAbiParameters, keccak256 } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

/** Format a bigint as a 32-byte (64 hex char) zero-padded value. */
function toHex32(v: bigint): `0x${string}` {
  return `0x${v.toString(16).padStart(64, '0')}`;
}

/**
 * Compute the same keyHash that VRFCoordinator.setOracleKey does:
 *   keccak256(abi.encode(pk))  where pk is uint256[2].
 *
 * abi.encode pads each uint256 to 32 bytes (right-aligned).
 * Mirrors VRFCoordinator.sol line 62 exactly.
 */
function deriveKeyHash(pubkeyX: bigint, pubkeyY: bigint): `0x${string}` {
  const encoded = pubkeyX.toString(16).padStart(64, '0') + pubkeyY.toString(16).padStart(64, '0');
  return keccak256(`0x${encoded}`);
}

/**
 * Compute the on-chain keyHash using viem's encoder (cross-check).
 *
 * Verifies against VRFCoordinator.sol line 62:
 *   keyHash = keccak256(abi.encode(pk));
 */
function deriveKeyHashViaViem(pubkeyX: bigint, pubkeyY: bigint): `0x${string}` {
  // viem's encodeAbiParameters mirrors Solidity's abi.encode: each element
  // is padded to 32 bytes (right-aligned) within a 32-byte word.
  const encoded = encodeAbiParameters(
    [{ type: 'uint256' }, { type: 'uint256' }],
    [pubkeyX, pubkeyY],
  );
  return keccak256(encoded);
}

function main(): void {
  // Generate a fresh private key. viem's generatePrivateKey returns a
  // 32-byte hex string (0x-prefixed).
  const privateKey = generatePrivateKey();
  const account = privateKeyToAccount(privateKey);

  // Derive the on-chain point coordinates (secp256k1 affine x, y).
  // viem's privateKeyToAccount returns .publicKey (uncompressed: 0x04 || x || y).
  // The first 32 bytes = x, next 32 bytes = y.
  const xHex = `0x${account.publicKey.slice(2, 66)}`;
  const yHex = `0x${account.publicKey.slice(66, 130)}`;
  const pubkeyX = BigInt(xHex);
  const pubkeyY = BigInt(yHex);

  // Compute the keyHash that the coordinator will store.
  const keyHashA = deriveKeyHash(pubkeyX, pubkeyY);
  const keyHashB = deriveKeyHashViaViem(pubkeyX, pubkeyY);

  // Cross-verify both computations agree (safety net).
  if (keyHashA !== keyHashB) {
    console.error(`INTERNAL: keyHash mismatch — manual: ${keyHashA} vs viem: ${keyHashB}`);
    process.exit(2);
  }

  // Emit JSON — the private key must be stored securely and NEVER committed.
  const output = {
    warning:
      'STORE THIS PRIVATE KEY SECURELY — it is displayed ONCE and NEVER stored by this tool. ' +
      'Add it to the operator secret store (Railway, 1Password, etc.) before closing this terminal.',
    private_key: privateKey,
    pubkeyX: pubkeyX.toString(),
    pubkeyY: pubkeyY.toString(),
    address: account.address,
    keyHash: keyHashA,
  };

  console.log(JSON.stringify(output, null, 2));

  // Also print the env var lines for easy copy-paste into .env or Railway:
  console.log('\n--- Copy-paste to .env or Railway ---');
  console.log(`VRF_ORACLE_PUBKEY_X=${toHex32(pubkeyX)}`);
  console.log(`VRF_ORACLE_PUBKEY_Y=${toHex32(pubkeyY)}`);
  console.log(`keyHash=${keyHashA}`);
}

main();
