/** Delete the macOS update rehearsal feed from the update bucket, and nothing outside it. */

import { resolve } from 'node:path'
import { DeleteObjectCommand } from '@aws-sdk/client-s3'
import type { BucketObject } from './bucket-budget.ts'
import { MACOS_TEST_FEED_PREFIX } from './desktop-auto-update-environment.mjs'
import { listBucket, openBucketClient, requiredEnvironmentValue } from './upload-target.ts'

/** Bucket operations the cleanup needs. */
export interface TestFeedStore {
  /** Lists the objects whose key starts with the prefix. */
  list(prefix: string): Promise<BucketObject[]>
  /** Deletes one object. */
  remove(key: string): Promise<void>
}

/**
 * Delete every object of the macOS test feed.
 * @param store Bucket that holds the feed.
 * @returns The deleted keys; empty when the feed is already gone.
 * @throws {Error} When the store lists a key outside the feed, before anything is deleted, or when objects remain afterwards.
 */
export async function clearMacOSTestFeed(store: TestFeedStore): Promise<string[]> {
  const prefix = `${MACOS_TEST_FEED_PREFIX}/`
  const keys = (await store.list(prefix)).map(object => object.key)
  const outside = keys.find(key => !key.startsWith(prefix))
  if (outside !== undefined) throw new Error(`the bucket listed ${JSON.stringify(outside)}, which is outside ${prefix}; nothing was deleted`)
  for (const key of keys) await store.remove(key)
  const left = await store.list(prefix)
  if (left.length > 0) throw new Error(`${left.length} objects remain under ${prefix}`)
  return keys
}

async function main(environment: NodeJS.ProcessEnv): Promise<void> {
  const bucket = requiredEnvironmentValue(environment, 'DOWNLOAD_PROD_COS_BUCKET')
  const client = openBucketClient(environment, 'DOWNLOAD_PROD_COS_SECRET_ID', 'DOWNLOAD_PROD_COS_SECRET_KEY')
  try {
    const deleted = await clearMacOSTestFeed({
      list: prefix => listBucket(client, bucket, prefix),
      remove: async (key) => { await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })) },
    })
    process.stdout.write(deleted.length === 0 ? 'macOS test feed: already empty\n' : deleted.map(key => `macOS test feed: deleted ${key}\n`).join(''))
  }
  finally {
    client.destroy()
  }
}

if (process.argv[1] !== undefined && import.meta.filename === resolve(process.argv[1])) {
  main(process.env).catch((error: unknown) => {
    process.stderr.write(`macOS test feed: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 1
  })
}
