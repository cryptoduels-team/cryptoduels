import * as artifacts from '../generated/artifacts/index.js';
export { artifacts };
declare const deployScript: <ArgumentsType = undefined>(callback: import("rocketh/types").EnhancedDeployScriptFunction<{
    readonly deployer: {
        readonly default: 0;
    };
}, {}, ArgumentsType, import("rocketh/types").UnknownDeployments, {
    viem(env: import("rocketh/types").Environment): import("@rocketh/viem").ViemHandle;
    execute(env: import("rocketh/types").Environment): import("@rocketh/read-execute").ExecuteFunction;
    executeByName(env: import("rocketh/types").Environment): import("@rocketh/read-execute").ExecuteFunctionByName;
    tx(env: import("rocketh/types").Environment): import("@rocketh/read-execute").TxFunction;
    read: typeof import("@rocketh/read-execute").read;
    readByName: typeof import("@rocketh/read-execute").readByName;
    evaluateGuard: typeof import("@rocketh/read-execute").evaluateGuard;
    deployViaProxy(env: import("rocketh/types").Environment): <TAbi extends import("abitype").Abi>(name: string, params: import("@rocketh/proxy").ProxyEnhancedDeploymentConstruction<TAbi>, options?: import("@rocketh/proxy").ProxyDeployOptions) => Promise<import("rocketh/types").Deployment<TAbi>>;
    deploy(env: import("rocketh/types").Environment): <TAbi extends import("abitype").Abi>(name: string, args: import("rocketh/types").DeploymentConstruction<TAbi>, options?: import("@rocketh/deploy").DeployOptions) => Promise<import("@rocketh/deploy").DeployResult<TAbi>>;
}>, options: {
    tags?: string[];
    dependencies?: string[];
    id?: string;
    runAtTheEnd?: boolean;
}) => import("rocketh/types").DeployScriptModule<{
    readonly deployer: {
        readonly default: 0;
    };
}, {}, ArgumentsType, import("rocketh/types").UnknownDeployments, Record<string, unknown>>;
export { deployScript };
//# sourceMappingURL=deploy.d.ts.map