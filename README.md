<p align="center">
  <img src="docs/brand/tbelt_logo.png" alt="tBelt Code" width="80" />
</p>

<h1 align="center">tBelt Code</h1>

<p align="center">A coding agent for your desktop and your terminal. Any model, sandboxed on your machine.</p>

<p align="center">
  <a href="https://github.com/tBeltty/tbelt-code-public/releases"><img alt="Release" src="https://img.shields.io/github/v/release/tBeltty/tbelt-code-public?include_prereleases&label=release&style=flat&labelColor=2b2b2b&color=4a4a4a" /></a>
  <a href="LICENSE"><img alt="License: AGPL v3" src="https://img.shields.io/badge/license-AGPL%20v3-4a4a4a?style=flat&labelColor=2b2b2b" /></a>
  <a href="https://code.tbelt.online"><img alt="Platforms" src="https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-4a4a4a?style=flat&labelColor=2b2b2b" /></a>
</p>

<p align="center">
  <a href="https://code.tbelt.online">Download</a> ·
  <a href="https://code.tbelt.online/changelog">Changelog</a> ·
  <a href="SAFETY.md">Safety</a> ·
  <a href="https://github.com/tBeltty/tbelt-code-public/issues">Issues</a>
</p>

<p align="center">
  <img src="site/public/assets/app-inicio.png" alt="tBelt Code home screen" width="760" />
</p>

## Features

- Any provider: hosted APIs with your own key, or local models through Ollama or LM Studio.
- A first-run guide that asks what you already have and links to free keys from OpenRouter, Groq and Google when you have none.
- Sandboxed commands with per-session access: Read Only, Workspace Write or Full.
- Several agents in parallel, each in its own git worktree.
- A checkpoint before every edit, restored with `/undo`.
- Plans and line comments in the change review, reviewed before you approve.
- Your own agents as Markdown files, with per-tool permissions.
- A side panel preview for web pages, images and PDFs, where you can point at an element.
- Search inside every conversation, and workspaces with several folders.
- Web search with no account or key, MCP servers, skills and plugins.
- Computer use on macOS and Windows, limited to the apps you approve.
- Spend per chat and per month, with limits.
- English, Spanish, Greek and French.

## Desktop and terminal

The app and `dsh terminal` share the same sessions. Install the `tbelt` command from the app on any platform, then run `tbelt` in a project directory.

## Install

Download the installer for your system from [code.tbelt.online](https://code.tbelt.online).

| Platform | Package | Updates |
| --- | --- | --- |
| Windows 10 or 11, x64 | `.exe` | In the app |
| macOS 13 or later, Apple silicon | `.dmg` | In the app |
| Linux x64 | AppImage | In the app |

On macOS, if you have version 0.3.0-rc.4.20261223.3 or earlier, install the new version by hand once. From then on, the app updates itself.

Apple and Microsoft have not verified the builds yet, so your system shows a warning on first launch. tBelt Code is a developer preview.

## Changelog

Every release is listed at [code.tbelt.online/changelog](https://code.tbelt.online/changelog).

## Contributing

Open an [issue](https://github.com/tBeltty/tbelt-code-public/issues) for a bug or an idea. Pull requests are not accepted.

## License

Copyright (C) 2026 tBelt. Licensed under the [GNU Affero General Public License v3.0](LICENSE), with an [additional permission](LICENSES/Claude-Agent-SDK-exception.txt) to combine it with the Claude Agent SDK. tBelt Code builds on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), which keeps its [MIT license](LICENSES/DeepSeek-Harness-MIT.txt). Third-party notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
