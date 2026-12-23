/**
 * Runtime the transformed modules call at every suspension point.
 *
 * `pause` snapshots every ambient store and hands back a token that **always
 * fulfills** (a rejection travels inside it); `resume` restores that snapshot as
 * the first thing the resumed frame does, then returns the value or rethrows the
 * error, so both completion paths are causally exact. The state itself belongs to
 * the `node:async_hooks` proxy — this module only moves it.
 *
 * The transform that inserts these calls lives in `transform.ts`.
 * @module @deepseek-ai/dsh-experimental-webworker-runtime/src/polyfill/async-context/als-runtime
 */
/** Snapshot of every ambient store, opaque to this module. */
export type AlsSnapshot = unknown

/** Result of a suspension: a rejection travels inside it, so the token always fulfills. */
export interface AlsToken {
  readonly ok: boolean
  readonly value?: unknown
  readonly error?: unknown
  readonly snapshot: AlsSnapshot
}

/** The state face the rewrite moves snapshots through; the shim owns the state itself. */
export interface AlsCausality {
  /** Capture every instance's current store. */
  snapshot(): AlsSnapshot
  /** Restore a captured snapshot. */
  restore(snapshot: AlsSnapshot): void
}

/** Runtime the rewritten modules call; built by {@link createAlsRuntime}. */
export interface AlsRuntime {
  pause(value: unknown): Promise<AlsToken>
  resume(token: AlsToken): unknown
  snapshot(): AlsSnapshot
  afterYield(snapshot: AlsSnapshot, sent: unknown): unknown
  iterator(value: unknown): AsyncIterator<unknown>
  close(iterator: AsyncIterator<unknown>): Promise<unknown>
  /** Wrap a `yield*` operand; the delegation evaluates to an {@link AlsToken} for `resume`. */
  delegate(value: unknown): AsyncIterableIterator<unknown, unknown, unknown>
}

/**
 * Build the runtime the rewritten code calls.
 * @param causality - Snapshot face from the `node:async_hooks` proxy; omitted
 *   leaves the rewrite inert (it still hops a microtask, but moves no state).
 * @returns Runtime object passed to every module wrapper.
 */
export function createAlsRuntime(causality?: AlsCausality): AlsRuntime {
  const snapshot = (): AlsSnapshot => causality?.snapshot()
  const restore = (value: AlsSnapshot): void => { causality?.restore(value) }
  const iterator = (value: unknown): AsyncIterator<unknown> => {
    const source = value as {
      [Symbol.asyncIterator]?: () => AsyncIterator<unknown>
      [Symbol.iterator]?: () => Iterator<unknown, unknown>
    }
    const asyncFactory = source[Symbol.asyncIterator]
    if (typeof asyncFactory === 'function') return asyncFactory.call(source)
    const syncFactory = source[Symbol.iterator]
    if (typeof syncFactory !== 'function') {
      throw new TypeError('webworker als: for-await source is neither async nor sync iterable')
    }
    const inner = syncFactory.call(source)
    // Async-from-sync: a sync iterator's values may be promises the loop awaits.
    return {
      next: async (...args: [] | [unknown]): Promise<IteratorResult<unknown>> => {
        const step = inner.next(...args as [unknown])
        return { done: step.done ?? false, value: await step.value }
      },
      return: async (sent?: unknown): Promise<IteratorResult<unknown>> => {
        const step = inner.return?.(sent) ?? { done: true, value: undefined }
        return { done: step.done ?? true, value: await step.value }
      },
    } as AsyncIterator<unknown>
  }
  const close = async (source: AsyncIterator<unknown>): Promise<unknown> => {
    try {
      return await source.return?.(undefined)
    } catch {
      // Closing an iterator that already failed has nothing left to release.
      return undefined
    }
  }
  return {
    snapshot,
    pause: (value: unknown): Promise<AlsToken> => {
      const captured = snapshot()
      return Promise.resolve(value).then(
        settled => ({ ok: true, value: settled, snapshot: captured }),
        (error: unknown) => ({ ok: false, error, snapshot: captured }),
      )
    },
    resume: (token: AlsToken): unknown => {
      restore(token.snapshot)
      if (token.ok) return token.value
      throw token.error
    },
    afterYield: (captured: AlsSnapshot, sent: unknown): unknown => {
      restore(captured)
      return sent
    },
    iterator,
    close,
    delegate: (value: unknown): AsyncIterableIterator<unknown, unknown, unknown> => {
      const source: AsyncIterator<unknown, unknown, unknown> = iterator(value)
      const captured = snapshot()
      // The consumer's call resumes the generator, so each step starts from the generator's snapshot.
      const settle = async (step: () => Promise<IteratorResult<unknown, unknown>>): Promise<IteratorResult<unknown, unknown>> => {
        restore(captured)
        try {
          const result = await step()
          return result.done === true ? { done: true, value: { ok: true, value: result.value, snapshot: captured } } : result
        } catch (error) {
          return { done: true, value: { ok: false, error, snapshot: captured } }
        }
      }
      return {
        [Symbol.asyncIterator]() { return this },
        next: sent => settle(() => source.next(sent)),
        throw: error => settle(async () => {
          if (source.throw !== undefined) return await source.throw(error)
          await close(source)
          throw /* plain-error: The language throws a TypeError when a yield* source has no throw method. */ new TypeError('webworker als: the yield* source does not provide a throw method')
        }),
        // A returned delegation ends the generator with this value, so it carries no token.
        return: async (sent) => {
          restore(captured)
          return source.return === undefined ? { done: true, value: await sent } : await source.return(sent)
        },
      }
    },
  }
}
