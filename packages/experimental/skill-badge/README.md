---
description: "The bundled 'powered by tBelt Code' badge skill for users and maintainers enabling, using, or debugging the optional badge provider."
kind: "package-reference"
---

# @deepseek-ai/dsh-skill-badge

## Summary

Agents can load the official "powered by tBelt Code" badge skill from this bundled provider and follow its instructions for adding attribution badges to documents, PRs, and other content produced with tBelt Code. The provider has no configuration, and the shipped CLI composition includes the plugin disabled, so deployments enable it explicitly. The skill ships GitHub and Markdown snippets, and packaged light and dark PNGs for systems that cannot reliably import remote images.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Enable the plugin to make the `dsh-badge` skill available in the session skill catalog; the model can then load it like any other skill and follow its instructions for adding a "powered by tBelt Code" badge.

In Plugins, this component is named **tBelt Code** and uses the tag icon with the tBelt mark. Its skill is named `dsh-badge`.

### When to choose it

Choose this provider when content produced with tBelt Code should carry official attribution badges, and the deployment wants the badge skill available to agents without storing it in a local skill directory. Skip it when the badge is irrelevant to the deployment — the plugin is disabled by default and adds nothing until enabled.

### Enable the plugin

Install `@deepseek-ai/dsh-skill-badge` into the profile and insert its plugin row. The default composition does not declare it.

```yaml
- insert:
    - id: skill-badge
      name: '@deepseek-ai/dsh-skill-badge'
```

After enabling, `dsh-badge` appears in the available skills of the session catalog. The skill covers remote badges served by the tBelt Code site and packaged PNG badge assets for targets that cannot fetch remote images reliably.

### What the badge skill provides

- **Snippets.** Instructions for embedding the official badge in documents, PRs, and merge requests. The GitHub snippet follows the reader's light or dark theme.
- **Packaged PNG assets.** `powered-by-tbelt-code.png` and `powered-by-tbelt-code-dark.png` (954×120 source, rendered at 159×20) work where remote images cannot be imported.

### Observable success and failures

An explicitly inserted active row makes `dsh-badge` appear in the catalog and loadable by name. Without an active row, this provider contributes no catalog entry. Because the provider is immutable, discovery always succeeds with exactly one skill and never reports partial results.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the bundled provider is wired; the observable behavior is fully covered in [Use this package](#use-this-package).

### Design concept

The provider is an immutable, synchronously registered skill source: it registers one fixed candidate at the bundled skill rank (600) under the provider name `dsh-badge`, exposes its packaged `assets/` directory as the skill's directory resource base, and reads the skill body from the packaged `assets/dsh-badge.md` file on every load.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry and the immutable provider: one candidate, resource base, body load |
| [`assets/`](assets/) | Packaged skill body (`dsh-badge.md`) and light and dark PNG badges |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

Read these pages when the package-level contract is not enough. They move from the registry this provider registers on to how the skill reaches the model.

- [Skill subsystem reference](../../../docs/subsystems/skills.md) — the registry and provider contract this provider implements.
- [skill package](../../skill/skill/README.md) — the registry the provider registers on, and the shared rendering of loaded skills.
- [tool-skill package](../../skill/tool-skill/README.md) — how the badge skill reaches the session catalog and the model.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `dsh-tool-skill`, which renders the provider's catalog entry and the selected skill body to the model.

#### KV Cache effect

An omitted plugin adds no request content. When its inserted row is active, its catalog entry and any loaded body change the provider KV prefix at their insertion points.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>


These limits define what the bundled provider does not do. They are current package constraints, not a task backlog.

- **One fixed skill, no runtime customization** — the provider contributes exactly the `dsh-badge` skill; deployments that need another badge variant author their own skill instead.
- **Remote badges rely on the site** — the snippets embed the images that `site/public/assets` publishes at `code.tbelt.online`; use the packaged PNGs when the target cannot fetch remote images reliably.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
