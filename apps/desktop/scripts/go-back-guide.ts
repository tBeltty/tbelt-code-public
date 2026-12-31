/** Read the parts of the go-back guide that its rehearsal follows, so the rehearsal runs what a reader runs. */

/** What the guide tells a reader of one operating system to run and to install. */
export interface GoBackGuide {
  /** The commands of step 2, exactly as printed. */
  readonly commands: string
  /** The download link of step 3. */
  readonly installer: string
}

const TABS = { 'linux-x64': 'macOS and Linux', 'win-x64': 'Windows' } as const

/** Targets whose go-back steps are rehearsed with real installers. */
export type GoBackTarget = keyof typeof TABS

/**
 * Extract the commands and the previous installer for one target.
 * @param markdown - Text of `docs/user/guide/previous-version.md`.
 * @param target - Release target of the reader.
 * @returns The commands and the download address.
 * @throws {Error} When the guide has no command tab or not exactly one download link for the target.
 */
export function readGoBackGuide(markdown: string, target: GoBackTarget): GoBackGuide {
  const text = markdown.replaceAll('\r\n', '\n')
  const commands = new RegExp(`^\`\`\`\\w+ \\[${TABS[target]}\\]\\n([\\s\\S]*?)^\`\`\`$`, 'mu').exec(text)?.[1]
  if (commands === undefined) throw new Error(`go-back guide: no commands for ${TABS[target]}`)
  const links = [...text.matchAll(/\]\((https:\/\/[^)\s]+)\)/gu)].flatMap(([, link]) => link?.includes(`/${target}/`) === true ? [link] : [])
  const [installer] = links
  if (installer === undefined || links.length !== 1) throw new Error(`go-back guide: expected one download for ${target}, found ${String(links.length)}`)
  return { commands, installer }
}
