# Memory

Memory is durable, typed recall an agent can read in a later, unrelated session: facts about the user, corrections about how to work, ongoing project state, and pointers to external systems. [dsh-memory-storage](../../packages/memory/memory-storage), `ctx.memoryStorage`, is the storage/schema layer and the sole read/write API: `writeEntry` validates a record, redacts its content and description via [dsh-memory-redact](../../packages/memory/memory-redact), commits the domain record, and durably writes the entry's Markdown artifacts (its topic file and its scope's regenerated `MEMORY.md` index). Two write paths call it: the explicit [`/remember` command](../../packages/memory/command-remember) and the automatic [`remember_fact` model-facing tool](../../packages/memory/tool-remember). [`dsh-memory-recall`](../../packages/memory/memory-recall) injects each relevant scope's index into the model request as untrusted, attributed context on `agent/pre-step`; [`dsh-tool-recall-memory`](../../packages/memory/tool-recall-memory) is the on-demand, literal-keyword complement for a matching entry's full body.

Source: [`packages/memory/memory-storage/src/spec.ts`](../../packages/memory/memory-storage/src/spec.ts) · [`packages/memory/memory-storage/src/types.ts`](../../packages/memory/memory-storage/src/types.ts) · [`packages/memory/memory-storage/src/scope.ts`](../../packages/memory/memory-storage/src/scope.ts) · [`packages/memory/memory-storage/src/frontmatter.ts`](../../packages/memory/memory-storage/src/frontmatter.ts) · [`packages/memory/memory-storage/src/markdown-files.ts`](../../packages/memory/memory-storage/src/markdown-files.ts)

## Entry identity and categories

```ts type-equiv
/**
 * Identifies one stored memory entry: `<scope-id>_<name>`, where `scope-id`
 * is `'global'` for a global-tier entry or a project-scope id (see
 * `scope.ts`) for a project-tier entry. Branded because a bare key string
 * must never be constructed by hand outside {@link import('./scope.ts').memoryEntryKey}.
 */
type MemoryEntryKey = Branded<'MemoryEntryKey'>
```

