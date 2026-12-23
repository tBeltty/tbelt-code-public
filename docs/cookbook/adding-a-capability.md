# Cookbook: adding a user capability

Add a user-facing capability so the GUI and the terminal client both offer it, or declare in the [surface parity manifest](../product/surface-parity-manifest.yml) why one of them does not. The terminal client transport note owns the choice of transport.

## 1. Put the behavior in the domain

Implement the behavior in a domain package and expose it through a `ctx.remote` method ([adding a Remote API](adding-a-remote-api.md)). A `packages/client/ui-*` package and a terminal view contain presentation only.

## 2. Share the presenter

Text derived from event data (approval summaries, tool states, diffs) belongs in a pure presenter without DOM or terminal types. The GUI card and the terminal view both call it.

## 3. Add the GUI view

Create or extend a `packages/client/ui-*` package ([adding a settings card](adding-a-settings-card.md) for settings pages).

## 4. Declare the manifest entry

Add one entry to `docs/product/surface-parity-manifest.yml`, or add the new `ui-*` package to the `gui` field of an existing entry. Field meanings are in the file header. Set `terminal` to one of:

- `terminal/<name>`: the terminal view that presents the capability. Add `implemented: true` in the change that ships `packages/terminal-client/views/src/<name>.ts`.
- `pending`: waiting on a maintainer decision; needs `reason`.
- `exempt`: the terminal client intentionally lacks it; needs `reason` and `expires` no more than 90 days ahead.

## 5. Add the terminal view

Implement the view named in `terminal`. Where it cannot ship in the same change, set `pending` with the reason and the phase of the parity plan that closes it.

## 6. Verify

```sh
pnpm run verify-surface-parity
```

The gate runs in the pre-push hook and fails when:

- an entry names a `gui` package that does not exist under `packages/client`;
- a `packages/client/ui-*` package appears in no entry;
- `terminal` is neither `terminal/<name>`, `exempt` nor `pending`;
- an `implemented` entry has no `packages/terminal-client/views/src/<name>.ts`;
- an `exempt` or `pending` entry has no `reason`, or an `exempt` entry has no `expires`;
- an `exempt` entry is past its `expires` date or more than 90 days ahead.

Renew an expired exemption by reviewing the reason and moving `expires` forward, or replace it with the terminal view.
