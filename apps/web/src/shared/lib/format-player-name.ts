/** Player name formatting — RNS name with truncated address fallback. */

export function truncateAddress(address: string): string {
  if (!address || address.length < 12) return address ?? '';
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export interface PlayerNameInput {
  rnsName?: string | null;
  address: string;
}

function isValidRnsName(name: string): boolean {
  return typeof name === 'string' && name.endsWith('.ron') && name.length > 4;
}

export function formatPlayerName({ rnsName, address }: PlayerNameInput): string {
  if (!address) return '';
  if (rnsName && isValidRnsName(rnsName)) return rnsName;
  return truncateAddress(address);
}
