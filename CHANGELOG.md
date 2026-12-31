# Changelog

What changed in each version of tBelt Code, newest first. Versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.4.0-rc.2.20261230] - 2026-12-30

### Before you update

- To go back, first put back the copies of your workspaces and scheduled tasks. Follow "Go back to the previous version" in the guide on GitHub. Later changes to them are lost. Conversations stay.
- Chat mode is hidden if you never used it. Turn it on in Settings, Agent presets.

### New

- Session search also finds text in conversations. It keeps a copy of that text on your computer.
- A workspace can hold several folders.
- Code files in the side panel have line numbers and search.
- If your saved keys file is damaged, you can reset it at startup and enter your keys again.

### Improvements

- The agent asks each time before using your real mouse or keyboard.
- On Windows, the agent scrolls without moving your pointer.
- Updating or quitting asks before it stops an import or upload.
- You can retry if web search options do not load.
- Profile files from the previous version still work.

### Fixes

- If you remove or update Auto review, its open sessions ask for permission again. Terminals the agent opened close, even mid-command.
- Deleting a workspace keeps a worktree folder another one uses.
- Computer Use works on macOS. Its notices say tBelt Code and are also in Greek.

## [0.3.0-rc.4.20261229] - 2026-12-29

### Before you update

- On macOS, install this version by hand once. macOS then asks again for microphone and computer use access.
- Sending conversation logs to DeepSeek is off, even if your profile file turned it on. Set it again to keep sending.

### New

- Drag an image from a conversation or a preview into another app or a folder.
- In Settings, search for an option by its name.
- Open a conversation's folder in another app with the button above it.
- On macOS, the View menu opens the sidebars and session search.

### Improvements

- The app has a new look. In the message box, the model and permission menus swapped sides.
- Settings is split into short pages and fits narrow windows.
- On macOS, the app installs new versions when you confirm the update prompt.
- Open Settings from the application menu.
- On macOS, Shift+Command+V pastes text without its formatting.
- If an update check fails, a button opens the download page.
- The optional badge for documents now says powered by tBelt Code.

### Fixes

- The app opens even when another program uses its network port.
- In the update prompt, the notes no longer show under the buttons.
- Texts that still used an older name now say tBelt Code.

## [0.3.0-rc.4.20261223.3] - 2026-12-23

### Before you update

- Personal skills in `~/.agents/skills` and `~/.claude/skills` no longer load. To keep one, copy its folder to `~/.dsh/agents/skills` on the same computer. Skills inside your projects still load.

### New

- When a spending limit stops a message, raise or remove the limit in the chat. Your message stays in the message box, ready to send.
- When you reach your monthly spending limit, the app tells you the day and time it resets.
- Free web search with Exa and DuckDuckGo, which needs no API key, now comes first in the search engine list.
- Each web search shows which search engine answered.
- When you add a model provider, you can see the API key as you type it.

### Improvements

- "Allow for this session" now covers only the same command in the same folder, or changes to the same file. Anything else asks you again.
- If you let the agent use your real mouse and keyboard, it now asks before each action.

### Fixes

- `dsh terminal` opens from the installed app on macOS, Windows and Linux.
- The spending figure under the message box updates as soon as you change a limit.
- The permission mode under the message box shows its full name in Spanish, French and Greek when it fits.

## [0.3.0-rc.4.20261223.2] - 2026-12-23

### Improvements

- When the agent runs several commands at once, the app checks each one and asks for your approval if any of them needs it.
- Lines that download and run a script, such as `curl … | sh`, now need your approval. Full access never asks, so it blocks them. Have the agent save the script to a file first.

## [0.3.0-rc.4.20261223] - 2026-12-23

### Before you update

- The workflow tools and the Ralph loop, which repeated a task in rounds, are gone. Ask the agent to split the work among subagents instead. Conversations that used them still open.
- MCP servers that redirect to another address no longer connect. Copy the new address from the error into the server's settings.
- If you installed `dsh terminal` with npm, update Node.js to 24.24.0 or a later 24.x version, or to 26.15.1 or later. The desktop app does not need this.

### New

- Chat mode gives you a plain conversation that can search the web and never touches your files or runs commands. Pick it when you start a conversation.
- When the agent uses your computer, the app outlines the window it controls, shows its pointer and lists the apps in use.
- Claude Opus 5.6 and Claude Sonnet 5.6 are available through Anthropic, Amazon Bedrock, OpenCode, OpenRouter and Vercel AI Gateway.
- Import the MCP servers you already use in Codex or Claude Code. Turn on Connectors in Plugins, then open the Connectors tab.
- See which devices are signed in to your app in Settings > Remote connection, and sign out any of them.
- Drag a conversation onto the message box to mention it in your message.

