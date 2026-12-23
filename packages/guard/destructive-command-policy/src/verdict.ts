/** Verdicts of the classifiers, and the text patterns that tell a recognized destructive command from an unknown one. */

import type { DestructiveClassification, Verdict } from './types.ts'

/** Destructive commands recognized in text that has no closed-list entry or cannot be parsed. */
const RECOGNIZED_TEXT: readonly RegExp[] = [
  // Deletion of a folder with its contents, or of every match of a wildcard, in any of the shells.
  /(?<![\w.-]|git )(?:remove-item|ri|rm|rd|rmdir|del|erase)\b[^;|&\r\n]*\s["']?(?:-f?r|\/s\b|\S*\*)/i,
  // Any prefix of PowerShell's `-EncodedCommand`.
  /(?:powershell|pwsh)(?:\.exe)?["']?\s[^;|&\r\n]*-e(?:c|n\w*)?\s/i,
  /\bgit\b[^;|&\r\n]*\s(?:push\b[^;|&\r\n]*\s(?:--force|-f\b)|reset\b[^;|&\r\n]*\s--hard)/i,
  /(?:^|[\s;|&{("'])(?:format-volume|clear-disk|initialize-disk|remove-partition|diskpart|format(?:\.com)?\s+[a-z]:)/i,
]

/** Verdict for a command that may run without approval. */
export const HARMLESS: Verdict = { destructive: false }

/**
 * Verdict for a command that is not known to be harmless.
 *
 * A client that remembers an approval for the session recognizes the same permission by its reason, so the reason
 * quotes the command unless `named` says that it names a program the person can approve as a whole.
 * @param reason - why the command needs approval.
 * @param text - the command text, which decides whether a destructive command is recognized in it.
 * @param named - whether `reason` names the program, so that one approval can cover its other calls.
 * @returns a verdict that asks, marked `unrecognized` when the text shows no known destructive command.
 */
export function needsApproval(reason: string, text: string, named = false): Verdict {
  if (RECOGNIZED_TEXT.some(pattern => pattern.test(text))) return { destructive: true, reason: `${reason}: ${text}` }
  return { destructive: true, reason: named ? reason : `${reason}: ${text}`, unrecognized: true }
}

/**
 * Verdict for a command whose text does not show what it runs.
 * @param reason - why the command needs approval.
 * @param text - the command text, quoted in the reason.
 * @returns a verdict that asks, without the `unrecognized` mark.
 */
export function hidden(reason: string, text: string): Verdict {
  return { destructive: true, reason: `${reason}: ${text}` }
}

/**
 * Combine the verdicts of the commands in one text.
 * @param verdicts - one verdict per command, in order.
 * @returns {@link HARMLESS}, or a verdict with every distinct reason, recognized destructive commands first, that is
 *   `unrecognized` only when all of its commands are.
 */
export function strictest(verdicts: readonly Verdict[]): Verdict {
  const refused = verdicts.filter(verdict => verdict.destructive)
  if (refused.length === 0) return HARMLESS
  const recognized = refused.filter(verdict => verdict.unrecognized !== true)
  const reasons = new Set([...recognized, ...refused].map(verdict => verdict.reason))
  return {
    destructive: true,
    reason: [...reasons].join('; '),
    ...recognized.length === 0 ? { unrecognized: true as const } : {},
    ...refused.some(verdict => verdict.wrapped === true) ? { wrapped: true as const } : {},
  }
}

/**
 * Mark the verdict of a command that another command runs.
 * @param verdict - the verdict of the inner command.
 * @returns the verdict, marked when it asks.
 */
export function wrapped(verdict: Verdict): Verdict {
  return verdict.destructive ? { ...verdict, wrapped: true } : verdict
}

/**
 * Quote a whole text in its reason, so that an approval remembered by the reason covers that text only.
 * @param verdict - a verdict that asks.
 * @param command - the text it was given for.
 * @returns the verdict with the text at the end of its reason.
 */
export function quoting(verdict: DestructiveClassification, command: string): DestructiveClassification {
  const reason = verdict.reason as string
  const text = command.trim()
  return reason.endsWith(text) ? verdict : { ...verdict, reason: `${reason}: ${text}` }
}

/** Stands in a reason for commands or arithmetic whose text it leaves out. */
const OMITTED = /[$<>]\(+\.{3}\)/
/** A parameter expansion with more than a name, of which a reason shows only the name. */
const SHORTENED = /\$\{(?:[#!]|\w+[^\w}])/

/** Whether a reason leaves out text that decides what the command does. */
function omitsText(reason: string, command: string): boolean {
  return OMITTED.test(reason) || (reason.includes('${') && SHORTENED.test(command))
}

/**
 * Finish the verdict of a whole text. One that comes from a command run by another, or whose reason leaves out part
 * of the command, quotes the text; any other keeps a reason that also covers later calls of the same kind.
 * @param verdict - the combined verdict of the text.
 * @param command - the text.
 * @returns the classification that callers receive.
 */
export function finished(verdict: Verdict, command: string): DestructiveClassification {
  const { wrapped: inner, ...classification } = verdict
  return inner === true || omitsText(classification.reason ?? '', command) ? quoting(classification, command) : classification
}
