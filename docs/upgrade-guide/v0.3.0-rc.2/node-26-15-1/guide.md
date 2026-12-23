---
kind: upgrade-guide
description: "DSH requires Node.js 26.15.1 or newer in place of 26.15.0; the Node.js 24 floor stays at 24.24.0."
---

# Node.js 26.15.1 is required on the 26 line

## Change

DSH requires Node.js 24.24.0 or a newer 24.x release, or Node.js 26.15.1 or newer (`engines.node` is `^24.24.0 || >=26.15.1`). Node.js 26.15.1 fixes CVE-2026-143945, a critical flaw in `JSON.parse` that lets a client sending malformed JSON crash the process or run code on Node.js 26.15.0 and earlier 26 releases. Node.js 24 is not affected. The previous release accepted Node.js 26.15.0. This change affects npm installations, source checkouts, remote environment daemons, and the Python SDK's explicit `DSH_RUNTIME_MODE=node` development carrier. Packaged desktop applications and the Python SDK's bundled executable provide their own Node.js 24.24.0 runtime and are not affected.

## Migration

1. If the Node.js installation used to start DSH is 26.15.0 or an earlier 26 release, upgrade it to 26.15.1 or newer, or use Node.js 24.24.0 or a newer 24.x release. Update Node version pins in development environments, containers, CI jobs, and remote hosts that run the environment daemon.
2. Run `node --version` in the same environment and confirm that it reports 24.24.0 or a newer 24.x release, or 26.15.1 or newer.
3. For a source checkout, run `pnpm install`. Start DSH with the profile you normally use and confirm that it starts successfully.
