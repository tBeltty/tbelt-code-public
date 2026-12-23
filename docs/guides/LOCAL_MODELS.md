# Local Model Servers (Ollama, LM Studio)

tBelt Code reaches a local Ollama or LM Studio server through `llm-pi-ai`'s existing `openai-completions` route — no code changes, no dedicated adapter. Both servers expose an OpenAI-compatible `/v1/chat/completions` endpoint, so a hand-declared route in your `settings.yaml`'s `llm-pi-ai:` section is all that's needed; see [`packages/llm/llm-pi-ai/README.md`](../../packages/llm/llm-pi-ai/README.md) for the full route schema (`api`, `baseURL`, `models`, and the rest of `PiAiProviderProfile`).

## Ollama

Prerequisites: `ollama serve` running locally, and a model pulled. Tool-calling support depends on the model's own chat template, not on Ollama itself (see [Tool-calling support depends on the model](#tool-calling-support-depends-on-the-model) below) — check the model's Ollama library entry before relying on `tools: [...]` requests.

```yaml
llm-pi-ai:
  providers:
    ollama:
      api: openai-completions
      baseURL: http://localhost:11434/v1
      apiKeyEnv: OLLAMA_API_KEY
      models:
        - id: <model-id-from-ollama-list>
          name: <display name>
          contextWindow: <model's context window>
```

Ollama's OpenAI-compatible endpoint does not check the key's value for a local, unauthenticated server, but `llm-pi-ai`'s own README notes that its OpenAI-compatible implementation still requires an API key or an `Authorization` header to be present on the request: "a keyless local server needs a placeholder credential referenced by `apiKeyEnv` or an `Authorization` entry in `headers`." Point `OLLAMA_API_KEY` at any non-empty placeholder value (for example `ollama`), or replace `apiKeyEnv` with `headers: { Authorization: "Bearer ollama" }`.

## LM Studio

LM Studio's own default server port is documented as `1234`, giving a base URL of `http://localhost:1234/v1` — verify this against your LM Studio version before relying on it, since local-server defaults can change between releases.

```yaml
llm-pi-ai:
  providers:
    lmstudio:
      api: openai-completions
      baseURL: http://localhost:1234/v1
      apiKeyEnv: LMSTUDIO_API_KEY
      models:
        - id: <model-id-from-lm-studio>
          name: <display name>
          contextWindow: <model's context window>
```

The same placeholder-credential note from the Ollama section applies here: set `LMSTUDIO_API_KEY` to any non-empty value, or use a `headers.Authorization` entry instead.

## Tool-calling support depends on the model

`tools: [...]` requests pass through `llm-pi-ai`'s `openai-completions` route unchanged to whichever local server and model you've configured, but whether a request actually succeeds depends on the model's own chat template, not on Ollama, LM Studio, or `llm-pi-ai`. A live test against a local Ollama instance sent a tool-calling request to `deepseek8b-lite` (a Llama-family model) and got back `"does not support tools"` — this is a per-model chat-template limitation, not a defect in the OpenAI-compat layer. Check the model's own documentation or Ollama library entry for tool-calling support before relying on it.
