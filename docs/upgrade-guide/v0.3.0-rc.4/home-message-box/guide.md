---
kind: upgrade-guide
description: "The home requests a 140px brand mark above its headline, and the message box swaps the sides of the model selector and the access mode."
---

# The home's message box sits at the bottom

## Change

The message box of a new conversation rests where a started conversation docks it. The greeting fills the space above it.

| Slot | Before | Now |
|---|---|---|
| `conversation.hero.brand.mark` | Requested a 34px mark beside the headline | Requests a 140px mark above the headline on the standalone home, and 34px in an embedded occurrence |
| `conversation.input.model` | Rendered before Send | Renders after the add button |
| `conversation.input.permission`, `conversation.input.plan` | Rendered after the add button | Render before Send |

`conversation.input.left` and `conversation.input.right` keep their side of the toolbar.

## Migration

1. In an occupant of `conversation.hero.brand.mark`, draw the mark at the requested `size` instead of a fixed one.
2. In a replacement of `conversation.input.model`, open the menu toward the end of the line. In a replacement of `conversation.input.permission` or `conversation.input.plan`, open it toward the start.
