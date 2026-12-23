---
kind: upgrade-guide
description: "The DeepSeek account sign-in, its packages, its Desktop welcome window and its Remote and settings surfaces are removed; models connect with API keys only."
---

# Account sign-in packages and the Desktop welcome window are removed

## Change

Earlier releases offered a provider that signed in with an account, and Desktop opened a welcome window that signed in or collected an API key. Both are removed.

- The packages `dsh-deepseek-account`, `dsh-deepseek-account-platform`, `dsh-llm-deepseek-account`, `dsh-account-controller`, and `dsh-client-ui-settings-account` no longer exist, and no bundle composes them.
- `dsh-web-deepseek-api` and `dsh-web-search-deepseek` read only an API key or its environment variable. Their account-token credential path and the `deepSeekWebCredentialReady` account argument are gone.
- The `account/*` Remote methods, the `account` stream, and the `initializeDefaultModel` session-controller method with its two error codes are removed.
- `dsh-client-product-analytics` no longer reads account identity, so events carry no account fields.
- Desktop has no welcome window, no embedded platform view, and no `dshOnboarding` or `dshWelcome` preload bridges. With no API key configured, the workspace opens and Models settings asks for one.

Recorded Sessions that contain the `deepseek-account/signed-out` event still replay.

## Migration

1. Remove the five package names above from custom bundles, `cordis.yml` and `cordis.patch.yml` overlays, and `package.json` dependencies. Loading a profile that still names one fails at load.
2. Give each model provider an API key in Models settings or its environment variable. Settings saved for the account provider are ignored.
3. Replace calls to the removed Remote methods, the `account` stream and `initializeDefaultModel` in custom clients. The workspace needs no replacement call.
4. Pass `{ apiKey, apiKeyEnv }` to `deepSeekWebCredentialReady` and drop the account argument.
5. Start the app with no API key configured and confirm the workspace opens and Models settings lists the providers without an account row.
