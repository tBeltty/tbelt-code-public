/**
 * Install the replay network guard in a Node process that a replay test starts.
 * @module
 */

import { installReplayNetworkGuard, REPLAY_NETWORK_LOG_ENV } from './replay-network-guard.ts'

const log = process.env[REPLAY_NETWORK_LOG_ENV]
if (log !== undefined && log !== '') installReplayNetworkGuard(log)
