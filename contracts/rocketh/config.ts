import * as deployExtension from '@rocketh/deploy';
import * as proxyExtension from '@rocketh/proxy';
import * as readExecuteExtension from '@rocketh/read-execute';
import { privateKey } from '@rocketh/signer';
import * as viemExtension from '@rocketh/viem';
import type { UserConfig } from 'rocketh/types';

// ─── Chain Configuration ─────────────────────────────────────────────

export const config = {
  accounts: {
    deployer: {
      // Two supported flows:
      //  - Remote deploys (Saigon/mainnet): set DEPLOYER_PRIVATE_KEY in env —
      //    the key is read at process start, never committed to the repo.
      //  - Local fork/node deploys: without the env var the deployer resolves
      //    from the node's account list (eth_accounts index 0).
      ...(process.env.DEPLOYER_PRIVATE_KEY
        ? { default: `privateKey:${process.env.DEPLOYER_PRIVATE_KEY}` }
        : { default: 0 }),
    },
  },
  data: {},
  // privateKey signer protocol — required by the `privateKey:0x...` deployer
  // account resolution above (remote deploys signed locally with DEPLOYER_PRIVATE_KEY).
  signerProtocols: {
    privateKey,
  },
  chains: {
    2020: {
      info: {
        id: 2020,
        name: 'ronin',
        nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
        rpcUrls: {
          default: { http: ['https://api.roninchain.com/rpc'] },
        },
      },
    },
    202601: {
      info: {
        id: 202601,
        name: 'saigon',
        nativeCurrency: { name: 'RON', symbol: 'RON', decimals: 18 },
        rpcUrls: {
          default: {
            http: ['https://saigon-testnet.roninchain.com/rpc'],
          },
        },
        testnet: true,
      },
    },
  },
} as const satisfies UserConfig;

// ─── Rocketh Extensions ──────────────────────────────────────────────

const extensions = {
  ...deployExtension,
  ...proxyExtension,
  ...readExecuteExtension,
  ...viemExtension,
};

export { extensions };

type Extensions = typeof extensions;
type Accounts = typeof config.accounts;
type Data = typeof config.data;

export type { Accounts, Data, Extensions };