### Improvements

- The app checks the agent's commands more closely before running them. On Windows it asks for your approval more often.
- Computer use on macOS and Windows is now a basic plugin and is on by default. The agent controls only the apps you approve, and you can turn it off in Plugins.
- The agent's map of your code takes up less of the model's context, which leaves more room for your conversation.
- The Mac download is about a quarter smaller.
- The sidebar and the right panel keep the width you gave them.
- Plugin names appear in English, Spanish, French and Greek.

### Fixes

- Computer use on Windows and the Python SDK include security fixes.
- You can send messages in very large projects and when the app cannot read a folder.
- Fast mode and both audit modes start again when you choose them.
- The agent can hand tasks to the Inspector, the subagent that reads your code without changing it.
- tBelt Code recognizes a provider key you already saved and does not ask for it again.
- A message that a spending limit stops comes back to the message box with its attachments.
- On Windows, updates wait and try again when another program is using a file.
- Typing the full name of a command and pressing Enter runs that command.
- On touch screens, you can comment on any changed line in a diff.

## [0.2.3-alpha.3.20261128] - 2026-11-28

### New

- Choose the default model for subagents in Settings > Plugins > Subagent.

### Improvements

- General settings are grouped by topic, such as chat, shortcuts, notifications and updates.

## [0.2.2-rc.4.20261118] - 2026-11-18

### New

- Each subagent has a name, so you can tell who is working on what.
- The agent can pass a task to a subagent that already knows your conversation so far.
- Right-click a file link in a conversation to add that file to your message.
- Import the chats you exported from the DeepSeek website and continue them here. Turn on DeepSeek chat import in Plugins and add a DeepSeek API key in Settings > Models.
- You can start from a suggested weekly review of your own work on the Automation tasks page.

### Improvements

- Agent teams, where several agents work together, are now off in new conversations. Turn them on from the conversation's menu when you want them.
- One web search can now cover up to 10 queries and returns 10 sources by default.
- The agent can edit a file without reading it first, which saves a step. You can still undo its changes with `/undo`.
- In conversations with more than 50 images, the model receives only the most recent ones.
- Lists of background jobs, subagents and team tasks show running items first and fold long lists.
- You can switch conversations while an export dialog is open.

## [0.2.2-alpha.2.20261117.2] - 2026-11-17

### New

- If you have no model provider yet, the app helps you add one and links to free API keys from OpenRouter, Groq and Google.

## [0.2.2-alpha.2.20261117] - 2026-11-17

### Before you update

- You can no longer sign in with a DeepSeek account. To keep using those models, add a DeepSeek API key in Settings > Models.

### Improvements

- The app opens straight to your workspace, without a welcome window.

## [0.2.2-alpha.2.20261106] - 2026-11-06

### New

- Open an image in a conversation to save the original file or copy it to the clipboard.
- Ask the agent to list or edit your scheduled tasks.

### Improvements

- If tBelt Code cannot start, the error message appears in the language you chose in the app.

## [0.2.1-rc.3.20261030.2] - 2026-10-30

### New

- If tBelt Code cannot start, copy a report from the error window and attach it when you report the problem on GitHub.

## [0.2.1-rc.3.20261030] - 2026-10-30

### New

- The agent can search the web without an account or an API key.
- If the free web search refuses a query, the app tries again with DuckDuckGo.

### Improvements

- When you add a provider's API key, the agent can also search the web through that provider, with nothing else to set up.
- Web pages reach the agent without menus, footers and sidebars.

### Fixes

- Settings recognizes API keys that you set as environment variables, such as `OPENAI_API_KEY`.

## [0.2.1-rc.3.20261026] - 2026-10-26

### New

- Zoom in and out of images and PDFs in the preview.
- Copy a whole conversation as Markdown from its menu.
- Clear all your inactive scheduled tasks at once.
- Choose which reasoning levels a model supports when you add it to a custom provider.

### Improvements

- The newest models from OpenCode, OpenRouter, Fireworks, MiniMax and Google are in the model lists.
- Your answers to the agent's questions appear together in one message.

### Fixes

