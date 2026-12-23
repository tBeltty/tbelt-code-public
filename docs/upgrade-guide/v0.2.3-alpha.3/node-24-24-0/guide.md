---
kind: upgrade-guide
description: "DSH requires Node.js 24.24.0 or newer in the 24.x line, or Node.js 26.15.0 or newer; earlier Node.js 24 and 26 releases are no longer supported."
---
# Node.js 24.24.0 or 26.15.0 is required

## Change

DSH requires Node.js 24.24.0 or a newer 24.x release, or Node.js 26.15.0 or newer (`engines.node` is `^24.24.0 || >=26.15.0`). These are the Node.js security releases of 7 December 2026, which fix high-severity flaws in TLS, HTTP/2 and PEM key parsing. The previous release supported Node.js 24.22.3 and newer 24.x releases, and Node.js 26.13.1 and newer. This change affects npm installations, source checkouts, remote environment daemons, and the Python SDK's explicit `DSH_RUNTIME_MODE=node` development carrier. Packaged desktop applications and the Python SDK's bundled executable provide their own Node.js 24.24.0 runtime.

## Migration

1. Upgrade the Node.js installation used to start DSH to version 24.24.0 or a newer 24.x release, or to 26.15.0 or newer. Update Node version pins in development environments, containers, CI jobs, and remote hosts that run the environment daemon.
2. Run `node --version` in the same environment and confirm that it reports 24.24.0 or a newer 24.x release, or 26.15.0 or newer.
3. For a source checkout, run `pnpm install`. Start DSH with the profile you normally use and confirm that it starts successfully.
