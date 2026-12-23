# Permission Rules

The permission-rule table of [dsh-permission-rules](../../packages/guard/permission-rules) (`ctx.permissionRules`, `PermissionRulesReader`) is a validated, hot-reloadable set of tool/command-argument match rules, each carrying a `deny` / `ask` / `allow` outcome. `ctx.permissionRules.get()` returns the resolved table sorted into evaluation order, and the same plugin enforces it: `deny` through a `ctx.tools.guard()` registration, `ask` and an explicit `allow` through a `tools/pre-execute` listener. The package README owns composition status and limitations, including the honest v1 scope: user-tier settings only, no project or managed/enterprise tier.

Source: [`packages/guard/permission-rules/src/index.ts`](../../packages/guard/permission-rules/src/index.ts)

## The rule table

Each rule matches a tool name (an exact name or a picomatch glob) plus an optional command-argument pattern for shell-executing tools, and carries an outcome plus a required, unique `priority`. Rules evaluate in ascending `priority` order; the first match wins. The table defaults to empty, so mounting the plugin with no configured rules changes nothing for any tool call.

```ts type-equiv
/**
 * What one rule matches against. `tool` is a picomatch pattern compared
 * against the tool's registry name — an exact name (`tool-bash`) or a glob
 * (`mcp_*`). `commandPattern`, when present, is a picomatch pattern a future
 * evaluator compares against a shell-executing tool's reconstructed command
 * text; it is schema-valid on any tool match, including a non-shell-executing
 * one, because this package's schema has no registry of which tool names
 * execute shell commands — see the package README's Known Limitations.
 */
interface PermissionRuleMatch {
  /** Picomatch pattern matched against the tool's registry name. */
  tool: string
  /**
   * Picomatch pattern matched against a shell-executing tool's command text,
   * when present. A `deny` or `ask` rule also fires when any single command
   * of a compound line (`a && b`, `a | b`, `a; b`) matches, so
   * `git push*` catches `git status && git push origin main`. An `allow`
   * rule fires only when every command of the line matches.
   */
  commandPattern?: string
  /**
   * Picomatch pattern matched against the calling agent's preset id, when
   * present. A rule that names `agent` never matches a call from an agent
   * with no preset.
   */
  agent?: string
}
```

```ts type-equiv
/**
 * One table entry. `priority` is required and must be unique across the
 * table: rules are evaluated in ascending `priority` order (lower runs
 * first) and the first match wins. A duplicate `priority` is an ambiguous
 * conflict the table cannot resolve on its own, so it is rejected by
 * {@link validateRuleTable} rather than silently broken by array position —
 * see that function's doc comment for the full precedence rationale.
 */
interface PermissionRule {
  /** Evaluation order; lower runs first. Must be unique across the table. */
  priority: number
  /** What this rule matches. */
  match: PermissionRuleMatch
  /** This rule's effect when it is the first match by ascending `priority`. */
  outcome: RuleOutcome
  /**
   * This rule's risk tier when `outcome` is `ask`; ignored otherwise.
   * Defaults to `irreversible` when omitted — an `ask` rule must opt in to
   * `reversible` (session-scoped auto-approval after a first grant)
   * explicitly rather than getting it by silent default, matching OWASP's
   * "Least Agency" principle: the safer, more-restrictive behavior is what
   * an unannotated rule gets.
   */
  risk?: RiskTier
  /** Optional human-readable note surfaced in a configuration UI or audit log. */
  description?: string
}
```

`validateRuleTable` rejects a table the schema alone cannot: a duplicate `priority` (an ambiguous authoring conflict, not resolved by array position) or a malformed glob (an unbalanced `[...]`/`{...}` group — picomatch's own compiler never throws on these, so this check is the actual rejection gate). Both the plugin's composition entry and every settings write run through the same check, so misconfiguration fails loud at load, not at match time.

## Settings integration

`apply(ctx, config)` installs the `permission-rules` settings namespace through `ctx.settings.installSection`, following [`permission-presets`](permission-presets.md)'s own template, and provides `ctx.permissionRules` unconditionally (readable even without a settings provider mounted, falling back to the composition entry). Editing the `permission-rules` section of a hot-reloaded settings document takes effect live: `ctx.permissionRules.get()` reflects the newly resolved, re-validated table after the document reload commits.

## Relationship to `destructive-command-policy`

A rule's `commandPattern` is a picomatch glob. The engine splits a text into its commands, on every line and inside every branch, loop and substitution, with the readers of `destructive-command-policy`, rebuilds each command's text by joining its parsed arguments with single spaces, and matches the pattern against the whole line and against each command. A `deny` or `ask` rule fires when the line or any one command matches, so `git push*` catches `git status && git push origin main`. An `allow` rule fires only when the line and every command match, so `git status*` never approves `git status && rm -rf build`. A `bash` text is decided as a whole and once for each command as if it stood alone, and the strictest decision counts. A text that cannot be separated into commands is matched as a whole and between its separators, and no `allow` rule fires for it.

## Per-agent rules

`match.agent` is a picomatch glob compared against the calling agent's preset id, read from the `agentPreset` session projection. A rule that names `agent` never matches a call from an agent with no preset. Combined with `commandPattern`, it lets one preset keep `git push*` at `ask` or `deny` while the others run it freely. The rule table still sits above the sandbox: it narrows what an agent may attempt and never widens what the sandbox mode permits.

`ctx.permissionRules.contribute(rules)` lets another plugin add rules, such as the `permission` block of an [agent definition file](../../packages/preset/agent-preset/README.md#agent-definition-files). Contributed rules are validated like the table, evaluated after every configured rule, and removed by the returned disposer; `get()` does not list them.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->

<a id="cordis-surface"></a>

## Cordis API

Generated from source by `scripts/gen-cordis-catalog.ts` (verified fresh by `pnpm run verify-cordis-catalog` in doc-sync; regenerate with `pnpm run gen-cordis-catalog`) — the language sides differ only in locale-specific paired document paths. Signature blocks use a `ts cordis-catalog` fence and keep the original source JSDoc; dispatch modes are defined in the [primer](../cordis-primer.md#dispatch-modes), and the framework-inherited `ctx` API lives in [cordis-api/inherited.md](../cordis-api/inherited.md).

<a id="ctxpermissionrules--permissionrulesreader"></a>

### `ctx.permissionRules` — `PermissionRulesReader`

Read-only access to the resolved rule table, for a consumer that wants to inspect the table itself rather than enforce it — enforcement runs inside this same plugin's `ctx.tools.guard()` and `tools/pre-execute` registrations, which close over the live table directly.

```ts cordis-catalog
/**
 * The current rule table, sorted ascending by `priority` (a future
 * evaluator's intended iteration order: first match wins).
 * @returns the resolved table as of the last committed settings change, or
 * the composition entry while no settings provider is mounted.
 */
get(): readonly PermissionRule[]

/**
 * Add rules owned by another plugin, such as an agent definition file. They
 * are evaluated after every configured rule, in registration order, each
 * contribution in ascending `priority`; `get()` does not return them.
 * @param rules - rules to add; validated like the configured table, with `priority` unique inside this contribution only.
 * @returns a disposer that removes this contribution.
 * @throws when the rules fail {@link validateRuleTable}.
 */
contribute(rules: readonly PermissionRule[]): () => void
```

Source: [`packages/guard/permission-rules/src/index.ts`](../../packages/guard/permission-rules/src/index.ts)
<!-- END GENERATED cordis-surface -->