- Math formulas written across several lines display correctly.

## [0.2.1-rc.2.20261020.4] - 2026-10-20

### New

- Create, edit and delete your own agents in Settings and in `dsh terminal`.
- Give each agent its own provider, model, reasoning effort and skills.
- The agent can hand tasks to the agents you create.

### Improvements

- Changes to an agent's file apply without restarting the app.

## [0.2.1-rc.2.20261020.3] - 2026-10-20

### Fixes

- New conversations open again.

## [0.2.1-rc.2.20261020.2] - 2026-10-20

### Fixes

- The newest free model from OpenCode is in its model list.

## [0.2.1-rc.2.20261020] - 2026-10-20

### New

- Keys, tokens and passwords you paste into a message stay hidden on screen until you click the eye icon.

### Fixes

- If the app closes while the agent is working, the conversation shows what was left unfinished.

## [0.2.1-alpha.2.20261015.2] - 2026-10-15

### Fixes

- You can sign in with ChatGPT again.

## [0.2.1-alpha.2.20261015] - 2026-10-15

### New

- Use OpenAI models by signing in with your ChatGPT account in the browser. It works in the app and in `dsh terminal`, with no API key.

### Fixes

- Workflows run in the Linux app.
- Answers to `/btw` side questions show bold text, code and headings.

## [0.2.1-alpha.2.20261014.4] - 2026-10-14

### Fixes

- In provider setup, the model search box has its normal size.

## [0.2.1-alpha.2.20261014.3] - 2026-10-14

### New

- Two audit modes help you with long jobs. The agent splits the work into numbered tasks, hands them to other agents and approves each one only after it repeats the checks.
- In Manual audit mode you start those agents yourself. Autonomous audit mode starts them for you and reports after each phase.

## [0.2.1-alpha.2.20261014.2] - 2026-10-14

### Fixes

- Greek and French translations are corrected in the app and in `dsh terminal`.

## [0.2.1-alpha.2.20261014] - 2026-10-14

### New

- Type `/btw` to ask a side question while the agent keeps working. You can send the answer to the agent if it helps.
- The app and `dsh terminal` are available in Greek and French.

## [0.2.1-alpha.2.20261013.2] - 2026-10-13

### Fixes

- The Windows installer is available again.

## [0.2.1-alpha.2.20261013] - 2026-10-13

### New

- Fast mode keeps each step quick in small, well-defined tasks. It sends the model about a quarter of the instructions that Standard mode sends.

### Fixes

- The macOS, Windows and Linux installers are available again.

## [0.2.1-alpha.2.20261012] - 2026-10-12

### New

- See every task and reminder the agent scheduled on the Automation tasks page. Search them, change when they run or open their conversation.
- Choose the fonts for text, code and the terminal in Settings.
- The agent can move to another folder during a conversation.

## [0.2.0-rc.2.20261012.4] - 2026-10-12

### Fixes

- The Windows installer is available again.

## [0.2.0-rc.2.20261012.3] - 2026-10-12

### Before you update

- Chinese is no longer available as an app language. If you used it, the app now follows your system language, and you can pick another in Settings > General.

### New

- `dsh terminal`, the app's menus and dialogs, and the Windows installer are available in Spanish.
- The app can follow your system language. Choose Automatic in Settings > General > Language.

### Improvements

- Numbers and times follow Spanish formats when you use the app in Spanish.

## [0.2.0-rc.2.20261012.2] - 2026-10-12

### New

- The app has a light theme. Choose Light, Dark or System in Settings > General.
- In the sidebar, each git worktree shows its branch.

## [0.2.0-rc.2.20261012] - 2026-10-12

### New

- The app is available in Spanish. Choose it in Settings > General.
- Open a folder straight from the welcome screen.

### Improvements

- Settings and error messages use plainer names.
- Provider setup lists popular providers first, then local servers.
- Notifications stay visible while a dialog is open.
- Small text is larger, and icon buttons are easier to click.

## [0.2.0-rc.2.20261011] - 2026-10-11

### New

- When the agent asks a question with a time limit, `dsh terminal` shows how many seconds you have left.

## [0.2.0-rc.2.20261009.2] - 2026-10-09

### New

- Answer the agent's questions in `dsh terminal`.
- Type `@` and press Tab in `dsh terminal` to mention a file, a folder or a conversation. `/attach` adds files of any type.
- Follow the work with `/jobs`, `/subagents` and `/schedule`, and change waiting messages with `/queue`.
- Check your spending with `/budget`, and see the files the agent changed with `/deliverables`.
- Manage workspaces and git worktrees with `/workspaces` and `/worktrees`.
- Type `/commands` to see everything you can do in `dsh terminal`.

