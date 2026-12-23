# Repo Map

Budget-bounded, naive-v1 workspace symbol context owned by [`@deepseek-ai/dsh-repo-map`](../../packages/context/repo-map). A `.gitignore`-aware Tree-sitter walk extracts a flat per-file symbol list; `ctx.repoMap` composes it within a model-context-window-derived byte and token budget and injects it as durable `agent/pre-step` context, recomputing only files a successful mutating tool call touches.

Sources: [`packages/context/repo-map/src/types.ts`](../../packages/context/repo-map/src/types.ts) · [`packages/context/repo-map/src/plugin.ts`](../../packages/context/repo-map/src/plugin.ts)

## Extracted symbols

`RepoMapSymbol` is the flat per-declaration record `extractSymbols` produces from a parsed Tree-sitter tree; `RepoMapFileResult` is one file's extraction outcome, either a symbol list or a skip diagnostic.

```ts type-equiv
/** One extracted symbol: its category, name, and 1-based source line. */
interface RepoMapSymbol {
  kind: RepoMapSymbolKind
  name: string
  line: number
}
```

```ts type-equiv
/** One file's extraction outcome: either a symbol list, or a skip diagnostic. */
interface RepoMapFileResult {
  path: string
  language?: RepoMapLanguage
  symbols: RepoMapSymbol[]
  diagnostic?: RepoMapDiagnosticReason
}
```

## `ctx.repoMap`

`RepoMap` owns a per-session cache of tracked files and their extracted symbols, the budget-bounded composition described in the package README's Model Experience section, and the event-driven invalidation wired to `tools/result` and `session/event`. It registers no session event or tool of its own; the composed message carries its own `repo-map` source kind on `MessageSourceMap`.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxrepomap--repomap"></a>

### `ctx.repoMap` — `RepoMap`

`ctx.repoMap`: owns the per-session symbol cache, the budget-bounded composition, and the event-driven invalidation wired to `tools/result` and `agent/pre-step`.

Source: [`packages/context/repo-map/src/plugin.ts`](../../packages/context/repo-map/src/plugin.ts)
<!-- END GENERATED cordis-surface -->
