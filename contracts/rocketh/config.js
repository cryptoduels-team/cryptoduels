import * as deployExtension from '@rocketh/deploy';
import * as proxyExtension from '@rocketh/proxy';
import * as readExecuteExtension from '@rocketh/read-execute';
import * as viemExtension from '@rocketh/viem';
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
};
// ─── Rocketh Extensions ──────────────────────────────────────────────
const extensions = {
    ...deployExtension,
    ...proxyExtension,
    ...readExecuteExtension,
    ...viemExtension,
};
export { extensions };
//# sourceMappingURL=config.js.map