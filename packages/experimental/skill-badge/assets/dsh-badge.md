# tBelt Code badge

Add the official “powered by tBelt Code” badge without recreating or restyling it.

## Assets

- Light image URL: `https://code.tbelt.online/assets/powered-by-tbelt-code.svg`
- Dark image URL: `https://code.tbelt.online/assets/powered-by-tbelt-code-dark.svg`
- Local light PNG: [`powered-by-tbelt-code.png`](powered-by-tbelt-code.png), 954×120 source image; render at 159×20
- Local dark PNG: [`powered-by-tbelt-code-dark.png`](powered-by-tbelt-code-dark.png), 954×120 source image; render at 159×20
- Project URL: `https://code.tbelt.online`

## GitHub

Use this linked badge on GitHub, which shows the dark image to readers with a dark theme:

```html
<a href="https://code.tbelt.online"><picture><source media="(prefers-color-scheme: dark)" srcset="https://code.tbelt.online/assets/powered-by-tbelt-code-dark.svg"><img src="https://code.tbelt.online/assets/powered-by-tbelt-code.svg" alt="powered by tBelt Code" width="159" height="20"></picture></a>
```

## Markdown

Use this linked badge in other Markdown:

```markdown
[![powered by tBelt Code](https://code.tbelt.online/assets/powered-by-tbelt-code.svg)](https://code.tbelt.online)
```

If attribution should not be linked, use:

```markdown
![powered by tBelt Code](https://code.tbelt.online/assets/powered-by-tbelt-code.svg)
```

## Usage rules

- Link the badge to the project URL unless the user asks for an unlinked image.
- On a page that is always dark, use the dark image. When the page can be light or dark and cannot switch images, use the light image.
- For systems that import remote images unreliably, upload the local PNG from this skill directory instead of generating another badge.
- Preserve the badge's 159×20 dimensions and aspect ratio.
- Place the badge at the end of the attributed document or section unless the user specifies another position.
- Do not substitute another color, logo, label, or project URL.
