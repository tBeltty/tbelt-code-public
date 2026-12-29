---
kind: upgrade-guide
description: "Settings groups its pages and splits General into five; Web search moves from the Plugins page to Settings, and General rows appear on the page that fits their group."
---

# Settings has grouped pages

## Change

The Settings navigation shows its pages in titled groups, with a search field above them. `settings.section` and the `settings.general.group.*` slots keep their names, options and owner props.

| Contribution | Before | Now |
|---|---|---|
| `settings.section` entry of a plugin | Placed by `order` among all sections | Placed by `order` in the **Other** group |
| Row in `settings.general.group.display.item` | General page | Conversation page |
| Row in `settings.general.group.notifications.item` | General page | Notifications page |
| Row in `settings.general.item`, or in the `interaction`, `data` and `updates` groups | General page | General page |
| Custom `settings.general.group` | General page, by `order` | End of the General page |
| `web-search` page | `plugins.item` entry with the form | `settings.section` entry; the `plugins.item` entry leads to it |
| Desktop **Keep the computer awake** switch | Part of the `desktop-attention` row | Row `keep-awake` in the `display` group |

Below 768px, Settings shows the page list and then one page, in place of the horizontal strip of sections.

## Migration

1. Give each General row a localized `label` if you want the search field to find it by name.
2. Replace a deep link to the Web search form on the Plugins page with `ctx.get('settingsNavigation')?.openSection('web-search')`.
3. In browser tests, open the page that now holds the option before you look for it.
