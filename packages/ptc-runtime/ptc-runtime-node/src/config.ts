/** Resource limits and launch settings for the Node PTC provider. */
import z from '@deepseek-ai/schemastery'
import { MAX_TIMER_DELAY_MS } from '@deepseek-ai/dsh-timeout'
import type { LaunchConfig } from './launch.ts'

/** Deployment-varying runtime bounds and launch choices. */
export interface Config {
  /** Worker invocation in the subprocess world; omitted selects the local carrier. */
  launch?: LaunchConfig
  /**
   * Restrict the program-visible API surface in scoped REPL execution by
   * exposing only ECMAScript built-ins, standard timers, `console`, `inspect`, `Image`, and host bindings,
   * rejecting `import`/`import()` (unless satisfied by a runner `ProgramImportHandler`), and disabling
   * string/Wasm code generation. This is not a security isolation boundary
   * (host functions share the process, and OS file/process access is enforced by `sandbox`).
   */
  disableNodeApi?: boolean
  /** Default elapsed deadline, including nested tool and approval waits. */
  timeoutMs?: number
  /** Maximum numeric elapsed budget accepted by resolve. */
  maxTimeoutMs?: number
  /** Combined serialized output and completion or diagnostic cap; terminal data takes priority over captured output. */
  maxOutputBytes?: number
  /** V8 old-generation heap limit in MiB; native allocations are excluded. */
  maxOldGenerationSizeMb?: number
  /** Maximum control message, outstanding binding-argument and queued control-output bytes. */
  maxMessageBytes?: number
  /** Maximum simultaneous host binding calls accepted from a program. */
  maxPendingCalls?: number
  /** Time to wait for cooperative stop acknowledgment before terminating the process. */
  stopGraceMs?: number
  /** Managed process termination and output-drain grace in milliseconds. */
  graceMs?: number
  /** Removed; accepted without effect. A value other than the former default `'persistent-in-memory'` logs a warning. */
  executionMode?: 'per-call' | 'persistent-in-memory' | 'vm-script'
  /** Removed; accepted without effect. A value other than the former default `false` logs a warning. */
  scriptPersistence?: boolean
  /** Removed; accepted without effect. A value other than the former default `true` logs a warning. */
  replScoped?: boolean
}

/** Former default of every removed execution setting; it named what the only remaining mode does. */
const RETIRED_DEFAULTS = {
  executionMode: 'persistent-in-memory',
  scriptPersistence: false,
  replScoped: true,
} as const

/**
 * Report removed execution settings that ask for something the provider no longer does.
 * @param config - provider configuration as loaded.
 * @returns one warning naming every such setting, or `undefined` when none is set.
 */
export function retiredExecutionWarning(config: Config): string | undefined {
  const ignored = (['executionMode', 'scriptPersistence', 'replScoped'] as const)
    .filter(key => config[key] !== undefined && config[key] !== RETIRED_DEFAULTS[key])
    .map(key => `${key}: ${String(config[key])}`)
  if (ignored.length === 0) return undefined
  return `ptc-runtime-node: ${ignored.join(', ')} no longer has an effect and is ignored; `
    + 'programs run as scoped REPL input'
}

/** Configuration after Loader defaults and executable selection. */
export type ResolvedConfig = Required<Omit<Config, 'executionMode' | 'scriptPersistence' | 'replScoped'>>
/** Loader defaults for the Node PTC provider. */
export const NodeConfig: z<Config> = z.object({
  disableNodeApi: z.boolean().default(false),
  timeoutMs: z.number().default(120_000),
  maxTimeoutMs: z.number().default(600_000),
  maxOutputBytes: z.number().default(67_108_864),
  maxOldGenerationSizeMb: z.number().default(512),
  maxMessageBytes: z.number().default(134_217_728),
  maxPendingCalls: z.number().default(128),
  stopGraceMs: z.number().default(3_000),
  graceMs: z.number().default(3_000),
  launch: z.union([
    z.object({ kind: z.const('node-script').required(), executable: z.string().required(), bootstrapPath: z.string() }),
    z.object({ kind: z.const('embedded').required(), executable: z.string().required() }),
  ]),
  executionMode: z.union([z.const('per-call'), z.const('persistent-in-memory'), z.const('vm-script')]).hidden()
    .description('Removed; scoped-repl is the only execution mode. Accepted without effect.'),
  scriptPersistence: z.boolean().hidden()
    .description('Removed; state retention is controlled by stateOwner. Accepted without effect.'),
  replScoped: z.boolean().hidden()
    .description('Removed; scoped-repl is the only execution mode. Accepted without effect.'),
})

/**
 * Validate resolved Node limits and paths.
 * @param config - Loader-defaulted fields with the selected executable.
 */
export function validateConfig(config: ResolvedConfig): void {
  for (const [key, value] of Object.entries(config)) {
    if (typeof value === 'number' && (!Number.isFinite(value) || value <= 0)) throw new Error(`ptc-runtime-node: ${key} must be positive and finite`)
  }
  for (const key of ['timeoutMs', 'maxTimeoutMs', 'graceMs', 'stopGraceMs'] as const) {
    if (config[key] > MAX_TIMER_DELAY_MS) throw new Error(`ptc-runtime-node: ${key} exceeds the supported timer range`)
  }
  if (!Number.isSafeInteger(config.maxOutputBytes) || config.maxOutputBytes < 4) throw new Error('ptc-runtime-node: maxOutputBytes must be an integer of at least 4')
  if (!Number.isSafeInteger(config.maxMessageBytes)) throw new Error('ptc-runtime-node: maxMessageBytes must be an integer')
  if (!Number.isSafeInteger(config.maxPendingCalls)) throw new Error('ptc-runtime-node: maxPendingCalls must be an integer')
  if (!Number.isSafeInteger(config.maxOldGenerationSizeMb)) throw new Error('ptc-runtime-node: maxOldGenerationSizeMb must be an integer')
}