`MemoryEntryKey` is a [branded id](core.md#branded-ids). `memoryEntryKey(scopeId, name)` (`scope.ts`) is the only place it is constructed: `<scope-id>_<name>`, where `scope-id` is the fixed `'global'` constant for a global-tier entry or `projectScopeId(projectRoot)` — a stable 16-character hex hash of the absolute project root — for a project-tier entry. The domain has exactly one `entries` table shared by every project, so a project-tier entry's project identity lives in its key, not in a second domain instance (`packages/storage/storage-domain` names a domain once per facility). `resolveMemoryProjectRoot(cwd, fileSystem?, signal?)` finds that project root, walking upward from `cwd` for a `.git` directory via [`@deepseek-ai/dsh-project-root`](../../packages/util/project-root/README.md), extracted so a new project-tier consumer does not add a third private copy of the walk already private to `dsh-agent-instructions` and `dsh-skill-filesystem`.

```ts type-equiv
/** One of {@link MEMORY_ENTRY_TYPES}. */
type MemoryEntryType = typeof MEMORY_ENTRY_TYPES[number]
```

The four categories — `user` (role, goals, and knowledge about the person), `feedback` (corrections and confirmations about how to work), `project` (ongoing work, decisions, and deadlines), `reference` (pointers to external systems) — are a closed set: an entry of any other type fails validation.

## The durable entry record

`memoryEntryRecord` (`spec.ts`) is a zod schema, not a plain TS interface — `z.infer` keeps the inferred `MemoryEntryRecord` type un-duplicated, consistent with every other storage-domain record in this repository. Its fields: `name` (a lowercase, hyphen-separated slug), `type` (one of {@link MemoryEntryType}), `description` (non-empty string), `modified` (an ISO-8601 timestamp with an explicit offset or `Z` — `z.iso.datetime({ offset: true })` — the same string convention [`WorkspaceRecord`](workspace.md)'s `createdAt`/`updatedAt` uses at this same storage-domain boundary, and the natural spelling once the read/write layer writes this field into a topic file's YAML frontmatter), and `projectScope` (`'project'` or `'global'`, naming the tier the entry belongs to — separate from the storage key's scope id, which additionally names *which* project). Every additive future field must carry `.default(...)` so already-stored records keep parsing unchanged, the convention [`WorkspaceRecord`](workspace.md) establishes for this same storage-domain family.

## Storage domain

`memoryDomainSpec` (`spec.ts`) declares one `memory` domain, version 1, with a single `entries` table. `layout: 'per-record'` and `invalidRecords: 'backup-and-skip'` mirror the [session-projection-cache domain](session-projection.md): memory entries are sparse, individually disposable, and expected to evolve in shape, so a schema-failing stored entry is moved aside and logged rather than blocking every other entry from loading. See [Declaring a domain](storage.md#declaring-a-domain) for the general mechanism.

## The service: `ctx.memoryStorage`

`MemoryStorage` ([signatures](#ctxmemorystorage--memorystorage)) opens the `memory` domain at init, retains its `entries` table, and registers the domain's close as a named `ctx.effect` disposer (`memoryStorage.domainClose`), following the same pattern as [`ctx.workspaceRegistry`](workspace.md#the-registry-ctxworkspaceregistry) and the session-projection cache. `writeEntry` is the sole write choke point: no other code can reach the domain table or the Markdown files, so every write — automatic (`remember_fact`) or explicit (`/remember`) — is redacted here, with no bypass possible by construction. `readEntry` and `listEntries` are the read side; `listEntries` reads only the in-memory domain table (cheap, no disk I/O), matching the index/detail split: the index is a list of pointers, a topic file's body is read only when actually requested.

## Markdown artifacts

Each scope (the fixed `global` id, or one `projectScopeId` per project) has its own directory under `<dshHome>/memory/<scope-id>/`: a `MEMORY.md` index and a `topics/<name>.md` file per entry. `MEMORY.md` is code-assembled from the domain's current records, grouped by type and sorted by name, and is fully regenerated on every write — it is a frozen, model-never-authors-it pointer list, the role `docs/decisions/proposed/feature/2026-07-06-recallable-compaction.md:9` describes for an index artifact, so there is no human formatting to preserve. A topic file's frontmatter mirrors `memoryEntryRecord`'s fields; its body is the entry's free-text content, already redacted. `packages/memory/memory-storage/src/frontmatter.ts` is this repository's first YAML-frontmatter *writer* (the only prior art, `skill-filesystem`'s `parseFrontmatter`, is read-only): `patchFrontmatterFields` adapts `settings-file`'s `parseDocument`-then-`setIn` minimal-diff discipline to a frontmatter block embedded in a larger Markdown document, so a metadata-only write (`writeEntry` called with `content` omitted) can update `description`/`modified` without touching a byte of the existing body. A write that does supply `content` replaces the whole topic file, because that content *is* the value being written, not human-authored prose layered on top of it. Durability for both artifacts mirrors [`settings-file`'s `persistSection`](settings.md): directory creation, a cross-process `withFileLock`, and an atomic `writeFileAtomic` at `0o600`/`0o700`, since a memory file may hold personal content.

## Write paths

[`/remember`](../../packages/memory/command-remember) is the explicit path: a human-facing slash command (`ctx.commands.register`, mirroring [`command-undo`](../../packages/git-safety/command-undo/README.md)'s in-flight-tracking and drain-before-teardown shape) that parses `[--type=...] [--global] <name> <text...>` and calls `writeEntry`. [`remember_fact`](../../packages/memory/tool-remember) is the automatic path: a model-facing tool (`defineTool`, mirroring `todo_write`'s shape) the agent calls mid-session when it judges something durably useful, calling the same `writeEntry`. Both paths share one write implementation, so redaction coverage does not depend on either package remembering to call it.

## Recall

[`dsh-memory-recall`](../../packages/memory/memory-recall) registers an `agent/pre-step` listener (`{ prepend: true }`, the same option and call-`next()`-first placement [`session-reference`](../../packages/context/session-reference/src/index.ts) uses) that appends each considered scope's current `MEMORY.md` index as one untrusted `UserMessage`, once that scope has at least one stored entry — a scope with none injects nothing. The message's `source` (`MemoryRecallSource`) carries the package's own `memory-recall` kind with `form: 'snapshot'`, and each section's `entries` names every listed entry's id, category, and `modified` timestamp, letting a permission rule or audit log attribute the content without re-parsing the rendered text — the OWASP ASI06 attributability requirement for content an earlier, possibly-compromised session wrote. A scope whose entry count passes a configured `consolidationThreshold` (default 40) gets one code-generated consolidation suggestion appended to its block; nothing is consolidated automatically. [`dsh-tool-recall-memory`](../../packages/memory/tool-recall-memory) is the on-demand complement: a `recall_memory` model-facing tool doing a literal, case-insensitive substring search over entry names, descriptions, and topic-file bodies — no semantic or embedding-based matching, so recall stays a deterministic function of what `ctx.memoryStorage` already has on disk, per `docs/decisions/proposed/feature/2026-07-06-recallable-compaction.md:88`.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxmemorystorage--memorystorage"></a>

### `ctx.memoryStorage` — `MemoryStorage`

Opens and owns the `memory` storage domain, and is the sole write path for memory entries: `writeEntry` validates, redacts, and durably commits both the domain record and the entry's Markdown artifacts (its topic file and its scope's regenerated index) as one caller-visible operation.

```ts cordis-catalog
/**
 * Write one memory entry: validates the record, redacts `content` (when
 * given) via {@link redactMemoryContent}, durably commits the domain
 * record, writes (or metadata-patches) the entry's topic Markdown file,
 * and regenerates its scope's `MEMORY.md` index. No caller can reach the
 * domain table or the Markdown files any other way, so every write —
 * automatic or explicit — passes through redaction here.
 * @param input - the entry fields and next content.
 * @returns the stored record, its key, and whether anything was redacted.
 */
async writeEntry(input: WriteMemoryEntryInput): Promise<WriteMemoryEntryResult>

/**
 * Read one entry's stored record and topic-file body.
 * @param scopeId - {@link GLOBAL_SCOPE_ID} or a {@link projectScopeId} result.
 * @param name - the entry's slug.
 * @returns the record and body, or `undefined` when no record is stored under that key.
 * @throws when the record exists but its topic file has no valid frontmatter block.
 */
async readEntry(scopeId: string, name: string): Promise<ReadMemoryEntryResult | undefined>

/**
 * List every stored entry, optionally restricted to one scope. Reads the
 * in-memory domain table only — never touches the Markdown files, since
 * the index/detail split keeps the index (here, the record list) cheap
 * and the body content a separate, explicitly requested read.
 * @param scopeId - restrict to this scope id; omit to list every scope.
 * @returns the matching records, in table iteration order.
 */
listEntries(scopeId?: string): MemoryEntryRecord[]

/**
 * Read one scope's `MEMORY.md` index file text, for recall injection.
 * @param scopeId - {@link GLOBAL_SCOPE_ID} or a {@link projectScopeId} result.
 * @returns the index text, or `undefined` when the scope has no index file yet (no entries ever written).
 */
async readIndex(scopeId: string): Promise<string | undefined>
```

Source: [`packages/memory/memory-storage/src/index.ts`](../../packages/memory/memory-storage/src/index.ts)
<!-- END GENERATED cordis-surface -->