### Fixes

- Plan mode in `dsh terminal` shows you the plan, and you choose to approve it or keep planning.
- Commands in `dsh terminal` show their answer, and an unknown command tells you that it does not exist.

## [0.2.0-rc.2.20261009] - 2026-10-09

### New

- Work with the agent from your terminal with `dsh terminal`. You can set up a provider there, without opening the app.
- Pick up an earlier conversation in the terminal with `--continue`, or switch with `/sessions`.
- Add an image to your message in the terminal with `/attach`.
- Install the `tbelt` command from the app on macOS, Windows and Linux. `tbelt` and `dsh terminal` open the same thing.
- Ask the agent to write, install or fix a skill for you.

### Improvements

- If you use tBelt Code in the browser, add each provider in Settings with its own API key. The sign-in tied to one provider is gone.
- The `dsh` command that the app installs now shares the app's settings and conversations, in `~/.tbelt-code`. Set `DSH_HOME` to use another folder.
- Permission requests say in plain words what the agent wants to do and why. "Allow for this session" approves the same request until the session ends.
- Quote part of an answer and add your comment next to it.
- New API keys are checked with the provider when you add them, and you get a warning if one is rejected or has no balance.
- Artifacts lists only the files the agent hands you as a result. Its code changes appear in the conversation.
- Downloads are now at code.tbelt.online.

### Fixes

- The agent saves memories again, on its own or when you use `/remember`.

## [0.2.0-rc.2.20261008.2] - 2026-10-08

### Improvements

- Adding a provider takes fewer steps. Paste the API key and tick the models you want.

### Fixes

- You can clear what the agent remembers of a conversation with `/clear` again.

## [0.2.0-rc.2.20261008] - 2026-10-08

### New

- Long text you paste becomes an attached file, so your message stays short. "Insert as text" puts it back.
- Images larger than 30 MB are attached as files that the agent can open.
- Attachments show their upload progress.

## [0.2.0-rc.2.20261007] - 2026-10-07

### New

- Create your own agent with a Markdown file in `~/.dsh/presets`. It holds the agent's name, instructions and permissions.

### Improvements

- Permission rules can apply to a single agent, and a rule for a command such as `git push*` also catches it inside a longer line.

## [0.2.0-rc.2.20261006.5] - 2026-10-06

### Improvements

- When an update is available, the app shows what is new and links to the release page.

## [0.2.0-rc.2.20261006.4] - 2026-10-06

### New

- Point at any part of a page in the side panel browser, and your next message tells the agent exactly what you mean.

## [0.2.0-rc.2.20261006.3] - 2026-10-06

### New

- The spending figure under the message box turns amber when you reach 80% of a limit.

## [0.2.0-rc.2.20261006.2] - 2026-10-06

### New

- Comment on any line of the agent's changes and send it your notes.
- Start a conversation in its own git worktree from the workspace menu.
- Find every file the agent delivered or changed on the Artifacts page.
- Select part of an answer and press Command+L to quote it in your next message. On Windows and Linux, press Control+L.

## [0.2.0-rc.2.20261006] - 2026-10-06

### New

- Get a notification when the agent finishes or needs your approval.
- Several agents can work on the same project at once, each in its own git worktree.
- Filter your conversations to see the ones that wait for you or finished while you were away.
- Your computer stays awake while the agent works. You can turn this off in Settings > General.

### Improvements

- tBelt Code sends no usage analytics or feedback reports from your computer by default.

## [0.2.0-rc.2.20261004] - 2026-10-04

### New

- If a command needs a password, run it from the chat in a side panel terminal and type the password there. The agent then reads the command's output.
- Skills in your project's `.claude/skills` folder load on their own.

### Improvements

- The agent looks for skills that fit before it starts each task.
- New installs keep your default workspace in `~/Documents/tbelt-code`.

### Fixes

- `/clear` works in every conversation, so the agent can start over without the earlier messages.
- Long conversations keep going on models with a small context window, such as many local models.

## [0.2.0-rc.2.20261003] - 2026-10-03

### New

