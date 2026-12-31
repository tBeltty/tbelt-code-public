/**
 * Repository event types that a live append stores with the envelope's `ignorable` marker.
 * @module @deepseek-ai/dsh-session/ignorable-event-types
 */

/**
 * Types whose records a reader may skip without changing how the rest of the log reads. An earlier release that
 * does not know one of them opens the Session and leaves the record out, instead of refusing the log.
 *
 * - `environment/change` names a saved environment. It grants nothing and never enters the model transcript, and a
 *   reader without it gives the Session no other directory.
 */
export const IGNORABLE_SESSION_EVENT_TYPES: ReadonlySet<string> = new Set(['environment/change'])
