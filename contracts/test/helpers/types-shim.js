/**
 * Lift a viem deployContract() result ({address, abi}) into a full contract
 * type that exposes .read and .write. The runtime object already has these
 * methods — this is only for the type system (dual viem versions in monorepo).
 *
 * @example
 *   const vault = toContract(await viem.deployContract('CryptoDuelsVault', [vrfAddress]));
 *   await vault.read.balances([owner]);
 */
export function toContract(contract) {
    return contract;
}
//# sourceMappingURL=types-shim.js.map