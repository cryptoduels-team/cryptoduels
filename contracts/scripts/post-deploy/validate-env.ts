/**
 * Pure validation for the separate-attestor-role post-deploy script.
 * Exported for independent testing.
 *
 * ADR-0024 §6: the attestor key MUST NOT equal the operator key.
 */

import { getAddress, isAddress } from 'viem';

/**
 * Validate the environment variables required by the attestor-separation script.
 * @returns { { valid: true } | { valid: false; reason: string } }
 */
export function validateEnv(): { valid: true } | { valid: false; reason: string } {
  const attestor = process.env.ATTESTOR_ADDRESS;
  const operator = process.env.OPERATOR_ADDRESS;

  if (!attestor) {
    return {
      valid: false,
      reason:
        'ATTESTOR_ADDRESS not set in .env. Set ATTESTOR_ADDRESS=<dedicated attestor address> in .env',
    };
  }
  if (!isAddress(attestor)) {
    return {
      valid: false,
      reason: `ATTESTOR_ADDRESS is not a valid Ethereum address: ${attestor}`,
    };
  }
  if (!operator) {
    return {
      valid: false,
      reason: 'OPERATOR_ADDRESS not set in .env. Set OPERATOR_ADDRESS=<operator address> in .env',
    };
  }
  if (!isAddress(operator)) {
    return {
      valid: false,
      reason: `OPERATOR_ADDRESS is not a valid Ethereum address: ${operator}`,
    };
  }
  if (getAddress(attestor) === getAddress(operator)) {
    return {
      valid: false,
      reason:
        'ATTESTOR_ADDRESS must NOT equal OPERATOR_ADDRESS — they must be separate keys (ADR-0024 §6)',
    };
  }
  return { valid: true };
}
