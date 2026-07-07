/** Player name formatting — RNS name with truncated address fallback. */

export function truncateAddress(
  address: string,
  frontLength: number = 6,
  backLength: number = 4,
): string {
  if (!address || address.length < frontLength + backLength + 3)
    return address ?? '';
  return `${address.slice(0, frontLength)}...${address.slice(-backLength)}`;
}

export interface PlayerNameInput {
  rnsName?: string | null;
  address: string;
}

export interface PlayerNameListInput {
  rnsName?: string | null;
  address: string;
}

export interface FormatPlayerNameOptions {
  /** Characters to show on the front side of truncation (default: 6). */
  truncationFront?: number;
  /** Characters to show on the back side of truncation (default: 4). */
  truncationBack?: number;
  /** Include checksummed address in tooltip (default: false). */
  checksum?: boolean;
}

const VALID_RNS_RE =
  /^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])?\.(ron|ron\.id)$/;

/** Standalone RNS name validator. */
export function isValidRnsName(name: string): boolean {
  return VALID_RNS_RE.test(name);
}

function resolveDisplay(name: string | null | undefined): string | null {
  if (!name) return null;
  if (isValidRnsName(name)) return name;
  // .ron.id ENS cross-chain bridge support
  if (name.endsWith('.ron.id')) return name;
  return null;
}

export function formatPlayerName(
  input: PlayerNameInput,
  options?: FormatPlayerNameOptions,
): string {
  const { truncationFront = 6, truncationBack = 4 } = options ?? {};
  const { rnsName, address } = input;
  if (!address) return '';
  const resolved = resolveDisplay(rnsName);
  if (resolved) return resolved;
  return truncateAddress(address, truncationFront, truncationBack);
}

export function formatPlayerNameList(
  players: PlayerNameListInput[],
  options?: FormatPlayerNameOptions,
): string[] {
  return players.map((p) => formatPlayerName(p, options));
}
