/** Decide whether every packaged agent preset loads and whether Sessions stored under one reopen. */

/** Roster answered by the packaged Host. */
export interface PresetRoster {
  /** Ids the packaged composition declares. */
  readonly shipped: readonly string[]
  /** Registered presets; `broken` carries the load failure. */
  readonly presets: readonly { readonly id: string; readonly broken?: string }[]
}

/** Session stored under one preset. */
export interface SavedPresetSession {
  readonly preset: string
  readonly sessionId: string
}

/** Outcome of reopening one stored Session: the preset its Agent runs, or the failure. */
export interface ReopenedPresetSession {
  readonly preset: string
  readonly composed?: string
  readonly error?: string
}

/** Sends one operation to the check's route in the running Host and returns its JSON answer. */
export type PresetSmokeRequest = (operation: 'roster' | 'save' | 'reopen', input: unknown) => Promise<unknown>

/**
 * Require every shipped preset to be registered and usable.
 * @param roster - Answer of the packaged Host.
 * @returns The shipped preset ids.
 * @throws Error naming each absent or broken preset with its load failure, or reporting that none ships.
 */
export function requireLoadedPresets(roster: PresetRoster): readonly string[] {
  if (roster.shipped.length === 0) throw new Error('desktop runtime: the package declares no agent preset')
  const problems = roster.shipped.flatMap((id) => {
    const preset = roster.presets.find(entry => entry.id === id)
    if (preset === undefined) return [`${id}: not registered`]
    return preset.broken === undefined ? [] : [`${id}: ${preset.broken}`]
  })
  if (problems.length > 0) throw new Error(`desktop runtime: packaged agent presets do not load\n${problems.join('\n')}`)
  return roster.shipped
}

/**
 * Require every stored Session to reopen under the preset it was stored with.
 * @param saved - Sessions stored by the previous Host.
 * @param reopened - Answers of the restarted Host.
 * @throws Error naming each Session that failed, changed preset, or has no answer.
 */
export function requireReopenedSessions(
  saved: readonly SavedPresetSession[], reopened: readonly ReopenedPresetSession[],
): void {
  const problems = saved.flatMap(({ preset }) => {
    const result = reopened.find(entry => entry.preset === preset)
    if (result === undefined) return [`${preset}: no answer`]
    if (result.error !== undefined) return [`${preset}: ${result.error}`]
    return result.composed === preset ? [] : [`${preset}: reopened under ${String(result.composed)}`]
  })
  if (problems.length > 0) throw new Error(`desktop runtime: stored Sessions do not reopen\n${problems.join('\n')}`)
}

/**
 * Load every shipped preset in a running Host and store one Session under each.
 * @param request - Route of the first Host.
 * @returns The stored Sessions, for {@link reopenPresetSessions} after a restart.
 */
export async function savePresetSessions(request: PresetSmokeRequest): Promise<readonly SavedPresetSession[]> {
  const shipped = requireLoadedPresets(await request('roster', null) as PresetRoster)
  return await request('save', shipped) as readonly SavedPresetSession[]
}

/**
 * Reopen the stored Sessions in a restarted Host.
 * @param request - Route of the restarted Host.
 * @param saved - Sessions the previous Host stored.
 */
export async function reopenPresetSessions(
  request: PresetSmokeRequest, saved: readonly SavedPresetSession[],
): Promise<void> {
  requireReopenedSessions(saved, await request('reopen', saved) as readonly ReopenedPresetSession[])
}
