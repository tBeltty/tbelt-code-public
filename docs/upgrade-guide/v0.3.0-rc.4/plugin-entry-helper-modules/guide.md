---
kind: upgrade-guide
description: "Shared helpers of six plugin packages move from the package entry to a named module; other internal helpers are no longer exported."
---

# Plugin helpers move to named modules

## Change

A plugin entry exports what the Loader loads, its service and error classes, and types. The following values are no longer exported from the package entry and have a module of their own.

| Import from | Values |
|---|---|
| `@deepseek-ai/dsh-web/provider` | `KeyedSearchProvider`, `SearchApiKey`, `providerFailureCode`, `requestProviderJson` |
| `@deepseek-ai/dsh-permission-rules/schema` | Rule schema and validation helpers; `Config` also stays on the entry |
| `@deepseek-ai/dsh-memory-storage/scope` | `GLOBAL_SCOPE_ID`, `memoryEntryKey`, `projectScopeId`, `resolveMemoryProjectRoot` |
| `@deepseek-ai/dsh-memory-storage/spec` | `MEMORY_ENTRY_TYPES`, `memoryDomainSpec`, `memoryEntryRecord` |
| `@deepseek-ai/dsh-git-safety-net/undo` | `undo` |
| `@deepseek-ai/dsh-llm-deepseek-api-key/config` | `plainOptions`, `resolveAdapterOptions`; `Config` also stays on the entry |
| `@deepseek-ai/dsh-spend-budget/cost` | `formatUsd`, `settlementUsage`, `usageCostUsd`, `utcMonthOf` |

Helpers, constants and provider classes that no other package used have no public module: the remaining runtime helpers of these six packages, and those of `command-btw`, `command-budget`, `command-clear`, `memory-recall`, `repo-map`, `terminal-app`, `tool-groups`, `ui-conversation`, `ui-sidebar-terminal`, `worktree` and the Brave, Exa, free, Perplexity and Tavily search providers. Mounting a plugin, its configuration and its service methods do not change.

## Migration

1. In a plugin that imports a value from the table, change the import path to the module in the first column.
2. In a plugin that imports a value without a public module, copy the helper into your plugin or call the owning service.
