---
kind: upgrade-guide
description: "Chinese is no longer an app language; Client dictionaries take en and es, and a saved zh preference is ignored."
---

# Chinese is no longer an app language

## Change

The app ships English and Spanish only. The language list in Settings > General shows Automatic, English and Español. Automatic reads the system language in the desktop app and the browser language in the web UI.

A saved `locale.preference` of `zh` is ignored and the system language decides. The setting is not rewritten until you pick a language.

Client plugins that register dictionaries must now provide `en` and `es`:

```ts
ctx.locale.register('my-plugin', { en, es })
```

`zh` dictionaries, `zh` keys in `LocalizedText` records, and `locale/zh.json` display metadata are no longer read. Installer languages are `en_US` and `es_ES`, and the macOS bundle declares `en` and `es`.

The Platform wire locale `zh_CN` that the account service sends to its backend is unchanged.

## Migration

1. Rename each plugin dictionary `zh` to `es` and translate it. A key missing from `es` falls back to `en`.
2. Rename `locale/zh.json` to `locale/es.json` and translate `meta.title` and `meta.description`.
3. Replace `zh` entries in `displayReason` and other `LocalizedText` records with `es`.
4. To pick a language again, open Settings > General and choose it. Automatic clears the saved choice.
