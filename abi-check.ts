import { vaultAbi } from './apps/web/src/contracts/vault-abi';
type Names = (typeof vaultAbi)[number]['name'];
const n: Names = 'totally-not-a-function';
export const marker = n;
