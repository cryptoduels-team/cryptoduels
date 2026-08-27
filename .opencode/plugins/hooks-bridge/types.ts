// Hook contracts for OpenCode plugin system
// All hooks are TypeScript-native, no bash spawnSync needed.

export type ToolType = 'edit' | 'write' | 'bash' | 'apply_patch';

export interface HookInput {
  tool: ToolType;
  filePath?: string;
  content?: string;
  command?: string;
  commandOutput?: string;
  oldContent?: string;
}

export type HookAction = 'allow' | 'warn' | 'deny';

export interface HookResult {
  action: HookAction;
  message?: string;
}

export type Hook = (input: HookInput) => HookResult | Promise<HookResult>;

export interface HookConfig {
  /** Unique hook identifier */
  name: string;
  /** Events this hook responds to */
  events: ('pre-edit' | 'post-edit' | 'pre-bash' | 'post-bash' | 'pre-commit' | 'pre-npm')[];
  /** The hook function */
  hook: Hook;
  /** Custom timeout in ms (default: 2000) */
  timeout?: number;
  /** When true, the hook is a security guard — exceptions produce deny (fail-closed).
   * Non-security hooks remain fail-safe (allow on exception). */
  isSecurityGuard?: boolean;
}

// Type guards
export function isDeny(r: HookResult): boolean {
  return r.action === 'deny';
}

export function isWarn(r: HookResult): boolean {
  return r.action === 'warn';
}

/** Minimal OpenCode SDK client surface used by the plugin for signal delivery. */
export interface PluginClient {
  app: {
    log(args: {
      body: {
        service: string;
        level: string;
        message: string;
        extra?: Record<string, unknown>;
      };
    }): Promise<unknown>;
  };
}