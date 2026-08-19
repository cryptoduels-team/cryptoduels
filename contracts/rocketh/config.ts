import * as deployExtension from '@rocketh/deploy';
import * as proxyExtension from '@rocketh/proxy';
import * as readExecuteExtension from '@rocketh/read-execute';
import * as viemExtension from '@rocketh/viem';
import type { UserConfig } from 'rocketh/types';

// ─── Chain Configuration ─────────────────────────────────────────────

export const config = {
  accounts: {
    deployer: {
      default: 0,
    },
  },
  data: {},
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
