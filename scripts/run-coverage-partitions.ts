/**
 * CLI entry for partitioned Vitest coverage. `DSH_COVERAGE_SHARD` limits the run to one file shard,
 * split by the durations that `DSH_COVERAGE_SHARD_TIMES` names.
 */
import { resolve } from 'node:path'
import {
  COVERAGE_PARTITIONS_ENV,
  COVERAGE_SHARD_ENV,
  COVERAGE_SHARD_TIMES_ENV,
  CoveragePartitionCoordinator,
  forwardedCoverageArgs,
  parseCoveragePartitionCount,
  parseCoverageShard,
  readShardTimes,
} from './coverage-partitions.ts'

const partitions = parseCoveragePartitionCount(process.env[COVERAGE_PARTITIONS_ENV])
if (partitions === undefined) {
  throw new Error(`${COVERAGE_PARTITIONS_ENV} is required by partitioned coverage.`)
}
const pnpmEntrypoint = process.env.npm_execpath
if (pnpmEntrypoint === undefined || pnpmEntrypoint === '') {
  throw new Error('partitioned coverage must be invoked through a pnpm package script.')
}

const shard = parseCoverageShard(process.env[COVERAGE_SHARD_ENV])
const shardTimes = readShardTimes(process.env[COVERAGE_SHARD_TIMES_ENV])
const coordinator = new CoveragePartitionCoordinator({
  root: resolve(import.meta.dirname, '..'),
  partitions,
  pnpmEntrypoint,
  vitestArgs: forwardedCoverageArgs(process.argv.slice(2)),
  ...shard === undefined ? {} : { shard },
  ...shardTimes === undefined ? {} : { shardTimes },
})
process.exitCode = await coordinator.run()
