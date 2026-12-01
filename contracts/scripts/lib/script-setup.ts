/**
 * Shared setup for operational Ronin scripts (pause, ownership transfer,
 * allowlist, ...). Centralizes deployer private-key parsing and the
 * wallet/public client construction with the Ronin mainnet chainId
 * pre-flight, so every fund-adjacent script fails identically and loudly
 * on misconfiguration.
 */
import {
  createPublicClient,
  createWalletClient,
  type HttpTransport,
  http,
  type PrivateKeyAccount,
  type PublicClient,
  type WalletClient,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { ronin } from './ronin.js';
import { saigon } from './saigon.js';

/** Saigon testnet chainId — scripts override the mainnet default via EXPECTED_CHAIN_ID. */
export const SAIGON_CHAIN_ID = 202601;

export const RONIN_MAINNET_CHAIN_ID = 2020;

/**
 * Thrown when script setup fails (e.g. chainId mismatch).
 * Callers must catch, log to stderr, and call process.exit(1).
 */
export class ScriptSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScriptSetupError';
  }
}

/** Parse and validate a 0x-prefixed 32-byte deployer private key. */
export function parseScriptPrivateKey(raw: string): `0x${string}` {
  if (!/^0x[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error('DEPLOYER_PRIVATE_KEY must be a 0x-prefixed 32-byte hex');
  }
  return raw as `0x${string}`;
}

export interface OperatorClients {
  account: PrivateKeyAccount;
  publicClient: PublicClient<HttpTransport, typeof ronin>;
  walletClient: WalletClient<HttpTransport, typeof ronin, PrivateKeyAccount>;
}

/**
 * Build the wallet/public client pair for an operational script and verify
 * the RPC actually answers from Ronin mainnet before any transaction is
 * attempted. Throws ScriptSetupError on chainId mismatch.
 */
export async function connectOperatorClients(
  privateKey: `0x${string}`,
  rpcUrl: string,
  expectedChainId: number = RONIN_MAINNET_CHAIN_ID,
): Promise<OperatorClients> {
  const account = privateKeyToAccount(privateKey);
  // The chain object must match the network the RPC actually serves: viem signs
  // with chain.id (EIP-155) and resolves multicall3 from it, so a mainnet chain
  // object against a Saigon RPC produces wrongly-signed txs and failed batches.
  const chain = expectedChainId === SAIGON_CHAIN_ID ? saigon : ronin;
  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  const walletClient = createWalletClient({ account, chain, transport: http(rpcUrl) });

  const cid = await publicClient.getChainId();
  if (cid !== expectedChainId) {
    throw new ScriptSetupError(
      `ERROR: chainId is ${cid}, expected ${expectedChainId} (Ronin mainnet). ` +
        'Verify RONIN_RPC_URL points to Ronin mainnet.\n',
    );
  }

  return { account, publicClient, walletClient };
}

/**
 * Script-level entry point: reads DEPLOYER_PRIVATE_KEY and RONIN_RPC_URL from
 * the environment, connects, and process.exit(1) with a clear message on any
 * misconfiguration. Intended as the FIRST line of an operational script main();
 * the exit-on-error belongs here (script boundary), not inside the pure
 * connectOperatorClients helper above.
 */
export async function connectOperatorFromEnv(): Promise<OperatorClients> {
  const rawKey = process.env.DEPLOYER_PRIVATE_KEY;
  if (!rawKey) {
    console.error('ERROR: DEPLOYER_PRIVATE_KEY not set in .env');
    process.exit(1);
  }
  const rpcUrl = process.env.RONIN_RPC_URL;
  if (!rpcUrl) {
    console.error('ERROR: RONIN_RPC_URL not set in .env');
    process.exit(1);
  }
  try {
    // Testnet scripts (Saigon, 202601) override the mainnet default via env;
    // every mainnet script keeps the 2020 default untouched.
    const expectedChainId = process.env.EXPECTED_CHAIN_ID
      ? Number.parseInt(process.env.EXPECTED_CHAIN_ID, 10)
      : RONIN_MAINNET_CHAIN_ID;
    return await connectOperatorClients(parseScriptPrivateKey(rawKey), rpcUrl, expectedChainId);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
