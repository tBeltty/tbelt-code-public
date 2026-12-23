---
kind: upgrade-guide
description: "No profile or preset reads personal skills from `~/.agents/skills`; the default is `~/.dsh/agents/skills`."
---

# Personal skills in `~/.agents/skills` are no longer loaded

## Change

The default of the `agentsHome` field of `@deepseek-ai/dsh-skill-filesystem` is now `~/.dsh/agents` instead of `~/.agents`, a directory that several agent tools share. Before, the `headless`, `acp` and `sdk` profiles, the `ptc` and `cordis` agent presets, and any custom composition that left the field unset gave the model skills written for another tool. The `standard`, `fast` and `audit-manual` presets already used `~/.dsh/agents`; they now take it from the default.

The same applies to an execution host that is the only machine of a Session: its `~/.dsh/skills` and `~/.dsh/agents/skills` are read, and its `~/.agents/skills` is not. This affects every profile.

A Session whose project root is the home directory, because it starts there or because only the home directory holds `.git`, no longer reads `~/.agents/skills` or `~/.claude/skills` as project skills, on this machine or on an execution host.

Project skills in the `.agents/skills` and `.claude/skills` of any other directory, skills in `$DSH_HOME/skills` (`~/.tbelt-code/skills` in the installed app), and the instructions file `~/.agents/AGENTS.md` do not change.

## Migration

Copy each skill you want to keep, with its whole directory, from `~/.agents/skills` or `~/.claude/skills` to `~/.dsh/agents/skills`. Every profile and the installed app read that directory, also when `DSH_HOME` names another home. On an execution host, copy it in the home directory of that host.

To keep reading a shared directory on this machine, set `agentsHome` on the row, or start the process with `DSH_AGENTS_HOME` set to the absolute path of `~/.agents`. For `~/.claude/skills`, use `claudeHome` or `DSH_CLAUDE_HOME` with the absolute path of `~/.claude`. None of these settings changes what is read on an execution host.
