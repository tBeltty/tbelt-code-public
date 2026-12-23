/** Verdicts of the classifiers, and the text patterns that tell a recognized destructive command from an unknown one. */

import type { DestructiveClassification } from './types.ts'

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
export const HARMLESS: DestructiveClassification = { destructive: false }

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
export function needsApproval(reason: string, text: string, named = false): DestructiveClassification {
  if (RECOGNIZED_TEXT.some(pattern => pattern.test(text))) return { destructive: true, reason: `${reason}: ${text}` }
  return { destructive: true, reason: named ? reason : `${reason}: ${text}`, unrecognized: true }
}

/**
 * Verdict for a command whose text does not show what it runs.
 * @param reason - why the command needs approval.
 * @param text - the command text, quoted in the reason.
 * @returns a verdict that asks, without the `unrecognized` mark.
 */
export function hidden(reason: string, text: string): DestructiveClassification {
  return { destructive: true, reason: `${reason}: ${text}` }
}

/**
 * Combine the verdicts of the commands in one text.
 * @param verdicts - one verdict per command, in order.
 * @returns {@link HARMLESS}, or a verdict with every distinct reason, recognized destructive commands first, that is
 *   `unrecognized` only when all of its commands are.
 */
export function strictest(verdicts: readonly DestructiveClassification[]): DestructiveClassification {
  const refused = verdicts.filter(verdict => verdict.destructive)
  if (refused.length === 0) return HARMLESS
  const recognized = refused.filter(verdict => verdict.unrecognized !== true)
  const reasons = new Set([...recognized, ...refused].map(verdict => verdict.reason))
  return { destructive: true, reason: [...reasons].join('; '), ...recognized.length === 0 ? { unrecognized: true as const } : {} }
}
