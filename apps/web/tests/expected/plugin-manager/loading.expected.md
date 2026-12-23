- heading "Plugins" [level=1]
- button "Refresh" [disabled]
- group "Add plugin":
  - button "Add plugin" [disabled]
  - button "Choose how to add a plugin" [disabled]
- navigation "Plugin navigation":
  - searchbox "Search plugin names" [disabled]
  - status "Reading plugins…"
- separator "Resize plugin sidebar"
- heading "Manage and configure your plugins" [level=2]
- paragraph: Configure official plugins; install and manage other plugins here.

1680px: page header and welcome artwork, title, and hint retain their bounds within 0.5px and DOM identity
1000px: page header and welcome artwork, title, and hint retain their bounds within 0.5px and DOM identity
Loading: header actions disabled; sidebar skeleton announces loading; the default welcome is visible without a detail skeleton
Loaded: sidebar skeleton removed; header actions enabled; no automatic selection; the same welcome remains
Motion: sidebar opacity-only pulses, 2000ms; reduced motion stops sidebar pulses
