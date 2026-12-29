import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { LOADER_SMOKE_TEST_TIMEOUT_MS, runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'
const binScript = fileURLToPath(new URL('./fixtures/dsh-badge/snapshot.ts', import.meta.url))
const configPath = fileURLToPath(new URL('./fixtures/dsh-badge/cordis.yml', import.meta.url))
const defaultConfigPath = fileURLToPath(new URL('./fixtures/dsh-badge/default.cordis.yml', import.meta.url))
const tsconfigPath = fileURLToPath(new URL('../../../tsconfig.json', import.meta.url))
const badgeAssetsPath = fileURLToPath(new URL('../../../packages/experimental/skill-badge/assets/', import.meta.url))

describe('tBelt Code badge assembled snapshot', () => {
  it('advertises and loads the opt-in bundled skill through the shipped app', async () => {
    const disabled = await runLoaderSmoke({
      label: 'disabled tBelt Code badge skill snapshot',
      tempDirPrefix: 'headless-snapshot-dsh-badge-disabled-',
      binScript,
      libBinScript: binScript,
      configPath: defaultConfigPath,
      tsconfigPath,
    })
    const enabled = await runLoaderSmoke({
      label: 'tBelt Code badge skill snapshot',
      tempDirPrefix: 'headless-snapshot-dsh-badge-',
      binScript,
      libBinScript: binScript,
      configPath,
      tsconfigPath,
    })
    const disabledSnapshot: unknown = JSON.parse(disabled.stdout)
    const enabledSnapshot: unknown = JSON.parse(
      enabled.stdout.replaceAll(badgeAssetsPath, '{{badgeAssetsPath}}'),
    )

    expect(disabled.stderr).toBe('')
    expect(enabled.stderr).toBe('')
    expect(disabledSnapshot).toMatchInlineSnapshot(`
      {
        "catalog": null,
        "result": {
          "content": [
            {
              "text": "Error: skill "dsh-badge" is unknown or no longer available",
              "type": "text",
            },
          ],
          "error": {
            "info": {
              "code": "SKILL_NOT_FOUND",
              "name": "SkillError",
            },
            "message": "skill "dsh-badge" is unknown or no longer available",
          },
          "isError": true,
        },
        "summary": null,
      }
    `)
    expect(enabledSnapshot).toMatchInlineSnapshot(`
      {
        "catalog": [
          {
            "text": "<system-reminder>
      A skill is a reusable set of task-specific instructions. The following skills are available in this session:

      <available_skills>
      - \`dsh-badge\`: Add the official “powered by tBelt Code” badge to documents, pull requests, merge requests, and other content produced with tBelt Code. Use whenever creating a pull request or merge request. Also use when the user asks for a tBelt Code badge, powered-by attribution, or a reusable badge asset or snippet.
      </available_skills>

      Compare every new request with this catalog. If the user names a skill, or the request falls within a skill's description, call the \`skill\` tool with the exact skill name before any other task action, including reading files, running commands, or delegating. Load all applicable skills, then follow their full instructions. This catalog contains summaries only; do not infer or follow a skill's instructions until it has been loaded.
      When you delegate work that a listed skill covers, name that skill in the delegated task so the delegate loads it too.
      A user may also invoke a skill directly; its <skill_content> block then appears in this conversation. Follow it, and do not call the \`skill\` tool again for that skill.
      </system-reminder>",
            "type": "text",
          },
        ],
        "result": {
          "content": [
            {
              "text": "<skill_content name="dsh-badge">
      <skill_resources>
      Base directory for this skill: {{badgeAssetsPath}}
      Resolve relative paths mentioned by this skill against the base directory before using them. Load referenced resources only as needed.
      </skill_resources>

      <skill_instructions>
      # tBelt Code badge

      Add the official “powered by tBelt Code” badge without recreating or restyling it.

      ## Assets

      - Light image URL: \`https://code.tbelt.online/assets/powered-by-tbelt-code.svg\`
      - Dark image URL: \`https://code.tbelt.online/assets/powered-by-tbelt-code-dark.svg\`
      - Local light PNG: [\`powered-by-tbelt-code.png\`](powered-by-tbelt-code.png), 954×120 source image; render at 159×20
      - Local dark PNG: [\`powered-by-tbelt-code-dark.png\`](powered-by-tbelt-code-dark.png), 954×120 source image; render at 159×20
      - Project URL: \`https://code.tbelt.online\`

      ## GitHub

      Use this linked badge on GitHub, which shows the dark image to readers with a dark theme:

      \`\`\`html
      <a href="https://code.tbelt.online"><picture><source media="(prefers-color-scheme: dark)" srcset="https://code.tbelt.online/assets/powered-by-tbelt-code-dark.svg"><img src="https://code.tbelt.online/assets/powered-by-tbelt-code.svg" alt="powered by tBelt Code" width="159" height="20"></picture></a>
      \`\`\`

      ## Markdown

      Use this linked badge in other Markdown:

      \`\`\`markdown
      [![powered by tBelt Code](https://code.tbelt.online/assets/powered-by-tbelt-code.svg)](https://code.tbelt.online)
      \`\`\`

      If attribution should not be linked, use:

      \`\`\`markdown
      ![powered by tBelt Code](https://code.tbelt.online/assets/powered-by-tbelt-code.svg)
      \`\`\`

      ## Usage rules

      - Link the badge to the project URL unless the user asks for an unlinked image.
      - On a page that is always dark, use the dark image. When the page can be light or dark and cannot switch images, use the light image.
      - For systems that import remote images unreliably, upload the local PNG from this skill directory instead of generating another badge.
      - Preserve the badge's 159×20 dimensions and aspect ratio.
      - Place the badge at the end of the attributed document or section unless the user specifies another position.
      - Do not substitute another color, logo, label, or project URL.

      </skill_instructions>
      </skill_content>",
              "type": "text",
            },
          ],
          "isError": false,
          "value": {
            "content": "# tBelt Code badge

      Add the official “powered by tBelt Code” badge without recreating or restyling it.

      ## Assets

      - Light image URL: \`https://code.tbelt.online/assets/powered-by-tbelt-code.svg\`
      - Dark image URL: \`https://code.tbelt.online/assets/powered-by-tbelt-code-dark.svg\`
      - Local light PNG: [\`powered-by-tbelt-code.png\`](powered-by-tbelt-code.png), 954×120 source image; render at 159×20
      - Local dark PNG: [\`powered-by-tbelt-code-dark.png\`](powered-by-tbelt-code-dark.png), 954×120 source image; render at 159×20
      - Project URL: \`https://code.tbelt.online\`

      ## GitHub

      Use this linked badge on GitHub, which shows the dark image to readers with a dark theme:

      \`\`\`html
      <a href="https://code.tbelt.online"><picture><source media="(prefers-color-scheme: dark)" srcset="https://code.tbelt.online/assets/powered-by-tbelt-code-dark.svg"><img src="https://code.tbelt.online/assets/powered-by-tbelt-code.svg" alt="powered by tBelt Code" width="159" height="20"></picture></a>
      \`\`\`

      ## Markdown

      Use this linked badge in other Markdown:

      \`\`\`markdown
      [![powered by tBelt Code](https://code.tbelt.online/assets/powered-by-tbelt-code.svg)](https://code.tbelt.online)
      \`\`\`

      If attribution should not be linked, use:

      \`\`\`markdown
      ![powered by tBelt Code](https://code.tbelt.online/assets/powered-by-tbelt-code.svg)
      \`\`\`

      ## Usage rules

      - Link the badge to the project URL unless the user asks for an unlinked image.
      - On a page that is always dark, use the dark image. When the page can be light or dark and cannot switch images, use the light image.
      - For systems that import remote images unreliably, upload the local PNG from this skill directory instead of generating another badge.
      - Preserve the badge's 159×20 dimensions and aspect ratio.
      - Place the badge at the end of the attributed document or section unless the user specifies another position.
      - Do not substitute another color, logo, label, or project URL.
      ",
            "name": "dsh-badge",
            "provider": "dsh-badge",
            "resourceBase": {
              "kind": "directory",
              "path": "{{badgeAssetsPath}}",
            },
          },
        },
        "summary": {
          "description": "Add the official “powered by tBelt Code” badge to documents, pull requests, merge requests, and other content produced with tBelt Code. Use whenever creating a pull request or merge request. Also use when the user asks for a tBelt Code badge, powered-by attribution, or a reusable badge asset or snippet.",
          "invocation": {
            "modelInvocable": true,
            "userInvocable": true,
          },
          "name": "dsh-badge",
          "provider": "dsh-badge",
          "resourceBase": {
            "kind": "directory",
            "path": "{{badgeAssetsPath}}",
          },
          "source": "bundled",
        },
      }
    `)
  }, LOADER_SMOKE_TEST_TIMEOUT_MS * 2)
})
