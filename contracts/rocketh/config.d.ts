import * as deployExtension from '@rocketh/deploy';
import * as proxyExtension from '@rocketh/proxy';
import * as readExecuteExtension from '@rocketh/read-execute';
import * as viemExtension from '@rocketh/viem';
export declare const config: {
    readonly accounts: {
        readonly deployer: {
            readonly default: 0;
        };
    };
    readonly data: {};
    readonly chains: {
        readonly 2020: {
            readonly info: {
                readonly id: 2020;
                readonly name: "ronin";
                readonly nativeCurrency: {
                    readonly name: "RON";
                    readonly symbol: "RON";
                    readonly decimals: 18;
                };
                readonly rpcUrls: {
                    readonly default: {
                        readonly http: readonly ["https://api.roninchain.com/rpc"];
                    };
                };
            };
        };
        readonly 202601: {
            readonly info: {
                readonly id: 202601;
                readonly name: "saigon";
                readonly nativeCurrency: {
                    readonly name: "RON";
                    readonly symbol: "RON";
                    readonly decimals: 18;
                };
                readonly rpcUrls: {
                    readonly default: {
                        readonly http: readonly ["https://saigon-testnet.roninchain.com/rpc"];
                    };
                };
                readonly testnet: true;
            };
        };
    };
};
declare const extensions: {
    viem(env: proxyExtension.Environment): viemExtension.ViemHandle;
    execute(env: proxyExtension.Environment): readExecuteExtension.ExecuteFunction;
    executeByName(env: proxyExtension.Environment): readExecuteExtension.ExecuteFunctionByName;
    tx(env: proxyExtension.Environment): readExecuteExtension.TxFunction;
    read: typeof readExecuteExtension.read;
    readByName: typeof readExecuteExtension.readByName;
    evaluateGuard: typeof readExecuteExtension.evaluateGuard;
    deployViaProxy(env: proxyExtension.Environment): <TAbi extends deployExtension.Abi>(name: string, params: proxyExtension.ProxyEnhancedDeploymentConstruction<TAbi>, options?: proxyExtension.ProxyDeployOptions) => Promise<proxyExtension.Deployment<TAbi>>;
    deploy(env: proxyExtension.Environment): <TAbi extends deployExtension.Abi>(name: string, args: proxyExtension.DeploymentConstruction<TAbi>, options?: deployExtension.DeployOptions) => Promise<deployExtension.DeployResult<TAbi>>;
};
export { extensions };
type Extensions = typeof extensions;
type Accounts = typeof config.accounts;
type Data = typeof config.data;
export type { Accounts, Data, Extensions };
//# sourceMappingURL=config.d.ts.map