- Let the agent search the web with your own Exa, Perplexity, Brave or Tavily key.
- See what each chat costs under the message box, and set a monthly limit in Settings > Spending.
- The agent shows web pages, images, PDFs and your local dev servers in the side panel.
- Set your own price for any model, so its cost counts in your spending.
- Enter an API key and the app checks it and lists that provider's models.

### Improvements

- tBelt Code is now free software under the GNU AGPL v3.0.
- When a web search fails, the app tells you if the key was rejected or ran out of quota.
- Settings has its own button in the sidebar.

### Fixes

- Long text fits in plan comments and in the plan review.
- You can move through the whole model list with the arrow keys.

## [0.2.0-rc.2.20261002] - 2026-10-02

### New

- Connect a provider the first time you open the app, then choose a model.
- Set a spending limit for the month or for one session with `/budget`. The model stops when you reach it.
- Comment on parts of a plan before you approve it.
- Undo the agent's file changes with `/undo`.
- The agent remembers facts between conversations and keeps a map of your code.
- Compare prices in the model list when the provider publishes them.
- The tBelt Code source is public for the first time, so anyone can review it.

### Fixes

- You can send your first message in a new conversation.
- Downloads always give you the newest installer.
- When a key runs out of credit, the app says so.

[Unreleased]: https://github.com/tBeltty/tbelt-code-public/compare/v0.4.0-rc.2.20261230...HEAD
[0.4.0-rc.2.20261230]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.4.0-rc.2.20261230
[0.3.0-rc.4.20261229]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.3.0-rc.4.20261229
[0.3.0-rc.4.20261223.3]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.3.0-rc.4.20261223.3
[0.3.0-rc.4.20261223.2]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.3.0-rc.4.20261223.2
[0.3.0-rc.4.20261223]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.3.0-rc.4.20261223
[0.2.3-alpha.3.20261128]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.3-alpha.3.20261128
[0.2.2-rc.4.20261118]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.2-rc.4.20261118
[0.2.2-alpha.2.20261117.2]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.2-alpha.2.20261117.2
[0.2.2-alpha.2.20261117]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.2-alpha.2.20261117
[0.2.2-alpha.2.20261106]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.2-alpha.2.20261106
[0.2.1-rc.3.20261030.2]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-rc.3.20261030.2
[0.2.1-rc.3.20261030]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-rc.3.20261030
[0.2.1-rc.3.20261026]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-rc.3.20261026
[0.2.1-rc.2.20261020.4]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-rc.2.20261020.4
[0.2.1-rc.2.20261020.3]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-rc.2.20261020.3
[0.2.1-rc.2.20261020.2]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-rc.2.20261020.2
[0.2.1-rc.2.20261020]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-rc.2.20261020
[0.2.1-alpha.2.20261015.2]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-alpha.2.20261015.2
[0.2.1-alpha.2.20261015]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-alpha.2.20261015
[0.2.1-alpha.2.20261014.4]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-alpha.2.20261014.4
[0.2.1-alpha.2.20261014.3]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-alpha.2.20261014.3
[0.2.1-alpha.2.20261014.2]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-alpha.2.20261014.2
[0.2.1-alpha.2.20261014]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-alpha.2.20261014
[0.2.1-alpha.2.20261013.2]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-alpha.2.20261013.2
[0.2.1-alpha.2.20261013]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-alpha.2.20261013
[0.2.1-alpha.2.20261012]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.1-alpha.2.20261012
[0.2.0-rc.2.20261012.4]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261012.4
[0.2.0-rc.2.20261012.3]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261012.3
[0.2.0-rc.2.20261012.2]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261012.2
[0.2.0-rc.2.20261012]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261012
[0.2.0-rc.2.20261011]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261011
[0.2.0-rc.2.20261009.2]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261009.2
[0.2.0-rc.2.20261009]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261009
[0.2.0-rc.2.20261008.2]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261008.2
[0.2.0-rc.2.20261008]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261008
[0.2.0-rc.2.20261007]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261007
[0.2.0-rc.2.20261006.5]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261006.5
[0.2.0-rc.2.20261006.4]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261006.4
[0.2.0-rc.2.20261006.3]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261006.3
[0.2.0-rc.2.20261006.2]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261006.2
[0.2.0-rc.2.20261006]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261006
[0.2.0-rc.2.20261004]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261004
[0.2.0-rc.2.20261003]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261003
[0.2.0-rc.2.20261002]: https://github.com/tBeltty/tbelt-code-public/releases/tag/v0.2.0-rc.2.20261002
