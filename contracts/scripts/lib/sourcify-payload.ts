/**
 * Sourcify verification payload — pure, network-free.
 *
 * Separated from the CLI so the request shape can be unit-tested: Sourcify's
 * schema is the part that breaks silently when it changes, and a failure there
 * looks identical to "the contract does not match".
 */

/** Pins which contract of the standard-json input is being verified. */
export const CONTRACT_IDENTIFIER = 'contracts/CryptoDuelsVault.sol:CryptoDuelsVault';

export interface SourcifyBuildInfo {
  readonly solcVersion: string;
  readonly input: {
    readonly sources: Record<string, unknown>;
    readonly settings: Record<string, unknown>;
  };
}

export interface SourcifyVerifyPayload {
  readonly stdJsonInput: {
    readonly language: 'Solidity';
    readonly sources: Record<string, unknown>;
    readonly settings: Record<string, unknown>;
  };
  readonly compilerVersion: string;
  readonly contractIdentifier: string;
}

/**
 * Build the Sourcify v2 request body from a Hardhat build info.
 *
 * The whole source set travels with the request: Sourcify rebuilds the contract
 * from it, so a partial input would be rejected or silently mismatched.
 */
export function buildVerifyPayload(buildInfo: SourcifyBuildInfo): SourcifyVerifyPayload {
  return {
    stdJsonInput: {
      language: 'Solidity',
      sources: buildInfo.input.sources,
      settings: buildInfo.input.settings,
    },
    compilerVersion: buildInfo.solcVersion,
    contractIdentifier: CONTRACT_IDENTIFIER,
  };
}
