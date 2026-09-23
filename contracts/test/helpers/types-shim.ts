/**
 * Type shim for viem deployContract() result.
 *
 * viem 2.55.x (contracts/ @2.55.2 via pnpm store) narrows the return type of
 * viem.deployContract() to `{ address, abi }` — losing `.read`/`.write`
 * inference that works in viem@2.55.8 (root hoisted). Only affects the type
 * checker, not runtime.
 *
 * Workaround: cast the contract object to this shape which exposes
 * .read/.write at the type level. The runtime object already has these
 * methods (viem injects them).
 *
 * See: viem#4006, monorepo dual-viem versions.
 */
import type { GetContractReturnType } from 'viem';

/**
 * Lift a viem deployContract() result ({address, abi}) into a full contract
 * type that exposes .read and .write. The runtime object already has these
 * methods — this is only for the type system (dual viem versions in monorepo).
 *
 * @example
 *   const vault = toContract(await viem.deployContract('CryptoDuelsVault', [vrfAddress]));
 *   await vault.read.balances([owner]);
 */
export function toContract<const Abi extends readonly unknown[]>(contract: {
  readonly address: `0x${string}`;
  readonly abi: Abi;
}): GetContractReturnType<Abi> {
  // Cast through unknown because viem's deployContract return type is {address, abi}
  // in the contracts/ viem version (dual-viem monorepo), losing .read/.write inference.
  return contract as unknown as GetContractReturnType<Abi>;
}
