---
description: "The Web search page in the dsh web client's Settings: the search provider the agent uses and that provider's API key, checked before it is stored."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-settings-web-search

## Summary

Open **Settings** and select **Web search** to choose the search provider the agent uses and enter its API key. The page stages what is typed and writes it only on save. Before saving, the Host checks a new key with the chosen provider alone; a rejected key is reported and nothing is stored. The key is written through the credentials domain rather than the settings document, so its literal never rides a response. The page exists while the Host serves the `web` namespace.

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

The page is in the Agent group of Settings. The **Web search** card of the Plugins page keeps its place and leads there. **Search provider** lists free search first, then the providers with a key that the Host serves (Exa, Perplexity, Brave, and Tavily in the shipped app), as radio buttons with a line that says whether the provider has a key; choosing one stages the `web` namespace's `searchProvider` and drops a key typed for a previous choice. **Free, no key** (Exa and DuckDuckGo) replaces the pinned provider with the value `free` and keeps every stored key. It also shows as selected while nothing is pinned and no listed provider has a key; with a key stored and nothing pinned, no option is selected. **API key** appears for the chosen provider, starts blank on every load, and reports only whether a key is configured; a blank draft keeps the stored key, and the control is disabled when the credential cannot be written from here, such as a key the process environment supplies.

**Save** first sends a typed key to `remote.web.checkSearchKey`. A rejected key, or a check that could not run, shows the provider's message and writes nothing; a key the provider accepts with no quota left is saved, with a note that searches fail until the quota renews. Choosing a provider that has no key, and typing none, stops the save with a prompt to add one. Leaving the page drops the drafts.

When the Host refuses the provider list or its key states, the page says that it could not load all search options and shows **Retry**, which repeats both reads. Providers and key states from an earlier read stay listed until a read succeeds. **Retry** works while the settings are read-only.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The Host half is an empty `apply`, present only so the package holds a Loader row the client module system serves the browser half for. The browser half binds the `web` namespace through `ctx.configForms.get` and keeps the staged form in `WebSearchCardController` over the shared `SettingsFormModel` of `ui-primitives`, with `searchProvider` as a text field and the key as the form's one secret control. The provider list and each provider's credential reference come from `remote.web.searchProviders`; key states come from `remote.credentials.describe`. A refusal of either sets `providersFailed`, and the `retryProviders` action repeats the reads and holds `providersRetrying` until they settle. The controller's `save` runs `remote.web.checkSearchKey` before the form's own save, which writes `searchProvider` and then the key through `remote.credentials.set` under the chosen provider's reference. The controller re-reads key states when the Host reports `credentials/reference-updated` for a listed reference. Through `ctx.configForms.whileServed`, `WebSearchCard` registers into `settings.section` and `WebSearchPointer` into the Plugins page's `plugins.item` slot. The pointer's button calls the optional `ctx.settingsNavigation.openSection('web-search')` and does nothing in a composition without the Settings shell.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [ui-plugin-manager](../ui-plugin-manager/README.md) — the Plugins page and the `plugins.item` slot of the card that leads to the page.
- [ui-settings](../ui-settings/README.md) — the settings scope and the served-namespace watch the page rides.
- [ui-primitives](../ui-primitives/README.md) — the settings form model and fields the page renders.
- [credentials](../../credentials/README.md) — the credential-reference seam the key writes through.
- [dsh-web](../../web/web/README.md) — the web service that owns the `web` namespace and the key-check Remote methods.

-----

<a id="model-experience"></a>
## Model Experience

None, as the package is a browser-side settings surface that registers no model surface.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Provider tuning is not on the page** — each provider's endpoint, result count, and depth stay at their composed values; the page edits the provider choice and its key only.
- **No way to turn search off or unpin from the page** — removing the choice needs a settings-file edit, and with no provider pinned the service still auto-selects the one provider whose key is configured.
- **Free search is listed even where it is not mounted** — the page does not ask whether the Host serves a free provider. In a composition without one, choosing it makes searches fail with `WEB_PROVIDER_CONFIGURED_UNAVAILABLE`.
- **Runtime invariant:** No companion is published. The page holds no owned relationship of its own: what it shows derives from the settings mirror and the credentials domain, and what it writes the Host validates.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
