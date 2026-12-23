# Human Commands

The human-command registry service from [`dsh-commands`](../../packages/interaction/commands). Interactive adapters use it to discover and directly execute plugin-owned commands for an exact agent without creating a model message. The historical command Decision Record records dispatch and lifecycle rationale; the [package README](../../packages/interaction/commands/README.md) owns composition and limitations.

Source: [`packages/interaction/commands/src/index.ts`](../../packages/interaction/commands/src/index.ts)

## Input metadata

The service exposes one optional unstructured-input descriptor: a hint plus an attachment-acceptance flag. Command availability follows plugin composition: every adapter consuming the registry sees every effective definition.

```ts type-equiv
/** Immutable metadata for a command's optional unstructured input. */
interface CommandInputDescriptor {
  /** Placeholder shown before the user supplies free-form input. */
  readonly hint: string
  /**
   * Whether composer attachments may accompany an invocation. Absent or
   * false = the executor rejects an invocation carrying attachments and capable
   * composers refuse the submission before dispatch. A declaring command's
   * handler receives the admitted durable blocks and owns every further
   * grammar decision, including rejecting sub-commands that cannot use them.
   */
  readonly attachments?: boolean
}
```

## Definition

`CommandDefinition` is the plugin-authored registration. The registry validates and freezes a detached effective definition.

```ts type-equiv
/** Plugin-owned command registration. */
interface CommandDefinition {
  /** Stable plugin-owned identity; absent for definitions without identity-based client behavior. */
  readonly definitionId?: CommandDefinitionId
  /** Lowercase command name without the leading slash. */
  readonly name: string
  /** Human-readable summary used in discovery UI. */
  readonly description: string
  /** Optional free-form input hint advertised to capable clients. */
  readonly input?: CommandInputDescriptor
  /**
   * Whether `command/run` records `rawInput`. Defaults to true. A command
   * whose domain event owns the payload sets this false to avoid duplicating
   * that payload in the session log.
   */
  readonly recordInput?: boolean
  /** Execute against the receiving agent without sending the command to the model. */
  readonly handler: (invocation: CommandInvocation) => CommandResult | Promise<CommandResult>
}
```

## Invocation and result

The adapter owns cancellation and passes the exact target agent. `rawInput` begins immediately after the parsed name and retains the adapter-delivered separator and suffix. Results are direct UI outcomes, not tool results or session events.

```ts type-equiv
/** Invocation passed to one registered command handler. */
interface CommandInvocation {
  /** Pairing id already written to this invocation's `command/run` event. */
  readonly commandId: CommandId
  /** Exact agent whose UI received the command. */
  readonly agent: Agent
  /** Exact text following the registered command name, including separator whitespace. */
  readonly rawInput: string
  /**
   * Durably admitted image and file blocks accompanying this invocation, in submission
   * order; empty unless the definition declares `input.attachments`. The handler
   * owns their model-visible use — the registry never schedules them itself —
   * and a handler whose grammar cannot use them in this invocation returns an
   * error so the dispatching composer retains the originals.
   */
  readonly attachments: readonly (ImageBlock | FileBlock)[]
  /** Cancellation signal owned by the dispatching UI request. */
  readonly signal: AbortSignal
}
```

```ts type-equiv
/** Expected command outcome rendered directly by the dispatching UI. */
type CommandResult =
  | {
    readonly kind: 'success'
    readonly text?: string
    /** Earlier authoritative domain event that owns a richer presentation. */
    readonly sourceEventSeq?: SessionSeq
  }
  | { readonly kind: 'error'; readonly text: string }
```

`sourceEventSeq` is optional and success-only. When present, it names an earlier non-command event in the receiving session log; `command/done` persists the same reference so a client can combine the command lifecycle with that domain projection without parsing `text` or relying on adjacent rows.

## Discovery and parsing views

Adapters receive handler-free immutable descriptors after scope resolution. `parseCommand()` returns `ParsedCommand` before registry resolution; syntax-valid input can still name an unavailable command.

