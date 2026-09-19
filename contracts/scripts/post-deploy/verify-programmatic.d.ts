/**
 * Programmatic Sourcify v2 verification for deployed contracts.
 *
 * Uses the Sourcify v2 REST API directly (no extra dependencies) to verify
 * deployed contracts. Integrates into post-deploy scripts, CI, etc.
 *
 * Usage as a library:
 *   import { verifyDeployment } from './scripts/post-deploy/verify-programmatic.js';
 *   const ok = await verifyDeployment({ address, chainId, artifact });
 *
 * Usage standalone:
 *   cd contracts && npx hardhat run scripts/post-deploy/verify-programmatic.ts \
 *     --network ronin
 *
 * Requires .env:
 *   VERIFY_ADDRESS        — deployed contract address
 *   CHAIN_ID              — Ronin chain ID (2020 mainnet, 202601 Saigon)
 *   SOURCIFY_SERVER_URL   — Sourcify server URL (default: https://sourcify.roninchain.com/server)
 *   ARTIFACT_PATH         — path to the deployment JSON artifact
 */
import 'dotenv/config';
import { type Address } from 'viem';
export interface VerifyOptions {
    /** Deployed contract address */
    address: Address;
    /** Chain ID: 2020 (Ronin mainnet) or 202601 (Saigon testnet) */
    chainId: number;
    /** Deployment artifact (from deployments/<network>/). Must have `address`, `metadata`, `bytecode`. */
    artifact: Record<string, unknown>;
    /** Sourcify server URL — Ronin uses https://sourcify.roninchain.com/server */
    sourcifyServerUrl?: string;
    /** Number of retries on failure (default: 3) */
    retries?: number;
}
/**
 * Verify a deployed contract via Sourcify v2 API.
 *
 * The v2 API accepts a POST to /v2/verify/metadata with a multipart form
 * containing the metadata JSON and source files (if needed). Sourcify
 * automatically handles matched vs partial verification.
 *
 * @returns true if verification succeeded, false on failure.
 */
export declare function verifyDeployment(options: VerifyOptions): Promise<boolean>;
//# sourceMappingURL=verify-programmatic.d.ts.map