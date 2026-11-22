/**
 * Pre-flight for upgrade scripts: the artifact on disk must be a fresh
 * production-config compile before any transaction is signed.
 *
 * Why: on 2026-11-21 the v12 upgrade script loaded a stale artifact compiled
 * with the legacy (non-viaIR) pipeline — 27288 deployed bytes, over the EIP-170
 * limit — and burned a signed transaction discovering it (CreateContractSizeLimit
 * revert). The repo's deploy path already guards this
 * (rocketh deploy-guard assertDeployableBytecode); the upgrade path did not.
 *
 * Force-compiling here makes the stale-artifact class impossible at the exact
 * point of use: whatever wrote artifacts/ before us is overwritten by a compile
 * with the checked-in hardhat.config.ts settings.
 */

import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const EIP170_LIMIT = 24576;

export interface FreshArtifactCheck {
  artifactPath: string;
  deployedBytes: number;
}

/**
 * Force a production compile and assert the artifact's deployed bytecode fits
 * EIP-170. Throws (aborting the calling upgrade script BEFORE signing) when the
 * artifact is missing or oversized.
 */
export function assertFreshProductionArtifact(artifactPath: string): FreshArtifactCheck {
  const contractsRoot = resolve(import.meta.dirname ?? '.', '../..');
  execSync('npx hardhat compile --force', { cwd: contractsRoot, stdio: 'inherit' });

  const artifact = JSON.parse(readFileSync(artifactPath, 'utf8')) as {
    deployedBytecode: string;
  };
  const deployedBytes = (artifact.deployedBytecode.length - 2) / 2;
  if (deployedBytes > EIP170_LIMIT) {
    throw new Error(
      `Artifact is ${deployedBytes} bytes, over the ${EIP170_LIMIT} EIP-170 limit — ` +
        'it cannot be deployed. Slim the contract before upgrading.',
    );
  }
  console.log(
    `[pre-flight] ${resolve(artifactPath).split(/[\\/]/).pop()}: ${deployedBytes} bytes (limit ${EIP170_LIMIT}) — fresh compile OK`,
  );
  return { artifactPath, deployedBytes };
}