```ts type-equiv
/** Handler-free immutable command view returned to UI adapters. */
interface CommandDescriptor {
  /** Stable plugin-owned identity; absent for definitions without identity-based client behavior. */
  readonly definitionId?: CommandDefinitionId
  /** Lowercase command name without the leading slash. */
  readonly name: string
  /** Human-readable summary used in discovery UI. */
  readonly description: string
  /** Optional free-form input hint advertised to capable clients. */
  readonly input?: CommandInputDescriptor
}
```

```ts type-equiv
/** Syntactically valid slash command before registry resolution. */
interface ParsedCommand {
  /** Lowercase command name without the leading slash. */
  readonly name: string
  /** Exact text following the command name. */
  readonly rawInput: string
}
```

## Side conversation

[`dsh-command-btw`](../../packages/interaction/command-btw/README.md) registers `/btw` and serves the `btw` Host Remote through [`ctx.btw`](#ctxbtw--btwservice). A thread belongs to one live Session and stays in memory; its turns reach the main conversation only through a delivery.

```ts type-equiv
/** One question to the side conversation and the answer it received. */
interface BtwTurn {
  readonly question: string
  readonly answer: string
}
```

```ts type-equiv
/** The side conversation of one live Session. */
interface BtwThread {
  /** Turns in the order they were asked. */
  readonly turns: readonly BtwTurn[]
  /** How many leading turns already reached the main conversation. */
  readonly sentTurns: number
}
```

`ask` takes a question; `send`, `reset`, and `get` need only the Session.

```ts type-equiv
/** Target of an operation that needs only the Session. */
interface BtwSessionRequest {
  readonly sessionId: SessionId
}
```

```ts type-equiv
/** One question to ask the side conversation. */
interface BtwAskRequest extends BtwSessionRequest {
  readonly question: string
}
```

Every operation returns a result instead of throwing for these failures, so a client can translate the code and keep the message as detail.

```ts type-equiv
/** Failure codes shared by every operation. */
type BtwErrorCode =
  /** No live Session carries the requested id. */
  | 'session-not-found'
  /** The question is empty after trimming. */
  | 'empty-question'
  /** Another question or delivery of this thread is still running. */
  | 'busy'
  /** The Session has no provider and model to route the question to. */
  | 'no-route'
  /** The model call failed or produced no text. */
  | 'model-failed'
  /** Every turn already reached the main conversation. */
  | 'nothing-to-send'
```

```ts type-equiv
/** A failed operation with a human-readable reason. */
interface BtwError {
  readonly code: BtwErrorCode
  readonly message: string
}
```

```ts type-equiv
/** Result of one Remote operation. */
type BtwResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: BtwError }
```

A successful `send` reports how the turns were written.

```ts type-equiv
/** How the delivered context was written. */
type BtwDeliveryForm = 'verbatim' | 'summary'
```

```ts type-equiv
/** Postcondition of a delivery to the main conversation. */
interface BtwDelivery {
  /** Whether the turns were passed word for word or condensed first. */
  readonly form: BtwDeliveryForm
  /** Number of turns this delivery carried. */
  readonly turns: number
}
```

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxbtw--btwservice"></a>

### `ctx.btw` — `BtwService`

Side conversation service: one in-memory thread per live Session.

```ts cordis-catalog
/**
 * Ask the side conversation one question.
 * @param request - target Session and question.
 * @returns the answered turn, or the reason none was produced.
 */
@Remote('ask') ask(request: BtwAskRequest): Promise<BtwResult<BtwTurn>>

/**
 * Queue the side conversation's unsent turns on the main agent as context.
 * @param request - target Session.
 * @returns how the context was written and how many turns it carried.
 */
@Remote('send') send(request: BtwSessionRequest): Promise<BtwResult<BtwDelivery>>

/**
 * Discard the side conversation. Turns already delivered stay in the main conversation.
 * @param request - target Session.
 * @returns the now-empty thread.
 */
@Remote('reset') reset(request: BtwSessionRequest): Promise<BtwResult<BtwThread>>

/**
 * Read the side conversation.
 * @param request - target Session.
 * @returns the turns asked so far and how many were delivered.
 */
@Remote('get') get(request: BtwSessionRequest): Promise<BtwResult<BtwThread>>

/**
 * Run one `/btw` command line against the receiving agent.
 * @param invocation - receiving agent, raw input, and UI cancellation.
 * @returns the answer, a delivery acknowledgement, or a usage or failure error.
 */
async runCommand(invocation: CommandInvocation): Promise<CommandResult>
```

Source: [`packages/interaction/command-btw/src/index.ts`](../../packages/interaction/command-btw/src/index.ts)

<a id="ctxcommands--commandruntime"></a>

### `ctx.commands` — `CommandRuntime`

Human-command registry. Plain-context definitions are global; definitions registered through a command-injected child of an agent context shadow globals for that agent.

```ts cordis-catalog
/**
 * Register a global or calling-agent-scoped command.
 * @param definition - discovery metadata and direct UI handler.
 * @returns the exact effect disposer that unregisters this definition.
 */
register(definition: CommandDefinition): () => void

/**
 * Register the sole authority that resolves staged file receipts for command submissions.
 * @param resolver - Session-aware receipt resolver.
 * @returns disposer that removes this exact resolver.
 */
registerFileReceiptResolver(resolver: CommandFileReceiptResolver): () => void

/**
 * List the effective immutable command descriptors for one agent.
 * @param agent - exact receiving agent and scoped-layer key.
 * @returns name-sorted descriptors after scoped shadowing.
 */
@Remote list(agent: Agent): readonly CommandDescriptor[]

/**
 * Resolve one effective command definition.
 * @param agent - exact receiving agent and scoped-layer key.
 * @param name - command name without a slash.
 * @returns the scoped shadow or global definition.
 */
find(agent: Agent, name: string): CommandDefinition | undefined

/**
 * Parse and execute a known command without sending it to the model.
 *
 * A resolved command's lifecycle is logged: `command/run` is appended
 * before the handler is invoked and `command/done` after settlement (a
 * thrown or aborted handler settles as `kind: 'error'`). Both are direct
 * log-only appends — no turn wraps them, and persistence drains them at
 * ordinary checkpoints. Admission misses (syntax or unknown name) log
 * nothing — they never entered a handler. A `command/run` append failure
 * fails the execution loud; a `command/done` append failure on the
 * handler-failure path is contained so the handler's own error stays the
 * reported failure.
 *
 * Attachment admission is enforced here, not in the composer: attachments sent to a
 * command that does not declare `input.attachments`, an absent attachment store,
 * and an exceeded image limit each settle as an error result before
 * the handler runs. Validation rejection starts no attachment writes;
 * a storage failure can leave only unreachable content-addressed objects
 * for deferred collection.
 *
 * @param agent - exact receiving agent.
 * @param line - complete slash-command line.
 * @param submittedAttachments - encoded images and staged file receipts accompanying the line,
 *   in submission order; empty for a plain invocation.
 * @param signal - cancellation signal owned by the UI request.
 * @returns the settled execution (result + lifecycle pairing id), or
 *   `undefined` when syntax or name does not resolve.
 */
@Remote async execute( agent: Agent, line: string, submittedAttachments: readonly CommandSubmitAttachment[], signal: AbortSignal, ): Promise<CommandExecution | undefined>
```

Types: [Agent](core.md)

Source: [`packages/interaction/commands/src/index.ts`](../../packages/interaction/commands/src/index.ts)

<a id="commands-events"></a>

### `commands/*` events

<a id="commandschange--emit"></a>

#### `commands/change` — emit

A command was registered or unregistered. This is an unfiltered registry notification because a global or scoped change may affect any UI view. Observer failures are contained and cannot veto the registry mutation.

```ts cordis-catalog
/**
 * A command was registered or unregistered. This is an unfiltered registry
 * notification because a global or scoped change may affect any UI view.
 * Observer failures are contained and cannot veto the registry mutation.
 * @mode emit
 */
'commands/change'(): void
```

Source: [`packages/interaction/commands/src/types.ts`](../../packages/interaction/commands/src/types.ts)
<!-- END GENERATED cordis-surface -->
